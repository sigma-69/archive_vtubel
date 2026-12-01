import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, BadgeCheck, Heart, Image as ImageIcon, Palette, Search } from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { RoleBadge } from "@/components/RoleBadge";
import { SiteHeader } from "@/components/SiteHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GooeyBlurText } from "@/components/ui/GooeyBlurText";
import { Alert, Input } from "@/components/ui/input";
import { useI18n } from "@/i18n/I18nContext";
import { api, ApiRequestError, type PublicArtist } from "@/lib/api";
import { isHttpUrl } from "@/lib/artwork";
import { cn } from "@/lib/utils";

export function ArtistsDirectoryPage() {
  const { user, isArtist } = useAuth();
  const { locale } = useI18n();
  const isEn = locale === "en";

  const [filter, setFilter] = useState<"all" | "verified" | "commissions">("all");
  const [searchDraft, setSearchDraft] = useState("");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<PublicArtist[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setQuery(searchDraft.trim()), 240);
    return () => window.clearTimeout(t);
  }, [searchDraft]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (filter !== "all") params.set("filter", filter);
    if (query) params.set("q", query);
    const qs = params.toString();
    api
      .get<{ items: PublicArtist[] }>(`/api/artists${qs ? `?${qs}` : ""}`, controller.signal)
      .then((res) => setItems(res.items))
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(
          err instanceof ApiRequestError
            ? err.message
            : isEn
              ? "Could not load artist directory."
              : "Không tải được danh bạ họa sĩ."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [filter, query, isEn]);

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <SiteHeader />

      <main className="mx-auto max-w-6xl px-6 py-8 sm:px-10 sm:py-10">
        <div className="mb-6 flex flex-col justify-between gap-4 border-b border-[var(--border)] pb-6 sm:flex-row sm:items-end">
          <div className="w-full max-w-xl space-y-1">
            <GooeyBlurText
              as="div"
              text={isEn ? "CREATOR DIRECTORY · VERIFIED ARTISTS" : "DANH BẠ HỌA SĨ · TÁC GIẢ CỘNG ĐỒNG"}
              variant="ui"
              animateOnMount
              className="font-mono-code text-[11px] uppercase tracking-wider text-[var(--primary)]"
            />
            <GooeyBlurText
              as="h1"
              text={isEn ? "Featured artists & contributors" : "Họa sĩ đồng hành cùng Project"}
              variant="display"
              animateOnMount
              delayOffsetMs={70}
              className="font-serif-editorial text-4xl font-semibold tracking-tight"
            />
            <GooeyBlurText
              as="p"
              text={
                isEn
                  ? "Only accounts approved as Artists appear here. Verified Artists with a blue checkmark publish artworks directly to the archive."
                  : "Chỉ các tài khoản đã được duyệt vai trò Họa sĩ mới hiển thị tại đây. Họa sĩ Tích xanh ✓ được tự động duyệt tranh khi đăng."
              }
              variant="body"
              animateOnMount
              delayOffsetMs={130}
              className="min-h-[2.4rem] text-xs leading-relaxed text-[var(--muted-foreground)]"
            />
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {user && !isArtist && (
              <Button asChild size="sm" variant="outline">
                <Link to="/account">
                  <Palette className="h-3.5 w-3.5" />
                  {isEn ? "Apply as Artist" : "Đăng ký làm Họa sĩ"}
                </Link>
              </Button>
            )}
            <Button asChild size="sm">
              <Link to="/gallery">
                {isEn ? "Explore Gallery" : "Xem Phòng tranh"}
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        </div>

        <div className="mb-6 flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)]/75 p-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: isEn ? "All Artists" : "Tất cả Họa sĩ" },
                { id: "verified", label: isEn ? "Verified ✓" : "Có Tích xanh ✓" },
                { id: "commissions", label: isEn ? "Commissions Open" : "Đang mở Commission" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition",
                  filter === opt.id
                    ? "border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]"
                    : "border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted-foreground)]" />
            <Input
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder={isEn ? "Search by name or @handle…" : "Tìm tên họa sĩ hoặc @username…"}
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>

        {error && <Alert className="mb-5">{error}</Alert>}

        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((k) => (
              <div
                key={k}
                className="h-44 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--card)]"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--card)] px-6 py-16 text-center space-y-3">
            <p className="font-serif-editorial text-2xl">
              {isEn ? "No matching artists found." : "Chưa có họa sĩ nào khớp bộ lọc."}
            </p>
            <p className="text-xs text-[var(--muted-foreground)]">
              {isEn
                ? "Members can apply for Artist verification from their Account page."
                : "Thành viên vẽ fanart có thể gửi đơn xác minh Họa sĩ ngay tại trang Tài khoản."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {items.map((artist) => (
              <div
                key={artist.username}
                className="flex flex-col justify-between rounded-2xl border border-[var(--border-strong)] bg-[var(--card)] p-5 shadow-[0_14px_34px_-24px_rgba(20,52,84,0.18)] transition hover:border-[#93b7d6]"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--primary)] font-serif-editorial text-xl font-semibold uppercase text-[var(--primary-foreground)]">
                        {(artist.displayName || artist.username).slice(0, 1)}
                      </span>
                      <div className="min-w-0">
                        <Link
                          to={`/artist/${encodeURIComponent(artist.username)}`}
                          className="block truncate font-serif-editorial text-xl font-semibold hover:text-[var(--primary)]"
                        >
                          {artist.displayName || artist.username}
                        </Link>
                        <div className="font-mono-code truncate text-[11px] text-[var(--muted-foreground)]">
                          @{artist.username}
                        </div>
                      </div>
                    </div>

                    {artist.commissionStatus === "open" && (
                      <Badge variant="gold" className="shrink-0 text-[10px]">
                        {isEn ? "Commissions Open" : "Mở Commission"}
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <RoleBadge
                      role={artist.role}
                      isArtist={artist.isArtist}
                      verified={artist.verified}
                      compact
                    />
                  </div>

                  <p className="line-clamp-2 min-h-[2.2rem] text-xs leading-relaxed text-[var(--muted-foreground)]">
                    {artist.bio ||
                      (isEn
                        ? "Verified artist contributing illustrations to Project Hải Cẩu."
                        : "Họa sĩ đóng góp tác phẩm minh họa & fanart tại Project Hải Cẩu.")}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-3 text-xs">
                  <div className="flex items-center gap-3 font-mono-code text-[11px] text-[var(--muted-foreground)]">
                    <span className="inline-flex items-center gap-1">
                      <ImageIcon className="h-3.5 w-3.5 text-[var(--primary)]" />
                      {artist.artworkCount}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Heart className="h-3.5 w-3.5 text-[var(--primary)]" />
                      {artist.totalLikes}
                    </span>
                    {artist.verified && <BadgeCheck className="h-3.5 w-3.5 text-[var(--primary)]" />}
                  </div>

                  <div className="flex items-center gap-2">
                    {artist.socialUrl && isHttpUrl(artist.socialUrl) && (
                      <a
                        href={artist.socialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-[var(--muted-foreground)] hover:text-[var(--primary)] hover:underline"
                      >
                        {isEn ? "Links ↗" : "MXH ↗"}
                      </a>
                    )}
                    <Link
                      to={`/artist/${encodeURIComponent(artist.username)}`}
                      className="inline-flex items-center gap-0.5 text-xs font-medium text-[var(--primary)] hover:underline"
                    >
                      {isEn ? "Portfolio" : "Xem tranh"}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
