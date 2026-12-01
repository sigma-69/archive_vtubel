import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, BadgeCheck, CheckCircle2, Palette, ShieldCheck } from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { RoleBadge } from "@/components/RoleBadge";
import { SiteHeader } from "@/components/SiteHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GooeyBlurText } from "@/components/ui/GooeyBlurText";
import { Alert, FieldError, Input, Label, Select, Textarea } from "@/components/ui/input";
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

export function AccountPage() {
  const { user, isArtist, isStaff, isVerified, updateProfile } = useAuth();
  const { locale, t } = useI18n();
  const isEn = locale === "en";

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

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);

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
      if (user.isArtist) setReqType("verified_badge");
      else if (user.verified) setReqType("artist_upgrade");
      loadRequests();
    }
  }, [user, loadRequests]);

  async function onSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (profileBusy) return;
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

  const hasPendingArtist = requests.some(
    (r) => r.type === "artist_upgrade" && r.status === "pending"
  );
  const hasPendingVerified = requests.some(
    (r) => r.type === "verified_badge" && r.status === "pending"
  );
  const canApplyArtist = Boolean(user && !isArtist);
  const canApplyVerified = Boolean(user && !user.verified && user.role !== "superadmin");
  const canRequestSomething = canApplyArtist || canApplyVerified;

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <SiteHeader />

      <main className="mx-auto max-w-3xl px-6 py-10 sm:px-10 sm:py-14 space-y-8">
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
          <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-[var(--primary)] text-base font-semibold uppercase text-[var(--primary-foreground)]">
                  {(user.displayName || user.username).slice(0, 1)}
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-base">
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

        {/* Role & Verified Checkmark Request Section */}
        {canRequestSomething && user && (
          <section className="rounded-xl border border-[var(--border-strong)] bg-[var(--card)] p-6 space-y-4">
            <div>
              <h2 className="text-sm font-semibold flex items-center gap-2">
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
                    : isEn
                      ? "Request a Verified checkmark ✓ so your fanart uploads and community posts publish automatically without waiting for Moderator approval."
                      : "Gửi yêu cầu cấp Tích xanh ✓ để tranh đăng và bài cộng đồng được duyệt tự động ngay lập tức."}
              </p>
            </div>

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

            {requests.length > 0 && (
              <div className="border-t border-[var(--border)] pt-3 space-y-2">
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
        )}

        {/* Profile Form */}
        <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 space-y-4">
          <div>
            <h2 className="text-sm font-semibold">
              {isArtist ? t.account.profileTitle : isEn ? "Member Profile" : "Hồ sơ thành viên"}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">{t.account.profileSubtitle}</p>
          </div>

          {profileSaved && <Alert tone="success">{t.account.profileSaved}</Alert>}
          {profileError && <Alert>{profileError}</Alert>}

          <form onSubmit={onSaveProfile} className="space-y-4 max-w-lg" noValidate>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="prof-name">
                  {isEn ? "Display name" : "Tên hiển thị / Nghệ danh"}
                </Label>
                <Input
                  id="prof-name"
                  maxLength={40}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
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
                    onChange={(e) => setCommissionStatus(e.target.value as CommissionStatus)}
                  >
                    <option value="closed">{isEn ? "Closed" : "Tạm đóng"}</option>
                    <option value="open">{isEn ? "Open for Commissions" : "Đang mở Commission"}</option>
                  </Select>
                </div>
              )}
            </div>

            <div>
              <Label htmlFor="prof-bio">{t.account.bioLabel}</Label>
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
              <Input
                id="prof-social"
                type="url"
                maxLength={200}
                value={socialUrl}
                onChange={(e) => setSocialUrl(e.target.value)}
                placeholder={t.account.socialPlaceholder}
                aria-invalid={Boolean(profileFields.socialUrl)}
              />
              <FieldError message={profileFields.socialUrl} />
            </div>

            <Button type="submit" disabled={profileBusy}>
              {profileBusy ? t.account.savingProfile : t.account.saveProfile}
            </Button>
          </form>
        </section>

        {/* Password Form */}
        <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 space-y-4">
          <div>
            <h2 className="text-sm font-semibold">{t.account.passwordTitle}</h2>
            <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">{t.account.passwordSubtitle}</p>
          </div>

          {done && <Alert tone="success">{t.account.passwordDone}</Alert>}
          {error && <Alert>{error}</Alert>}

          <form onSubmit={onSubmitPassword} className="space-y-4 max-w-md" noValidate>
            <div>
              <Label htmlFor="cp-cur">{t.account.currentPw}</Label>
              <Input
                id="cp-cur"
                type="password"
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                aria-invalid={Boolean(fields.currentPassword)}
              />
              <FieldError message={fields.currentPassword} />
            </div>

            <div>
              <Label htmlFor="cp-new">{t.account.newPw}</Label>
              <Input
                id="cp-new"
                type="password"
                autoComplete="new-password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                aria-invalid={Boolean(fields.newPassword)}
              />
              <FieldError message={fields.newPassword} />
            </div>

            <div>
              <Label htmlFor="cp-cfm">{t.account.confirmPw}</Label>
              <Input
                id="cp-cfm"
                type="password"
                autoComplete="new-password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                aria-invalid={Boolean(fields.confirm)}
              />
              <FieldError message={fields.confirm} />
            </div>

            <Button type="submit" disabled={busy}>
              {busy ? t.account.updatingPw : t.account.updatePw}
            </Button>
          </form>
        </section>
      </main>
    </div>
  );
}
