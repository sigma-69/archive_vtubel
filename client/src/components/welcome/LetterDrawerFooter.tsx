import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  SealMonogram,
  TWEMOJI_SEAL_BODY_PATH,
  TWEMOJI_SEAL_FLIPPER_LEFT_PATH,
  TWEMOJI_SEAL_FLIPPER_RIGHT_PATH,
} from "@/components/icons/SealMonogram";
import { GooeyBlurText } from "@/components/ui/GooeyBlurText";
import { DeskEnvelopeScene } from "@/components/welcome/DeskEnvelopeScene";
import { getSiteContent, siteConfig } from "@/config/siteConfig";
import { useI18n } from "@/i18n/I18nContext";

export function LetterDrawerFooter({
  onRevealLetter,
  shouldBlockAutoReveal,
}: {
  onRevealLetter?: () => void;
  shouldBlockAutoReveal?: () => boolean;
}) {
  const { locale, t } = useI18n();
  const content = getSiteContent(locale);
  const [isOpen, setIsOpen] = useState(false);
  // Trigger auto-scroll at most once per hover visit so scrolling back up isn't hijacked.
  const hasAutoScrolledRef = useRef(false);

  const openAndRevealOnce = () => {
    if (shouldBlockAutoReveal?.()) return;
    setIsOpen(true);
    if (!hasAutoScrolledRef.current) {
      hasAutoScrolledRef.current = true;
      onRevealLetter?.();
    }
  };

  const handleFooterLeave = () => {
    setIsOpen(false);
    hasAutoScrolledRef.current = false;
  };

  const toggleDrawer = () => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next) {
        hasAutoScrolledRef.current = true;
        onRevealLetter?.();
      } else {
        hasAutoScrolledRef.current = false;
      }
      return next;
    });
  };

  return (
    <footer
      className="relative w-full select-none"
      onMouseLeave={handleFooterLeave}
    >
      <div
        onMouseEnter={openAndRevealOnce}
        className="h-8 w-full cursor-pointer"
        aria-hidden="true"
      />

      <div
        onMouseEnter={openAndRevealOnce}
        className="relative w-full overflow-hidden transition-[max-height] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{ maxHeight: isOpen ? "430px" : "0px" }}
      >
        <DeskEnvelopeScene isOpen={isOpen} />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-gradient-to-b from-white/95 to-[#9cb9d1]" />
      </div>

      <div className="relative w-full border-t border-[var(--border-strong)] bg-[var(--surface-paper)] px-6 sm:px-12 pt-4 pb-3">
        <div
          onMouseEnter={openAndRevealOnce}
          onClick={toggleDrawer}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              toggleDrawer();
            }
          }}
          aria-label={t.welcome.toggleDrawerAria}
          className="mx-auto mb-8 relative h-[28px] w-[176px] rounded-full drawer-pill-slot cursor-pointer flex items-center justify-center"
        >
          <div
            className="drawer-pill-handle relative h-full w-full rounded-full overflow-hidden flex items-center justify-end pr-4"
            style={{
              opacity: isOpen ? 1 : 0,
              transform: isOpen
                ? "perspective(320px) rotateX(0deg) translateY(0px) scale(1)"
                : "perspective(320px) rotateX(-68deg) translateY(-4px) scale(0.94)",
            }}
          >
            <div className="pointer-events-none absolute -inset-y-2 left-12 w-16 rotate-25 bg-white/65 blur-[2px]" />
            <SealMonogram className="h-3.5 w-3.5 text-[#5e83a4] opacity-70" />
          </div>
        </div>

        <div className="mx-auto max-w-6xl grid grid-cols-2 sm:grid-cols-12 gap-y-6 gap-x-6 pb-6 text-xs">
          <div className="col-span-2 sm:col-span-5 space-y-2">
            <div className="font-mono-code text-[11px] font-medium tracking-wider uppercase text-[var(--primary)]">
              {siteConfig.copyright}
            </div>
            <div className="text-xs leading-relaxed text-[var(--muted-foreground)]">
              <GooeyBlurText as="div" text={content.footerTagline[0]} variant="body" />
              <GooeyBlurText as="div" text={content.footerTagline[1]} variant="body" />
            </div>
            <div className="font-mono-code text-[11px] font-medium text-[var(--foreground)]/80">
              <GooeyBlurText text={content.websiteCredit} variant="ui" />
            </div>
            <div
              className="pt-0.5 text-xs tracking-widest"
              aria-label="Oshi mark"
            >
              {siteConfig.oshiMark}
            </div>
          </div>

          {content.footerColumns.map((col, colIdx) => (
            <div
              key={colIdx}
              className="col-span-1 sm:col-span-2 last:sm:col-span-3 space-y-2"
            >
              <GooeyBlurText
                as="div"
                text={col.heading}
                variant="ui"
                className="text-xs font-medium text-[var(--foreground)]"
              />
              <ul className="space-y-1.5">
                {col.links.map((lnk, lnkIdx) => {
                  const isExternal = /^https?:\/\//i.test(lnk.to);
                  return (
                    <li key={`${colIdx}-${lnkIdx}`}>
                      {isExternal ? (
                        <a
                          href={lnk.to}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors"
                        >
                          <GooeyBlurText text={lnk.label} variant="ui" />
                        </a>
                      ) : (
                        <Link
                          to={lnk.to}
                          className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors"
                        >
                          <GooeyBlurText text={lnk.label} variant="ui" />
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        <div className="mx-auto max-w-6xl pt-2 select-none pointer-events-none">
          <svg
            viewBox="0 0 1160 156"
            className="w-full h-auto block overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <filter
                id="footerLetterpress3D"
                x="-8%"
                y="-20%"
                width="116%"
                height="145%"
              >
                <feDropShadow
                  dx="2"
                  dy="2.4"
                  stdDeviation="1.1"
                  floodColor="#ffffff"
                  floodOpacity="1"
                  result="whiteDrop"
                />
                <feOffset
                  in="SourceAlpha"
                  dx="-2"
                  dy="-2"
                  result="darkOff"
                />
                <feGaussianBlur
                  in="darkOff"
                  stdDeviation="1"
                  result="darkBlur"
                />
                <feFlood
                  floodColor="#3f6a8f"
                  floodOpacity="0.78"
                  result="darkColor"
                />
                <feComposite
                  in="darkColor"
                  in2="darkBlur"
                  operator="in"
                  result="darkBevel"
                />

                <feOffset in="SourceAlpha" dx="2" dy="2.2" result="lightOff" />
                <feGaussianBlur
                  in="lightOff"
                  stdDeviation="1.2"
                  result="lightBlur"
                />
                <feComposite
                  in="SourceAlpha"
                  in2="lightBlur"
                  operator="out"
                  result="innerHighlightMask"
                />
                <feFlood
                  floodColor="#ffffff"
                  floodOpacity="0.95"
                  result="lightColor"
                />
                <feComposite
                  in="lightColor"
                  in2="innerHighlightMask"
                  operator="in"
                  result="innerLight"
                />

                <feFlood floodColor="#d3e3f1" result="paperFill" />
                <feComposite
                  in="paperFill"
                  in2="SourceAlpha"
                  operator="in"
                  result="baseShape"
                />

                <feMerge>
                  <feMergeNode in="darkBevel" />
                  <feMergeNode in="whiteDrop" />
                  <feMergeNode in="baseShape" />
                  <feMergeNode in="innerLight" />
                </feMerge>
              </filter>
            </defs>

            <g filter="url(#footerLetterpress3D)">
              <g transform="translate(28, 12) scale(3.85)">
                <path d={TWEMOJI_SEAL_FLIPPER_LEFT_PATH} />
                <path d={TWEMOJI_SEAL_BODY_PATH} />
                <path d={TWEMOJI_SEAL_FLIPPER_RIGHT_PATH} />
              </g>

              <text
                x="226"
                y="126"
                className="font-serif-editorial"
                fontSize="150"
                fontWeight="700"
                letterSpacing="-1"
              >
                {siteConfig.footerWordmark}
              </text>
            </g>
          </svg>
        </div>
      </div>
    </footer>
  );
}
