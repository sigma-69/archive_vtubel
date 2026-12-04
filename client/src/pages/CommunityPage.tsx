import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  Camera,
  CheckCircle2,
  Clock,
  Heart,
  ImagePlus,
  Lightbulb,
  Mail,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { RoleBadge } from "@/components/RoleBadge";
import { SiteHeader } from "@/components/SiteHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { GooeyBlurText } from "@/components/ui/GooeyBlurText";
import { Alert, FieldError, Input, Label, Textarea } from "@/components/ui/input";
import { useI18n } from "@/i18n/I18nContext";
import {
  api,
  ApiRequestError,
  type ApiCommunityPost,
  type CommunityCardTone,
  type CommunityPage as CommunityPageRes,
  type CommunityPostType,
  type PublicSiteSettings,
} from "@/lib/api";
import { formatDate } from "@/lib/artwork";
import { cn } from "@/lib/utils";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const DEFAULT_MAX_MB = 12;

const TONE_STYLES: Record<CommunityCardTone, { card: string; strip: string; dot: string }> = {
  glacier: {
    card: "border-[#b8d4ec] bg-gradient-to-br from-[#f8fcff] via-[#f2f8fe] to-[#eaf3fc]",
    strip: "bg-[#dcebf8] text-[#184f7c]",
    dot: "bg-[#6fa4d0]",
  },
  gold: {
    card: "border-[#e2d3a6] bg-gradient-to-br from-[#fffdf7] via-[#fbf6e7] to-[#f6efd9]",
    strip: "bg-[#f3e7c2] text-[#6d5310]",
    dot: "bg-[#d6b65b]",
  },
  snow: {
    card: "border-[var(--border-strong)] bg-[var(--card)]",
    strip: "bg-[var(--surface-paper)] text-[var(--muted-foreground)]",
    dot: "bg-[#9eb7cd]",
  },
};

