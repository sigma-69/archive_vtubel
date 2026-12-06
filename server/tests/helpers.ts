import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import zlib from "node:zlib";
import { createApp } from "../src/app.js";
import { loadConfig, type RateLimits, type StorageConfig } from "../src/config.js";
import type { Db } from "../src/db.js";
import type { EmailMessage, Mailer } from "../src/mailer.js";
import { createUser } from "../src/services.js";
import type { StorageDriver } from "../src/storage.js";
import type { StorageProvider } from "../src/types.js";

export interface RecordedEmail extends EmailMessage {
  kind: "otp" | "password_changed" | "raw";
  code?: string;
  purpose?: "reset";
}

export interface TestServer {
  base: string;
  origin: string;
  host: string;
  port: number;
  db: Db;
  dataDir: string;
  sentEmails: RecordedEmail[];
  close(): Promise<void>;
}

const HIGH: Partial<RateLimits> = {
  apiPerIp: 1_000_000,
  loginPerIp: 1_000_000,
  registerPerIp: 1_000_000,
  forgotPasswordPerIp: 1_000_000,
  uploadsPerUserPerHour: 1_000_000,
};

function createTestMailer(sentEmails: RecordedEmail[]): Mailer {
  return {
    driver: "console",
    async send(msg) {
      sentEmails.push({ ...msg, kind: "raw" });
    },
    async sendPasswordOtp(input) {
      sentEmails.push({
        kind: "otp",
        to: input.to,
        subject: `Password OTP (${input.purpose})`,
        text: input.code,
        html: input.code,
        code: input.code,
        purpose: input.purpose,
      });
    },
    async sendPasswordChangedNotice(input) {
      sentEmails.push({
        kind: "password_changed",
        to: input.to,
        subject: `Password Changed (${input.method})`,
        text: input.username,
        html: input.username,
      });
    },
    async verifyConnection() {
      return { ok: true, detail: "in-memory test mailer" };
    },
  };
}

