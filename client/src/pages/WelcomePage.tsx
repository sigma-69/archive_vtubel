import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Lenis from "lenis";
import { motion } from "motion/react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { AnnouncementBanner } from "@/components/AnnouncementBanner";
import { AuthMenu } from "@/components/AuthMenu";
import { LanguageToggle } from "@/components/LanguageToggle";
import { SealMonogram } from "@/components/icons/SealMonogram";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GooeyBlurText } from "@/components/ui/GooeyBlurText";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ArtworkPreviewDialog,
  TiltArtworkFrame,
} from "@/components/welcome/FloatingArtShowcase";
import { MemoryFolderCard } from "@/components/welcome/MemoryFolderStack";
import { LetterDrawerFooter } from "@/components/welcome/LetterDrawerFooter";
import { getSiteContent, siteConfig } from "@/config/siteConfig";
import { useI18n } from "@/i18n/I18nContext";
import { api, type GalleryMeta } from "@/lib/api";

export function WelcomePage() {
  const { locale, t } = useI18n();
  const content = useMemo(() => getSiteContent(locale), [locale]);

  const [selectedArtworkId, setSelectedArtworkId] = useState<string | null>(null);
  const [meta, setMeta] = useState<GalleryMeta | null>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const followBottomUntilRef = useRef(0);
  const lastBottomTargetRef = useRef(-1);
  const lastScrollUpAtRef = useRef(0);

  const selectedArtwork = useMemo(
    () =>
      selectedArtworkId
        ? content.showcaseItems.find((w) => w.id === selectedArtworkId) ?? null
        : null,
    [selectedArtworkId, content.showcaseItems]
  );

  useEffect(() => {
    const controller = new AbortController();
    api
      .get<GalleryMeta>("/api/artworks/meta", controller.signal)
      .then(setMeta)
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const lenis = new Lenis({
      duration: 1.15,
      smoothWheel: true,
    });
    lenisRef.current = lenis;

    // Cancel footer auto-scroll immediately when the user scrolls upward (750ms cooldown).
    const cancelAutoScroll = () => {
      lastScrollUpAtRef.current = performance.now();
      if (followBottomUntilRef.current > 0) {
        followBottomUntilRef.current = 0;
        lenis.stop();
        lenis.start();
      }
    };
    const onWheel = (e: WheelEvent) => {
      if (e.deltaY < 0) cancelAutoScroll();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowUp" || e.key === "PageUp" || e.key === "Home") {
        cancelAutoScroll();
      }
    };
    const onTouchStart = () => {
      cancelAutoScroll();
    };
    window.addEventListener("wheel", onWheel, { passive: true, capture: true });
    window.addEventListener("keydown", onKeyDown, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });

    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      if (performance.now() < followBottomUntilRef.current) {
        lenis.resize();
        const bottomY = Math.max(
          0,
          document.documentElement.scrollHeight - window.innerHeight
        );
        if (Math.abs(bottomY - lastBottomTargetRef.current) >= 2) {
          lastBottomTargetRef.current = bottomY;
          lenis.scrollTo(bottomY, {
            duration: 0.65,
            easing: (k) => 1 - Math.pow(1 - k, 3),
          });
        }
      }
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("wheel", onWheel, { capture: true });
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("touchstart", onTouchStart);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  const shouldBlockAutoReveal = useCallback(
    () => performance.now() - lastScrollUpAtRef.current < 750,
    []
  );

  const handleRevealLetter = useCallback(() => {
    if (performance.now() - lastScrollUpAtRef.current < 750) return;
    const lenis = lenisRef.current;
    followBottomUntilRef.current = performance.now() + 850;
    lastBottomTargetRef.current = -1;
    if (lenis) {
      lenis.resize();
      const bottomY = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight
      );
      lastBottomTargetRef.current = bottomY;
      lenis.scrollTo(bottomY, {
        duration: 0.75,
        easing: (k) => 1 - Math.pow(1 - k, 3),
      });
    } else {
      window.scrollTo({
        top: document.documentElement.scrollHeight,
        behavior: "smooth",
      });
    }
  }, []);

  const isEn = locale === "en";
  const vtubelWorks = content.showcaseItems.filter((w) => w.category === "vtubel");
  const fanartWorks = content.showcaseItems.filter((w) => w.category === "fanart");

  const routeLinks = [
    { id: "artists", label: isEn ? "Artists" : "Họa sĩ", to: "/artists", widthClass: "w-[56px]" },
    {
      id: "community",
      label: isEn ? "Community" : "Cộng đồng",
      to: "/community",
      widthClass: "w-[80px]",
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] text-[var(--foreground)] relative">
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden opacity-55">
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="none"
          className="h-full w-full"
          aria-hidden="true"
        >
          <g fill="none" stroke="#c3daec" strokeWidth="0.9">
            <path d="M-60 140 C 260 60, 520 250, 860 155 C 1140 75, 1310 210, 1520 135" />
            <path d="M-60 275 C 290 190, 560 380, 900 280 C 1170 200, 1340 330, 1520 265" />
            <path d="M-60 420 C 310 340, 590 520, 935 420 C 1195 345, 1360 465, 1520 410" />
            <path d="M-60 590 C 340 510, 620 675, 975 575 C 1225 505, 1380 615, 1520 565" />
            <ellipse cx="1110" cy="210" rx="210" ry="74" strokeOpacity="0.45" />
            <ellipse cx="290" cy="480" rx="240" ry="82" strokeOpacity="0.4" />
          </g>
        </svg>
      </div>

      <div className="sticky top-0 z-40">
        <AnnouncementBanner />
        <header className="border-b border-[var(--border)] bg-[var(--background)]/88 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-4 md:grid md:grid-cols-[1fr_auto_1fr] md:gap-3 sm:px-10">
            <Link to="/" className="group flex shrink-0 items-center gap-2 justify-self-start sm:gap-2.5">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[var(--secondary)] text-[var(--primary)] transition-transform duration-200 group-hover:scale-105">
                <SealMonogram className="h-4 w-4" />
              </span>
              <span className="font-serif-editorial text-xl font-semibold tracking-tight text-[var(--foreground)] sm:text-2xl">
                {siteConfig.brandName}
              </span>
            </Link>

            <nav className="hidden items-center justify-center gap-3 justify-self-center text-xs font-medium text-[var(--muted-foreground)] md:flex">
              <Link
                to="/gallery"
                className="inline-flex w-[84px] items-center justify-center gap-1 whitespace-nowrap transition-colors hover:text-[var(--foreground)]"
              >
                <GooeyBlurText text={t.nav.archive} variant="ui" align="center" />
                <ArrowUpRight className="h-3 w-3 shrink-0" />
              </Link>
              {routeLinks.map((item) => (
                <Link
                  key={item.id}
                  to={item.to}
                  className={`inline-flex ${item.widthClass} justify-center whitespace-nowrap transition-colors hover:text-[var(--foreground)]`}
                >
                  <GooeyBlurText text={item.label} variant="ui" align="center" />
                </Link>
              ))}
              <a
                href="#memories-albums"
                className="inline-flex w-[68px] justify-center whitespace-nowrap transition-colors hover:text-[var(--foreground)]"
              >
                <GooeyBlurText text={t.nav.memories} variant="ui" align="center" />
              </a>
            </nav>

            <div className="flex items-center justify-end gap-2 justify-self-end">
              <Button
                asChild
                size="sm"
                variant="outline"
                className="hidden w-[136px] justify-center lg:inline-flex"
              >
                <Link to="/gallery">
                  <GooeyBlurText text={t.nav.enterGallery} variant="ui" align="center" />
                </Link>
              </Button>
              <AuthMenu />
              <LanguageToggle />
            </div>
          </div>
        </header>
      </div>

      <main className="relative z-10 flex-1">
        <section className="mx-auto max-w-6xl px-6 sm:px-10 pt-14 pb-20 sm:pt-20 sm:pb-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
              className="lg:col-span-6 space-y-6"
            >
              <div className="flex items-center gap-3">
                <GooeyBlurText
                  text={content.hero.eyebrow}
                  variant="ui"
                  animateOnMount
                  className="min-w-[266px] font-mono-code text-[11px] tracking-wider uppercase text-[var(--primary)]"
                />
                <span className="h-px w-8 shrink-0 bg-[var(--border-strong)]" />
                <span className="shrink-0 text-xs" title="VTubel Oshi Mark">
                  {siteConfig.oshiMark}
                </span>
              </div>

              <h1 className="font-serif-editorial text-4xl sm:text-5xl lg:text-[58px] leading-[1.08] tracking-tight text-[var(--foreground)]">
                <GooeyBlurText
                  as="div"
                  text={content.hero.headlineLine1}
                  variant="display"
                  animateOnMount
                  className="sm:whitespace-nowrap"
                />
                <GooeyBlurText
                  as="div"
                  text={content.hero.headlineItalic}
                  variant="display"
                  animateOnMount
                  delayOffsetMs={110}
                  className="italic text-[var(--primary)] sm:whitespace-nowrap"
                />
              </h1>

              <GooeyBlurText
                as="p"
                text={content.hero.description}
                variant="body"
                animateOnMount
                delayOffsetMs={170}
                className="min-h-[3.75rem] max-w-md text-sm leading-relaxed text-[var(--muted-foreground)]"
              />

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button asChild size="lg" className="w-[184px] justify-center">
                  <Link to="/gallery">
                    <GooeyBlurText text={content.hero.primaryButton} variant="ui" align="center" />
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="lg" className="w-[152px] justify-center">
                  <a href="#memories-albums">
                    <GooeyBlurText text={content.hero.secondaryButton} variant="ui" align="center" />
                  </a>
                </Button>
              </div>

              <div className="pt-6 border-t border-[var(--border)] grid grid-cols-3 gap-4 max-w-md">
                <div>
                  <GooeyBlurText
                    as="div"
                    text={t.welcome.index1Label}
                    variant="ui"
                    className="font-mono-code text-[11px] text-[var(--subtle-foreground)]"
                  />
                  <GooeyBlurText
                    as="div"
                    text={t.welcome.index1Title}
                    variant="ui"
                    className="mt-0.5 text-xs font-medium"
                  />
                </div>
                <div>
                  <GooeyBlurText
                    as="div"
                    text={t.welcome.index2Label}
                    variant="ui"
                    className="font-mono-code text-[11px] text-[var(--subtle-foreground)]"
                  />
                  <GooeyBlurText
                    as="div"
                    text={t.welcome.index2Title}
                    variant="ui"
                    className="mt-0.5 text-xs font-medium"
                  />
                </div>
                <div>
                  <GooeyBlurText
                    as="div"
                    text={t.welcome.index3Label}
                    variant="ui"
                    className="font-mono-code text-[11px] text-[var(--subtle-foreground)]"
                  />
                  <GooeyBlurText
                    as="div"
                    text={t.welcome.index3Title}
                    variant="ui"
                    className="mt-0.5 text-xs font-medium"
                  />
                </div>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 22 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.75, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
              className="lg:col-span-6 grid grid-cols-12 gap-4 sm:gap-5 items-start"
            >
              <div className="col-span-7">
                <TiltArtworkFrame
                  artwork={content.showcaseItems[0]}
                  onSelect={(art) => setSelectedArtworkId(art.id)}
                />
              </div>
              <div className="col-span-5 pt-8 sm:pt-14 space-y-4">
                <TiltArtworkFrame
                  artwork={content.showcaseItems[1]}
                  onSelect={(art) => setSelectedArtworkId(art.id)}
                />
                <div className="rounded-xl border border-[var(--border)] bg-[var(--card)]/75 p-3.5 backdrop-blur-xs">
                  <GooeyBlurText
                    as="div"
                    text={t.welcome.curatorNoteLabel}
                    variant="ui"
                    className="font-mono-code text-[10px] uppercase tracking-wider text-[var(--subtle-foreground)]"
                  />
                  <GooeyBlurText
                    as="p"
                    text={t.welcome.curatorNoteText}
                    variant="body"
                    className="mt-1 text-xs leading-relaxed text-[var(--muted-foreground)]"
                  />
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        <section
          id="curated-spaces"
          className="border-t border-[var(--border)] bg-[var(--card)]/45 py-20"
        >
          <div className="mx-auto max-w-6xl px-6 sm:px-10">
            <Tabs defaultValue="all" className="w-full">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 pb-8 border-b border-[var(--border)]">
                <div className="w-full space-y-2 max-w-xl">
                  <GooeyBlurText
                    as="div"
                    text={content.sections.spacesEyebrow}
                    variant="ui"
                    className="font-mono-code text-[11px] uppercase tracking-wider text-[var(--primary)]"
                  />
                  <GooeyBlurText
                    as="h2"
                    text={content.sections.spacesTitle}
                    variant="display"
                    className="font-serif-editorial text-3xl sm:text-4xl text-[var(--foreground)]"
                  />
                  <GooeyBlurText
                    as="p"
                    text={content.sections.spacesDescription}
                    variant="body"
                    className="min-h-[1.5rem] text-xs sm:text-sm leading-relaxed text-[var(--muted-foreground)]"
                  />
                </div>

                <TabsList className="shrink-0">
                  <TabsTrigger value="all" className="w-[72px]">
                    <GooeyBlurText text={t.welcome.allSelected} variant="ui" align="center" />
                  </TabsTrigger>
                  <TabsTrigger value="vtubel" className="w-[108px]">
                    <GooeyBlurText text={t.welcome.vtubelArt} variant="ui" align="center" />
                  </TabsTrigger>
                  <TabsTrigger value="fanart" className="w-[72px]">
                    <GooeyBlurText text={t.welcome.fanart} variant="ui" align="center" />
                  </TabsTrigger>
                </TabsList>
              </div>

              <TabsContent value="all" className="pt-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {content.showcaseItems.map((item) => (
                    <TiltArtworkFrame
                      key={item.id}
                      artwork={item}
                      onSelect={(art) => setSelectedArtworkId(art.id)}
                    />
                  ))}
                </div>
              </TabsContent>

              <TabsContent value="vtubel" className="pt-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {vtubelWorks.map((item) => (
                    <TiltArtworkFrame
                      key={item.id}
                      artwork={item}
                      onSelect={(art) => setSelectedArtworkId(art.id)}
                    />
                  ))}
                </div>
              </TabsContent>

              <TabsContent value="fanart" className="pt-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {fanartWorks.map((item) => (
                    <TiltArtworkFrame
                      key={item.id}
                      artwork={item}
                      onSelect={(art) => setSelectedArtworkId(art.id)}
                    />
                  ))}
                </div>
              </TabsContent>
            </Tabs>
          </div>
        </section>

        <section id="memories-albums" className="border-t border-[var(--border)] py-20">
          <div className="mx-auto max-w-6xl px-6 sm:px-10 space-y-10">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="w-full space-y-2 max-w-xl">
                <div className="flex items-center gap-2">
                  <GooeyBlurText
                    text={content.sections.memoriesEyebrow}
                    variant="ui"
                    className="min-w-[188px] font-mono-code text-[11px] uppercase tracking-wider text-[var(--primary)]"
                  />
                  <Badge variant="gold" className="w-[132px] justify-center">
                    <GooeyBlurText text={t.welcome.curatedChapters} variant="ui" align="center" />
                  </Badge>
                </div>
                <GooeyBlurText
                  as="h2"
                  text={content.sections.memoriesTitle}
                  variant="display"
                  className="font-serif-editorial text-3xl sm:text-4xl text-[var(--foreground)]"
                />
                <GooeyBlurText
                  as="p"
                  text={content.sections.memoriesDescription}
                  variant="body"
                  className="min-h-[1.5rem] text-xs sm:text-sm leading-relaxed text-[var(--muted-foreground)]"
                />
              </div>

              <Button asChild variant="ghost" size="sm" className="w-[176px] shrink-0 justify-end">
                <Link to="/gallery?album=anniversary">
                  <GooeyBlurText text={t.welcome.openFullArchive} variant="ui" align="right" />
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                </Link>
              </Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {content.memoryAlbums.map((album) => (
                <MemoryFolderCard
                  key={album.id}
                  album={album}
                  liveCount={meta?.albums[album.id]}
                />
              ))}
            </div>
          </div>
        </section>
      </main>

      <div className="relative z-20">
        <LetterDrawerFooter
          onRevealLetter={handleRevealLetter}
          shouldBlockAutoReveal={shouldBlockAutoReveal}
        />
      </div>

      <ArtworkPreviewDialog
        artwork={selectedArtwork}
        artworks={content.showcaseItems}
        onNavigate={(next) => setSelectedArtworkId(next.id)}
        onClose={() => setSelectedArtworkId(null)}
      />
    </div>
  );
}
