import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  Clock,
  Heart,
  Image as ImageIcon,
  Settings,
} from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { RoleBadge } from "@/components/RoleBadge";
import { SiteHeader } from "@/components/SiteHeader";
import { UserAvatar } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/input";
import {
  ArtworkPreviewDialog,
  TiltArtworkFrame,
} from "@/components/welcome/FloatingArtShowcase";
import type { ShowcaseArtwork } from "@/config/siteConfig";
import { useI18n } from "@/i18n/I18nContext";
import {
  api,
  ApiRequestError,
  type ApiArtwork,
  type ArtistProfileResponse,
  type PublicArtist,
} from "@/lib/api";
import { formatDate, isHttpUrl, toShowcase } from "@/lib/artwork";

export function ArtistProfilePage() {
  const { username = "" } = useParams();
  const { user } = useAuth();
  const { locale, t } = useI18n();

  const [artist, setArtist] = useState<PublicArtist | null>(null);
  const [apiItems, setApiItems] = useState<ApiArtwork[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [sort, setSort] = useState<"newest" | "popular">("newest");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedArtworkId, setSelectedArtworkId] = useState<string | null>(null);
  const [likingId, setLikingId] = useState<string | null>(null);
  const [likeHint, setLikeHint] = useState<string | null>(null);

  const fetchProfile = useCallback(
    async (cursor?: string, signal?: AbortSignal) => {
      const params = new URLSearchParams({ limit: "24" });
      if (sort === "popular") params.set("sort", "popular");
      if (cursor) params.set("cursor", cursor);
      return api.get<ArtistProfileResponse>(
        `/api/artists/${encodeURIComponent(username)}?${params.toString()}`,
        signal
      );
    },
    [username, sort]
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setNotFound(false);
    setError(null);
    fetchProfile(undefined, controller.signal)
      .then((res) => {
        setArtist(res.artist);
        setApiItems(res.items);
        setNextCursor(res.nextCursor);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (err instanceof ApiRequestError && err.status === 404) {
          setNotFound(true);
        } else {
          setError(err instanceof ApiRequestError ? err.message : t.artist.loadError);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [fetchProfile, t.artist.loadError]);

  async function onLoadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchProfile(nextCursor);
      setApiItems((prev) => [...prev, ...res.items]);
      setNextCursor(res.nextCursor);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t.gallery.loadMoreError);
    } finally {
      setLoadingMore(false);
    }
  }

  const showcaseItems = useMemo(
    () => apiItems.map((item) => toShowcase(item, locale)),
    [apiItems, locale]
  );
  const selectedArtwork = useMemo(
    () => (selectedArtworkId ? showcaseItems.find((a) => a.id === selectedArtworkId) ?? null : null),
    [selectedArtworkId, showcaseItems]
  );

  async function handleToggleLike(artwork: ShowcaseArtwork) {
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
          ? { ...item, liked: nextLiked, likeCount: Math.max(0, item.likeCount + (nextLiked ? 1 : -1)) }
          : item
      )
    );
    setArtist((prev) =>
      prev ? { ...prev, totalLikes: Math.max(0, prev.totalLikes + (nextLiked ? 1 : -1)) } : prev
    );

    try {
      const res = nextLiked
        ? await api.post<{ liked: boolean; likeCount: number }>(`/api/artworks/${artwork.id}/like`, {})
        : await api.del<{ liked: boolean; likeCount: number }>(`/api/artworks/${artwork.id}/like`);
      setApiItems((prev) =>
        prev.map((item) =>
          item.id === artwork.id ? { ...item, liked: res.liked, likeCount: res.likeCount } : item
        )
      );
    } catch {
      setApiItems((prev) =>
        prev.map((item) =>
          item.id === artwork.id
            ? { ...item, liked: !nextLiked, likeCount: Math.max(0, item.likeCount + (nextLiked ? -1 : 1)) }
            : item
        )
      );
      setArtist((prev) =>
        prev ? { ...prev, totalLikes: Math.max(0, prev.totalLikes + (nextLiked ? -1 : 1)) } : prev
      );
    } finally {
      setLikingId(null);
    }
  }

  const isSelf = Boolean(user && artist && user.username.toLowerCase() === artist.username.toLowerCase());

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <SiteHeader />

      <main className="mx-auto max-w-6xl px-6 py-8 sm:px-10 sm:py-10">
        <div className="mb-6">
          <Button asChild variant="outline" size="sm">
            <Link to="/gallery">
              <ArrowLeft className="h-3.5 w-3.5" />
              {t.artist.backToGallery}
            </Link>
          </Button>
        </div>

        {error && <Alert className="mb-6">{error}</Alert>}

        {loading ? (
          <div className="space-y-6">
            <div className="h-44 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--card)]" />
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((k) => (
                <div
                  key={k}
                  className="aspect-[4/4.4] animate-pulse rounded-xl border border-[var(--border)] bg-[var(--card)]"
                />
              ))}
            </div>
          </div>
        ) : notFound || !artist ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--card)] px-6 py-20 text-center space-y-3">
            <div className="font-mono-code text-xs text-[var(--muted-foreground)]">
              {t.artist.notFoundCode}
            </div>
            <h1 className="font-serif-editorial text-3xl font-semibold">{t.artist.notFoundTitle}</h1>
            <p className="text-xs text-[var(--muted-foreground)]">{t.artist.notFoundDesc}</p>
            <div className="pt-2">
              <Button asChild size="sm">
                <Link to="/gallery">{t.artist.exploreGallery}</Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-8">
            <section className="relative overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-gradient-to-br from-[#f9fcff] via-[var(--card)] to-[#eef6fd] p-6 sm:p-8 shadow-[0_18px_40px_-28px_rgba(24,62,98,0.16)]">
              <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
                <div className="flex items-start gap-4">
                  <UserAvatar
                    name={artist.displayName || artist.username}
                    avatarUrl={artist.avatarUrl}
                    className="h-16 w-16 rounded-2xl font-serif-editorial text-3xl shadow-sm"
                  />

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-code text-[10.5px] uppercase tracking-wider text-[var(--primary)]">
                        {t.artist.eyebrow}
                      </span>
                      <RoleBadge
                        role={artist.role}
                        isArtist={artist.isArtist}
                        verified={artist.verified}
                        compact
                      />
                      {artist.commissionStatus === "open" && (
                        <span className="inline-flex items-center rounded-full border border-[#a9d4b8] bg-[#eaf7ef] px-2 py-0.5 text-[10px] font-medium text-[#1e6a3c]">
                          {locale === "en" ? "Commissions Open" : "Đang mở Commission"}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <h1 className="font-serif-editorial text-4xl font-semibold leading-none tracking-tight">
                        {artist.displayName || `@${artist.username}`}
                      </h1>
                      {artist.displayName && (
                        <span className="font-mono-code text-xs text-[var(--muted-foreground)]">
                          @{artist.username}
                        </span>
                      )}
                    </div>
                    <p className="max-w-xl whitespace-pre-line text-xs leading-relaxed text-[var(--muted-foreground)]">
                      {artist.bio || t.artist.defaultBio}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                      <span className="inline-flex items-center gap-1 text-[var(--muted-foreground)]">
                        <Calendar className="h-3.5 w-3.5" />
                        {t.artist.joined} {formatDate(artist.joinedAt, locale)}
                      </span>
                      {artist.socialUrl && isHttpUrl(artist.socialUrl) && (
                        <a
                          href={artist.socialUrl}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          className="inline-flex items-center gap-1 rounded-full border border-[var(--border-strong)] bg-white px-3 py-0.5 font-medium text-[var(--primary)] transition hover:border-[var(--primary)]"
                        >
                          {t.artist.socialLink}
                          <ArrowUpRight className="h-3 w-3" />
                        </a>
                      )}
                      {isSelf && (
                        <Link
                          to="/account"
                          className="inline-flex items-center gap-1 text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                        >
                          <Settings className="h-3.5 w-3.5" />
                          {t.artist.editProfile}
                        </Link>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 self-start md:self-center">
                  <div className="min-w-28 rounded-xl border border-[var(--border)] bg-white/85 px-4 py-3 text-center">
                    <div className="inline-flex items-center gap-1 text-[11px] text-[var(--muted-foreground)]">
                      <ImageIcon className="h-3 w-3 text-[var(--primary)]" />
                      {t.artist.statArtworks}
                    </div>
                    <div className="font-mono-code mt-0.5 text-2xl font-semibold">
                      {artist.artworkCount}
                    </div>
                  </div>
                  <div className="min-w-28 rounded-xl border border-[var(--border)] bg-white/85 px-4 py-3 text-center">
                    <div className="inline-flex items-center gap-1 text-[11px] text-[var(--muted-foreground)]">
                      <Heart className="h-3 w-3 fill-[#4c8dc4] text-[#4c8dc4]" />
                      {t.artist.statLikes}
                    </div>
                    <div className="font-mono-code mt-0.5 text-2xl font-semibold">
                      {artist.totalLikes}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
              <h2 className="font-serif-editorial text-2xl font-semibold">
                {t.artist.approvedHeading(artist.artworkCount)}
              </h2>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={sort === "newest" ? "default" : "outline"}
                  onClick={() => setSort("newest")}
                >
                  <Clock className="h-3.5 w-3.5" />
                  {t.gallery.sortNewest}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={sort === "popular" ? "default" : "outline"}
                  onClick={() => setSort("popular")}
                >
                  <Heart className="h-3.5 w-3.5" />
                  {t.gallery.sortPopular}
                </Button>
              </div>
            </div>

            {likeHint && !selectedArtwork && (
              <Alert tone="info" className="flex flex-wrap items-center justify-between gap-2">
                <span>{likeHint}</span>
                <Link
                  to={`/login?next=${encodeURIComponent(`/artist/${artist.username}`)}`}
                  className="font-medium underline"
                >
                  {t.gallery.loginNow}
                </Link>
              </Alert>
            )}

            {showcaseItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--card)] py-16 text-center text-xs text-[var(--muted-foreground)]">
                {t.artist.emptyApproved}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 items-start gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {showcaseItems.map((item) => (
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

                {nextCursor && (
                  <div className="flex justify-center pt-4">
                    <Button variant="outline" onClick={onLoadMore} disabled={loadingMore}>
                      {loadingMore ? t.gallery.loadingMore : t.gallery.loadMore}
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </main>

      <ArtworkPreviewDialog
        artwork={selectedArtwork}
        artworks={showcaseItems}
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
