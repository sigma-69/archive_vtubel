import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowUpRight,
  BadgeCheck,
  Camera,
  Check,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Palette,
  RotateCcw,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
} from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { PasswordStrengthMeter } from "@/components/auth/PasswordStrengthMeter";
import { CommissionBadge } from "@/components/CommissionBadge";
import { PageHeader, PageShell } from "@/components/PageShell";
import { RoleBadge } from "@/components/RoleBadge";
import { UserAvatar } from "@/components/UserAvatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, FieldError, Input, Label, Textarea } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useI18n } from "@/i18n/I18nContext";
import {
  api,
  ApiRequestError,
  setCsrfToken,
  type ApiRoleRequest,
  type CommissionStatus,
  type RoleRequestType,
} from "@/lib/api";
import { formatDate, isHttpUrl } from "@/lib/artwork";
import { cn } from "@/lib/utils";

const AVATAR_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

type SettingsSection = "profile" | "security" | "requests";

export function AccountPage() {
  const {
    user,
    isArtist,
    isStaff,
    isVerified,
    updateProfile,
    uploadAvatar,
    removeAvatar,
  } = useAuth();
  const { locale, t } = useI18n();
  const isEn = locale === "en";
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedType = searchParams.get("type");

  // ---- Edit Profile state ----
  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [bio, setBio] = useState(user?.bio ?? "");
  const [socialUrl, setSocialUrl] = useState(user?.socialUrl ?? "");
  const [commissionStatus, setCommissionStatus] = useState<CommissionStatus>(
    user?.commissionStatus ?? "closed"
  );
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileFields, setProfileFields] = useState<Record<string, string>>({});

  // ---- Avatar state ----
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarDragging, setAvatarDragging] = useState(false);

  // ---- Role & Verified requests state ----
  const [requests, setRequests] = useState<ApiRoleRequest[]>([]);
  const [reqType, setReqType] = useState<RoleRequestType>(() => {
    if (requestedType === "artist_upgrade" && user && !user.isArtist && user.role !== "superadmin") {
      return "artist_upgrade";
    }
    if (requestedType === "verified_badge" && user && !user.verified && user.role !== "superadmin") {
      return "verified_badge";
    }
    return user && !user.isArtist && user.role !== "superadmin" ? "artist_upgrade" : "verified_badge";
  });
  const [reqDisplayName, setReqDisplayName] = useState(user?.displayName ?? "");
  const [reqPortfolio, setReqPortfolio] = useState(user?.socialUrl ?? "");
  const [reqNote, setReqNote] = useState("");
  const [reqBusy, setReqBusy] = useState(false);
  const [reqError, setReqError] = useState<string | null>(null);
  const [reqFields, setReqFields] = useState<Record<string, string>>({});

  // ---- Change Password state ----
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showCur, setShowCur] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  const loadRequests = useCallback(async () => {
    try {
      const res = await api.get<{ items: ApiRoleRequest[] }>("/api/requests/mine");
      setRequests(res.items);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (user) {
      setDisplayName(user.displayName ?? "");
      setBio(user.bio ?? "");
      setSocialUrl(user.socialUrl ?? "");
      setCommissionStatus(user.commissionStatus ?? "closed");
      setReqDisplayName(user.displayName ?? "");
      setReqPortfolio(user.socialUrl ?? "");
      if (requestedType === "artist_upgrade" && !user.isArtist && user.role !== "superadmin") {
        setReqType("artist_upgrade");
      } else if (requestedType === "verified_badge" && !user.verified && user.role !== "superadmin") {
        setReqType("verified_badge");
      } else if (user.isArtist) {
        setReqType("verified_badge");
      } else if (user.verified) {
        setReqType("artist_upgrade");
      }
      loadRequests();
    }
  }, [user, requestedType, loadRequests]);

  const profileDirty = Boolean(
    user &&
      (displayName.trim() !== (user.displayName ?? "") ||
        bio.trim() !== (user.bio ?? "") ||
        socialUrl.trim() !== (user.socialUrl ?? "") ||
        (isArtist && commissionStatus !== (user.commissionStatus ?? "closed")))
  );

  function resetProfileDraft() {
    if (!user) return;
    setDisplayName(user.displayName ?? "");
    setBio(user.bio ?? "");
    setSocialUrl(user.socialUrl ?? "");
    setCommissionStatus(user.commissionStatus ?? "closed");
    setProfileError(null);
    setProfileFields({});
  }

  async function onPickAvatar(candidate: File | null | undefined) {
    if (!candidate || avatarBusy) return;
    setAvatarError(null);
    if (!AVATAR_TYPES.has(candidate.type)) {
      const msg = isEn
        ? "Only JPG, PNG, or WebP images are supported."
        : "Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.";
      setAvatarError(msg);
      toast.error(msg);
      return;
    }
    if (candidate.size > MAX_AVATAR_BYTES) {
      const msg = isEn
        ? "Avatar must be 5 MB or smaller."
        : "Ảnh đại diện vượt quá 5 MB. Hãy chọn ảnh nhẹ hơn.";
      setAvatarError(msg);
      toast.error(msg);
      return;
    }

    setAvatarBusy(true);
    try {
      await uploadAvatar(candidate);
      toast.success(isEn ? "Profile avatar updated." : "Đã cập nhật ảnh đại diện.");
    } catch (err) {
      const msg =
        err instanceof ApiRequestError
          ? err.message
          : isEn
            ? "Could not upload avatar."
            : "Không thể cập nhật ảnh đại diện.";
      setAvatarError(msg);
      toast.error(msg);
    } finally {
      setAvatarBusy(false);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
    }
  }

  function onDropAvatar(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setAvatarDragging(false);
    void onPickAvatar(e.dataTransfer.files?.[0]);
  }

  async function onRemoveAvatar() {
    if (avatarBusy) return;
    setAvatarBusy(true);
    setAvatarError(null);
    try {
      await removeAvatar();
      toast.success(isEn ? "Avatar removed." : "Đã xóa ảnh đại diện.");
    } catch (err) {
      const msg =
        err instanceof ApiRequestError
          ? err.message
          : isEn
            ? "Could not remove avatar."
            : "Không thể xóa ảnh đại diện.";
      setAvatarError(msg);
      toast.error(msg);
    } finally {
      setAvatarBusy(false);
    }
  }

  async function onSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (profileBusy || !profileDirty) return;
    setProfileBusy(true);
    setProfileError(null);
    setProfileFields({});
    try {
      await updateProfile({
        displayName: displayName.trim(),
        bio: bio.trim(),
        socialUrl: socialUrl.trim(),
        ...(isArtist ? { commissionStatus } : {}),
      });
      toast.success(t.account.profileSaved);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setProfileFields(err.fields);
        const msg = Object.keys(err.fields).length ? null : err.message;
        setProfileError(msg);
        if (msg) toast.error(msg);
      } else {
        setProfileError(t.account.profileError);
        toast.error(t.account.profileError);
      }
    } finally {
      setProfileBusy(false);
    }
  }

  async function onSubmitRequest(e: FormEvent) {
    e.preventDefault();
    if (reqBusy) return;
    setReqBusy(true);
    setReqError(null);
    setReqFields({});
    try {
      const res = await api.post<{ item: ApiRoleRequest }>("/api/requests", {
        type: reqType,
        displayName: reqDisplayName.trim(),
        portfolioUrl: reqPortfolio.trim(),
        note: reqNote.trim(),
      });
      setRequests((prev) => [res.item, ...prev]);
      setReqNote("");
      toast.success(
        isEn
          ? "Request submitted! A Moderator will review it shortly."
          : "Đã gửi đơn thành công! Kiểm duyệt viên (Mod) sẽ xem xét sớm."
      );
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setReqFields(err.fields);
        const msg = Object.keys(err.fields).length ? null : err.message;
        setReqError(msg);
        if (msg) toast.error(msg);
      } else {
        const msg = isEn ? "Could not submit request." : "Không gửi được yêu cầu.";
        setReqError(msg);
        toast.error(msg);
      }
    } finally {
      setReqBusy(false);
    }
  }

  async function onSubmitPassword(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setFields({});

    if (newPassword !== confirm) {
      setFields({ confirm: t.account.passwordMismatch });
      return;
    }
    if (currentPassword && newPassword === currentPassword) {
      setFields({
        newPassword: isEn
          ? "New password must be different from your current password."
          : "Mật khẩu mới phải khác mật khẩu hiện tại.",
      });
      return;
    }

    setBusy(true);
    try {
      const res = await api.post<{ ok: boolean; csrfToken?: string }>("/api/auth/change-password", {
        currentPassword,
        newPassword,
      });
      if (res.csrfToken) setCsrfToken(res.csrfToken);
      setCurrentPassword("");
      setNewPassword("");
      setConfirm("");
      toast.success(t.account.passwordDone);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setFields(err.fields);
        const msg = Object.keys(err.fields).length ? null : err.message;
        setError(msg);
        if (msg) toast.error(msg);
      } else {
        setError(t.account.passwordError);
        toast.error(t.account.passwordError);
      }
    } finally {
      setBusy(false);
    }
  }

  const hasPendingArtist = requests.some(
    (r) => r.type === "artist_upgrade" && r.status === "pending"
  );
  const hasPendingVerified = requests.some(
    (r) => r.type === "verified_badge" && r.status === "pending"
  );
  const pendingCount = requests.filter((r) => r.status === "pending").length;
  const canApplyArtist = Boolean(user && !isArtist);
  const canApplyVerified = Boolean(user && !user.verified && user.role !== "superadmin");
  const canRequestSomething = canApplyArtist || canApplyVerified;
  const showRequestsTab = canRequestSomething || requests.length > 0;

  const rawTab = searchParams.get("tab");
  const section: SettingsSection =
    rawTab === "security"
      ? "security"
      : rawTab === "requests" && showRequestsTab
        ? "requests"
        : "profile";

  function selectSection(next: SettingsSection) {
    const params = new URLSearchParams();
    if (next !== "profile") params.set("tab", next);
    setSearchParams(params, { replace: true });
  }

  const navItems: Array<{
    id: SettingsSection;
    label: string;
    desc: string;
    icon: typeof UserRound;
    badge?: number;
  }> = [
    {
      id: "profile",
      label: isEn ? "Profile & Display" : "Hồ sơ & Hiển thị",
      desc: isEn ? "Avatar, bio, links, commissions" : "Avatar, nghệ danh, bio, MXH",
      icon: UserRound,
    },
    {
      id: "security",
      label: isEn ? "Password & Security" : "Đổi mật khẩu",
      desc: isEn ? "Update login password" : "Cập nhật mật khẩu tài khoản",
      icon: Shield,
    },
    ...(showRequestsTab
      ? [
          {
            id: "requests" as const,
            label: isEn ? "Artist & Verified ✓" : "Họa sĩ & Tích xanh ✓",
            desc: isEn ? "Capabilities & verification" : "Cấp quyền & trạng thái đơn",
            icon: Palette,
            badge: pendingCount > 0 ? pendingCount : undefined,
          },
        ]
      : []),
  ];

  const previewName = displayName.trim() || user?.username || "";
  const previewBio = bio.trim();
  const previewSocial = socialUrl.trim();

  return (
    <PageShell>
      <PageHeader
        title={t.account.title}
        actions={
          <>
            {user && isArtist && (
              <Button asChild variant="outline" size="sm">
                <Link to={`/artist/${encodeURIComponent(user.username)}`}>
                  {t.account.viewPublicProfile}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            )}
            {user && isStaff && (
              <Button asChild size="sm">
                <Link to="/admin">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {isEn ? "Staff Console" : "Bảng quản lý"}
                </Link>
              </Button>
            )}
          </>
        }
      />

      {/* 2-Column Settings Architecture */}
      <div className="grid grid-cols-1 items-start gap-8 md:grid-cols-[260px_minmax(0,1fr)]">
          {/* Left Sticky Settings Rail */}
          <aside className="space-y-4 md:sticky md:top-20">
            {user && (
              <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--card)] p-4 shadow-[0_12px_30px_-24px_rgba(15,28,43,0.18)]">
                <div className="flex items-center gap-3">
                  <UserAvatar
                    name={user.displayName || user.username}
                    avatarUrl={user.avatarUrl}
                    className="h-11 w-11 text-sm ring-2 ring-white"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[var(--foreground)]">
                      {user.displayName || user.username}
                    </div>
                    <div className="font-mono-code truncate text-[11px] text-[var(--muted-foreground)]">
                      @{user.username}
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <RoleBadge role={user.role} isArtist={user.isArtist} verified={user.verified} compact />
                </div>
                <div className="mt-3 border-t border-[var(--border)] pt-2.5 font-mono-code text-[10.5px] text-[var(--muted-foreground)]">
                  {t.account.joined} {formatDate(user.createdAt, locale)}
                </div>
              </div>
            )}

            <nav aria-label="Account sections" className="flex gap-1.5 overflow-x-auto pb-1 md:flex-col md:pb-0">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectSection(item.id)}
                    className={cn(
                      "group flex shrink-0 cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all md:w-full",
                      active
                        ? "border-[#9bc4e6] bg-[#e9f4fd] text-[var(--primary)] shadow-[0_6px_18px_-12px_rgba(29,91,140,0.45)]"
                        : "border-transparent bg-transparent text-[var(--muted-foreground)] hover:border-[var(--border)] hover:bg-[var(--card)] hover:text-[var(--foreground)]"
                    )}
                  >
                    <span
                      className={cn(
                        "grid h-8 w-8 shrink-0 place-items-center rounded-lg transition-colors",
                        active
                          ? "bg-[var(--primary)] text-white"
                          : "bg-[var(--secondary)] text-[var(--muted-foreground)] group-hover:text-[var(--foreground)]"
                      )}
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.75} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2 text-xs font-semibold">
                        <span className="truncate">{item.label}</span>
                        {item.badge !== undefined && (
                          <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#dfc474] px-1 font-mono-code text-[10px] font-semibold text-[#4b3a0d]">
                            {item.badge}
                          </span>
                        )}
                      </span>
                      <span className="hidden truncate text-[11px] opacity-75 md:block">
                        {item.desc}
                      </span>
                    </span>
                  </button>
                );
              })}
            </nav>

            {user && isVerified && user.role !== "superadmin" && (
              <div className="rounded-xl border border-[#b4d6f0] bg-[#edf6fd] p-3.5 text-[11.5px] leading-relaxed text-[#154c79]">
                <div className="mb-1 flex items-center gap-1.5 font-semibold">
                  <BadgeCheck className="h-3.5 w-3.5 shrink-0" />
                  {isEn ? "Verified Benefits" : "Quyền lợi Tích xanh ✓"}
                </div>
                {isArtist
                  ? isEn
                    ? "Your gallery artworks and community posts publish automatically."
                    : "Tranh đăng Phòng Tranh và bài Cộng đồng tự động duyệt ngay."
                  : isEn
                    ? "Your community postcards publish automatically."
                    : "Bài viết tại Góc Cộng Đồng tự động duyệt ngay."}
              </div>
            )}
          </aside>

          {/* Right Settings Cards */}
          <div className="min-w-0 space-y-6">
            {/* ==================== SECTION 1: PROFILE & DISPLAY ==================== */}
            {section === "profile" && user && (
              <>
                {/* Card 1: Profile Avatar (with Drag & Drop) */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Camera className="h-4 w-4 text-[var(--primary)]" />
                      {isEn ? "Profile Avatar" : "Ảnh đại diện"}
                    </CardTitle>
                    <CardDescription>
                      {isEn
                        ? "Click or drop a square photo onto the circle. Automatically resized to 256×256 WebP with EXIF stripped."
                        : "Bấm hoặc kéo thả ảnh trực tiếp vào khung tròn. Tự động cắt vuông 256×256 WebP và xóa sạch dữ liệu EXIF."}
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    {avatarError && <Alert>{avatarError}</Alert>}

                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setAvatarDragging(true);
                      }}
                      onDragLeave={() => setAvatarDragging(false)}
                      onDrop={onDropAvatar}
                      className={cn(
                        "flex flex-col items-start gap-4 rounded-xl border border-dashed p-4 transition-colors sm:flex-row sm:items-center",
                        avatarDragging
                          ? "border-[var(--primary)] bg-[#e8f3fc]"
                          : "border-[var(--border-strong)] bg-[var(--surface-paper)]/55"
                      )}
                    >
                      <button
                        type="button"
                        disabled={avatarBusy}
                        onClick={() => avatarInputRef.current?.click()}
                        className="group relative cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2"
                        aria-label={isEn ? "Choose avatar image" : "Chọn ảnh đại diện"}
                      >
                        <UserAvatar
                          name={previewName}
                          avatarUrl={user.avatarUrl}
                          className="h-20 w-20 text-2xl ring-4 ring-white shadow-xs"
                        />
                        <span className="absolute inset-0 grid place-items-center rounded-full bg-[#0f1c2b]/45 text-white opacity-0 transition-opacity group-hover:opacity-100">
                          <Camera className="h-5 w-5" />
                        </span>
                      </button>

                      <div className="space-y-1 text-xs">
                        <div className="font-medium text-[var(--foreground)]">
                          {avatarDragging
                            ? isEn
                              ? "Drop image to upload"
                              : "Thả ảnh vào đây để tải lên"
                            : isEn
                              ? "Recommended: clear square portrait or mascot icon"
                              : "Khuyến nghị: ảnh vuông rõ nét hoặc icon nhân vật của bạn"}
                        </div>
                        <p className="text-[11.5px] text-[var(--muted-foreground)]">
                          {isEn
                            ? "Accepts JPG, PNG, or WebP up to 5 MB. Stored securely on Cloudflare R2."
                            : "Chấp nhận JPG, PNG hoặc WebP tối đa 5 MB. Lưu tách biệt trên kho ảnh."}
                        </p>
                      </div>

                      <input
                        ref={avatarInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => void onPickAvatar(e.target.files?.[0])}
                      />
                    </div>
                  </CardContent>

                  <CardFooter>
                    <span className="font-mono-code text-[11px] text-[var(--muted-foreground)]">
                      256×256 WebP · Max 5 MB
                    </span>
                    <div className="flex items-center gap-2">
                      {user.avatarUrl && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={avatarBusy}
                          onClick={onRemoveAvatar}
                          className="text-[#9b3838] hover:bg-[#fbeeee] hover:text-[#8a2f2f]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {isEn ? "Remove" : "Xóa ảnh"}
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={avatarBusy}
                        onClick={() => avatarInputRef.current?.click()}
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {avatarBusy
                          ? isEn
                            ? "Uploading…"
                            : "Đang tải lên…"
                          : user.avatarUrl
                            ? isEn
                              ? "Change avatar"
                              : "Đổi ảnh đại diện"
                            : isEn
                              ? "Upload avatar"
                              : "Tải ảnh đại diện"}
                      </Button>
                    </div>
                  </CardFooter>
                </Card>

                {/* Card 2: Public Profile Form (with Radix Select & Live Preview) */}
                <form onSubmit={onSaveProfile} noValidate>
                  <Card>
                    <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <CardTitle>
                          {isArtist
                            ? t.account.profileTitle
                            : isEn
                              ? "Public Member Profile"
                              : "Hồ sơ thành viên công khai"}
                        </CardTitle>
                        <CardDescription>{t.account.profileSubtitle}</CardDescription>
                      </div>
                      {profileDirty && (
                        <Badge variant="gold" className="text-[10.5px]">
                          {isEn ? "Unsaved changes" : "Có thay đổi chưa lưu"}
                        </Badge>
                      )}
                    </CardHeader>

                    <CardContent className="space-y-5">
                      {profileError && <Alert>{profileError}</Alert>}

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <div className="mb-1.5 flex items-center justify-between">
                            <Label htmlFor="prof-name" className="mb-0">
                              {isEn ? "Display name" : "Tên hiển thị / Nghệ danh"}
                            </Label>
                            <span className="font-mono-code text-[10.5px] text-[var(--muted-foreground)]">
                              {displayName.length}/40
                            </span>
                          </div>
                          <Input
                            id="prof-name"
                            maxLength={40}
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            placeholder={user.username}
                            aria-invalid={Boolean(profileFields.displayName)}
                          />
                          <FieldError message={profileFields.displayName} />
                        </div>

                        {isArtist && (
                          <div>
                            <Label htmlFor="prof-comm">
                              {isEn ? "Commission status" : "Trạng thái Commission"}
                            </Label>
                            <Select
                              value={commissionStatus}
                              onValueChange={(val) =>
                                setCommissionStatus(val as CommissionStatus)
                              }
                            >
                              <SelectTrigger id="prof-comm">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="closed">
                                  <span className="inline-flex items-center gap-2">
                                    <span className="h-2 w-2 rounded-full bg-[#94a8bc]" />
                                    <span>{isEn ? "Closed" : "Tạm đóng"}</span>
                                  </span>
                                </SelectItem>
                                <SelectItem value="open">
                                  <span className="inline-flex items-center gap-2">
                                    <span className="h-2 w-2 rounded-full bg-[#2f945a]" />
                                    <span>
                                      {isEn ? "Open for Commissions" : "Đang mở Commission"}
                                    </span>
                                  </span>
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                      </div>

                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <Label htmlFor="prof-bio" className="mb-0">
                            {t.account.bioLabel}
                          </Label>
                          <span className="font-mono-code text-[10.5px] text-[var(--muted-foreground)]">
                            {bio.length}/240
                          </span>
                        </div>
                        <Textarea
                          id="prof-bio"
                          rows={3}
                          maxLength={240}
                          value={bio}
                          onChange={(e) => setBio(e.target.value)}
                          placeholder={t.account.bioPlaceholder}
                          aria-invalid={Boolean(profileFields.bio)}
                        />
                        <FieldError message={profileFields.bio} />
                      </div>

                      <div>
                        <Label htmlFor="prof-social">{t.account.socialLabel}</Label>
                        <div className="relative">
                          <Globe
                            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]/75"
                            strokeWidth={1.6}
                          />
                          <Input
                            id="prof-social"
                            type="url"
                            maxLength={200}
                            className="pl-9"
                            value={socialUrl}
                            onChange={(e) => setSocialUrl(e.target.value)}
                            placeholder={t.account.socialPlaceholder}
                            aria-invalid={Boolean(profileFields.socialUrl)}
                          />
                        </div>
                        <FieldError message={profileFields.socialUrl} />
                      </div>

                      {/* Real-time Public Card Preview */}
                      <div className="rounded-xl border border-[var(--border)] bg-gradient-to-br from-[#f8fcff] to-[#eef5fc] p-4">
                        <div className="mb-2.5 flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 font-mono-code text-[10px] uppercase tracking-wider text-[var(--primary)]">
                            <Sparkles className="h-3 w-3" />
                            {isEn ? "Live Public Preview" : "Xem trước thẻ công khai"}
                          </span>
                          {isArtist && commissionStatus === "open" && <CommissionBadge />}
                        </div>
                        <div className="flex items-start gap-3">
                          <UserAvatar
                            name={previewName}
                            avatarUrl={user.avatarUrl}
                            className="h-11 w-11 text-sm ring-2 ring-white"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-serif-editorial text-xl font-semibold leading-none text-[var(--foreground)]">
                                {previewName}
                              </span>
                              <span className="font-mono-code text-[11px] text-[var(--muted-foreground)]">
                                @{user.username}
                              </span>
                              <RoleBadge
                                role={user.role}
                                isArtist={user.isArtist}
                                verified={user.verified}
                                compact
                              />
                            </div>
                            <p className="line-clamp-2 text-xs leading-relaxed text-[var(--muted-foreground)]">
                              {previewBio ||
                                (isEn
                                  ? "Your short bio will appear here on your public page."
                                  : "Giới thiệu ngắn của bạn sẽ hiển thị tại đây.")}
                            </p>
                            {previewSocial && isHttpUrl(previewSocial) && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--primary)]">
                                {previewSocial.replace(/^https?:\/\//, "").slice(0, 42)}
                                <ArrowUpRight className="h-3 w-3" />
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </CardContent>

                    <CardFooter>
                      <span className="text-[11.5px] text-[var(--muted-foreground)]">
                        {profileDirty
                          ? isEn
                            ? "You have unsaved profile changes."
                            : "Bạn có thay đổi chưa lưu."
                          : isEn
                            ? "Your public profile is up to date."
                            : "Hồ sơ công khai đã được đồng bộ."}
                      </span>
                      <div className="flex items-center gap-2">
                        {profileDirty && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={profileBusy}
                            onClick={resetProfileDraft}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            {isEn ? "Discard" : "Hoàn tác"}
                          </Button>
                        )}
                        <Button type="submit" size="sm" disabled={profileBusy || !profileDirty}>
                          {profileBusy ? t.account.savingProfile : t.account.saveProfile}
                        </Button>
                      </div>
                    </CardFooter>
                  </Card>
                </form>
              </>
            )}

            {/* ==================== SECTION 2: PASSWORD & SECURITY ==================== */}
            {section === "security" && user && (
              <form onSubmit={onSubmitPassword} noValidate>
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <KeyRound className="h-4 w-4 text-[var(--primary)]" />
                      {t.account.passwordTitle}
                    </CardTitle>
                    <CardDescription>{t.account.passwordSubtitle}</CardDescription>
                  </CardHeader>

                  <CardContent className="space-y-5">
                    {error && <Alert>{error}</Alert>}

                    <div>
                      <Label htmlFor="cp-cur">{t.account.currentPw}</Label>
                      <div className="relative">
                        <Input
                          id="cp-cur"
                          type={showCur ? "text" : "password"}
                          autoComplete="current-password"
                          required
                          maxLength={128}
                          className="pr-10"
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          aria-invalid={Boolean(fields.currentPassword)}
                        />
                        <button
                          type="button"
                          onClick={() => setShowCur((v) => !v)}
                          className="absolute inset-y-0 right-0 grid w-10 cursor-pointer place-items-center text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                          aria-label={showCur ? t.auth.hidePassword : t.auth.showPassword}
                        >
                          {showCur ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                      <FieldError message={fields.currentPassword} />
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <Label htmlFor="cp-new">{t.account.newPw}</Label>
                        <div className="relative">
                          <Input
                            id="cp-new"
                            type={showNew ? "text" : "password"}
                            autoComplete="new-password"
                            required
                            maxLength={128}
                            className="pr-10"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            aria-invalid={Boolean(fields.newPassword)}
                          />
                          <button
                            type="button"
                            onClick={() => setShowNew((v) => !v)}
                            className="absolute inset-y-0 right-0 grid w-10 cursor-pointer place-items-center text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                            aria-label={showNew ? t.auth.hidePassword : t.auth.showPassword}
                          >
                            {showNew ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                        <FieldError message={fields.newPassword} />
                      </div>

                      <div>
                        <Label htmlFor="cp-cfm">{t.account.confirmPw}</Label>
                        <div className="relative">
                          <Input
                            id="cp-cfm"
                            type={showConfirm ? "text" : "password"}
                            autoComplete="new-password"
                            required
                            maxLength={128}
                            className="pr-10"
                            value={confirm}
                            onChange={(e) => setConfirm(e.target.value)}
                            aria-invalid={Boolean(fields.confirm)}
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirm((v) => !v)}
                            className="absolute inset-y-0 right-0 grid w-10 cursor-pointer place-items-center text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                            aria-label={showConfirm ? t.auth.hidePassword : t.auth.showPassword}
                          >
                            {showConfirm ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                        <FieldError message={fields.confirm} />
                      </div>
                    </div>

                    <PasswordStrengthMeter
                      password={newPassword}
                      compareKind="different-from-current"
                      compareValue={currentPassword}
                      layout="columns"
                    />
                  </CardContent>

                  <CardFooter>
                    <Link
                      to="/forgot-password"
                      className="text-xs font-medium text-[var(--primary)] hover:underline"
                    >
                      {isEn ? "Forgot current password?" : "Quên mật khẩu hiện tại?"}
                    </Link>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={busy || !currentPassword || !newPassword || !confirm}
                    >
                      {busy ? t.account.updatingPw : t.account.updatePw}
                    </Button>
                  </CardFooter>
                </Card>
              </form>
            )}

            {/* ==================== SECTION 3: ARTIST & VERIFIED REQUESTS ==================== */}
            {section === "requests" && showRequestsTab && user && (
              <>
                {canRequestSomething && (
                  <form onSubmit={onSubmitRequest} noValidate>
                    <Card>
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                          <Palette className="h-4 w-4 text-[var(--primary)]" />
                          {isEn
                            ? "Artist Capability & Verified Checkmark ✓"
                            : "Quyền Họa sĩ & Yêu cầu Tích xanh ✓"}
                        </CardTitle>
                        <CardDescription>
                          {canApplyArtist && canApplyVerified
                            ? isEn
                              ? "Apply to unlock the independent Artist capability (/upload & public portfolio), or request a Verified checkmark ✓."
                              : "Gửi đơn bật cờ Họa sĩ độc lập (mở khóa /upload & trang Portfolio), hoặc xin cấp Tích xanh ✓."
                            : canApplyArtist
                              ? isEn
                                ? "Unlock the Artist capability (/upload & portfolio) while keeping your current role and badge."
                                : "Bật quyền Họa sĩ (/upload & trang Portfolio) mà vẫn giữ nguyên vai trò và Tích xanh hiện tại."
                              : isEn
                                ? "Request a Verified checkmark ✓ so your uploads and community posts auto-approve."
                                : "Gửi yêu cầu Tích xanh ✓ để tranh đăng và bài cộng đồng được duyệt tự động ngay lập tức."}
                        </CardDescription>
                      </CardHeader>

                      <CardContent className="space-y-4">
                        {canApplyArtist && canApplyVerified && (
                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            {(
                              [
                                {
                                  id: "artist_upgrade" as const,
                                  title: isEn ? "Apply as Artist" : "Đăng ký lên Họa sĩ",
                                  desc: isEn
                                    ? "Unlock /upload & public Artist Portfolio"
                                    : "Mở khóa /upload & trang Portfolio",
                                },
                                {
                                  id: "verified_badge" as const,
                                  title: isEn
                                    ? "Request Verified Checkmark ✓"
                                    : "Xin cấp Tích xanh ✓",
                                  desc: isEn
                                    ? "Auto-approve submissions & community posts"
                                    : "Tự động duyệt bài & tranh đăng",
                                },
                              ] as const
                            ).map((choice) => {
                              const selected = reqType === choice.id;
                              return (
                                <button
                                  key={choice.id}
                                  type="button"
                                  onClick={() => {
                                    setReqType(choice.id);
                                    setReqError(null);
                                  }}
                                  className={cn(
                                    "flex cursor-pointer items-start justify-between gap-2 rounded-xl border p-3.5 text-left transition-all",
                                    selected
                                      ? "border-[var(--primary)] bg-[#eaf4fd] shadow-[0_6px_16px_-12px_rgba(29,91,140,0.4)]"
                                      : "border-[var(--border)] bg-[var(--surface-paper)]/50 hover:border-[var(--border-strong)] hover:bg-white"
                                  )}
                                >
                                  <div>
                                    <div className="text-xs font-semibold text-[var(--foreground)]">
                                      {choice.title}
                                    </div>
                                    <div className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                                      {choice.desc}
                                    </div>
                                  </div>
                                  <span
                                    className={cn(
                                      "mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border",
                                      selected
                                        ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                                        : "border-[var(--border-strong)] bg-white"
                                    )}
                                  >
                                    {selected && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {reqError && <Alert>{reqError}</Alert>}

                        {(reqType === "artist_upgrade" && hasPendingArtist) ||
                        (reqType === "verified_badge" && hasPendingVerified) ? (
                          <Alert tone="info">
                            {isEn
                              ? "You already have a pending request of this type awaiting Moderator review."
                              : "Bạn đã có một yêu cầu cùng loại đang chờ Kiểm duyệt viên (Mod) xem xét."}
                          </Alert>
                        ) : (
                          <div className="space-y-4">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                              <div>
                                <Label htmlFor="req-display">
                                  {isEn ? "Artist / Display name" : "Nghệ danh / Tên hiển thị"}
                                </Label>
                                <Input
                                  id="req-display"
                                  maxLength={40}
                                  value={reqDisplayName}
                                  onChange={(e) => setReqDisplayName(e.target.value)}
                                  placeholder={user.username}
                                />
                              </div>
                              <div>
                                <Label htmlFor="req-portfolio">
                                  {reqType === "artist_upgrade"
                                    ? isEn
                                      ? "Portfolio / Art link * (X, Pixiv, ArtStation…)"
                                      : "Link trang vẽ * (X, Pixiv, ArtStation…)"
                                    : isEn
                                      ? "Social / Verification link (optional)"
                                      : "Link MXH xác minh (tùy chọn)"}
                                </Label>
                                <Input
                                  id="req-portfolio"
                                  type="url"
                                  required={reqType === "artist_upgrade"}
                                  maxLength={200}
                                  value={reqPortfolio}
                                  onChange={(e) => setReqPortfolio(e.target.value)}
                                  placeholder="https://x.com/..."
                                  aria-invalid={Boolean(reqFields.portfolioUrl)}
                                />
                                <FieldError message={reqFields.portfolioUrl} />
                              </div>
                            </div>

                            <div>
                              <div className="mb-1.5 flex items-center justify-between">
                                <Label htmlFor="req-note" className="mb-0">
                                  {isEn
                                    ? "Short introduction / reason"
                                    : "Giới thiệu ngắn / lý do xác minh"}
                                </Label>
                                <span className="font-mono-code text-[10.5px] text-[var(--muted-foreground)]">
                                  {reqNote.length}/320
                                </span>
                              </div>
                              <Textarea
                                id="req-note"
                                rows={3}
                                maxLength={320}
                                value={reqNote}
                                onChange={(e) => setReqNote(e.target.value)}
                                placeholder={
                                  reqType === "artist_upgrade"
                                    ? isEn
                                      ? "Share a quick note about your fanart work or style…"
                                      : "Giới thiệu ngắn về các tác phẩm bạn vẽ…"
                                    : isEn
                                      ? "Briefly explain your community contributions or identity…"
                                      : "Chia sẻ ngắn lý do đề nghị cấp Tích xanh ✓…"
                                }
                                aria-invalid={Boolean(reqFields.note)}
                              />
                              <FieldError message={reqFields.note} />
                            </div>
                          </div>
                        )}
                      </CardContent>

                      {!(
                        (reqType === "artist_upgrade" && hasPendingArtist) ||
                        (reqType === "verified_badge" && hasPendingVerified)
                      ) && (
                        <CardFooter>
                          <span className="text-[11px] text-[var(--muted-foreground)]">
                            {isEn
                              ? "Reviewed manually by a Moderator."
                              : "Kiểm duyệt viên (Mod) sẽ duyệt thủ công đơn của bạn."}
                          </span>
                          <Button type="submit" size="sm" disabled={reqBusy}>
                            {reqBusy
                              ? isEn
                                ? "Submitting…"
                                : "Đang gửi…"
                              : reqType === "artist_upgrade"
                                ? isEn
                                  ? "Submit Artist Application"
                                  : "Gửi đơn đăng ký Họa sĩ"
                                : isEn
                                  ? "Request Verified Checkmark ✓"
                                  : "Gửi yêu cầu Tích xanh ✓"}
                          </Button>
                        </CardFooter>
                      )}
                    </Card>
                  </form>
                )}

                {requests.length > 0 && (
                  <Card>
                    <CardHeader>
                      <CardTitle>{isEn ? "Request History" : "Lịch sử yêu cầu"}</CardTitle>
                      <CardDescription>
                        {isEn
                          ? "Track the review status of your recent applications."
                          : "Theo dõi trạng thái xử lý các yêu cầu bạn đã gửi."}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2.5">
                      {requests.slice(0, 8).map((r) => (
                        <div
                          key={r.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-paper)]/65 px-3.5 py-2.5 text-xs"
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-[var(--foreground)]">
                                {r.type === "artist_upgrade"
                                  ? isEn
                                    ? "Artist Upgrade"
                                    : "Đăng ký Họa sĩ"
                                  : isEn
                                    ? "Verified Checkmark ✓"
                                    : "Yêu cầu Tích xanh ✓"}
                              </span>
                              <span className="font-mono-code text-[10.5px] text-[var(--muted-foreground)]">
                                {formatDate(r.createdAt, locale)}
                              </span>
                            </div>
                            {r.status === "rejected" && r.rejectReason && (
                              <div className="text-[11px] text-[#9b3838]">
                                {isEn ? "Reason:" : "Lý do:"} {r.rejectReason}
                              </div>
                            )}
                          </div>
                          <Badge
                            variant={
                              r.status === "pending"
                                ? "gold"
                                : r.status === "approved"
                                  ? "secondary"
                                  : "outline"
                            }
                          >
                            {r.status === "pending"
                              ? isEn
                                ? "Pending"
                                : "Chờ duyệt"
                              : r.status === "approved"
                                ? isEn
                                  ? "Approved"
                                  : "Đã duyệt"
                                : isEn
                                  ? "Rejected"
                                  : "Từ chối"}
                          </Badge>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                )}
              </>
            )}
          </div>
      </div>
    </PageShell>
  );
}
