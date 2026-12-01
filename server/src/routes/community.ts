import fs from "node:fs";
import { Router, type RequestHandler } from "express";
import multer from "multer";
import type { AppConfig } from "../config.js";
import type { Db } from "../db.js";
import { processImage } from "../images.js";
import { getAuth, requireAuth, sendError } from "../middleware.js";
import {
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
import { ARTWORK_ID, communityListQuerySchema, communityPostFieldsSchema } from "../validators.js";
import { MAX_UPLOAD_BYTES, removeArtworkFiles, uploadPath } from "./artworks.js";

/**
 * Community space for all signed-in members (letters, offline/goods moments, art prompts).
 * Kept completely separate from the artist-only `/api/artworks` gallery.
 */
export function communityRoutes(db: Db, config: AppConfig): Router {
  const router = Router();

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_UPLOAD_BYTES,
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

  router.get("/posts", (req, res) => {
    const q = parseInput(communityListQuerySchema, req.query);
    const auth = getAuth(res);
    const { rows, nextCursor } = listCommunityPosts(db, {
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

  router.get("/me", requireAuth, (req, res) => {
    const auth = getAuth(res)!;
    const q = parseInput(communityListQuerySchema, req.query);
    const { rows, nextCursor } = listCommunityPosts(db, {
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
    (_req, res, next) => {
      const auth = getAuth(res)!;
      const settings = getSiteSettings(db);
      if (!settings.communityEnabled && auth.user.role !== "superadmin") {
        return sendError(
          res,
          403,
          "community_disabled",
          "Quản trị hệ thống đang tạm đóng đăng bài cộng đồng."
        );
      }
      if (!shouldAutoApprove(db, auth.user, "community")) {
        const pendingLimit = settings.maxPendingPerUser ?? config.limits.maxPendingPerUser;
        const pending = db
          .prepare("SELECT COUNT(*) AS c FROM community_posts WHERE user_id = ? AND status = 'pending'")
          .get(auth.user.id) as unknown as { c: number };
        if (pending.c >= pendingLimit) {
          return sendError(
            res,
            429,
            "quota",
            "Bạn đang có quá nhiều bài cộng đồng chờ duyệt, hãy đợi duyệt xong rồi đăng tiếp."
          );
        }
      }
      const hourAgo = Date.now() - 60 * 60 * 1000;
      const recent = db
        .prepare("SELECT COUNT(*) AS c FROM community_posts WHERE user_id = ? AND created_at > ?")
        .get(auth.user.id, hourAgo) as unknown as { c: number };
      if (recent.c >= config.limits.uploadsPerUserPerHour) {
        return sendError(res, 429, "quota", "Bạn đã đăng quá nhiều bài trong 1 giờ, hãy thử lại sau.");
      }
      next();
    },
    maybeMultipart,
    async (req, res) => {
      const auth = getAuth(res)!;
      const fields = parseInput(communityPostFieldsSchema, { ...req.body });
      const autoApprove = shouldAutoApprove(db, auth.user, "community");
      const isStaff = auth.user.role === "superadmin" || auth.user.role === "mod";
      const now = Date.now();
      const id = newArtworkId();

      let fileKey: string | null = null;
      let width = 0;
      let height = 0;
      let bytes = 0;

      if (req.file) {
        const processed = await processImage(req.file.buffer);
        fileKey = newFileKey();
        width = processed.width;
        height = processed.height;
        bytes = processed.full.length;

        await fs.promises.writeFile(uploadPath(config, fileKey, "full"), processed.full, {
          flag: "wx",
          mode: 0o600,
        });
        await fs.promises.writeFile(uploadPath(config, fileKey, "thumb"), processed.thumb, {
          flag: "wx",
          mode: 0o600,
        });
      }

      try {
        db.prepare(
          `INSERT INTO community_posts (
             id, user_id, type, title, body, card_tone, status,
             has_image, image_width, image_height, image_bytes, file_key,
             created_at, reviewed_at, reviewed_by
           )
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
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
          now,
          autoApprove ? now : null,
          isStaff ? auth.user.id : null
        );
      } catch (err) {
        if (fileKey) removeArtworkFiles(config, fileKey);
        throw err;
      }

      audit(db, auth.user.id, "community.create", id, fields.type);
      const row = getCommunityPost(db, id, auth.user.id)!;
      res.status(201).json({ item: toCommunityPostDto(row, true) });
    }
  );

  router.post("/posts/:id/like", requireAuth, (req, res) => {
    const auth = getAuth(res)!;
    const id = String(req.params.id);
    if (!ARTWORK_ID.test(id)) return sendError(res, 404, "not_found", "Không tìm thấy bài viết.");
    const row = getCommunityPost(db, id, auth.user.id);
    if (!row || row.status !== "approved") {
      return sendError(res, 404, "not_found", "Không tìm thấy bài viết.");
    }

    db.prepare(
      "INSERT OR IGNORE INTO community_post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)"
    ).run(id, auth.user.id, Date.now());

    const countRow = db
      .prepare("SELECT COUNT(*) AS c FROM community_post_likes WHERE post_id = ?")
      .get(id) as unknown as { c: number };
    res.json({ liked: true, likeCount: Number(countRow.c) });
  });

  router.delete("/posts/:id/like", requireAuth, (req, res) => {
    const auth = getAuth(res)!;
    const id = String(req.params.id);
    if (!ARTWORK_ID.test(id)) return sendError(res, 404, "not_found", "Không tìm thấy bài viết.");
    const row = getCommunityPost(db, id, auth.user.id);
    if (!row || row.status !== "approved") {
      return sendError(res, 404, "not_found", "Không tìm thấy bài viết.");
    }

    db.prepare("DELETE FROM community_post_likes WHERE post_id = ? AND user_id = ?").run(
      id,
      auth.user.id
    );

    const countRow = db
      .prepare("SELECT COUNT(*) AS c FROM community_post_likes WHERE post_id = ?")
      .get(id) as unknown as { c: number };
    res.json({ liked: false, likeCount: Number(countRow.c) });
  });

  router.delete("/posts/:id", requireAuth, (req, res) => {
    const auth = getAuth(res)!;
    const id = String(req.params.id);
    if (!ARTWORK_ID.test(id)) return sendError(res, 404, "not_found", "Không tìm thấy bài viết.");
    const row = getCommunityPost(db, id, auth.user.id);
    const isOwner = row?.user_id === auth.user.id;
    const canModerate = auth.user.role === "mod" || auth.user.role === "superadmin";
    if (!row || (!isOwner && !canModerate)) {
      return sendError(res, 404, "not_found", "Không tìm thấy bài viết.");
    }
    db.prepare("DELETE FROM community_posts WHERE id = ?").run(id);
    if (row.file_key) removeArtworkFiles(config, row.file_key);
    audit(db, auth.user.id, isOwner ? "community.delete" : "community.delete_by_staff", id);
    res.json({ ok: true });
  });

  return router;
}
