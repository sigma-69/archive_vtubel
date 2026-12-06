import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, BadgeCheck, Heart, Image as ImageIcon, Palette } from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { CommissionBadge } from "@/components/CommissionBadge";
import { EmptyState } from "@/components/EmptyState";
import { FilterBar, FilterPill, SearchInput } from "@/components/FilterBar";
import { PageHeader, PageShell } from "@/components/PageShell";
import { RoleBadge } from "@/components/RoleBadge";
import { UserAvatar } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Alert } from "@/components/ui/input";
import { useI18n } from "@/i18n/I18nContext";
import { api, ApiRequestError, type PublicArtist } from "@/lib/api";
import { isHttpUrl } from "@/lib/artwork";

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
    const timer = window.setTimeout(() => setQuery(searchDraft.trim()), 240);
    return () => window.clearTimeout(timer);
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
    <PageShell>
      <PageHeader
        title={isEn ? "Featured artists & contributors" : "Họa sĩ đồng hành cùng Project"}
        description={
          isEn
            ? "Browse approved artists contributing illustrations to the archive."
            : "Khám phá các họa sĩ cộng đồng đang đóng góp tác phẩm cho phòng tranh."
        }
        className="mb-6"
        actions={
          <>
            {user && !isArtist && (
              <Button asChild size="sm" variant="outline">
                <Link to="/account?tab=requests&type=artist_upgrade">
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
          </>
        }
      />

      <FilterBar className="flex flex-col gap-3 space-y-0 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: isEn ? "All Artists" : "Tất cả Họa sĩ" },
              { id: "verified", label: isEn ? "Verified ✓" : "Có Tích xanh ✓" },
              { id: "commissions", label: isEn ? "Commissions Open" : "Đang mở Commission" },
            ] as const
          ).map((opt) => (
            <FilterPill
              key={opt.id}
              active={filter === opt.id}
              onClick={() => setFilter(opt.id)}
            >
              {opt.label}
            </FilterPill>
          ))}
        </div>

        <SearchInput
          value={searchDraft}
          onChange={setSearchDraft}
          onClear={() => setQuery("")}
          placeholder={isEn ? "Search by name or @handle…" : "Tìm tên họa sĩ hoặc @username…"}
          clearAriaLabel={isEn ? "Clear search" : "Xóa tìm kiếm"}
          className="w-full md:w-72"
        />
      </FilterBar>

      {error && <Alert className="mb-6">{error}</Alert>}

      {loading ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((k) => (
            <div
              key={k}
              className="h-48 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--card)]"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Palette className="h-5 w-5" />}
          title={isEn ? "No matching artists found" : "Chưa có họa sĩ nào khớp bộ lọc"}
          description={
            isEn
              ? "Try clearing the filter, or apply as an Artist from your Account page."
              : "Thử xóa bộ lọc hiện tại, hoặc gửi đơn đăng ký Họa sĩ ngay tại trang Tài khoản."
          }
          action={
            (filter !== "all" || query) && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setFilter("all");
                  setSearchDraft("");
                  setQuery("");
                }}
              >
                {isEn ? "Reset filters" : "Xóa bộ lọc"}
              </Button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {items.map((artist) => (
            <Card
              key={artist.username}
              className="flex flex-col justify-between transition-colors hover:border-[#93b7d6]"
            >
              <CardContent className="space-y-3 pt-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <UserAvatar
                      name={artist.displayName || artist.username}
                      avatarUrl={artist.avatarUrl}
                      className="h-11 w-11 text-base ring-2 ring-white"
                    />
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

                  {artist.commissionStatus === "open" && <CommissionBadge compact />}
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
                      ? "Artist contributing illustrations to Project Hải Cẩu."
                      : "Họa sĩ đóng góp tác phẩm minh họa & fanart tại Project Hải Cẩu.")}
                </p>
              </CardContent>

              <CardFooter className="py-3 text-xs">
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

                <div className="flex items-center gap-2.5">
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
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </PageShell>
  );
}
