import { Router, type RequestHandler } from "express";
import multer from "multer";
import type { AppConfig } from "../config.js";
import type { Db } from "../db.js";
import { processImage } from "../images.js";
import { getAuth, requireAuth, sendError } from "../middleware.js";
import {
  assertStorageQuota,
  audit,
  getCommunityPost,
  getSiteSettings,
  listCommunityPosts,
  newArtworkId,
  newFileKey,
  parseInput,
  shouldAutoApprove,
  toCommunityPostDto,
} from "../services.js";
import type { MediaStorage } from "../storage.js";
import { ARTWORK_ID, communityListQuerySchema, communityPostFieldsSchema } from "../validators.js";

/**
 * Community space for all signed-in members (letters, offline/goods moments, art prompts).
 * Kept completely separate from the artist-only `/api/artworks` gallery.
 */
export function communityRoutes(db: Db, config: AppConfig, storage: MediaStorage): Router {
  const router = Router();

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: config.limits.maxUploadBytes,
      files: 1,
      fields: 8,
      fieldSize: 4096,
      parts: 10,
      headerPairs: 50,
    },
  });

  const maybeMultipart: RequestHandler = (req, res, next) => {
    if (req.is("multipart/form-data")) {
      upload.single("image")(req, res, next);
      return;
    }
    next();
  };

  router.get("/posts", async (req, res) => {
    const q = parseInput(communityListQuerySchema, req.query);
    const auth = getAuth(res);
    const { rows, nextCursor } = await listCommunityPosts(db, {
      status: "approved",
      type: q.type,
      q: q.q,
      sort: q.sort,
      cursor: q.cursor,
      viewerUserId: auth?.user.id ?? null,
      limit: q.limit ?? 24,
    });
    res.json({ items: rows.map((r) => toCommunityPostDto(r, false, q.sort)), nextCursor });
  });

  router.get("/me", requireAuth, async (req, res) => {
    const auth = getAuth(res)!;
    const q = parseInput(communityListQuerySchema, req.query);
    const { rows, nextCursor } = await listCommunityPosts(db, {
      userId: auth.user.id,
      viewerUserId: auth.user.id,
      type: q.type,
      cursor: q.cursor,
      limit: q.limit ?? 48,
    });
    res.json({ items: rows.map((r) => toCommunityPostDto(r, true)), nextCursor });
  });

  router.post(
    "/posts",
    requireAuth,
    async (_req, res, next) => {
      const auth = getAuth(res)!;
      const settings = await getSiteSettings(db);
      if (!settings.communityEnabled && auth.user.role !== "superadmin") {
        return sendError(
          res,
          403,
          "community_disabled",
          "Quản trị hệ thống đang tạm đóng đăng bài cộng đồng."
        );
      }
      if (!(await shouldAutoApprove(db, auth.user, "community"))) {
        const pendingLimit = settings.maxPendingPerUser ?? config.limits.maxPendingPerUser;
        const pending = await db.get<{ c: number }>(
          "SELECT COUNT(*) AS c FROM community_posts WHERE user_id = ? AND status = 'pending'",
          auth.user.id
        );
        const pendingCount = Number(pending?.c ?? 0);
        if (pendingCount >= pendingLimit) {
          return sendError(
            res,
            429,
            "quota",
            `Bạn đang có ${pendingCount}/${pendingLimit} bài cộng đồng chờ duyệt (đã đạt giới hạn tối đa). Hãy đợi Kiểm duyệt viên duyệt bớt hoặc xóa bài cũ rồi đăng tiếp.`
          );
        }
      }
      const hourAgo = Date.now() - 60 * 60 * 1000;
      const recent = await db.get<{ c: number; oldest: number | null }>(
        "SELECT COUNT(*) AS c, MIN(created_at) AS oldest FROM community_posts WHERE user_id = ? AND created_at > ?",
        auth.user.id,
        hourAgo
      );
      if (Number(recent?.c ?? 0) >= config.limits.uploadsPerUserPerHour) {
        const retryAfterSec = recent?.oldest
          ? Math.max(60, Math.ceil((recent.oldest + 60 * 60 * 1000 - Date.now()) / 1000))
          : 3600;
        const waitMin = Math.max(1, Math.ceil(retryAfterSec / 60));
        res.setHeader("Retry-After", String(retryAfterSec));
        return sendError(
          res,
          429,
          "quota",
          `Bạn đã đạt giới hạn đăng tối đa ${config.limits.uploadsPerUserPerHour} bài cộng đồng trong 1 giờ. Vui lòng thử lại sau khoảng ${waitMin} phút.`,
          { retryAfterSec }
        );
      }
      next();
    },
    maybeMultipart,
    async (req, res) => {
      const auth = getAuth(res)!;
      const fields = parseInput(communityPostFieldsSchema, { ...req.body });
      const autoApprove = await shouldAutoApprove(db, auth.user, "community");
      const isStaff = auth.user.role === "superadmin" || auth.user.role === "mod";
      const now = Date.now();
      const id = newArtworkId();

      let fileKey: string | null = null;
      let width = 0;
      let height = 0;
      let bytes = 0;
      const provider = storage.communityProvider;

      if (req.file) {
        await assertStorageQuota(db, config, provider);
        const processed = await processImage(req.file.buffer, { includeOriginal: false });
        await assertStorageQuota(db, config, provider, processed.totalBytes);
        fileKey = newFileKey();
        width = processed.width;
        height = processed.height;
        bytes = processed.totalBytes;

        await storage.putMedia(provider, fileKey, {
          full: processed.full,
          thumb: processed.thumb,
        });
      }

      try {
        await db.run(
          `INSERT INTO community_posts (
             id, user_id, type, title, body, card_tone, status,
             has_image, image_width, image_height, image_bytes, file_key,
             storage_provider, created_at, reviewed_at, reviewed_by
           )
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          id,
          auth.user.id,
          fields.type,
          fields.title,
          fields.body,
          fields.cardTone,
          autoApprove ? "approved" : "pending",
          fileKey ? 1 : 0,
          width,
          height,
          bytes,
          fileKey,
          provider,
          now,
          autoApprove ? now : null,
          isStaff ? auth.user.id : null
        );
      } catch (err) {
        if (fileKey) await storage.deleteMedia(provider, fileKey);
        throw err;
      }

      await audit(db, auth.user.id, "community.create", id, fields.type);
      const row = (await getCommunityPost(db, id, auth.user.id))!;
      res.status(201).json({ item: toCommunityPostDto(row, true) });
    }
  );

  router.post("/posts/:id/like", requireAuth, async (req, res) => {
    const auth = getAuth(res)!;
    const id = String(req.params.id);
    if (!ARTWORK_ID.test(id)) return sendError(res, 404, "not_found", "Không tìm thấy bài viết.");
    const row = await getCommunityPost(db, id, auth.user.id);
    if (!row || row.status !== "approved") {
      return sendError(res, 404, "not_found", "Không tìm thấy bài viết.");
    }

    await db.run(
      "INSERT OR IGNORE INTO community_post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)",
      id,
      auth.user.id,
      Date.now()
    );

    const countRow = await db.get<{ c: number }>(
      "SELECT COUNT(*) AS c FROM community_post_likes WHERE post_id = ?",
      id
    );
    res.json({ liked: true, likeCount: Number(countRow?.c ?? 0) });
  });

  router.delete("/posts/:id/like", requireAuth, async (req, res) => {
    const auth = getAuth(res)!;
    const id = String(req.params.id);
    if (!ARTWORK_ID.test(id)) return sendError(res, 404, "not_found", "Không tìm thấy bài viết.");
    const row = await getCommunityPost(db, id, auth.user.id);
    if (!row || row.status !== "approved") {
      return sendError(res, 404, "not_found", "Không tìm thấy bài viết.");
    }

    await db.run(
      "DELETE FROM community_post_likes WHERE post_id = ? AND user_id = ?",
      id,
      auth.user.id
    );

    const countRow = await db.get<{ c: number }>(
      "SELECT COUNT(*) AS c FROM community_post_likes WHERE post_id = ?",
      id
    );
    res.json({ liked: false, likeCount: Number(countRow?.c ?? 0) });
  });

  router.delete("/posts/:id", requireAuth, async (req, res) => {
    const auth = getAuth(res)!;
    const id = String(req.params.id);
    if (!ARTWORK_ID.test(id)) return sendError(res, 404, "not_found", "Không tìm thấy bài viết.");
    const row = await getCommunityPost(db, id, auth.user.id);
    const isOwner = row?.user_id === auth.user.id;
    const canModerate = auth.user.role === "mod" || auth.user.role === "superadmin";
    if (!row || (!isOwner && !canModerate)) {
      return sendError(res, 404, "not_found", "Không tìm thấy bài viết.");
    }
    await db.run("DELETE FROM community_posts WHERE id = ?", id);
    if (row.file_key) await storage.deleteMedia(row.storage_provider, row.file_key);
    await audit(db, auth.user.id, isOwner ? "community.delete" : "community.delete_by_staff", id);
    res.json({ ok: true });
  });

  return router;
}
