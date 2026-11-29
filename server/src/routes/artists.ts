import { Router } from "express";
import type { Db } from "../db.js";
import { getAuth, sendError } from "../middleware.js";
import { listArtworks, parseInput, toArtworkDto } from "../services.js";
import type { UserRow } from "../types.js";
import { listQuerySchema, usernameSchema } from "../validators.js";

/**
 * Public artist portfolio endpoint.
 * Strictly omits sensitive account fields (email, password_hash, role, status)
 * and only exposes approved artworks for active accounts.
 */
export function artistRoutes(db: Db): Router {
  const router = Router();

  router.get("/:username", (req, res) => {
    const rawUsername = String(req.params.username ?? "");
    if (!usernameSchema.safeParse(rawUsername).success) {
      return sendError(res, 404, "not_found", "Không tìm thấy họa sĩ.");
    }

    const user = db
      .prepare("SELECT * FROM users WHERE username = ? COLLATE NOCASE AND status = 'active'")
      .get(rawUsername) as unknown as UserRow | undefined;

    if (!user) {
      return sendError(res, 404, "not_found", "Không tìm thấy họa sĩ.");
    }

    const q = parseInput(listQuerySchema, req.query);
    const auth = getAuth(res);

    const stats = db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM artworks WHERE user_id = ? AND status = 'approved') AS artwork_count,
           (SELECT COUNT(*)
              FROM artwork_likes l
              JOIN artworks a ON a.id = l.artwork_id
             WHERE a.user_id = ? AND a.status = 'approved') AS total_likes`
      )
      .get(user.id, user.id) as unknown as { artwork_count: number; total_likes: number };

    const { rows, nextCursor } = listArtworks(db, {
      status: "approved",
      userId: user.id,
      sort: q.sort,
      cursor: q.cursor,
      viewerUserId: auth?.user.id ?? null,
      limit: q.limit ?? 24,
    });

    res.json({
      artist: {
        username: user.username,
        bio: user.bio,
        socialUrl: user.social_url,
        joinedAt: user.created_at,
        artworkCount: Number(stats.artwork_count ?? 0),
        totalLikes: Number(stats.total_likes ?? 0),
      },
      items: rows.map((r) => toArtworkDto(r, false, q.sort)),
      nextCursor,
    });
  });

  return router;
}
