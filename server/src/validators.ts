import { z } from "zod";

// eslint-disable-next-line no-control-regex
const NO_CONTROL = /^[^\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]*$/;
// eslint-disable-next-line no-control-regex
const NO_CONTROL_MULTILINE = /^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]*$/;

const TAG_PATTERN = /^[\p{L}\p{N}_-]{1,24}$/u;

const RESERVED_EXACT = new Set([
  "root",
  "system",
  "support",
  "staff",
  "owner",
  "null",
  "undefined",
  "api",
  "me",
  "anonymous",
  "guest",
]);
const RESERVED_CONTAINS = ["admin", "moderator", "official"];

export function isReservedUsername(name: string): boolean {
  const lower = name.toLowerCase();
  return RESERVED_EXACT.has(lower) || RESERVED_CONTAINS.some((w) => lower.includes(w));
}

export const usernameSchema = z
  .string()
  .regex(/^[A-Za-z0-9_]{3,24}$/, "Tên đăng nhập 3-24 ký tự, chỉ gồm chữ, số và dấu gạch dưới.");

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Email quá dài.")
  .email("Email không hợp lệ.");

export const registerSchema = z
  .object({
    username: usernameSchema,
    email: emailSchema,
    password: z.string().min(1).max(128),
  })
  .strict();

export const loginSchema = z
  .object({
    identifier: z.string().trim().min(1).max(254),
    password: z.string().min(1).max(128),
  })
  .strict();

/** 6-digit email OTP. Spaces/dashes the user may paste are stripped before validation. */
export const otpCodeSchema = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^\d{6}$/, "Mã xác minh gồm đúng 6 chữ số."));

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: z.string().min(1).max(128),
  })
  .strict();

export const forgotPasswordSchema = z
  .object({
    email: emailSchema,
  })
  .strict();

export const resetPasswordSchema = z
  .object({
    email: emailSchema,
    code: otpCodeSchema,
    newPassword: z.string().min(1).max(128),
  })
  .strict();

const httpUrl = z
  .string()
  .trim()
  .max(200)
  .regex(NO_CONTROL)
  .refine((value) => {
    if (value === "") return true;
    try {
      const u = new URL(value);
      return (u.protocol === "http:" || u.protocol === "https:") && !u.username && !u.password;
    } catch {
      return false;
    }
  }, "Liên kết phải bắt đầu bằng http:// hoặc https://");

export const profileUpdateSchema = z
  .object({
    displayName: z.string().trim().max(40, "Tên hiển thị tối đa 40 ký tự.").regex(NO_CONTROL).optional(),
    bio: z.string().trim().max(240, "Giới thiệu tối đa 240 ký tự.").regex(NO_CONTROL_MULTILINE).default(""),
    socialUrl: httpUrl.default(""),
    commissionStatus: z.enum(["open", "closed"]).optional(),
  })
  .strict();

