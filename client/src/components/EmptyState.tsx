import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon?: ReactNode;
  code?: string;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

/** Canonical empty, filtered-out, or 404 placeholder surface shared across all pages. */
export function EmptyState({
  icon,
  code,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--card)]/85 px-6 py-16 text-center",
        className
      )}
    >
      <div className="mx-auto flex max-w-md flex-col items-center space-y-2.5">
        {icon && (
          <div className="mb-1 grid h-11 w-11 place-items-center rounded-full bg-[var(--secondary)] text-[var(--primary)]">
            {icon}
          </div>
        )}
        {code && (
          <div className="font-mono-code text-[11px] uppercase tracking-wider text-[var(--muted-foreground)]">
            {code}
          </div>
        )}
        <h2 className="font-serif-editorial text-2xl font-semibold text-[var(--foreground)] sm:text-3xl">
          {title}
        </h2>
        {description && (
          <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">{description}</p>
        )}
        {action && <div className="flex flex-wrap items-center justify-center gap-2 pt-3">{action}</div>}
      </div>
    </div>
  );
}
