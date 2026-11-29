import { useEffect } from "react";
import { BookOpen, Image as ImageIcon, Sparkles } from "lucide-react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { SealMonogram } from "@/components/icons/SealMonogram";
import { useI18n } from "@/i18n/I18nContext";

export type SealMood = "idle" | "looking" | "covering" | "peeking" | "sad" | "happy";

export interface SealState {
  mood: SealMood;
  /** Normalized 0..1 caret progress used to tilt the mascot while typing. */
  lookProgress: number;
  /** Incremented on auth error or success to replay reactions. */
  triggerKey: number;
}

export const DEFAULT_SEAL_STATE: SealState = {
  mood: "idle",
  lookProgress: 0.5,
  triggerKey: 0,
};

interface SealMascotProps {
  state: SealState;
  compact?: boolean;
  className?: string;
}

const SPRING_BODY = { type: "spring" as const, stiffness: 210, damping: 20, mass: 0.9 };

export function SealMascot({ state, compact = false, className = "" }: SealMascotProps) {
  const { t } = useI18n();
  const reducedMotion = useReducedMotion();
  const mood = state.mood;

  const rawPointerX = useMotionValue(0);
  const rawPointerY = useMotionValue(0);
  const smoothX = useSpring(rawPointerX, { stiffness: 130, damping: 20 });
  const smoothY = useSpring(rawPointerY, { stiffness: 130, damping: 20 });

  const tiltY = useTransform(smoothX, [-1, 1], [-14, 14]);
  const tiltX = useTransform(smoothY, [-1, 1], [9, -9]);

  const cardBackX = useTransform(smoothX, [-1, 1], [10, -10]);
  const cardBackY = useTransform(smoothY, [-1, 1], [7, -7]);
  const cardMidX = useTransform(smoothX, [-1, 1], [-8, 8]);
  const cardMidY = useTransform(smoothY, [-1, 1], [-6, 6]);

  useEffect(() => {
    if (reducedMotion || mood !== "idle") {
      rawPointerX.set(0);
      rawPointerY.set(0);
      return;
    }

    const onPointerMove = (e: PointerEvent) => {
      const nx = Math.max(-1, Math.min(1, (e.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2));
      const ny = Math.max(-1, Math.min(1, (e.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2));
      rawPointerX.set(nx);
      rawPointerY.set(ny);
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => window.removeEventListener("pointermove", onPointerMove);
  }, [mood, reducedMotion, rawPointerX, rawPointerY]);

  // Base Fluent 3D seal sprite faces left; rotateY flips it toward/away from the form.
  const lookTilt = (state.lookProgress - 0.5) * 8;

  const sealPose =
    mood === "covering"
      ? { rotateY: 0, rotateZ: -4, x: -10, y: 4, scale: 0.96 }
      : mood === "peeking"
        ? { rotateY: 156, rotateZ: 4, x: 6, y: -2, scale: 1.03 }
        : mood === "looking"
          ? {
              rotateY: 180,
              rotateZ: 2 + lookTilt * 0.45,
              x: 10,
              y: -2 + Math.abs(lookTilt) * 0.4,
              scale: 1.04,
            }
          : mood === "sad"
            ? {
                rotateY: 180,
                rotateZ: reducedMotion ? 0 : [0, -7, 7, -5, 5, -2, 0],
                x: reducedMotion ? 0 : [0, -9, 9, -6, 6, -2, 0],
                y: 4,
                scale: 0.96,
              }
            : mood === "happy"
              ? {
                  rotateY: 180,
                  rotateZ: reducedMotion ? 0 : [0, -5, 5, 0],
                  x: 0,
                  y: reducedMotion ? 0 : [0, -18, 0],
                  scale: reducedMotion ? 1.05 : [1, 1.08, 0.97, 1],
                }
              : { rotateY: 180, rotateZ: 0, x: 0, y: 0, scale: 1 };

  const sealTransition =
    mood === "sad"
      ? { duration: 0.48, ease: "easeInOut" as const }
      : mood === "happy"
        ? { duration: 0.62, repeat: Infinity, ease: "easeInOut" as const }
        : SPRING_BODY;

  if (compact) {
    return (
      <div className={`relative flex items-center justify-center select-none ${className}`}>
        <div className="relative flex h-32 w-full items-center justify-center" style={{ perspective: "800px" }}>
          <div aria-hidden="true" className="pointer-events-none absolute h-28 w-28 rounded-full bg-white/80 blur-xl" />
          <motion.img
            key={mood === "sad" ? `sad-m-${state.triggerKey}` : "seal-fluent-3d-m"}
            src="/emoji/seal-3d.png"
            alt={t.auth.sealAlt}
            draggable={false}
            initial={false}
            animate={sealPose}
            transition={sealTransition}
            className="relative z-10 h-28 w-28 object-contain drop-shadow-[0_10px_16px_rgba(32,74,112,0.16)]"
          />
        </div>
      </div>
    );
  }

  return (
    <div className={`relative flex flex-col items-center select-none ${className}`}>
      <div
        className="relative flex h-[290px] w-full max-w-[500px] items-center justify-center xl:h-[320px]"
        style={{ perspective: "960px" }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute h-64 w-64 rounded-full bg-white/80 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute h-[250px] w-[250px] rounded-full border border-[#b4d2ea]/65 bg-white/25 backdrop-blur-[2px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute h-[310px] w-[310px] rounded-full border border-dashed border-[#b4d2ea]/45"
        />

        <motion.div
          aria-hidden="true"
          style={{ x: cardBackX, y: cardBackY }}
          animate={reducedMotion ? undefined : { y: [0, -7, 0] }}
          transition={{ duration: 6.2, repeat: Infinity, ease: "easeInOut" }}
          className="pointer-events-none absolute top-3 left-2 z-0 w-36 -rotate-6 rounded-xl border border-white/90 bg-white/90 p-2 shadow-[0_14px_30px_-14px_rgba(26,68,108,0.22)] backdrop-blur-md xl:left-4 xl:w-40"
        >
          <div className="relative flex h-20 items-center justify-center overflow-hidden rounded-lg bg-gradient-to-br from-[#dcecf9] via-[#eef6fd] to-[#f8f3e3]">
            <SealMonogram className="h-9 w-9 text-[#5c94c4]/40" />
            <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#e3c66c] shadow-xs" />
          </div>
          <div className="mt-2 flex items-center justify-between px-0.5">
            <span className="font-mono text-[9px] font-medium tracking-wider text-[var(--muted-foreground)]">
              {t.auth.card01}
            </span>
            <ImageIcon className="h-2.5 w-2.5 text-[var(--primary)]/70" />
          </div>
        </motion.div>

        <motion.div
          aria-hidden="true"
          style={{ x: cardMidX, y: cardMidY }}
          animate={reducedMotion ? undefined : { y: [0, 7, 0] }}
          transition={{ duration: 5.6, repeat: Infinity, ease: "easeInOut", delay: 0.7 }}
          className="pointer-events-none absolute top-7 right-2 z-0 w-36 rotate-6 rounded-xl border border-white/90 bg-white/90 p-2 shadow-[0_14px_30px_-14px_rgba(26,68,108,0.2)] backdrop-blur-md xl:right-4 xl:w-40"
        >
          <div className="relative flex h-20 flex-col justify-between overflow-hidden rounded-lg bg-gradient-to-tr from-[#e4f0fb] via-[#f6faff] to-[#dcecf9] p-2.5">
            <div className="flex items-center justify-between">
              <span className="h-1.5 w-10 rounded-full bg-[#9dc3e2]/65" />
              <Sparkles className="h-3 w-3 text-[#d5b454]" />
            </div>
            <div className="space-y-1.5">
              <div className="h-1.5 w-full rounded-full bg-[#b8d4ec]/55" />
              <div className="h-1.5 w-2/3 rounded-full bg-[#b8d4ec]/40" />
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between px-0.5">
            <span className="font-mono text-[9px] font-medium tracking-wider text-[var(--muted-foreground)]">
              {t.auth.card02}
            </span>
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--primary)]/60" />
          </div>
        </motion.div>

        <motion.div
          aria-hidden="true"
          style={{ x: cardBackX, y: cardMidY }}
          animate={reducedMotion ? undefined : { y: [0, -5, 0] }}
          transition={{ duration: 5.2, repeat: Infinity, ease: "easeInOut", delay: 1.2 }}
          className="pointer-events-none absolute right-6 bottom-5 z-20 flex rotate-2 items-center gap-2 rounded-full border border-white/90 bg-white/90 px-3.5 py-1.5 shadow-[0_10px_24px_-10px_rgba(26,68,108,0.2)] backdrop-blur-md"
        >
          <span className="grid h-5 w-5 place-items-center rounded-full bg-[#eaf3fb] text-[var(--primary)]">
            <BookOpen className="h-3 w-3" />
          </span>
          <span className="font-mono text-[10px] font-medium tracking-wide text-[var(--foreground)]/85">
            {t.auth.card03}
          </span>
        </motion.div>

        <motion.img
          src="/emoji/blue-heart-3d.png"
          alt=""
          aria-hidden="true"
          draggable={false}
          className="pointer-events-none absolute bottom-12 left-14 z-20 h-7 w-7 drop-shadow-xs xl:left-16"
          animate={
            reducedMotion
              ? { opacity: 0.85 }
              : mood === "happy"
                ? { y: [0, -24, 0], scale: [0.95, 1.22, 0.95], rotate: [-12, -4, -12], opacity: 1 }
                : mood === "peeking"
                  ? { y: -6, scale: 1.08, rotate: -10, opacity: 1 }
                  : { y: [0, -8, 0], rotate: [-10, -4, -10], opacity: 0.88 }
          }
          transition={{
            duration: mood === "happy" ? 0.95 : 4.4,
            repeat: Infinity,
            ease: "easeInOut",
          }}
        />
        <motion.img
          src="/emoji/yellow-heart-3d.png"
          alt=""
          aria-hidden="true"
          draggable={false}
          className="pointer-events-none absolute top-14 left-[56%] z-20 h-6 w-6 drop-shadow-xs"
          animate={
            reducedMotion
              ? { opacity: 0.82 }
              : mood === "happy"
                ? { y: [0, -26, 0], scale: [0.9, 1.2, 0.9], rotate: [12, 4, 12], opacity: 1 }
                : mood === "peeking"
                  ? { y: -8, scale: 1.08, rotate: 14, opacity: 1 }
                  : { y: [0, -7, 0], rotate: [10, 16, 10], opacity: 0.84 }
          }
          transition={{
            duration: mood === "happy" ? 0.95 : 4.8,
            repeat: Infinity,
            delay: 0.35,
            ease: "easeInOut",
          }}
        />

        {!reducedMotion &&
          [0, 1].map((idx) => (
            <motion.div
              key={idx}
              aria-hidden="true"
              className="pointer-events-none absolute bottom-7 h-10 w-52 rounded-full border border-[#89b5da]/60"
              initial={false}
              animate={{ scale: [0.92, 1.26], opacity: [0.45, 0] }}
              transition={{
                duration: 3.8,
                repeat: Infinity,
                delay: idx * 1.9,
                ease: "easeOut",
              }}
            />
          ))}

        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-8 h-5 w-40 rounded-full bg-[#6d9bc2]/32 blur-md"
          animate={
            mood === "happy" && !reducedMotion
              ? { scale: [1, 0.76, 1], opacity: [0.36, 0.2, 0.36] }
              : { scale: [1, 0.92, 1], opacity: [0.35, 0.24, 0.35] }
          }
          transition={{
            duration: mood === "happy" ? 0.62 : 4.2,
            repeat: Infinity,
            ease: "easeInOut",
          }}
        />

        <motion.div
          style={{
            rotateX: tiltX,
            rotateY: tiltY,
            transformStyle: "preserve-3d",
          }}
          animate={reducedMotion || mood === "happy" ? { y: 0 } : { y: [0, -7, 0] }}
          transition={{ duration: 4.2, repeat: Infinity, ease: "easeInOut" }}
          className="relative z-10 flex items-center justify-center"
        >
          <motion.img
            key={mood === "sad" ? `sad-${state.triggerKey}` : "seal-fluent-3d"}
            src="/emoji/seal-3d.png"
            alt={t.auth.sealAlt}
            draggable={false}
            initial={false}
            animate={sealPose}
            transition={sealTransition}
            className="h-48 w-48 object-contain drop-shadow-[0_18px_24px_rgba(32,74,112,0.18)] xl:h-52 xl:w-52"
          />
        </motion.div>
      </div>
    </div>
  );
}