const tagsInputSchema = z
  .union([z.string().max(180), z.array(z.string().max(32)).max(10)])
  .optional()
  .default("")
  .transform((val) => {
    const rawList = Array.isArray(val) ? val : val.split(",");
    const out: string[] = [];
    const seen = new Set<string>();
    for (const part of rawList) {
      const cleaned = part
        .trim()
        .replace(/^#+/, "")
        .replace(/\s+/g, "-")
        .toLowerCase();
      if (!cleaned || seen.has(cleaned)) continue;
      seen.add(cleaned);
      out.push(cleaned);
    }
    return out;
  })
  .refine((tags) => tags.length <= 5, "Tối đa 5 thẻ chủ đề cho mỗi tác phẩm.")
  .refine(
    (tags) => tags.every((t) => TAG_PATTERN.test(t)),
    "Thẻ chủ đề tối đa 24 ký tự, chỉ gồm chữ, số, dấu gạch ngang hoặc gạch dưới."
  );

export const artworkFieldsSchema = z
  .object({
    title: z.string().trim().min(1, "Hãy nhập tiêu đề.").max(80).regex(NO_CONTROL),
    description: z.string().trim().max(500).regex(NO_CONTROL_MULTILINE).default(""),
    category: z.enum(["vtubel", "fanart"]).default("fanart"),
    album: z.enum(["", "anniversary", "offline", "milestone"]).default(""),
    tags: tagsInputSchema,
    creditHandle: z.string().trim().max(60).regex(NO_CONTROL).default(""),
    creditUrl: httpUrl.default(""),
  })
  .strict();

export const reviewSchema = z
  .object({
    decision: z.enum(["approve", "reject"]),
    reason: z.string().trim().max(200).regex(NO_CONTROL).default(""),
  })
  .strict();

export const userStatusSchema = z.object({ status: z.enum(["active", "banned"]) }).strict();

export const userRoleUpdateSchema = z
  .object({
    role: z.enum(["user", "mod", "admin"]).optional(),
    isArtist: z.boolean().optional(),
    verified: z.boolean().optional(),
  })
  .strict()
  .refine(
    (v) => v.role !== undefined || v.isArtist !== undefined || v.verified !== undefined,
    "Cần chọn ít nhất một quyền để cập nhật."
  );

export const roleRequestCreateSchema = z
  .object({
    type: z.enum(["artist_upgrade", "verified_badge"]),
    displayName: z.string().trim().max(40).regex(NO_CONTROL).default(""),
    portfolioUrl: httpUrl.default(""),
    note: z.string().trim().max(320).regex(NO_CONTROL_MULTILINE).default(""),
  })
  .strict();

export const siteSettingsUpdateSchema = z
  .object({
    registrationOpen: z.boolean(),
    uploadsEnabled: z.boolean(),
    communityEnabled: z.boolean(),
    requireApprovalForVerified: z.boolean(),
    maxPendingPerUser: z.number().int().min(1).max(50).nullable(),
    announcementBanner: z.string().trim().max(200).regex(NO_CONTROL).default(""),
  })
  .strict();

export const roleRequestListSchema = z.object({
  status: z.enum(["pending", "approved", "rejected"]).optional(),
});

export const communityPostFieldsSchema = z
  .object({
    type: z.enum(["letter", "moment", "prompt"]).default("letter"),
    title: z.string().trim().min(1, "Hãy nhập tiêu đề.").max(90).regex(NO_CONTROL),
    body: z.string().trim().min(1, "Hãy nhập nội dung.").max(600).regex(NO_CONTROL_MULTILINE),
    cardTone: z.enum(["glacier", "gold", "snow"]).default("glacier"),
  })
  .strict();

export const communityListQuerySchema = z.object({
  type: z.enum(["letter", "moment", "prompt"]).optional(),
  q: z
    .string()
    .trim()
    .max(80)
    .regex(NO_CONTROL)
    .transform((s) => (s.length ? s : undefined))
    .optional(),
  sort: z.enum(["newest", "popular"]).default("newest"),
  status: z.enum(["pending", "approved", "rejected"]).optional(),
  cursor: z.string().regex(/^(\d{1,15}|\d{1,10}:\d{1,15})$/).optional(),
  limit: z.coerce.number().int().min(1).max(48).optional(),
});

export const artistDirectoryQuerySchema = z.object({
  filter: z.enum(["all", "verified", "commissions"]).default("all"),
  q: z
    .string()
    .trim()
    .max(80)
    .regex(NO_CONTROL)
    .transform((s) => (s.length ? s : undefined))
    .optional(),
});

export const listQuerySchema = z.object({
  category: z.enum(["vtubel", "fanart"]).optional(),
  album: z.enum(["anniversary", "offline", "milestone"]).optional(),
  tag: z
    .string()
    .trim()
    .transform((s) => s.replace(/^#+/, "").toLowerCase())
    .refine((s) => s.length === 0 || TAG_PATTERN.test(s), "Thẻ lọc không hợp lệ.")
    .transform((s) => (s.length ? s : undefined))
    .optional(),
  q: z
    .string()
    .trim()
    .max(80)
    .regex(NO_CONTROL)
    .transform((s) => (s.length ? s : undefined))
    .optional(),
  sort: z.enum(["newest", "popular"]).default("newest"),
  status: z.enum(["pending", "approved", "rejected"]).optional(),
  cursor: z.string().regex(/^(\d{1,15}|\d{1,10}:\d{1,15})$/).optional(),
  limit: z.coerce.number().int().min(1).max(48).optional(),
});

export const ARTWORK_ID = /^[a-f0-9]{32}$/;
