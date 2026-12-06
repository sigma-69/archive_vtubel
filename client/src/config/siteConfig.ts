import type { Locale } from "@/i18n/translations";
import type { UserRole } from "@/lib/api";

export type MemoryAlbumId = "" | "anniversary" | "offline" | "milestone";

export const SUGGESTED_TAGS = [
  "anniversary",
  "offline",
  "birthday",
  "chibi",
  "sketch",
  "wallpaper",
] as const;

export interface ShowcaseArtwork {
  id: string;
  indexCode: string;
  title: string;
  category: "vtubel" | "fanart" | "memories";
  categoryLabel: string;
  creator: string;
  creatorHandle: string;
  /** Username linked to `/artist/:username` when backed by a DB record. */
  uploader?: string;
  uploaderRole?: UserRole;
  uploaderVerified?: boolean;
  note: string;
  aspectRatio: "portrait" | "landscape" | "square";
  palette: [string, string, string];
  album?: MemoryAlbumId;
  tags?: string[];
  likeCount?: number;
  liked?: boolean;
  /** Distinguishes persisted artworks from static fallback placeholders. */
  isReal?: boolean;
  /** Optional static path under `/artworks/` or served media URL. */
  imageUrl?: string;
  /** Thumbnail URL used in gallery grids. */
  thumbUrl?: string;
  /** Archival download endpoint for real artworks. */
  downloadUrl?: string;
  creditUrl?: string;
  width?: number;
  height?: number;
  createdAt?: number;
}

export interface MemoryAlbum {
  id: Exclude<MemoryAlbumId, "">;
  code: string;
  title: string;
  subtitle: string;
  countLabel: string;
  accentTone: string;
}

export interface PopupLetterContent {
  code: string;
  title: string;
  paragraphs: string[];
  signature: string;
}

export interface LocalizedSiteContent {
  footerTagline: [string, string];
  websiteCredit: string;
  hero: {
    eyebrow: string;
    headlineLine1: string;
    headlineItalic: string;
    description: string;
    primaryButton: string;
    secondaryButton: string;
  };
  sections: {
    spacesEyebrow: string;
    spacesTitle: string;
    spacesDescription: string;
    memoriesEyebrow: string;
    memoriesTitle: string;
    memoriesDescription: string;
  };
  showcaseItems: ShowcaseArtwork[];
  memoryAlbums: MemoryAlbum[];
  popupLetter: PopupLetterContent;
  footerColumns: Array<{
    heading: string;
    links: Array<{ label: string; to: string }>;
  }>;
}

const YOUTUBE_CHANNEL_URL = "https://www.youtube.com/@kikivtubel";

