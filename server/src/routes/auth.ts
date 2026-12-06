import { Router } from "express";
import multer from "multer";
import type { AppConfig } from "../config.js";
import type { Db } from "../db.js";
import { ApiError } from "../errors.js";
import { processAvatar } from "../images.js";
import type { Mailer } from "../mailer.js";
import type { createLimiters } from "../middleware.js";
import { getAuth, requireAuth, sendError } from "../middleware.js";
import {
  hashPassword,
  passwordPolicyError,
  verifyAgainstDummy,
  verifyPassword,
} from "../password.js";
import {
  clearSessionCookie,
  createSession,
  deleteSessionByToken,
  deleteUserSessions,
  setSessionCookie,
} from "../sessions.js";
import {
  assertStorageQuota,
  audit,
  createUser,
  findUserByIdentifier,
  getSiteSettings,
  newFileKey,
  parseInput,
  publicUser,
} from "../services.js";
import type { MediaStorage } from "../storage.js";
import type { UserRow } from "../types.js";
import {
  checkOtp,
  consumeOtp,
  discardOtp,
  issueOtp,
  otpThrottle,
} from "../otp.js";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  isReservedUsername,
  loginSchema,
  profileUpdateSchema,
  registerSchema,
  resetPasswordSchema,
} from "../validators.js";

const LOGIN_FAILED = "Thông tin đăng nhập không đúng, hoặc tài khoản tạm khóa do nhập sai nhiều lần.";
const RESET_REQUEST_OK =
  "Nếu email này khớp với một tài khoản đang hoạt động, chúng tôi đã gửi mã xác minh 6 số (hiệu lực 10 phút). Hãy kiểm tra cả hộp thư Spam.";
const RESET_OTP_INVALID =
  "Mã xác minh không đúng, đã hết hạn hoặc đã bị vô hiệu. Hãy kiểm tra lại hoặc gửi mã mới.";
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

