import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ImagePlus, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader, PageShell } from "@/components/PageShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ArtworkPreviewDialog } from "@/components/welcome/FloatingArtShowcase";
import { useI18n } from "@/i18n/I18nContext";
import { api, ApiRequestError, type ApiArtwork, type ArtworkPage } from "@/lib/api";
import { formatDate, toShowcase } from "@/lib/artwork";

export function MyArtworksPage() {
  const { locale, t } = useI18n();
  const isEn = locale === "en";
  const [items, setItems] = useState<ApiArtwork[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ApiArtwork | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.get<ArtworkPage>("/api/me/artworks?limit=48", signal);
        setItems(res.items);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof ApiRequestError ? err.message : t.myArtworks.loadError);
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [t.myArtworks.loadError]
  );

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function confirmDelete() {
    if (!pendingDelete) return;
    const item = pendingDelete;
    setBusyId(item.id);
    try {
      await api.del(`/api/artworks/${item.id}`);
      setItems((prev) => prev.filter((x) => x.id !== item.id));
      toast.success(
        isEn ? `Deleted "${item.title}".` : `Đã xóa tác phẩm "${item.title}".`
      );
      setPendingDelete(null);
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : t.myArtworks.deleteError;
      setError(msg);
      toast.error(msg);
    } finally {
      setBusyId(null);
    }
  }

  const visible = items.filter((item) => filter === "all" || item.status === filter);
  const visibleShowcase = useMemo(
    () => visible.map((x) => toShowcase(x, locale)),
    [visible, locale]
  );
  const selected = useMemo(
    () => (selectedId ? visibleShowcase.find((x) => x.id === selectedId) ?? null : null),
    [selectedId, visibleShowcase]
  );

  const statusMeta = {
    pending: { label: t.myArtworks.pending, variant: "gold" as const },
    approved: { label: t.myArtworks.approved, variant: "secondary" as const },
    rejected: { label: t.myArtworks.rejected, variant: "outline" as const },
  };

  return (
    <PageShell>
      <PageHeader
        title={t.myArtworks.title}
        description={t.myArtworks.subtitle}
        actions={
          <>
            <Tabs value={filter} onValueChange={setFilter}>
              <TabsList>
                <TabsTrigger value="all">
                  {t.myArtworks.all} ({items.length})
                </TabsTrigger>
                <TabsTrigger value="pending">
                  {t.myArtworks.pending} ({items.filter((i) => i.status === "pending").length})
                </TabsTrigger>
                <TabsTrigger value="approved">
                  {t.myArtworks.approved} ({items.filter((i) => i.status === "approved").length})
                </TabsTrigger>
                <TabsTrigger value="rejected">
                  {t.myArtworks.rejected} ({items.filter((i) => i.status === "rejected").length})
                </TabsTrigger>
              </TabsList>
            </Tabs>

            <Button asChild size="sm">
              <Link to="/upload">
                <ImagePlus className="h-3.5 w-3.5" />
                {t.myArtworks.newUpload}
              </Link>
            </Button>
          </>
        }
      />

      {error && <Alert className="mb-6">{error}</Alert>}

      {loading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((k) => (
            <div
              key={k}
              className="h-72 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--card)]"
            />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<ImagePlus className="h-5 w-5" />}
          title={t.myArtworks.emptyTitle}
          description={t.myArtworks.emptySubtitle}
          action={
            <Button asChild size="sm">
              <Link to="/upload">{t.myArtworks.firstUpload}</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((item) => {
            const meta = statusMeta[item.status ?? "pending"];
            return (
              <Card key={item.id} className="flex flex-col">
                <button
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className="group relative aspect-[4/3] w-full cursor-pointer overflow-hidden bg-[var(--secondary)]"
                >
                  <img
                    src={item.thumbUrl}
                    alt={item.title}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    loading="lazy"
                  />
                </button>

                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant={meta.variant} className="whitespace-nowrap">
                        {meta.label}
                      </Badge>
                      <span className="font-mono-code text-[11px] text-[var(--muted-foreground)]">
                        {formatDate(item.createdAt, locale)}
                      </span>
                    </div>
                    <h2 className="truncate text-sm font-semibold text-[var(--foreground)]">
                      {item.title}
                    </h2>
                    {item.status === "rejected" && item.rejectReason && (
                      <p className="rounded-md border border-[#e3b4b4] bg-[#fbeeee] px-2.5 py-1.5 text-[11px] text-[#8a2f2f]">
                        {t.myArtworks.rejectReasonPrefix} {item.rejectReason}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs text-[var(--muted-foreground)]">
                    <span>
                      {item.category === "vtubel"
                        ? t.artwork.vtubelLabel
                        : t.artwork.fanartLabel}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busyId === item.id}
                      onClick={() => setPendingDelete(item)}
                      className="h-7 px-2 text-[#9b3838] hover:bg-[#fbeeee] hover:text-[#8a2f2f]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {t.myArtworks.deleteBtn}
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <ArtworkPreviewDialog
        artwork={selected}
        artworks={visibleShowcase}
        onNavigate={(next) => setSelectedId(next.id)}
        onClose={() => setSelectedId(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title={isEn ? "Delete artwork?" : "Xóa tác phẩm này?"}
        description={
          pendingDelete ? t.myArtworks.confirmDelete(pendingDelete.title) : undefined
        }
        confirmLabel={t.myArtworks.deleteBtn}
        cancelLabel={isEn ? "Cancel" : "Hủy"}
        busy={Boolean(pendingDelete && busyId === pendingDelete.id)}
        onConfirm={confirmDelete}
      />
    </PageShell>
  );
}
