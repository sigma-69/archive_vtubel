export type Role = "user" | "superadmin";
export type UserStatus = "active" | "banned";
export type ArtworkStatus = "pending" | "approved" | "rejected";
export type ArtworkCategory = "vtubel" | "fanart";
export type MemoryAlbumId = "" | "anniversary" | "offline" | "milestone";
export type ArtworkSort = "newest" | "popular";

export interface UserRow {
  id: number;
  username: string;
  email: string;
  password_hash: string;
  role: Role;
  status: UserStatus;
  bio: string;
  social_url: string;
  failed_logins: number;
  locked_until: number;
  created_at: number;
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
  created_at: number;
  reviewed_at: number | null;
  reviewed_by: number | null;
}

export type ArtworkListRow = ArtworkRow & {
  seq: number;
  uploader: string;
  like_count: number;
  viewer_liked: number;
};

export interface AuthContext {
  user: UserRow;
  session: SessionRow;
}
