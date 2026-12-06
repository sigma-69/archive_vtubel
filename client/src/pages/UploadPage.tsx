import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  CheckCircle2,
  Globe,
  ImagePlus,
  Mail,
  Palette,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { PageHeader, PageShell } from "@/components/PageShell";
import { RoleBadge } from "@/components/RoleBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, FieldError, Input, Label, Textarea } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getSiteContent, SUGGESTED_TAGS, type MemoryAlbumId } from "@/config/siteConfig";
import { useI18n } from "@/i18n/I18nContext";
import { api, ApiRequestError, type ApiArtwork, type PublicSiteSettings } from "@/lib/api";
import { cn } from "@/lib/utils";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const DEFAULT_MAX_MB = 20;

export function UploadPage() {
  const { user, isSuperAdmin, canUploadArtwork, isVerified, isMod } = useAuth();
  const { locale, t } = useI18n();
  const isEn = locale === "en";
  const content = useMemo(() => getSiteContent(locale), [locale]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<"fanart" | "vtubel">("fanart");
  const [album, setAlbum] = useState<MemoryAlbumId>("");
  const [tagsText, setTagsText] = useState("");
  const [creditHandle, setCreditHandle] = useState("");
  const [creditUrl, setCreditUrl] = useState("");
  const [description, setDescription] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [uploaded, setUploaded] = useState<ApiArtwork | null>(null);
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
  const uploadsPaused = Boolean(publicSettings && !publicSettings.uploadsEnabled && !isSuperAdmin);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const parsedTags = useMemo(
    () =>
      tagsText
        .split(",")
        .map((s) => s.trim().replace(/^#+/, "").toLowerCase())
        .filter(Boolean),
    [tagsText]
  );

  function acceptFile(candidate: File | null | undefined) {
    if (!candidate) return;
    setError(null);
    setUploaded(null);
    if (!ALLOWED_TYPES.has(candidate.type)) {
      setError(t.upload.errType);
      toast.error(t.upload.errType);
      return;
    }
    if (candidate.size > maxBytes) {
      const msg = isEn
        ? `Image exceeds the ${maxUploadMb} MB limit. Please compress or resize it before uploading.`
        : `Ảnh vượt quá dung lượng tối đa ${maxUploadMb} MB. Hãy nén nhẹ ảnh hoặc giảm kích thước rồi tải lại.`;
      setError(msg);
      toast.error(msg);
      return;
    }
    setFile(candidate);
  }

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) =>
        i.type.startsWith("image/")
      );
      if (item) {
        const pasted = item.getAsFile();
        if (pasted) acceptFile(pasted);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    acceptFile(e.dataTransfer.files?.[0]);
  }

  function resetDraft() {
    setFile(null);
    setTitle("");
    setCategory("fanart");
    setAlbum("");
    setTagsText("");
    setCreditHandle("");
    setCreditUrl("");
    setDescription("");
    setError(null);
    setFields({});
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  const hasDraft = Boolean(
    file ||
      title.trim() ||
      album ||
      tagsText.trim() ||
      creditHandle.trim() ||
      creditUrl.trim() ||
      description.trim()
  );

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!file) {
      setError(t.upload.errNoFile);
      toast.error(t.upload.errNoFile);
      return;
    }

    setBusy(true);
    setError(null);
    setFields({});
    try {
      const form = new FormData();
      form.append("image", file);
      form.append("title", title.trim());
      form.append("category", isSuperAdmin ? category : "fanart");
      if (album) form.append("album", album);
      if (tagsText.trim()) form.append("tags", tagsText.trim());
      form.append("creditHandle", creditHandle.trim());
      form.append("creditUrl", creditUrl.trim());
      form.append("description", description.trim());

      const res = await api.upload<{ item: ApiArtwork }>("/api/artworks", form);
      setUploaded(res.item);
      resetDraft();
      toast.success(
        res.item.status === "approved"
          ? isEn
            ? `Published "${res.item.title}" to the Gallery.`
            : `Đã đăng "${res.item.title}" công khai lên Phòng Tranh.`
          : isEn
            ? `Submitted "${res.item.title}" for Moderator review.`
            : `Đã gửi "${res.item.title}" chờ Kiểm duyệt viên duyệt.`
      );
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setFields(err.fields);
        const msg = Object.keys(err.fields).length ? null : err.message;
        setError(msg);
        if (msg) toast.error(msg);
      } else {
        setError(t.upload.errUpload);
        toast.error(t.upload.errUpload);
      }
    } finally {
      setBusy(false);
    }
  }

  const autoApproves = isSuperAdmin || isMod || (canUploadArtwork && isVerified);

  if (!canUploadArtwork) {
    return (
      <PageShell mainClassName="py-16">
        <Card className="mx-auto max-w-2xl">
          <CardContent className="space-y-5 px-8 py-10 text-center">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[#e6f2fc] text-[var(--primary)]">
              <Palette className="h-5 w-5" />
            </div>
            <div className="space-y-2.5">
              {user && (
                <div className="flex justify-center">
                  <RoleBadge role={user.role} isArtist={user.isArtist} verified={user.verified} />
                </div>
              )}
              <h1 className="font-serif-editorial text-3xl font-semibold text-[var(--foreground)]">
                {isEn ? "Gallery uploads are for Artists" : "Phòng Tranh dành riêng cho Họa sĩ"}
              </h1>
              <p className="mx-auto max-w-md text-xs leading-relaxed text-[var(--muted-foreground)]">
                {isEn
                  ? "To keep the official Artbook curated and authentic, only accounts with the Artist capability may submit illustrations here. You can still post letters or memories in Community, or apply as an Artist."
                  : "Để giữ Phòng Tranh chính thức đúng chất lượng, chỉ tài khoản đã bật quyền Họa sĩ mới được đăng tranh tại đây. Bạn vẫn có thể đăng Lưu bút, ảnh kỷ niệm ở Góc Cộng Đồng — hoặc gửi đơn đăng ký Họa sĩ."}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <Button asChild size="sm">
                <Link to="/community">
                  <Mail className="h-3.5 w-3.5" />
                  {isEn ? "Post in Community" : "Đăng bài ở Góc Cộng Đồng"}
                </Link>
              </Button>
              {user && (
                <Button asChild size="sm" variant="outline">
                  <Link to="/account?tab=requests&type=artist_upgrade">
                    <Palette className="h-3.5 w-3.5" />
                    {isEn ? "Apply as Artist" : "Đăng ký bật quyền Họa sĩ"}
                  </Link>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <PageHeader
        title={t.upload.title}
        description={
          autoApproves
            ? isEn
              ? "Verified & Staff submissions publish straight to the Gallery."
              : "Tác phẩm từ tài khoản Tích xanh ✓ và Quản lý sẽ hiển thị công khai ngay sau khi gửi."
            : t.upload.userNote
        }
        actions={
          <Button asChild variant="outline" size="sm">
            <Link to="/me">{t.upload.myArtworksBtn}</Link>
          </Button>
        }
      />

      {uploaded && (
        <Alert tone="success" className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              {t.upload.uploadedPrefix} <strong>{uploaded.title}</strong> (
              {uploaded.status === "approved"
                ? t.upload.statusApproved
                : t.upload.statusPending}
              ).
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <Link to="/me" className="font-medium underline">
              {t.upload.goToMyArtworks}
            </Link>
            {uploaded.status === "approved" && (
              <Link to={`/art/${uploaded.id}`} className="font-medium underline">
                {t.upload.openArtPage}
              </Link>
            )}
          </div>
        </Alert>
      )}

      {uploadsPaused && (
        <Alert className="mb-6">
          {isEn
            ? "Artwork uploads are temporarily paused by the System Admin. Please try again later."
            : "Quản trị hệ thống đang tạm đóng chức năng đăng tranh mới. Vui lòng quay lại sau."}
        </Alert>
      )}

      {error && <Alert className="mb-6">{error}</Alert>}

      <form
        onSubmit={onSubmit}
        className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]"
        noValidate
      >
        {/* Left Sticky Artwork Canvas */}
        <div className="lg:sticky lg:top-20">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
              <div className="space-y-1">
                <CardTitle>{t.upload.fileLabel}</CardTitle>
                <CardDescription>
                  {isEn
                    ? `JPG, PNG, or WebP up to ${maxUploadMb} MB.`
                    : `Định dạng JPG, PNG hoặc WebP · Tối đa ${maxUploadMb} MB.`}
                </CardDescription>
              </div>
              {file && (
                <Badge variant="outline" className="shrink-0 whitespace-nowrap font-mono-code text-[11px]">
                  {(file.size / (1024 * 1024)).toFixed(2)} MB
                </Badge>
              )}
            </CardHeader>

            <CardContent>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
                onClick={() => !file && fileInputRef.current?.click()}
                className={cn(
                  "relative flex min-h-[360px] flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed p-5 text-center transition-colors",
                  dragging
                    ? "border-[var(--primary)] bg-[#e8f3fc]"
                    : file
                      ? "border-[var(--border)] bg-[var(--surface-paper)]/70"
                      : "cursor-pointer border-[var(--border-strong)] bg-[var(--surface-paper)]/55 hover:border-[var(--primary)]/60 hover:bg-[var(--surface-paper)]"
                )}
              >
                {previewUrl && file ? (
                  <img
                    src={previewUrl}
                    alt={t.upload.previewAlt}
                    className="mx-auto max-h-[460px] w-full rounded-lg object-contain"
                  />
                ) : (
                  <div className="max-w-xs space-y-3 py-8">
                    <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[var(--secondary)] text-[var(--primary)]">
                      <ImagePlus className="h-5 w-5" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-[var(--foreground)]">
                        {t.upload.dropHint}
                      </p>
                      <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
                        {t.upload.dropSub}
                      </p>
                    </div>
                  </div>
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => acceptFile(e.target.files?.[0])}
                />
              </div>
            </CardContent>

            <CardFooter>
              {file ? (
                <>
                  <span className="min-w-0 truncate text-xs font-medium text-[var(--foreground)]">
                    {file.name}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-[#9b3838] hover:bg-[#fbeeee] hover:text-[#8a2f2f]"
                      onClick={() => {
                        setFile(null);
                        if (fileInputRef.current) fileInputRef.current.value = "";
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {isEn ? "Remove" : "Xóa ảnh"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {isEn ? "Replace" : "Đổi ảnh"}
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <span className="text-xs text-[var(--muted-foreground)]">
                    {isEn
                      ? "Tip: paste directly from clipboard with Ctrl + V."
                      : "Mẹo: có thể dán ảnh trực tiếp bằng Ctrl + V."}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    {isEn ? "Browse file" : "Chọn tệp ảnh"}
                  </Button>
                </>
              )}
            </CardFooter>
          </Card>
        </div>

        {/* Right Artwork Details Card */}
        <Card>
          <CardHeader>
            <CardTitle>{isEn ? "Artwork details" : "Thông tin tác phẩm"}</CardTitle>
            <CardDescription>
              {isEn
                ? "Title, attribution, and optional tags to help visitors discover your piece."
                : "Điền tiêu đề, nguồn họa sĩ và gắn thẻ để mọi người dễ tìm thấy tác phẩm."}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            {/* Title */}
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <Label htmlFor="art-title" className="mb-0">
                  {t.upload.titleLabel}
                </Label>
                <span className="font-mono-code text-[10.5px] text-[var(--muted-foreground)]">
                  {title.length}/80
                </span>
              </div>
              <Input
                id="art-title"
                required
                maxLength={80}
                placeholder={t.upload.titlePlaceholder}
                aria-invalid={!!fields.title}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <FieldError message={fields.title} />
            </div>

            {/* Category */}
            <div>
              <Label htmlFor="art-category">{t.upload.categoryLabel}</Label>
              {isSuperAdmin ? (
                <Select
                  value={category}
                  onValueChange={(val) => setCategory(val as "fanart" | "vtubel")}
                >
                  <SelectTrigger id="art-category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fanart">{t.upload.categoryFanart}</SelectItem>
                    <SelectItem value="vtubel">{t.upload.categoryVtubel}</SelectItem>
                  </SelectContent>
                </Select>
              ) : (
                <div className="flex h-10 items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-paper)]/75 px-3.5 text-sm">
                  <span className="truncate font-medium text-[var(--foreground)]">
                    {t.upload.categoryFanart}
                  </span>
                  <Badge
                    variant={autoApproves ? "secondary" : "outline"}
                    className="shrink-0 whitespace-nowrap"
                  >
                    {autoApproves
                      ? isEn
                        ? "Auto-approved"
                        : "Tự động duyệt"
                      : t.upload.pendingBadge}
                  </Badge>
                </div>
              )}
            </div>

            {/* Memory Album */}
            <div>
              <Label htmlFor="art-album">{t.upload.albumLabel}</Label>
              <Select
                value={album || "none"}
                onValueChange={(val) => setAlbum((val === "none" ? "" : val) as MemoryAlbumId)}
              >
                <SelectTrigger id="art-album">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t.upload.albumNone}</SelectItem>
                  {content.memoryAlbums.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.code} · {m.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError message={fields.album} />
            </div>

            {/* Tags + Quick Suggestions */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="art-tags" className="mb-0">
                  {t.upload.tagsLabel}
                </Label>
                <span className="font-mono-code text-[10.5px] text-[var(--muted-foreground)]">
                  {parsedTags.length}/5
                </span>
              </div>
              <Input
                id="art-tags"
                maxLength={160}
                placeholder={t.upload.tagsPlaceholder}
                aria-invalid={!!fields.tags}
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
              />
              <FieldError message={fields.tags} />

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-0.5 text-[11px] text-[var(--muted-foreground)]">
                  {t.upload.quickTagsLabel}
                </span>
                {SUGGESTED_TAGS.map((tag) => {
                  const selected = parsedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => {
                        const next = selected
                          ? parsedTags.filter((x) => x !== tag)
                          : parsedTags.length < 5
                            ? [...parsedTags, tag]
                            : parsedTags;
                        setTagsText(next.join(", "));
                      }}
                      className={cn(
                        "cursor-pointer whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                        selected
                          ? "border-[var(--primary)] bg-[#e4f1fb] text-[var(--primary)]"
                          : "border-[var(--border)] bg-[var(--surface-paper)] text-[var(--muted-foreground)] hover:border-[var(--border-strong)] hover:text-[var(--foreground)]"
                      )}
                    >
                      #{tag}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Credit Handle & Source URL (paired short single-line labels) */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="art-credit">{t.upload.creditLabel}</Label>
                <Input
                  id="art-credit"
                  maxLength={60}
                  placeholder={t.upload.creditPlaceholder}
                  aria-invalid={!!fields.creditHandle}
                  value={creditHandle}
                  onChange={(e) => setCreditHandle(e.target.value)}
                />
                <FieldError message={fields.creditHandle} />
              </div>

              <div>
                <Label htmlFor="art-url">{t.upload.urlLabel}</Label>
                <div className="relative">
                  <Globe
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]/75"
                    strokeWidth={1.6}
                  />
                  <Input
                    id="art-url"
                    type="url"
                    maxLength={200}
                    className="pl-9"
                    placeholder={t.upload.urlPlaceholder}
                    aria-invalid={!!fields.creditUrl}
                    value={creditUrl}
                    onChange={(e) => setCreditUrl(e.target.value)}
                  />
                </div>
                <FieldError message={fields.creditUrl} />
              </div>
            </div>

            {/* Short Note */}
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <Label htmlFor="art-desc" className="mb-0">
                  {t.upload.descLabel}
                </Label>
                <span className="font-mono-code text-[10.5px] text-[var(--muted-foreground)]">
                  {description.length}/500
                </span>
              </div>
              <Textarea
                id="art-desc"
                rows={3}
                maxLength={500}
                placeholder={t.upload.descPlaceholder}
                aria-invalid={!!fields.description}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
              <FieldError message={fields.description} />
            </div>
          </CardContent>

          <CardFooter>
            <span className="inline-flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  autoApproves ? "bg-[#2f945a]" : "bg-[#dfc474]"
                )}
              />
              {autoApproves
                ? isEn
                  ? "Publishes immediately"
                  : "Hiển thị ngay sau khi gửi"
                : isEn
                  ? "Reviewed by Moderator"
                  : "Kiểm duyệt viên sẽ duyệt sớm"}
            </span>
            <div className="flex items-center gap-2">
              {hasDraft && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={resetDraft}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {isEn ? "Reset" : "Đặt lại"}
                </Button>
              )}
              <Button
                type="submit"
                size="sm"
                disabled={uploadsPaused || busy || !file || !title.trim()}
              >
                <Upload className="h-3.5 w-3.5" />
                {busy ? t.upload.submitting : t.upload.submit}
              </Button>
            </div>
          </CardFooter>
        </Card>
      </form>
    </PageShell>
  );
}
