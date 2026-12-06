import { randomBytes } from "node:crypto";
import type { z } from "zod";
import type { AppConfig } from "./config.js";
import type { Db } from "./db.js";
import { ApiError } from "./errors.js";
import { hashPassword } from "./password.js";
import type {
  ArtworkListRow,
  ArtworkSort,
  CommunityPostListRow,
  Role,
  RoleRequestAdminRow,
  RoleRequestRow,
  SiteSettings,
  StorageProvider,
  UserRow,
} from "./types.js";

export async function getProviderUsageBytes(db: Db, provider: StorageProvider): Promise<number> {
  const [art, comm] = await Promise.all([
    db.get<{ b: number }>(
      "SELECT COALESCE(SUM(bytes), 0) AS b FROM artworks WHERE storage_provider = ?",
      provider
    ),
    db.get<{ b: number }>(
      "SELECT COALESCE(SUM(image_bytes), 0) AS b FROM community_posts WHERE has_image = 1 AND storage_provider = ?",
      provider
    ),
  ]);
  return Number(art?.b ?? 0) + Number(comm?.b ?? 0);
}

/**
 * Enforces per-provider soft storage caps (default 9.5 GB on R2/B2) BEFORE uploading
 * so cloud storage never accidentally crosses the 10 GB free-tier threshold.
 */
export async function assertStorageQuota(
  db: Db,
  config: AppConfig,
  provider: StorageProvider,
  incomingBytes = 0
): Promise<void> {
  const cap = config.storage.softCapBytes[provider];
  if (cap === null) return;
  const used = await getProviderUsageBytes(db, provider);
  if (used + incomingBytes > cap) {
    const capGb = (cap / (1024 * 1024 * 1024)).toFixed(1);
    throw new ApiError(
      507,
      "storage_quota_reached",
      `Kho lưu trữ ảnh đã chạm ngưỡng bảo vệ ${capGb} GB nên tạm ngưng nhận ảnh mới. Vui lòng báo Quản trị viên để mở rộng hoặc chuyển kho lưu trữ.`
    );
  }
}

export async function getSiteSettings(db: Db): Promise<SiteSettings> {
  const rows = await db.all<{ key: string; value: string }>("SELECT key, value FROM site_settings");
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const rawMax = (map.get("max_pending_per_user") ?? "").trim();
  const parsedMax = rawMax ? Number(rawMax) : null;
  return {
    registrationOpen: map.get("registration_open") !== "0",
    uploadsEnabled: map.get("uploads_enabled") !== "0",
    communityEnabled: map.get("community_enabled") !== "0",
    requireApprovalForVerified: map.get("require_approval_for_verified") === "1",
    maxPendingPerUser:
      parsedMax !== null && Number.isInteger(parsedMax) && parsedMax >= 1 && parsedMax <= 50
        ? parsedMax
        : null,
    announcementBanner: map.get("announcement_banner") ?? "",
  };
}

export async function saveSiteSettings(
  db: Db,
  next: SiteSettings,
  actorId: number
): Promise<SiteSettings> {
  const now = Date.now();
  const pairs: Array<[string, string]> = [
    ["registration_open", next.registrationOpen ? "1" : "0"],
    ["uploads_enabled", next.uploadsEnabled ? "1" : "0"],
    ["community_enabled", next.communityEnabled ? "1" : "0"],
    ["require_approval_for_verified", next.requireApprovalForVerified ? "1" : "0"],
    ["max_pending_per_user", next.maxPendingPerUser === null ? "" : String(next.maxPendingPerUser)],
    ["announcement_banner", next.announcementBanner],
  ];
  const placeholders = pairs.map(() => "(?, ?, ?, ?)").join(", ");
  const params: Array<string | number> = [];
  for (const [k, v] of pairs) {
    params.push(k, v, now, actorId);
  }
  await db.run(
    `INSERT INTO site_settings (key, value, updated_at, updated_by)
     VALUES ${placeholders}
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    ...params
  );
  return getSiteSettings(db);
}

export async function shouldAutoApprove(
  db: Db,
  user: Pick<UserRow, "role" | "verified">,
  kind: "artwork" | "community"
): Promise<boolean> {
  if (user.role === "superadmin") return true;
  if (user.role === "mod") return true;
  if (user.role === "admin" && kind === "community") return true;
  if (!user.verified) return false;
  const settings = await getSiteSettings(db);
  return !settings.requireApprovalForVerified;
}

export function buildAvatarUrl(username: string, avatarKey: string | null | undefined): string | null {
  if (!avatarKey) return null;
  return `/media/avatar/${encodeURIComponent(username)}?v=${avatarKey.slice(0, 8)}`;
}

export function publicUser(u: UserRow) {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    role: u.role,
    isArtist: Boolean(u.is_artist || u.role === "superadmin"),
    verified: Boolean(u.verified || u.role === "superadmin"),
    displayName: u.display_name,
    commissionStatus: u.commission_status,
    bio: u.bio,
    socialUrl: u.social_url,
    avatarUrl: buildAvatarUrl(u.username, u.avatar_key),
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
  input: {
    username: string;
    email: string;
    password: string;
    role?: Role;
    isArtist?: boolean;
    verified?: boolean;
  }
): Promise<UserRow> {
  const hash = await hashPassword(input.password);
  const role: Role = input.role ?? "user";
  const isArtist = role === "superadmin" ? 1 : input.isArtist ? 1 : 0;
  const verified = role === "superadmin" ? 1 : input.verified ? 1 : 0;
  try {
    const result = await db.run(
      `INSERT INTO users (username, email, password_hash, role, is_artist, verified, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      input.username,
      input.email.toLowerCase(),
      hash,
      role,
      isArtist,
      verified,
      Date.now()
    );
    const created = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", result.lastInsertRowid);
    if (!created) throw new Error("Failed to read inserted user.");
    return created;
  } catch (err) {
    if (err instanceof Error && /UNIQUE/i.test(err.message)) {
      throw new ApiError(409, "account_exists", "Tên đăng nhập hoặc email đã được sử dụng.");
    }
    throw err;
  }
}

