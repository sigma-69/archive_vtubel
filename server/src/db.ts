import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export type Db = DatabaseSync;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  username          TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email             TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash     TEXT NOT NULL,
  role              TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','mod','admin','superadmin')),
  is_artist         INTEGER NOT NULL DEFAULT 0 CHECK (is_artist IN (0,1)),
  verified          INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0,1)),
  display_name      TEXT NOT NULL DEFAULT '',
  commission_status TEXT NOT NULL DEFAULT 'closed' CHECK (commission_status IN ('open','closed')),
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','banned')),
  bio               TEXT NOT NULL DEFAULT '',
  social_url        TEXT NOT NULL DEFAULT '',
  failed_logins     INTEGER NOT NULL DEFAULT 0,
  locked_until      INTEGER NOT NULL DEFAULT 0,
  created_at        INTEGER NOT NULL
);

-- Exactly one super admin can ever exist (enforced by the database itself).
CREATE UNIQUE INDEX IF NOT EXISTS one_superadmin ON users(role) WHERE role = 'superadmin';

CREATE TABLE IF NOT EXISTS sessions (
  id           TEXT PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token   TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS artworks (
  id            TEXT PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  category      TEXT NOT NULL CHECK (category IN ('vtubel','fanart')),
  album         TEXT NOT NULL DEFAULT '' CHECK (album IN ('','anniversary','offline','milestone')),
  tags_json     TEXT NOT NULL DEFAULT '[]',
  credit_handle TEXT NOT NULL DEFAULT '',
  credit_url    TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reject_reason TEXT NOT NULL DEFAULT '',
  width            INTEGER NOT NULL,
  height           INTEGER NOT NULL,
  bytes            INTEGER NOT NULL,
  file_key         TEXT NOT NULL UNIQUE,
  storage_provider TEXT NOT NULL DEFAULT 'local' CHECK (storage_provider IN ('local','r2','b2')),
  has_original     INTEGER NOT NULL DEFAULT 0 CHECK (has_original IN (0,1)),
  created_at       INTEGER NOT NULL,
  reviewed_at   INTEGER,
  reviewed_by   INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS artworks_status ON artworks(status, category);
CREATE INDEX IF NOT EXISTS artworks_user ON artworks(user_id, created_at);

CREATE TABLE IF NOT EXISTS artwork_tags (
  artwork_id TEXT NOT NULL REFERENCES artworks(id) ON DELETE CASCADE,
  tag        TEXT NOT NULL,
  PRIMARY KEY (artwork_id, tag)
);
CREATE INDEX IF NOT EXISTS artwork_tags_tag ON artwork_tags(tag);

CREATE TABLE IF NOT EXISTS artwork_likes (
  artwork_id TEXT NOT NULL REFERENCES artworks(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (artwork_id, user_id)
);
CREATE INDEX IF NOT EXISTS artwork_likes_art ON artwork_likes(artwork_id);
CREATE INDEX IF NOT EXISTS artwork_likes_user ON artwork_likes(user_id);

CREATE TABLE IF NOT EXISTS role_requests (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type          TEXT NOT NULL CHECK (type IN ('artist_upgrade','verified_badge')),
  display_name  TEXT NOT NULL DEFAULT '',
  portfolio_url TEXT NOT NULL DEFAULT '',
  note          TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reject_reason TEXT NOT NULL DEFAULT '',
  created_at    INTEGER NOT NULL,
  reviewed_at   INTEGER,
  reviewed_by   INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS role_requests_status ON role_requests(status, type, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS one_pending_request_per_type
  ON role_requests(user_id, type) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS community_posts (
  id            TEXT PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type          TEXT NOT NULL CHECK (type IN ('letter','moment','prompt')),
  title         TEXT NOT NULL,
  body          TEXT NOT NULL,
  card_tone     TEXT NOT NULL DEFAULT 'glacier' CHECK (card_tone IN ('glacier','gold','snow')),
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reject_reason TEXT NOT NULL DEFAULT '',
  has_image     INTEGER NOT NULL DEFAULT 0 CHECK (has_image IN (0,1)),
  image_width   INTEGER NOT NULL DEFAULT 0,
  image_height  INTEGER NOT NULL DEFAULT 0,
  image_bytes      INTEGER NOT NULL DEFAULT 0,
  file_key         TEXT UNIQUE,
  storage_provider TEXT NOT NULL DEFAULT 'local' CHECK (storage_provider IN ('local','r2','b2')),
  created_at       INTEGER NOT NULL,
  reviewed_at   INTEGER,
  reviewed_by   INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS community_posts_status ON community_posts(status, type);
CREATE INDEX IF NOT EXISTS community_posts_user ON community_posts(user_id, created_at);

CREATE TABLE IF NOT EXISTS community_post_likes (
  post_id    TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS community_likes_post ON community_post_likes(post_id);
CREATE INDEX IF NOT EXISTS community_likes_user ON community_post_likes(user_id);

CREATE TABLE IF NOT EXISTS site_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  ts       INTEGER NOT NULL,
  actor_id INTEGER,
  action   TEXT NOT NULL,
  target   TEXT NOT NULL DEFAULT '',
  detail   TEXT NOT NULL DEFAULT ''
);
`;

function ensureColumn(db: Db, table: string, column: string, definition: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as unknown as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

/**
 * Rebuilds `users` when upgrading from older schemas so authority roles
 * (`user`, `mod`, `admin`, `superadmin`) and orthogonal capability flags
 * (`is_artist`, `verified`) work cleanly across both members and staff.
 */
function migrateUsersTable(db: Db) {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get() as unknown as { sql?: string } | undefined;
  const cols = new Set(
    (db.prepare("PRAGMA table_info(users)").all() as unknown as Array<{ name: string }>).map((c) => c.name)
  );
  if (
    row?.sql?.includes("'mod'") &&
    row.sql.includes("'admin'") &&
    !row.sql.includes("'artist'") &&
    cols.has("is_artist") &&
    cols.has("verified")
  ) {
    return;
  }

  const verifiedSource = cols.has("verified")
    ? "CASE WHEN role = 'superadmin' THEN 1 ELSE verified END"
    : cols.has("artist_verified")
      ? "CASE WHEN role = 'superadmin' THEN 1 ELSE artist_verified END"
      : "CASE WHEN role = 'superadmin' THEN 1 ELSE 0 END";
  const isArtistSource = cols.has("is_artist")
    ? "CASE WHEN role IN ('artist','superadmin') THEN 1 ELSE is_artist END"
    : "CASE WHEN role IN ('artist','superadmin') THEN 1 ELSE 0 END";
  const pick = (name: string, fallback: string) => (cols.has(name) ? name : fallback);

  db.exec("PRAGMA foreign_keys = OFF;");
  db.exec("BEGIN IMMEDIATE;");
  try {
    db.exec(`
      CREATE TABLE users_v4 (
        id                INTEGER PRIMARY KEY AUTOINCREMENT,
        username          TEXT NOT NULL UNIQUE COLLATE NOCASE,
        email             TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash     TEXT NOT NULL,
        role              TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','mod','admin','superadmin')),
        is_artist         INTEGER NOT NULL DEFAULT 0 CHECK (is_artist IN (0,1)),
        verified          INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0,1)),
        display_name      TEXT NOT NULL DEFAULT '',
        commission_status TEXT NOT NULL DEFAULT 'closed' CHECK (commission_status IN ('open','closed')),
        status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','banned')),
        bio               TEXT NOT NULL DEFAULT '',
        social_url        TEXT NOT NULL DEFAULT '',
        failed_logins     INTEGER NOT NULL DEFAULT 0,
        locked_until      INTEGER NOT NULL DEFAULT 0,
        created_at        INTEGER NOT NULL
      );
      INSERT INTO users_v4 (
        id, username, email, password_hash, role, is_artist, verified, display_name,
        commission_status, status, bio, social_url, failed_logins, locked_until, created_at
      )
      SELECT
        id, username, email, password_hash,
        CASE WHEN role = 'artist' THEN 'user' ELSE role END,
        ${isArtistSource},
        ${verifiedSource},
        ${pick("display_name", "''")},
        ${pick("commission_status", "'closed'")},
        status,
        ${pick("bio", "''")},
        ${pick("social_url", "''")},
        failed_logins, locked_until, created_at
      FROM users;
      DROP TABLE users;
      ALTER TABLE users_v4 RENAME TO users;
      CREATE UNIQUE INDEX IF NOT EXISTS one_superadmin ON users(role) WHERE role = 'superadmin';
    `);
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  } finally {
    db.exec("PRAGMA foreign_keys = ON;");
  }
}

function migrateRoleRequestsTable(db: Db) {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'role_requests'")
    .get() as unknown as { sql?: string } | undefined;
  if (!row?.sql || row.sql.includes("'verified_badge'")) return;

  db.exec("PRAGMA foreign_keys = OFF;");
  db.exec("BEGIN IMMEDIATE;");
  try {
    db.exec(`
      CREATE TABLE role_requests_v2 (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type          TEXT NOT NULL CHECK (type IN ('artist_upgrade','verified_badge')),
        display_name  TEXT NOT NULL DEFAULT '',
        portfolio_url TEXT NOT NULL DEFAULT '',
        note          TEXT NOT NULL DEFAULT '',
        status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
        reject_reason TEXT NOT NULL DEFAULT '',
        created_at    INTEGER NOT NULL,
        reviewed_at   INTEGER,
        reviewed_by   INTEGER REFERENCES users(id) ON DELETE SET NULL
      );
      INSERT INTO role_requests_v2 (
        id, user_id, type, display_name, portfolio_url, note,
        status, reject_reason, created_at, reviewed_at, reviewed_by
      )
      SELECT
        id, user_id,
        CASE WHEN type = 'artist_verified' THEN 'verified_badge' ELSE type END,
        display_name, portfolio_url, note,
        status, reject_reason, created_at, reviewed_at, reviewed_by
      FROM role_requests;
      DROP TABLE role_requests;
      ALTER TABLE role_requests_v2 RENAME TO role_requests;
      CREATE INDEX IF NOT EXISTS role_requests_status ON role_requests(status, type, created_at);
      CREATE UNIQUE INDEX IF NOT EXISTS one_pending_request_per_type
        ON role_requests(user_id, type) WHERE status = 'pending';
    `);
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  } finally {
    db.exec("PRAGMA foreign_keys = ON;");
  }
}

const DEFAULT_SETTINGS: ReadonlyArray<[string, string]> = [
  ["registration_open", "1"],
  ["uploads_enabled", "1"],
  ["community_enabled", "1"],
  ["require_approval_for_verified", "0"],
  ["max_pending_per_user", ""],
  ["announcement_banner", ""],
];

export function openDb(dataDir: string): Db {
  fs.mkdirSync(path.join(dataDir, "uploads"), { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, "app.db"));
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec(SCHEMA);

  migrateUsersTable(db);
  migrateRoleRequestsTable(db);

  ensureColumn(db, "users", "bio", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "users", "social_url", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "users", "is_artist", "INTEGER NOT NULL DEFAULT 0 CHECK (is_artist IN (0,1))");
  ensureColumn(db, "users", "verified", "INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0,1))");
  db.exec("UPDATE users SET is_artist = 1, verified = 1 WHERE role = 'superadmin';");
  ensureColumn(db, "users", "display_name", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(
    db,
    "users",
    "commission_status",
    "TEXT NOT NULL DEFAULT 'closed' CHECK (commission_status IN ('open','closed'))"
  );
  ensureColumn(
    db,
    "artworks",
    "album",
    "TEXT NOT NULL DEFAULT '' CHECK (album IN ('','anniversary','offline','milestone'))"
  );
  ensureColumn(db, "artworks", "tags_json", "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(
    db,
    "artworks",
    "storage_provider",
    "TEXT NOT NULL DEFAULT 'local' CHECK (storage_provider IN ('local','r2','b2'))"
  );
  ensureColumn(
    db,
    "artworks",
    "has_original",
    "INTEGER NOT NULL DEFAULT 0 CHECK (has_original IN (0,1))"
  );
  ensureColumn(
    db,
    "community_posts",
    "storage_provider",
    "TEXT NOT NULL DEFAULT 'local' CHECK (storage_provider IN ('local','r2','b2'))"
  );
  db.exec("CREATE INDEX IF NOT EXISTS artworks_album ON artworks(status, album);");

  const seedSetting = db.prepare(
    "INSERT OR IGNORE INTO site_settings (key, value, updated_at) VALUES (?, ?, ?)"
  );
  const now = Date.now();
  for (const [key, value] of DEFAULT_SETTINGS) {
    seedSetting.run(key, value, now);
  }

  return db;
}
