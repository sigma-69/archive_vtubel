import fs from "node:fs";
import path from "node:path";
import express from "express";
import helmet from "helmet";
import type { AppConfig } from "./config.js";
import { openDb } from "./db.js";
import { createMailer, type Mailer } from "./mailer.js";
import {
  authenticate,
  createErrorHandler,
  createLimiters,
  csrfGuard,
  extraHeaders,
  hostGuard,
  noStore,
  sendError,
} from "./middleware.js";
import { adminRoutes } from "./routes/admin.js";
import { artistRoutes } from "./routes/artists.js";
import { artworkRoutes, myArtworkRoutes } from "./routes/artworks.js";
import { authRoutes } from "./routes/auth.js";
import { communityRoutes } from "./routes/community.js";
import { mediaRoutes } from "./routes/media.js";
import { requestRoutes } from "./routes/requests.js";
import { getSiteSettings } from "./services.js";
import { purgeExpiredSessions } from "./sessions.js";
import { MediaStorage, type StorageDriver } from "./storage.js";
import type { StorageProvider } from "./types.js";

export interface CreateAppOptions {
  storageDrivers?: Partial<Record<StorageProvider, StorageDriver>>;
  mailer?: Mailer;
  quietConsoleMail?: boolean;
}

export async function createApp(config: AppConfig, opts: CreateAppOptions = {}) {
  const db = await openDb(config);
  const storage = new MediaStorage(config, opts.storageDrivers);
  const mailer = opts.mailer ?? createMailer(config, { quietConsole: opts.quietConsoleMail });
  await purgeExpiredSessions(db, config);
  const purgeTimer = setInterval(() => {
    purgeExpiredSessions(db, config).catch(() => undefined);
  }, 60 * 60 * 1000);
  purgeTimer.unref();

  const limiters = createLimiters(config);
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy);

  app.use(hostGuard(config));
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:", "blob:"],
          fontSrc: ["'self'", "data:"],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          ...(config.isProd ? { upgradeInsecureRequests: [] } : {}),
        },
      },
      crossOriginResourcePolicy: { policy: "same-origin" },
      referrerPolicy: { policy: "no-referrer" },
      strictTransportSecurity: config.isProd,
    })
  );
  app.use(extraHeaders());

  app.use("/api", noStore(), limiters.api);
  app.use(express.json({ limit: "20kb", strict: true }));
  app.use(authenticate(db, config));
  app.use("/api", csrfGuard(config));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.get("/api/settings/public", async (_req, res) => {
    const s = await getSiteSettings(db);
    res.json({
      registrationOpen: s.registrationOpen,
      uploadsEnabled: s.uploadsEnabled,
      communityEnabled: s.communityEnabled,
      announcementBanner: s.announcementBanner,
      maxUploadMb: Math.round(config.limits.maxUploadBytes / (1024 * 1024)),
      uploadsPerHour: config.limits.uploadsPerUserPerHour,
      maxPendingPerUser: s.maxPendingPerUser ?? config.limits.maxPendingPerUser,
    });
  });
  app.use("/api/auth", authRoutes(db, config, limiters, storage, mailer));
  app.use("/api/artworks", artworkRoutes(db, config, storage));
  app.use("/api/artists", artistRoutes(db));
  app.use("/api/community", communityRoutes(db, config, storage));
  app.use("/api/requests", requestRoutes(db));
  app.use("/api/me/artworks", myArtworkRoutes(db));
  app.use("/api/admin", adminRoutes(db, config, storage));
  app.use("/media", mediaRoutes(db, storage));

  app.use("/api", (_req, res) => sendError(res, 404, "not_found", "Không tìm thấy đường dẫn."));

  if (config.clientDistDir && fs.existsSync(config.clientDistDir)) {
    const dist = config.clientDistDir;
    app.use(express.static(dist, { dotfiles: "ignore", index: false }));
    app.use((req, res, next) => {
      if (req.method !== "GET" || req.path.startsWith("/media/")) return next();
      res.sendFile(path.join(dist, "index.html"));
    });
  }

  app.use(createErrorHandler(config));

  return {
    app,
    db,
    config,
    storage,
    mailer,
    close() {
      clearInterval(purgeTimer);
      db.close();
    },
  };
}
