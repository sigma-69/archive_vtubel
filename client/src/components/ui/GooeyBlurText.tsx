import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export type GooeyBlurVariant = "display" | "body" | "ui";

type SupportedTag = "span" | "p" | "h1" | "h2" | "h3" | "div";

interface VariantSpec {
  filterId: string;
  gooeyDuration: number;
  maxBlurOut: number;
  bridgePeak: number;
  enterDelay: number;
  wordDuration: number;
  maxStagger: number;
  maxSpread: number;
  enterBlur: number;
  enterShiftY: number;
}

const VARIANT_SPECS: Record<GooeyBlurVariant, VariantSpec> = {
  display: {
    filterId: "gooey-text-melt",
    gooeyDuration: 470,
    maxBlurOut: 16,
    bridgePeak: 0.54,
    enterDelay: 95,
    wordDuration: 420,
    maxStagger: 46,
    maxSpread: 260,
    enterBlur: 8,
    enterShiftY: 7,
  },
  body: {
    filterId: "gooey-text-melt-soft",
    gooeyDuration: 380,
    maxBlurOut: 12,
    bridgePeak: 0.42,
    enterDelay: 65,
    wordDuration: 360,
    maxStagger: 28,
    maxSpread: 185,
    enterBlur: 6.5,
    enterShiftY: 5.5,
  },
  ui: {
    filterId: "gooey-text-melt-soft",
    gooeyDuration: 310,
    maxBlurOut: 9,
    bridgePeak: 0.36,
    enterDelay: 45,
    wordDuration: 300,
    maxStagger: 24,
    maxSpread: 95,
    enterBlur: 5,
    enterShiftY: 4,
  },
};

/**
 * Shared SVG alpha-threshold filters mounted once at the app root.
 * Extended filter bounds prevent clipping blur halos on tall display glyphs.
 */
export function GooeyTextFilterDefs() {
  return (
    <svg
      width="0"
      height="0"
      className="pointer-events-none fixed h-0 w-0 overflow-hidden"
      aria-hidden="true"
    >
      <defs>
        <filter
          id="gooey-text-melt"
          x="-20%"
          y="-65%"
          width="140%"
          height="230%"
          colorInterpolationFilters="sRGB"
        >
          <feColorMatrix
            in="SourceGraphic"
            type="matrix"
            values="1 0 0 0 0
                    0 1 0 0 0
                    0 0 1 0 0
                    0 0 0 185 -78"
          />
        </filter>
        <filter
          id="gooey-text-melt-soft"
          x="-20%"
          y="-65%"
          width="140%"
          height="230%"
          colorInterpolationFilters="sRGB"
        >
          <feColorMatrix
            in="SourceGraphic"
            type="matrix"
            values="1 0 0 0 0
                    0 1 0 0 0
                    0 0 1 0 0
                    0 0 0 46 -17"
          />
        </filter>
      </defs>
    </svg>
  );
}

interface GooeyBlurTextProps {
  text: string;
  as?: SupportedTag;
  variant?: GooeyBlurVariant;
  align?: "left" | "center" | "right";
  /** Keep exiting overlay on a single line (defaults to true for `ui` variant). */
  singleLine?: boolean;
  /** Play the staggered word entrance on initial mount. */
  animateOnMount?: boolean;
  delayOffsetMs?: number;
  className?: string;
}

/**
 * Transitions text with an SVG gooey melt exit on an absolute overlay (zero layout shift)
 * paired with a staggered word blur entrance, collapsing back to plain text at rest.
 */
