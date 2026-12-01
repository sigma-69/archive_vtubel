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

export function sendError(res: Response, status: number, code: string, message: string) {
  res.status(status).json({ error: { code, message } });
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
  return (req, res, next) => {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    res.locals.sessionToken = token ?? null;
    res.locals.auth = token ? lookupSession(db, token, config) : null;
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
  if (auth.user.role !== "artist" && auth.user.role !== "mod" && auth.user.role !== "superadmin") {
    return sendError(
      res,
      403,
      "artist_required",
      "Chỉ Họa sĩ đã xác minh mới được đăng tranh vào Phòng Tranh."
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

function limiter(windowMs: number, limit: number, message: string) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_req, res) => sendError(res, 429, "rate_limited", message),
  });
}

export function createLimiters(config: AppConfig) {
  const l = config.limits;
  return {
    api: limiter(l.apiWindowMs, l.apiPerIp, "Bạn thao tác quá nhanh, hãy thử lại sau ít phút."),
    login: limiter(
      l.loginWindowMs,
      l.loginPerIp,
      "Quá nhiều lần đăng nhập, hãy thử lại sau ít phút."
    ),
    register: limiter(
      l.registerWindowMs,
      l.registerPerIp,
      "Quá nhiều lần đăng ký từ địa chỉ này, hãy thử lại sau."
    ),
  };
}

export const errorHandler: ErrorRequestHandler = (err, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) return next(err);

  if (err instanceof ApiError) {
    res.status(err.status).json({
      error: { code: err.code, message: err.message, ...(err.fields ? { fields: err.fields } : {}) },
    });
    return;
  }
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return sendError(res, 413, "file_too_large", "Ảnh quá lớn (tối đa 12MB).");
    }
    return sendError(res, 400, "bad_upload", "Yêu cầu tải ảnh không hợp lệ.");
  }
  const status = typeof err?.status === "number" ? err.status : undefined;
  if (status === 413) return sendError(res, 413, "payload_too_large", "Dữ liệu gửi lên quá lớn.");
  if (status && status >= 400 && status < 500) {
    return sendError(res, 400, "bad_request", "Yêu cầu không hợp lệ.");
  }
  console.error("[unhandled]", err instanceof Error ? err.message : "unknown error");
  sendError(res, 500, "internal", "Đã có lỗi xảy ra, vui lòng thử lại sau.");
};
