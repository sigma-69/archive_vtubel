import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { SealMonogram } from "@/components/icons/SealMonogram";
import { GooeyBlurText } from "@/components/ui/GooeyBlurText";
import type { MemoryAlbum } from "@/config/siteConfig";
import { useI18n } from "@/i18n/I18nContext";

export function MemoryFolderCard({
  album,
  liveCount,
}: {
  album: MemoryAlbum;
  liveCount?: number;
}) {
  const { t } = useI18n();
  const countText =
    typeof liveCount === "number" && liveCount > 0
      ? t.welcome.worksCount(liveCount)
      : album.countLabel;

  return (
    <Link
      to={`/gallery?album=${album.id}`}
      className="group relative flex flex-col justify-between rounded-xl border border-[var(--border-strong)] bg-[var(--card)] p-5 transition-all duration-300 hover:border-[#93b7d6] hover:shadow-[0_18px_36px_-18px_rgba(24,62,98,0.18)]"
    >
      <div className="relative mb-6 h-32 w-full rounded-lg bg-[var(--surface-paper)] border border-[var(--border)] flex items-end justify-center overflow-hidden pt-4">
        <div
          className="w-24 h-24 rounded-md border border-white bg-[#dceaf6] shadow-xs transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] translate-y-4 -rotate-3 group-hover:-translate-x-7 group-hover:translate-y-1 group-hover:-rotate-10"
        />
        <div
          className="relative z-10 w-26 h-26 -mx-6 rounded-md border-2 border-white shadow-sm flex flex-col items-center justify-center transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] translate-y-2 group-hover:-translate-y-2"
          style={{ backgroundColor: album.accentTone }}
        >
          <SealMonogram className="h-6 w-6 text-[var(--primary)] opacity-75" />
          <span className="mt-1 font-mono-code text-[9px] tracking-wider text-[var(--foreground)]/70">
            {album.code}
          </span>
        </div>
        <div
          className="w-24 h-24 rounded-md border border-white bg-[#f3ebd0] shadow-xs transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] translate-y-4 rotate-3 group-hover:translate-x-7 group-hover:translate-y-1 group-hover:rotate-10"
        />

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-7 bg-gradient-to-t from-[var(--card)] via-[var(--card)]/90 to-transparent" />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between font-mono-code text-[11px] text-[var(--muted-foreground)]">
          <span>{album.code}</span>
          <GooeyBlurText
            text={countText}
            variant="ui"
            align="right"
            className="w-[82px] text-right"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <GooeyBlurText
            as="h3"
            text={album.title}
            variant="display"
            singleLine
            className="font-serif-editorial min-h-[2rem] min-w-0 flex-1 truncate text-2xl text-[var(--foreground)]"
          />
          <ArrowUpRight className="h-4 w-4 text-[var(--muted-foreground)] transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--primary)] shrink-0" />
        </div>

        <GooeyBlurText
          as="p"
          text={album.subtitle}
          variant="body"
          className="min-h-[2.4rem] text-xs leading-relaxed text-[var(--muted-foreground)]"
        />
      </div>
    </Link>
  );
}
