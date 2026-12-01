import fs from "node:fs";
import path from "node:path";
import { Router } from "express";
import multer from "multer";
import type { AppConfig } from "../config.js";
import type { Db } from "../db.js";
import { ApiError } from "../errors.js";
import { processImage } from "../images.js";
import { getAuth, requireArtist, requireAuth, sendError } from "../middleware.js";
import {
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
import { ARTWORK_ID, artworkFieldsSchema, listQuerySchema } from "../validators.js";

export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;

export function uploadPath(config: AppConfig, fileKey: string, variant: "full" | "thumb") {
  const name = variant === "full" ? `${fileKey}.webp` : `${fileKey}.thumb.webp`;
  return path.join(config.dataDir, "uploads", name);
}

export function removeArtworkFiles(config: AppConfig, fileKey: string) {
  for (const variant of ["full", "thumb"] as const) {
    fs.promises.unlink(uploadPath(config, fileKey, variant)).catch(() => undefined);
  }
}

export function artworkRoutes(db: Db, config: AppConfig): Router {
  const router = Router();

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_UPLOAD_BYTES,
      files: 1,
      fields: 12,
      fieldSize: 4096,
      parts: 14,
      headerPairs: 50,
    },
  });

  // Public gallery metadata (popular tags + Memories album counts for approved artworks only).
  router.get("/meta", (_req, res) => {
    res.json(getGalleryMeta(db));
  });

  // Public gallery: approved artworks only, supporting search, tags, album, and sorting.
  router.get("/", (req, res) => {
    const q = parseInput(listQuerySchema, req.query);
    const auth = getAuth(res);
    const { rows, nextCursor } = listArtworks(db, {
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

  router.get("/:id", (req, res) => {
    const id = String(req.params.id);
    if (!ARTWORK_ID.test(id)) return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");
    const auth = getAuth(res);
    const row = getArtwork(db, id, auth?.user.id ?? null);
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
  router.post("/:id/like", requireAuth, (req, res) => {
    const auth = getAuth(res)!;
    const id = String(req.params.id);
    if (!ARTWORK_ID.test(id)) return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");
    const row = getArtwork(db, id, auth.user.id);
    if (!row || row.status !== "approved") {
      return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");
    }

    db.prepare(
      "INSERT OR IGNORE INTO artwork_likes (artwork_id, user_id, created_at) VALUES (?, ?, ?)"
    ).run(id, auth.user.id, Date.now());

    const countRow = db
      .prepare("SELECT COUNT(*) AS c FROM artwork_likes WHERE artwork_id = ?")
      .get(id) as unknown as { c: number };
    res.json({ liked: true, likeCount: Number(countRow.c) });
  });

  router.delete("/:id/like", requireAuth, (req, res) => {
    const auth = getAuth(res)!;
    const id = String(req.params.id);
    if (!ARTWORK_ID.test(id)) return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");
    const row = getArtwork(db, id, auth.user.id);
    if (!row || row.status !== "approved") {
      return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");
    }

    db.prepare("DELETE FROM artwork_likes WHERE artwork_id = ? AND user_id = ?").run(
      id,
      auth.user.id
    );

    const countRow = db
      .prepare("SELECT COUNT(*) AS c FROM artwork_likes WHERE artwork_id = ?")
      .get(id) as unknown as { c: number };
    res.json({ liked: false, likeCount: Number(countRow.c) });
  });

  router.post(
    "/",
    requireArtist,
    (_req, res, next) => {
      const auth = getAuth(res)!;
      const settings = getSiteSettings(db);
      if (!settings.uploadsEnabled && auth.user.role !== "superadmin") {
        return sendError(
          res,
          403,
          "uploads_disabled",
          "Quản trị hệ thống đang tạm đóng chức năng đăng tranh mới."
        );
      }
      if (!shouldAutoApprove(db, auth.user, "artwork")) {
        const pendingLimit = settings.maxPendingPerUser ?? config.limits.maxPendingPerUser;
        const pending = db
          .prepare("SELECT COUNT(*) AS c FROM artworks WHERE user_id = ? AND status = 'pending'")
          .get(auth.user.id) as unknown as { c: number };
        if (pending.c >= pendingLimit) {
          return sendError(
            res,
            429,
            "quota",
            "Bạn đang có quá nhiều tranh chờ duyệt, hãy đợi duyệt xong rồi đăng tiếp."
          );
        }
      }
      const hourAgo = Date.now() - 60 * 60 * 1000;
      const recent = db
        .prepare("SELECT COUNT(*) AS c FROM artworks WHERE user_id = ? AND created_at > ?")
        .get(auth.user.id, hourAgo) as unknown as { c: number };
      if (recent.c >= config.limits.uploadsPerUserPerHour) {
        return sendError(res, 429, "quota", "Bạn đã đăng quá nhiều ảnh trong 1 giờ, hãy thử lại sau.");
      }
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

      const autoApprove = shouldAutoApprove(db, auth.user, "artwork");
      const now = Date.now();
      const processed = await processImage(req.file.buffer);
      const id = newArtworkId();
      const fileKey = newFileKey();
      const fullPath = uploadPath(config, fileKey, "full");
      const thumbPath = uploadPath(config, fileKey, "thumb");

      await fs.promises.writeFile(fullPath, processed.full, { flag: "wx", mode: 0o600 });
      await fs.promises.writeFile(thumbPath, processed.thumb, { flag: "wx", mode: 0o600 });

      try {
        db.prepare(
          `INSERT INTO artworks (id, user_id, title, description, category, album, tags_json,
             credit_handle, credit_url, status, width, height, bytes, file_key,
             created_at, reviewed_at, reviewed_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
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
          processed.full.length,
          fileKey,
          now,
          autoApprove ? now : null,
          isSuper ? auth.user.id : null
        );
        if (fields.tags.length > 0) {
          const insertTag = db.prepare("INSERT OR IGNORE INTO artwork_tags (artwork_id, tag) VALUES (?, ?)");
          for (const tag of fields.tags) {
            insertTag.run(id, tag);
          }
        }
      } catch (err) {
        removeArtworkFiles(config, fileKey);
        throw err;
      }

      audit(db, auth.user.id, autoApprove && !isSuper ? "artwork.upload_verified" : "artwork.upload", id);
      const row = getArtwork(db, id, auth.user.id)!;
      res.status(201).json({ item: toArtworkDto(row, true) });
    }
  );

  router.delete("/:id", requireAuth, (req, res) => {
    const auth = getAuth(res)!;
    const id = String(req.params.id);
    if (!ARTWORK_ID.test(id)) return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");
    const row = getArtwork(db, id, auth.user.id);
    const isOwner = row?.user_id === auth.user.id;
    const canModerate = auth.user.role === "mod" || auth.user.role === "superadmin";
    if (!row || (!isOwner && !canModerate)) {
      return sendError(res, 404, "not_found", "Không tìm thấy tác phẩm.");
    }
    db.prepare("DELETE FROM artworks WHERE id = ?").run(id);
    removeArtworkFiles(config, row.file_key);
    audit(db, auth.user.id, isOwner ? "artwork.delete" : "artwork.delete_by_staff", id);
    res.json({ ok: true });
  });

  return router;
}

export function myArtworkRoutes(db: Db): Router {
  const router = Router();
  router.get("/", requireAuth, (req, res) => {
    const auth = getAuth(res)!;
    const q = parseInput(listQuerySchema, req.query);
    const { rows, nextCursor } = listArtworks(db, {
      userId: auth.user.id,
      viewerUserId: auth.user.id,
      cursor: q.cursor,
      limit: q.limit ?? 48,
    });
    res.json({ items: rows.map((r) => toArtworkDto(r, true)), nextCursor });
  });
  return router;
}
