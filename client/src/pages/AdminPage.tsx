import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  BadgeCheck,
  Check,
  CheckCircle2,
  ExternalLink,
  HardDrive,
  ImagePlus,
  Palette,
  Save,
  Settings2,
  Shield,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { RoleBadge } from "@/components/RoleBadge";
import { SiteHeader } from "@/components/SiteHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GooeyBlurText } from "@/components/ui/GooeyBlurText";
import { Alert, Input, Label, Select } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useI18n } from "@/i18n/I18nContext";
import {
  api,
  ApiRequestError,
  type ApiAdminRoleRequest,
  type ApiArtwork,
  type ApiCommunityPost,
  type ArtworkPage,
  type CommunityPage,
  type SiteSettings,
  type UserRole,
} from "@/lib/api";
import { formatDate, isHttpUrl } from "@/lib/artwork";

interface AdminStats {
  pending: number;
  approved: number;
  rejected: number;
  users: number;
  artists: number;
  verifiedUsers: number;
  verifiedArtists: number;
  mods: number;
  admins: number;
  pendingRequests: number;
  pendingCommunity: number;
  storage?: {
    artworkProvider: string;
    communityProvider: string;
    configuredProviders: string[];
    maxUploadMb: number;
    byProvider: Array<{
      provider: string;
      artworks: number;
      communityPosts: number;
      bytes: number;
      softCapBytes: number | null;
    }>;
  };
}

interface AdminUserRow {
  id: number;
  username: string;
  displayName: string;
  email: string;
  role: UserRole;
  isArtist: boolean;
  verified: boolean;
  status: "active" | "banned";
  createdAt: number;
  artworkCount: number;
  postCount: number;
}

interface AuditRow {
  id: number;
  ts: number;
  actor_id: number | null;
  action: string;
  target: string;
  detail: string;
}

