import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, ImagePlus, ShieldCheck, Trash2, X } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GooeyBlurText } from "@/components/ui/GooeyBlurText";
import { Alert, Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useI18n } from "@/i18n/I18nContext";
import { api, ApiRequestError, type ApiArtwork, type ArtworkPage } from "@/lib/api";
import { formatDate } from "@/lib/artwork";

interface AdminStats {
  pending: number;
  approved: number;
  rejected: number;
  users: number;
}

interface AdminUserRow {
  id: number;
  username: string;
  email: string;
  role: "user" | "superadmin";
  status: "active" | "banned";
  createdAt: number;
  artworkCount: number;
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
  const { locale, t } = useI18n();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [artworks, setArtworks] = useState<ApiArtwork[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("pending");
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [auditRows, setAuditRows] = useState<AuditRow[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    const res = await api.get<AdminStats>("/api/admin/stats");
    setStats(res);
  }, []);

  const loadArtworks = useCallback(async (status: string) => {
    const qs = status === "all" ? "?limit=48" : `?status=${status}&limit=48`;
    const res = await api.get<ArtworkPage>(`/api/admin/artworks${qs}`);
    setArtworks(res.items);
  }, []);

  const loadUsers = useCallback(async () => {
    const res = await api.get<{ items: AdminUserRow[] }>("/api/admin/users");
    setUsers(res.items);
  }, []);

  const loadAudit = useCallback(async () => {
    const res = await api.get<{ items: AuditRow[] }>("/api/admin/audit");
    setAuditRows(res.items);
  }, []);

  useEffect(() => {
    Promise.all([loadStats(), loadArtworks(statusFilter), loadUsers(), loadAudit()]).catch((err) => {
      setError(err instanceof ApiRequestError ? err.message : t.admin.loadError);
    });
  }, [loadStats, loadArtworks, loadUsers, loadAudit, statusFilter, t.admin.loadError]);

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

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <SiteHeader />

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8 sm:px-10">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-5">
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono-code text-[11px] uppercase tracking-wider text-[var(--primary)]">
              <ShieldCheck className="h-3.5 w-3.5" />
              <GooeyBlurText text={t.admin.eyebrow} variant="ui" animateOnMount />
            </div>
            <GooeyBlurText
              as="h1"
              text={t.admin.title}
              variant="display"
              animateOnMount
              delayOffsetMs={70}
              className="text-xl font-semibold tracking-tight"
            />
          </div>
          <Button asChild size="sm">
            <Link to="/upload">
              <ImagePlus className="h-3.5 w-3.5" />
              {t.admin.uploadOfficial}
            </Link>
          </Button>
        </div>

        {stats && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: t.admin.statPending, value: stats.pending },
              { label: t.admin.statApproved, value: stats.approved },
              { label: t.admin.statRejected, value: stats.rejected },
              { label: t.admin.statUsers, value: stats.users },
            ].map((s) => (
              <div
                key={s.label}
                className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-4 py-3"
              >
                <div className="text-[11px] text-[var(--muted-foreground)]">{s.label}</div>
                <div className="font-mono-code mt-0.5 text-2xl font-semibold">{s.value}</div>
              </div>
            ))}
          </div>
        )}

        {error && <Alert>{error}</Alert>}

        <Tabs defaultValue="artworks">
          <TabsList>
            <TabsTrigger value="artworks">{t.admin.tabArtworks}</TabsTrigger>
            <TabsTrigger value="users">
              {t.admin.tabUsers} ({users.length})
            </TabsTrigger>
            <TabsTrigger value="audit">
              {t.admin.tabAudit} ({auditRows.length})
            </TabsTrigger>
          </TabsList>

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
                        <div className="text-[11px] text-[var(--muted-foreground)]">
                          {t.admin.uploadedBy} <strong>{item.uploader}</strong>
                          {item.creditHandle ? ` · ${t.admin.sourceLabel} ${item.creditHandle}` : ""} ·{" "}
                          {formatDate(item.createdAt, locale)} · {item.width}×{item.height}
                        </div>
                        {item.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {item.tags.map((tg) => (
                              <span
                                key={tg}
                                className="rounded bg-[var(--surface-paper)] px-1.5 py-0.5 font-mono-code text-[10px] text-[var(--muted-foreground)]"
                              >
                                #{tg}
                              </span>
                            ))}
                          </div>
                        )}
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

          <TabsContent value="users">
            <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--card)]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-paper)] text-[11px] text-[var(--muted-foreground)]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">{t.admin.colAccount}</th>
                    <th className="px-4 py-2.5 font-medium">{t.admin.colEmail}</th>
                    <th className="px-4 py-2.5 font-medium">{t.admin.colRole}</th>
                    <th className="px-4 py-2.5 font-medium">{t.admin.colArtworks}</th>
                    <th className="px-4 py-2.5 font-medium">{t.admin.colStatus}</th>
                    <th className="px-4 py-2.5 text-right font-medium">{t.admin.colActions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-2.5 font-medium">{u.username}</td>
                      <td className="px-4 py-2.5 text-[var(--muted-foreground)]">{u.email}</td>
                      <td className="px-4 py-2.5">
                        <Badge variant={u.role === "superadmin" ? "gold" : "outline"}>{u.role}</Badge>
                      </td>
                      <td className="font-mono-code px-4 py-2.5">{u.artworkCount}</td>
                      <td className="px-4 py-2.5">
                        <Badge variant={u.status === "banned" ? "outline" : "secondary"}>
                          {u.status === "banned" ? t.admin.statusBanned : t.admin.statusActive}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {u.role === "superadmin" ? (
                          <span className="text-[11px] text-[var(--subtle-foreground)]">—</span>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busyKey === `user-${u.id}`}
                            onClick={() => toggleUserStatus(u)}
                          >
                            {u.status === "active" ? t.admin.banBtn : t.admin.unbanBtn}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </TabsContent>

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
