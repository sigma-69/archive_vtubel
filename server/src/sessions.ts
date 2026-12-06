import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Response } from "express";
import type { AppConfig } from "./config.js";
import type { Db } from "./db.js";
import type { AuthContext, SessionRow, UserRow } from "./types.js";

export const SESSION_COOKIE = "sid";
const ABSOLUTE_FACTOR = 4;
const MAX_SESSIONS_PER_USER = 10;
const TOUCH_INTERVAL_MS = 60_000;

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = Object.create(null);
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const name = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (name && !(name in out)) {
      try {
        out[name] = decodeURIComponent(value);
      } catch {
        out[name] = value;
      }
    }
  }
  return out;
}

export function setSessionCookie(res: Response, token: string, config: AppConfig) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: config.isProd,
    path: "/",
    maxAge: config.sessionTtlMs,
  });
}

export function clearSessionCookie(res: Response, config: AppConfig) {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    sameSite: "strict",
    secure: config.isProd,
    path: "/",
  });
}

export async function createSession(db: Db, userId: number, config: AppConfig) {
  const token = newToken();
  const csrf = newToken();
  const now = Date.now();
  await db.run(
    "INSERT INTO sessions (id, user_id, csrf_token, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
    hashToken(token),
    userId,
    csrf,
    now,
    now,
    now + config.sessionTtlMs * ABSOLUTE_FACTOR
  );
  // Cap concurrent sessions per user: oldest ones are evicted first.
  await db.run(
    `DELETE FROM sessions WHERE user_id = ? AND id NOT IN (
       SELECT id FROM sessions WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?)`,
    userId,
    userId,
    MAX_SESSIONS_PER_USER
  );
  return { token, csrf };
}

export async function deleteSessionByToken(db: Db, token: string): Promise<void> {
  await db.run("DELETE FROM sessions WHERE id = ?", hashToken(token));
}

export async function deleteUserSessions(
  db: Db,
  userId: number,
  exceptSessionId?: string
): Promise<number> {
  if (exceptSessionId) {
    const res = await db.run(
      "DELETE FROM sessions WHERE user_id = ? AND id <> ?",
      userId,
      exceptSessionId
    );
    return res.changes;
  }
  const res = await db.run("DELETE FROM sessions WHERE user_id = ?", userId);
  return res.changes;
}

export async function purgeExpiredSessions(db: Db, config: AppConfig): Promise<void> {
  const now = Date.now();
  await db.run(
    "DELETE FROM sessions WHERE expires_at < ? OR last_seen_at < ?",
    now,
    now - config.sessionTtlMs
  );
  await db.run("DELETE FROM password_reset_tokens WHERE expires_at < ? OR used_at IS NOT NULL", now);
  // Keep spent OTP rows for 1h so the per-user hourly cap still counts them.
  await db.run("DELETE FROM password_otps WHERE created_at < ?", now - 60 * 60 * 1000);
}

export async function lookupSession(
  db: Db,
  token: string,
  config: AppConfig
): Promise<AuthContext | null> {
  if (token.length < 20 || token.length > 128) return null;
  const id = hashToken(token);
  const session = await db.get<SessionRow>("SELECT * FROM sessions WHERE id = ?", id);
  if (!session) return null;

  const now = Date.now();
  if (session.expires_at < now || session.last_seen_at < now - config.sessionTtlMs) {
    await db.run("DELETE FROM sessions WHERE id = ?", id);
    return null;
  }

  const user = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", session.user_id);
  if (!user || user.status !== "active") {
    await deleteUserSessions(db, session.user_id);
    return null;
  }

  if (now - session.last_seen_at > TOUCH_INTERVAL_MS) {
    await db.run("UPDATE sessions SET last_seen_at = ? WHERE id = ?", now, id);
    session.last_seen_at = now;
  }
  return { user, session };
}