export function CommunityPage() {
  const { user, isSuperAdmin, isMod, isVerified, isStaff } = useAuth();
  const { locale } = useI18n();
  const isEn = locale === "en";
  const [publicSettings, setPublicSettings] = useState<PublicSiteSettings | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api
      .get<PublicSiteSettings>("/api/settings/public", controller.signal)
      .then(setPublicSettings)
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const maxUploadMb = publicSettings?.maxUploadMb ?? DEFAULT_MAX_MB;
  const maxBytes = maxUploadMb * 1024 * 1024;
  const communityPaused = Boolean(publicSettings && !publicSettings.communityEnabled && !isSuperAdmin);

  const [viewMode, setViewMode] = useState<"public" | "mine">("public");
  const [typeFilter, setTypeFilter] = useState<"all" | CommunityPostType>("all");
  const [sort, setSort] = useState<"newest" | "popular">("newest");
  const [searchDraft, setSearchDraft] = useState("");
  const [activeQuery, setActiveQuery] = useState("");

  const [items, setItems] = useState<ApiCommunityPost[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [likingId, setLikingId] = useState<string | null>(null);
  const [likeHint, setLikeHint] = useState<string | null>(null);
  const [busyDeleteId, setBusyDeleteId] = useState<string | null>(null);
  const [lightboxPost, setLightboxPost] = useState<ApiCommunityPost | null>(null);

  const [composerOpen, setComposerOpen] = useState(false);
  const [postType, setPostType] = useState<CommunityPostType>("letter");
  const [cardTone, setCardTone] = useState<CommunityCardTone>("glacier");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formFields, setFormFields] = useState<Record<string, string>>({});
  const [justPosted, setJustPosted] = useState<ApiCommunityPost | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setActiveQuery(searchDraft.trim()), 240);
    return () => window.clearTimeout(t);
  }, [searchDraft]);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const fetchPosts = useCallback(
    async (cursor?: string, signal?: AbortSignal) => {
      const params = new URLSearchParams({ limit: "24" });
      if (typeFilter !== "all") params.set("type", typeFilter);
      if (viewMode === "public") {
        if (activeQuery) params.set("q", activeQuery);
        if (sort === "popular") params.set("sort", "popular");
      }
      if (cursor) params.set("cursor", cursor);
      const endpoint = viewMode === "mine" ? "/api/community/me" : "/api/community/posts";
      return api.get<CommunityPageRes>(`${endpoint}?${params.toString()}`, signal);
    },
    [viewMode, typeFilter, activeQuery, sort]
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetchPosts(undefined, controller.signal)
      .then((res) => {
        setItems(res.items);
        setNextCursor(res.nextCursor);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(
          err instanceof ApiRequestError
            ? err.message
            : isEn
              ? "Could not load community posts."
              : "Không tải được bảng tin cộng đồng."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [fetchPosts, isEn]);

  async function onLoadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchPosts(nextCursor);
      setItems((prev) => [...prev, ...res.items]);
      setNextCursor(res.nextCursor);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Error loading more posts.");
    } finally {
      setLoadingMore(false);
    }
  }

  function handleSelectFile(candidate: File | null | undefined) {
    if (!candidate) return;
    setFormError(null);
    if (!ALLOWED_TYPES.has(candidate.type)) {
      setFormError(isEn ? "Only JPG, PNG, or WebP images are allowed." : "Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.");
      return;
    }
    if (candidate.size > maxBytes) {
      setFormError(
        isEn
          ? `Image exceeds ${maxUploadMb} MB limit. Please compress or resize it before uploading.`
          : `Ảnh vượt quá dung lượng tối đa ${maxUploadMb} MB. Hãy nén nhẹ ảnh rồi thử lại.`
      );
      return;
    }
    setFile(candidate);
  }

  async function onCreatePost(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setFormError(null);
    setFormFields({});
    setJustPosted(null);

    try {
      let res: { item: ApiCommunityPost };
      if (file) {
        const form = new FormData();
        form.append("type", postType);
        form.append("title", title.trim());
        form.append("body", body.trim());
        form.append("cardTone", cardTone);
        form.append("image", file);
        res = await api.upload<{ item: ApiCommunityPost }>("/api/community/posts", form);
      } else {
        res = await api.post<{ item: ApiCommunityPost }>("/api/community/posts", {
          type: postType,
          title: title.trim(),
          body: body.trim(),
          cardTone,
        });
      }

      setJustPosted(res.item);
      setTitle("");
      setBody("");
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      setComposerOpen(false);

      if (res.item.status === "approved" || viewMode === "mine") {
        setItems((prev) => [res.item, ...prev]);
      }
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setFormFields(err.fields);
        setFormError(Object.keys(err.fields).length ? null : err.message);
      } else {
        setFormError(isEn ? "Could not publish post." : "Không thể gửi bài viết.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function onToggleLike(post: ApiCommunityPost) {
    if (!user) {
      setLikeHint(
        isEn
          ? "Sign in to send hearts to community postcards."
          : "Hãy đăng nhập để thả tim cho các bài viết cộng đồng."
      );
      return;
    }
    if (post.status && post.status !== "approved") return;
    if (likingId === post.id) return;

    setLikeHint(null);
    setLikingId(post.id);
    const nextLiked = !post.liked;

    setItems((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? { ...p, liked: nextLiked, likeCount: Math.max(0, p.likeCount + (nextLiked ? 1 : -1)) }
          : p
      )
    );

    try {
      const res = nextLiked
        ? await api.post<{ liked: boolean; likeCount: number }>(`/api/community/posts/${post.id}/like`, {})
        : await api.del<{ liked: boolean; likeCount: number }>(`/api/community/posts/${post.id}/like`);
      setItems((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, liked: res.liked, likeCount: res.likeCount } : p))
      );
    } catch {
      setItems((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? { ...p, liked: !nextLiked, likeCount: Math.max(0, p.likeCount + (nextLiked ? -1 : 1)) }
            : p
        )
      );
    } finally {
      setLikingId(null);
    }
  }

  async function onDeletePost(post: ApiCommunityPost) {
    const ok = window.confirm(
      isEn ? `Delete "${post.title}"? This cannot be undone.` : `Xóa bài viết "${post.title}"?`
    );
    if (!ok) return;
    setBusyDeleteId(post.id);
    try {
      await api.del(`/api/community/posts/${post.id}`);
      setItems((prev) => prev.filter((p) => p.id !== post.id));
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Could not delete post.");
    } finally {
      setBusyDeleteId(null);
    }
  }

  const typeMeta: Record<CommunityPostType, { label: string; icon: typeof Mail }> = {
    letter: { label: isEn ? "VTubel Guestbook" : "Lưu bút VTubel", icon: Mail },
    moment: { label: isEn ? "Offline & Goods" : "Check-in & Goods", icon: Camera },
    prompt: { label: isEn ? "Art Prompt" : "Gợi ý vẽ", icon: Lightbulb },
  };

  const canAutoApprove = isVerified || isStaff;

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <SiteHeader />

      <main className="mx-auto max-w-6xl px-6 py-8 sm:px-10 sm:py-10">
        <div className="mb-6 flex flex-col justify-between gap-4 border-b border-[var(--border)] pb-6 sm:flex-row sm:items-end">
          <div className="w-full max-w-xl space-y-1">
            <GooeyBlurText
              as="div"
              text={isEn ? "COMMUNITY POSTCARD WALL · MEMBER SPACE" : "GÓC CỘNG ĐỒNG · KHÔNG GIAN THÀNH VIÊN"}
              variant="ui"
              animateOnMount
              className="font-mono-code text-[11px] uppercase tracking-wider text-[var(--primary)]"
            />
            <GooeyBlurText
              as="h1"
              text={isEn ? "Guestbook, moments & prompts" : "Lưu bút, khoảnh khắc & gợi ý vẽ"}
              variant="display"
              animateOnMount
              delayOffsetMs={70}
              className="font-serif-editorial text-4xl font-semibold tracking-tight"
            />
            <GooeyBlurText
              as="p"
              text={
                isEn
                  ? "A dedicated member wall separate from the Artist Gallery — leave postcards for the VTubel, share offline merch photos, or suggest drawing themes."
                  : "Không gian riêng cho cộng đồng (tách biệt với Phòng Tranh Họa sĩ) — gửi bưu thiếp lưu bút tới VTubel, khoe ảnh Offline/Goods hoặc đề xuất ý tưởng vẽ."
              }
              variant="body"
              animateOnMount
              delayOffsetMs={130}
              className="min-h-[2.4rem] text-xs leading-relaxed text-[var(--muted-foreground)]"
            />
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {user && (
              <Button
                type="button"
                size="sm"
                variant={viewMode === "mine" ? "default" : "outline"}
                className="w-[118px] justify-center"
                onClick={() => setViewMode((m) => (m === "public" ? "mine" : "public"))}
              >
                <GooeyBlurText
                  text={
                    viewMode === "mine"
                      ? isEn
                        ? "Public Wall"
                        : "Tường chung"
                      : isEn
                        ? "My Posts"
                        : "Bài của tôi"
                  }
                  variant="ui"
                  align="center"
                />
              </Button>
            )}
            {user ? (
              <Button
                type="button"
                size="sm"
                className="w-[144px] justify-center"
                onClick={() => {
                  setComposerOpen((o) => !o);
                  setJustPosted(null);
                }}
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <GooeyBlurText
                  text={
                    composerOpen
                      ? isEn
                        ? "Close Editor"
                        : "Đóng khung viết"
                      : isEn
                        ? "Write Postcard"
                        : "Viết bài mới"
                  }
                  variant="ui"
                  align="center"
                />
              </Button>
            ) : (
              <Button asChild size="sm" className="w-[156px] justify-center">
                <Link to="/login?next=%2Fcommunity">
                  <Plus className="h-3.5 w-3.5 shrink-0" />
                  <GooeyBlurText
                    text={isEn ? "Sign in to Post" : "Đăng nhập để viết"}
                    variant="ui"
                    align="center"
                  />
                </Link>
              </Button>
            )}
          </div>
        </div>

        {justPosted && (
          <Alert tone="success" className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                {justPosted.status === "approved"
                  ? isEn
                    ? `Published "${justPosted.title}" live on the community wall.`
                    : `Đã đăng "${justPosted.title}" công khai ngay lập tức.`
                  : isEn
                    ? `Submitted "${justPosted.title}" — waiting for Moderator review.`
                    : `Đã gửi "${justPosted.title}" — đang chờ Kiểm duyệt viên (Mod) duyệt.`}
              </span>
            </div>
            {justPosted.status === "pending" && (
              <button
                type="button"
                onClick={() => setViewMode("mine")}
                className="cursor-pointer font-medium underline"
              >
                {isEn ? "View my posts" : "Xem bài của tôi"}
              </button>
            )}
          </Alert>
        )}

        {composerOpen && user && (
          <form
            onSubmit={onCreatePost}
            className="mb-6 rounded-2xl border border-[var(--border-strong)] bg-[var(--card)] p-5 shadow-[0_18px_40px_-24px_rgba(24,62,98,0.2)] sm:p-6 space-y-4"
            noValidate
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[var(--primary)]" />
                <h2 className="font-serif-editorial text-2xl font-semibold">
                  {isEn ? "New Community Postcard" : "Viết bưu thiếp cộng đồng mới"}
                </h2>
              </div>
              <span className="text-[11px] text-[var(--muted-foreground)]">
                {canAutoApprove
                  ? isEn
                    ? "Verified / Staff: auto-approved immediately"
                    : "Tích xanh ✓ / Quản lý: tự động duyệt hiển thị ngay"
                  : isEn
                    ? "Reviewed by a Moderator before appearing publicly"
                    : "Bài viết sẽ qua Kiểm duyệt viên (Mod) duyệt trước khi hiển thị"}
              </span>
            </div>

            {formError && <Alert>{formError}</Alert>}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label>{isEn ? "Post category" : "Chuyên mục bài viết"}</Label>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                  {(["letter", "moment", "prompt"] as const).map((tp) => {
                    const Icon = typeMeta[tp].icon;
                    const active = postType === tp;
                    return (
                      <button
                        key={tp}
                        type="button"
                        onClick={() => setPostType(tp)}
                        className={cn(
                          "flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-[11px] font-medium transition",
                          active
                            ? "border-[var(--primary)] bg-[#e4f1fb] text-[var(--primary)]"
                            : "border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                        )}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{typeMeta[tp].label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <Label>{isEn ? "Postcard paper tone" : "Tông giấy bưu thiếp"}</Label>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: "glacier", label: isEn ? "Glacier Blue" : "Xanh băng" },
                      { id: "gold", label: isEn ? "Warm Cream" : "Kem vàng" },
                      { id: "snow", label: isEn ? "Cotton Snow" : "Tuyết trắng" },
                    ] as const
                  ).map((tone) => (
                    <button
                      key={tone.id}
                      type="button"
                      onClick={() => setCardTone(tone.id)}
                      className={cn(
                        "flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-[11px] font-medium transition",
                        cardTone === tone.id
                          ? "border-[var(--primary)] bg-white text-[var(--foreground)] shadow-2xs"
                          : "border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)]"
                      )}
                    >
                      <span className={cn("h-2.5 w-2.5 rounded-full", TONE_STYLES[tone.id].dot)} />
                      <span>{tone.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <Label htmlFor="comm-title">{isEn ? "Title *" : "Tiêu đề *"}</Label>
              <Input
                id="comm-title"
                required
                maxLength={90}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  postType === "letter"
                    ? isEn
                      ? "Happy anniversary to the cozy seal crew!"
                      : "Chúc mừng kỷ niệm cùng gia đình Hải Cẩu!"
                    : postType === "moment"
                      ? isEn
                        ? "Offline event standee & postcard haul"
                        : "Check-in standee & bộ bưu thiếp Offline"
                      : isEn
                        ? "Idea: Cozy rainy-night cafe seal illustration"
                        : "Ý tưởng: Hải cẩu trú mưa bên tiệm cà phê đêm"
                }
                aria-invalid={Boolean(formFields.title)}
              />
              <FieldError message={formFields.title} />
            </div>

            <div>
              <Label htmlFor="comm-body">{isEn ? "Message *" : "Nội dung *"}</Label>
              <Textarea
                id="comm-body"
                required
                rows={4}
                maxLength={600}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={
                  isEn
                    ? "Write your note, event memory, or drawing suggestion (max 600 characters)…"
                    : "Viết lời nhắn gửi VTubel, chia sẻ kỷ niệm buổi Offline hoặc mô tả gợi ý vẽ (tối đa 600 ký tự)…"
                }
                aria-invalid={Boolean(formFields.body)}
              />
              <FieldError message={formFields.body} />
            </div>

            <div>
              <Label>
                {isEn
                  ? `Optional photo (JPG/PNG/WebP · max ${maxUploadMb} MB, EXIF stripped)`
                  : `Ảnh đính kèm tùy chọn (JPG/PNG/WebP · tối đa ${maxUploadMb} MB, tự xóa EXIF)`}
              </Label>
              <div className="mt-1.5 flex flex-wrap items-center gap-3">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => handleSelectFile(e.target.files?.[0])}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => fileRef.current?.click()}
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  {file ? (isEn ? "Change photo" : "Đổi ảnh") : isEn ? "Attach photo" : "Đính kèm ảnh"}
                </Button>
                {previewUrl && file && (
                  <div className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-paper)] p-1.5 pr-2.5 text-xs">
                    <img src={previewUrl} alt="" className="h-10 w-10 rounded object-cover" />
                    <span className="max-w-44 truncate text-[var(--foreground)]">{file.name}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setFile(null);
                        if (fileRef.current) fileRef.current.value = "";
                      }}
                      className="cursor-pointer text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {communityPaused && (
              <Alert>
                {isEn
                  ? "Community posting is temporarily paused by the System Admin. Please try again later."
                  : "Quản trị hệ thống đang tạm đóng đăng bài cộng đồng mới. Vui lòng quay lại sau."}
              </Alert>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="font-mono-code text-[10.5px] text-[var(--muted-foreground)]">
                {isEn
                  ? `Limit: ${publicSettings?.uploadsPerHour ?? 20} posts/hr · max ${publicSettings?.maxPendingPerUser ?? 30} pending`
                  : `Giới hạn: tối đa ${publicSettings?.uploadsPerHour ?? 20} bài/giờ · tối đa ${publicSettings?.maxPendingPerUser ?? 30} bài chờ duyệt`}
              </span>
              <div className="flex items-center gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setComposerOpen(false)}>
                  {isEn ? "Cancel" : "Hủy"}
                </Button>
                <Button type="submit" size="sm" disabled={communityPaused || submitting}>
                  {submitting
                    ? isEn
                      ? "Publishing…"
                      : "Đang gửi…"
                    : isEn
                      ? "Publish Postcard"
                      : "Gửi bài viết"}
                </Button>
              </div>
            </div>
          </form>
        )}

        <div className="mb-6 flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)]/75 p-4 backdrop-blur-xs md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: isEn ? "All" : "Tất cả" },
                { id: "letter", label: typeMeta.letter.label },
                { id: "moment", label: typeMeta.moment.label },
                { id: "prompt", label: typeMeta.prompt.label },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTypeFilter(f.id)}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition",
                  typeFilter === f.id
                    ? "border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]"
                    : "border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                )}
              >
                {f.label}
              </button>
            ))}
          </div>

          {viewMode === "public" && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted-foreground)]" />
                <Input
                  type="search"
                  value={searchDraft}
                  onChange={(e) => setSearchDraft(e.target.value)}
                  placeholder={isEn ? "Search postcards…" : "Tìm kiếm bưu thiếp…"}
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <Button
                type="button"
                size="sm"
                variant={sort === "newest" ? "default" : "outline"}
                className="w-[96px] justify-center"
                onClick={() => setSort("newest")}
              >
                <Clock className="h-3.5 w-3.5 shrink-0" />
                {isEn ? "Newest" : "Mới nhất"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={sort === "popular" ? "default" : "outline"}
                className="w-[122px] justify-center"
                onClick={() => setSort("popular")}
              >
                <Heart className="h-3.5 w-3.5 shrink-0" />
                {isEn ? "Most Liked" : "Nhiều tim"}
              </Button>
            </div>
          )}
        </div>

        {likeHint && (
          <Alert tone="info" className="mb-5 flex items-center justify-between gap-2">
            <span>{likeHint}</span>
            <Link to="/login?next=%2Fcommunity" className="font-medium underline">
              {isEn ? "Sign in →" : "Đăng nhập ngay →"}
            </Link>
          </Alert>
        )}

        {error && <Alert className="mb-5">{error}</Alert>}

        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((k) => (
              <div
                key={k}
                className="h-56 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--card)]"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--card)] px-6 py-16 text-center space-y-3">
            <p className="font-serif-editorial text-2xl">
              {viewMode === "mine"
                ? isEn
                  ? "You haven't posted any community postcards yet."
                  : "Bạn chưa đăng bài viết cộng đồng nào."
                : isEn
                  ? "No postcards here yet."
                  : "Chưa có bưu thiếp nào trong mục này."}
            </p>
            <p className="mx-auto max-w-md text-xs text-[var(--muted-foreground)]">
              {isEn
                ? "Be the first to leave a guestbook note, share an offline memory, or propose a fanart prompt!"
                : "Hãy là người đầu tiên gửi lời chúc lưu bút, chia sẻ ảnh Offline/Goods hoặc đề xuất ý tưởng vẽ cho các họa sĩ nhé!"}
            </p>
            {user && (
              <Button type="button" size="sm" onClick={() => setComposerOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                {isEn ? "Write the first postcard" : "Viết bài viết đầu tiên"}
              </Button>
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {items.map((post) => {
                const tone = TONE_STYLES[post.cardTone] ?? TONE_STYLES.glacier;
                const meta = typeMeta[post.type];
                const TypeIcon = meta.icon;
                const canDelete =
                  Boolean(user && (user.username === post.author.username || isMod));
                const authorIsArtist =
                  post.author.isArtist || post.author.role === "superadmin";

                return (
                  <article
                    key={post.id}
                    className={cn(
                      "flex flex-col justify-between rounded-2xl border p-5 shadow-[0_14px_34px_-24px_rgba(20,52,84,0.22)] transition-shadow hover:shadow-[0_18px_40px_-20px_rgba(20,52,84,0.28)]",
                      tone.card
                    )}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono-code text-[10px] font-medium uppercase tracking-wider",
                            tone.strip
                          )}
                        >
                          <TypeIcon className="h-3 w-3" />
                          {meta.label}
                        </span>
                        {post.status && post.status !== "approved" && (
                          <Badge variant={post.status === "pending" ? "gold" : "outline"}>
                            {post.status === "pending"
                              ? isEn
                                ? "Pending"
                                : "Chờ duyệt"
                              : isEn
                                ? "Rejected"
                                : "Từ chối"}
                          </Badge>
                        )}
                      </div>

                      <h2 className="font-serif-editorial text-2xl font-semibold leading-snug text-[var(--foreground)]">
                        {post.title}
                      </h2>

                      <p className="whitespace-pre-line text-xs leading-relaxed text-[var(--foreground)]/85">
                        {post.body}
                      </p>

                      {post.hasImage && post.thumbUrl && (
                        <button
                          type="button"
                          onClick={() => setLightboxPost(post)}
                          className="block w-full cursor-pointer overflow-hidden rounded-xl border border-white/80 bg-[var(--secondary)]"
                        >
                          <img
                            src={post.thumbUrl}
                            alt={post.title}
                            className="max-h-56 w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                            loading="lazy"
                          />
                        </button>
                      )}

                      {post.status === "rejected" && post.rejectReason && (
                        <div className="rounded-lg border border-[#e3baba] bg-[#fdf3f3] px-3 py-2 text-[11px] text-[#8d2c2c]">
                          <strong>{isEn ? "Reason:" : "Lý do:"}</strong> {post.rejectReason}
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border)]/80 pt-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {authorIsArtist ? (
                            <Link
                              to={`/artist/${encodeURIComponent(post.author.username)}`}
                              className="truncate text-xs font-semibold text-[var(--primary)] hover:underline"
                            >
                              {post.author.displayName || `@${post.author.username}`}
                            </Link>
                          ) : (
                            <span className="truncate text-xs font-semibold text-[var(--foreground)]">
                              {post.author.displayName || `@${post.author.username}`}
                            </span>
                          )}
                          <RoleBadge
                            role={post.author.role}
                            isArtist={post.author.isArtist}
                            verified={post.author.verified}
                            compact
                          />
                        </div>
                        <div className="font-mono-code text-[10px] text-[var(--muted-foreground)]">
                          @{post.author.username} · {formatDate(post.createdAt, locale)}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {(!post.status || post.status === "approved") && (
                          <button
                            type="button"
                            disabled={likingId === post.id}
                            onClick={() => onToggleLike(post)}
                            className={cn(
                              "inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 font-mono-code text-[11px] transition",
                              post.liked
                                ? "border-[#8fbce2] bg-[#e4f1fc] text-[#1d5b8c]"
                                : "border-[var(--border)] bg-white/80 text-[var(--muted-foreground)] hover:text-[#1d5b8c]"
                            )}
                          >
                            <Heart
                              className={cn("h-3 w-3", post.liked && "fill-[#2c75b2] text-[#2c75b2]")}
                            />
                            {post.likeCount}
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            disabled={busyDeleteId === post.id}
                            onClick={() => onDeletePost(post)}
                            aria-label={isEn ? "Delete post" : "Xóa bài viết"}
                            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#9b3838] hover:bg-[#fbeeee]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {nextCursor && (
              <div className="mt-8 flex justify-center">
                <Button variant="outline" onClick={onLoadMore} disabled={loadingMore}>
                  {loadingMore
                    ? isEn
                      ? "Loading…"
                      : "Đang tải…"
                    : isEn
                      ? "Load more postcards"
                      : "Tải thêm bưu thiếp"}
                </Button>
              </div>
            )}
          </>
        )}
      </main>

      <Dialog open={Boolean(lightboxPost)} onOpenChange={(o) => !o && setLightboxPost(null)}>
        <DialogContent className="max-w-3xl p-4">
          {lightboxPost?.imageUrl && (
            <div className="space-y-3">
              <DialogTitle className="font-serif-editorial text-2xl">{lightboxPost.title}</DialogTitle>
              <DialogDescription className="text-xs text-[var(--muted-foreground)]">
                @{lightboxPost.author.username} · {formatDate(lightboxPost.createdAt, locale)}
              </DialogDescription>
              <img
                src={lightboxPost.imageUrl}
                alt={lightboxPost.title}
                className="max-h-[70vh] w-full rounded-xl bg-[var(--surface-paper)] object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
