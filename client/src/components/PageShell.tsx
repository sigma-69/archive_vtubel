import type { ReactNode } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { GooeyBlurText } from "@/components/ui/GooeyBlurText";
import { cn } from "@/lib/utils";

interface PageShellProps {
  children: ReactNode;
  className?: string;
  mainClassName?: string;
}

/**
 * Canonical layout shell for all inner application pages.
 * Keeps horizontal rhythm and container width (`max-w-6xl`) flush with `SiteHeader`.
 */
export function PageShell({ children, className, mainClassName }: PageShellProps) {
  return (
    <div className={cn("min-h-screen bg-[var(--background)] text-[var(--foreground)]", className)}>
      <SiteHeader />
      <main className={cn("mx-auto max-w-6xl px-6 py-8 sm:px-10 sm:py-10", mainClassName)}>
        {children}
      </main>
    </div>
  );
}

interface PageHeaderProps {
  title: string;
  description?: string;
  eyebrow?: string;
  actions?: ReactNode;
  className?: string;
}

/** Unified page heading bar shared across gallery, upload, account, community, and admin views. */
export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        "mb-8 flex flex-col justify-between gap-4 border-b border-[var(--border)] pb-6 sm:flex-row sm:items-end",
        className
      )}
    >
      <div className="min-w-0 max-w-2xl space-y-1.5">
        {eyebrow && (
          <GooeyBlurText
            as="div"
            text={eyebrow}
            variant="ui"
            animateOnMount
            className="font-mono-code text-[11px] uppercase tracking-wider text-[var(--primary)]"
          />
        )}
        <GooeyBlurText
          as="h1"
          text={title}
          variant="display"
          animateOnMount
          delayOffsetMs={eyebrow ? 60 : 0}
          className="font-serif-editorial text-4xl font-semibold tracking-tight text-[var(--foreground)]"
        />
        {description && (
          <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
