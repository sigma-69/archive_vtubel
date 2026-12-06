import type { ErrorRequestHandler, NextFunction, Request, RequestHandler, Response } from "express";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import type { AppConfig } from "./config.js";
import type { Db } from "./db.js";
import { ApiError } from "./errors.js";
import { lookupSession, parseCookies, safeEqual, SESSION_COOKIE } from "./sessions.js";
import type { AuthContext } from "./types.js";

export function getAuth(res: Response): AuthContext | null {
  return (res.locals.auth as AuthContext | null | undefined) ?? null;
}

export function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  extra?: Record<string, unknown>
) {
  res.status(status).json({ error: { code, message, ...(extra ?? {}) } });
}

/** Rejects requests whose Host header is not whitelisted (DNS-rebinding / host-header attacks). */
export function hostGuard(config: AppConfig): RequestHandler {
  return (req, res, next) => {
    const host = (req.headers.host ?? "").toLowerCase();
    if (!config.allowedHosts.includes(host)) {
      return sendError(res, 403, "host_not_allowed", "Host không được phép.");
    }
    next();
  };
}

export function extraHeaders(): RequestHandler {
  return (_req, res, next) => {
    res.setHeader("X-Robots-Tag", "noai, noimageai");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
    next();
  };
}

export function noStore(): RequestHandler {
  return (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  };
}

