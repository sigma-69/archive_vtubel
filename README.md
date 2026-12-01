# archive_vtubel

Full-stack artbook and community fanart archive (**Project Hải Cẩu**) built with React 19, TypeScript, Three.js, Express 5, and SQLite (`node:sqlite`).

## Overview

`archive_vtubel` provides a curated exhibition space for original VTubel illustrations, community fanart submissions, and event memory collections, backed by a moderation workflow and hardened media/auth pipeline.

### Key Features

- **Curated Gallery & Discovery (`/gallery`, `/art/:id`, `/artist/:username`)**
  - Filter by category (`VTubel` / `Fanart`), memory albums (`Anniversary`, `Offline`, `Milestone`), and `#tags`, with full-text search and `Newest` / `Most Liked` sorting.
  - Composite keyset pagination (`likes:seq`) to keep feeds consistent under concurrent likes and uploads.
  - Lightbox viewer with keyboard navigation (`←` / `→`), `100%–250%` zoom, likes, direct share links, and public artist portfolio pages.
- **Interactive Landing & 3D Letter Drawer (`/`)**
  - 3D perspective tilt artwork frames, stacked memory album cards synced with live database counts, and smooth scrolling via Lenis.
  - Procedural Three.js drawer scene in the footer with an animated unfolding letter rendered onto high-DPI canvas textures and floating origami planes.
- **Auth, Uploads & Moderation (`/login`, `/register`, `/upload`, `/me`, `/account`, `/admin`)**
  - Cookie-based sessions with `scrypt` password hashing, CSRF token validation, session rotation on credential changes, and per-IP/account rate limiting.
  - Image upload pipeline (`JPG`/`PNG`/`WebP` up to 12 MB) re-encoded through `sharp` into WebP + thumbnails to strip EXIF metadata and reject polyglot/decompression-bomb payloads.
  - Single Super Admin dashboard for approving/rejecting submissions, managing accounts, and reviewing audit logs.
- **Bilingual UI (`VI` / `EN`)**
  - Default Vietnamese with single-click toggle to English, fixed-grid headers for zero layout shift (`0px` CLS), and hybrid SVG gooey + staggered word-blur transitions (`GooeyBlurText`).

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS v4, Radix UI, Motion, Three.js, Lenis, Lucide |
| Backend | Node.js 22 (`node:sqlite`), Express 5, TypeScript, Sharp, Multer, Zod, Helmet, `express-rate-limit` |
| Testing & CI | `node:test` integration & security suite (83 tests), GitHub Actions |

## Project Structure

```text
archive_vtubel/
├── .github/workflows/ci.yml   # Automated build & security test pipeline
├── client/                    # React + Vite SPA
│   ├── public/                # Static assets (Fluent 3D emojis, favicon)
│   └── src/
│       ├── auth/              # Session context & route guards
│       ├── components/        # Shared UI, auth mascot, 3D footer, lightbox
│       ├── config/            # Localized showcase & album configuration
│       ├── i18n/              # VI/EN translation bundles & context
│       ├── lib/               # Fetch wrapper (CSRF-aware) & formatters
│       └── pages/             # Route views
└── server/                    # Express API & SQLite persistence
    ├── src/
    │   ├── routes/            # auth, artworks, artists, media, admin
    │   ├── scripts/           # Super Admin CLI (create / reset)
    │   ├── db.ts              # Schema & idempotent migrations
    │   ├── images.ts          # Sharp WebP encoder & bounded concurrency queue
    │   ├── middleware.ts      # Origin, Host, CSRF, auth & rate-limit guards
    │   ├── password.ts        # scrypt hashing & timing-safe verification
    │   └── sessions.ts        # Sliding + absolute TTL session store
    └── tests/                 # End-to-end API & security regression tests
```

## API Summary

| Method & Path | Access | Purpose |
| :--- | :--- | :--- |
| `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout` | Public / Auth | Account registration, login, session teardown |
| `GET /api/auth/me`, `POST /api/auth/profile`, `POST /api/auth/change-password` | Auth + CSRF | Current user, artist bio/social links, password rotation |
| `GET /api/artworks`, `GET /api/artworks/meta`, `GET /api/artworks/:id` | Public | Paginated approved gallery, album/tag counts, artwork detail |
| `POST /api/artworks`, `DELETE /api/artworks/:id`, `GET /api/me/artworks` | Auth + CSRF | Upload artwork, delete own work, view submission status |
| `POST /api/artworks/:id/like`, `DELETE /api/artworks/:id/like` | Auth + CSRF | Idempotent like/unlike on approved works |
| `GET /api/artists/:username` | Public | Public artist portfolio and approved works |
| `GET /api/admin/*`, `POST /api/admin/artworks/:id/review` | Super Admin + CSRF | Moderation queue, user status management, audit log |

## Local Development

Requires **Node.js >= 22** (uses the built-in `node:sqlite` module).

```bash
# 1. Start the API server (http://127.0.0.1:4000)
cd server
npm install
npm run dev

# 2. Start the Vite dev server (http://localhost:5173, proxies /api and /media)
cd ../client
npm install
npm run dev
```

Optional environment overrides are documented in [`server/.env.example`](./server/.env.example).

### Super Admin & Tests

```bash
cd server

# Run the API & security test suite
npm test

# Create or reset the Super Admin password
npm run admin:create
npm run admin:reset
```

> Runtime state under `server/data/` (SQLite database, uploaded media, initial admin credential file) is excluded from Git via `.gitignore`.

## Credits & Acknowledgments

- Website created & maintained by **TGOW**.
- UI primitives & styling: [Radix UI](https://github.com/radix-ui/primitives) (MIT), [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss) (MIT), [Lucide](https://github.com/lucide-icons/lucide) (ISC).
- Interactive 3D & motion: [Three.js](https://github.com/mrdoob/three.js) (MIT), [Motion](https://github.com/motiondivision/motion) (MIT), [Lenis](https://github.com/darkroomengineering/lenis) (MIT).
- Seal & heart iconography: [Microsoft Fluent UI Emoji](https://github.com/microsoft/fluentui-emoji) (MIT) and [Twemoji](https://github.com/jdecked/twemoji) (`1f9ad`, CC-BY 4.0 / MIT).
- Footer drawer interaction inspired by Jean Chen's paper airplane footer concept.