export async function startServer(
  limits: Partial<RateLimits> = {},
  useHighDefaults = true,
  extra: {
    isProd?: boolean;
    storage?: Partial<StorageConfig>;
    storageDrivers?: Partial<Record<StorageProvider, StorageDriver>>;
    passwordResetTtlMs?: number;
  } = {}
): Promise<TestServer> {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "seal-sec-"));
  const sentEmails: RecordedEmail[] = [];
  const config = loadConfig({
    dataDir,
    database: { url: null, authToken: null },
    mail: { driver: "console", smtp: null, resendApiKey: null },
    publicAppUrl: "https://archive.example.test",
    passwordResetTtlMs: extra.passwordResetTtlMs,
    isProd: extra.isProd,
    allowedOrigins: [],
    allowedHosts: [],
    clientDistDir: null,
    limits: { ...(useHighDefaults ? HIGH : {}), ...limits },
    storage: extra.storage,
  });
  const ctx = await createApp(config, {
    storageDrivers: extra.storageDrivers,
    mailer: createTestMailer(sentEmails),
  });
  const server = http.createServer(ctx.app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  const origin = `http://127.0.0.1:${port}`;
  config.allowedOrigins.push(origin);
  config.allowedHosts.push(`127.0.0.1:${port}`);

  return {
    base: origin,
    origin,
    host: `127.0.0.1:${port}`,
    port,
    db: ctx.db,
    dataDir,
    sentEmails,
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      ctx.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

export interface Res {
  status: number;
  headers: Headers;
  text: string;
  body: any;
}

export interface ReqOptions {
  json?: unknown;
  rawBody?: string;
  contentType?: string;
  form?: FormData;
  headers?: Record<string, string>;
  /** true = use stored token (default), false = omit, string = custom token */
  csrf?: boolean | string;
  /** undefined = this client's own origin, null = no Origin header, string = custom */
  origin?: string | null;
}

export class Client {
  cookies = new Map<string, string>();
  csrf: string | null = null;

  constructor(private srv: TestServer) {}

  cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  async request(method: string, url: string, opts: ReqOptions = {}): Promise<Res> {
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    const cookie = this.cookieHeader();
    if (cookie && !("cookie" in headers)) headers.cookie = cookie;

    const mutating = !["GET", "HEAD", "OPTIONS"].includes(method);
    if (mutating) {
      const origin = opts.origin === undefined ? this.srv.origin : opts.origin;
      if (origin !== null) headers.origin = origin;
      const csrf = opts.csrf ?? true;
      if (csrf === true && this.csrf) headers["x-csrf-token"] = this.csrf;
      else if (typeof csrf === "string") headers["x-csrf-token"] = csrf;
    }

    let body: BodyInit | undefined;
    if (opts.json !== undefined) {
      headers["content-type"] = "application/json";
      body = JSON.stringify(opts.json);
    } else if (opts.rawBody !== undefined) {
      headers["content-type"] = opts.contentType ?? "application/json";
      body = opts.rawBody;
    } else if (opts.form) {
      body = opts.form;
    }

    const res = await fetch(this.srv.base + url, { method, headers, body, redirect: "manual" });
    for (const raw of res.headers.getSetCookie()) {
      const [pair, ...attrs] = raw.split(";").map((s) => s.trim());
      const eq = pair.indexOf("=");
      const name = pair.slice(0, eq);
      const value = pair.slice(eq + 1);
      const expired = attrs.some((a) => /^max-age=0$/i.test(a)) || value === "";
      if (expired) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    const text = await res.text();
    let parsed: any = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      /* not json */
    }
    return { status: res.status, headers: res.headers, text, body: parsed };
  }

  get(url: string, opts: ReqOptions = {}) {
    return this.request("GET", url, opts);
  }
  post(url: string, json?: unknown, opts: ReqOptions = {}) {
    return this.request("POST", url, { ...opts, json });
  }
  del(url: string, opts: ReqOptions = {}) {
    return this.request("DELETE", url, opts);
  }

  async register(username: string, email: string, password: string) {
    const res = await this.post("/api/auth/register", { username, email, password });
    if (res.body?.csrfToken) this.csrf = res.body.csrfToken;
    return res;
  }

  async login(identifier: string, password: string) {
    const res = await this.post("/api/auth/login", { identifier, password });
    if (res.body?.csrfToken) this.csrf = res.body.csrfToken;
    return res;
  }

  async upload(
    buf: Buffer,
    opts: {
      filename?: string;
      type?: string;
      fields?: Record<string, string>;
      fieldName?: string;
      extraFiles?: number;
      csrf?: boolean | string;
      origin?: string | null;
    } = {}
  ) {
    const form = new FormData();
    const fields = { title: "Test art", ...(opts.fields ?? {}) };
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    form.append(
      opts.fieldName ?? "image",
      new Blob([new Uint8Array(buf)], { type: opts.type ?? "image/png" }),
      opts.filename ?? "art.png"
    );
    for (let i = 0; i < (opts.extraFiles ?? 0); i++) {
      form.append("image", new Blob([new Uint8Array(buf)], { type: "image/png" }), `extra${i}.png`);
    }
    return this.request("POST", "/api/artworks", { form, csrf: opts.csrf, origin: opts.origin });
  }
}

/** Raw HTTP so we can forge headers that fetch() would refuse (Host, etc). */
export function rawRequest(
  srv: TestServer,
  opts: { path: string; method?: string; headers?: Record<string, string> }
): Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port: srv.port,
        path: opts.path,
        method: opts.method ?? "GET",
        headers: opts.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () =>
          resolve({ status: res.statusCode ?? 0, headers: res.headers, text: Buffer.concat(chunks).toString() })
        );
      }
    );
    req.on("error", reject);
    req.end();
  });
}

// ---- synthetic images (never real art) -----------------------------------------------------

const raw = (w: number, h: number, color: string) =>
  sharp({ create: { width: w, height: h, channels: 3, background: color } });

export const makePng = (w = 96, h = 72, color = "#6aa7d8") => raw(w, h, color).png().toBuffer();
export const makeJpeg = (w = 96, h = 72, color = "#d8a76a") => raw(w, h, color).jpeg().toBuffer();
export const makeWebp = (w = 96, h = 72, color = "#a76ad8") => raw(w, h, color).webp().toBuffer();

export function pngHeaderBomb(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(Buffer.alloc(16))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export const STRONG = "Tr0ub4dor&3-Seal-Pass!";

export async function seedSuperadmin(srv: TestServer, password = "Adm1n-Pass-Phrase-2026!") {
  return createUser(srv.db, {
    username: "kiki_owner",
    email: "owner@example.com",
    password,
    role: "superadmin",
  });
}

/** Returns the most recent OTP code emailed to `to` for `purpose` (test mailer only). */
export function lastOtp(srv: TestServer, to: string, purpose: "reset" = "reset"): string {
  for (let i = srv.sentEmails.length - 1; i >= 0; i--) {
    const m = srv.sentEmails[i];
    if (m.kind === "otp" && m.purpose === purpose && m.to === to) return m.code!;
  }
  throw new Error(`no ${purpose} OTP sent to ${to}`);
}
