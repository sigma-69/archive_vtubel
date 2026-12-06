import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { AppConfig, S3BucketConfig } from "./config.js";
import type { StorageProvider } from "./types.js";

export type MediaVariant = "thumb" | "full" | "original";

const SAFE_FILE_KEY = /^[a-f0-9]{16,64}$/;

export interface MediaStreamResult {
  stream: Readable;
  contentLength?: number;
}

export interface StorageDriver {
  readonly name: StorageProvider;
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  getStream(key: string): Promise<MediaStreamResult | null>;
  getBuffer(key: string): Promise<Buffer | null>;
  delete(keys: string[]): Promise<void>;
  healthCheck(): Promise<{ ok: boolean; detail: string }>;
}

export function mediaObjectKey(fileKey: string, variant: MediaVariant): string {
  if (!SAFE_FILE_KEY.test(fileKey)) {
    throw new Error("Invalid media file key");
  }
  if (variant === "full") return `${fileKey}.webp`;
  return `${fileKey}.${variant}.webp`;
}

class LocalStorageDriver implements StorageDriver {
  readonly name: StorageProvider = "local";
  private readonly dir: string;

  constructor(mediaDir: string) {
    this.dir = path.resolve(mediaDir);
    fs.mkdirSync(this.dir, { recursive: true });
  }

  private resolveSafe(key: string): string {
    const base = path.basename(key);
    if (base !== key) throw new Error("Invalid storage key");
    return path.join(this.dir, base);
  }

  async put(key: string, body: Buffer): Promise<void> {
    const target = this.resolveSafe(key);
    const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
    await fs.promises.writeFile(tmp, body, { mode: 0o600 });
    try {
      await fs.promises.rename(tmp, target);
    } catch (err) {
      await fs.promises.unlink(tmp).catch(() => undefined);
      throw err;
    }
  }

  async getStream(key: string): Promise<MediaStreamResult | null> {
    const target = this.resolveSafe(key);
    try {
      const stat = await fs.promises.stat(target);
      if (!stat.isFile()) return null;
      return {
        stream: fs.createReadStream(target),
        contentLength: stat.size,
      };
    } catch {
      return null;
    }
  }

  async getBuffer(key: string): Promise<Buffer | null> {
    const target = this.resolveSafe(key);
    try {
      return await fs.promises.readFile(target);
    } catch {
      return null;
    }
  }

  async delete(keys: string[]): Promise<void> {
    await Promise.all(
      keys.map(async (key) => {
        try {
          await fs.promises.unlink(this.resolveSafe(key));
        } catch {
          /* already removed */
        }
      })
    );
  }

  async healthCheck(): Promise<{ ok: boolean; detail: string }> {
    try {
      await fs.promises.access(this.dir, fs.constants.R_OK | fs.constants.W_OK);
      return { ok: true, detail: this.dir };
    } catch (err) {
      return { ok: false, detail: err instanceof Error ? err.message : "Local dir unavailable" };
    }
  }
}

class S3StorageDriver implements StorageDriver {
  readonly name: StorageProvider;
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly endpoint: string;

  constructor(name: "r2" | "b2", cfg: S3BucketConfig) {
    this.name = name;
    this.bucket = cfg.bucket;
    this.endpoint = cfg.endpoint;
    this.client = new S3Client({
      region: cfg.region,
      endpoint: cfg.endpoint,
      forcePathStyle: cfg.forcePathStyle ?? true,
      credentials: {
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
      },
    });
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: "public, max-age=31536000, immutable",
      })
    );
  }

  async getStream(key: string): Promise<MediaStreamResult | null> {
    try {
      const res = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key })
      );
      if (!res.Body) return null;
      const body = res.Body;
      let stream: Readable;
      if (body instanceof Readable) {
        stream = body;
      } else if ("transformToWebStream" in body && typeof body.transformToWebStream === "function") {
        stream = Readable.fromWeb(body.transformToWebStream() as never);
      } else {
        const bytes = await body.transformToByteArray();
        stream = Readable.from(Buffer.from(bytes));
      }
      return {
        stream,
        contentLength: typeof res.ContentLength === "number" ? res.ContentLength : undefined,
      };
    } catch (err) {
      const code = (err as { name?: string; $metadata?: { httpStatusCode?: number } })?.name;
      const status = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
      if (code === "NoSuchKey" || code === "NotFound" || status === 404) return null;
      throw err;
    }
  }

  async getBuffer(key: string): Promise<Buffer | null> {
    try {
      const res = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key })
      );
      if (!res.Body) return null;
      const bytes = await res.Body.transformToByteArray();
      return Buffer.from(bytes);
    } catch (err) {
      const code = (err as { name?: string; $metadata?: { httpStatusCode?: number } })?.name;
      const status = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
      if (code === "NoSuchKey" || code === "NotFound" || status === 404) return null;
      throw err;
    }
  }

  async delete(keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    await this.client
      .send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
        })
      )
      .catch(() => undefined);
  }

  async healthCheck(): Promise<{ ok: boolean; detail: string }> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      return { ok: true, detail: `${this.bucket} @ ${this.endpoint}` };
    } catch (err) {
      return { ok: false, detail: err instanceof Error ? err.message : "Bucket unreachable" };
    }
  }
}

