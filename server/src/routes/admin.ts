import { Router } from "express";
import type { AppConfig } from "../config.js";
import type { Db } from "../db.js";
import { ApiError } from "../errors.js";
import {
  getAuth,
  requireModerator,
  requireStaff,
  requireSystemAdmin,
  sendError,
} from "../middleware.js";
import { deleteUserSessions } from "../sessions.js";
import {
  audit,
  getArtwork,
  getCommunityPost,
  getSiteSettings,
  listArtworks,
  listCommunityPosts,
  parseInput,
  saveSiteSettings,
  toArtworkDto,
  toCommunityPostDto,
  toRoleRequestAdminDto,
} from "../services.js";
import type { MediaStorage } from "../storage.js";
import {
  ROLE_RANK,
  type RoleRequestAdminRow,
  type RoleRequestRow,
  type StorageProvider,
  type UserRow,
} from "../types.js";
import {
  ARTWORK_ID,
  communityListQuerySchema,
  listQuerySchema,
  reviewSchema,
  roleRequestListSchema,
  siteSettingsUpdateSchema,
  userRoleUpdateSchema,
  userStatusSchema,
} from "../validators.js";

/**
 * Staff console API enforcing strict Separation of Duties with orthogonal capability flags:
 *  - `mod`: content & community moderation, verification requests, and toggling `isArtist`/`verified` on `user` accounts.
 *  - `admin`: system settings (`site_settings`), appointing/revoking/banning `mod` staff, and toggling `isArtist`/`verified` on `mod` staff.
 *  - `superadmin`: full override across moderation, settings, capability flags, and appointing `admin`.
 */
