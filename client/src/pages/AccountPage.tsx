import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  BadgeCheck,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Mail,
  Palette,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UserRound,
} from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { RoleBadge } from "@/components/RoleBadge";
import { SiteHeader } from "@/components/SiteHeader";
import { UserAvatar } from "@/components/UserAvatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GooeyBlurText } from "@/components/ui/GooeyBlurText";
import { Alert, FieldError, Input, Label, Select, Textarea } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useI18n } from "@/i18n/I18nContext";
import {
  api,
  ApiRequestError,
  setCsrfToken,
  type ApiRoleRequest,
  type CommissionStatus,
  type RoleRequestType,
} from "@/lib/api";
import { formatDate } from "@/lib/artwork";
import { cn } from "@/lib/utils";

const AVATAR_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

function strengthScore(pw: string): number {
  if (!pw) return 0;
  let score = 0;
  if (pw.length >= 10) score++;
  if (pw.length >= 14) score++;
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  if (classes >= 2) score++;
  if (classes >= 3 && pw.length >= 12) score++;
  return score;
}

export function AccountPage() {
  const {
    user,
    isArtist,
    isStaff,
    isVerified,
    updateProfile,
    updateEmail,
    uploadAvatar,
    removeAvatar,
  } = useAuth();
  const { locale, t } = useI18n();
  const isEn = locale === "en";
  const avatarInputRef = useRef<HTMLInputElement>(null);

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
  const [profileSaved, setProfileSaved] = useState(false);

  // ---- Avatar state ----
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarSaved, setAvatarSaved] = useState(false);

  // ---- Role & Verified requests state ----
  const [requests, setRequests] = useState<ApiRoleRequest[]>([]);
  const [reqType, setReqType] = useState<RoleRequestType>(
    user && !user.isArtist && user.role !== "superadmin" ? "artist_upgrade" : "verified_badge"
  );
  const [reqDisplayName, setReqDisplayName] = useState(user?.displayName ?? "");
  const [reqPortfolio, setReqPortfolio] = useState(user?.socialUrl ?? "");
  const [reqNote, setReqNote] = useState("");
  const [reqBusy, setReqBusy] = useState(false);
  const [reqError, setReqError] = useState<string | null>(null);
  const [reqFields, setReqFields] = useState<Record<string, string>>({});
  const [reqDone, setReqDone] = useState(false);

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
  const [done, setDone] = useState(false);

  // ---- Change Email state ----
  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [showEmailPw, setShowEmailPw] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailFields, setEmailFields] = useState<Record<string, string>>({});
  const [emailSaved, setEmailSaved] = useState(false);

  // ---- Sessions state ----
  const [activeSessions, setActiveSessions] = useState<number>(1);
  const [currentSessionSince, setCurrentSessionSince] = useState<number | null>(null);
  const [logoutAllBusy, setLogoutAllBusy] = useState(false);
  const [logoutAllMsg, setLogoutAllMsg] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    try {
      const res = await api.get<{ items: ApiRoleRequest[] }>("/api/requests/mine");
      setRequests(res.items);
    } catch {
      /* ignore */
    }
  }, []);

  const loadSessions = useCallback(async () => {
    try {
      const res = await api.get<{ activeCount: number; currentCreatedAt: number }>(
        "/api/auth/sessions"
      );
      setActiveSessions(res.activeCount);
      setCurrentSessionSince(res.currentCreatedAt);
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
      if (user.isArtist) setReqType("verified_badge");
      else if (user.verified) setReqType("artist_upgrade");
      loadRequests();
      loadSessions();
    }
  }, [user, loadRequests, loadSessions]);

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
    setProfileSaved(false);
  }

  async function onPickAvatar(candidate: File | null | undefined) {
    if (!candidate || avatarBusy) return;
    setAvatarError(null);
    setAvatarSaved(false);
    if (!AVATAR_TYPES.has(candidate.type)) {
      setAvatarError(
        isEn ? "Only JPG, PNG, or WebP images are supported." : "Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP."
      );
      return;
    }
    if (candidate.size > MAX_AVATAR_BYTES) {
      setAvatarError(
        isEn
          ? "Avatar must be 5 MB or smaller."
          : "Ảnh đại diện vượt quá 5 MB. Hãy chọn ảnh nhẹ hơn."
      );
      return;
    }

    setAvatarBusy(true);
    try {
      await uploadAvatar(candidate);
      setAvatarSaved(true);
    } catch (err) {
      setAvatarError(
        err instanceof ApiRequestError
          ? err.message
          : isEn
            ? "Could not upload avatar."
            : "Không thể cập nhật ảnh đại diện."
      );
    } finally {
      setAvatarBusy(false);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
    }
  }

  async function onRemoveAvatar() {
    if (avatarBusy) return;
    setAvatarBusy(true);
    setAvatarError(null);
    setAvatarSaved(false);
    try {
      await removeAvatar();
      setAvatarSaved(true);
    } catch (err) {
      setAvatarError(
        err instanceof ApiRequestError
          ? err.message
          : isEn
            ? "Could not remove avatar."
            : "Không thể xóa ảnh đại diện."
      );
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
    setProfileSaved(false);
    try {
      await updateProfile({
        displayName: displayName.trim(),
        bio: bio.trim(),
        socialUrl: socialUrl.trim(),
        ...(isArtist ? { commissionStatus } : {}),
      });
      setProfileSaved(true);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setProfileFields(err.fields);
        setProfileError(Object.keys(err.fields).length ? null : err.message);
      } else {
        setProfileError(t.account.profileError);
      }
    } finally {
      setProfileBusy(false);
    }
  }

  async function onSubmitEmail(e: FormEvent) {
    e.preventDefault();
    if (emailBusy) return;
    setEmailBusy(true);
    setEmailError(null);
    setEmailFields({});
    setEmailSaved(false);
    try {
      await updateEmail(emailPassword, newEmail.trim());
      setEmailSaved(true);
      setNewEmail("");
      setEmailPassword("");
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setEmailFields(err.fields);
        setEmailError(Object.keys(err.fields).length ? null : err.message);
      } else {
        setEmailError(isEn ? "Could not update email." : "Không thể cập nhật email.");
      }
    } finally {
      setEmailBusy(false);
    }
  }

  async function onSubmitRequest(e: FormEvent) {
    e.preventDefault();
    if (reqBusy) return;
    setReqBusy(true);
    setReqError(null);
    setReqFields({});
    setReqDone(false);
    try {
      const res = await api.post<{ item: ApiRoleRequest }>("/api/requests", {
        type: reqType,
        displayName: reqDisplayName.trim(),
        portfolioUrl: reqPortfolio.trim(),
        note: reqNote.trim(),
      });
      setRequests((prev) => [res.item, ...prev]);
      setReqNote("");
      setReqDone(true);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setReqFields(err.fields);
        setReqError(Object.keys(err.fields).length ? null : err.message);
      } else {
        setReqError(isEn ? "Could not submit request." : "Không gửi được yêu cầu.");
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
    setDone(false);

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
      setDone(true);
      setCurrentPassword("");
      setNewPassword("");
      setConfirm("");
      setActiveSessions(1);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setFields(err.fields);
        setError(Object.keys(err.fields).length ? null : err.message);
      } else {
        setError(t.account.passwordError);
      }
    } finally {
      setBusy(false);
    }
  }

  async function onLogoutOtherSessions() {
    if (logoutAllBusy) return;
    setLogoutAllBusy(true);
    setLogoutAllMsg(null);
    try {
      const res = await api.post<{ ok: boolean; revokedCount: number }>("/api/auth/logout-all", {});
      setActiveSessions(1);
      setLogoutAllMsg(
        res.revokedCount > 0
          ? isEn
            ? `Signed out ${res.revokedCount} other session(s). This browser remains signed in.`
            : `Đã đăng xuất ${res.revokedCount} phiên trên các thiết bị khác. Thiết bị hiện tại vẫn được giữ đăng nhập.`
          : isEn
            ? "No other active sessions were found."
            : "Hiện không có phiên đăng nhập nào khác ngoài thiết bị này."
      );
    } catch (err) {
      setLogoutAllMsg(
        err instanceof ApiRequestError
          ? err.message
          : isEn
            ? "Could not sign out other devices."
            : "Không thể đăng xuất các thiết bị khác."
      );
    } finally {
      setLogoutAllBusy(false);
    }
  }

  const score = useMemo(() => strengthScore(newPassword), [newPassword]);
  const strengthLabel = newPassword ? t.auth.strengthLabels[score] : "";

  const hasPendingArtist = requests.some(
    (r) => r.type === "artist_upgrade" && r.status === "pending"
  );
  const hasPendingVerified = requests.some(
    (r) => r.type === "verified_badge" && r.status === "pending"
  );
  const canApplyArtist = Boolean(user && !isArtist);
  const canApplyVerified = Boolean(user && !user.verified && user.role !== "superadmin");
  const canRequestSomething = canApplyArtist || canApplyVerified;
  const showRequestsTab = canRequestSomething || requests.length > 0;

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <SiteHeader />

      <main className="mx-auto max-w-3xl space-y-6 px-6 py-10 sm:px-10 sm:py-12">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border)] pb-6">
          <div>
            <GooeyBlurText
              as="div"
              text={t.account.eyebrow}
              variant="ui"
              animateOnMount
              className="font-mono-code text-[11px] uppercase tracking-wider text-[var(--primary)]"
            />
            <GooeyBlurText
              as="h1"
              text={t.account.title}
              variant="display"
              animateOnMount
              delayOffsetMs={70}
              className="font-serif-editorial text-4xl font-semibold tracking-tight"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
          </div>
        </div>

        {user && (
          <section className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <UserAvatar
                  name={user.displayName || user.username}
                  avatarUrl={user.avatarUrl}
                  className="h-14 w-14 text-lg"
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-medium">
                      {user.displayName ? `${user.displayName} (@${user.username})` : user.username}
                    </span>
                    <RoleBadge role={user.role} isArtist={user.isArtist} verified={user.verified} />
                  </div>
                  <div className="text-xs text-[var(--muted-foreground)]">{user.email}</div>
                </div>
              </div>
              <div className="font-mono-code text-[11px] text-[var(--muted-foreground)]">
                {t.account.joined} {formatDate(user.createdAt, locale)}
              </div>
            </div>

            {isVerified && user.role !== "superadmin" && (
              <div className="flex items-center gap-2 rounded-lg border border-[#a9d0ee] bg-[#ebf5fd] px-3.5 py-2.5 text-xs text-[#154c79]">
                <BadgeCheck className="h-4 w-4 shrink-0" />
                <span>
                  {isArtist
                    ? isEn
                      ? "Verified Artist: your fanart uploads and community postcards auto-approve immediately."
                      : "Họa sĩ Tích xanh ✓: tranh đăng Phòng Tranh và bài viết Cộng đồng của bạn được tự động duyệt ngay."
                    : isEn
                      ? "Verified Member: your community postcards auto-approve immediately."
                      : "Thành viên Tích xanh ✓: bài viết tại Góc Cộng Đồng của bạn được tự động duyệt ngay."}
                </span>
              </div>
            )}
          </section>
        )}

        <Tabs defaultValue="profile" className="space-y-5">
          <TabsList className="h-auto flex-wrap">
            <TabsTrigger value="profile" className="gap-1.5">
              <UserRound className="h-3.5 w-3.5" />
              {isEn ? "Edit Profile" : "Chỉnh sửa hồ sơ"}
            </TabsTrigger>
            <TabsTrigger value="security" className="gap-1.5">
              <KeyRound className="h-3.5 w-3.5" />
              {isEn ? "Security & Password" : "Bảo mật & Mật khẩu"}
            </TabsTrigger>
            {showRequestsTab && (
              <TabsTrigger value="requests" className="gap-1.5">
                <Palette className="h-3.5 w-3.5" />
                {isEn ? "Artist & Verified ✓" : "Quyền Họa sĩ & Tích xanh"}
              </TabsTrigger>
            )}
          </TabsList>

          {/* TAB 1: EDIT PROFILE */}
          <TabsContent value="profile" className="space-y-6">
            {user && (
              <section className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-semibold">
                    <Camera className="h-4 w-4 text-[var(--primary)]" />
                    {isEn ? "Profile Avatar" : "Ảnh đại diện"}
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                    {isEn
                      ? "JPG, PNG, or WebP up to 5 MB. Automatically cropped to 256×256 WebP with EXIF stripped."
                      : "Hỗ trợ JPG, PNG hoặc WebP tối đa 5 MB. Tự động cắt vuông 256×256 WebP và xóa dữ liệu EXIF."}
                  </p>
                </div>

                {avatarSaved && (
                  <Alert tone="success">
                    {isEn ? "Avatar updated." : "Đã cập nhật ảnh đại diện."}
                  </Alert>
                )}
                {avatarError && <Alert>{avatarError}</Alert>}

                <div className="flex flex-wrap items-center gap-4">
                  <UserAvatar
                    name={user.displayName || user.username}
                    avatarUrl={user.avatarUrl}
                    className="h-16 w-16 text-xl"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => onPickAvatar(e.target.files?.[0])}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={avatarBusy}
                      onClick={() => avatarInputRef.current?.click()}
                    >
                      <Camera className="h-3.5 w-3.5" />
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
                    {user.avatarUrl && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={avatarBusy}
                        onClick={onRemoveAvatar}
                        className="text-[#9b3838] hover:bg-[#fbeeee]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {isEn ? "Remove" : "Xóa ảnh"}
                      </Button>
                    )}
                  </div>
                </div>
              </section>
            )}

            <section className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold">
                    {isArtist
                      ? t.account.profileTitle
                      : isEn
                        ? "Member Profile"
                        : "Hồ sơ thành viên"}
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                    {t.account.profileSubtitle}
                  </p>
                </div>
                {profileDirty && (
                  <Badge variant="gold" className="text-[10px]">
                    {isEn ? "Unsaved changes" : "Chưa lưu thay đổi"}
                  </Badge>
                )}
              </div>

              {profileSaved && <Alert tone="success">{t.account.profileSaved}</Alert>}
              {profileError && <Alert>{profileError}</Alert>}

              <form onSubmit={onSaveProfile} className="max-w-lg space-y-4" noValidate>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between">
                      <Label htmlFor="prof-name">
                        {isEn ? "Display name" : "Tên hiển thị / Nghệ danh"}
                      </Label>
                      <span className="font-mono-code text-[10px] text-[var(--muted-foreground)]">
                        {displayName.length}/40
                      </span>
                    </div>
                    <Input
                      id="prof-name"
                      maxLength={40}
                      value={displayName}
                      onChange={(e) => {
                        setDisplayName(e.target.value);
                        setProfileSaved(false);
                      }}
                      placeholder={user?.username}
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
                        id="prof-comm"
                        value={commissionStatus}
                        onChange={(e) => {
                          setCommissionStatus(e.target.value as CommissionStatus);
                          setProfileSaved(false);
                        }}
                      >
                        <option value="closed">{isEn ? "Closed" : "Tạm đóng"}</option>
                        <option value="open">
                          {isEn ? "Open for Commissions" : "Đang mở Commission"}
                        </option>
                      </Select>
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="prof-bio">{t.account.bioLabel}</Label>
                    <span className="font-mono-code text-[10px] text-[var(--muted-foreground)]">
                      {bio.length}/240
                    </span>
                  </div>
                  <Textarea
                    id="prof-bio"
                    rows={3}
                    maxLength={240}
                    value={bio}
                    onChange={(e) => {
                      setBio(e.target.value);
                      setProfileSaved(false);
                    }}
                    placeholder={t.account.bioPlaceholder}
                    aria-invalid={Boolean(profileFields.bio)}
                  />
                  <FieldError message={profileFields.bio} />
                </div>

                <div>
                  <Label htmlFor="prof-social">{t.account.socialLabel}</Label>
                  <Input
                    id="prof-social"
                    type="url"
                    maxLength={200}
                    value={socialUrl}
                    onChange={(e) => {
                      setSocialUrl(e.target.value);
                      setProfileSaved(false);
                    }}
                    placeholder={t.account.socialPlaceholder}
                    aria-invalid={Boolean(profileFields.socialUrl)}
                  />
                  <FieldError message={profileFields.socialUrl} />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button type="submit" disabled={profileBusy || !profileDirty}>
                    {profileBusy ? t.account.savingProfile : t.account.saveProfile}
                  </Button>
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
                </div>
              </form>
            </section>
          </TabsContent>

          {/* TAB 2: SECURITY & PASSWORD */}
          <TabsContent value="security" className="space-y-6">
            {/* Change Password */}
            <section className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-semibold">
                    <KeyRound className="h-4 w-4 text-[var(--primary)]" />
                    {t.account.passwordTitle}
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                    {t.account.passwordSubtitle}
                  </p>
                </div>
                <Link
                  to="/forgot-password"
                  className="text-xs font-medium text-[var(--primary)] hover:underline"
                >
                  {isEn ? "Forgot current password?" : "Quên mật khẩu hiện tại?"}
                </Link>
              </div>

              {done && <Alert tone="success">{t.account.passwordDone}</Alert>}
              {error && <Alert>{error}</Alert>}

              <form onSubmit={onSubmitPassword} className="max-w-md space-y-4" noValidate>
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
                      {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <div className="flex items-center gap-2 pt-1.5" aria-live="polite">
                    <div className="flex flex-1 gap-1">
                      {[1, 2, 3, 4].map((i) => (
                        <span
                          key={i}
                          className={cn(
                            "h-1 flex-1 rounded-full bg-[var(--border-strong)] transition-colors",
                            score >= i &&
                              (score <= 1
                                ? "bg-[#d98b8b]"
                                : score === 2
                                  ? "bg-[#dfc474]"
                                  : "bg-[#5f9ec9]")
                          )}
                        />
                      ))}
                    </div>
                    <span className="w-16 text-right text-[11px] text-[var(--muted-foreground)]">
                      {strengthLabel}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">
                    {t.auth.passwordRule}
                  </p>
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
                      {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <FieldError message={fields.confirm} />
                </div>

                <Button
                  type="submit"
                  disabled={busy || !currentPassword || !newPassword || !confirm}
                >
                  {busy ? t.account.updatingPw : t.account.updatePw}
                </Button>
              </form>
            </section>

            {/* Change Email (re-auth required) */}
            <section className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold">
                  <Mail className="h-4 w-4 text-[var(--primary)]" />
                  {isEn ? "Change Account Email" : "Đổi địa chỉ Email tài khoản"}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                  {isEn
                    ? "Requires your current password to confirm identity. A security alert will be sent to your previous email."
                    : "Bắt buộc xác nhận bằng mật khẩu hiện tại. Hệ thống sẽ gửi email cảnh báo bảo mật tới địa chỉ email cũ."}
                </p>
              </div>

              {emailSaved && (
                <Alert tone="success">
                  {isEn ? "Account email updated." : "Đã cập nhật địa chỉ email mới thành công."}
                </Alert>
              )}
              {emailError && <Alert>{emailError}</Alert>}

              <form onSubmit={onSubmitEmail} className="max-w-md space-y-3.5" noValidate>
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-paper)]/70 px-3 py-2 text-xs">
                  <span className="text-[var(--muted-foreground)]">
                    {isEn ? "Current email:" : "Email hiện tại:"}{" "}
                  </span>
                  <strong className="font-mono-code">{user?.email}</strong>
                </div>

                <div>
                  <Label htmlFor="ce-email">{isEn ? "New email address" : "Địa chỉ email mới"}</Label>
                  <Input
                    id="ce-email"
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={254}
                    placeholder="new-email@gmail.com"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    aria-invalid={Boolean(emailFields.newEmail)}
                  />
                  <FieldError message={emailFields.newEmail} />
                </div>

                <div>
                  <Label htmlFor="ce-pw">
                    {isEn ? "Confirm with current password" : "Xác nhận mật khẩu hiện tại"}
                  </Label>
                  <div className="relative">
                    <Input
                      id="ce-pw"
                      type={showEmailPw ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      maxLength={128}
                      className="pr-10"
                      value={emailPassword}
                      onChange={(e) => setEmailPassword(e.target.value)}
                      aria-invalid={Boolean(emailFields.currentPassword)}
                    />
                    <button
                      type="button"
                      onClick={() => setShowEmailPw((v) => !v)}
                      className="absolute inset-y-0 right-0 grid w-10 cursor-pointer place-items-center text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                      aria-label={showEmailPw ? t.auth.hidePassword : t.auth.showPassword}
                    >
                      {showEmailPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <FieldError message={emailFields.currentPassword} />
                </div>

                <Button type="submit" variant="outline" disabled={emailBusy || !newEmail.trim() || !emailPassword}>
                  {emailBusy
                    ? isEn
                      ? "Updating email…"
                      : "Đang cập nhật…"
                    : isEn
                      ? "Update email"
                      : "Cập nhật email"}
                </Button>
              </form>
            </section>

            {/* Active Sessions & Logout All Other Devices */}
            <section className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-semibold">
                    <LogOut className="h-4 w-4 text-[var(--primary)]" />
                    {isEn ? "Active Sessions" : "Phiên đăng nhập đang hoạt động"}
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                    {isEn
                      ? `Currently signed in on ${activeSessions} device/session(s)${
                          currentSessionSince ? ` · This session started ${formatDate(currentSessionSince, locale)}` : ""
                        }.`
                      : `Tài khoản đang hoạt động trên ${activeSessions} phiên/thiết bị${
                          currentSessionSince ? ` · Phiên này đăng nhập từ ${formatDate(currentSessionSince, locale)}` : ""
                        }.`}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={logoutAllBusy}
                  onClick={onLogoutOtherSessions}
                >
                  <LogOut className="h-3.5 w-3.5" />
                  {logoutAllBusy
                    ? isEn
                      ? "Signing out…"
                      : "Đang xử lý…"
                    : isEn
                      ? "Sign out all other devices"
                      : "Đăng xuất mọi thiết bị khác"}
                </Button>
              </div>

              {logoutAllMsg && <Alert tone="info">{logoutAllMsg}</Alert>}
            </section>
          </TabsContent>

          {/* TAB 3: ROLE & VERIFIED REQUESTS */}
          {showRequestsTab && user && (
            <TabsContent value="requests">
              <section className="space-y-4 rounded-xl border border-[var(--border-strong)] bg-[var(--card)] p-6">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-semibold">
                    <Palette className="h-4 w-4 text-[var(--primary)]" />
                    {isEn ? "Artist Capability & Verified Checkmark ✓" : "Quyền Họa sĩ & Yêu cầu Tích xanh ✓"}
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                    {canApplyArtist && canApplyVerified
                      ? isEn
                        ? "Apply to unlock the independent Artist capability (/upload & public portfolio — even if you are Staff), or request a Verified checkmark ✓."
                        : "Gửi đơn bật cờ Họa sĩ độc lập (mở khóa /upload & trang Portfolio — dùng được cho cả Thành viên lẫn Staff), hoặc xin cấp Tích xanh ✓."
                      : canApplyArtist
                        ? isEn
                          ? "Apply to unlock the Artist capability (/upload & public portfolio) while keeping your current role and verified badge."
                          : "Gửi đơn bật quyền Họa sĩ (/upload & trang Portfolio công khai) mà vẫn giữ nguyên vai trò và Tích xanh hiện tại."
                        : canApplyVerified
                          ? isEn
                            ? "Request a Verified checkmark ✓ so your fanart uploads and community posts publish automatically without waiting for Moderator approval."
                            : "Gửi yêu cầu cấp Tích xanh ✓ để tranh đăng và bài cộng đồng được duyệt tự động ngay lập tức."
                          : isEn
                            ? "Your account already holds full Artist & Verified capabilities."
                            : "Tài khoản của bạn đã có đầy đủ quyền Họa sĩ và Tích xanh ✓."}
                  </p>
                </div>

                {canRequestSomething && (
                  <>
                    {canApplyArtist && canApplyVerified && (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setReqType("artist_upgrade");
                            setReqError(null);
                          }}
                          className={`cursor-pointer rounded-lg border p-3 text-left transition ${
                            reqType === "artist_upgrade"
                              ? "border-[var(--primary)] bg-[#e9f4fd]"
                              : "border-[var(--border)] bg-[var(--background)]"
                          }`}
                        >
                          <div className="text-xs font-semibold text-[var(--foreground)]">
                            {isEn ? "Apply as Artist" : "Đăng ký lên Họa sĩ"}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                            {isEn ? "Unlock /upload & Artist Portfolio" : "Mở khóa /upload & trang Portfolio"}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReqType("verified_badge");
                            setReqError(null);
                          }}
                          className={`cursor-pointer rounded-lg border p-3 text-left transition ${
                            reqType === "verified_badge"
                              ? "border-[var(--primary)] bg-[#e9f4fd]"
                              : "border-[var(--border)] bg-[var(--background)]"
                          }`}
                        >
                          <div className="text-xs font-semibold text-[var(--foreground)]">
                            {isEn ? "Request Verified Checkmark ✓" : "Xin cấp Tích xanh ✓"}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                            {isEn ? "Auto-approve community posts" : "Tự động duyệt bài ở /community"}
                          </div>
                        </button>
                      </div>
                    )}

                    {reqDone && (
                      <Alert tone="success" className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        {isEn
                          ? "Request submitted! A Moderator will review it shortly."
                          : "Đã gửi yêu cầu thành công! Kiểm duyệt viên (Mod) sẽ xem xét sớm."}
                      </Alert>
                    )}
                    {reqError && <Alert>{reqError}</Alert>}

                    {(reqType === "artist_upgrade" && hasPendingArtist) ||
                    (reqType === "verified_badge" && hasPendingVerified) ? (
                      <Alert tone="info">
                        {isEn
                          ? "You already have a pending request of this type awaiting Moderator review."
                          : "Bạn đã có một yêu cầu cùng loại đang chờ Kiểm duyệt viên xem xét."}
                      </Alert>
                    ) : (
                      <form onSubmit={onSubmitRequest} className="space-y-3" noValidate>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                          <Label htmlFor="req-note">
                            {isEn ? "Short introduction / reason" : "Giới thiệu ngắn / lý do xác minh"}
                          </Label>
                          <Textarea
                            id="req-note"
                            rows={2}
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
                      </form>
                    )}
                  </>
                )}

                {requests.length > 0 && (
                  <div className="space-y-2 border-t border-[var(--border)] pt-3">
                    <div className="text-[11px] font-medium text-[var(--muted-foreground)]">
                      {isEn ? "Request history" : "Lịch sử yêu cầu của bạn"}
                    </div>
                    {requests.slice(0, 5).map((r) => (
                      <div
                        key={r.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-paper)] px-3 py-2 text-xs"
                      >
                        <div className="space-y-0.5">
                          <span className="font-medium">
                            {r.type === "artist_upgrade"
                              ? isEn
                                ? "Artist Upgrade"
                                : "Đăng ký Họa sĩ"
                              : isEn
                                ? "Verified Checkmark ✓"
                                : "Yêu cầu Tích xanh ✓"}
                          </span>
                          <span className="ml-2 font-mono-code text-[10px] text-[var(--muted-foreground)]">
                            {formatDate(r.createdAt, locale)}
                          </span>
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
                          {r.status}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </TabsContent>
          )}
        </Tabs>
      </main>
    </div>
  );
}
