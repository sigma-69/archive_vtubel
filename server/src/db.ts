import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export type Db = DatabaseSync;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','superadmin')),
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','banned')),
  bio           TEXT NOT NULL DEFAULT '',
  social_url    TEXT NOT NULL DEFAULT '',
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until  INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL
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
  width         INTEGER NOT NULL,
  height        INTEGER NOT NULL,
  bytes         INTEGER NOT NULL,
  file_key      TEXT NOT NULL UNIQUE,
  created_at    INTEGER NOT NULL,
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

export function openDb(dataDir: string): Db {
  fs.mkdirSync(path.join(dataDir, "uploads"), { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, "app.db"));
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec(SCHEMA);

  // Idempotent upgrades for existing databases created prior to albums/tags/profile fields.
  ensureColumn(db, "users", "bio", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "users", "social_url", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(
    db,
    "artworks",
    "album",
    "TEXT NOT NULL DEFAULT '' CHECK (album IN ('','anniversary','offline','milestone'))"
  );
  ensureColumn(db, "artworks", "tags_json", "TEXT NOT NULL DEFAULT '[]'");
  db.exec("CREATE INDEX IF NOT EXISTS artworks_album ON artworks(status, album);");

  return db;
}
