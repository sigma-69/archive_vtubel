import { randomBytes } from "node:crypto";
import type { z } from "zod";
import type { Db } from "./db.js";
import { ApiError } from "./errors.js";
import { hashPassword } from "./password.js";
import type { ArtworkListRow, ArtworkSort, Role, UserRow } from "./types.js";

export function publicUser(u: UserRow) {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    role: u.role,
    bio: u.bio,
    socialUrl: u.social_url,
    createdAt: u.created_at,
  };
}

export function parseInput<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data ?? {});
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.map(String).join(".") || "_";
    if (!(key in fields)) fields[key] = issue.message;
  }
  throw new ApiError(400, "validation", "Dữ liệu không hợp lệ.", fields);
}

export async function createUser(
  db: Db,
  input: { username: string; email: string; password: string; role?: Role }
): Promise<UserRow> {
  const hash = await hashPassword(input.password);
  try {
    const result = db
      .prepare(
        "INSERT INTO users (username, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)"
      )
      .run(input.username, input.email.toLowerCase(), hash, input.role ?? "user", Date.now());
    return db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(Number(result.lastInsertRowid)) as unknown as UserRow;
  } catch (err) {
    if (err instanceof Error && /UNIQUE/i.test(err.message)) {
      throw new ApiError(409, "account_exists", "Tên đăng nhập hoặc email đã được sử dụng.");
    }
    throw err;
  }
}

export function findUserByIdentifier(db: Db, identifier: string): UserRow | undefined {
  return db
    .prepare("SELECT * FROM users WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE")
    .get(identifier, identifier.toLowerCase()) as unknown as UserRow | undefined;
}

export function audit(db: Db, actorId: number | null, action: string, target = "", detail = "") {
  db.prepare("INSERT INTO audit_log (ts, actor_id, action, target, detail) VALUES (?, ?, ?, ?, ?)").run(
    Date.now(),
    actorId,
    action,
    target.slice(0, 120),
    detail.slice(0, 300)
  );
}

export function newArtworkId(): string {
  return randomBytes(16).toString("hex");
}

export function newFileKey(): string {
  return randomBytes(24).toString("hex");
}

function parseTagsJson(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((t): t is string => typeof t === "string") : [];
  } catch {
    return [];
  }
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function toArtworkDto(row: ArtworkListRow, includePrivate = false, sort: ArtworkSort = "newest") {
  const likeCount = Number(row.like_count ?? 0);
  return {
    id: row.id,
    cursor: sort === "popular" ? `${likeCount}:${row.seq}` : String(row.seq),
    title: row.title,
    description: row.description,
    category: row.category,
    album: row.album,
    tags: parseTagsJson(row.tags_json),
    creditHandle: row.credit_handle,
    creditUrl: row.credit_url,
    width: row.width,
    height: row.height,
    uploader: row.uploader,
    createdAt: row.created_at,
    likeCount,
    liked: Boolean(row.viewer_liked),
    imageUrl: `/media/${row.id}/full`,
    thumbUrl: `/media/${row.id}/thumb`,
    ...(includePrivate ? { status: row.status, rejectReason: row.reject_reason } : {}),
  };
}

const ARTWORK_SELECT = `
  SELECT
    a.rowid AS seq,
    a.*,
    u.username AS uploader,
    (SELECT COUNT(*) FROM artwork_likes l WHERE l.artwork_id = a.id) AS like_count,
    CASE
      WHEN ? IS NOT NULL AND EXISTS (
        SELECT 1 FROM artwork_likes l2 WHERE l2.artwork_id = a.id AND l2.user_id = ?
      ) THEN 1 ELSE 0
    END AS viewer_liked
  FROM artworks a
  JOIN users u ON u.id = a.user_id
`;

export function getArtwork(db: Db, id: string, viewerUserId: number | null = null): ArtworkListRow | undefined {
  return db
    .prepare(`${ARTWORK_SELECT} WHERE a.id = ?`)
    .get(viewerUserId, viewerUserId, id) as unknown as ArtworkListRow | undefined;
}

