import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { StorageProvider } from "./types.js";

export interface RateLimits {
  loginPerIp: number;
  loginWindowMs: number;
  registerPerIp: number;
  registerWindowMs: number;
  forgotPasswordPerIp: number;
  forgotPasswordWindowMs: number;
  apiPerIp: number;
  apiWindowMs: number;
  uploadsPerUserPerHour: number;
  maxPendingPerUser: number;
  maxFailedLogins: number;
  lockMs: number;
  maxUploadBytes: number;
}

export type MailDriver = "smtp" | "resend" | "console";

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
}

export interface MailConfig {
  driver: MailDriver;
  from: string;
  smtp: SmtpConfig | null;
  resendApiKey: string | null;
}

export interface S3BucketConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
}

export interface StorageConfig {
  artworkProvider: StorageProvider;
  communityProvider: StorageProvider;
  r2: S3BucketConfig | null;
  b2: S3BucketConfig | null;
  /** Per-provider soft cap in bytes (null = unlimited). Defaults to 9.5 GB on R2/B2 to protect free tiers. */
  softCapBytes: Record<StorageProvider, number | null>;
}

export interface DatabaseConfig {
  /** Optional remote Turso / libSQL URL. When null, falls back to local SQLite in `dataDir/app.db`. */
  url: string | null;
  authToken: string | null;
}

export interface AppConfig {
  /** Directory dedicated to structured local SQLite data and CLI credentials. */
  dataDir: string;
  /** Separate directory dedicated to local binary media blobs (never mixed with user DB). */
  mediaDir: string;
  database: DatabaseConfig;
  isProd: boolean;
  port: number;
  host: string;
  /** Mutable on purpose: tests append the ephemeral origin after listen(). */
  allowedOrigins: string[];
  allowedHosts: string[];
  /** Canonical frontend base URL used in password-reset links (never taken from request Host). */
  publicAppUrl: string;
  clientDistDir: string | null;
  trustProxy: boolean;
  /** Idle session lifetime. Absolute lifetime is 4x this value. */
  sessionTtlMs: number;
  /** Email OTP lifetime in ms for forgot/change password (default 10 minutes). */
  passwordResetTtlMs: number;
  limits: RateLimits;
  storage: StorageConfig;
  mail: MailConfig;
}

export type ConfigOverrides = Partial<Omit<AppConfig, "limits" | "storage" | "database" | "mail">> & {
  limits?: Partial<RateLimits>;
  storage?: Partial<StorageConfig>;
  database?: Partial<DatabaseConfig>;
  mail?: Partial<MailConfig>;
};

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, "..");

/** Loads `server/.env` into `process.env` when running the server or CLI scripts directly. */
export function loadEnvFileIfPresent(): void {
  const envPath = path.join(serverRoot, ".env");
  if (!fs.existsSync(envPath)) return;
  if (typeof process.loadEnvFile === "function") {
    try {
      process.loadEnvFile(envPath);
      return;
    } catch {
      /* fall back to lightweight line parser */
    }
  }
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (!key || process.env[key] !== undefined) continue;
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

function parseProvider(raw: string | undefined, fallback: StorageProvider): StorageProvider {
  const v = raw?.trim().toLowerCase();
  if (v === "local" || v === "r2" || v === "b2") return v;
  return fallback;
}

function readR2Config(): S3BucketConfig | null {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const endpoint =
    process.env.R2_ENDPOINT?.trim() ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "");
  const bucket = process.env.R2_BUCKET?.trim() ?? "";
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() ?? "";
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() ?? "";
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return null;
  return {
    endpoint,
    region: process.env.R2_REGION?.trim() || "auto",
    bucket,
    accessKeyId,
    secretAccessKey,
    forcePathStyle: true,
  };
}

function readB2Config(): S3BucketConfig | null {
  const endpoint = process.env.B2_ENDPOINT?.trim() ?? "";
  const region = process.env.B2_REGION?.trim() ?? "";
  const bucket = process.env.B2_BUCKET?.trim() ?? "";
  const accessKeyId = process.env.B2_ACCESS_KEY_ID?.trim() ?? "";
  const secretAccessKey = process.env.B2_SECRET_ACCESS_KEY?.trim() ?? "";
  if (!endpoint || !region || !bucket || !accessKeyId || !secretAccessKey) return null;
  return {
    endpoint,
    region,
    bucket,
    accessKeyId,
    secretAccessKey,
    forcePathStyle: true,
  };
}

const DEFAULT_FREE_TIER_SOFT_CAP_BYTES = Math.round(9.5 * 1024 * 1024 * 1024);

function parseSoftCapBytes(raw: string | undefined, fallback: number | null): number | null {
  if (raw === undefined || raw.trim() === "") return fallback;
  const mb = Number(raw);
  if (!Number.isFinite(mb) || mb < 0) return fallback;
  if (mb === 0) return null;
  return Math.round(mb * 1024 * 1024);
}

const DEFAULT_LIMITS: RateLimits = {
  loginPerIp: 20,
  loginWindowMs: 15 * 60 * 1000,
  registerPerIp: 10,
  registerWindowMs: 60 * 60 * 1000,
  forgotPasswordPerIp: 5,
  forgotPasswordWindowMs: 15 * 60 * 1000,
  apiPerIp: 600,
  apiWindowMs: 60 * 1000,
  uploadsPerUserPerHour: 20,
  maxPendingPerUser: 30,
  maxFailedLogins: 5,
  lockMs: 15 * 60 * 1000,
  maxUploadBytes: 12 * 1024 * 1024,
};