export function authRoutes(
  db: Db,
  config: AppConfig,
  limiters: ReturnType<typeof createLimiters>,
  storage: MediaStorage,
  mailer: Mailer
): Router {
  const router = Router();

  const avatarUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_AVATAR_BYTES,
      files: 1,
      fields: 2,
      parts: 4,
      headerPairs: 40,
    },
  });

  router.get("/me", (_req, res) => {
    const auth = getAuth(res);
    if (!auth) return void res.json({ user: null, csrfToken: null });
    res.json({ user: publicUser(auth.user), csrfToken: auth.session.csrf_token });
  });

  router.post("/register", limiters.register, async (req, res) => {
    if (!(await getSiteSettings(db)).registrationOpen) {
      return sendError(
        res,
        403,
        "registration_closed",
        "Hệ thống đang tạm đóng đăng ký tài khoản mới."
      );
    }
    const body = parseInput(registerSchema, req.body);

    if (isReservedUsername(body.username)) {
      const msg = "Tên đăng nhập này không khả dụng.";
      throw new ApiError(400, "validation", msg, { username: msg });
    }
    const policy = passwordPolicyError(body.password, { username: body.username, email: body.email });
    if (policy) throw new ApiError(400, "validation", policy, { password: policy });

    const user = await createUser(db, {
      username: body.username,
      email: body.email,
      password: body.password,
      role: "user",
    });

    const presented = res.locals.sessionToken as string | null;
    if (presented) await deleteSessionByToken(db, presented);
    const { token, csrf } = await createSession(db, user.id, config);
    setSessionCookie(res, token, config);
    await audit(db, user.id, "user.register", String(user.id));
    res.status(201).json({ user: publicUser(user), csrfToken: csrf });
  });

  router.post("/login", limiters.login, async (req, res) => {
    const body = parseInput(loginSchema, req.body);
    const user = await findUserByIdentifier(db, body.identifier);
    const now = Date.now();

    if (!user || user.locked_until > now) {
      await verifyAgainstDummy(body.password);
      return sendError(res, 401, "invalid_credentials", LOGIN_FAILED);
    }

    const ok = await verifyPassword(body.password, user.password_hash);
    if (!ok) {
      const failed = user.failed_logins + 1;
      if (failed >= config.limits.maxFailedLogins) {
        await db.run(
          "UPDATE users SET failed_logins = 0, locked_until = ? WHERE id = ?",
          now + config.limits.lockMs,
          user.id
        );
        await audit(db, user.id, "user.locked", String(user.id));
      } else {
        await db.run("UPDATE users SET failed_logins = ? WHERE id = ?", failed, user.id);
      }
      return sendError(res, 401, "invalid_credentials", LOGIN_FAILED);
    }

    if (user.status !== "active") {
      return sendError(res, 403, "account_disabled", "Tài khoản này đã bị khóa.");
    }

    await db.run("UPDATE users SET failed_logins = 0, locked_until = 0 WHERE id = ?", user.id);

    // Session fixation defence: never reuse a presented token, always mint a new one.
    const presented = res.locals.sessionToken as string | null;
    if (presented) await deleteSessionByToken(db, presented);
    const { token, csrf } = await createSession(db, user.id, config);
    setSessionCookie(res, token, config);
    await audit(db, user.id, "user.login", String(user.id));
    res.json({ user: publicUser(user), csrfToken: csrf });
  });

  router.post("/logout", requireAuth, async (_req, res) => {
    const auth = getAuth(res)!;
    await db.run("DELETE FROM sessions WHERE id = ?", auth.session.id);
    clearSessionCookie(res, config);
    res.json({ ok: true });
  });

  router.post("/profile", requireAuth, async (req, res) => {
    const auth = getAuth(res)!;
    const body = parseInput(profileUpdateSchema, req.body);
    const displayName = body.displayName !== undefined ? body.displayName : auth.user.display_name;
    const canSetCommission = auth.user.is_artist === 1 || auth.user.role === "superadmin";
    const commissionStatus =
      body.commissionStatus !== undefined && canSetCommission
        ? body.commissionStatus
        : auth.user.commission_status;

    await db.run(
      "UPDATE users SET display_name = ?, bio = ?, social_url = ?, commission_status = ? WHERE id = ?",
      displayName,
      body.bio,
      body.socialUrl,
      commissionStatus,
      auth.user.id
    );
    await audit(db, auth.user.id, "user.profile_update", String(auth.user.id));
    const updated = {
      ...auth.user,
      display_name: displayName,
      bio: body.bio,
      social_url: body.socialUrl,
      commission_status: commissionStatus,
    };
    res.json({ user: publicUser(updated) });
  });

  router.post(
    "/avatar",
    requireAuth,
    (req, res, next) => {
      avatarUpload.single("avatar")(req, res, (err) => {
        if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
          return sendError(
            res,
            413,
            "file_too_large",
            "Ảnh đại diện vượt quá dung lượng tối đa 5 MB. Hãy chọn ảnh nhẹ hơn rồi thử lại."
          );
        }
        next(err);
      });
    },
    async (req, res) => {
    const auth = getAuth(res)!;
    if (!req.file) {
      throw new ApiError(400, "missing_file", "Hãy chọn một ảnh đại diện (JPG, PNG hoặc WebP).");
    }

    const provider = storage.communityProvider;
    await assertStorageQuota(db, config, provider);
    const processed = await processAvatar(req.file.buffer);
    await assertStorageQuota(db, config, provider, processed.bytes);

    const newKey = newFileKey();
    const prevKey = auth.user.avatar_key;
    const prevProvider = auth.user.avatar_provider;

    await storage.putSingle(provider, newKey, processed.data);
    try {
      await db.run(
        "UPDATE users SET avatar_key = ?, avatar_provider = ? WHERE id = ?",
        newKey,
        provider,
        auth.user.id
      );
    } catch (err) {
      await storage.deleteSingle(provider, newKey);
      throw err;
    }

    if (prevKey) {
      await storage.deleteSingle(prevProvider, prevKey);
    }
    await audit(db, auth.user.id, "user.avatar_update", String(auth.user.id));
    res.json({
      user: publicUser({ ...auth.user, avatar_key: newKey, avatar_provider: provider }),
    });
  });

  router.delete("/avatar", requireAuth, async (_req, res) => {
    const auth = getAuth(res)!;
    const prevKey = auth.user.avatar_key;
    const prevProvider = auth.user.avatar_provider;

    await db.run("UPDATE users SET avatar_key = NULL WHERE id = ?", auth.user.id);
    if (prevKey) {
      await storage.deleteSingle(prevProvider, prevKey);
    }
    await audit(db, auth.user.id, "user.avatar_remove", String(auth.user.id));
    res.json({ user: publicUser({ ...auth.user, avatar_key: null }) });
  });

  const otpTtlMinutes = () => Math.max(1, Math.round(config.passwordResetTtlMs / 60_000));

  /** Logged-in password change: verify current password, rotate all sessions, and send alert email. */
  router.post("/change-password", requireAuth, limiters.login, async (req, res) => {
    const auth = getAuth(res)!;
    const body = parseInput(changePasswordSchema, req.body);

    const ok = await verifyPassword(body.currentPassword, auth.user.password_hash);
    if (!ok) {
      const msg = "Mật khẩu hiện tại không đúng.";
      throw new ApiError(400, "validation", msg, { currentPassword: msg });
    }
    const policy = passwordPolicyError(body.newPassword, {
      username: auth.user.username,
      email: auth.user.email,
    });
    if (policy) throw new ApiError(400, "validation", policy, { newPassword: policy });

    if (await verifyPassword(body.newPassword, auth.user.password_hash)) {
      const msg = "Mật khẩu mới phải khác mật khẩu hiện tại.";
      throw new ApiError(400, "validation", msg, { newPassword: msg });
    }

    const hash = await hashPassword(body.newPassword);
    await db.run("UPDATE users SET password_hash = ? WHERE id = ?", hash, auth.user.id);
    // Rotate ALL sessions (including the current one) on credential change per OWASP guidelines.
    await deleteUserSessions(db, auth.user.id);
    const { token, csrf } = await createSession(db, auth.user.id, config);
    setSessionCookie(res, token, config);
    await audit(db, auth.user.id, "user.password_change", String(auth.user.id));

    await mailer
      .sendPasswordChangedNotice({
        to: auth.user.email,
        username: auth.user.username,
        method: "change",
      })
      .catch((err) =>
        console.error("[mailer] password-change notice failed:", err instanceof Error ? err.message : err)
      );

    res.json({ ok: true, csrfToken: csrf });
  });

  /**
   * OWASP-compliant forgot-password (email OTP):
   * - Identical HTTP 200 response regardless of whether the email exists, is banned, or is in cooldown.
   * - Emails a 6-digit single-use code; only a salted hash is stored (10-minute TTL, 5 wrong tries max).
   */
  router.post("/forgot-password", limiters.forgotPassword, async (req, res) => {
    const body = parseInput(forgotPasswordSchema, req.body);
    const user = await db.get<UserRow>(
      "SELECT * FROM users WHERE email = ? COLLATE NOCASE",
      body.email.toLowerCase()
    );

    if (!user || user.status !== "active") {
      await verifyAgainstDummy(body.email);
      return void res.json({ ok: true, message: RESET_REQUEST_OK });
    }

    const throttle = await otpThrottle(db, user.id, "reset");
    if (!throttle.ok) {
      return void res.json({ ok: true, message: RESET_REQUEST_OK });
    }

    const otp = await issueOtp(db, user.id, "reset", config.passwordResetTtlMs);
    try {
      await mailer.sendPasswordOtp({
        to: user.email,
        username: user.username,
        code: otp.code,
        purpose: "reset",
        ttlMinutes: otpTtlMinutes(),
      });
      await audit(db, user.id, "user.password_reset_requested", String(user.id));
    } catch (err) {
      await discardOtp(db, otp.id);
      console.error("[mailer] password-reset OTP send failed:", err instanceof Error ? err.message : err);
    }

    res.json({ ok: true, message: RESET_REQUEST_OK });
  });

  /** Completes forgot-password with email + OTP + new password. Errors never reveal whether the email exists. */
  router.post("/reset-password", limiters.login, async (req, res) => {
    const body = parseInput(resetPasswordSchema, req.body);
    const user = await db.get<UserRow>(
      "SELECT * FROM users WHERE email = ? COLLATE NOCASE",
      body.email.toLowerCase()
    );

    if (!user || user.status !== "active") {
      throw new ApiError(400, "invalid_otp", RESET_OTP_INVALID, { code: RESET_OTP_INVALID });
    }

    const check = await checkOtp(db, user.id, "reset", body.code);
    if (!check.ok) {
      // Same generic message as the unknown-email branch (no attempts counter) to avoid enumeration.
      throw new ApiError(400, "invalid_otp", RESET_OTP_INVALID, { code: RESET_OTP_INVALID });
    }

    const policy = passwordPolicyError(body.newPassword, {
      username: user.username,
      email: user.email,
    });
    if (policy) throw new ApiError(400, "validation", policy, { newPassword: policy });

    if (await verifyPassword(body.newPassword, user.password_hash)) {
      const msg = "Mật khẩu mới phải khác mật khẩu hiện tại.";
      throw new ApiError(400, "validation", msg, { newPassword: msg });
    }

    // Atomic single-use claim prevents concurrent double-redemption.
    if (!(await consumeOtp(db, check.otpId))) {
      throw new ApiError(400, "invalid_otp", RESET_OTP_INVALID, { code: RESET_OTP_INVALID });
    }

    const hash = await hashPassword(body.newPassword);
    await db.run(
      "UPDATE users SET password_hash = ?, failed_logins = 0, locked_until = 0 WHERE id = ?",
      hash,
      user.id
    );
    await deleteUserSessions(db, user.id);
    clearSessionCookie(res, config);
    await audit(db, user.id, "user.password_reset_complete", String(user.id));

    await mailer
      .sendPasswordChangedNotice({
        to: user.email,
        username: user.username,
        method: "reset",
      })
      .catch((err) =>
        console.error("[mailer] password-reset notice failed:", err instanceof Error ? err.message : err)
      );

    res.json({
      ok: true,
      message: "Đặt lại mật khẩu thành công! Mọi phiên cũ đã đăng xuất, bạn có thể đăng nhập bằng mật khẩu mới.",
    });
  });

  return router;
}
