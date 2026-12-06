import { useEffect, useState, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { toast } from "sonner";
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FolderOpen,
  Heart,
  Link2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { TWEMOJI_SEAL_BODY_PATH } from "@/components/icons/SealMonogram";
import { VerifiedTick } from "@/components/RoleBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GooeyBlurText } from "@/components/ui/GooeyBlurText";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ShowcaseArtwork } from "@/config/siteConfig";
import { useI18n } from "@/i18n/I18nContext";
import { findMemoryAlbum, formatDate, isHttpUrl } from "@/lib/artwork";
import { cn } from "@/lib/utils";

interface TiltArtworkFrameProps {
  artwork: ShowcaseArtwork;
  onSelect: (artwork: ShowcaseArtwork) => void;
  onToggleLike?: (artwork: ShowcaseArtwork) => void;
  liking?: boolean;
  className?: string;
}

export function ArtworkVectorCanvas({
  artwork,
  className = "",
  variant = "thumb",
}: {
  artwork: ShowcaseArtwork;
  className?: string;
  variant?: "thumb" | "full";
}) {
  if (artwork.imageUrl) {
    const src = variant === "full" ? artwork.imageUrl : (artwork.thumbUrl ?? artwork.imageUrl);
    return (
      <img
        src={src}
        alt={artwork.title}
        className={`h-full w-full object-cover ${className}`}
        loading="lazy"
        decoding="async"
        draggable={false}
      />
    );
  }

  const [c1, c2, c3] = artwork.palette;

  return (
    <svg
      viewBox="0 0 320 360"
      preserveAspectRatio="xMidYMid slice"
      className={`h-full w-full block ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`grad-${artwork.id}`} x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor={c1} />
          <stop offset="100%" stopColor={c2} />
        </linearGradient>
      </defs>
      <rect width="320" height="360" fill={`url(#grad-${artwork.id})`} />
      <circle cx="236" cy="88" r="34" fill="#fbfdff" fillOpacity="0.88" />
      <circle
        cx="236"
        cy="88"
        r="38"
        fill="none"
        stroke={c3}
        strokeWidth="1.5"
        strokeOpacity="0.85"
      />
      <path
        d="M0 238 C86 222, 178 254, 320 232 L320 360 L0 360 Z"
        fill="#ffffff"
        fillOpacity="0.35"
      />
      <path
        d="M0 268 C110 254, 210 282, 320 262 L320 360 L0 360 Z"
        fill="#ffffff"
        fillOpacity="0.72"
      />
      <g transform="translate(112, 232) scale(2.4)">
        <path d={TWEMOJI_SEAL_BODY_PATH} fill="#ffffff" fillOpacity="0.95" />
      </g>
    </svg>
  );
}

function frameRatio(artwork: ShowcaseArtwork): number {
  if (artwork.width && artwork.height) {
    return Math.min(Math.max(artwork.width / artwork.height, 0.6), 1.8);
  }
  return 4 / 4.4;
}

export function TiltArtworkFrame({
  artwork,
  onSelect,
  onToggleLike,
  liking = false,
  className = "",
}: TiltArtworkFrameProps) {
  const { t } = useI18n();
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, glareX: 50, glareY: 50 });

  const handleMove = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 9,
      ry: (px - 0.5) * 9,
      glareX: px * 100,
      glareY: py * 100,
    });
  };

  const handleLeave = () => {
    setTilt({ rx: 0, ry: 0, glareX: 50, glareY: 50 });
  };

  const showLikeButton = Boolean(onToggleLike);
  const likeCount = artwork.likeCount ?? 0;

  return (
    <motion.div
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      onClick={() => onSelect(artwork)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(artwork);
        }
      }}
      role="button"
      tabIndex={0}
      aria-label={t.artwork.viewArtworkAria(artwork.title)}
      animate={{
        rotateX: tilt.rx,
        rotateY: tilt.ry,
      }}
      transition={{ type: "spring", stiffness: 260, damping: 24, mass: 0.6 }}
      style={{ transformPerspective: 900 }}
      className={`group relative cursor-pointer select-none rounded-xl border border-[var(--border-strong)] bg-[var(--card)] p-2.5 shadow-[0_1px_2px_rgba(15,28,43,0.04),0_18px_38px_-16px_rgba(24,62,98,0.16)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${className}`}
    >
      <div
        className="relative w-full overflow-hidden rounded-[7px] bg-[var(--secondary)]"
        style={{ aspectRatio: frameRatio(artwork) }}
      >
        <ArtworkVectorCanvas
          artwork={artwork}
          className="transition-transform duration-500 ease-out group-hover:scale-[1.025]"
        />
        <div
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{
            background: `radial-gradient(circle at ${tilt.glareX}% ${tilt.glareY}%, rgba(255,255,255,0.4), transparent 58%)`,
          }}
        />
      </div>

      <div className="flex items-center justify-between gap-2 px-0.5 pt-2.5">
        <div className="min-w-0 flex-1">
          <GooeyBlurText
            as="div"
            text={artwork.title}
            variant="ui"
            className="truncate text-xs font-medium text-[var(--foreground)]"
          />
          <div className="flex items-center gap-1 truncate text-[11px] text-[var(--muted-foreground)]">
            {artwork.isReal && artwork.uploader ? (
              <Link
                to={`/artist/${encodeURIComponent(artwork.uploader)}`}
                onClick={(e) => e.stopPropagation()}
                className="inline-flex min-w-0 items-center gap-1 font-medium text-[var(--primary)] hover:underline"
              >
                <span className="truncate">{artwork.creatorHandle}</span>
                {artwork.uploaderVerified && <VerifiedTick className="h-3 w-3" />}
              </Link>
            ) : (
              <span className="truncate">{artwork.creatorHandle}</span>
            )}
            <span className="shrink-0">
              · <GooeyBlurText text={artwork.categoryLabel} variant="ui" />
            </span>
          </div>
        </div>

        {showLikeButton ? (
          <button
            type="button"
            disabled={liking}
            onClick={(e) => {
              e.stopPropagation();
              onToggleLike?.(artwork);
            }}
            aria-label={
              artwork.liked
                ? t.artwork.unlikeAria(artwork.title)
                : t.artwork.likeAria(artwork.title)
            }
            className={cn(
              "inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 font-mono-code text-[10px] transition-all",
              artwork.liked
                ? "border-[#9bc4e6] bg-[#e6f2fc] text-[#2a6fa8]"
                : "border-[var(--border)] bg-[var(--surface-paper)] text-[var(--muted-foreground)] hover:border-[#a7cce9] hover:text-[#2a6fa8]"
            )}
          >
            <Heart
              className={cn(
                "h-3 w-3 transition-transform",
                artwork.liked && "fill-[#4c8dc4] text-[#4c8dc4] scale-110"
              )}
              strokeWidth={1.8}
            />
            <span>{likeCount}</span>
          </button>
        ) : (
          <span className="font-mono-code inline-flex w-[56px] shrink-0 justify-center rounded bg-[var(--secondary)] px-1.5 py-0.5 text-[10px] text-[var(--primary)]">
            <GooeyBlurText text={artwork.indexCode} variant="ui" align="center" />
          </span>
        )}
      </div>

      {artwork.tags && artwork.tags.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1 px-0.5">
          {artwork.tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="rounded bg-[var(--surface-paper)] px-1.5 py-0.5 font-mono-code text-[9.5px] text-[var(--muted-foreground)]"
            >
              #{tag}
            </span>
          ))}
        </div>
      )}
    </motion.div>
  );
}