const LOCALIZED_CONTENT: Record<Locale, LocalizedSiteContent> = {
  vi: {
    footerTagline: [
      "Góc lưu trữ tranh vẽ của VTubel",
      "và cộng đồng họa sĩ fanart.",
    ],
    websiteCredit: "Website bởi TGOW",
    hero: {
      eyebrow: "ẤN BẢN 01 — LƯU TRỮ PROJECT HẢI CẨU",
      headlineLine1: "Khung tranh dịu êm",
      headlineItalic: "giữa làn sóng xanh.",
      description:
        "Phòng trưng bày tranh vẽ gốc của VTubel, tác phẩm fanart từ cộng đồng họa sĩ và những kỷ niệm hội ngộ đáng nhớ.",
      primaryButton: "Vào phòng tranh",
      secondaryButton: "Xem kỷ niệm",
    },
    sections: {
      spacesEyebrow: "01 / MỤC LỤC TUYỂN CHỌN",
      spacesTitle: "Hai thế giới chung một phòng tranh.",
      spacesDescription:
        "Sự giao hòa giữa nét vẽ gốc của VTubel và những bức tranh do cộng đồng gửi tặng.",
      memoriesEyebrow: "02 / BỘ SƯU TẬP ĐẶC BIỆT",
      memoriesTitle: "Kỷ niệm Offline & dấu ấn thường niên.",
      memoriesDescription:
        "Lưu giữ các bộ sưu tập tranh sự kiện Offline fan và dịp kỷ niệm hằng năm.",
    },
    showcaseItems: [
      {
        id: "work-01",
        indexCode: "MẪU 01",
        title: "Tranh minh họa mẫu A",
        category: "vtubel",
        categoryLabel: "Tranh của VTubel",
        creator: "VTubel Chính Chủ",
        creatorHandle: "@vtubel_handle",
        note: "Nội dung mô tả tượng trưng cho bức vẽ gốc của VTubel trên sóng.",
        aspectRatio: "portrait",
        palette: ["#DCEAF5", "#8BB8DC", "#EAE0BE"],
        album: "anniversary",
        tags: ["anniversary", "wallpaper"],
        likeCount: 18,
      },
      {
        id: "work-02",
        indexCode: "MẪU 02",
        title: "Tranh Fanart mẫu B",
        category: "fanart",
        categoryLabel: "Fanart cộng đồng",
        creator: "Họa sĩ mẫu 01",
        creatorHandle: "@artist_one",
        note: "Nội dung mô tả tượng trưng cho tranh fanart cộng đồng vẽ tặng.",
        aspectRatio: "square",
        palette: ["#E6F0F8", "#6E9EC4", "#F4E5B8"],
        album: "offline",
        tags: ["offline", "chibi"],
        likeCount: 14,
      },
      {
        id: "work-03",
        indexCode: "MẪU 03",
        title: "Bản phác thảo mẫu C",
        category: "vtubel",
        categoryLabel: "Tranh của VTubel",
        creator: "VTubel Chính Chủ",
        creatorHandle: "@vtubel_handle",
        note: "Bản phác thảo tượng trưng lưu trữ trong cuốn Artbook số.",
        aspectRatio: "landscape",
        palette: ["#D5E5F2", "#4E82AD", "#EFE3BA"],
        album: "milestone",
        tags: ["sketch", "birthday"],
        likeCount: 11,
      },
      {
        id: "work-04",
        indexCode: "MẪU 04",
        title: "Tranh kỷ niệm mẫu D",
        category: "fanart",
        categoryLabel: "Fanart cộng đồng",
        creator: "Họa sĩ mẫu 02",
        creatorHandle: "@artist_two",
        note: "Nội dung ghi chú tượng trưng kèm liên kết tới trang tác giả.",
        aspectRatio: "portrait",
        palette: ["#EEF5FB", "#9BC0DE", "#E7D18E"],
        album: "anniversary",
        tags: ["anniversary", "chibi"],
        likeCount: 9,
      },
    ],
    memoryAlbums: [
      {
        id: "anniversary",
        code: "ALBUM 01",
        title: "Kỷ niệm Thường niên",
        subtitle: "Bộ sưu tập tranh kỷ niệm thường niên (nội dung tượng trưng).",
        countLabel: "24 tác phẩm",
        accentTone: "#CFE3F4",
      },
      {
        id: "offline",
        code: "ALBUM 02",
        title: "Hội ngộ Offline",
        subtitle: "Tổng hợp standee art, bưu thiếp và kỷ niệm buổi gặp mặt fan.",
        countLabel: "18 tác phẩm",
        accentTone: "#DCEBF7",
      },
      {
        id: "milestone",
        code: "ALBUM 03",
        title: "Artbook Dấu ấn",
        subtitle: "Chương lưu trữ đặc biệt dành cho các dịp sự kiện chung.",
        countLabel: "32 tác phẩm",
        accentTone: "#EFE6C8",
      },
    ],
    popupLetter: {
      code: "PROJECT HẢI CẨU · 2026",
      title: "Chào mừng đến Artbook VTubel.",
      paragraphs: [
        "Nội dung văn bản tượng trưng dòng 1: Chào mừng bạn ghé thăm Project Hải Cẩu — góc lưu trữ tranh vẽ của VTubel và cộng đồng fanart.",
        "Nội dung văn bản tượng trưng dòng 2: Bạn có thể đổi toàn bộ lời nhắn trên bức thư 3D này bất cứ lúc nào trong file cấu hình.",
      ],
      signature: "Gửi trọn yêu thương từ cộng đồng · 🦭 💙 💛",
    },
    footerColumns: [
      {
        heading: "Phòng tranh",
        links: [
          { label: "Tranh của VTubel", to: "/gallery?tab=vtubel" },
          { label: "Fanart cộng đồng", to: "/gallery?tab=fanart" },
          { label: "Tất cả tác phẩm", to: "/gallery" },
        ],
      },
      {
        heading: "Kỷ niệm",
        links: [
          { label: "Kỷ niệm thường niên", to: "/gallery?album=anniversary" },
          { label: "Sự kiện Offline", to: "/gallery?album=offline" },
          { label: "Artbook dấu ấn", to: "/gallery?album=milestone" },
        ],
      },
      {
        heading: "Cộng đồng",
        links: [
          { label: "Danh bạ Họa sĩ", to: "/artists" },
          { label: "Góc Cộng Đồng", to: "/community" },
          { label: "YouTube ↗", to: YOUTUBE_CHANNEL_URL },
        ],
      },
    ],
  },

  en: {
    footerTagline: [
      "Placeholder archive note",
      "for VTubel & fan works.",
    ],
    websiteCredit: "Built by TGOW",
    hero: {
      eyebrow: "EDITION 01 — PROJECT HẢI CẨU ARCHIVE",
      headlineLine1: "Quiet frames across",
      headlineItalic: "soft ocean drift.",
      description:
        "A quiet exhibition space for VTubel original illustrations, community fanart gifts, and treasured fan gathering memories.",
      primaryButton: "Enter Gallery",
      secondaryButton: "View Memories",
    },
    sections: {
      spacesEyebrow: "01 / CURATED INDEX",
      spacesTitle: "Two creative worlds, one quiet room.",
      spacesDescription:
        "Bringing together original VTubel drawings and artworks gifted by the community.",
      memoriesEyebrow: "02 / SPECIAL COLLECTIONS",
      memoriesTitle: "Offline gatherings & annual milestones.",
      memoriesDescription:
        "Preserving collections from offline fan gatherings and yearly anniversaries.",
    },
    showcaseItems: [
      {
        id: "work-01",
        indexCode: "FIG. 01",
        title: "Placeholder Artwork Title A",
        category: "vtubel",
        categoryLabel: "VTubel's Art",
        creator: "VTubel Original",
        creatorHandle: "@vtubel_handle",
        note: "Placeholder description for an original on-stream illustration by the VTubel.",
        aspectRatio: "portrait",
        palette: ["#DCEAF5", "#8BB8DC", "#EAE0BE"],
        album: "anniversary",
        tags: ["anniversary", "wallpaper"],
        likeCount: 18,
      },
      {
        id: "work-02",
        indexCode: "FIG. 02",
        title: "Placeholder Fanart Title B",
        category: "fanart",
        categoryLabel: "Community Fanart",
        creator: "Sample Artist 01",
        creatorHandle: "@artist_one",
        note: "Placeholder description for a community fanart tribute.",
        aspectRatio: "square",
        palette: ["#E6F0F8", "#6E9EC4", "#F4E5B8"],
        album: "offline",
        tags: ["offline", "chibi"],
        likeCount: 14,
      },
      {
        id: "work-03",
        indexCode: "FIG. 03",
        title: "Placeholder Sketch Study C",
        category: "vtubel",
        categoryLabel: "VTubel's Art",
        creator: "VTubel Original",
        creatorHandle: "@vtubel_handle",
        note: "Placeholder sketch study preserved in the digital artbook.",
        aspectRatio: "landscape",
        palette: ["#D5E5F2", "#4E82AD", "#EFE3BA"],
        album: "milestone",
        tags: ["sketch", "birthday"],
        likeCount: 11,
      },
      {
        id: "work-04",
        indexCode: "FIG. 04",
        title: "Placeholder Tribute Art D",
        category: "fanart",
        categoryLabel: "Community Fanart",
        creator: "Sample Artist 02",
        creatorHandle: "@artist_two",
        note: "Placeholder note accompanied by a link back to the artist's page.",
        aspectRatio: "portrait",
        palette: ["#EEF5FB", "#9BC0DE", "#E7D18E"],
        album: "anniversary",
        tags: ["anniversary", "chibi"],
        likeCount: 9,
      },
    ],
    memoryAlbums: [
      {
        id: "anniversary",
        code: "ALBUM 01",
        title: "Annual Anniversary",
        subtitle: "Yearly anniversary fanart & celebration archive (placeholder copy).",
        countLabel: "24 Works",
        accentTone: "#CFE3F4",
      },
      {
        id: "offline",
        code: "ALBUM 02",
        title: "Offline Gathering",
        subtitle: "Standee art, postcards, and memories from community offline events.",
        countLabel: "18 Works",
        accentTone: "#DCEBF7",
      },
      {
        id: "milestone",
        code: "ALBUM 03",
        title: "Milestone Artbook",
        subtitle: "Dedicated commemorative chapter for shared community milestones.",
        countLabel: "32 Works",
        accentTone: "#EFE6C8",
      },
    ],
    popupLetter: {
      code: "PROJECT HẢI CẨU · 2026",
      title: "Welcome to the VTubel Artbook.",
      paragraphs: [
        "Placeholder line 1: Welcome to Project Hải Cẩu — a quiet archive for VTubel original illustrations and community fanart.",
        "Placeholder line 2: You can customize every line of this 3D pop-up letter anytime inside the site configuration file.",
      ],
      signature: "With love from the community · 🦭 💙 💛",
    },
    footerColumns: [
      {
        heading: "Gallery",
        links: [
          { label: "VTubel's Art", to: "/gallery?tab=vtubel" },
          { label: "Community Fanart", to: "/gallery?tab=fanart" },
          { label: "All Works", to: "/gallery" },
        ],
      },
      {
        heading: "Memories",
        links: [
          { label: "Anniversary", to: "/gallery?album=anniversary" },
          { label: "Offline Event", to: "/gallery?album=offline" },
          { label: "Milestone Artbook", to: "/gallery?album=milestone" },
        ],
      },
      {
        heading: "Community",
        links: [
          { label: "Artist Directory", to: "/artists" },
          { label: "Community Wall", to: "/community" },
          { label: "YouTube ↗", to: YOUTUBE_CHANNEL_URL },
        ],
      },
    ],
  },
};

export function getSiteContent(locale: Locale): LocalizedSiteContent {
  return LOCALIZED_CONTENT[locale];
}

export const siteConfig = {
  brandName: "Project Hải Cẩu",
  footerWordmark: "Ki Ki Vtubel",
  creatorName: "TGOW",
  youtubeUrl: YOUTUBE_CHANNEL_URL,
  oshiMark: "🦭 💙 💛",
  copyright: "© 2026 PROJECT HẢI CẨU",
  ...LOCALIZED_CONTENT.vi,
};