export function GooeyBlurText({
  text,
  as = "span",
  variant = "display",
  align = "left",
  singleLine,
  animateOnMount = false,
  delayOffsetMs = 0,
  className,
}: GooeyBlurTextProps) {
  const reducedMotion = useReducedMotion();
  const skipMotion = Boolean(reducedMotion);
  const spec = VARIANT_SPECS[variant];
  const keepSingleLine = singleLine ?? variant === "ui";

  const [phase, setPhase] = useState<{
    value: string;
    exiting: string | null;
    runId: number;
    animating: boolean;
  }>(() => ({
    value: text,
    exiting: null,
    runId: animateOnMount && !skipMotion ? 1 : 0,
    animating: animateOnMount && !skipMotion,
  }));

  if (text !== phase.value) {
    if (skipMotion) {
      setPhase({
        value: text,
        exiting: null,
        runId: phase.runId,
        animating: false,
      });
    } else {
      setPhase((prev) => ({
        value: text,
        exiting: prev.value,
        runId: prev.runId + 1,
        animating: true,
      }));
    }
  }

  const exitTextRef = useRef<HTMLSpanElement | null>(null);
  const bridgeTextRef = useRef<HTMLSpanElement | null>(null);

  const tokens = useMemo(() => {
    const parts = phase.value.split(/(\s+)/);
    const items: Array<{ part: string; isSpace: boolean; wordIndex: number }> = [];
    let wordCount = 0;
    for (const part of parts) {
      const isSpace = /^\s+$/.test(part) || part.length === 0;
      items.push({ part, isSpace, wordIndex: isSpace ? -1 : wordCount });
      if (!isSpace) wordCount += 1;
    }
    return { items, wordCount };
  }, [phase.value]);

  const stepMs =
    tokens.wordCount > 1
      ? Math.min(spec.maxStagger, Math.round(spec.maxSpread / (tokens.wordCount - 1)))
      : 0;

  const baseEnterDelay =
    (phase.exiting !== null ? spec.enterDelay : 0) + delayOffsetMs;

  useEffect(() => {
    if (!phase.animating || skipMotion) return;

    const currentRun = phase.runId;
    const hasExit = phase.exiting !== null;
    const waveTotal =
      baseEnterDelay +
      Math.max(0, tokens.wordCount - 1) * stepMs +
      spec.wordDuration;
    const totalDuration = Math.max(hasExit ? spec.gooeyDuration : 0, waveTotal) + 50;

    let rafId = 0;
    if (hasExit) {
      const start = performance.now();
      const tick = (now: number) => {
        const f = Math.min(1, (now - start) / spec.gooeyDuration);
        const inv = 1 - f;

        const outEl = exitTextRef.current;
        if (outEl) {
          const blurOut =
            inv > 0.01 ? Math.min(7.5 / inv - 7.5, spec.maxBlurOut) : spec.maxBlurOut;
          outEl.style.filter = `blur(${blurOut.toFixed(2)}px)`;
          outEl.style.opacity = String(Math.pow(inv, 0.45));
          outEl.style.transform = `translate3d(0, ${(-2.5 * f).toFixed(2)}px, 0)`;
        }

        const bridgeEl = bridgeTextRef.current;
        if (bridgeEl) {
          const bridgeProgress = Math.min(1, f / 0.62);
          const envelope = Math.sin(bridgeProgress * Math.PI);
          const blurBridge = Math.max(2.5, spec.maxBlurOut * 0.78 * (1 - f * 0.7));
          bridgeEl.style.filter = `blur(${blurBridge.toFixed(2)}px)`;
          bridgeEl.style.opacity = (envelope * spec.bridgePeak).toFixed(3);
        }

        if (f < 1) {
          rafId = requestAnimationFrame(tick);
        } else {
          if (outEl) outEl.style.opacity = "0";
          if (bridgeEl) bridgeEl.style.opacity = "0";
        }
      };
      rafId = requestAnimationFrame(tick);
    }

    const doneTimer = window.setTimeout(() => {
      setPhase((prev) =>
        prev.runId === currentRun
          ? { ...prev, exiting: null, animating: false }
          : prev
      );
    }, totalDuration);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(doneTimer);
    };
  }, [
    phase.animating,
    phase.exiting,
    phase.runId,
    skipMotion,
    baseEnterDelay,
    tokens.wordCount,
    stepMs,
    spec.gooeyDuration,
    spec.maxBlurOut,
    spec.bridgePeak,
    spec.wordDuration,
  ]);

  const Tag = as;
  const isBlockTag = as !== "span";

  return (
    <Tag
      className={cn(
        "relative",
        isBlockTag ? "block" : "inline-block",
        className
      )}
    >
      {phase.animating && phase.exiting !== null && (
        <span
          key={`gooey-${phase.runId}`}
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute select-none",
            keepSingleLine
              ? align === "center"
                ? "top-0 left-1/2 -translate-x-1/2 whitespace-nowrap"
                : align === "right"
                  ? "top-0 right-0 whitespace-nowrap"
                  : "top-0 left-0 whitespace-nowrap"
              : "inset-0"
          )}
          style={{ filter: `url(#${spec.filterId})` }}
        >
          <span
            ref={exitTextRef}
            className="block will-change-[filter,opacity,transform]"
          >
            {phase.exiting}
          </span>
          <span
            ref={bridgeTextRef}
            className={cn(
              "pointer-events-none absolute block opacity-0 will-change-[filter,opacity]",
              keepSingleLine
                ? align === "center"
                  ? "top-0 left-1/2 -translate-x-1/2 whitespace-nowrap"
                  : align === "right"
                    ? "top-0 right-0 whitespace-nowrap"
                    : "top-0 left-0 whitespace-nowrap"
                : "inset-0"
            )}
          >
            {phase.value}
          </span>
        </span>
      )}

      {phase.animating ? (
        <span key={`wave-${phase.runId}`} aria-label={phase.value}>
          {tokens.items.map((tok, i) =>
            tok.isSpace ? (
              tok.part
            ) : (
              <span
                key={`${phase.runId}-${i}`}
                aria-hidden="true"
                className="gbt-word"
                style={
                  {
                    "--gbt-dur": `${spec.wordDuration}ms`,
                    "--gbt-delay": `${baseEnterDelay + tok.wordIndex * stepMs}ms`,
                    "--gbt-blur": `${spec.enterBlur}px`,
                    "--gbt-shift": `${spec.enterShiftY}px`,
                  } as CSSProperties
                }
              >
                {tok.part}
              </span>
            )
          )}
        </span>
      ) : (
        phase.value
      )}
    </Tag>
  );
}
