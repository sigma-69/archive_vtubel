import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, ImagePlus, Mail, Palette, Upload, X } from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { RoleBadge } from "@/components/RoleBadge";
import { SiteHeader } from "@/components/SiteHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GooeyBlurText } from "@/components/ui/GooeyBlurText";
import { Alert, FieldError, Input, Label, Select, Textarea } from "@/components/ui/input";
import { getSiteContent, SUGGESTED_TAGS, type MemoryAlbumId } from "@/config/siteConfig";
import { useI18n } from "@/i18n/I18nContext";
import { api, ApiRequestError, type ApiArtwork, type PublicSiteSettings } from "@/lib/api";
import { cn } from "@/lib/utils";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const DEFAULT_MAX_MB = 12;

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

  function acceptFile(candidate: File | null | undefined) {
    if (!candidate) return;
    setError(null);
    setUploaded(null);
    if (!ALLOWED_TYPES.has(candidate.type)) {
      setError(t.upload.errType);
      return;
    }
    if (candidate.size > maxBytes) {
      setError(
        isEn
          ? `Image exceeds the ${maxUploadMb} MB limit. Please compress or resize it before uploading.`
          : `Ảnh vượt quá dung lượng tối đa ${maxUploadMb} MB. Hãy nén nhẹ ảnh hoặc giảm kích thước rồi tải lại.`
      );
      return;
    }
    setFile(candidate);
  }

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith("image/"));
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

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!file) {
      setError(t.upload.errNoFile);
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
      setFile(null);
      setTitle("");
      setAlbum("");
      setTagsText("");
      setCreditHandle("");
      setCreditUrl("");
      setDescription("");
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setFields(err.fields);
        setError(Object.keys(err.fields).length ? null : err.message);
      } else {
        setError(t.upload.errUpload);
      }
    } finally {
      setBusy(false);
    }
  }

  const autoApproves = isSuperAdmin || isMod || (canUploadArtwork && isVerified);

  if (!canUploadArtwork) {
    return (
      <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
        <SiteHeader />
        <main className="mx-auto max-w-2xl px-6 py-16 sm:px-10">
          <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--card)] p-8 text-center space-y-5 shadow-[0_18px_42px_-26px_rgba(20,52,84,0.2)]">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[#e6f2fc] text-[var(--primary)]">
              <Palette className="h-5 w-5" />
            </div>
            <div className="space-y-2">
              {user && (
                <div className="flex justify-center">
                  <RoleBadge role={user.role} isArtist={user.isArtist} verified={user.verified} />
                </div>
              )}
              <h1 className="font-serif-editorial text-3xl font-semibold">
                {isEn ? "Gallery uploads are for Artists" : "Phòng Tranh dành riêng cho Họa sĩ"}
              </h1>
              <p className="mx-auto max-w-md text-xs leading-relaxed text-[var(--muted-foreground)]">
                {isEn
                  ? "To keep the official Artbook curated and authentic, only accounts with the independent Artist capability may submit illustrations here. Members and Staff can post in the Community space — or apply to enable the Artist capability!"
                  : "Để giữ Phòng Tranh chính thức đúng chất lượng, chỉ tài khoản đã bật cờ Họa sĩ mới được đăng tranh tại đây. Bạn có thể đăng Lưu bút, ảnh Offline/Goods tại Góc Cộng Đồng — hoặc gửi đơn bật quyền Họa sĩ trong phần Tài khoản!"}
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
                  <Link to="/account">
                    <Palette className="h-3.5 w-3.5" />
                    {isEn ? "Apply as Artist" : "Đăng ký bật quyền Họa sĩ"}
                  </Link>
                </Button>
              )}
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <SiteHeader />

      <main className="mx-auto max-w-4xl px-6 py-10 sm:px-10 sm:py-14">
        <div className="mb-8 flex flex-col justify-between gap-3 border-b border-[var(--border)] pb-6 sm:flex-row sm:items-end">
          <div className="space-y-1.5">
            <GooeyBlurText
              as="div"
              text={t.upload.eyebrow}
              variant="ui"
              animateOnMount
              className="font-mono-code text-[11px] uppercase tracking-wider text-[var(--primary)]"
            />
            <GooeyBlurText
              as="h1"
              text={t.upload.title}
              variant="display"
              animateOnMount
              delayOffsetMs={70}
              className="font-serif-editorial text-4xl font-semibold tracking-tight"
            />
            <GooeyBlurText
              as="p"
              text={
                autoApproves
                  ? isEn
                    ? "Verified / Staff account: your artwork will be approved and published immediately."
                    : "Tài khoản Tích xanh ✓ / Quản lý: tranh của bạn sẽ được duyệt tự động và hiển thị ngay lập tức."
                  : t.upload.userNote
              }
              variant="body"
              animateOnMount
              delayOffsetMs={130}
              className="text-xs leading-relaxed text-[var(--muted-foreground)]"
            />
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to="/me">
              <GooeyBlurText text={t.upload.myArtworksBtn} variant="ui" align="center" />
            </Link>
          </Button>
        </div>

        {uploaded && (
          <Alert tone="success" className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                {t.upload.uploadedPrefix} <strong>{uploaded.title}</strong> (
                {uploaded.status === "approved" ? t.upload.statusApproved : t.upload.statusPending}).
              </span>
            </div>
            <div className="flex items-center gap-2">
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

        {publicSettings && (
          <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-[var(--border)] bg-[var(--surface-paper)]/75 px-3.5 py-2 font-mono-code text-[11px] text-[var(--muted-foreground)]">
            <span>
              {isEn ? `Max ${maxUploadMb} MB / image` : `Tối đa ${maxUploadMb} MB / ảnh`}
            </span>
            <span>·</span>
            <span>
              {isEn
                ? `Up to ${publicSettings.uploadsPerHour ?? 20} uploads / hour`
                : `Tối đa ${publicSettings.uploadsPerHour ?? 20} tranh / giờ`}
            </span>
            {!autoApproves && (
              <>
                <span>·</span>
                <span>
                  {isEn
                    ? `Max ${publicSettings.maxPendingPerUser ?? 30} pending`
                    : `Tối đa ${publicSettings.maxPendingPerUser ?? 30} tranh chờ duyệt`}
                </span>
              </>
            )}
          </div>
        )}

        <form onSubmit={onSubmit} className="grid grid-cols-1 gap-8 lg:grid-cols-12" noValidate>
          <div className="lg:col-span-5 space-y-3">
            <Label>{t.upload.fileLabel}</Label>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              onClick={() => !file && fileInputRef.current?.click()}
              className={cn(
                "relative flex min-h-72 flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed bg-[var(--card)] p-4 text-center transition-colors",
                dragging
                  ? "border-[var(--primary)] bg-[var(--secondary)]"
                  : "border-[var(--border-strong)] hover:border-[var(--primary)]/60",
                !file && "cursor-pointer"
              )}
            >
              {previewUrl && file ? (
                <div className="relative w-full space-y-3">
                  <img
                    src={previewUrl}
                    alt={t.upload.previewAlt}
                    className="mx-auto max-h-80 w-full rounded-lg object-contain bg-[var(--surface-paper)]"
                  />
                  <div className="flex items-center justify-between gap-2 text-left text-xs text-[var(--muted-foreground)]">
                    <span className="truncate font-medium text-[var(--foreground)]">{file.name}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-code">
                        {(file.size / (1024 * 1024)).toFixed(2)} MB
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setFile(null);
                          if (fileInputRef.current) fileInputRef.current.value = "";
                        }}
                        className="rounded p-1 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] cursor-pointer"
                        aria-label={t.upload.removeFileAria}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 py-6">
                  <div className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-[var(--secondary)] text-[var(--primary)]">
                    <ImagePlus className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-[var(--foreground)]">{t.upload.dropHint}</p>
                    <p className="text-[11px] text-[var(--muted-foreground)]">{t.upload.dropSub}</p>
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
          </div>

          <div className="lg:col-span-7 space-y-5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-6">
            <div className="space-y-1.5">
              <Label htmlFor="art-title">{t.upload.titleLabel}</Label>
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

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="art-category">{t.upload.categoryLabel}</Label>
                {isSuperAdmin ? (
                  <Select
                    id="art-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as "fanart" | "vtubel")}
                  >
                    <option value="fanart">{t.upload.categoryFanart}</option>
                    <option value="vtubel">{t.upload.categoryVtubel}</option>
                  </Select>
                ) : (
                  <div className="flex h-10 items-center justify-between rounded-md border border-[var(--border)] bg-[var(--surface-paper)] px-3 text-xs">
                    <span>{t.upload.categoryFanart}</span>
                    <Badge variant={autoApproves ? "secondary" : "outline"}>
                      {autoApproves
                        ? isEn
                          ? "Auto-approved"
                          : "Tự động duyệt"
                        : t.upload.pendingBadge}
                    </Badge>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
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
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="art-album">{t.upload.albumLabel}</Label>
                <Select
                  id="art-album"
                  value={album}
                  onChange={(e) => setAlbum(e.target.value as MemoryAlbumId)}
                >
                  <option value="">{t.upload.albumNone}</option>
                  {content.memoryAlbums.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.code} · {m.title}
                    </option>
                  ))}
                </Select>
                <FieldError message={fields.album} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="art-tags">{t.upload.tagsLabel}</Label>
                <Input
                  id="art-tags"
                  maxLength={160}
                  placeholder={t.upload.tagsPlaceholder}
                  aria-invalid={!!fields.tags}
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                />
                <FieldError message={fields.tags} />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 -mt-2">
              <span className="text-[11px] text-[var(--muted-foreground)]">
                {t.upload.quickTagsLabel}
              </span>
              {SUGGESTED_TAGS.map((tag) => {
                const current = tagsText
                  .split(",")
                  .map((s) => s.trim().replace(/^#+/, "").toLowerCase())
                  .filter(Boolean);
                const selected = current.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      const next = selected
                        ? current.filter((x) => x !== tag)
                        : current.length < 5
                          ? [...current, tag]
                          : current;
                      setTagsText(next.join(", "));
                    }}
                    className={cn(
                      "cursor-pointer rounded-full border px-2 py-0.5 font-mono-code text-[10px] transition",
                      selected
                        ? "border-[var(--primary)] bg-[#e4f1fb] text-[var(--primary)]"
                        : "border-[var(--border)] bg-[var(--surface-paper)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                    )}
                  >
                    #{tag}
                  </button>
                );
              })}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="art-url">{t.upload.urlLabel}</Label>
              <Input
                id="art-url"
                type="url"
                maxLength={200}
                placeholder={t.upload.urlPlaceholder}
                aria-invalid={!!fields.creditUrl}
                value={creditUrl}
                onChange={(e) => setCreditUrl(e.target.value)}
              />
              <FieldError message={fields.creditUrl} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="art-desc">{t.upload.descLabel}</Label>
              <Textarea
                id="art-desc"
                maxLength={500}
                placeholder={t.upload.descPlaceholder}
                aria-invalid={!!fields.description}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
              <FieldError message={fields.description} />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button type="submit" size="lg" disabled={uploadsPaused || busy || !file || !title.trim()}>
                <Upload className="h-4 w-4" />
                {busy ? t.upload.submitting : t.upload.submit}
              </Button>
            </div>
          </div>
        </form>
      </main>
    </div>
  );
}
