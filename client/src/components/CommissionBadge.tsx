import { useI18n } from "@/i18n/I18nContext";
import { cn } from "@/lib/utils";

interface CommissionBadgeProps {
  compact?: boolean;
  className?: string;
}

/** Unified emerald pill indicating an artist is currently accepting commissions. */
export function CommissionBadge({ compact = false, className }: CommissionBadgeProps) {
  const { locale } = useI18n();
  const isEn = locale === "en";

  const label = compact
    ? isEn
      ? "Commissions"
      : "Mở Commission"
    : isEn
      ? "Commissions Open"
      : "Đang mở Commission";

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#a9d4b8] bg-[#eaf7ef] px-2.5 py-0.5 text-[10.5px] font-medium text-[#1e6a3c]",
        className
      )}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#2f945a]" />
      <span>{label}</span>
    </span>
  );
}
