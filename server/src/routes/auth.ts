import { Router } from "express";
import type { AppConfig } from "../config.js";
import type { Db } from "../db.js";
import { ApiError } from "../errors.js";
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
import { audit, createUser, findUserByIdentifier, parseInput, publicUser } from "../services.js";
import {
  changePasswordSchema,
  isReservedUsername,
  loginSchema,
  profileUpdateSchema,
  registerSchema,
} from "../validators.js";

const LOGIN_FAILED = "Thông tin đăng nhập không đúng, hoặc tài khoản tạm khóa do nhập sai nhiều lần.";

export function authRoutes(
  db: Db,
  config: AppConfig,
  limiters: ReturnType<typeof createLimiters>
): Router {
  const router = Router();

  router.get("/me", (_req, res) => {
    const auth = getAuth(res);
    if (!auth) return void res.json({ user: null, csrfToken: null });
    res.json({ user: publicUser(auth.user), csrfToken: auth.session.csrf_token });
  });

  router.post("/register", limiters.register, async (req, res) => {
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
    if (presented) deleteSessionByToken(db, presented);
    const { token, csrf } = createSession(db, user.id, config);
    setSessionCookie(res, token, config);
    audit(db, user.id, "user.register", String(user.id));
    res.status(201).json({ user: publicUser(user), csrfToken: csrf });
  });

  router.post("/login", limiters.login, async (req, res) => {
    const body = parseInput(loginSchema, req.body);
    const user = findUserByIdentifier(db, body.identifier);
    const now = Date.now();

    if (!user || user.locked_until > now) {
      await verifyAgainstDummy(body.password);
      return sendError(res, 401, "invalid_credentials", LOGIN_FAILED);
    }

    const ok = await verifyPassword(body.password, user.password_hash);
    if (!ok) {
      const failed = user.failed_logins + 1;
      if (failed >= config.limits.maxFailedLogins) {
        db.prepare("UPDATE users SET failed_logins = 0, locked_until = ? WHERE id = ?").run(
          now + config.limits.lockMs,
          user.id
        );
        audit(db, user.id, "user.locked", String(user.id));
      } else {
        db.prepare("UPDATE users SET failed_logins = ? WHERE id = ?").run(failed, user.id);
      }
      return sendError(res, 401, "invalid_credentials", LOGIN_FAILED);
    }

    if (user.status !== "active") {
      return sendError(res, 403, "account_disabled", "Tài khoản này đã bị khóa.");
    }

    db.prepare("UPDATE users SET failed_logins = 0, locked_until = 0 WHERE id = ?").run(user.id);

    // Session fixation defence: never reuse a presented token, always mint a new one.
    const presented = res.locals.sessionToken as string | null;
    if (presented) deleteSessionByToken(db, presented);
    const { token, csrf } = createSession(db, user.id, config);
    setSessionCookie(res, token, config);
    audit(db, user.id, "user.login", String(user.id));
    res.json({ user: publicUser(user), csrfToken: csrf });
  });

  router.post("/logout", requireAuth, (_req, res) => {
    const auth = getAuth(res)!;
    db.prepare("DELETE FROM sessions WHERE id = ?").run(auth.session.id);
    clearSessionCookie(res, config);
    res.json({ ok: true });
  });

  router.post("/profile", requireAuth, (req, res) => {
    const auth = getAuth(res)!;
    const body = parseInput(profileUpdateSchema, req.body);
    db.prepare("UPDATE users SET bio = ?, social_url = ? WHERE id = ?").run(
      body.bio,
      body.socialUrl,
      auth.user.id
    );
    audit(db, auth.user.id, "user.profile_update", String(auth.user.id));
    const updated = { ...auth.user, bio: body.bio, social_url: body.socialUrl };
    res.json({ user: publicUser(updated) });
  });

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

    const hash = await hashPassword(body.newPassword);
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hash, auth.user.id);
    // Rotate ALL sessions (including the current one) on credential change per OWASP guidelines.
    deleteUserSessions(db, auth.user.id);
    const { token, csrf } = createSession(db, auth.user.id, config);
    setSessionCookie(res, token, config);
    audit(db, auth.user.id, "user.password_change", String(auth.user.id));
    res.json({ ok: true, csrfToken: csrf });
  });

  return router;
}
