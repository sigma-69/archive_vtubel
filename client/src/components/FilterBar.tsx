import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function FilterBar({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mb-6 space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)]/85 p-4 shadow-[0_10px_28px_-24px_rgba(15,28,43,0.16)] backdrop-blur-xs",
        className
      )}
    >
      {children}
    </div>
  );
}

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  placeholder?: string;
  ariaLabel?: string;
  clearAriaLabel?: string;
  className?: string;
}

/** Standard h-9 search field with leading Search icon and single clear X button. */
export function SearchInput({
  value,
  onChange,
  onClear,
  placeholder,
  ariaLabel,
  clearAriaLabel = "Clear search",
  className,
}: SearchInputProps) {
  return (
    <div className={cn("relative", className)}>
      <Search
        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]"
        strokeWidth={1.6}
      />
      <Input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        className="h-9 pr-8 pl-9 text-xs [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => {
            onChange("");
            onClear?.();
          }}
          aria-label={clearAriaLabel}
          className="absolute inset-y-0 right-0 grid w-8 cursor-pointer place-items-center text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

const filterPillVariants = cva(
  "inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border font-medium transition-colors",
  {
    variants: {
      tone: {
        primary: "",
        gold: "",
        soft: "",
      },
      size: {
        md: "px-3 py-1 text-xs",
        sm: "px-2.5 py-0.5 text-[11px]",
      },
      active: {
        true: "",
        false: "",
      },
    },
    compoundVariants: [
      {
        tone: "primary",
        active: true,
        className: "border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]",
      },
      {
        tone: "primary",
        active: false,
        className:
          "border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:border-[var(--border-strong)] hover:text-[var(--foreground)]",
      },
      {
        tone: "gold",
        active: true,
        className: "border-[#c9b36b] bg-[#f4ebcd] text-[#5e4b16]",
      },
      {
        tone: "gold",
        active: false,
        className:
          "border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:border-[var(--border-strong)] hover:text-[var(--foreground)]",
      },
      {
        tone: "soft",
        active: true,
        className: "border-[var(--primary)] bg-[#e4f1fb] text-[var(--primary)]",
      },
      {
        tone: "soft",
        active: false,
        className:
          "border-[var(--border)] bg-[var(--surface-paper)] text-[var(--muted-foreground)] hover:border-[var(--border-strong)] hover:text-[var(--foreground)]",
      },
    ],
    defaultVariants: {
      tone: "primary",
      size: "md",
      active: false,
    },
  }
);

type FilterPillProps = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof filterPillVariants>;

/** Unified filter pill button shared across Gallery, Artists, Community, and Admin queues. */
export function FilterPill({ active = false, tone, size, className, children, ...props }: FilterPillProps) {
  return (
    <button
      type="button"
      className={cn(filterPillVariants({ tone, size, active }), className)}
      {...props}
    >
      {children}
    </button>
  );
}