function readMailConfig(): MailConfig {
  const smtpUser = process.env.SMTP_USER?.trim() ?? "";
  // Google shows App Passwords as "abcd efgh ijkl mnop"; the spaces are not part of the secret.
  const smtpPass = (process.env.SMTP_PASS ?? "").replace(/\s+/g, "");
  const smtpHost =
    process.env.SMTP_HOST?.trim() || (smtpUser.toLowerCase().endsWith("@gmail.com") ? "smtp.gmail.com" : "");
  const smtpPort = Number(process.env.SMTP_PORT ?? 465);
  const smtpSecure =
    process.env.SMTP_SECURE !== undefined
      ? process.env.SMTP_SECURE !== "0" && process.env.SMTP_SECURE.toLowerCase() !== "false"
      : smtpPort === 465;

  const smtp: SmtpConfig | null =
    smtpHost && smtpUser && smtpPass
      ? { host: smtpHost, port: Number.isFinite(smtpPort) ? smtpPort : 465, secure: smtpSecure, user: smtpUser, pass: smtpPass }
      : null;

  const resendApiKey = process.env.RESEND_API_KEY?.trim() || null;
  const rawDriver = process.env.MAIL_DRIVER?.trim().toLowerCase();
  let driver: MailDriver;
  if (rawDriver === "smtp" || rawDriver === "resend" || rawDriver === "console") {
    driver = rawDriver;
  } else if (smtp) {
    driver = "smtp";
  } else if (resendApiKey) {
    driver = "resend";
  } else {
    driver = "console";
  }

  const from =
    process.env.MAIL_FROM?.trim() ||
    (smtpUser ? `Project Hải Cẩu <${smtpUser}>` : "Project Hải Cẩu <no-reply@archive-vtubel.local>");

  return { driver, from, smtp, resendApiKey };
}

export function loadConfig(overrides: ConfigOverrides = {}): AppConfig {
  const isProd = overrides.isProd ?? process.env.NODE_ENV === "production";
  const port = overrides.port ?? Number(process.env.PORT ?? 4000);

  const envOrigins = process.env.ALLOWED_ORIGINS?.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const allowedOrigins = overrides.allowedOrigins ??
    envOrigins ?? [
      "http://localhost:5173",
      "http://127.0.0.1:5173",
      `http://localhost:${port}`,
      `http://127.0.0.1:${port}`,
    ];

  const allowedHosts =
    overrides.allowedHosts ?? allowedOrigins.map((o) => new URL(o).host.toLowerCase());

  const distDir = path.resolve(here, "../../client/dist");
  const serveClient = isProd || process.env.SERVE_CLIENT === "1";
  const clientDistDir =
    overrides.clientDistDir !== undefined
      ? overrides.clientDistDir
      : serveClient && fs.existsSync(distDir)
        ? distDir
        : null;

  const envUploadMb = Number(process.env.MAX_UPLOAD_MB ?? "");
  const maxUploadBytes =
    Number.isFinite(envUploadMb) && envUploadMb >= 1 && envUploadMb <= 50
      ? Math.round(envUploadMb * 1024 * 1024)
      : DEFAULT_LIMITS.maxUploadBytes;

  const artworkProvider = parseProvider(process.env.STORAGE_DRIVER, "local");
  const communityProvider = parseProvider(process.env.COMMUNITY_STORAGE_DRIVER, artworkProvider);
  const defaultSoftCap: Record<StorageProvider, number | null> = {
    local: parseSoftCapBytes(process.env.LOCAL_SOFT_CAP_MB, null),
    r2: parseSoftCapBytes(process.env.R2_SOFT_CAP_MB, DEFAULT_FREE_TIER_SOFT_CAP_BYTES),
    b2: parseSoftCapBytes(process.env.B2_SOFT_CAP_MB, DEFAULT_FREE_TIER_SOFT_CAP_BYTES),
  };
  const defaultStorage: StorageConfig = {
    artworkProvider,
    communityProvider,
    r2: readR2Config(),
    b2: readB2Config(),
    softCapBytes: defaultSoftCap,
  };

  const dataDir = overrides.dataDir ?? process.env.DATA_DIR ?? path.resolve(here, "../data");
  const mediaDir =
    overrides.mediaDir ??
    process.env.MEDIA_DIR ??
    (overrides.dataDir ? path.join(dataDir, "uploads") : path.resolve(here, "../media"));

  const envDbUrl = process.env.TURSO_DATABASE_URL?.trim() || null;
  const envDbToken = process.env.TURSO_AUTH_TOKEN?.trim() || null;
  const database: DatabaseConfig = {
    url: overrides.database?.url !== undefined ? overrides.database.url : envDbUrl,
    authToken: overrides.database?.authToken !== undefined ? overrides.database.authToken : envDbToken,
  };

  const defaultMail = readMailConfig();
  const publicAppUrl = (
    overrides.publicAppUrl ??
    process.env.PUBLIC_APP_URL?.trim() ??
    allowedOrigins[0] ??
    "http://localhost:5173"
  ).replace(/\/+$/, "");

  return {
    dataDir,
    mediaDir,
    database,
    isProd,
    port,
    host: overrides.host ?? process.env.HOST ?? "127.0.0.1",
    allowedOrigins,
    allowedHosts,
    publicAppUrl,
    clientDistDir,
    trustProxy: overrides.trustProxy ?? process.env.TRUST_PROXY === "1",
    sessionTtlMs: overrides.sessionTtlMs ?? 7 * 24 * 60 * 60 * 1000,
    passwordResetTtlMs: overrides.passwordResetTtlMs ?? 10 * 60 * 1000,
    limits: { ...DEFAULT_LIMITS, maxUploadBytes, ...overrides.limits },
    storage: {
      ...defaultStorage,
      ...overrides.storage,
      softCapBytes: { ...defaultSoftCap, ...overrides.storage?.softCapBytes },
    },
    mail: {
      ...defaultMail,
      ...overrides.mail,
    },
  };
}
