import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export interface RateLimits {
  loginPerIp: number;
  loginWindowMs: number;
  registerPerIp: number;
  registerWindowMs: number;
  apiPerIp: number;
  apiWindowMs: number;
  uploadsPerUserPerHour: number;
  maxPendingPerUser: number;
  maxFailedLogins: number;
  lockMs: number;
}

export interface AppConfig {
  dataDir: string;
  isProd: boolean;
  port: number;
  host: string;
  /** Mutable on purpose: tests append the ephemeral origin after listen(). */
  allowedOrigins: string[];
  allowedHosts: string[];
  clientDistDir: string | null;
  trustProxy: boolean;
  /** Idle session lifetime. Absolute lifetime is 4x this value. */
  sessionTtlMs: number;
  limits: RateLimits;
}

export type ConfigOverrides = Partial<Omit<AppConfig, "limits">> & {
  limits?: Partial<RateLimits>;
};

const here = path.dirname(fileURLToPath(import.meta.url));

const DEFAULT_LIMITS: RateLimits = {
  loginPerIp: 20,
  loginWindowMs: 15 * 60 * 1000,
  registerPerIp: 10,
  registerWindowMs: 60 * 60 * 1000,
  apiPerIp: 600,
  apiWindowMs: 60 * 1000,
  uploadsPerUserPerHour: 20,
  maxPendingPerUser: 30,
  maxFailedLogins: 5,
  lockMs: 15 * 60 * 1000,
};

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

  return {
    dataDir: overrides.dataDir ?? process.env.DATA_DIR ?? path.resolve(here, "../data"),
    isProd,
    port,
    host: overrides.host ?? process.env.HOST ?? "127.0.0.1",
    allowedOrigins,
    allowedHosts,
    clientDistDir,
    trustProxy: overrides.trustProxy ?? process.env.TRUST_PROXY === "1",
    sessionTtlMs: overrides.sessionTtlMs ?? 7 * 24 * 60 * 60 * 1000,
    limits: { ...DEFAULT_LIMITS, ...overrides.limits },
  };
}
