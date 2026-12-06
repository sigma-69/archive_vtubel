import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  BadgeCheck,
  Check,
  ExternalLink,
  HardDrive,
  ImagePlus,
  Palette,
  Save,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/auth/AuthContext";
import { setCachedAnnouncementBanner } from "@/components/AnnouncementBanner";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { FilterPill } from "@/components/FilterBar";
import { PageHeader, PageShell } from "@/components/PageShell";
import { RoleBadge } from "@/components/RoleBadge";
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
import { Alert, Input, Label } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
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

  const [pendingDelete, setPendingDelete] = useState<{
    kind: "artwork" | "community";
    id: string;
  } | null>(null);

  async function reviewArtwork(id: string, decision: "approve" | "reject") {
    setBusyKey(id);
    setError(null);
    try {
      await api.post(`/api/admin/artworks/${id}/review`, {
        decision,
        reason: decision === "reject" ? (reasons[id] ?? "").trim() : "",
      });
      toast.success(
        decision === "approve"
          ? isEn
            ? "Artwork approved."
            : "Đã duyệt tác phẩm."
          : isEn
            ? "Artwork rejected."
            : "Đã từ chối tác phẩm."
      );
      await Promise.all([loadStats(), loadArtworks(statusFilter), loadAudit()]);
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : t.admin.actionError;
      setError(msg);
      toast.error(msg);
    } finally {
      setBusyKey(null);
    }
  }

  function deleteArtwork(id: string) {
    setPendingDelete({ kind: "artwork", id });
  }

  async function reviewCommunity(id: string, decision: "approve" | "reject") {
    setBusyKey(`comm-${id}`);
    setError(null);
    try {
      await api.post(`/api/admin/community/${id}/review`, {
        decision,
        reason: decision === "reject" ? (reasons[`comm-${id}`] ?? "").trim() : "",
      });
      toast.success(
        decision === "approve"
          ? isEn
            ? "Community post approved."
            : "Đã duyệt bài cộng đồng."
          : isEn
            ? "Community post rejected."
            : "Đã từ chối bài cộng đồng."
      );
      await Promise.all([loadStats(), loadCommunity(commFilter), loadAudit()]);
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : t.admin.actionError;
      setError(msg);
      toast.error(msg);
    } finally {
      setBusyKey(null);
    }
  }

  function deleteCommunity(id: string) {
    setPendingDelete({ kind: "community", id });
  }

  async function confirmAdminDelete() {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setBusyKey(target.kind === "artwork" ? target.id : `comm-${target.id}`);
    setError(null);
    try {
      if (target.kind === "artwork") {
        await api.del(`/api/admin/artworks/${target.id}`);
        toast.success(isEn ? "Artwork deleted permanently." : "Đã xóa vĩnh viễn tác phẩm.");
        await Promise.all([loadStats(), loadArtworks(statusFilter), loadUsers(), loadAudit()]);
      } else {
        await api.del(`/api/admin/community/${target.id}`);
        toast.success(isEn ? "Community post deleted." : "Đã xóa vĩnh viễn bài cộng đồng.");
        await Promise.all([loadStats(), loadCommunity(commFilter), loadUsers(), loadAudit()]);
      }
      setPendingDelete(null);
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : t.admin.deleteError;
      setError(msg);
      toast.error(msg);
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
      toast.success(
        decision === "approve"
          ? isEn
            ? "Verification request approved."
            : "Đã duyệt đơn xác minh."
          : isEn
            ? "Verification request rejected."
            : "Đã từ chối đơn xác minh."
      );
      await Promise.all([loadStats(), loadRequests(reqFilter), loadUsers(), loadAudit()]);
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : t.admin.actionError;
      setError(msg);
      toast.error(msg);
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
      toast.success(
        isEn ? `Updated permissions for @${u.username}.` : `Đã cập nhật quyền cho @${u.username}.`
      );
      await Promise.all([loadStats(), loadUsers(), loadAudit()]);
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : t.admin.statusError;
      setError(msg);
      toast.error(msg);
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
      toast.success(
        next === "banned"
          ? isEn
            ? `Banned @${u.username}.`
            : `Đã khóa tài khoản @${u.username}.`
          : isEn
            ? `Unbanned @${u.username}.`
            : `Đã mở khóa tài khoản @${u.username}.`
      );
      await Promise.all([loadUsers(), loadAudit()]);
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : t.admin.statusError;
      setError(msg);
      toast.error(msg);
    } finally {
      setBusyKey(null);
    }
  }

  async function onSaveSettings(e: FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setBusyKey("settings");
    setError(null);
    try {
      const res = await api.post<{ settings: SiteSettings }>("/api/admin/settings", settings);
      setSettings(res.settings);
      setCachedAnnouncementBanner(res.settings.announcementBanner ?? "");
      toast.success(isEn ? "System settings saved." : "Đã lưu cấu hình hệ thống.");
      await loadAudit();
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : t.admin.actionError;
      setError(msg);
      toast.error(msg);
    } finally {
      setBusyKey(null);
    }
  }

  const statusLabel = (s?: string) =>
    s === "approved"
      ? t.admin.statApproved
      : s === "rejected"
        ? t.admin.statRejected
        : t.admin.statPending;

  const categoryLabel = (c?: string) =>
    c === "vtubel" ? t.artwork.vtubelLabel : t.artwork.fanartLabel;

  const postTypeLabel = (tp?: string) =>
    tp === "moment"
      ? isEn
        ? "Offline & Goods"
        : "Check-in & Goods"
      : tp === "prompt"
        ? isEn
          ? "Art Prompt"
          : "Gợi ý vẽ"
        : isEn
          ? "VTubel Guestbook"
          : "Lưu bút VTubel";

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
    <PageShell mainClassName="space-y-6">
      <PageHeader
        title={consoleTitle}
        description={consoleEyebrow}
        className="mb-0"
        actions={
          <>
            {user && <RoleBadge role={user.role} isArtist={user.isArtist} verified={user.verified} />}
            {isSuperAdmin && (
              <Button asChild size="sm">
                <Link to="/upload">
                  <ImagePlus className="h-3.5 w-3.5" />
                  {t.admin.uploadOfficial}
                </Link>
              </Button>
            )}
          </>
        }
      />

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
              <Card key={s.label} className="px-4 py-3">
                <div className="text-[11px] text-[var(--muted-foreground)]">{s.label}</div>
                <div className="font-mono-code mt-0.5 text-xl font-semibold">{s.value}</div>
              </Card>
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
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { key: "pending", label: t.admin.statPending },
                  { key: "approved", label: t.admin.statApproved },
                  { key: "rejected", label: t.admin.statRejected },
                  { key: "all", label: t.admin.filterAll },
                ].map((opt) => (
                  <FilterPill
                    key={opt.key}
                    active={statusFilter === opt.key}
                    onClick={() => setStatusFilter(opt.key)}
                  >
                    {opt.label}
                  </FilterPill>
                ))}
              </div>

              {artworks.length === 0 ? (
                <EmptyState className="py-12" title={t.admin.emptyList} />
              ) : (
                <Card className="divide-y divide-[var(--border)] overflow-hidden">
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
                          className="h-20 w-24 shrink-0 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--secondary)]"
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
                              {statusLabel(item.status)}
                            </Badge>
                            <Badge variant="outline">{categoryLabel(item.category)}</Badge>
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
                </Card>
              )}
            </TabsContent>
          )}

          {/* 2. Community Post Moderation (Mod + SuperAdmin) */}
          {isMod && (
            <TabsContent value="community" className="space-y-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { key: "pending", label: t.admin.statPending },
                  { key: "approved", label: t.admin.statApproved },
                  { key: "rejected", label: t.admin.statRejected },
                  { key: "all", label: t.admin.filterAll },
                ].map((opt) => (
                  <FilterPill
                    key={opt.key}
                    active={commFilter === opt.key}
                    onClick={() => setCommFilter(opt.key)}
                  >
                    {opt.label}
                  </FilterPill>
                ))}
              </div>

              {communityPosts.length === 0 ? (
                <EmptyState
                  className="py-12"
                  title={isEn ? "No community posts in this queue" : "Không có bài viết cộng đồng nào ở mục này"}
                />
              ) : (
                <Card className="divide-y divide-[var(--border)] overflow-hidden">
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
                            className="h-20 w-24 shrink-0 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--secondary)]"
                          >
                            <img src={post.thumbUrl} alt={post.title} className="h-full w-full object-cover" />
                          </a>
                        )}
                        <div className="min-w-0 space-y-1 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold">{post.title}</span>
                            <Badge variant={post.status === "pending" ? "gold" : "secondary"}>
                              {statusLabel(post.status)}
                            </Badge>
                            <Badge variant="outline">{postTypeLabel(post.type)}</Badge>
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
                </Card>
              )}
            </TabsContent>
          )}

          {/* 3. Role & Verified Badge Requests (Mod + SuperAdmin) */}
          {isMod && (
            <TabsContent value="requests" className="space-y-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { key: "pending", label: t.admin.statPending },
                  { key: "approved", label: t.admin.statApproved },
                  { key: "rejected", label: t.admin.statRejected },
                  { key: "all", label: t.admin.filterAll },
                ].map((opt) => (
                  <FilterPill
                    key={opt.key}
                    active={reqFilter === opt.key}
                    onClick={() => setReqFilter(opt.key)}
                  >
                    {opt.label}
                  </FilterPill>
                ))}
              </div>

              {requests.length === 0 ? (
                <EmptyState
                  className="py-12"
                  title={isEn ? "No verification requests here" : "Chưa có đơn xác minh nào ở mục này"}
                />
              ) : (
                <Card className="divide-y divide-[var(--border)] overflow-hidden">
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
                          <Badge variant="outline">{statusLabel(r.status)}</Badge>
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
                </Card>
              )}
            </TabsContent>
          )}

          {/* 4. System Settings (Admin + SuperAdmin ONLY) */}
          {isSystemAdmin && (
            <TabsContent value="settings">
              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
                {stats?.storage && (
                  <Card>
                    <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 space-y-0">
                      <div className="space-y-1">
                        <CardTitle className="flex items-center gap-2">
                          <HardDrive className="h-4 w-4 text-[var(--primary)]" />
                          {isEn ? "Media Storage & Routing" : "Lưu trữ ảnh & Định tuyến"}
                        </CardTitle>
                        <CardDescription>
                          {isEn
                            ? "Active providers and quota safety caps configured in server environment."
                            : "Nhà cung cấp lưu trữ và ngưỡng an toàn đang chạy cho hệ thống."}
                        </CardDescription>
                      </div>
                      <Badge variant="secondary" className="shrink-0 whitespace-nowrap font-mono-code text-[10.5px]">
                        Max {stats.storage.maxUploadMb} MB / file
                      </Badge>
                    </CardHeader>

                    <CardContent className="space-y-4">
                      <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-paper)]/70 px-3.5 py-2.5">
                          <div className="text-[11px] text-[var(--muted-foreground)]">
                            {isEn ? "Active Gallery Storage" : "Kho Phòng Tranh hiện tại"}
                          </div>
                          <div className="font-mono-code mt-0.5 text-sm font-semibold uppercase text-[var(--primary)]">
                            {stats.storage.artworkProvider}
                          </div>
                        </div>
                        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-paper)]/70 px-3.5 py-2.5">
                          <div className="text-[11px] text-[var(--muted-foreground)]">
                            {isEn ? "Active Community Storage" : "Kho Góc Cộng Đồng hiện tại"}
                          </div>
                          <div className="font-mono-code mt-0.5 text-sm font-semibold uppercase text-[var(--primary)]">
                            {stats.storage.communityProvider}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2.5">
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
                              className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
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
                    </CardContent>
                  </Card>
                )}

                {settings && (
                  <form onSubmit={onSaveSettings} className="min-w-0">
                    <Card>
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                          <Settings2 className="h-4 w-4 text-[var(--primary)]" />
                          {isEn ? "Global Site Controls" : "Cấu hình vận hành toàn hệ thống"}
                        </CardTitle>
                        <CardDescription>
                          {isEn
                            ? "Managed exclusively by System Admins and Super Admin. Changes take effect immediately."
                            : "Chỉ Quản trị hệ thống (Admin) và Quản trị tối cao (Super Admin) được thay đổi."}
                        </CardDescription>
                      </CardHeader>

                      <CardContent className="space-y-4">
                        <div className="space-y-2.5">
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
                                  ? "Emergency: require moderation for Verified ✓"
                                  : "Khẩn cấp: buộc tài khoản Tích xanh ✓ phải qua duyệt",
                                desc: isEn
                                  ? "Temporarily route all submissions through Moderators."
                                  : "Tạm đưa mọi bài (kể cả Tích xanh ✓) về hàng chờ Kiểm duyệt viên.",
                              },
                            ] as const
                          ).map((toggle) => (
                            <div
                              key={toggle.key}
                              className="flex items-center justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface-paper)]/65 p-3.5"
                            >
                              <div>
                                <div className="text-xs font-medium text-[var(--foreground)]">{toggle.title}</div>
                                <div className="text-[11px] text-[var(--muted-foreground)]">{toggle.desc}</div>
                              </div>
                              <Switch
                                aria-label={toggle.title}
                                checked={settings[toggle.key]}
                                onCheckedChange={(checked) =>
                                  setSettings((prev) =>
                                    prev ? { ...prev, [toggle.key]: checked } : prev
                                  )
                                }
                              />
                            </div>
                          ))}
                        </div>

                        <div className="space-y-3 pt-1">
                          <div>
                            <Label htmlFor="set-pending">
                              {isEn ? "Max pending items per user (1–50)" : "Giới hạn bài chờ duyệt / người (1–50)"}
                            </Label>
                            <Input
                              id="set-pending"
                              type="number"
                              min={1}
                              max={50}
                              placeholder="30"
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
                      </CardContent>

                      <CardFooter>
                        <span className="text-[11px] text-[var(--muted-foreground)]">
                          {isEn ? "Applies across all endpoints immediately." : "Có hiệu lực tức thì trên toàn hệ thống."}
                        </span>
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
                      </CardFooter>
                    </Card>
                  </form>
                )}
              </div>
            </TabsContent>
          )}

          {/* 5. Users & Role Hierarchy Tab */}
          <TabsContent value="users">
            <Card className="overflow-x-auto">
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
                                disabled={busyKey === `role-${u.id}`}
                                value={u.role}
                                onValueChange={(val) =>
                                  updateUserRole(u, {
                                    role: val as "user" | "mod" | "admin",
                                  })
                                }
                              >
                                <SelectTrigger aria-label="Role" className="h-8 w-24 px-2.5 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="user">User</SelectItem>
                                  <SelectItem value="mod">Mod</SelectItem>
                                  <SelectItem value="admin">Admin</SelectItem>
                                </SelectContent>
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
            </Card>
          </TabsContent>

          {/* 6. Audit Log */}
          <TabsContent value="audit">
            <Card className="overflow-x-auto">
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
            </Card>
          </TabsContent>
        </Tabs>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title={
          pendingDelete?.kind === "artwork"
            ? isEn
              ? "Delete artwork permanently?"
              : "Xóa vĩnh viễn tác phẩm?"
            : isEn
              ? "Delete community post permanently?"
              : "Xóa vĩnh viễn bài cộng đồng?"
        }
        description={
          pendingDelete?.kind === "artwork"
            ? t.admin.confirmDelete
            : isEn
              ? "This community post and any attached photo will be removed permanently."
              : "Bài cộng đồng và ảnh đính kèm (nếu có) sẽ bị xóa vĩnh viễn và không thể khôi phục."
        }
        confirmLabel={isEn ? "Delete permanently" : "Xóa vĩnh viễn"}
        cancelLabel={isEn ? "Cancel" : "Hủy"}
        busy={Boolean(
          pendingDelete &&
            busyKey ===
              (pendingDelete.kind === "artwork"
                ? pendingDelete.id
                : `comm-${pendingDelete.id}`)
        )}
        onConfirm={confirmAdminDelete}
      />
    </PageShell>
  );
}
