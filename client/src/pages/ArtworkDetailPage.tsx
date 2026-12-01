import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Download,
  FolderOpen,
  Heart,
  Link2,
  RotateCcw,
  User,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { VerifiedTick } from "@/components/RoleBadge";
import { SiteHeader } from "@/components/SiteHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/input";
import { ArtworkVectorCanvas } from "@/components/welcome/FloatingArtShowcase";
import { getSiteContent, type ShowcaseArtwork } from "@/config/siteConfig";
import { useI18n } from "@/i18n/I18nContext";
import { api, ApiRequestError, type ApiArtwork } from "@/lib/api";
import { findMemoryAlbum, formatDate, isHttpUrl, toShowcase } from "@/lib/artwork";
import { cn } from "@/lib/utils";

const REAL_ID_RE = /^[a-f0-9]{32}$/;

export function ArtworkDetailPage() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const { locale, t } = useI18n();
  const content = useMemo(() => getSiteContent(locale), [locale]);

  const [apiArtwork, setApiArtwork] = useState<ApiArtwork | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [copied, setCopied] = useState(false);
  const [liking, setLiking] = useState(false);
  const [likeHint, setLikeHint] = useState<string | null>(null);

  const isRealRoute = REAL_ID_RE.test(id);

  useEffect(() => {
    setZoom(1);
    setCopied(false);
    setLikeHint(null);
    setError(null);
    setNotFound(false);

    if (!isRealRoute) {
      setApiArtwork(null);
      setNotFound(!content.showcaseItems.some((w) => w.id === id));
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    api
      .get<{ item: ApiArtwork }>(`/api/artworks/${id}`, controller.signal)
      .then((res) => setApiArtwork(res.item))
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (err instanceof ApiRequestError && err.status === 404) {
          setNotFound(true);
        } else {
          setError(err instanceof ApiRequestError ? err.message : t.artwork.loadError);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [id, isRealRoute, content.showcaseItems, t.artwork.loadError]);

  const artwork: ShowcaseArtwork | null = useMemo(() => {
    if (isRealRoute) return apiArtwork ? toShowcase(apiArtwork, locale) : null;
    return content.showcaseItems.find((w) => w.id === id) ?? null;
  }, [isRealRoute, apiArtwork, locale, content.showcaseItems, id]);

  async function copyShareLink() {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt(t.artwork.copyPrompt, url);
    }
  }

  async function toggleLike() {
    if (!artwork) return;
    if (!artwork.isReal || !apiArtwork) {
      setLikeHint(t.gallery.likeSampleHint);
      return;
    }
    if (!user) {
      setLikeHint(t.gallery.likeLoginHint);
      return;
    }
    if (liking) return;

    setLikeHint(null);
    setLiking(true);
    const nextLiked = !apiArtwork.liked;
    setApiArtwork((prev) =>
      prev
        ? {
            ...prev,
            liked: nextLiked,
            likeCount: Math.max(0, prev.likeCount + (nextLiked ? 1 : -1)),
          }
        : prev
    );

    try {
      const res = nextLiked
        ? await api.post<{ liked: boolean; likeCount: number }>(`/api/artworks/${apiArtwork.id}/like`, {})
        : await api.del<{ liked: boolean; likeCount: number }>(`/api/artworks/${apiArtwork.id}/like`);
      setApiArtwork((prev) => (prev ? { ...prev, liked: res.liked, likeCount: res.likeCount } : prev));
    } catch {
      setApiArtwork((prev) =>
        prev
          ? {
              ...prev,
              liked: !nextLiked,
              likeCount: Math.max(0, prev.likeCount + (nextLiked ? -1 : 1)),
            }
          : prev
      );
    } finally {
      setLiking(false);
    }
  }

  const album = findMemoryAlbum(artwork?.album, locale);

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <SiteHeader />

      <main className="mx-auto max-w-6xl px-6 py-8 sm:px-10 sm:py-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Button asChild variant="outline" size="sm">
            <Link to="/gallery">
              <ArrowLeft className="h-3.5 w-3.5" />
              {t.artwork.backToGallery}
            </Link>
          </Button>

          {artwork && (
            <Button type="button" variant="outline" size="sm" onClick={copyShareLink}>
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#2d7a4d]" />
                  {t.artwork.copiedShareLink}
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5" />
                  {t.artwork.copyShareLink}
                </>
              )}
            </Button>
          )}
        </div>

        {error && <Alert className="mb-6">{error}</Alert>}

        {loading ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="h-[520px] animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--card)] lg:col-span-8" />
            <div className="h-80 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--card)] lg:col-span-4" />
          </div>
        ) : notFound || !artwork ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--card)] px-6 py-20 text-center space-y-3">
            <div className="font-mono-code text-xs text-[var(--muted-foreground)]">
              {t.artwork.notFoundCode}
            </div>
            <h1 className="font-serif-editorial text-3xl font-semibold">{t.artwork.notFoundTitle}</h1>
            <p className="mx-auto max-w-md text-xs text-[var(--muted-foreground)]">
              {t.artwork.notFoundDesc}
            </p>
            <div className="pt-2">
              <Button asChild size="sm">
                <Link to="/gallery">{t.artwork.goToGallery}</Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            <section className="relative overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[#e7eff7] shadow-[0_20px_48px_-28px_rgba(24,62,98,0.2)] lg:col-span-8">
              <div
                onDoubleClick={() => setZoom((z) => (z > 1 ? 1 : 2))}
                title={t.artwork.doubleClickZoomTitle}
                className={cn(
                  "flex min-h-[360px] max-h-[78vh] items-center justify-center overflow-auto p-4 sm:min-h-[520px]",
                  zoom > 1 ? "cursor-zoom-out" : "cursor-zoom-in"
                )}
              >
                <div
                  className="flex items-center justify-center transition-transform duration-200 ease-out"
                  style={{ transform: `scale(${zoom})`, transformOrigin: "center center" }}
                >
                  {artwork.imageUrl ? (
                    <img
                      src={artwork.imageUrl}
                      alt={artwork.title}
                      className="max-h-[72vh] w-full rounded-lg object-contain shadow-sm"
                      draggable={false}
                    />
                  ) : (
                    <div className="w-full max-w-[440px] overflow-hidden rounded-lg shadow-sm">
                      <ArtworkVectorCanvas artwork={artwork} variant="full" />
                    </div>
                  )}
                </div>
              </div>

              <div className="absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-full border border-white/80 bg-white/90 px-1.5 py-1 shadow-xs backdrop-blur-sm">
                <button
                  type="button"
                  disabled={zoom <= 1}
                  onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(2))))}
                  aria-label={t.artwork.zoomOutAria}
                  className="grid h-6 w-6 cursor-pointer place-items-center rounded-full hover:bg-[var(--secondary)] disabled:opacity-35"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => (z === 1 ? 2 : 1))}
                  className="min-w-10 cursor-pointer rounded-full px-1.5 font-mono-code text-[10px] font-medium hover:bg-[var(--secondary)]"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  disabled={zoom >= 2.5}
                  onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.5).toFixed(2))))}
                  aria-label={t.artwork.zoomInAria}
                  className="grid h-6 w-6 cursor-pointer place-items-center rounded-full hover:bg-[var(--secondary)] disabled:opacity-35"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                {zoom > 1 && (
                  <button
                    type="button"
                    onClick={() => setZoom(1)}
                    aria-label={t.artwork.reset100Aria}
                    className="grid h-6 w-6 cursor-pointer place-items-center rounded-full text-[var(--muted-foreground)] hover:bg-[var(--secondary)]"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                )}
              </div>
            </section>

            <aside className="space-y-5 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-xs lg:col-span-4">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={artwork.category === "vtubel" ? "gold" : "secondary"}>
                    {artwork.categoryLabel}
                  </Badge>
                  <span className="font-mono-code text-[11px] text-[var(--muted-foreground)]">
                    {artwork.indexCode}
                  </span>
                </div>

                <h1 className="font-serif-editorial text-3xl font-semibold leading-tight tracking-tight">
                  {artwork.title}
                </h1>

                <p className="whitespace-pre-line text-xs leading-relaxed text-[var(--muted-foreground)]">
                  {artwork.note || t.artwork.noDescription}
                </p>

                {(album || (artwork.tags && artwork.tags.length > 0)) && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {album && (
                      <Link
                        to={`/gallery?album=${album.id}`}
                        className="inline-flex items-center gap-1 rounded-full border border-[#d9c88e] bg-[#f7f1db] px-2.5 py-0.5 text-[10.5px] font-medium text-[#6f5a1d] hover:bg-[#f2e8c5]"
                      >
                        <FolderOpen className="h-3 w-3" />
                        {album.title}
                      </Link>
                    )}
                    {artwork.tags?.map((tag) => (
                      <Link
                        key={tag}
                        to={`/gallery?tag=${encodeURIComponent(tag)}`}
                        className="rounded-full border border-[var(--border)] bg-[var(--surface-paper)] px-2 py-0.5 font-mono-code text-[10px] text-[var(--muted-foreground)] hover:border-[var(--primary)] hover:text-[var(--primary)]"
                      >
                        #{tag}
                      </Link>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={artwork.liked ? "secondary" : "outline"}
                    disabled={liking}
                    onClick={toggleLike}
                    className={cn(artwork.liked && "border-[#9bc4e6] bg-[#e6f2fc] text-[#226196]")}
                  >
                    <Heart
                      className={cn(
                        "h-3.5 w-3.5",
                        artwork.liked && "fill-[#4c8dc4] text-[#4c8dc4]"
                      )}
                    />
                    <span>{artwork.liked ? t.artwork.liked : t.artwork.likeAction}</span>
                    <span className="font-mono-code text-[11px]">{artwork.likeCount ?? 0}</span>
                  </Button>

                  <Button type="button" size="sm" variant="outline" onClick={copyShareLink}>
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-[#2d7a4d]" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" />
                    )}
                    {copied ? t.artwork.copiedShort : t.artwork.share}
                  </Button>

                  {artwork.isReal && artwork.downloadUrl && (
                    <Button asChild size="sm" variant="outline">
                      <a href={artwork.downloadUrl} download>
                        <Download className="h-3.5 w-3.5" />
                        {locale === "en" ? "Download HQ" : "Tải bản gốc"}
                      </a>
                    </Button>
                  )}
                </div>

                {likeHint && (
                  <p className="rounded-md border border-[var(--border)] bg-[var(--surface-paper)] px-3 py-2 text-[11px] text-[var(--muted-foreground)]">
                    {likeHint}{" "}
                    {!user && (
                      <Link
                        to={`/login?next=${encodeURIComponent(`/art/${artwork.id}`)}`}
                        className="font-medium text-[var(--primary)] hover:underline"
                      >
                        {t.gallery.loginNow}
                      </Link>
                    )}
                  </p>
                )}
              </div>

              <div className="space-y-3 border-t border-[var(--border)] pt-5">
                {artwork.isReal && artwork.uploader && (
                  <Link
                    to={`/artist/${encodeURIComponent(artwork.uploader)}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-paper)] p-3 transition hover:border-[var(--primary)]/50 hover:bg-[#eef5fc]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--primary)] text-xs font-semibold uppercase text-[var(--primary-foreground)]">
                        {artwork.uploader.slice(0, 1)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 truncate text-xs font-semibold text-[var(--foreground)]">
                          <span className="truncate">@{artwork.uploader}</span>
                          {artwork.uploaderVerified && <VerifiedTick className="h-3.5 w-3.5" />}
                        </div>
                        <div className="inline-flex items-center gap-1 text-[10.5px] text-[var(--muted-foreground)]">
                          <User className="h-3 w-3" />
                          {t.artwork.viewAllByArtist}
                        </div>
                      </div>
                    </div>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                  </Link>
                )}

                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-[var(--muted-foreground)]">{t.artwork.creditLabel}</span>
                  {artwork.creditUrl && isHttpUrl(artwork.creditUrl) ? (
                    <a
                      href={artwork.creditUrl}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="inline-flex items-center gap-1 truncate font-medium text-[var(--primary)] hover:underline"
                    >
                      {artwork.creatorHandle}
                      <ArrowUpRight className="h-3 w-3 shrink-0" />
                    </a>
                  ) : (
                    <span className="truncate font-medium">{artwork.creatorHandle}</span>
                  )}
                </div>

                {artwork.width && artwork.height && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--muted-foreground)]">{t.artwork.dimensionsLabel}</span>
                    <span className="font-mono-code">
                      {artwork.width} × {artwork.height}
                    </span>
                  </div>
                )}

                {artwork.createdAt && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--muted-foreground)]">{t.artwork.dateLabel}</span>
                    <span className="font-mono-code">{formatDate(artwork.createdAt, locale)}</span>
                  </div>
                )}
              </div>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
