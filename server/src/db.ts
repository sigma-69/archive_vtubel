import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createClient, type Client as LibsqlClient, type Row as LibsqlRow } from "@libsql/client";
import type { AppConfig } from "./config.js";

export type SqlParam = string | number | null;
export type DbKind = "local" | "turso";

export interface RunResult {
  changes: number;
  lastInsertRowid: number;
}

/**
 * Unified async database adapter backed by either local `node:sqlite` (fast, zero-network
 * dev & hermetic tests) or remote Turso Cloud via `@libsql/client`.
 */
export interface Db {
  readonly kind: DbKind;
  readonly target: string;
  get<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]): Promise<T[]>;
  run(sql: string, ...params: SqlParam[]): Promise<RunResult>;
  exec(sql: string): Promise<void>;
  close(): void;
}

function normalizePlainRow<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    out[k] = typeof v === "bigint" ? Number(v) : v;
  }
  return out as T;
}

function normalizeLibsqlRow<T>(columns: string[], row: LibsqlRow): T {
  const out: Record<string, unknown> = {};
  for (let i = 0; i < columns.length; i++) {
    const v = row[i];
    out[columns[i]] = typeof v === "bigint" ? Number(v) : v;
  }
  return out as T;
}

class LocalSqliteDb implements Db {
  readonly kind: DbKind = "local";
  readonly target: string;
  private raw: DatabaseSync;

  constructor(filePath: string) {
    this.target = filePath;
    this.raw = new DatabaseSync(filePath);
  }

  async get<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]): Promise<T | undefined> {
    const row = this.raw.prepare(sql).get(...params) as Record<string, unknown> | undefined;
    return row ? normalizePlainRow<T>(row) : undefined;
  }

  async all<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]): Promise<T[]> {
    const rows = this.raw.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    return rows.map((r) => normalizePlainRow<T>(r));
  }

  async run(sql: string, ...params: SqlParam[]): Promise<RunResult> {
    const res = this.raw.prepare(sql).run(...params);
    return {
      changes: Number(res.changes ?? 0),
      lastInsertRowid: Number(res.lastInsertRowid ?? 0),
    };
  }

  async exec(sql: string): Promise<void> {
    this.raw.exec(sql);
  }

  close(): void {
    this.raw.close();
  }
}

class TursoLibsqlDb implements Db {
  readonly kind: DbKind = "turso";
  readonly target: string;
  private client: LibsqlClient;

  constructor(url: string, authToken: string | null) {
    this.target = url;
    this.client = createClient({
      url,
      ...(authToken ? { authToken } : {}),
    });
  }

  async get<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]): Promise<T | undefined> {
    const rs = await this.client.execute({ sql, args: params });
    if (rs.rows.length === 0) return undefined;
    return normalizeLibsqlRow<T>(rs.columns, rs.rows[0]);
  }

  async all<T = Record<string, unknown>>(sql: string, ...params: SqlParam[]): Promise<T[]> {
    const rs = await this.client.execute({ sql, args: params });
    return rs.rows.map((row) => normalizeLibsqlRow<T>(rs.columns, row));
  }

  async run(sql: string, ...params: SqlParam[]): Promise<RunResult> {
    const rs = await this.client.execute({ sql, args: params });
    return {
      changes: Number(rs.rowsAffected ?? 0),
      lastInsertRowid: Number(rs.lastInsertRowid ?? 0),
    };
  }

  async exec(sql: string): Promise<void> {
    await this.client.executeMultiple(sql);
  }

  close(): void {
    this.client.close();
  }
}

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
  avatar_key        TEXT,
  avatar_provider   TEXT NOT NULL DEFAULT 'local' CHECK (avatar_provider IN ('local','r2','b2')),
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

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id         TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at    INTEGER
);
CREATE INDEX IF NOT EXISTS password_reset_user ON password_reset_tokens(user_id, created_at);

-- Email OTP codes for forgot-password ('reset') and logged-in password change ('change').
-- Only salted SHA-256 hashes are stored; rows are single use with an attempt counter.
CREATE TABLE IF NOT EXISTS password_otps (
  id         TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose    TEXT NOT NULL CHECK (purpose IN ('reset','change')),
  salt       TEXT NOT NULL,
  code_hash  TEXT NOT NULL,
  attempts   INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at    INTEGER
);
CREATE INDEX IF NOT EXISTS password_otps_user ON password_otps(user_id, purpose, created_at);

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

async function ensureColumns(
  db: Db,
  table: string,
  specs: ReadonlyArray<[column: string, definition: string]>
): Promise<void> {
  const cols = new Set((await db.all<{ name: string }>(`PRAGMA table_info(${table})`)).map((c) => c.name));
  for (const [column, definition] of specs) {
    if (!cols.has(column)) {
      await db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
    }
  }
}

