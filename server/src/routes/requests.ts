import { Router } from "express";
import type { Db } from "../db.js";
import { ApiError } from "../errors.js";
import { getAuth, requireAuth } from "../middleware.js";
import { audit, parseInput, toRoleRequestDto } from "../services.js";
import type { RoleRequestRow } from "../types.js";
import { roleRequestCreateSchema } from "../validators.js";

/**
 * Self-service capability & verification request workflow:
 *  - `artist_upgrade`: any non-artist account (`user`, `mod`, `admin`) applies for `is_artist` (portfolio URL required)
 *  - `verified_badge`: any unverified non-superadmin account requests the blue checkmark
 */
export function requestRoutes(db: Db): Router {
  const router = Router();
  router.use(requireAuth);

  router.get("/mine", async (_req, res) => {
    const auth = getAuth(res)!;
    const rows = await db.all<RoleRequestRow>(
      "SELECT * FROM role_requests WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 20",
      auth.user.id
    );
    res.json({ items: rows.map(toRoleRequestDto) });
  });

  router.post("/", async (req, res) => {
    const auth = getAuth(res)!;
    const body = parseInput(roleRequestCreateSchema, req.body);

    if (body.type === "artist_upgrade") {
      if (auth.user.is_artist === 1 || auth.user.role === "superadmin") {
        throw new ApiError(409, "already_artist", "Tài khoản này đã có quyền Họa sĩ rồi.");
      }
      if (!body.portfolioUrl) {
        const msg = "Hãy cung cấp liên kết trang vẽ (X, Pixiv, ArtStation...) để xác minh.";
        throw new ApiError(400, "validation", msg, { portfolioUrl: msg });
      }
    } else {
      if (auth.user.verified === 1 || auth.user.role === "superadmin") {
        throw new ApiError(409, "already_verified", "Tài khoản của bạn đã có Tích xanh rồi.");
      }
      if (!body.note && !body.portfolioUrl && !auth.user.social_url) {
        const msg = "Hãy ghi ngắn gọn lý do hoặc kèm liên kết xác minh.";
        throw new ApiError(400, "validation", msg, { note: msg });
      }
    }

    const portfolioUrl = body.portfolioUrl || auth.user.social_url;
    const displayName = body.displayName || auth.user.display_name;

    try {
      const result = await db.run(
        `INSERT INTO role_requests (user_id, type, display_name, portfolio_url, note, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
        auth.user.id,
        body.type,
        displayName,
        portfolioUrl,
        body.note,
        Date.now()
      );

      const row = (await db.get<RoleRequestRow>(
        "SELECT * FROM role_requests WHERE id = ?",
        result.lastInsertRowid
      ))!;

      await audit(db, auth.user.id, `request.submit.${body.type}`, String(row.id));
      res.status(201).json({ item: toRoleRequestDto(row) });
    } catch (err) {
      if (err instanceof Error && /UNIQUE/i.test(err.message)) {
        throw new ApiError(409, "request_pending", "Bạn đã có một yêu cầu cùng loại đang chờ duyệt.");
      }
      throw err;
    }
  });

  return router;
}
