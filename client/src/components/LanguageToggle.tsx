import { useId } from "react";
import { Globe } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useI18n } from "@/i18n/I18nContext";
import type { Locale } from "@/i18n/translations";
import { cn } from "@/lib/utils";

const OPTIONS: ReadonlyArray<{ code: Locale; label: string }> = [
  { code: "vi", label: "VI" },
  { code: "en", label: "EN" },
];

export function LanguageToggle({ className = "" }: { className?: string }) {
  const { locale, toggleLocale, t } = useI18n();
  const reducedMotion = useReducedMotion();
  const pillLayoutId = useId();

  return (
    <motion.button
      type="button"
      onClick={toggleLocale}
      whileTap={reducedMotion ? undefined : { scale: 0.96 }}
      aria-label={`${t.langLabel} (${locale === "vi" ? "VI → EN" : "EN → VI"})`}
      title={locale === "vi" ? "Chuyển sang Tiếng Anh (EN)" : "Switch to Vietnamese (VI)"}
      className={cn(
        "relative inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full border border-[var(--border-strong)] bg-[var(--card)]/92 p-0.5 shadow-2xs backdrop-blur-xs select-none transition-colors hover:border-[#8bb4d8] hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
        className
      )}
    >
      <motion.span
        aria-hidden="true"
        animate={reducedMotion ? { rotate: 0 } : { rotate: locale === "en" ? 180 : 0 }}
        transition={{ type: "spring", stiffness: 280, damping: 22 }}
        className="mx-1.5 inline-flex items-center justify-center text-[var(--primary)]/85"
      >
        <Globe className="h-3.5 w-3.5" strokeWidth={1.65} />
      </motion.span>

      <span className="relative flex items-center">
        {OPTIONS.map((opt) => {
          const active = locale === opt.code;
          return (
            <span
              key={opt.code}
              className={cn(
                "relative z-10 inline-flex h-6.5 w-8 items-center justify-center rounded-full font-mono-code text-[10.5px] font-medium transition-colors duration-200",
                active ? "text-[var(--primary-foreground)]" : "text-[var(--muted-foreground)]"
              )}
            >
              {active && (
                <motion.span
                  layoutId={`lang-pill-${pillLayoutId}`}
                  transition={
                    reducedMotion
                      ? { duration: 0.08 }
                      : { type: "spring", stiffness: 460, damping: 32, mass: 0.72 }
                  }
                  className="absolute inset-0 -z-10 rounded-full bg-[var(--primary)] shadow-[0_2px_8px_-2px_rgba(29,91,140,0.45)]"
                />
              )}
              {opt.label}
            </span>
          );
        })}
      </span>
    </motion.button>
  );
}
