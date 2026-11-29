import { Router } from "express";
import type { AppConfig } from "../config.js";
import type { Db } from "../db.js";
import { getAuth, sendError } from "../middleware.js";
import { getArtwork } from "../services.js";
import { ARTWORK_ID } from "../validators.js";
import { uploadPath } from "./artworks.js";

export function mediaRoutes(db: Db, config: AppConfig): Router {
  const router = Router();

  router.get("/:id/:variant", (req, res) => {
    const id = String(req.params.id);
    const variant = String(req.params.variant);
    const notFound = () => sendError(res, 404, "not_found", "Không tìm thấy ảnh.");

    if (!ARTWORK_ID.test(id) || (variant !== "full" && variant !== "thumb")) return notFound();
    const row = getArtwork(db, id);
    if (!row) return notFound();

    let isPublic = row.status === "approved";
    if (!isPublic) {
      const auth = getAuth(res);
      const allowed = !!auth && (auth.user.id === row.user_id || auth.user.role === "superadmin");
      if (!allowed) return notFound();
    }

    res.setHeader("Content-Type", "image/webp");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Vary", "Cookie");
    res.setHeader("Cache-Control", isPublic ? "public, max-age=3600" : "private, no-store");
    res.sendFile(uploadPath(config, row.file_key, variant), { dotfiles: "deny" }, (err) => {
      if (err && !res.headersSent) notFound();
    });
  });

  return router;
}