export function adminRoutes(db: Db, config: AppConfig, storage: MediaStorage): Router {
  const router = Router();
  router.use(requireStaff);

  router.get("/stats", async (_req, res) => {
    const count = async (sql: string) => Number((await db.get<{ c: number }>(sql))?.c ?? 0);

    const [
      artByProv,
      commByProv,
      pending,
      approved,
      rejected,
      users,
      artists,
      verifiedUsers,
      verifiedArtists,
      mods,
      admins,
      pendingRequests,
      pendingCommunity,
    ] = await Promise.all([
      db.all<{ p: StorageProvider; c: number; b: number }>(
        "SELECT storage_provider AS p, COUNT(*) AS c, COALESCE(SUM(bytes), 0) AS b FROM artworks GROUP BY storage_provider"
      ),
      db.all<{ p: StorageProvider; c: number; b: number }>(
        "SELECT storage_provider AS p, COUNT(*) AS c, COALESCE(SUM(image_bytes), 0) AS b FROM community_posts WHERE has_image = 1 GROUP BY storage_provider"
      ),
      count("SELECT COUNT(*) AS c FROM artworks WHERE status = 'pending'"),
      count("SELECT COUNT(*) AS c FROM artworks WHERE status = 'approved'"),
      count("SELECT COUNT(*) AS c FROM artworks WHERE status = 'rejected'"),
      count("SELECT COUNT(*) AS c FROM users WHERE role = 'user' AND is_artist = 0"),
      count("SELECT COUNT(*) AS c FROM users WHERE is_artist = 1"),
      count("SELECT COUNT(*) AS c FROM users WHERE role = 'user' AND is_artist = 0 AND verified = 1"),
      count("SELECT COUNT(*) AS c FROM users WHERE is_artist = 1 AND verified = 1"),
      count("SELECT COUNT(*) AS c FROM users WHERE role = 'mod'"),
      count("SELECT COUNT(*) AS c FROM users WHERE role = 'admin'"),
      count("SELECT COUNT(*) AS c FROM role_requests WHERE status = 'pending'"),
      count("SELECT COUNT(*) AS c FROM community_posts WHERE status = 'pending'"),
    ]);

    const providers: StorageProvider[] = ["local", "r2", "b2"];
    const byProvider = providers.map((provider) => {
      const a = artByProv.find((r) => r.p === provider);
      const c = commByProv.find((r) => r.p === provider);
      return {
        provider,
        artworks: Number(a?.c ?? 0),
        communityPosts: Number(c?.c ?? 0),
        bytes: Number(a?.b ?? 0) + Number(c?.b ?? 0),
        softCapBytes: config.storage.softCapBytes[provider],
      };
    });

    res.json({
      pending,
      approved,
      rejected,
      users,
      artists,
      verifiedUsers,
      verifiedArtists,
      mods,
      admins,
      pendingRequests,
      pendingCommunity,
      database: { kind: db.kind },
      storage: {
        artworkProvider: storage.artworkProvider,
        communityProvider: storage.communityProvider,
        configuredProviders: storage.configuredProviders(),
        maxUploadMb: Math.round(config.limits.maxUploadBytes / (1024 * 1024)),
        byProvider,
      },
    });
  });

  // ---- System Settings domain (`admin` + `superadmin` only) ----

  router.get("/settings", requireSystemAdmin, async (_req, res) => {
    res.json({ settings: await getSiteSettings(db) });
  });

  router.post("/settings", requireSystemAdmin, async (req, res) => {
    const auth = getAuth(res)!;
    const body = parseInput(siteSettingsUpdateSchema, req.body);
    const saved = await saveSiteSettings(db, body, auth.user.id);
    await audit(
      db,
      auth.user.id,
      "settings.update",
      "site_settings",
      `reg=${saved.registrationOpen ? 1 : 0},up=${saved.uploadsEnabled ? 1 : 0},comm=${saved.communityEnabled ? 1 : 0},reqVer=${saved.requireApprovalForVerified ? 1 : 0}`
    );
    res.json({ settings: saved });
  });

  // ---- Content & Community Moderation domain (`mod` + `superadmin` only) ----

  router.get("/artworks", requireModerator, async (req, res) => {
    const q = parseInput(listQuerySchema, req.query);
    const { rows, nextCursor } = await listArtworks(db, {
      status: q.status,
      category: q.category,
      cursor: q.cursor,
      limit: q.limit ?? 24,
    });
    res.json({ items: rows.map((r) => toArtworkDto(r, true)), nextCursor });
  });

  router.post("/artworks/:id/review", requireModerator, async (req, res) => {
    const auth = getAuth(res)!;
    const id = String(req.params.id);
    if (!ARTWORK_ID.test(id)) return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");
    const body = parseInput(reviewSchema, req.body);
    const row = await getArtwork(db, id);
    if (!row) return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");

    const status = body.decision === "approve" ? "approved" : "rejected";
    await db.run(
      "UPDATE artworks SET status = ?, reject_reason = ?, reviewed_at = ?, reviewed_by = ? WHERE id = ?",
      status,
      status === "rejected" ? body.reason : "",
      Date.now(),
      auth.user.id,
      id
    );
    await audit(db, auth.user.id, `artwork.${body.decision}`, id, body.reason);
    const updated = (await getArtwork(db, id))!;
    res.json({ item: toArtworkDto(updated, true) });
  });

  router.delete("/artworks/:id", requireModerator, async (req, res) => {
    const auth = getAuth(res)!;
    const id = String(req.params.id);
    if (!ARTWORK_ID.test(id)) return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");
    const row = await getArtwork(db, id);
    if (!row) return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");
    await db.run("DELETE FROM artworks WHERE id = ?", id);
    await storage.deleteMedia(row.storage_provider, row.file_key);
    await audit(db, auth.user.id, "artwork.delete_by_staff", id);
    res.json({ ok: true });
  });

  router.get("/community", requireModerator, async (req, res) => {
    const q = parseInput(communityListQuerySchema, req.query);
    const { rows, nextCursor } = await listCommunityPosts(db, {
      status: q.status,
      type: q.type,
      cursor: q.cursor,
      limit: q.limit ?? 24,
    });
    res.json({ items: rows.map((r) => toCommunityPostDto(r, true)), nextCursor });
  });

  router.post("/community/:id/review", requireModerator, async (req, res) => {
    const auth = getAuth(res)!;
    const id = String(req.params.id);
    if (!ARTWORK_ID.test(id)) return sendError(res, 404, "not_found", "Không tìm thấy bài viết.");
    const body = parseInput(reviewSchema, req.body);
    const row = await getCommunityPost(db, id);
    if (!row) return sendError(res, 404, "not_found", "Không tìm thấy bài viết.");

    const status = body.decision === "approve" ? "approved" : "rejected";
    await db.run(
      "UPDATE community_posts SET status = ?, reject_reason = ?, reviewed_at = ?, reviewed_by = ? WHERE id = ?",
      status,
      status === "rejected" ? body.reason : "",
      Date.now(),
      auth.user.id,
      id
    );
    await audit(db, auth.user.id, `community.${body.decision}`, id, body.reason);
    const updated = (await getCommunityPost(db, id))!;
    res.json({ item: toCommunityPostDto(updated, true) });
  });

  router.delete("/community/:id", requireModerator, async (req, res) => {
    const auth = getAuth(res)!;
    const id = String(req.params.id);
    if (!ARTWORK_ID.test(id)) return sendError(res, 404, "not_found", "Không tìm thấy bài viết.");
    const row = await getCommunityPost(db, id);
    if (!row) return sendError(res, 404, "not_found", "Không tìm thấy bài viết.");
    await db.run("DELETE FROM community_posts WHERE id = ?", id);
    if (row.file_key) await storage.deleteMedia(row.storage_provider, row.file_key);
    await audit(db, auth.user.id, "community.delete_by_staff", id);
    res.json({ ok: true });
  });

  router.get("/requests", requireModerator, async (req, res) => {
    const q = parseInput(roleRequestListSchema, req.query);
    const where = q.status ? "WHERE r.status = ?" : "";
    const params = q.status ? [q.status] : [];
    const rows = await db.all<RoleRequestAdminRow>(
      `SELECT
         r.*,
         u.username,
         u.email,
         u.role AS user_role,
         u.is_artist AS user_is_artist,
         u.verified AS user_verified,
         (SELECT COUNT(*) FROM artworks a WHERE a.user_id = u.id AND a.status = 'approved') AS approved_artworks,
         (SELECT COUNT(*) FROM community_posts p WHERE p.user_id = u.id AND p.status = 'approved') AS approved_posts
       FROM role_requests r
       JOIN users u ON u.id = r.user_id
       ${where}
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT 200`,
      ...params
    );

    res.json({ items: rows.map(toRoleRequestAdminDto) });
  });

  router.post("/requests/:id/review", requireModerator, async (req, res) => {
    const auth = getAuth(res)!;
    const reqId = Number(req.params.id);
    if (!Number.isInteger(reqId) || reqId <= 0) {
      return sendError(res, 404, "not_found", "Không tìm thấy yêu cầu.");
    }
    const body = parseInput(reviewSchema, req.body);
    const existing = await db.get<RoleRequestRow>("SELECT * FROM role_requests WHERE id = ?", reqId);
    if (!existing) return sendError(res, 404, "not_found", "Không tìm thấy yêu cầu.");

    const target = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", existing.user_id);
    if (!target) return sendError(res, 404, "not_found", "Không tìm thấy người dùng.");

    // Prevent self-review and prevent moderators from altering same/higher-rank staff accounts.
    if (target.id === auth.user.id || ROLE_RANK[target.role] >= ROLE_RANK[auth.user.role]) {
      throw new ApiError(403, "forbidden", "Không thể xử lý yêu cầu cho chính mình hoặc tài khoản cùng cấp/cao hơn.");
    }

    const now = Date.now();
    const status = body.decision === "approve" ? "approved" : "rejected";

    await db.run(
      "UPDATE role_requests SET status = ?, reject_reason = ?, reviewed_at = ?, reviewed_by = ? WHERE id = ?",
      status,
      status === "rejected" ? body.reason : "",
      now,
      auth.user.id,
      reqId
    );

    if (status === "approved") {
      if (existing.type === "artist_upgrade") {
        const nextDisplay = target.display_name || existing.display_name;
        const nextSocial = target.social_url || existing.portfolio_url;
        await db.run(
          "UPDATE users SET is_artist = 1, display_name = ?, social_url = ? WHERE id = ?",
          nextDisplay,
          nextSocial,
          target.id
        );
        await audit(db, auth.user.id, "request.approve_artist", String(target.id), existing.portfolio_url);
      } else {
        const nextDisplay = target.display_name || existing.display_name;
        const nextSocial = target.social_url || existing.portfolio_url;
        await db.run(
          "UPDATE users SET verified = 1, display_name = ?, social_url = ? WHERE id = ?",
          nextDisplay,
          nextSocial,
          target.id
        );
        await audit(db, auth.user.id, "request.approve_verified", String(target.id), target.role);
      }
    } else {
      await audit(db, auth.user.id, `request.reject.${existing.type}`, String(target.id), body.reason);
    }

    const updated = (await db.get<RoleRequestAdminRow>(
      `SELECT
         r.*,
         u.username,
         u.email,
         u.role AS user_role,
         u.is_artist AS user_is_artist,
         u.verified AS user_verified,
         (SELECT COUNT(*) FROM artworks a WHERE a.user_id = u.id AND a.status = 'approved') AS approved_artworks,
         (SELECT COUNT(*) FROM community_posts p WHERE p.user_id = u.id AND p.status = 'approved') AS approved_posts
       FROM role_requests r
       JOIN users u ON u.id = r.user_id
       WHERE r.id = ?`,
      reqId
    ))!;

    res.json({ item: toRoleRequestAdminDto(updated) });
  });

  // ---- Users, Staff Hierarchy & Orthogonal Capability Flags ----

  router.get("/users", async (_req, res) => {
    const rows = await db.all<Record<string, string | number>>(
      `SELECT u.id, u.username, u.display_name, u.email, u.role, u.is_artist, u.verified, u.status, u.created_at,
              (SELECT COUNT(*) FROM artworks a WHERE a.user_id = u.id) AS artwork_count,
              (SELECT COUNT(*) FROM community_posts p WHERE p.user_id = u.id) AS post_count
         FROM users u ORDER BY u.id DESC LIMIT 500`
    );
    res.json({
      items: rows.map((r) => ({
        id: r.id,
        username: r.username,
        displayName: r.display_name,
        email: r.email,
        role: r.role,
        isArtist: Boolean(r.is_artist || r.role === "superadmin"),
        verified: Boolean(r.verified || r.role === "superadmin"),
        status: r.status,
        createdAt: r.created_at,
        artworkCount: Number(r.artwork_count ?? 0),
        postCount: Number(r.post_count ?? 0),
      })),
    });
  });

  router.post("/users/:id/role", async (req, res) => {
    const auth = getAuth(res)!;
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return sendError(res, 404, "not_found", "Không tìm thấy người dùng.");
    }
    const body = parseInput(userRoleUpdateSchema, req.body);
    const target = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", targetId);
    if (!target) return sendError(res, 404, "not_found", "Không tìm thấy người dùng.");
    if (target.role === "superadmin" || target.id === auth.user.id) {
      throw new ApiError(403, "forbidden", "Không thể thay đổi quyền của tài khoản này.");
    }

    const actorRole = auth.user.role;
    if (ROLE_RANK[actorRole] <= ROLE_RANK[target.role]) {
      throw new ApiError(403, "forbidden", "Không thể chỉnh sửa tài khoản cùng cấp hoặc cao hơn.");
    }

    const nextRole = body.role ?? target.role;
    const nextIsArtist = body.isArtist !== undefined ? (body.isArtist ? 1 : 0) : target.is_artist;
    const nextVerified = body.verified !== undefined ? (body.verified ? 1 : 0) : target.verified;

    if (actorRole === "mod") {
      // Mods toggle `is_artist` and `verified` on regular `user` accounts only; never appoint staff.
      if (target.role !== "user" || nextRole !== "user") {
        throw new ApiError(
          403,
          "forbidden",
          "Kiểm duyệt viên không được cấp hoặc chỉnh sửa vai trò nhân sự (Mod/Admin)."
        );
      }
    } else if (actorRole === "admin") {
      // System Admins appoint/revoke `mod` staff and may toggle capabilities on `mod` staff only.
      if (nextRole === "admin") {
        throw new ApiError(403, "forbidden", "Chỉ Quản trị tối cao mới có quyền bổ nhiệm Admin.");
      }
      const involvesMod = target.role === "mod" || nextRole === "mod";
      if (!involvesMod) {
        throw new ApiError(
          403,
          "forbidden",
          "Admin chỉ quản lý cài đặt hệ thống và nhân sự Mod; bật/tắt Họa sĩ và Tích xanh cho thành viên thuộc quyền Mod."
        );
      }
    }

    await db.run(
      "UPDATE users SET role = ?, is_artist = ?, verified = ? WHERE id = ?",
      nextRole,
      nextIsArtist,
      nextVerified,
      targetId
    );
    await audit(
      db,
      auth.user.id,
      "user.role_update",
      String(targetId),
      `role=${nextRole},isArtist=${nextIsArtist},verified=${nextVerified}`
    );
    res.json({
      ok: true,
      role: nextRole,
      isArtist: Boolean(nextIsArtist),
      verified: Boolean(nextVerified),
    });
  });

  router.post("/users/:id/status", async (req, res) => {
    const auth = getAuth(res)!;
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return sendError(res, 404, "not_found", "Không tìm thấy người dùng.");
    }
    const body = parseInput(userStatusSchema, req.body);
    const target = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", targetId);
    if (!target) return sendError(res, 404, "not_found", "Không tìm thấy người dùng.");
    if (target.role === "superadmin" || target.id === auth.user.id) {
      throw new ApiError(403, "forbidden", "Không thể thay đổi trạng thái của quản trị viên.");
    }

    const actorRole = auth.user.role;
    if (ROLE_RANK[actorRole] <= ROLE_RANK[target.role]) {
      throw new ApiError(403, "forbidden", "Không thể khóa tài khoản cùng cấp hoặc cao hơn.");
    }
    if (actorRole === "mod" && target.role !== "user") {
      throw new ApiError(403, "forbidden", "Kiểm duyệt viên chỉ khóa/mở khóa tài khoản cộng đồng.");
    }
    if (actorRole === "admin" && target.role !== "mod") {
      throw new ApiError(
        403,
        "forbidden",
        "Admin chỉ khóa/mở khóa tài khoản Mod; xử lý tài khoản cộng đồng thuộc quyền Mod."
      );
    }

    await db.run("UPDATE users SET status = ? WHERE id = ?", body.status, targetId);
    if (body.status === "banned") await deleteUserSessions(db, targetId);
    await audit(db, auth.user.id, `user.${body.status === "banned" ? "ban" : "unban"}`, String(targetId));
    res.json({ ok: true });
  });

  router.get("/audit", async (_req, res) => {
    const auth = getAuth(res)!;
    const rows =
      auth.user.role === "mod"
        ? await db.all(
            `SELECT id, ts, actor_id, action, target, detail
               FROM audit_log
              WHERE action NOT LIKE 'settings.%'
              ORDER BY id DESC LIMIT 100`
          )
        : await db.all(
            "SELECT id, ts, actor_id, action, target, detail FROM audit_log ORDER BY id DESC LIMIT 100"
          );
    res.json({ items: rows });
  });

  return router;
}