export function authenticate(db: Db, config: AppConfig): RequestHandler {
  return async (req, res, next) => {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    res.locals.sessionToken = token ?? null;
    res.locals.auth = token ? await lookupSession(db, token, config) : null;
    next();
  };
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF defence in depth:
 *  1. SameSite=Strict session cookie
 *  2. Origin / Sec-Fetch-Site validation on every state-changing request
 *  3. Per-session secret token in the X-CSRF-Token header for authenticated mutations
 */
export function csrfGuard(config: AppConfig): RequestHandler {
  return (req, res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();

    const origin = req.headers.origin;
    if (origin !== undefined && !config.allowedOrigins.includes(origin)) {
      return sendError(res, 403, "csrf_origin", "Nguồn yêu cầu không hợp lệ.");
    }
    if (origin === undefined && typeof req.headers.referer === "string") {
      try {
        const refOrigin = new URL(req.headers.referer).origin;
        if (!config.allowedOrigins.includes(refOrigin)) {
          return sendError(res, 403, "csrf_origin", "Nguồn yêu cầu không hợp lệ.");
        }
      } catch {
        return sendError(res, 403, "csrf_origin", "Nguồn yêu cầu không hợp lệ.");
      }
    }
    if (req.headers["sec-fetch-site"] === "cross-site") {
      return sendError(res, 403, "csrf_origin", "Nguồn yêu cầu không hợp lệ.");
    }

    const auth = getAuth(res);
    if (auth) {
      const sent = req.headers["x-csrf-token"];
      if (typeof sent !== "string" || !safeEqual(sent, auth.session.csrf_token)) {
        return sendError(res, 403, "csrf_token", "Thiếu hoặc sai mã bảo vệ CSRF.");
      }
    }
    next();
  };
}

export const requireAuth: RequestHandler = (_req, res, next) => {
  if (!getAuth(res)) return sendError(res, 401, "unauthenticated", "Bạn cần đăng nhập.");
  next();
};

export const requireArtist: RequestHandler = (_req, res, next) => {
  const auth = getAuth(res);
  if (!auth) return sendError(res, 401, "unauthenticated", "Bạn cần đăng nhập.");
  if (auth.user.is_artist !== 1 && auth.user.role !== "superadmin") {
    return sendError(
      res,
      403,
      "artist_required",
      "Chỉ tài khoản có quyền Họa sĩ mới được đăng tranh vào Phòng Tranh."
    );
  }
  next();
};

/** Grants access to any staff role (`mod`, `admin`, `superadmin`). */
export const requireStaff: RequestHandler = (_req, res, next) => {
  const auth = getAuth(res);
  if (!auth) return sendError(res, 401, "unauthenticated", "Bạn cần đăng nhập.");
  if (auth.user.role !== "mod" && auth.user.role !== "admin" && auth.user.role !== "superadmin") {
    return sendError(res, 403, "forbidden", "Bạn không có quyền truy cập khu vực quản lý.");
  }
  next();
};

/** Grants content/community moderation rights (`mod` or `superadmin` only — `admin` manages settings). */
export const requireModerator: RequestHandler = (_req, res, next) => {
  const auth = getAuth(res);
  if (!auth) return sendError(res, 401, "unauthenticated", "Bạn cần đăng nhập.");
  if (auth.user.role !== "mod" && auth.user.role !== "superadmin") {
    return sendError(
      res,
      403,
      "forbidden",
      "Chức năng kiểm duyệt nội dung thuộc quyền Kiểm duyệt viên (Mod) hoặc Quản trị tối cao."
    );
  }
  next();
};

/** Grants system settings & staff management rights (`admin` or `superadmin` only). */
export const requireSystemAdmin: RequestHandler = (_req, res, next) => {
  const auth = getAuth(res);
  if (!auth) return sendError(res, 401, "unauthenticated", "Bạn cần đăng nhập.");
  if (auth.user.role !== "admin" && auth.user.role !== "superadmin") {
    return sendError(
      res,
      403,
      "forbidden",
      "Chức năng cấu hình hệ thống thuộc quyền Quản trị hệ thống (Admin) hoặc Quản trị tối cao."
    );
  }
  next();
};

export const requireSuperadmin: RequestHandler = (_req, res, next) => {
  const auth = getAuth(res);
  if (!auth) return sendError(res, 401, "unauthenticated", "Bạn cần đăng nhập.");
  if (auth.user.role !== "superadmin") {
    return sendError(res, 403, "forbidden", "Bạn không có quyền thực hiện thao tác này.");
  }
  next();
};

function formatWaitVi(seconds: number): string {
  const s = Math.max(1, Math.ceil(seconds));
  if (s < 60) return `${s} giây`;
  const mins = Math.ceil(s / 60);
  if (mins < 60) return `${mins} phút`;
  const hours = Math.ceil(mins / 60);
  return `${hours} giờ`;
}

function limiter(
  windowMs: number,
  limit: number,
  buildMessage: (waitText: string, limitCount: number, windowMinutes: number) => string
) {
  const windowMinutes = Math.max(1, Math.round(windowMs / 60_000));
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (req, res) => {
      const resetTime = (req as Request & { rateLimit?: { resetTime?: Date } }).rateLimit?.resetTime;
      const retryAfterSec = resetTime
        ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
        : Math.max(1, Math.ceil(windowMs / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      sendError(
        res,
        429,
        "rate_limited",
        buildMessage(formatWaitVi(retryAfterSec), limit, windowMinutes),
        { retryAfterSec }
      );
    },
  });
}

export function createLimiters(config: AppConfig) {
  const l = config.limits;
  return {
    api: limiter(
      l.apiWindowMs,
      l.apiPerIp,
      (wait, max, mins) =>
        `Bạn thao tác quá nhanh (giới hạn ${max} lượt / ${mins} phút). Vui lòng đợi khoảng ${wait} rồi thử lại.`
    ),
    login: limiter(
      l.loginWindowMs,
      l.loginPerIp,
      (wait, max, mins) =>
        `Quá nhiều lần đăng nhập hoặc đổi mật khẩu (tối đa ${max} lần / ${mins} phút). Vui lòng thử lại sau khoảng ${wait}.`
    ),
    register: limiter(
      l.registerWindowMs,
      l.registerPerIp,
      (wait, max, mins) =>
        `Địa chỉ mạng này đã đăng ký quá nhiều tài khoản (tối đa ${max} lần / ${mins} phút). Vui lòng thử lại sau khoảng ${wait}.`
    ),
    forgotPassword: limiter(
      l.forgotPasswordWindowMs,
      l.forgotPasswordPerIp,
      (wait, max, mins) =>
        `Bạn đã gửi quá nhiều yêu cầu đặt lại mật khẩu (tối đa ${max} lần / ${mins} phút). Vui lòng đợi khoảng ${wait} rồi thử lại.`
    ),
  };
}

export function createErrorHandler(config?: AppConfig): ErrorRequestHandler {
  const maxMb = Math.round((config?.limits.maxUploadBytes ?? 12 * 1024 * 1024) / (1024 * 1024));
  return (err, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);

    if (err instanceof ApiError) {
      res.status(err.status).json({
        error: { code: err.code, message: err.message, ...(err.fields ? { fields: err.fields } : {}) },
      });
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return sendError(
          res,
          413,
          "file_too_large",
          `Ảnh vượt quá dung lượng tối đa ${maxMb} MB. Hãy nén nhẹ ảnh hoặc giảm kích thước rồi tải lại.`
        );
      }
      return sendError(
        res,
        400,
        "bad_upload",
        "Yêu cầu tải ảnh không hợp lệ (chỉ tải 1 tệp ảnh mỗi lần)."
      );
    }
    const status = typeof err?.status === "number" ? err.status : undefined;
    if (status === 413) {
      return sendError(res, 413, "payload_too_large", "Dữ liệu gửi lên vượt quá giới hạn cho phép.");
    }
    if (status && status >= 400 && status < 500) {
      return sendError(res, 400, "bad_request", "Yêu cầu không hợp lệ.");
    }
    console.error("[unhandled]", err instanceof Error ? err.message : "unknown error");
    sendError(res, 500, "internal", "Đã có lỗi xảy ra, vui lòng thử lại sau.");
  };
}

export const errorHandler: ErrorRequestHandler = createErrorHandler();