/**
 * Rebuilds `users` when upgrading from older schemas so authority roles
 * (`user`, `mod`, `admin`, `superadmin`) and orthogonal capability flags
 * (`is_artist`, `verified`) work cleanly across both members and staff.
 */
async function migrateUsersTable(db: Db): Promise<void> {
  const row = await db.get<{ sql?: string }>(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'"
  );
  const cols = new Set((await db.all<{ name: string }>("PRAGMA table_info(users)")).map((c) => c.name));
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

  await db.exec(`
    PRAGMA foreign_keys = OFF;
    BEGIN IMMEDIATE;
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
    COMMIT;
    PRAGMA foreign_keys = ON;
  `);
}

async function migrateRoleRequestsTable(db: Db): Promise<void> {
  const row = await db.get<{ sql?: string }>(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'role_requests'"
  );
  if (!row?.sql || row.sql.includes("'verified_badge'")) return;

  await db.exec(`
    PRAGMA foreign_keys = OFF;
    BEGIN IMMEDIATE;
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
    COMMIT;
    PRAGMA foreign_keys = ON;
  `);
}

const DEFAULT_SETTINGS: ReadonlyArray<[string, string]> = [
  ["registration_open", "1"],
  ["uploads_enabled", "1"],
  ["community_enabled", "1"],
  ["require_approval_for_verified", "0"],
  ["max_pending_per_user", ""],
  ["announcement_banner", ""],
];

export async function openDb(target: string | AppConfig): Promise<Db> {
  const dataDir = typeof target === "string" ? target : target.dataDir;
  const remoteUrl = typeof target === "string" ? null : target.database.url;
  const authToken = typeof target === "string" ? null : target.database.authToken;

  let db: Db;
  if (remoteUrl) {
    if (/^(libsql|https|wss):\/\//i.test(remoteUrl) && !authToken) {
      throw new Error("TURSO_AUTH_TOKEN is required when TURSO_DATABASE_URL points to a remote database.");
    }
    db = new TursoLibsqlDb(remoteUrl, authToken);
    await db.exec("PRAGMA foreign_keys = ON;");
  } else {
    fs.mkdirSync(dataDir, { recursive: true });
    db = new LocalSqliteDb(path.join(dataDir, "app.db"));
    await db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  }

  await db.exec(SCHEMA);
  await migrateUsersTable(db);
  await migrateRoleRequestsTable(db);

  await ensureColumns(db, "users", [
    ["bio", "TEXT NOT NULL DEFAULT ''"],
    ["social_url", "TEXT NOT NULL DEFAULT ''"],
    ["is_artist", "INTEGER NOT NULL DEFAULT 0 CHECK (is_artist IN (0,1))"],
    ["verified", "INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0,1))"],
    ["display_name", "TEXT NOT NULL DEFAULT ''"],
    ["commission_status", "TEXT NOT NULL DEFAULT 'closed' CHECK (commission_status IN ('open','closed'))"],
    ["avatar_key", "TEXT"],
    ["avatar_provider", "TEXT NOT NULL DEFAULT 'local' CHECK (avatar_provider IN ('local','r2','b2'))"],
  ]);
  await ensureColumns(db, "artworks", [
    ["album", "TEXT NOT NULL DEFAULT '' CHECK (album IN ('','anniversary','offline','milestone'))"],
    ["tags_json", "TEXT NOT NULL DEFAULT '[]'"],
    ["storage_provider", "TEXT NOT NULL DEFAULT 'local' CHECK (storage_provider IN ('local','r2','b2'))"],
    ["has_original", "INTEGER NOT NULL DEFAULT 0 CHECK (has_original IN (0,1))"],
  ]);
  await ensureColumns(db, "community_posts", [
    ["storage_provider", "TEXT NOT NULL DEFAULT 'local' CHECK (storage_provider IN ('local','r2','b2'))"],
  ]);

  await db.exec(
    "UPDATE users SET is_artist = 1, verified = 1 WHERE role = 'superadmin' AND (is_artist != 1 OR verified != 1); CREATE INDEX IF NOT EXISTS artworks_album ON artworks(status, album);"
  );

  const now = Date.now();
  const placeholders = DEFAULT_SETTINGS.map(() => "(?, ?, ?)").join(", ");
  const params: SqlParam[] = [];
  for (const [key, value] of DEFAULT_SETTINGS) {
    params.push(key, value, now);
  }
  await db.run(
    `INSERT OR IGNORE INTO site_settings (key, value, updated_at) VALUES ${placeholders}`,
    ...params
  );

  return db;
}
