import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import {
  Clock,
  FolderOpen,
  Heart,
  ImagePlus,
  LayoutGrid,
  Tag,
  X,
} from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { EmptyState } from "@/components/EmptyState";
import { FilterBar, FilterPill, SearchInput } from "@/components/FilterBar";
import { PageHeader, PageShell } from "@/components/PageShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GooeyBlurText } from "@/components/ui/GooeyBlurText";
import { Alert } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ArtworkPreviewDialog,
  TiltArtworkFrame,
} from "@/components/welcome/FloatingArtShowcase";
import {
  getSiteContent,
  SUGGESTED_TAGS,
  type MemoryAlbumId,
  type ShowcaseArtwork,
} from "@/config/siteConfig";
import { useI18n } from "@/i18n/I18nContext";
import {
  api,
  ApiRequestError,
  type ApiArtwork,
  type ArtworkPage,
  type GalleryMeta,
} from "@/lib/api";
import { findMemoryAlbum, toShowcase } from "@/lib/artwork";
import { cn } from "@/lib/utils";

const VALID_ALBUMS = new Set<string>(["anniversary", "offline", "milestone"]);

export function GalleryPage() {
  const { user } = useAuth();
  const { locale, t } = useI18n();
  const content = useMemo(() => getSiteContent(locale), [locale]);
  const [searchParams, setSearchParams] = useSearchParams();

  const activeTab = searchParams.get("tab") || "all";
  const rawAlbum = searchParams.get("album") || "";
  const activeAlbum: MemoryAlbumId = VALID_ALBUMS.has(rawAlbum)
    ? (rawAlbum as Exclude<MemoryAlbumId, "">)
    : "";
  const activeTag = (searchParams.get("tag") || "").trim().toLowerCase();
  const activeQuery = (searchParams.get("q") || "").trim();
  const activeSort = searchParams.get("sort") === "popular" ? "popular" : "newest";

  const [searchDraft, setSearchDraft] = useState(activeQuery);
  const [columns, setColumns] = useState(3);
  const [selectedArtworkId, setSelectedArtworkId] = useState<string | null>(null);

  const [apiItems, setApiItems] = useState<ApiArtwork[]>([]);
  const [hasAnyRealWorks, setHasAnyRealWorks] = useState<boolean | null>(null);
  const [meta, setMeta] = useState<GalleryMeta | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [likingId, setLikingId] = useState<string | null>(null);
  const [likeHint, setLikeHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSearchDraft(activeQuery);
  }, [activeQuery]);

  const updateParam = useCallback(
    (patch: Record<string, string | null>) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(patch)) {
            if (!v || v === "all" || (k === "sort" && v === "newest")) {
              next.delete(k);
            } else {
              next.set(k, v);
            }
          }
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  useEffect(() => {
    const trimmed = searchDraft.trim();
    if (trimmed === activeQuery) return;
    const timer = window.setTimeout(() => {
      updateParam({ q: trimmed || null });
    }, 260);
    return () => window.clearTimeout(timer);
  }, [searchDraft, activeQuery, updateParam]);

  useEffect(() => {
    const controller = new AbortController();
    api
      .get<GalleryMeta>("/api/artworks/meta", controller.signal)
      .then(setMeta)
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const fetchPage = useCallback(
    async (cursor?: string, signal?: AbortSignal) => {
      const params = new URLSearchParams({ limit: "24" });
      if (activeTab === "vtubel" || activeTab === "fanart") params.set("category", activeTab);
      if (activeAlbum) params.set("album", activeAlbum);
      if (activeTag) params.set("tag", activeTag);
      if (activeQuery) params.set("q", activeQuery);
      if (activeSort === "popular") params.set("sort", "popular");
      if (cursor) params.set("cursor", cursor);
      return api.get<ArtworkPage>(`/api/artworks?${params.toString()}`, signal);
    },
    [activeTab, activeAlbum, activeTag, activeQuery, activeSort]
  );

  const hasActiveFilter = Boolean(
    activeTab === "vtubel" || activeTab === "fanart" || activeAlbum || activeTag || activeQuery
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetchPage(undefined, controller.signal)
      .then((res) => {
        setApiItems(res.items);
        setNextCursor(res.nextCursor);
        if (!hasActiveFilter) {
          setHasAnyRealWorks(res.items.length > 0);
        } else if (res.items.length > 0) {
          setHasAnyRealWorks(true);
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof ApiRequestError ? err.message : t.gallery.loadError);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [fetchPage, hasActiveFilter, t.gallery.loadError]);

  async function onLoadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchPage(nextCursor);
      setApiItems((prev) => [...prev, ...res.items]);
      setNextCursor(res.nextCursor);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t.gallery.loadMoreError);
    } finally {
      setLoadingMore(false);
    }
  }

  const realShowcase = useMemo(
    () => apiItems.map((item) => toShowcase(item, locale)),
    [apiItems, locale]
  );

  const fallbackShowcase = useMemo(() => {
    const q = activeQuery.toLowerCase();
    const list = content.showcaseItems.filter((item) => {
      if (activeTab === "vtubel" && item.category !== "vtubel") return false;
      if (activeTab === "fanart" && item.category !== "fanart") return false;
      if (activeAlbum && item.album !== activeAlbum) return false;
      if (activeTag && !(item.tags ?? []).includes(activeTag)) return false;
      if (q) {
        const hay = `${item.title} ${item.note} ${item.creatorHandle} ${(item.tags ?? []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (activeSort === "popular") {
      return [...list].sort((a, b) => (b.likeCount ?? 0) - (a.likeCount ?? 0));
    }
    return list;
  }, [content.showcaseItems, activeTab, activeAlbum, activeTag, activeQuery, activeSort]);

  const showingFallback = hasAnyRealWorks === false && realShowcase.length === 0;
  const displayItems = showingFallback ? fallbackShowcase : realShowcase;

  const selectedArtwork = useMemo(
    () => (selectedArtworkId ? displayItems.find((a) => a.id === selectedArtworkId) ?? null : null),
    [selectedArtworkId, displayItems]
  );

  async function handleToggleLike(artwork: ShowcaseArtwork) {
    if (!artwork.isReal) {
      setLikeHint(t.gallery.likeSampleHint);
      if (!selectedArtwork) toast.info(t.gallery.likeSampleHint);
      return;
    }
    if (!user) {
      setLikeHint(t.gallery.likeLoginHint);
      if (!selectedArtwork) toast.info(t.gallery.likeLoginHint);
      return;
    }
    if (likingId === artwork.id) return;

    setLikeHint(null);
    setLikingId(artwork.id);
    const nextLiked = !artwork.liked;

    setApiItems((prev) =>
      prev.map((item) =>
        item.id === artwork.id
          ? {
              ...item,
              liked: nextLiked,
              likeCount: Math.max(0, item.likeCount + (nextLiked ? 1 : -1)),
            }
          : item
      )
    );

    try {
      const res = nextLiked
        ? await api.post<{ liked: boolean; likeCount: number }>(`/api/artworks/${artwork.id}/like`, {})
        : await api.del<{ liked: boolean; likeCount: number }>(`/api/artworks/${artwork.id}/like`);
      setApiItems((prev) =>
        prev.map((item) =>
          item.id === artwork.id
            ? { ...item, liked: res.liked, likeCount: res.likeCount }
            : item
        )
      );
    } catch {
      setApiItems((prev) =>
        prev.map((item) =>
          item.id === artwork.id
            ? {
                ...item,
                liked: !nextLiked,
                likeCount: Math.max(0, item.likeCount + (nextLiked ? -1 : 1)),
              }
            : item
        )
      );
    } finally {
      setLikingId(null);
    }
  }

  const availableTags = useMemo(() => {
    if (meta && meta.tags.length > 0) return meta.tags;
    return SUGGESTED_TAGS.map((tag) => ({ tag, count: 0 }));
  }, [meta]);

  const activeAlbumInfo = findMemoryAlbum(activeAlbum, locale);

  const colClass =
    columns === 2
      ? "grid-cols-1 sm:grid-cols-2"
      : columns === 4
        ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"
        : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3";

  function clearAllFilters() {
    setSearchDraft("");
    setSearchParams({}, { replace: true });
  }

  return (
    <PageShell>
      <PageHeader
        title={t.gallery.title}
        description={
          showingFallback
            ? t.gallery.fallbackSubtitle
            : t.gallery.countSubtitle(displayItems.length)
        }
        className="mb-6"
        actions={
          <>
            <Tabs
              value={activeTab === "vtubel" || activeTab === "fanart" ? activeTab : "all"}
              onValueChange={(val) => updateParam({ tab: val })}
            >
              <TabsList>
                <TabsTrigger value="all" className="w-[72px]">
                  <GooeyBlurText text={t.gallery.tabAll} variant="ui" align="center" />
                </TabsTrigger>
                <TabsTrigger value="vtubel" className="w-[108px]">
                  <GooeyBlurText text={t.gallery.tabVtubel} variant="ui" align="center" />
                </TabsTrigger>
                <TabsTrigger value="fanart" className="w-[72px]">
                  <GooeyBlurText text={t.gallery.tabFanart} variant="ui" align="center" />
                </TabsTrigger>
              </TabsList>
            </Tabs>

            <div
              role="group"
              aria-label={t.gallery.columnsAria}
              className="hidden items-center gap-0.5 rounded-lg border border-[var(--border)] bg-[var(--card)] p-0.5 md:inline-flex"
            >
              <LayoutGrid className="mx-1.5 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
              {([2, 3, 4] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setColumns(n)}
                  aria-pressed={columns === n}
                  className={cn(
                    "grid h-7 w-7 cursor-pointer place-items-center rounded-md font-mono-code text-[11px] font-medium transition-colors",
                    columns === n
                      ? "bg-[var(--primary)] text-[var(--primary-foreground)]"
                      : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                  )}
                >
                  {n}
                </button>
              ))}
            </div>

            <Button asChild size="sm" className="w-[116px] justify-center">
              <Link to={user ? "/upload" : "/login?next=%2Fupload"}>
                <ImagePlus className="h-3.5 w-3.5 shrink-0" />
                <GooeyBlurText text={t.gallery.uploadBtn} variant="ui" align="center" />
              </Link>
            </Button>
          </>
        }
      />

      <FilterBar>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <SearchInput
            value={searchDraft}
            onChange={setSearchDraft}
            onClear={() => updateParam({ q: null })}
            placeholder={t.gallery.searchPlaceholder}
            ariaLabel={t.gallery.searchAria}
            clearAriaLabel={t.gallery.clearSearchAria}
            className="max-w-md flex-1"
          />

          <div className="flex items-center gap-1.5 self-start md:self-auto">
            <Button
              type="button"
              size="sm"
              className="w-[104px] justify-center"
              variant={activeSort === "newest" ? "default" : "outline"}
              onClick={() => updateParam({ sort: "newest" })}
            >
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <GooeyBlurText text={t.gallery.sortNewest} variant="ui" align="center" />
            </Button>
            <Button
              type="button"
              size="sm"
              className="w-[136px] justify-center"
              variant={activeSort === "popular" ? "default" : "outline"}
              onClick={() => updateParam({ sort: "popular" })}
            >
              <Heart className="h-3.5 w-3.5 shrink-0" />
              <GooeyBlurText text={t.gallery.sortPopular} variant="ui" align="center" />
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)]/70 pt-3">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--muted-foreground)]">
            <FolderOpen className="h-3.5 w-3.5 text-[var(--primary)]" />
            <GooeyBlurText text={t.gallery.memoriesLabel} variant="ui" />
          </span>
          <FilterPill active={!activeAlbum} onClick={() => updateParam({ album: null })}>
            <GooeyBlurText text={t.gallery.allAlbums} variant="ui" align="center" />
          </FilterPill>
          {content.memoryAlbums.map((alb) => {
            const isSelected = activeAlbum === alb.id;
            const liveCount = meta ? meta.albums[alb.id] : 0;
            return (
              <FilterPill
                key={alb.id}
                tone="gold"
                active={isSelected}
                onClick={() => updateParam({ album: isSelected ? null : alb.id })}
              >
                <GooeyBlurText text={alb.title} variant="ui" />
                {liveCount > 0 && (
                  <span className="font-mono-code text-[10px] opacity-75">{liveCount}</span>
                )}
              </FilterPill>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--muted-foreground)]">
            <Tag className="h-3 w-3 text-[var(--primary)]" />
            {t.gallery.tagsLabel}
          </span>
          {availableTags.map((tg) => {
            const isSelected = activeTag === tg.tag;
            return (
              <FilterPill
                key={tg.tag}
                tone="soft"
                size="sm"
                active={isSelected}
                onClick={() => updateParam({ tag: isSelected ? null : tg.tag })}
              >
                <span>#{tg.tag}</span>
                {tg.count > 0 && <span className="font-mono-code text-[10px] opacity-65">({tg.count})</span>}
              </FilterPill>
            );
          })}
          {hasActiveFilter && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="ml-auto inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline"
            >
              <X className="h-3.5 w-3.5" />
              {t.gallery.clearFilters}
            </button>
          )}
        </div>
      </FilterBar>

      {activeAlbumInfo && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#dfd2a8] bg-gradient-to-r from-[#fbf7ea] via-[#f6fafe] to-[#eef5fc] px-5 py-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge variant="gold">{activeAlbumInfo.code}</Badge>
              <span className="font-mono-code text-[10px] uppercase tracking-wider text-[var(--muted-foreground)]">
                {t.gallery.memoriesEyebrow}
              </span>
            </div>
            <h2 className="font-serif-editorial text-2xl font-semibold text-[var(--foreground)]">
              {activeAlbumInfo.title}
            </h2>
            <p className="text-xs text-[var(--muted-foreground)]">{activeAlbumInfo.subtitle}</p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => updateParam({ album: null })}>
            {t.gallery.viewAllGallery}
          </Button>
        </div>
      )}

      {error && <Alert className="mb-6">{error}</Alert>}

      {loading ? (
        <div className={`grid ${colClass} gap-5`}>
          {[1, 2, 3, 4].map((k) => (
            <div
              key={k}
              className="aspect-[4/4.4] animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--card)]"
            />
          ))}
        </div>
      ) : displayItems.length === 0 ? (
        <EmptyState
          title={t.gallery.emptyTitle}
          description={t.gallery.emptySubtitle}
          action={
            <>
              <Button type="button" variant="outline" size="sm" onClick={clearAllFilters}>
                {t.gallery.clearAllFilters}
              </Button>
              <Button asChild size="sm">
                <Link to={user ? "/upload" : "/login?next=%2Fupload"}>
                  {t.gallery.submitToSection}
                </Link>
              </Button>
            </>
          }
        />
      ) : (
        <>
          <div className={`grid ${colClass} items-start gap-5`}>
            {displayItems.map((item) => (
              <TiltArtworkFrame
                key={item.id}
                artwork={item}
                onSelect={(art) => {
                  setLikeHint(null);
                  setSelectedArtworkId(art.id);
                }}
                onToggleLike={handleToggleLike}
                liking={likingId === item.id}
              />
            ))}
          </div>

          {nextCursor && !showingFallback && (
            <div className="mt-10 flex justify-center">
              <Button variant="outline" onClick={onLoadMore} disabled={loadingMore}>
                {loadingMore ? t.gallery.loadingMore : t.gallery.loadMore}
              </Button>
            </div>
          )}
        </>
      )}

      <ArtworkPreviewDialog
        artwork={selectedArtwork}
        artworks={displayItems}
        onNavigate={(next) => {
          setLikeHint(null);
          setSelectedArtworkId(next.id);
        }}
        onToggleLike={handleToggleLike}
        liking={Boolean(selectedArtwork && likingId === selectedArtwork.id)}
        likeHint={likeHint}
        onClose={() => {
          setLikeHint(null);
          setSelectedArtworkId(null);
        }}
      />
    </PageShell>
  );
}