export function listArtworks(
  db: Db,
  filter: {
    status?: string;
    category?: string;
    album?: string;
    tag?: string;
    q?: string;
    sort?: ArtworkSort;
    cursor?: string;
    userId?: number;
    viewerUserId?: number | null;
    limit: number;
  }
): { rows: ArtworkListRow[]; nextCursor: string | null } {
  const sort: ArtworkSort = filter.sort ?? "newest";
  const viewerId = filter.viewerUserId ?? null;
  const where: string[] = [];
  const params: (string | number | null)[] = [viewerId, viewerId];

  if (filter.status) {
    where.push("a.status = ?");
    params.push(filter.status);
  }
  if (filter.category) {
    where.push("a.category = ?");
    params.push(filter.category);
  }
  if (filter.album) {
    where.push("a.album = ?");
    params.push(filter.album);
  }
  if (filter.tag) {
    where.push("EXISTS (SELECT 1 FROM artwork_tags t WHERE t.artwork_id = a.id AND t.tag = ?)");
    params.push(filter.tag);
  }
  if (filter.q) {
    const pattern = `%${escapeLike(filter.q.toLowerCase())}%`;
    where.push(
      `(LOWER(a.title) LIKE ? ESCAPE '\\' OR LOWER(a.description) LIKE ? ESCAPE '\\' OR LOWER(a.credit_handle) LIKE ? ESCAPE '\\' OR LOWER(u.username) LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM artwork_tags tq WHERE tq.artwork_id = a.id AND tq.tag LIKE ? ESCAPE '\\'))`
    );
    params.push(pattern, pattern, pattern, pattern, pattern);
  }
  if (filter.userId !== undefined) {
    where.push("a.user_id = ?");
    params.push(filter.userId);
  }

  let orderBy = "ORDER BY a.rowid DESC";
  if (sort === "popular") {
    orderBy = "ORDER BY like_count DESC, a.rowid DESC";
    if (filter.cursor) {
      const parts = filter.cursor.split(":");
      if (parts.length !== 2) {
        throw new ApiError(400, "validation", "Con trỏ phân trang không hợp lệ.");
      }
      const cLikes = Number(parts[0]);
      const cSeq = Number(parts[1]);
      where.push(
        "((SELECT COUNT(*) FROM artwork_likes lc WHERE lc.artwork_id = a.id) < ? OR ((SELECT COUNT(*) FROM artwork_likes lc2 WHERE lc2.artwork_id = a.id) = ? AND a.rowid < ?))"
      );
      params.push(cLikes, cLikes, cSeq);
    }
  } else if (filter.cursor) {
    if (filter.cursor.includes(":")) {
      throw new ApiError(400, "validation", "Con trỏ phân trang không hợp lệ.");
    }
    where.push("a.rowid < ?");
    params.push(Number(filter.cursor));
  }

  const sql = `${ARTWORK_SELECT} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ${orderBy} LIMIT ?`;
  const rows = db.prepare(sql).all(...params, filter.limit + 1) as unknown as ArtworkListRow[];
  const hasMore = rows.length > filter.limit;
  const page = hasMore ? rows.slice(0, filter.limit) : rows;
  const last = page[page.length - 1];
  const nextCursor = hasMore && last
    ? sort === "popular"
      ? `${Number(last.like_count ?? 0)}:${last.seq}`
      : String(last.seq)
    : null;
  return { rows: page, nextCursor };
}

export function getGalleryMeta(db: Db) {
  const tagRows = db
    .prepare(
      `SELECT t.tag, COUNT(*) AS count
         FROM artwork_tags t
         JOIN artworks a ON a.id = t.artwork_id
        WHERE a.status = 'approved'
        GROUP BY t.tag
        ORDER BY count DESC, t.tag ASC
        LIMIT 24`
    )
    .all() as unknown as Array<{ tag: string; count: number }>;

  const albumRows = db
    .prepare(
      `SELECT album, COUNT(*) AS count
         FROM artworks
        WHERE status = 'approved' AND album != ''
        GROUP BY album`
    )
    .all() as unknown as Array<{ album: string; count: number }>;

  const albums = { anniversary: 0, offline: 0, milestone: 0 };
  for (const r of albumRows) {
    if (r.album === "anniversary" || r.album === "offline" || r.album === "milestone") {
      albums[r.album] = Number(r.count);
    }
  }

  return {
    tags: tagRows.map((r) => ({ tag: r.tag, count: Number(r.count) })),
    albums,
  };
}
