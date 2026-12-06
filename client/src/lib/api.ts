import type { MemoryAlbumId } from "@/config/siteConfig";

export type UserRole = "user" | "mod" | "admin" | "superadmin";
export type CommissionStatus = "open" | "closed";
export type ArtworkStatus = "pending" | "approved" | "rejected";
export type RoleRequestType = "artist_upgrade" | "verified_badge";
export type RoleRequestStatus = "pending" | "approved" | "rejected";
export type CommunityPostType = "letter" | "moment" | "prompt";
export type CommunityCardTone = "glacier" | "gold" | "snow";

export interface ApiUser {
  id: number;
  username: string;
  email: string;
  role: UserRole;
  isArtist: boolean;
  verified: boolean;
  displayName: string;
  commissionStatus: CommissionStatus;
  bio: string;
  socialUrl: string;
  avatarUrl?: string | null;
  createdAt: number;
}

export interface ApiArtwork {
  id: string;
  cursor: string;
  title: string;
  description: string;
  category: "vtubel" | "fanart";
  album: MemoryAlbumId;
  tags: string[];
  creditHandle: string;
  creditUrl: string;
  width: number;
  height: number;
  uploader: string;
  uploaderRole?: UserRole;
  uploaderIsArtist?: boolean;
  uploaderVerified?: boolean;
  uploaderAvatarUrl?: string | null;
  createdAt: number;
  likeCount: number;
  liked: boolean;
  imageUrl: string;
  thumbUrl: string;
  downloadUrl?: string;
  hasOriginal?: boolean;
  status?: ArtworkStatus;
  rejectReason?: string;
}

export interface ArtworkPage {
  items: ApiArtwork[];
  nextCursor: string | null;
}

export interface GalleryMeta {
  tags: Array<{ tag: string; count: number }>;
  albums: {
    anniversary: number;
    offline: number;
    milestone: number;
  };
}

export interface PublicArtist {
  username: string;
  displayName: string;
  role: UserRole;
  isArtist: boolean;
  verified: boolean;
  commissionStatus: CommissionStatus;
  bio: string;
  socialUrl: string;
  avatarUrl?: string | null;
  joinedAt: number;
  artworkCount: number;
  totalLikes: number;
}

export interface ArtistProfileResponse {
  artist: PublicArtist;
  items: ApiArtwork[];
  nextCursor: string | null;
}

export interface ApiRoleRequest {
  id: number;
  type: RoleRequestType;
  displayName: string;
  portfolioUrl: string;
  note: string;
  status: RoleRequestStatus;
  rejectReason: string;
  createdAt: number;
  reviewedAt: number | null;
}

export interface ApiAdminRoleRequest extends ApiRoleRequest {
  userId: number;
  username: string;
  email: string;
  userRole: UserRole;
  userIsArtist: boolean;
  userVerified: boolean;
  approvedArtworks: number;
  approvedPosts: number;
}

export interface ApiCommunityPost {
  id: string;
  cursor: string;
  type: CommunityPostType;
  title: string;
  body: string;
  cardTone: CommunityCardTone;
  author: {
    username: string;
    displayName: string;
    role: UserRole;
    isArtist: boolean;
    verified: boolean;
    avatarUrl?: string | null;
  };
  hasImage: boolean;
  imageWidth: number;
  imageHeight: number;
  imageUrl: string | null;
  thumbUrl: string | null;
  createdAt: number;
  likeCount: number;
  liked: boolean;
  status?: ArtworkStatus;
  rejectReason?: string;
}

export interface CommunityPage {
  items: ApiCommunityPost[];
  nextCursor: string | null;
}

export interface PublicSiteSettings {
  registrationOpen: boolean;
  uploadsEnabled: boolean;
  communityEnabled: boolean;
  announcementBanner: string;
  maxUploadMb?: number;
  uploadsPerHour?: number;
  maxPendingPerUser?: number | null;
}

export interface SiteSettings extends PublicSiteSettings {
  requireApprovalForVerified: boolean;
  maxPendingPerUser: number | null;
}

export class ApiRequestError extends Error {
  status: number;
  code: string;
  fields: Record<string, string>;
  retryAfterSec?: number;

  constructor(
    status: number,
    code: string,
    message: string,
    fields: Record<string, string> = {},
    retryAfterSec?: number
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.retryAfterSec = retryAfterSec;
  }
}

let csrfToken: string | null = null;

export function setCsrfToken(token: string | null) {
  csrfToken = token;
}

interface RequestOptions {
  json?: unknown;
  form?: FormData;
  signal?: AbortSignal;
}

async function request<T>(method: string, url: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  let body: BodyInit | undefined;
  if (opts.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.json);
  } else if (opts.form) {
    body = opts.form;
  }
  if (method !== "GET" && csrfToken) headers["X-CSRF-Token"] = csrfToken;

  let res: Response;
  try {
    res = await fetch(url, { method, headers, body, credentials: "same-origin", signal: opts.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiRequestError(0, "network", "Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.");
  }

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* empty or non-JSON body */
  }
  if (!res.ok) {
    const err = (
      data as {
        error?: {
          code?: string;
          message?: string;
          fields?: Record<string, string>;
          retryAfterSec?: number;
        };
      } | null
    )?.error;
    throw new ApiRequestError(
      res.status,
      err?.code ?? "error",
      err?.message ?? "Đã có lỗi xảy ra, vui lòng thử lại.",
      err?.fields ?? {},
      err?.retryAfterSec
    );
  }
  return data as T;
}

export const api = {
  get: <T>(url: string, signal?: AbortSignal) => request<T>("GET", url, { signal }),
  post: <T>(url: string, json?: unknown) => request<T>("POST", url, { json }),
  del: <T>(url: string) => request<T>("DELETE", url),
  upload: <T>(url: string, form: FormData) => request<T>("POST", url, { form }),
};
