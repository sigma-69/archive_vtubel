import { Router } from "express";
import multer from "multer";
import type { AppConfig } from "../config.js";
import type { Db } from "../db.js";
import { ApiError } from "../errors.js";
import { processImage } from "../images.js";
import { getAuth, requireArtist, requireAuth, sendError } from "../middleware.js";
import {
  assertStorageQuota,
  audit,
  getArtwork,
  getGalleryMeta,
  getSiteSettings,
  listArtworks,
  newArtworkId,
  newFileKey,
  parseInput,
  shouldAutoApprove,
  toArtworkDto,
} from "../services.js";
import type { MediaStorage } from "../storage.js";
import { ARTWORK_ID, artworkFieldsSchema, listQuerySchema } from "../validators.js";

export function artworkRoutes(db: Db, config: AppConfig, storage: MediaStorage): Router {
  const router = Router();

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: config.limits.maxUploadBytes,
      files: 1,
      fields: 12,
      fieldSize: 4096,
      parts: 14,
      headerPairs: 50,
    },
  });

  // Public gallery metadata (popular tags + Memories album counts for approved artworks only).
  router.get("/meta", async (_req, res) => {
    res.json(await getGalleryMeta(db));
  });

  // Public gallery: approved artworks only, supporting search, tags, album, and sorting.
  router.get("/", async (req, res) => {
    const q = parseInput(listQuerySchema, req.query);
    const auth = getAuth(res);
    const { rows, nextCursor } = await listArtworks(db, {
      status: "approved",
      category: q.category,
      album: q.album,
      tag: q.tag,
      q: q.q,
      sort: q.sort,
      cursor: q.cursor,
      viewerUserId: auth?.user.id ?? null,
      limit: q.limit ?? 24,
    });
    res.json({ items: rows.map((r) => toArtworkDto(r, false, q.sort)), nextCursor });
  });

  router.get("/:id", async (req, res) => {
    const id = String(req.params.id);
    if (!ARTWORK_ID.test(id)) return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");
    const auth = getAuth(res);
    const row = await getArtwork(db, id, auth?.user.id ?? null);
    if (!row) return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");

    const isPrivileged =
      !!auth &&
      (auth.user.id === row.user_id ||
        auth.user.role === "mod" ||
        auth.user.role === "superadmin");
    if (row.status !== "approved" && !isPrivileged) {
      return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");
    }
    res.json({ item: toArtworkDto(row, isPrivileged) });
  });

  // Idempotent Like / Unlike on approved artworks (CSRF + auth enforced).
  router.post("/:id/like", requireAuth, async (req, res) => {
    const auth = getAuth(res)!;
    const id = String(req.params.id);
    if (!ARTWORK_ID.test(id)) return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");
    const row = await getArtwork(db, id, auth.user.id);
    if (!row || row.status !== "approved") {
      return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");
    }

    await db.run(
      "INSERT OR IGNORE INTO artwork_likes (artwork_id, user_id, created_at) VALUES (?, ?, ?)",
      id,
      auth.user.id,
      Date.now()
    );

    const countRow = await db.get<{ c: number }>(
      "SELECT COUNT(*) AS c FROM artwork_likes WHERE artwork_id = ?",
      id
    );
    res.json({ liked: true, likeCount: Number(countRow?.c ?? 0) });
  });

  router.delete("/:id/like", requireAuth, async (req, res) => {
    const auth = getAuth(res)!;
    const id = String(req.params.id);
    if (!ARTWORK_ID.test(id)) return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");
    const row = await getArtwork(db, id, auth.user.id);
    if (!row || row.status !== "approved") {
      return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");
    }

    await db.run("DELETE FROM artwork_likes WHERE artwork_id = ? AND user_id = ?", id, auth.user.id);

    const countRow = await db.get<{ c: number }>(
      "SELECT COUNT(*) AS c FROM artwork_likes WHERE artwork_id = ?",
      id
    );
    res.json({ liked: false, likeCount: Number(countRow?.c ?? 0) });
  });

  router.post(
    "/",
    requireArtist,
    async (_req, res, next) => {
      const auth = getAuth(res)!;
      const settings = await getSiteSettings(db);
      if (!settings.uploadsEnabled && auth.user.role !== "superadmin") {
        return sendError(
          res,
          403,
          "uploads_disabled",
          "Quản trị hệ thống đang tạm đóng chức năng đăng tranh mới."
        );
      }
      if (!(await shouldAutoApprove(db, auth.user, "artwork"))) {
        const pendingLimit = settings.maxPendingPerUser ?? config.limits.maxPendingPerUser;
        const pending = await db.get<{ c: number }>(
          "SELECT COUNT(*) AS c FROM artworks WHERE user_id = ? AND status = 'pending'",
          auth.user.id
        );
        const pendingCount = Number(pending?.c ?? 0);
        if (pendingCount >= pendingLimit) {
          return sendError(
            res,
            429,
            "quota",
            `Bạn đang có ${pendingCount}/${pendingLimit} tranh chờ duyệt (đã đạt giới hạn tối đa). Hãy đợi Kiểm duyệt viên duyệt bớt hoặc xóa bài cũ trong mục Tranh của tôi rồi đăng tiếp.`
          );
        }
      }
      const hourAgo = Date.now() - 60 * 60 * 1000;
      const recent = await db.get<{ c: number; oldest: number | null }>(
        "SELECT COUNT(*) AS c, MIN(created_at) AS oldest FROM artworks WHERE user_id = ? AND created_at > ?",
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
          `Bạn đã đạt giới hạn đăng tối đa ${config.limits.uploadsPerUserPerHour} tranh trong 1 giờ. Vui lòng thử lại sau khoảng ${waitMin} phút.`,
          { retryAfterSec }
        );
      }
      await assertStorageQuota(db, config, storage.artworkProvider);
      next();
    },
    upload.single("image"),
    async (req, res) => {
      const auth = getAuth(res)!;
      if (!req.file) throw new ApiError(400, "missing_file", "Hãy chọn một ảnh để đăng.");

      const fields = parseInput(artworkFieldsSchema, { ...req.body });
      const isSuper = auth.user.role === "superadmin";
      if (!isSuper && fields.category !== "fanart") {
        throw new ApiError(403, "forbidden", "Chỉ quản trị tối cao được đăng vào mục này.");
      }

      const autoApprove = await shouldAutoApprove(db, auth.user, "artwork");
      const now = Date.now();
      const processed = await processImage(req.file.buffer, { includeOriginal: true });
      const id = newArtworkId();
      const fileKey = newFileKey();
      const provider = storage.artworkProvider;

      await assertStorageQuota(db, config, provider, processed.totalBytes);
      await storage.putMedia(provider, fileKey, {
        full: processed.full,
        thumb: processed.thumb,
        original: processed.original,
      });

      try {
        await db.run(
          `INSERT INTO artworks (id, user_id, title, description, category, album, tags_json,
             credit_handle, credit_url, status, width, height, bytes, file_key,
             storage_provider, has_original, created_at, reviewed_at, reviewed_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          id,
          auth.user.id,
          fields.title,
          fields.description,
          fields.category,
          fields.album,
          JSON.stringify(fields.tags),
          fields.creditHandle,
          fields.creditUrl,
          autoApprove ? "approved" : "pending",
          processed.width,
          processed.height,
          processed.totalBytes,
          fileKey,
          provider,
          processed.original ? 1 : 0,
          now,
          autoApprove ? now : null,
          isSuper ? auth.user.id : null
        );
        if (fields.tags.length > 0) {
          const placeholders = fields.tags.map(() => "(?, ?)").join(", ");
          const tagParams: string[] = [];
          for (const tag of fields.tags) tagParams.push(id, tag);
          await db.run(
            `INSERT OR IGNORE INTO artwork_tags (artwork_id, tag) VALUES ${placeholders}`,
            ...tagParams
          );
        }
      } catch (err) {
        await storage.deleteMedia(provider, fileKey);
        throw err;
      }

      await audit(
        db,
        auth.user.id,
        autoApprove && !isSuper ? "artwork.upload_verified" : "artwork.upload",
        id
      );
      const row = (await getArtwork(db, id, auth.user.id))!;
      res.status(201).json({ item: toArtworkDto(row, true) });
    }
  );

  router.delete("/:id", requireAuth, async (req, res) => {
    const auth = getAuth(res)!;
    const id = String(req.params.id);
    if (!ARTWORK_ID.test(id)) return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");
    const row = await getArtwork(db, id, auth.user.id);
    const isOwner = row?.user_id === auth.user.id;
    const canModerate = auth.user.role === "mod" || auth.user.role === "superadmin";
    if (!row || (!isOwner && !canModerate)) {
      return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");
    }
    await db.run("DELETE FROM artworks WHERE id = ?", id);
    await storage.deleteMedia(row.storage_provider, row.file_key);
    await audit(db, auth.user.id, isOwner ? "artwork.delete" : "artwork.delete_by_staff", id);
    res.json({ ok: true });
  });

  return router;
}

export function myArtworkRoutes(db: Db): Router {
  const router = Router();
  router.get("/", requireAuth, async (req, res) => {
    const auth = getAuth(res)!;
    const q = parseInput(listQuerySchema, req.query);
    const { rows, nextCursor } = await listArtworks(db, {
      userId: auth.user.id,
      viewerUserId: auth.user.id,
      cursor: q.cursor,
      limit: q.limit ?? 48,
    });
    res.json({ items: rows.map((r) => toArtworkDto(r, true)), nextCursor });
  });
  return router;
}
