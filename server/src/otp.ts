import crypto from "node:crypto";
import type { Db } from "./db.js";

/**
 * Email one-time codes (6 digits) for forgot-password recovery ("reset").
 *
 * - Only a salted SHA-256 hash of the code is stored (never the raw code).
 * - Single use: a successful verification atomically marks the row used.
 * - Max OTP_MAX_ATTEMPTS wrong guesses per code, after which the code is invalidated.
 * - Issuing a new code invalidates any previous unused code of the same purpose.
 * - Per-user cooldown + hourly cap stop email bombing even across many IPs.
 */
export type OtpPurpose = "reset";

export const OTP_LENGTH = 6;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
export const OTP_MAX_PER_HOUR = 6;


interface OtpRow {
  id: string;
  user_id: number;
  purpose: OtpPurpose;
  salt: string;
  code_hash: string;
  attempts: number;
  created_at: number;
  expires_at: number;
  used_at: number | null;
}

function hashCode(purpose: OtpPurpose, userId: number, salt: string, code: string): string {
  return crypto.createHash("sha256").update(`${purpose}:${userId}:${salt}:${code}`).digest("hex");
}

export function generateOtpCode(): string {
  return crypto.randomInt(0, 10 ** OTP_LENGTH).toString().padStart(OTP_LENGTH, "0");
}

export type IssueThrottle = { ok: true } | { ok: false; retryAfterSec: number };

/** Checks per-user cooldown / hourly cap before issuing a new code. */
export async function otpThrottle(db: Db, userId: number, purpose: OtpPurpose, now = Date.now()): Promise<IssueThrottle> {
  const last = await db.get<{ created_at: number }>(
    "SELECT created_at FROM password_otps WHERE user_id = ? AND purpose = ? ORDER BY created_at DESC LIMIT 1",
    userId,
    purpose
  );
  if (last && now - last.created_at < OTP_RESEND_COOLDOWN_MS) {
    return { ok: false, retryAfterSec: Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - last.created_at)) / 1000) };
  }
  const hour = await db.get<{ c: number; oldest: number | null }>(
    "SELECT COUNT(*) AS c, MIN(created_at) AS oldest FROM password_otps WHERE user_id = ? AND purpose = ? AND created_at > ?",
    userId,
    purpose,
    now - 60 * 60 * 1000
  );
  if (hour && Number(hour.c) >= OTP_MAX_PER_HOUR) {
    const oldest = Number(hour.oldest ?? now);
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((oldest + 60 * 60 * 1000 - now) / 1000)) };
  }
  return { ok: true };
}

/** Creates a fresh code (invalidating older unused ones) and returns the raw code + row id. */
export async function issueOtp(
  db: Db,
  userId: number,
  purpose: OtpPurpose,
  ttlMs: number,
  now = Date.now()
): Promise<{ id: string; code: string; expiresAt: number }> {
  await db.run(
    "UPDATE password_otps SET used_at = ? WHERE user_id = ? AND purpose = ? AND used_at IS NULL",
    now,
    userId,
    purpose
  );
  const id = crypto.randomBytes(16).toString("hex");
  const salt = crypto.randomBytes(16).toString("hex");
  const code = generateOtpCode();
  const expiresAt = now + ttlMs;
  await db.run(
    "INSERT INTO password_otps (id, user_id, purpose, salt, code_hash, attempts, created_at, expires_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)",
    id,
    userId,
    purpose,
    salt,
    hashCode(purpose, userId, salt, code),
    now,
    expiresAt
  );
  return { id, code, expiresAt };
}

/** Removes a code that could not be delivered (so it does not count toward cooldown). */
export async function discardOtp(db: Db, id: string): Promise<void> {
  await db.run("DELETE FROM password_otps WHERE id = ?", id);
}

export type OtpCheck =
  | { ok: true; otpId: string }
  | { ok: false; reason: "missing" | "expired" | "mismatch" | "exhausted"; attemptsLeft: number };

/**
 * Verifies a code WITHOUT consuming it (so a later validation error, e.g. weak new password,
 * does not burn the code). Wrong guesses are counted; reaching the limit invalidates the code.
 * Call `consumeOtp` right before applying the password change.
 */
export async function checkOtp(
  db: Db,
  userId: number,
  purpose: OtpPurpose,
  code: string,
  now = Date.now()
): Promise<OtpCheck> {
  const row = await db.get<OtpRow>(
    "SELECT * FROM password_otps WHERE user_id = ? AND purpose = ? AND used_at IS NULL ORDER BY created_at DESC LIMIT 1",
    userId,
    purpose
  );
  if (!row) return { ok: false, reason: "missing", attemptsLeft: 0 };
  if (row.expires_at <= now) {
    await db.run("UPDATE password_otps SET used_at = ? WHERE id = ? AND used_at IS NULL", now, row.id);
    return { ok: false, reason: "expired", attemptsLeft: 0 };
  }
  if (row.attempts >= OTP_MAX_ATTEMPTS) {
    await db.run("UPDATE password_otps SET used_at = ? WHERE id = ? AND used_at IS NULL", now, row.id);
    return { ok: false, reason: "exhausted", attemptsLeft: 0 };
  }

  const expected = Buffer.from(row.code_hash, "hex");
  const actual = Buffer.from(hashCode(purpose, userId, row.salt, code), "hex");
  const match = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  if (match) return { ok: true, otpId: row.id };

  const attempts = row.attempts + 1;
  if (attempts >= OTP_MAX_ATTEMPTS) {
    await db.run(
      "UPDATE password_otps SET attempts = ?, used_at = ? WHERE id = ? AND used_at IS NULL",
      attempts,
      now,
      row.id
    );
    return { ok: false, reason: "exhausted", attemptsLeft: 0 };
  }
  await db.run("UPDATE password_otps SET attempts = ? WHERE id = ?", attempts, row.id);
  return { ok: false, reason: "mismatch", attemptsLeft: OTP_MAX_ATTEMPTS - attempts };
}

/** Atomic single-use claim. Returns false if the code was already consumed concurrently. */
export async function consumeOtp(db: Db, otpId: string, now = Date.now()): Promise<boolean> {
  const res = await db.run(
    "UPDATE password_otps SET used_at = ? WHERE id = ? AND used_at IS NULL AND expires_at > ?",
    now,
    otpId,
    now
  );
  return res.changes === 1;
}
