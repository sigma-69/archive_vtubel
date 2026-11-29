import { Router } from "express";
import type { AppConfig } from "../config.js";
import type { Db } from "../db.js";
import { ApiError } from "../errors.js";
import { getAuth, requireSuperadmin, sendError } from "../middleware.js";
import { deleteUserSessions } from "../sessions.js";
import { audit, getArtwork, listArtworks, parseInput, toArtworkDto } from "../services.js";
import type { UserRow } from "../types.js";
import { ARTWORK_ID, listQuerySchema, reviewSchema, userStatusSchema } from "../validators.js";
import { removeArtworkFiles } from "./artworks.js";

export function adminRoutes(db: Db, config: AppConfig): Router {
  const router = Router();
  router.use(requireSuperadmin);

  router.get("/stats", (_req, res) => {
    const count = (sql: string) => (db.prepare(sql).get() as unknown as { c: number }).c;
    res.json({
      pending: count("SELECT COUNT(*) AS c FROM artworks WHERE status = 'pending'"),
      approved: count("SELECT COUNT(*) AS c FROM artworks WHERE status = 'approved'"),
      rejected: count("SELECT COUNT(*) AS c FROM artworks WHERE status = 'rejected'"),
      users: count("SELECT COUNT(*) AS c FROM users WHERE role = 'user'"),
    });
  });

  router.get("/artworks", (req, res) => {
    const q = parseInput(listQuerySchema, req.query);
    const { rows, nextCursor } = listArtworks(db, {
      status: q.status,
      category: q.category,
      cursor: q.cursor,
      limit: q.limit ?? 24,
    });
    res.json({ items: rows.map((r) => toArtworkDto(r, true)), nextCursor });
  });

  router.post("/artworks/:id/review", (req, res) => {
    const auth = getAuth(res)!;
    const id = String(req.params.id);
    if (!ARTWORK_ID.test(id)) return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");
    const body = parseInput(reviewSchema, req.body);
    const row = getArtwork(db, id);
    if (!row) return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");

    const status = body.decision === "approve" ? "approved" : "rejected";
    db.prepare(
      "UPDATE artworks SET status = ?, reject_reason = ?, reviewed_at = ?, reviewed_by = ? WHERE id = ?"
    ).run(status, status === "rejected" ? body.reason : "", Date.now(), auth.user.id, id);
    audit(db, auth.user.id, `artwork.${body.decision}`, id, body.reason);
    res.json({ item: toArtworkDto(getArtwork(db, id)!, true) });
  });

  router.delete("/artworks/:id", (req, res) => {
    const auth = getAuth(res)!;
    const id = String(req.params.id);
    if (!ARTWORK_ID.test(id)) return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");
    const row = getArtwork(db, id);
    if (!row) return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");
    db.prepare("DELETE FROM artworks WHERE id = ?").run(id);
    removeArtworkFiles(config, row.file_key);
    audit(db, auth.user.id, "artwork.delete_by_admin", id);
    res.json({ ok: true });
  });

  router.get("/users", (_req, res) => {
    const rows = db
      .prepare(
        `SELECT u.id, u.username, u.email, u.role, u.status, u.created_at,
                (SELECT COUNT(*) FROM artworks a WHERE a.user_id = u.id) AS artwork_count
           FROM users u ORDER BY u.id DESC LIMIT 500`
      )
      .all() as unknown as Array<Record<string, string | number>>;
    res.json({
      items: rows.map((r) => ({
        id: r.id,
        username: r.username,
        email: r.email,
        role: r.role,
        status: r.status,
        createdAt: r.created_at,
        artworkCount: r.artwork_count,
      })),
    });
  });

  router.post("/users/:id/status", (req, res) => {
    const auth = getAuth(res)!;
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return sendError(res, 404, "not_found", "Không tìm thấy người dùng.");
    }
    const body = parseInput(userStatusSchema, req.body);
    const target = db.prepare("SELECT * FROM users WHERE id = ?").get(targetId) as unknown as
      | UserRow
      | undefined;
    if (!target) return sendError(res, 404, "not_found", "Không tìm thấy người dùng.");
    if (target.role === "superadmin" || target.id === auth.user.id) {
      throw new ApiError(403, "forbidden", "Không thể thay đổi trạng thái của quản trị viên.");
    }

    db.prepare("UPDATE users SET status = ? WHERE id = ?").run(body.status, targetId);
    if (body.status === "banned") deleteUserSessions(db, targetId);
    audit(db, auth.user.id, `user.${body.status === "banned" ? "ban" : "unban"}`, String(targetId));
    res.json({ ok: true });
  });

  router.get("/audit", (_req, res) => {
    const rows = db
      .prepare("SELECT id, ts, actor_id, action, target, detail FROM audit_log ORDER BY id DESC LIMIT 100")
      .all();
    res.json({ items: rows });
  });

  return router;
}
