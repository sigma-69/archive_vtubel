import { Router } from "express";
import type { Db } from "../db.js";
import { getAuth, sendError } from "../middleware.js";
import { buildAvatarUrl, escapeLike, listArtworks, parseInput, toArtworkDto } from "../services.js";
import type { CommissionStatus, Role, UserRow } from "../types.js";
import { artistDirectoryQuerySchema, listQuerySchema, usernameSchema } from "../validators.js";

interface ArtistDirectoryRow {
  username: string;
  display_name: string;
  role: Role;
  is_artist: number;
  verified: number;
  commission_status: CommissionStatus;
  bio: string;
  social_url: string;
  avatar_key: string | null;
  created_at: number;
  artwork_count: number;
  total_likes: number;
}

/**
 * Public artist directory and portfolio endpoints.
 * Only exposes active accounts with the `is_artist` flag (including staff-artists)
 * and `superadmin`; omits non-artist members/staff, banned accounts, and private emails.
 */
export function artistRoutes(db: Db): Router {
  const router = Router();

  router.get("/", async (req, res) => {
    const q = parseInput(artistDirectoryQuerySchema, req.query);
    const where: string[] = ["u.status = 'active'", "(u.is_artist = 1 OR u.role = 'superadmin')"];
    const params: string[] = [];

    if (q.filter === "verified") {
      where.push("(u.verified = 1 OR u.role = 'superadmin')");
    } else if (q.filter === "commissions") {
      where.push("u.commission_status = 'open'");
    }
    if (q.q) {
      const pattern = `%${escapeLike(q.q.toLowerCase())}%`;
      where.push(
        "(LOWER(u.username) LIKE ? ESCAPE '\\' OR LOWER(u.display_name) LIKE ? ESCAPE '\\' OR LOWER(u.bio) LIKE ? ESCAPE '\\')"
      );
      params.push(pattern, pattern, pattern);
    }

    const rows = await db.all<ArtistDirectoryRow>(
      `SELECT
         u.username,
         u.display_name,
         u.role,
         u.is_artist,
         u.verified,
         u.commission_status,
         u.bio,
         u.social_url,
         u.avatar_key,
         u.created_at,
         (SELECT COUNT(*) FROM artworks a WHERE a.user_id = u.id AND a.status = 'approved') AS artwork_count,
         (SELECT COUNT(*)
            FROM artwork_likes l
            JOIN artworks a ON a.id = l.artwork_id
           WHERE a.user_id = u.id AND a.status = 'approved') AS total_likes
       FROM users u
       WHERE ${where.join(" AND ")}
       ORDER BY
         CASE WHEN u.role = 'superadmin' THEN 2 WHEN u.verified = 1 THEN 1 ELSE 0 END DESC,
         artwork_count DESC,
         total_likes DESC,
         u.created_at ASC
       LIMIT 100`,
      ...params
    );

    res.json({
      items: rows.map((r) => ({
        username: r.username,
        displayName: r.display_name,
        role: r.role,
        isArtist: Boolean(r.is_artist || r.role === "superadmin"),
        verified: Boolean(r.verified || r.role === "superadmin"),
        commissionStatus: r.commission_status,
        bio: r.bio,
        socialUrl: r.social_url,
        avatarUrl: buildAvatarUrl(r.username, r.avatar_key),
        joinedAt: r.created_at,
        artworkCount: Number(r.artwork_count ?? 0),
        totalLikes: Number(r.total_likes ?? 0),
      })),
    });
  });

  router.get("/:username", async (req, res) => {
    const rawUsername = String(req.params.username ?? "");
    if (!usernameSchema.safeParse(rawUsername).success) {
      return sendError(res, 404, "not_found", "Không tìm thấy họa sĩ.");
    }

    const user = await db.get<UserRow>(
      `SELECT * FROM users
        WHERE username = ? COLLATE NOCASE
          AND status = 'active'
          AND (is_artist = 1 OR role = 'superadmin')`,
      rawUsername
    );

    if (!user) {
      return sendError(res, 404, "not_found", "Không tìm thấy họa sĩ.");
    }

    const q = parseInput(listQuerySchema, req.query);
    const auth = getAuth(res);

    const [stats, list] = await Promise.all([
      db.get<{ artwork_count: number; total_likes: number }>(
        `SELECT
           (SELECT COUNT(*) FROM artworks WHERE user_id = ? AND status = 'approved') AS artwork_count,
           (SELECT COUNT(*)
              FROM artwork_likes l
              JOIN artworks a ON a.id = l.artwork_id
             WHERE a.user_id = ? AND a.status = 'approved') AS total_likes`,
        user.id,
        user.id
      ),
      listArtworks(db, {
        status: "approved",
        userId: user.id,
        sort: q.sort,
        cursor: q.cursor,
        viewerUserId: auth?.user.id ?? null,
        limit: q.limit ?? 24,
      }),
    ]);

    res.json({
      artist: {
        username: user.username,
        displayName: user.display_name,
        role: user.role,
        isArtist: Boolean(user.is_artist || user.role === "superadmin"),
        verified: Boolean(user.verified || user.role === "superadmin"),
        commissionStatus: user.commission_status,
        bio: user.bio,
        socialUrl: user.social_url,
        avatarUrl: buildAvatarUrl(user.username, user.avatar_key),
        joinedAt: user.created_at,
        artworkCount: Number(stats?.artwork_count ?? 0),
        totalLikes: Number(stats?.total_likes ?? 0),
      },
      items: list.rows.map((r) => toArtworkDto(r, false, q.sort)),
      nextCursor: list.nextCursor,
    });
  });

  return router;
}
