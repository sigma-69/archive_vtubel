import { Router, type Response } from "express";
import type { Db } from "../db.js";
import { getAuth, sendError } from "../middleware.js";
import { getArtwork, getCommunityPost } from "../services.js";
import type { MediaStorage, MediaVariant } from "../storage.js";
import type { StorageProvider } from "../types.js";
import { ARTWORK_ID, usernameSchema } from "../validators.js";

function safeDownloadFilename(title: string, id: string): string {
  const ascii = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 48);
  const slug = ascii || "artwork";
  return `${slug}-${id.slice(0, 6)}.webp`;
}

async function streamHardenedWebp(
  res: Response,
  storage: MediaStorage,
  provider: StorageProvider,
  fileKey: string,
  variant: MediaVariant,
  isPublic: boolean,
  onNotFound: () => void,
  opts: { downloadFilename?: string; fallbackVariant?: MediaVariant } = {}
) {
  let opened = await storage.openStream(provider, fileKey, variant);
  if (!opened && opts.fallbackVariant) {
    opened = await storage.openStream(provider, fileKey, opts.fallbackVariant);
  }
  if (!opened) return onNotFound();

  res.setHeader("Content-Type", "image/webp");
  res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("Vary", "Cookie");
  res.setHeader(
    "Cache-Control",
    isPublic ? "public, max-age=31536000, immutable" : "private, no-store"
  );
  if (opts.downloadFilename) {
    res.setHeader("Content-Disposition", `attachment; filename="${opts.downloadFilename}"`);
  }
  if (opened.contentLength !== undefined) {
    res.setHeader("Content-Length", String(opened.contentLength));
  }

  opened.stream.on("error", () => {
    if (!res.headersSent) onNotFound();
    else res.end();
  });
  opened.stream.pipe(res);
}

export function mediaRoutes(db: Db, storage: MediaStorage): Router {
  const router = Router();

  router.get("/avatar/:username", async (req, res) => {
    const rawUsername = String(req.params.username ?? "");
    const notFound = () => sendError(res, 404, "not_found", "Không tìm thấy ảnh đại diện.");
    if (!usernameSchema.safeParse(rawUsername).success) return notFound();

    const row = await db.get<{ avatar_key: string | null; avatar_provider: StorageProvider }>(
      "SELECT avatar_key, avatar_provider FROM users WHERE username = ? COLLATE NOCASE AND status = 'active'",
      rawUsername
    );
    if (!row?.avatar_key) return notFound();

    const opened = await storage.openStream(row.avatar_provider, row.avatar_key, "full");
    if (!opened) return notFound();

    const versioned = typeof req.query.v === "string" && req.query.v === row.avatar_key.slice(0, 8);
    res.setHeader("Content-Type", "image/webp");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader(
      "Cache-Control",
      versioned ? "public, max-age=31536000, immutable" : "public, max-age=300"
    );
    if (opened.contentLength !== undefined) {
      res.setHeader("Content-Length", String(opened.contentLength));
    }
    opened.stream.on("error", () => {
      if (!res.headersSent) notFound();
      else res.end();
    });
    opened.stream.pipe(res);
  });

  router.get("/community/:id/:variant", async (req, res) => {
    const id = String(req.params.id);
    const variant = String(req.params.variant);
    const notFound = () => sendError(res, 404, "not_found", "Không tìm thấy ảnh.");

    if (!ARTWORK_ID.test(id) || (variant !== "full" && variant !== "thumb")) return notFound();
    const row = await getCommunityPost(db, id);
    if (!row || !row.has_image || !row.file_key) return notFound();

    const isPublic = row.status === "approved";
    if (!isPublic) {
      const auth = getAuth(res);
      const allowed =
        !!auth &&
        (auth.user.id === row.user_id ||
          auth.user.role === "mod" ||
          auth.user.role === "superadmin");
      if (!allowed) return notFound();
    }

    await streamHardenedWebp(res, storage, row.storage_provider, row.file_key, variant, isPublic, notFound);
  });

  router.get("/:id/download", async (req, res) => {
    const id = String(req.params.id);
    const notFound = () => sendError(res, 404, "not_found", "Không tìm thấy ảnh.");
    if (!ARTWORK_ID.test(id)) return notFound();

    const row = await getArtwork(db, id);
    if (!row) return notFound();

    const isPublic = row.status === "approved";
    if (!isPublic) {
      const auth = getAuth(res);
      const allowed =
        !!auth &&
        (auth.user.id === row.user_id ||
          auth.user.role === "mod" ||
          auth.user.role === "superadmin");
      if (!allowed) return notFound();
    }

    const preferred: MediaVariant = row.has_original ? "original" : "full";
    await streamHardenedWebp(
      res,
      storage,
      row.storage_provider,
      row.file_key,
      preferred,
      isPublic,
      notFound,
      {
        downloadFilename: safeDownloadFilename(row.title, row.id),
        fallbackVariant: preferred === "original" ? "full" : undefined,
      }
    );
  });

  router.get("/:id/:variant", async (req, res) => {
    const id = String(req.params.id);
    const variant = String(req.params.variant);
    const notFound = () => sendError(res, 404, "not_found", "Không tìm thấy ảnh.");

    if (!ARTWORK_ID.test(id) || (variant !== "full" && variant !== "thumb")) return notFound();
    const row = await getArtwork(db, id);
    if (!row) return notFound();

    const isPublic = row.status === "approved";
    if (!isPublic) {
      const auth = getAuth(res);
      const allowed =
        !!auth &&
        (auth.user.id === row.user_id ||
          auth.user.role === "mod" ||
          auth.user.role === "superadmin");
      if (!allowed) return notFound();
    }

    await streamHardenedWebp(res, storage, row.storage_provider, row.file_key, variant, isPublic, notFound);
  });

  return router;
}