export class MediaStorage {
  private readonly drivers = new Map<StorageProvider, StorageDriver>();
  readonly artworkProvider: StorageProvider;
  readonly communityProvider: StorageProvider;

  constructor(
    config: AppConfig,
    customDrivers?: Partial<Record<StorageProvider, StorageDriver>>
  ) {
    this.drivers.set("local", customDrivers?.local ?? new LocalStorageDriver(config.mediaDir));
    if (customDrivers?.r2) {
      this.drivers.set("r2", customDrivers.r2);
    } else if (config.storage.r2) {
      this.drivers.set("r2", new S3StorageDriver("r2", config.storage.r2));
    }
    if (customDrivers?.b2) {
      this.drivers.set("b2", customDrivers.b2);
    } else if (config.storage.b2) {
      this.drivers.set("b2", new S3StorageDriver("b2", config.storage.b2));
    }

    this.artworkProvider = config.storage.artworkProvider;
    this.communityProvider = config.storage.communityProvider;

    if (!this.drivers.has(this.artworkProvider)) {
      throw new Error(
        `Storage provider "${this.artworkProvider}" is selected for artworks, but its credentials are not configured.`
      );
    }
    if (!this.drivers.has(this.communityProvider)) {
      throw new Error(
        `Storage provider "${this.communityProvider}" is selected for community posts, but its credentials are not configured.`
      );
    }
  }

  configuredProviders(): StorageProvider[] {
    return Array.from(this.drivers.keys());
  }

  hasProvider(provider: StorageProvider): boolean {
    return this.drivers.has(provider);
  }

  private requireDriver(provider: StorageProvider): StorageDriver {
    const driver = this.drivers.get(provider);
    if (!driver) {
      throw new Error(`Storage provider "${provider}" is not configured.`);
    }
    return driver;
  }

  async putMedia(
    provider: StorageProvider,
    fileKey: string,
    variants: { thumb: Buffer; full: Buffer; original?: Buffer }
  ): Promise<void> {
    const driver = this.requireDriver(provider);
    const entries: Array<[string, Buffer]> = [
      [mediaObjectKey(fileKey, "full"), variants.full],
      [mediaObjectKey(fileKey, "thumb"), variants.thumb],
    ];
    if (variants.original) {
      entries.push([mediaObjectKey(fileKey, "original"), variants.original]);
    }

    const written: string[] = [];
    try {
      for (const [key, buf] of entries) {
        await driver.put(key, buf, "image/webp");
        written.push(key);
      }
    } catch (err) {
      if (written.length > 0) {
        await driver.delete(written).catch(() => undefined);
      }
      throw err;
    }
  }

  async openStream(
    provider: StorageProvider,
    fileKey: string,
    variant: MediaVariant
  ): Promise<MediaStreamResult | null> {
    const driver = this.drivers.get(provider);
    if (!driver) return null;
    return driver.getStream(mediaObjectKey(fileKey, variant));
  }

  async readBuffer(
    provider: StorageProvider,
    fileKey: string,
    variant: MediaVariant
  ): Promise<Buffer | null> {
    const driver = this.drivers.get(provider);
    if (!driver) return null;
    return driver.getBuffer(mediaObjectKey(fileKey, variant));
  }

  async putSingle(provider: StorageProvider, fileKey: string, body: Buffer): Promise<void> {
    const driver = this.requireDriver(provider);
    await driver.put(mediaObjectKey(fileKey, "full"), body, "image/webp");
  }

  async deleteMedia(provider: StorageProvider, fileKey: string): Promise<void> {
    const driver = this.drivers.get(provider);
    if (!driver) return;
    await driver.delete([
      mediaObjectKey(fileKey, "full"),
      mediaObjectKey(fileKey, "thumb"),
      mediaObjectKey(fileKey, "original"),
    ]);
  }

  async deleteSingle(provider: StorageProvider, fileKey: string): Promise<void> {
    const driver = this.drivers.get(provider);
    if (!driver) return;
    await driver.delete([mediaObjectKey(fileKey, "full")]);
  }

  async healthCheckAll(): Promise<Record<string, { ok: boolean; detail: string }>> {
    const results: Record<string, { ok: boolean; detail: string }> = {};
    for (const [name, driver] of this.drivers.entries()) {
      results[name] = await driver.healthCheck();
    }
    return results;
  }
}