export function ArtworkPreviewDialog({
  artwork,
  artworks = [],
  onNavigate,
  onToggleLike,
  liking = false,
  likeHint = null,
  onClose,
}: {
  artwork: ShowcaseArtwork | null;
  artworks?: ShowcaseArtwork[];
  onNavigate?: (next: ShowcaseArtwork) => void;
  onToggleLike?: (artwork: ShowcaseArtwork) => void;
  liking?: boolean;
  likeHint?: string | null;
  onClose: () => void;
}) {
  const { locale, t } = useI18n();
  const [zoom, setZoom] = useState(1);
  const [copied, setCopied] = useState(false);

  const currentIdx = artwork ? artworks.findIndex((a) => a.id === artwork.id) : -1;
  const canNavigate = Boolean(onNavigate && artworks.length > 1 && currentIdx >= 0);
  const hasPrev = canNavigate && currentIdx > 0;
  const hasNext = canNavigate && currentIdx < artworks.length - 1;

  useEffect(() => {
    setZoom(1);
    setCopied(false);
  }, [artwork?.id]);

  useEffect(() => {
    if (!artwork) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "ArrowLeft" && hasPrev && onNavigate) {
        e.preventDefault();
        onNavigate(artworks[currentIdx - 1]);
      } else if (e.key === "ArrowRight" && hasNext && onNavigate) {
        e.preventDefault();
        onNavigate(artworks[currentIdx + 1]);
      } else if (e.key === "+" || e.key === "=") {
        setZoom((z) => Math.min(2.5, Number((z + 0.5).toFixed(2))));
      } else if (e.key === "-") {
        setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(2))));
      } else if (e.key === "0") {
        setZoom(1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [artwork, artworks, currentIdx, hasPrev, hasNext, onNavigate]);

  async function copyShareLink() {
    if (!artwork) return;
    const url = `${window.location.origin}/art/${encodeURIComponent(artwork.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success(t.artwork.copiedShareLink);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(
        locale === "en"
          ? "Clipboard access was blocked by the browser."
          : "Trình duyệt không cho phép tự động sao chép liên kết."
      );
    }
  }

  const hasRealImage = Boolean(artwork?.imageUrl);
  const album = findMemoryAlbum(artwork?.album, locale);

  return (
    <Dialog open={Boolean(artwork)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] w-[calc(100%-2rem)] max-w-5xl overflow-hidden p-0">
        {artwork && (
          <div className="grid max-h-[92vh] grid-cols-1 overflow-y-auto sm:grid-cols-12">
            <div className="relative flex min-h-72 flex-col bg-[#e7eff7] sm:col-span-8">
              <div
                onDoubleClick={() => setZoom((z) => (z > 1 ? 1 : 2))}
                title={t.artwork.doubleClickZoomTitle}
                className={cn(
                  "flex flex-1 items-center justify-center overflow-auto",
                  zoom > 1 ? "cursor-zoom-out" : "cursor-zoom-in",
                  !hasRealImage && "aspect-[4/4.3]"
                )}
              >
                <div
                  className="flex items-center justify-center transition-transform duration-200 ease-out"
                  style={{
                    transform: `scale(${zoom})`,
                    transformOrigin: "center center",
                  }}
                >
                  {hasRealImage ? (
                    <img
                      src={artwork.imageUrl}
                      alt={artwork.title}
                      className="max-h-[78vh] w-full object-contain"
                      draggable={false}
                    />
                  ) : (
                    <div className="h-full w-full max-w-[460px]">
                      <ArtworkVectorCanvas artwork={artwork} variant="full" />
                    </div>
                  )}
                </div>
              </div>

              {canNavigate && (
                <>
                  <button
                    type="button"
                    disabled={!hasPrev}
                    onClick={() => hasPrev && onNavigate?.(artworks[currentIdx - 1])}
                    aria-label={t.artwork.prevAria}
                    className="absolute top-1/2 left-3 z-10 grid h-9 w-9 -translate-y-1/2 cursor-pointer place-items-center rounded-full border border-white/80 bg-white/85 text-[var(--foreground)] shadow-sm backdrop-blur-sm transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ChevronLeft className="h-4.5 w-4.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!hasNext}
                    onClick={() => hasNext && onNavigate?.(artworks[currentIdx + 1])}
                    aria-label={t.artwork.nextAria}
                    className="absolute top-1/2 right-3 z-10 grid h-9 w-9 -translate-y-1/2 cursor-pointer place-items-center rounded-full border border-white/80 bg-white/85 text-[var(--foreground)] shadow-sm backdrop-blur-sm transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <ChevronRight className="h-4.5 w-4.5" />
                  </button>
                </>
              )}

              <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex items-center justify-between gap-2">
                {canNavigate ? (
                  <span className="pointer-events-auto rounded-full border border-white/80 bg-white/85 px-2.5 py-1 font-mono-code text-[10px] text-[var(--foreground)] shadow-xs backdrop-blur-sm">
                    {currentIdx + 1} / {artworks.length} · ← →
                  </span>
                ) : (
                  <span />
                )}

                <div className="pointer-events-auto inline-flex items-center gap-1 rounded-full border border-white/80 bg-white/88 px-1.5 py-1 shadow-xs backdrop-blur-sm">
                  <button
                    type="button"
                    disabled={zoom <= 1}
                    onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(2))))}
                    aria-label={t.artwork.zoomOutAria}
                    className="grid h-6 w-6 cursor-pointer place-items-center rounded-full text-[var(--foreground)] hover:bg-[var(--secondary)] disabled:opacity-35"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => (z === 1 ? 2 : 1))}
                    className="min-w-10 cursor-pointer rounded-full px-1.5 font-mono-code text-[10px] font-medium text-[var(--foreground)] hover:bg-[var(--secondary)]"
                    aria-label={t.artwork.zoomResetAria}
                  >
                    {Math.round(zoom * 100)}%
                  </button>
                  <button
                    type="button"
                    disabled={zoom >= 2.5}
                    onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.5).toFixed(2))))}
                    aria-label={t.artwork.zoomInAria}
                    className="grid h-6 w-6 cursor-pointer place-items-center rounded-full text-[var(--foreground)] hover:bg-[var(--secondary)] disabled:opacity-35"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  {zoom > 1 && (
                    <button
                      type="button"
                      onClick={() => setZoom(1)}
                      aria-label={t.artwork.reset100Aria}
                      className="grid h-6 w-6 cursor-pointer place-items-center rounded-full text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
                    >
                      <RotateCcw className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-col justify-between p-6 sm:col-span-4">
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center gap-2 pr-6">
                  <Badge variant={artwork.category === "vtubel" ? "gold" : "secondary"}>
                    {artwork.categoryLabel}
                  </Badge>
                  <span className="font-mono-code text-[11px] text-[var(--muted-foreground)]">
                    {artwork.indexCode}
                  </span>
                </div>

                <DialogTitle className="font-serif-editorial text-3xl font-semibold leading-tight">
                  {artwork.title}
                </DialogTitle>

                <DialogDescription className="whitespace-pre-line leading-relaxed">
                  {artwork.note || t.artwork.noDescription}
                </DialogDescription>

                {(album || (artwork.tags && artwork.tags.length > 0)) && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {album && (
                      <Link
                        to={`/gallery?album=${album.id}`}
                        onClick={onClose}
                        className="inline-flex items-center gap-1 rounded-full border border-[#d9c88e] bg-[#f7f1db] px-2.5 py-0.5 text-[10.5px] font-medium text-[#6f5a1d] transition hover:bg-[#f2e8c5]"
                      >
                        <FolderOpen className="h-3 w-3" />
                        {album.title}
                      </Link>
                    )}
                    {artwork.tags?.map((tag) => (
                      <Link
                        key={tag}
                        to={`/gallery?tag=${encodeURIComponent(tag)}`}
                        onClick={onClose}
                        className="rounded-full border border-[var(--border)] bg-[var(--surface-paper)] px-2 py-0.5 font-mono-code text-[10px] text-[var(--muted-foreground)] transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
                      >
                        #{tag}
                      </Link>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  {onToggleLike && (
                    <Button
                      type="button"
                      size="sm"
                      variant={artwork.liked ? "secondary" : "outline"}
                      disabled={liking}
                      onClick={() => onToggleLike(artwork)}
                      className={cn(
                        artwork.liked && "border-[#9bc4e6] bg-[#e6f2fc] text-[#226196]"
                      )}
                    >
                      <Heart
                        className={cn(
                          "h-3.5 w-3.5",
                          artwork.liked && "fill-[#4c8dc4] text-[#4c8dc4]"
                        )}
                      />
                      <span>{artwork.liked ? t.artwork.liked : t.artwork.like}</span>
                      <span className="font-mono-code text-[11px]">{artwork.likeCount ?? 0}</span>
                    </Button>
                  )}

                  <Button type="button" size="sm" variant="outline" onClick={copyShareLink}>
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#2d7a4d]" />
                        {t.artwork.copied}
                      </>
                    ) : (
                      <>
                        <Link2 className="h-3.5 w-3.5" />
                        {t.artwork.share}
                      </>
                    )}
                  </Button>

                  {artwork.isReal && artwork.downloadUrl && (
                    <Button asChild size="sm" variant="outline">
                      <a href={artwork.downloadUrl} download>
                        <Download className="h-3.5 w-3.5" />
                        {locale === "en" ? "Download HQ" : "Tải bản gốc"}
                      </a>
                    </Button>
                  )}

                  <Button asChild size="sm" variant="ghost">
                    <Link to={`/art/${encodeURIComponent(artwork.id)}`} onClick={onClose}>
                      <ExternalLink className="h-3.5 w-3.5" />
                      {t.artwork.standalonePage}
                    </Link>
                  </Button>
                </div>

                {likeHint && (
                  <p className="rounded-md border border-[var(--border)] bg-[var(--surface-paper)] px-3 py-2 text-[11px] text-[var(--muted-foreground)]">
                    {likeHint}{" "}
                    <Link
                      to={`/login?next=${encodeURIComponent(`/art/${artwork.id}`)}`}
                      onClick={onClose}
                      className="font-medium text-[var(--primary)] hover:underline"
                    >
                      {t.gallery.loginNow}
                    </Link>
                  </p>
                )}
              </div>

              <div className="mt-6 space-y-2.5 border-t border-[var(--border)] pt-5">
                {artwork.isReal && artwork.uploader && (
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-[var(--muted-foreground)]">{t.artwork.artistProfileLabel}</span>
                    <Link
                      to={`/artist/${encodeURIComponent(artwork.uploader)}`}
                      onClick={onClose}
                      className="inline-flex items-center gap-1 truncate font-medium text-[var(--primary)] hover:underline"
                    >
                      <span>@{artwork.uploader}</span>
                      {artwork.uploaderVerified && <VerifiedTick className="h-3.5 w-3.5" />}
                      <ArrowUpRight className="h-3 w-3 shrink-0" />
                    </Link>
                  </div>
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
                    <span className="truncate font-medium text-[var(--foreground)]">
                      {artwork.creatorHandle}
                    </span>
                  )}
                </div>

                {artwork.width && artwork.height ? (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--muted-foreground)]">{t.artwork.dimensionsLabel}</span>
                    <span className="font-mono-code text-[var(--foreground)]">
                      {artwork.width} × {artwork.height}
                    </span>
                  </div>
                ) : null}

                {artwork.createdAt ? (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--muted-foreground)]">{t.artwork.dateLabel}</span>
                    <span className="font-mono-code text-[var(--foreground)]">
                      {formatDate(artwork.createdAt, locale)}
                    </span>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
