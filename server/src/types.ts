export type Role = "user" | "mod" | "admin" | "superadmin";
export type StorageProvider = "local" | "r2" | "b2";
export type UserStatus = "active" | "banned";
export type CommissionStatus = "open" | "closed";
export type ArtworkStatus = "pending" | "approved" | "rejected";
export type ArtworkCategory = "vtubel" | "fanart";
export type MemoryAlbumId = "" | "anniversary" | "offline" | "milestone";
export type ArtworkSort = "newest" | "popular";

export type RoleRequestType = "artist_upgrade" | "verified_badge";
export type RoleRequestStatus = "pending" | "approved" | "rejected";

export type CommunityPostType = "letter" | "moment" | "prompt";
export type CommunityCardTone = "glacier" | "gold" | "snow";
export type CommunityPostStatus = "pending" | "approved" | "rejected";

export const ROLE_RANK: Record<Role, number> = {
  user: 1,
  mod: 2,
  admin: 3,
  superadmin: 4,
};

export interface SiteSettings {
  registrationOpen: boolean;
  uploadsEnabled: boolean;
  communityEnabled: boolean;
  requireApprovalForVerified: boolean;
  maxPendingPerUser: number | null;
  announcementBanner: string;
}

export interface UserRow {
  id: number;
  username: string;
  email: string;
  password_hash: string;
  role: Role;
  is_artist: number;
  verified: number;
  display_name: string;
  commission_status: CommissionStatus;
  status: UserStatus;
  bio: string;
  social_url: string;
  avatar_key: string | null;
  avatar_provider: StorageProvider;
  failed_logins: number;
  locked_until: number;
  created_at: number;
}

export interface PasswordResetTokenRow {
  id: string;
  user_id: number;
  created_at: number;
  expires_at: number;
  used_at: number | null;
}

export interface SessionRow {
  id: string;
  user_id: number;
  csrf_token: string;
  created_at: number;
  last_seen_at: number;
  expires_at: number;
}

export interface ArtworkRow {
  id: string;
  user_id: number;
  title: string;
  description: string;
  category: ArtworkCategory;
  album: MemoryAlbumId;
  tags_json: string;
  credit_handle: string;
  credit_url: string;
  status: ArtworkStatus;
  reject_reason: string;
  width: number;
  height: number;
  bytes: number;
  file_key: string;
  storage_provider: StorageProvider;
  has_original: number;
  created_at: number;
  reviewed_at: number | null;
  reviewed_by: number | null;
}

export type ArtworkListRow = ArtworkRow & {
  seq: number;
  uploader: string;
  uploader_role: Role;
  uploader_is_artist: number;
  uploader_verified: number;
  uploader_avatar_key: string | null;
  like_count: number;
  viewer_liked: number;
};

export interface RoleRequestRow {
  id: number;
  user_id: number;
  type: RoleRequestType;
  display_name: string;
  portfolio_url: string;
  note: string;
  status: RoleRequestStatus;
  reject_reason: string;
  created_at: number;
  reviewed_at: number | null;
  reviewed_by: number | null;
}

export type RoleRequestAdminRow = RoleRequestRow & {
  username: string;
  email: string;
  user_role: Role;
  user_is_artist: number;
  user_verified: number;
  approved_artworks: number;
  approved_posts: number;
};

export interface CommunityPostRow {
  id: string;
  user_id: number;
  type: CommunityPostType;
  title: string;
  body: string;
  card_tone: CommunityCardTone;
  status: CommunityPostStatus;
  reject_reason: string;
  has_image: number;
  image_width: number;
  image_height: number;
  image_bytes: number;
  file_key: string | null;
  storage_provider: StorageProvider;
  created_at: number;
  reviewed_at: number | null;
  reviewed_by: number | null;
}

export type CommunityPostListRow = CommunityPostRow & {
  seq: number;
  author_username: string;
  author_display_name: string;
  author_role: Role;
  author_is_artist: number;
  author_verified: number;
  author_avatar_key: string | null;
  like_count: number;
  viewer_liked: number;
};

export interface AuthContext {
  user: UserRow;
  session: SessionRow;
}