export function AdminPage() {
  const { user, isSuperAdmin, isMod, isSystemAdmin } = useAuth();
  const { locale, t } = useI18n();
  const isEn = locale === "en";

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [artworks, setArtworks] = useState<ApiArtwork[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("pending");
  const [communityPosts, setCommunityPosts] = useState<ApiCommunityPost[]>([]);
  const [commFilter, setCommFilter] = useState<string>("pending");
  const [requests, setRequests] = useState<ApiAdminRoleRequest[]>([]);
  const [reqFilter, setReqFilter] = useState<string>("pending");
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [auditRows, setAuditRows] = useState<AuditRow[]>([]);

  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [settingsSaved, setSettingsSaved] = useState(false);

  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    const res = await api.get<AdminStats>("/api/admin/stats");
    setStats(res);
  }, []);

  const loadArtworks = useCallback(
    async (status: string) => {
      if (!isMod) return;
      const qs = status === "all" ? "?limit=48" : `?status=${status}&limit=48`;
      const res = await api.get<ArtworkPage>(`/api/admin/artworks${qs}`);
      setArtworks(res.items);
    },
    [isMod]
  );

  const loadCommunity = useCallback(
    async (status: string) => {
      if (!isMod) return;
      const qs = status === "all" ? "?limit=48" : `?status=${status}&limit=48`;
      const res = await api.get<CommunityPage>(`/api/admin/community${qs}`);
      setCommunityPosts(res.items);
    },
    [isMod]
  );

  const loadRequests = useCallback(
    async (status: string) => {
      if (!isMod) return;
      const qs = status === "all" ? "" : `?status=${status}`;
      const res = await api.get<{ items: ApiAdminRoleRequest[] }>(`/api/admin/requests${qs}`);
      setRequests(res.items);
    },
    [isMod]
  );

  const loadSettings = useCallback(async () => {
    if (!isSystemAdmin) return;
    const res = await api.get<{ settings: SiteSettings }>("/api/admin/settings");
    setSettings(res.settings);
  }, [isSystemAdmin]);

  const loadUsers = useCallback(async () => {
    const res = await api.get<{ items: AdminUserRow[] }>("/api/admin/users");
    setUsers(res.items);
  }, []);

  const loadAudit = useCallback(async () => {
    const res = await api.get<{ items: AuditRow[] }>("/api/admin/audit");
    setAuditRows(res.items);
  }, []);

  useEffect(() => {
    Promise.all([
      loadStats(),
      loadArtworks(statusFilter),
      loadCommunity(commFilter),
      loadRequests(reqFilter),
      loadSettings(),
      loadUsers(),
      loadAudit(),
    ]).catch((err) => {
      setError(err instanceof ApiRequestError ? err.message : t.admin.loadError);
    });
  }, [
    loadStats,
    loadArtworks,
    loadCommunity,
    loadRequests,
    loadSettings,
    loadUsers,
    loadAudit,
    statusFilter,
    commFilter,
    reqFilter,
    t.admin.loadError,
  ]);

  async function reviewArtwork(id: string, decision: "approve" | "reject") {
    setBusyKey(id);
    setError(null);
    try {
      await api.post(`/api/admin/artworks/${id}/review`, {
        decision,
        reason: decision === "reject" ? (reasons[id] ?? "").trim() : "",
      });
      await Promise.all([loadStats(), loadArtworks(statusFilter), loadAudit()]);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t.admin.actionError);
    } finally {
      setBusyKey(null);
    }
  }

  async function deleteArtwork(id: string) {
    if (!window.confirm(t.admin.confirmDelete)) return;
    setBusyKey(id);
    setError(null);
    try {
      await api.del(`/api/admin/artworks/${id}`);
      await Promise.all([loadStats(), loadArtworks(statusFilter), loadUsers(), loadAudit()]);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t.admin.deleteError);
    } finally {
      setBusyKey(null);
    }
  }

  async function reviewCommunity(id: string, decision: "approve" | "reject") {
    setBusyKey(`comm-${id}`);
    setError(null);
    try {
      await api.post(`/api/admin/community/${id}/review`, {
        decision,
        reason: decision === "reject" ? (reasons[`comm-${id}`] ?? "").trim() : "",
      });
      await Promise.all([loadStats(), loadCommunity(commFilter), loadAudit()]);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t.admin.actionError);
    } finally {
      setBusyKey(null);
    }
  }

  async function deleteCommunity(id: string) {
    if (!window.confirm(isEn ? "Delete this community post permanently?" : "Xóa vĩnh viễn bài cộng đồng này?"))
      return;
    setBusyKey(`comm-${id}`);
    setError(null);
    try {
      await api.del(`/api/admin/community/${id}`);
      await Promise.all([loadStats(), loadCommunity(commFilter), loadUsers(), loadAudit()]);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t.admin.deleteError);
    } finally {
      setBusyKey(null);
    }
  }

  async function reviewRequest(id: number, decision: "approve" | "reject") {
    setBusyKey(`req-${id}`);
    setError(null);
    try {
      await api.post(`/api/admin/requests/${id}/review`, {
        decision,
        reason: decision === "reject" ? (reasons[`req-${id}`] ?? "").trim() : "",
      });
      await Promise.all([loadStats(), loadRequests(reqFilter), loadUsers(), loadAudit()]);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t.admin.actionError);
    } finally {
      setBusyKey(null);
    }
  }

  async function updateUserRole(
    u: AdminUserRow,
    patch: { role?: "user" | "mod" | "admin"; isArtist?: boolean; verified?: boolean }
  ) {
    setBusyKey(`role-${u.id}`);
    setError(null);
    try {
      await api.post(`/api/admin/users/${u.id}/role`, patch);
      await Promise.all([loadStats(), loadUsers(), loadAudit()]);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t.admin.statusError);
    } finally {
      setBusyKey(null);
    }
  }

  async function toggleUserStatus(u: AdminUserRow) {
    const next = u.status === "active" ? "banned" : "active";
    setBusyKey(`user-${u.id}`);
    setError(null);
    try {
      await api.post(`/api/admin/users/${u.id}/status`, { status: next });
      await Promise.all([loadUsers(), loadAudit()]);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t.admin.statusError);
    } finally {
      setBusyKey(null);
    }
  }

  async function onSaveSettings(e: FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setBusyKey("settings");
    setError(null);
    setSettingsSaved(false);
    try {
      const res = await api.post<{ settings: SiteSettings }>("/api/admin/settings", settings);
      setSettings(res.settings);
      setSettingsSaved(true);
      await loadAudit();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t.admin.actionError);
    } finally {
      setBusyKey(null);
    }
  }

  const defaultTab = isMod ? "artworks" : "settings";

  const consoleEyebrow = isSuperAdmin
    ? isEn
      ? "SUPER ADMIN · FULL OVERRIDE"
      : "QUẢN TRỊ TỐI CAO · TOÀN QUYỀN"
    : isSystemAdmin
      ? isEn
        ? "SYSTEM ADMIN · SETTINGS & STAFF"
        : "QUẢN TRỊ HỆ THỐNG · CÀI ĐẶT & NHÂN SỰ"
      : isEn
        ? "MODERATOR · CONTENT & VERIFICATION"
        : "KIỂM DUYỆT VIÊN · NỘI DUNG & XÁC MINH";

  const consoleTitle = isSuperAdmin
    ? t.admin.title
    : isSystemAdmin
      ? isEn
        ? "System Settings & Staff Management"
        : "Cấu hình hệ thống & Quản lý Mod"
      : isEn
        ? "Content Moderation & Verification Queue"
        : "Kiểm duyệt tranh, cộng đồng & xác minh";

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <SiteHeader />

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8 sm:px-10">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-5">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 font-mono-code text-[11px] uppercase tracking-wider text-[var(--primary)]">
              {isSuperAdmin ? (
                <ShieldCheck className="h-3.5 w-3.5" />
              ) : isSystemAdmin ? (
                <Settings2 className="h-3.5 w-3.5" />
              ) : (
                <Shield className="h-3.5 w-3.5" />
              )}
              <GooeyBlurText text={consoleEyebrow} variant="ui" animateOnMount />
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <GooeyBlurText
                as="h1"
                text={consoleTitle}
                variant="display"
                animateOnMount
                delayOffsetMs={70}
                className="text-2xl font-semibold tracking-tight"
              />
              {user && <RoleBadge role={user.role} isArtist={user.isArtist} verified={user.verified} />}
            </div>
          </div>

          {isSuperAdmin && (
            <Button asChild size="sm">
              <Link to="/upload">
                <ImagePlus className="h-3.5 w-3.5" />
                {t.admin.uploadOfficial}
              </Link>
            </Button>
          )}
        </div>

        {stats && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: isEn ? "Pending Art" : "Tranh chờ duyệt", value: stats.pending },
              { label: isEn ? "Pending Posts" : "Cộng đồng chờ", value: stats.pendingCommunity },
              { label: isEn ? "Open Requests" : "Đơn xác minh", value: stats.pendingRequests },
              {
                label: isEn ? "Artists (✓)" : "Họa sĩ (✓)",
                value: `${stats.artists} (${stats.verifiedArtists})`,
              },
              {
                label: isEn ? "Members (✓)" : "Thành viên (✓)",
                value: `${stats.users} (${stats.verifiedUsers})`,
              },
              {
                label: isEn ? "Staff (Mod/Adm)" : "Nhân sự (Mod/Adm)",
                value: `${stats.mods}/${stats.admins}`,
              },
            ].map((s) => (
              <div
                key={s.label}
                className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-3.5 py-2.5"
              >
                <div className="text-[11px] text-[var(--muted-foreground)]">{s.label}</div>
                <div className="font-mono-code mt-0.5 text-xl font-semibold">{s.value}</div>
              </div>
            ))}
          </div>
        )}

        {error && <Alert>{error}</Alert>}

        <Tabs defaultValue={defaultTab}>
          <TabsList className="flex-wrap h-auto">
            {isMod && (
              <>
                <TabsTrigger value="artworks">
                  {t.admin.tabArtworks} {stats ? `(${stats.pending})` : ""}
                </TabsTrigger>
                <TabsTrigger value="community">
                  {isEn ? "Community" : "Cộng đồng"} {stats ? `(${stats.pendingCommunity})` : ""}
                </TabsTrigger>
                <TabsTrigger value="requests">
                  {isEn ? "Requests" : "Đơn xác minh"} {stats ? `(${stats.pendingRequests})` : ""}
                </TabsTrigger>
              </>
            )}
            {isSystemAdmin && (
              <TabsTrigger value="settings">
                {isEn ? "System Settings" : "Cài đặt hệ thống"}
              </TabsTrigger>
            )}
            <TabsTrigger value="users">
              {isSystemAdmin && !isMod
                ? isEn
                  ? `Staff & Accounts (${users.length})`
                  : `Nhân sự Mod (${users.length})`
                : `${t.admin.tabUsers} (${users.length})`}
            </TabsTrigger>
            <TabsTrigger value="audit">
              {t.admin.tabAudit} ({auditRows.length})
            </TabsTrigger>
          </TabsList>

          {/* 1. Artwork Moderation (Mod + SuperAdmin) */}
          {isMod && (
            <TabsContent value="artworks" className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { key: "pending", label: t.admin.statPending },
                  { key: "approved", label: t.admin.statApproved },
                  { key: "rejected", label: t.admin.statRejected },
                  { key: "all", label: t.admin.filterAll },
                ].map((opt) => (
                  <Button
                    key={opt.key}
                    type="button"
                    size="sm"
                    variant={statusFilter === opt.key ? "default" : "outline"}
                    onClick={() => setStatusFilter(opt.key)}
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>

              {artworks.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--card)] py-12 text-center text-xs text-[var(--muted-foreground)]">
                  {t.admin.emptyList}
                </div>
              ) : (
                <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--card)]">
                  {artworks.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <a
                          href={item.imageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-20 w-24 shrink-0 overflow-hidden rounded-md border border-[var(--border)] bg-[var(--secondary)]"
                        >
                          <img
                            src={item.thumbUrl}
                            alt={item.title}
                            className="h-full w-full object-cover"
                          />
                        </a>
                        <div className="min-w-0 space-y-1 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-[var(--foreground)]">{item.title}</span>
                            <Badge variant={item.status === "pending" ? "gold" : "secondary"}>
                              {item.status}
                            </Badge>
                            <Badge variant="outline">{item.category}</Badge>
                            {item.album && <Badge variant="outline">{item.album}</Badge>}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]">
                            <span>
                              {t.admin.uploadedBy} <strong>{item.uploader}</strong>
                            </span>
                            {item.uploaderRole && (
                              <RoleBadge
                                role={item.uploaderRole}
                                isArtist={item.uploaderIsArtist}
                                verified={item.uploaderVerified}
                                compact
                              />
                            )}
                            <span>
                              · {formatDate(item.createdAt, locale)} · {item.width}×{item.height}
                            </span>
                          </div>
                          {item.description && (
                            <p className="line-clamp-2 text-[11px] text-[var(--muted-foreground)]">
                              {item.description}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {item.status !== "approved" && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={busyKey === item.id}
                            onClick={() => reviewArtwork(item.id, "approve")}
                          >
                            <Check className="h-3.5 w-3.5" />
                            {t.admin.approve}
                          </Button>
                        )}
                        {item.status !== "rejected" && (
                          <div className="flex items-center gap-1.5">
                            <Input
                              placeholder={t.admin.rejectPlaceholder}
                              className="h-7 w-36 text-xs"
                              value={reasons[item.id] ?? ""}
                              onChange={(e) =>
                                setReasons((prev) => ({ ...prev, [item.id]: e.target.value }))
                              }
                            />
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyKey === item.id}
                              onClick={() => reviewArtwork(item.id, "reject")}
                            >
                              <X className="h-3.5 w-3.5" />
                              {t.admin.reject}
                            </Button>
                          </div>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busyKey === item.id}
                          onClick={() => deleteArtwork(item.id)}
                          className="text-[#9b3838] hover:bg-[#fbeeee]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>
          )}

          {/* 2. Community Post Moderation (Mod + SuperAdmin) */}
          {isMod && (
            <TabsContent value="community" className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { key: "pending", label: t.admin.statPending },
                  { key: "approved", label: t.admin.statApproved },
                  { key: "rejected", label: t.admin.statRejected },
                  { key: "all", label: t.admin.filterAll },
                ].map((opt) => (
                  <Button
                    key={opt.key}
                    type="button"
                    size="sm"
                    variant={commFilter === opt.key ? "default" : "outline"}
                    onClick={() => setCommFilter(opt.key)}
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>

              {communityPosts.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--card)] py-12 text-center text-xs text-[var(--muted-foreground)]">
                  {isEn ? "No community posts in this queue." : "Không có bài viết cộng đồng nào ở mục này."}
                </div>
              ) : (
                <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--card)]">
                  {communityPosts.map((post) => (
                    <div
                      key={post.id}
                      className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        {post.hasImage && post.thumbUrl && post.imageUrl && (
                          <a
                            href={post.imageUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-20 w-24 shrink-0 overflow-hidden rounded-md border border-[var(--border)] bg-[var(--secondary)]"
                          >
                            <img src={post.thumbUrl} alt={post.title} className="h-full w-full object-cover" />
                          </a>
                        )}
                        <div className="min-w-0 space-y-1 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold">{post.title}</span>
                            <Badge variant={post.status === "pending" ? "gold" : "secondary"}>
                              {post.status}
                            </Badge>
                            <Badge variant="outline">{post.type}</Badge>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]">
                            <strong>@{post.author.username}</strong>
                            <RoleBadge
                              role={post.author.role}
                              isArtist={post.author.isArtist}
                              verified={post.author.verified}
                              compact
                            />
                            <span>· {formatDate(post.createdAt, locale)}</span>
                          </div>
                          <p className="line-clamp-2 text-[11px] text-[var(--muted-foreground)]">
                            {post.body}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {post.status !== "approved" && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={busyKey === `comm-${post.id}`}
                            onClick={() => reviewCommunity(post.id, "approve")}
                          >
                            <Check className="h-3.5 w-3.5" />
                            {t.admin.approve}
                          </Button>
                        )}
                        {post.status !== "rejected" && (
                          <div className="flex items-center gap-1.5">
                            <Input
                              placeholder={t.admin.rejectPlaceholder}
                              className="h-7 w-36 text-xs"
                              value={reasons[`comm-${post.id}`] ?? ""}
                              onChange={(e) =>
                                setReasons((prev) => ({ ...prev, [`comm-${post.id}`]: e.target.value }))
                              }
                            />
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyKey === `comm-${post.id}`}
                              onClick={() => reviewCommunity(post.id, "reject")}
                            >
                              <X className="h-3.5 w-3.5" />
                              {t.admin.reject}
                            </Button>
                          </div>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busyKey === `comm-${post.id}`}
                          onClick={() => deleteCommunity(post.id)}
                          className="text-[#9b3838] hover:bg-[#fbeeee]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>
          )}

          {/* 3. Role & Verified Badge Requests (Mod + SuperAdmin) */}
          {isMod && (
            <TabsContent value="requests" className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { key: "pending", label: t.admin.statPending },
                  { key: "approved", label: t.admin.statApproved },
                  { key: "rejected", label: t.admin.statRejected },
                  { key: "all", label: t.admin.filterAll },
                ].map((opt) => (
                  <Button
                    key={opt.key}
                    type="button"
                    size="sm"
                    variant={reqFilter === opt.key ? "default" : "outline"}
                    onClick={() => setReqFilter(opt.key)}
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>

              {requests.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--card)] py-12 text-center text-xs text-[var(--muted-foreground)]">
                  {isEn ? "No verification requests here." : "Chưa có đơn xác minh nào ở mục này."}
                </div>
              ) : (
                <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--card)]">
                  {requests.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">
                            {r.displayName ? `${r.displayName} (@${r.username})` : `@${r.username}`}
                          </span>
                          <RoleBadge
                            role={r.userRole}
                            isArtist={r.userIsArtist}
                            verified={r.userVerified}
                            compact
                          />
                          <Badge variant={r.type === "artist_upgrade" ? "gold" : "secondary"}>
                            {r.type === "artist_upgrade"
                              ? isEn
                                ? "Artist Upgrade"
                                : "Xin lên Họa sĩ"
                              : isEn
                                ? "Verified Checkmark ✓"
                                : "Xin cấp Tích xanh ✓"}
                          </Badge>
                          <Badge variant="outline">{r.status}</Badge>
                        </div>
                        <div className="text-[11px] text-[var(--muted-foreground)]">
                          {r.email} · {formatDate(r.createdAt, locale)} ·{" "}
                          {isEn
                            ? `${r.approvedArtworks} art · ${r.approvedPosts} posts`
                            : `${r.approvedArtworks} tranh · ${r.approvedPosts} bài cộng đồng`}
                        </div>
                        {r.portfolioUrl && isHttpUrl(r.portfolioUrl) && (
                          <a
                            href={r.portfolioUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--primary)] hover:underline"
                          >
                            {r.portfolioUrl}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        {r.note && (
                          <p className="text-[11px] text-[var(--muted-foreground)]">{r.note}</p>
                        )}
                      </div>

                      {r.status === "pending" &&
                        r.userId !== user?.id &&
                        (isSuperAdmin || r.userRole === "user") && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <Button
                            type="button"
                            size="sm"
                            disabled={busyKey === `req-${r.id}`}
                            onClick={() => reviewRequest(r.id, "approve")}
                          >
                            <Check className="h-3.5 w-3.5" />
                            {t.admin.approve}
                          </Button>
                          <Input
                            placeholder={t.admin.rejectPlaceholder}
                            className="h-7 w-36 text-xs"
                            value={reasons[`req-${r.id}`] ?? ""}
                            onChange={(e) =>
                              setReasons((prev) => ({ ...prev, [`req-${r.id}`]: e.target.value }))
                            }
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busyKey === `req-${r.id}`}
                            onClick={() => reviewRequest(r.id, "reject")}
                          >
                            <X className="h-3.5 w-3.5" />
                            {t.admin.reject}
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>
          )}

          {/* 4. System Settings (Admin + SuperAdmin ONLY) */}
          {isSystemAdmin && (
            <TabsContent value="settings" className="space-y-5">
              {stats?.storage && (
                <section className="max-w-2xl space-y-4 rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="flex items-center gap-2 text-sm font-semibold">
                        <HardDrive className="h-4 w-4 text-[var(--primary)]" />
                        {isEn ? "Media Storage & Multi-Provider Routing" : "Lưu trữ ảnh & Định tuyến đa nhà cung cấp"}
                      </h2>
                      <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                        {isEn
                          ? "Configured via server/.env (local, Cloudflare R2, Backblaze B2). Switching providers keeps all existing artworks readable."
                          : "Cấu hình qua server/.env (local, Cloudflare R2, Backblaze B2). Đổi nhà cung cấp không ảnh hưởng ảnh cũ."}
                      </p>
                    </div>
                    <Badge variant="secondary" className="font-mono-code text-[10px]">
                      Max {stats.storage.maxUploadMb} MB / file
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-paper)]/70 px-3.5 py-2.5">
                      <div className="text-[11px] text-[var(--muted-foreground)]">
                        {isEn ? "Active Gallery Storage" : "Kho Phòng Tranh hiện tại"}
                      </div>
                      <div className="font-mono-code mt-0.5 text-sm font-semibold uppercase text-[var(--primary)]">
                        {stats.storage.artworkProvider}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-paper)]/70 px-3.5 py-2.5">
                      <div className="text-[11px] text-[var(--muted-foreground)]">
                        {isEn ? "Active Community Storage" : "Kho Góc Cộng Đồng hiện tại"}
                      </div>
                      <div className="font-mono-code mt-0.5 text-sm font-semibold uppercase text-[var(--primary)]">
                        {stats.storage.communityProvider}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {stats.storage.byProvider.map((row) => {
                      const configured = stats.storage!.configuredProviders.includes(row.provider);
                      const mb = row.bytes / (1024 * 1024);
                      const capGb = row.softCapBytes ? row.softCapBytes / (1024 * 1024 * 1024) : null;
                      const capMb = row.softCapBytes ? row.softCapBytes / (1024 * 1024) : 10240;
                      const pct = Math.min(100, (mb / capMb) * 100);
                      const nearCap = row.softCapBytes !== null && pct >= 85;
                      return (
                        <div
                          key={row.provider}
                          className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 text-xs space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="font-mono-code font-semibold uppercase">{row.provider}</span>
                              <Badge variant={configured ? "secondary" : "outline"} className="text-[10px]">
                                {configured
                                  ? isEn
                                    ? "Connected"
                                    : "Đã kết nối"
                                  : isEn
                                    ? "Not configured"
                                    : "Chưa cấu hình"}
                              </Badge>
                              {capGb !== null && (
                                <Badge variant={nearCap ? "gold" : "outline"} className="text-[10px]">
                                  {isEn
                                    ? `Soft cap ${capGb.toFixed(1)} GB`
                                    : `Khóa mềm ${capGb.toFixed(1)} GB`}
                                </Badge>
                              )}
                            </div>
                            <span className="font-mono-code text-[11px] text-[var(--muted-foreground)]">
                              {row.artworks} {isEn ? "art" : "tranh"} · {row.communityPosts}{" "}
                              {isEn ? "posts" : "bài"} · {mb.toFixed(2)} MB
                              {capGb !== null ? ` / ${capGb.toFixed(1)} GB` : ""}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--secondary)]">
                            <div
                              className={`h-full rounded-full transition-all ${nearCap ? "bg-[#c97a2b]" : "bg-[var(--primary)]"}`}
                              style={{ width: `${Math.max(pct, row.bytes > 0 ? 1 : 0)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {settings && (
                <form
                  onSubmit={onSaveSettings}
                  className="max-w-2xl space-y-5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-6"
                >
                  <div>
                    <h2 className="text-sm font-semibold flex items-center gap-2">
                      <Settings2 className="h-4 w-4 text-[var(--primary)]" />
                      {isEn ? "Global Site Controls" : "Cấu hình vận hành toàn hệ thống"}
                    </h2>
                    <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                      {isEn
                        ? "Managed exclusively by System Admins and Super Admin. Changes take effect immediately across all API endpoints."
                        : "Chỉ Quản trị hệ thống (Admin) và Quản trị tối cao (Super Admin) được thay đổi. Có hiệu lực tức thì trên toàn hệ thống."}
                    </p>
                  </div>

                  {settingsSaved && (
                    <Alert tone="success" className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      {isEn ? "System settings saved." : "Đã lưu cấu hình hệ thống."}
                    </Alert>
                  )}

                  <div className="space-y-3">
                    {(
                      [
                        {
                          key: "registrationOpen",
                          title: isEn ? "Allow new registrations" : "Mở đăng ký tài khoản mới",
                          desc: isEn
                            ? "Turn off during maintenance or invite-only windows."
                            : "Tắt để tạm ngưng đăng ký thành viên mới.",
                        },
                        {
                          key: "uploadsEnabled",
                          title: isEn ? "Allow gallery artwork uploads" : "Mở tải tranh vào Phòng Tranh",
                          desc: isEn
                            ? "Pauses artist uploads (Super Admin can still publish)."
                            : "Tạm khóa tải tranh mới từ họa sĩ (Super Admin vẫn đăng được).",
                        },
                        {
                          key: "communityEnabled",
                          title: isEn ? "Allow community postcard posts" : "Mở đăng bài tại Góc Cộng Đồng",
                          desc: isEn
                            ? "Pauses new member postcards when disabled."
                            : "Tạm ngưng tiếp nhận bưu thiếp mới ở /community.",
                        },
                        {
                          key: "requireApprovalForVerified",
                          title: isEn
                            ? "Emergency: require moderation even for Verified ✓ accounts"
                            : "Khẩn cấp: tạm buộc tài khoản Tích xanh ✓ cũng phải qua duyệt",
                          desc: isEn
                            ? "Normally Verified ✓ Users & Artists auto-approve; enable this to temporarily route all submissions through Moderators."
                            : "Mặc định tài khoản Tích xanh ✓ được tự động duyệt; bật mục này nếu cần tạm đưa mọi bài về hàng chờ Mod.",
                        },
                      ] as const
                    ).map((toggle) => (
                      <label
                        key={toggle.key}
                        className="flex cursor-pointer items-start justify-between gap-4 rounded-lg border border-[var(--border)] bg-[var(--surface-paper)]/65 p-3.5"
                      >
                        <div>
                          <div className="text-xs font-medium text-[var(--foreground)]">{toggle.title}</div>
                          <div className="text-[11px] text-[var(--muted-foreground)]">{toggle.desc}</div>
                        </div>
                        <input
                          type="checkbox"
                          checked={settings[toggle.key]}
                          onChange={(e) =>
                            setSettings((prev) =>
                              prev ? { ...prev, [toggle.key]: e.target.checked } : prev
                            )
                          }
                          className="mt-1 h-4 w-4 cursor-pointer accent-[var(--primary)]"
                        />
                      </label>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="set-pending">
                        {isEn ? "Max pending items per user (1–50)" : "Giới hạn bài chờ duyệt / người (1–50)"}
                      </Label>
                      <Input
                        id="set-pending"
                        type="number"
                        min={1}
                        max={50}
                        placeholder="30 (default)"
                        value={settings.maxPendingPerUser ?? ""}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          setSettings((prev) =>
                            prev ? { ...prev, maxPendingPerUser: raw ? Number(raw) : null } : prev
                          );
                        }}
                      />
                    </div>
                    <div>
                      <Label htmlFor="set-banner">
                        {isEn ? "Global announcement banner" : "Banner thông báo toàn trang (để trống để ẩn)"}
                      </Label>
                      <Input
                        id="set-banner"
                        maxLength={200}
                        placeholder={
                          isEn ? "e.g. Anniversary Artbook submissions close Friday!" : "vd: Nhận tranh Kỷ niệm đến hết Chủ Nhật!"
                        }
                        value={settings.announcementBanner}
                        onChange={(e) =>
                          setSettings((prev) =>
                            prev ? { ...prev, announcementBanner: e.target.value } : prev
                          )
                        }
                      />
                    </div>
                  </div>

                  <Button type="submit" size="sm" disabled={busyKey === "settings"}>
                    <Save className="h-3.5 w-3.5" />
                    {busyKey === "settings"
                      ? isEn
                        ? "Saving…"
                        : "Đang lưu…"
                      : isEn
                        ? "Save System Settings"
                        : "Lưu cấu hình hệ thống"}
                  </Button>
                </form>
              )}
            </TabsContent>
          )}

          {/* 5. Users & Role Hierarchy Tab */}
          <TabsContent value="users">
            <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--card)]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-paper)] text-[11px] text-[var(--muted-foreground)]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">{t.admin.colAccount}</th>
                    <th className="px-4 py-2.5 font-medium">{t.admin.colEmail}</th>
                    <th className="px-4 py-2.5 font-medium">{t.admin.colRole}</th>
                    <th className="px-4 py-2.5 font-medium">
                      {isEn ? "Art / Posts" : "Tranh / Bài"}
                    </th>
                    <th className="px-4 py-2.5 font-medium">{t.admin.colStatus}</th>
                    <th className="px-4 py-2.5 text-right font-medium">{t.admin.colActions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {users.map((u) => {
                    const isSelf = u.id === user?.id;
                    const isTargetSuper = u.role === "superadmin";
                    const modCanManage = isMod && !isSuperAdmin && u.role === "user";
                    const sysAdminCanManage =
                      isSystemAdmin && !isSuperAdmin && (u.role === "user" || u.role === "mod");

                    return (
                      <tr key={u.id}>
                        <td className="px-4 py-2.5 font-medium">
                          <div>{u.displayName || u.username}</div>
                          <div className="font-mono-code text-[10px] text-[var(--muted-foreground)]">
                            @{u.username}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-[var(--muted-foreground)]">{u.email}</td>
                        <td className="px-4 py-2.5">
                          <RoleBadge role={u.role} isArtist={u.isArtist} verified={u.verified} compact />
                        </td>
                        <td className="font-mono-code px-4 py-2.5">
                          {u.artworkCount} / {u.postCount}
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge variant={u.status === "banned" ? "outline" : "secondary"}>
                            {u.status === "banned" ? t.admin.statusBanned : t.admin.statusActive}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {isTargetSuper || isSelf ? (
                            <span className="text-[11px] text-[var(--subtle-foreground)]">—</span>
                          ) : isSuperAdmin ? (
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <Select
                                aria-label="Role"
                                className="h-7 w-24 py-0 text-[11px]"
                                disabled={busyKey === `role-${u.id}`}
                                value={u.role}
                                onChange={(e) =>
                                  updateUserRole(u, {
                                    role: e.target.value as "user" | "mod" | "admin",
                                  })
                                }
                              >
                                <option value="user">User</option>
                                <option value="mod">Mod</option>
                                <option value="admin">Admin</option>
                              </Select>
                              <Button
                                type="button"
                                size="sm"
                                variant={u.isArtist ? "default" : "outline"}
                                disabled={busyKey === `role-${u.id}`}
                                onClick={() => updateUserRole(u, { isArtist: !u.isArtist })}
                                title={isEn ? "Toggle Artist capability" : "Bật / Tắt quyền Họa sĩ"}
                              >
                                <Palette className="h-3.5 w-3.5" />
                                {isEn ? "Artist" : "Họa sĩ"}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant={u.verified ? "default" : "outline"}
                                disabled={busyKey === `role-${u.id}`}
                                onClick={() => updateUserRole(u, { verified: !u.verified })}
                                title={isEn ? "Toggle Verified ✓" : "Bật / Tắt Tích xanh ✓"}
                              >
                                <BadgeCheck className="h-3.5 w-3.5" />
                                {u.verified ? "✓" : "+✓"}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busyKey === `user-${u.id}`}
                                onClick={() => toggleUserStatus(u)}
                              >
                                {u.status === "active" ? t.admin.banBtn : t.admin.unbanBtn}
                              </Button>
                            </div>
                          ) : modCanManage ? (
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant={u.isArtist ? "default" : "outline"}
                                disabled={busyKey === `role-${u.id}`}
                                onClick={() => updateUserRole(u, { isArtist: !u.isArtist })}
                              >
                                <Palette className="h-3.5 w-3.5" />
                                {u.isArtist
                                  ? isEn
                                    ? "Artist"
                                    : "Họa sĩ"
                                  : isEn
                                    ? "+ Artist"
                                    : "+ Họa sĩ"}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant={u.verified ? "default" : "outline"}
                                disabled={busyKey === `role-${u.id}`}
                                onClick={() => updateUserRole(u, { verified: !u.verified })}
                              >
                                <BadgeCheck className="h-3.5 w-3.5" />
                                {u.verified ? "✓" : "+✓"}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busyKey === `user-${u.id}`}
                                onClick={() => toggleUserStatus(u)}
                              >
                                {u.status === "active" ? t.admin.banBtn : t.admin.unbanBtn}
                              </Button>
                            </div>
                          ) : sysAdminCanManage ? (
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant={u.role === "mod" ? "outline" : "default"}
                                disabled={busyKey === `role-${u.id}`}
                                onClick={() =>
                                  updateUserRole(u, {
                                    role: u.role === "mod" ? "user" : "mod",
                                  })
                                }
                              >
                                {u.role === "mod"
                                  ? isEn
                                    ? "Revoke Mod"
                                    : "Thu hồi Mod"
                                  : isEn
                                    ? "Appoint Mod"
                                    : "Bổ nhiệm Mod"}
                              </Button>
                              {u.role === "mod" && (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={u.isArtist ? "default" : "outline"}
                                    disabled={busyKey === `role-${u.id}`}
                                    onClick={() => updateUserRole(u, { isArtist: !u.isArtist })}
                                    title={isEn ? "Toggle Artist capability for Mod" : "Bật / Tắt quyền Họa sĩ cho Mod"}
                                  >
                                    <Palette className="h-3.5 w-3.5" />
                                    {isEn ? "Artist" : "Họa sĩ"}
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={u.verified ? "default" : "outline"}
                                    disabled={busyKey === `role-${u.id}`}
                                    onClick={() => updateUserRole(u, { verified: !u.verified })}
                                    title={isEn ? "Toggle Verified ✓ for Mod" : "Bật / Tắt Tích xanh ✓ cho Mod"}
                                  >
                                    <BadgeCheck className="h-3.5 w-3.5" />
                                    {u.verified ? "✓" : "+✓"}
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={busyKey === `user-${u.id}`}
                                    onClick={() => toggleUserStatus(u)}
                                  >
                                    {u.status === "active" ? t.admin.banBtn : t.admin.unbanBtn}
                                  </Button>
                                </>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-[var(--subtle-foreground)]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </TabsContent>

          {/* 6. Audit Log */}
          <TabsContent value="audit">
            <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--card)]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-paper)] text-[11px] text-[var(--muted-foreground)]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">{t.admin.colTime}</th>
                    <th className="px-4 py-2.5 font-medium">{t.admin.colAction}</th>
                    <th className="px-4 py-2.5 font-medium">{t.admin.colActor}</th>
                    <th className="px-4 py-2.5 font-medium">{t.admin.colTarget}</th>
                    <th className="px-4 py-2.5 font-medium">{t.admin.colDetail}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)] font-mono-code text-[11px]">
                  {auditRows.map((row) => (
                    <tr key={row.id}>
                      <td className="whitespace-nowrap px-4 py-2 text-[var(--muted-foreground)]">
                        {new Date(row.ts).toLocaleString(locale === "en" ? "en-US" : "vi-VN")}
                      </td>
                      <td className="px-4 py-2 font-medium text-[var(--foreground)]">{row.action}</td>
                      <td className="px-4 py-2 text-[var(--muted-foreground)]">
                        {row.actor_id ?? "—"}
                      </td>
                      <td className="px-4 py-2 text-[var(--muted-foreground)]">{row.target || "—"}</td>
                      <td className="px-4 py-2 text-[var(--muted-foreground)]">{row.detail || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
