import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Clock,
  FolderOpen,
  Heart,
  ImagePlus,
  Search,
  SlidersHorizontal,
  Tag,
  X,
} from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { SiteHeader } from "@/components/SiteHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GooeyBlurText } from "@/components/ui/GooeyBlurText";
import { Alert, Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ArtworkPreviewDialog,
  TiltArtworkFrame,
} from "@/components/welcome/FloatingArtShowcase";
import {
  getSiteContent,
  siteConfig,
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
      return;
    }
    if (!user) {
      setLikeHint(t.gallery.likeLoginHint);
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
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <SiteHeader />

      <main className="mx-auto max-w-6xl px-6 py-8 sm:px-10 sm:py-10">
        <div className="mb-6 flex flex-col justify-between gap-4 border-b border-[var(--border)] pb-6 sm:flex-row sm:items-end">
          <div className="w-full max-w-xl space-y-1">
            <div className="flex items-center gap-1.5 font-mono-code text-[11px] uppercase tracking-wider text-[var(--primary)]">
              <GooeyBlurText text={t.gallery.eyebrow} variant="ui" animateOnMount className="min-w-[148px]" />
              <span>· {siteConfig.oshiMark}</span>
            </div>
            <GooeyBlurText
              as="h1"
              text={t.gallery.title}
              variant="display"
              animateOnMount
              delayOffsetMs={70}
              className="font-serif-editorial text-4xl font-semibold tracking-tight"
            />
            <GooeyBlurText
              as="p"
              text={
                showingFallback
                  ? t.gallery.fallbackSubtitle
                  : t.gallery.countSubtitle(displayItems.length)
              }
              variant="body"
              animateOnMount
              delayOffsetMs={130}
              className="min-h-[2rem] max-w-md text-xs text-[var(--muted-foreground)]"
            />
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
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

            <label className="hidden items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-xs text-[var(--muted-foreground)] md:flex">
              <SlidersHorizontal className="h-3 w-3" />
              <input
                type="range"
                min={2}
                max={4}
                value={columns}
                onChange={(e) => setColumns(Number(e.target.value))}
                className="w-16 cursor-pointer accent-[var(--primary)]"
                aria-label={t.gallery.columnsAria}
              />
            </label>

            <Button asChild size="sm" className="w-[116px] justify-center">
              <Link to={user ? "/upload" : "/login?next=%2Fupload"}>
                <ImagePlus className="h-3.5 w-3.5 shrink-0" />
                <GooeyBlurText text={t.gallery.uploadBtn} variant="ui" align="center" />
              </Link>
            </Button>
          </div>
        </div>

        <div className="mb-6 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--card)]/75 p-4 backdrop-blur-xs">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]"
                strokeWidth={1.6}
              />
              <Input
                type="search"
                value={searchDraft}
                onChange={(e) => setSearchDraft(e.target.value)}
                placeholder={t.gallery.searchPlaceholder}
                aria-label={t.gallery.searchAria}
                className="h-9 pr-8 pl-9 text-xs"
              />
              {searchDraft && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchDraft("");
                    updateParam({ q: null });
                  }}
                  aria-label={t.gallery.clearSearchAria}
                  className="absolute inset-y-0 right-0 grid w-8 cursor-pointer place-items-center text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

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
            <button
              type="button"
              onClick={() => updateParam({ album: null })}
              className={cn(
                "cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition",
                !activeAlbum
                  ? "border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]"
                  : "border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              )}
            >
              <GooeyBlurText text={t.gallery.allAlbums} variant="ui" align="center" />
            </button>
            {content.memoryAlbums.map((alb) => {
              const isSelected = activeAlbum === alb.id;
              const liveCount = meta ? meta.albums[alb.id] : 0;
              return (
                <button
                  key={alb.id}
                  type="button"
                  onClick={() => updateParam({ album: isSelected ? null : alb.id })}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition",
                    isSelected
                      ? "border-[#c9b36b] bg-[#f4ebcd] text-[#5e4b16]"
                      : "border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:border-[#b7d2e8] hover:text-[var(--foreground)]"
                  )}
                >
                  <GooeyBlurText text={alb.title} variant="ui" />
                  {liveCount > 0 && (
                    <span className="font-mono-code text-[10px] opacity-75">{liveCount}</span>
                  )}
                </button>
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
                <button
                  key={tg.tag}
                  type="button"
                  onClick={() => updateParam({ tag: isSelected ? null : tg.tag })}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 font-mono-code text-[10.5px] transition",
                    isSelected
                      ? "border-[var(--primary)] bg-[#e4f1fb] text-[var(--primary)]"
                      : "border-[var(--border)] bg-[var(--surface-paper)] text-[var(--muted-foreground)] hover:border-[#aacae4] hover:text-[var(--foreground)]"
                  )}
                >
                  #{tg.tag}
                  {tg.count > 0 && <span className="opacity-65">({tg.count})</span>}
                </button>
              );
            })}
            {hasActiveFilter && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="ml-auto inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-[var(--primary)] hover:underline"
              >
                <X className="h-3 w-3" />
                {t.gallery.clearFilters}
              </button>
            )}
          </div>
        </div>

        {activeAlbumInfo && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#dfd2a8] bg-gradient-to-r from-[#fbf7ea] via-[#f6fafe] to-[#eef5fc] px-5 py-4">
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

        {likeHint && !selectedArtwork && (
          <Alert tone="info" className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <span>{likeHint}</span>
            <div className="flex items-center gap-3">
              {!user && (
                <Link to="/login?next=%2Fgallery" className="font-medium underline">
                  {t.gallery.loginNow}
                </Link>
              )}
              <button
                type="button"
                onClick={() => setLikeHint(null)}
                className="cursor-pointer opacity-70 hover:opacity-100"
                aria-label={t.gallery.closeNotice}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </Alert>
        )}

        {error && <Alert className="mb-6">{error}</Alert>}

        {loading ? (
          <div className={`grid ${colClass} gap-5`}>
            {[1, 2, 3, 4].map((k) => (
              <div
                key={k}
                className="aspect-[4/4.4] animate-pulse rounded-xl border border-[var(--border)] bg-[var(--card)]"
              />
            ))}
          </div>
        ) : displayItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--card)] px-6 py-16 text-center space-y-3">
            <p className="font-serif-editorial text-2xl text-[var(--foreground)]">
              {t.gallery.emptyTitle}
            </p>
            <p className="text-xs text-[var(--muted-foreground)]">{t.gallery.emptySubtitle}</p>
            <div className="pt-2 flex justify-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={clearAllFilters}>
                {t.gallery.clearAllFilters}
              </Button>
              <Button asChild size="sm">
                <Link to={user ? "/upload" : "/login?next=%2Fupload"}>
                  {t.gallery.submitToSection}
                </Link>
              </Button>
            </div>
          </div>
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
      </main>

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
    </div>
  );
}