export async function findUserByIdentifier(db: Db, identifier: string): Promise<UserRow | undefined> {
  return db.get<UserRow>(
    "SELECT * FROM users WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE",
    identifier,
    identifier.toLowerCase()
  );
}

export async function audit(
  db: Db,
  actorId: number | null,
  action: string,
  target = "",
  detail = ""
): Promise<void> {
  await db.run(
    "INSERT INTO audit_log (ts, actor_id, action, target, detail) VALUES (?, ?, ?, ?, ?)",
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

export function escapeLike(value: string): string {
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
    uploaderRole: row.uploader_role,
    uploaderIsArtist: Boolean(row.uploader_is_artist || row.uploader_role === "superadmin"),
    uploaderVerified: Boolean(row.uploader_verified || row.uploader_role === "superadmin"),
    uploaderAvatarUrl: buildAvatarUrl(row.uploader, row.uploader_avatar_key),
    createdAt: row.created_at,
    likeCount,
    liked: Boolean(row.viewer_liked),
    imageUrl: `/media/${row.id}/full`,
    thumbUrl: `/media/${row.id}/thumb`,
    downloadUrl: `/media/${row.id}/download`,
    hasOriginal: Boolean(row.has_original),
    ...(includePrivate ? { status: row.status, rejectReason: row.reject_reason } : {}),
  };
}

const ARTWORK_SELECT = `
  SELECT
    a.rowid AS seq,
    a.*,
    u.username AS uploader,
    u.role AS uploader_role,
    u.is_artist AS uploader_is_artist,
    u.verified AS uploader_verified,
    u.avatar_key AS uploader_avatar_key,
    (SELECT COUNT(*) FROM artwork_likes l WHERE l.artwork_id = a.id) AS like_count,
    CASE
      WHEN ? IS NOT NULL AND EXISTS (
        SELECT 1 FROM artwork_likes l2 WHERE l2.artwork_id = a.id AND l2.user_id = ?
      ) THEN 1 ELSE 0
    END AS viewer_liked
  FROM artworks a
  JOIN users u ON u.id = a.user_id
`;

export async function getArtwork(
  db: Db,
  id: string,
  viewerUserId: number | null = null
): Promise<ArtworkListRow | undefined> {
  return db.get<ArtworkListRow>(`${ARTWORK_SELECT} WHERE a.id = ?`, viewerUserId, viewerUserId, id);
}

export async function listArtworks(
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
): Promise<{ rows: ArtworkListRow[]; nextCursor: string | null }> {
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
  const rows = await db.all<ArtworkListRow>(sql, ...params, filter.limit + 1);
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

export async function getGalleryMeta(db: Db) {
  const [tagRows, albumRows] = await Promise.all([
    db.all<{ tag: string; count: number }>(
      `SELECT t.tag, COUNT(*) AS count
         FROM artwork_tags t
         JOIN artworks a ON a.id = t.artwork_id
        WHERE a.status = 'approved'
        GROUP BY t.tag
        ORDER BY count DESC, t.tag ASC
        LIMIT 24`
    ),
    db.all<{ album: string; count: number }>(
      `SELECT album, COUNT(*) AS count
         FROM artworks
        WHERE status = 'approved' AND album != ''
        GROUP BY album`
    ),
  ]);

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

export function toRoleRequestDto(row: RoleRequestRow) {
  return {
    id: row.id,
    type: row.type,
    displayName: row.display_name,
    portfolioUrl: row.portfolio_url,
    note: row.note,
    status: row.status,
    rejectReason: row.reject_reason,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
  };
}

export function toRoleRequestAdminDto(row: RoleRequestAdminRow) {
  return {
    ...toRoleRequestDto(row),
    userId: row.user_id,
    username: row.username,
    email: row.email,
    userRole: row.user_role,
    userIsArtist: Boolean(row.user_is_artist || row.user_role === "superadmin"),
    userVerified: Boolean(row.user_verified || row.user_role === "superadmin"),
    approvedArtworks: Number(row.approved_artworks ?? 0),
    approvedPosts: Number(row.approved_posts ?? 0),
  };
}

const COMMUNITY_SELECT = `
  SELECT
    p.rowid AS seq,
    p.*,
    u.username AS author_username,
    u.display_name AS author_display_name,
    u.role AS author_role,
    u.is_artist AS author_is_artist,
    u.verified AS author_verified,
    u.avatar_key AS author_avatar_key,
    (SELECT COUNT(*) FROM community_post_likes l WHERE l.post_id = p.id) AS like_count,
    CASE
      WHEN ? IS NOT NULL AND EXISTS (
        SELECT 1 FROM community_post_likes l2 WHERE l2.post_id = p.id AND l2.user_id = ?
      ) THEN 1 ELSE 0
    END AS viewer_liked
  FROM community_posts p
  JOIN users u ON u.id = p.user_id
`;

export function toCommunityPostDto(
  row: CommunityPostListRow,
  includePrivate = false,
  sort: ArtworkSort = "newest"
) {
  const likeCount = Number(row.like_count ?? 0);
  const hasImage = Boolean(row.has_image && row.file_key);
  return {
    id: row.id,
    cursor: sort === "popular" ? `${likeCount}:${row.seq}` : String(row.seq),
    type: row.type,
    title: row.title,
    body: row.body,
    cardTone: row.card_tone,
    author: {
      username: row.author_username,
      displayName: row.author_display_name,
      role: row.author_role,
      isArtist: Boolean(row.author_is_artist || row.author_role === "superadmin"),
      verified: Boolean(row.author_verified || row.author_role === "superadmin"),
      avatarUrl: buildAvatarUrl(row.author_username, row.author_avatar_key),
    },
    hasImage,
    imageWidth: hasImage ? row.image_width : 0,
    imageHeight: hasImage ? row.image_height : 0,
    imageUrl: hasImage ? `/media/community/${row.id}/full` : null,
    thumbUrl: hasImage ? `/media/community/${row.id}/thumb` : null,
    createdAt: row.created_at,
    likeCount,
    liked: Boolean(row.viewer_liked),
    ...(includePrivate ? { status: row.status, rejectReason: row.reject_reason } : {}),
  };
}

export async function getCommunityPost(
  db: Db,
  id: string,
  viewerUserId: number | null = null
): Promise<CommunityPostListRow | undefined> {
  return db.get<CommunityPostListRow>(
    `${COMMUNITY_SELECT} WHERE p.id = ?`,
    viewerUserId,
    viewerUserId,
    id
  );
}

export async function listCommunityPosts(
  db: Db,
  filter: {
    status?: string;
    type?: string;
    q?: string;
    sort?: ArtworkSort;
    cursor?: string;
    userId?: number;
    viewerUserId?: number | null;
    limit: number;
  }
): Promise<{ rows: CommunityPostListRow[]; nextCursor: string | null }> {
  const sort: ArtworkSort = filter.sort ?? "newest";
  const viewerId = filter.viewerUserId ?? null;
  const where: string[] = [];
  const params: (string | number | null)[] = [viewerId, viewerId];

  if (filter.status) {
    where.push("p.status = ?");
    params.push(filter.status);
  }
  if (filter.type) {
    where.push("p.type = ?");
    params.push(filter.type);
  }
  if (filter.q) {
    const pattern = `%${escapeLike(filter.q.toLowerCase())}%`;
    where.push(
      `(LOWER(p.title) LIKE ? ESCAPE '\\' OR LOWER(p.body) LIKE ? ESCAPE '\\' OR LOWER(u.username) LIKE ? ESCAPE '\\' OR LOWER(u.display_name) LIKE ? ESCAPE '\\')`
    );
    params.push(pattern, pattern, pattern, pattern);
  }
  if (filter.userId !== undefined) {
    where.push("p.user_id = ?");
    params.push(filter.userId);
  }

  let orderBy = "ORDER BY p.rowid DESC";
  if (sort === "popular") {
    orderBy = "ORDER BY like_count DESC, p.rowid DESC";
    if (filter.cursor) {
      const parts = filter.cursor.split(":");
      if (parts.length !== 2) {
        throw new ApiError(400, "validation", "Con trỏ phân trang không hợp lệ.");
      }
      const cLikes = Number(parts[0]);
      const cSeq = Number(parts[1]);
      where.push(
        "((SELECT COUNT(*) FROM community_post_likes lc WHERE lc.post_id = p.id) < ? OR ((SELECT COUNT(*) FROM community_post_likes lc2 WHERE lc2.post_id = p.id) = ? AND p.rowid < ?))"
      );
      params.push(cLikes, cLikes, cSeq);
    }
  } else if (filter.cursor) {
    if (filter.cursor.includes(":")) {
      throw new ApiError(400, "validation", "Con trỏ phân trang không hợp lệ.");
    }
    where.push("p.rowid < ?");
    params.push(Number(filter.cursor));
  }

  const sql = `${COMMUNITY_SELECT} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ${orderBy} LIMIT ?`;
  const rows = await db.all<CommunityPostListRow>(sql, ...params, filter.limit + 1);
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
