import {
  getSiteContent,
  type MemoryAlbum,
  type MemoryAlbumId,
  type ShowcaseArtwork,
} from "@/config/siteConfig";
import type { Locale } from "@/i18n/translations";
import type { ApiArtwork } from "@/lib/api";

export function toShowcase(a: ApiArtwork, locale: Locale = "vi"): ShowcaseArtwork {
  const ratio = a.width / a.height;
  return {
    id: a.id,
    indexCode: `#${a.id.slice(0, 4).toUpperCase()}`,
    title: a.title,
    category: a.category,
    categoryLabel:
      a.category === "vtubel"
        ? locale === "en"
          ? "VTubel's Art"
          : "Tranh của VTubel"
        : locale === "en"
          ? "Community Fanart"
          : "Fanart cộng đồng",
    creator: a.uploader,
    creatorHandle: a.creditHandle || `@${a.uploader}`,
    uploader: a.uploader,
    uploaderRole: a.uploaderRole,
    uploaderVerified: a.uploaderVerified,
    note: a.description,
    aspectRatio: ratio > 1.15 ? "landscape" : ratio < 0.87 ? "portrait" : "square",
    palette: ["#DCEAF5", "#8BB8DC", "#EAE0BE"],
    album: a.album,
    tags: a.tags,
    likeCount: a.likeCount,
    liked: a.liked,
    isReal: true,
    imageUrl: a.imageUrl,
    thumbUrl: a.thumbUrl,
    downloadUrl: a.downloadUrl,
    creditUrl: a.creditUrl,
    width: a.width,
    height: a.height,
    createdAt: a.createdAt,
  };
}

export function findMemoryAlbum(
  albumId?: MemoryAlbumId | string | null,
  locale: Locale = "vi"
): MemoryAlbum | undefined {
  if (!albumId) return undefined;
  return getSiteContent(locale).memoryAlbums.find((a) => a.id === albumId);
}

export function formatDate(ms: number, locale: Locale = "vi"): string {
  return new Date(ms).toLocaleDateString(locale === "en" ? "en-US" : "vi-VN", {
    day: "2-digit",
    month: locale === "en" ? "short" : "2-digit",
    year: "numeric",
  });
}

export function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}
