import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { ArrowLeft, FolderHeart, Images, PenTool, Upload } from "lucide-react";
import { LanguageToggle } from "@/components/LanguageToggle";
import {
  DEFAULT_SEAL_STATE,
  SealMascot,
  type SealState,
} from "@/components/auth/SealMascot";
import { SealMonogram } from "@/components/icons/SealMonogram";
import { GooeyBlurText } from "@/components/ui/GooeyBlurText";
import { siteConfig } from "@/config/siteConfig";
import { useI18n } from "@/i18n/I18nContext";
import { cn } from "@/lib/utils";

export function AuthShell({
  mode,
  nextQuery = "",
  title,
  subtitle,
  sealState = DEFAULT_SEAL_STATE,
  children,
  footer,
}: {
  mode: "login" | "register" | "recovery";
  nextQuery?: string;
  title: string;
  subtitle: string;
  sealState?: SealState;
  children: ReactNode;
  footer: ReactNode;
}) {
  const { t } = useI18n();

  const perks = [
    { id: "upload", icon: Upload, title: t.auth.perk1Title, desc: t.auth.perk1Desc },
    { id: "credit", icon: PenTool, title: t.auth.perk2Title, desc: t.auth.perk2Desc },
    { id: "archive", icon: FolderHeart, title: t.auth.perk3Title, desc: t.auth.perk3Desc },
  ];

  return (
    <div className="grid min-h-screen bg-[#f5f9fd] text-[var(--foreground)] lg:grid-cols-[1.12fr_1fr]">
      <aside className="relative hidden overflow-hidden border-r border-[var(--border)] bg-gradient-to-br from-[#e7f2fc] via-[#eef6fd] to-[#dfecf9] lg:flex lg:flex-col lg:justify-between lg:px-10 lg:py-7 xl:px-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-35"
          style={{
            backgroundImage: "radial-gradient(#8fb7d8 0.9px, transparent 0.9px)",
            backgroundSize: "24px 24px",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 h-96 w-96 rounded-full bg-[#cde4f8]/65 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -bottom-24 h-80 w-80 rounded-full bg-[#f4e7c2]/45 blur-3xl"
        />

        <svg
          viewBox="0 0 600 900"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-50"
          aria-hidden="true"
        >
          <g fill="none" stroke="#b6d3ea" strokeWidth="0.95">
            <path d="M-40 130 C 140 70, 300 220, 460 155 C 540 120, 600 165, 660 135" />
            <path d="M-40 430 C 180 370, 340 530, 500 460 C 570 428, 620 470, 660 440" />
            <path d="M-40 720 C 150 670, 330 790, 490 735 C 570 708, 620 740, 660 720" />
          </g>
        </svg>

        <div className="relative z-10 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 transition-opacity hover:opacity-85">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/90 bg-white/90 text-[var(--primary)] shadow-xs">
              <SealMonogram className="h-4.5 w-4.5" />
            </span>
            <span className="font-serif-editorial text-2xl font-semibold tracking-tight">
              {siteConfig.brandName}
            </span>
          </Link>

          <span className="inline-flex min-w-[196px] justify-center rounded-full border border-white/80 bg-white/65 px-3 py-1 font-mono text-[10px] font-medium tracking-[0.14em] text-[var(--muted-foreground)] uppercase backdrop-blur-xs">
            <GooeyBlurText text={t.auth.archiveBadge} variant="ui" align="center" />
          </span>
        </div>

        <div className="relative z-10 my-auto flex flex-col items-center py-3">
          <SealMascot state={sealState} className="w-full" />

          <div className="mt-2 w-full max-w-[540px] space-y-5 text-center">
            <div className="space-y-2">
              <h2 className="font-serif-editorial min-h-[5.75rem] text-4xl leading-[1.08] tracking-tight xl:text-[42px]">
                <GooeyBlurText
                  as="div"
                  text={t.auth.heroHeadlineStart.trim()}
                  variant="display"
                  animateOnMount
                />
                <GooeyBlurText
                  as="div"
                  text={t.auth.heroHeadlineAccent}
                  variant="display"
                  animateOnMount
                  delayOffsetMs={100}
                  className="italic text-[var(--primary)]"
                />
              </h2>
              <GooeyBlurText
                as="p"
                text={t.auth.heroSubtitle}
                variant="body"
                animateOnMount
                delayOffsetMs={160}
                className="mx-auto min-h-[2.5rem] max-w-md text-xs leading-relaxed text-[var(--muted-foreground)]"
              />
            </div>

            <div className="grid grid-cols-3 gap-3 text-left">
              {perks.map((perk) => {
                const Icon = perk.icon;
                return (
                  <div
                    key={perk.id}
                    className="h-full rounded-xl border border-white/85 bg-white/70 p-3.5 shadow-[0_10px_28px_-18px_rgba(24,62,98,0.18)] backdrop-blur-sm transition-colors hover:bg-white/85"
                  >
                    <span className="mb-2.5 inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#e8f2fc] text-[var(--primary)]">
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </span>
                    <GooeyBlurText
                      as="p"
                      text={perk.title}
                      variant="ui"
                      singleLine={false}
                      className="min-h-[2.1rem] text-[12px] font-semibold leading-snug text-[var(--foreground)]"
                    />
                    <GooeyBlurText
                      as="p"
                      text={perk.desc}
                      variant="body"
                      className="mt-1 min-h-[4.4rem] text-[11px] leading-relaxed text-[var(--muted-foreground)]"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-[var(--muted-foreground)]">
          <span className="tracking-widest">{siteConfig.oshiMark}</span>
          <span className="font-mono text-[10px] tracking-[0.14em] uppercase opacity-80">
            {siteConfig.footerWordmark}
          </span>
        </div>
      </aside>

      <main className="relative flex flex-col justify-between overflow-hidden px-6 py-6 sm:px-10 lg:px-12 lg:py-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-32 right-0 h-80 w-80 rounded-full bg-[#dfeefb]/55 blur-3xl"
        />

        <div className="relative z-10 flex items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex w-[108px] items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-white/80 px-3 py-1.5 text-xs font-medium text-[var(--muted-foreground)] shadow-2xs transition-colors hover:border-[var(--border-strong)] hover:text-[var(--foreground)]"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
            <GooeyBlurText text={t.nav.home} variant="ui" align="center" />
          </Link>

          <div className="flex items-center gap-3">
            <Link
              to="/gallery"
              className="hidden w-[144px] items-center justify-end gap-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors hover:text-[var(--primary)] sm:inline-flex"
            >
              <Images className="h-3.5 w-3.5 shrink-0" />
              <GooeyBlurText text={t.nav.viewGallery} variant="ui" align="right" />
            </Link>
            <LanguageToggle />
          </div>
        </div>

        <div className="relative z-10 mx-auto my-auto w-full max-w-[432px] py-4">
          <div className="mb-5 flex flex-col items-center lg:hidden">
            <Link to="/" className="mb-2 flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[var(--secondary)] text-[var(--primary)]">
                <SealMonogram className="h-4 w-4" />
              </span>
              <span className="font-serif-editorial text-2xl font-semibold">
                {siteConfig.brandName}
              </span>
            </Link>
            <SealMascot state={sealState} compact className="w-full" />
          </div>

          <motion.div
            key={sealState.mood === "sad" ? `shake-${sealState.triggerKey}` : "steady"}
            initial={sealState.mood === "sad" ? { x: 0 } : { opacity: 0, y: 12 }}
            animate={
              sealState.mood === "sad"
                ? { x: [0, -7, 7, -5, 5, -2, 0] }
                : { opacity: 1, y: 0 }
            }
            transition={
              sealState.mood === "sad"
                ? { duration: 0.42, ease: "easeInOut" }
                : { duration: 0.4, ease: [0.22, 1, 0.36, 1] }
            }
            className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-[0_24px_60px_-28px_rgba(24,62,98,0.16)] sm:p-8"
          >
            {mode !== "recovery" && (
              <div className="mb-5 grid grid-cols-2 rounded-lg bg-[#eef4fa] p-1">
                <Link
                  to={`/login${nextQuery}`}
                  className={cn(
                    "rounded-md py-1.5 text-center text-xs font-medium transition-all",
                    mode === "login"
                      ? "bg-white text-[var(--foreground)] shadow-xs"
                      : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                  )}
                >
                  <GooeyBlurText text={t.auth.tabLogin} variant="ui" align="center" />
                </Link>
                <Link
                  to={`/register${nextQuery}`}
                  className={cn(
                    "rounded-md py-1.5 text-center text-xs font-medium transition-all",
                    mode === "register"
                      ? "bg-white text-[var(--foreground)] shadow-xs"
                      : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                  )}
                >
                  <GooeyBlurText text={t.auth.tabRegister} variant="ui" align="center" />
                </Link>
              </div>
            )}

            <GooeyBlurText
              as="h1"
              text={title}
              variant="display"
              animateOnMount
              className="font-serif-editorial min-h-[2.85rem] text-4xl font-semibold leading-tight tracking-tight"
            />
            <GooeyBlurText
              as="p"
              text={subtitle}
              variant="body"
              animateOnMount
              delayOffsetMs={90}
              className="mt-1.5 min-h-[2.9rem] text-sm leading-relaxed text-[var(--muted-foreground)]"
            />

            <div className="mt-6">{children}</div>

            <div className="mt-6 border-t border-[var(--border)] pt-4 text-center text-xs text-[var(--muted-foreground)]">
              {footer}
            </div>
          </motion.div>
        </div>

        <GooeyBlurText
          as="p"
          text={t.auth.guestHint}
          variant="body"
          className="relative z-10 text-center text-[11px] text-[var(--muted-foreground)]/80"
        />
      </main>
    </div>
  );
}
