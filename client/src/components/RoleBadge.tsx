import { BadgeCheck, Crown, Palette, Settings2, Shield, UserRound } from "lucide-react";
import { useI18n } from "@/i18n/I18nContext";
import type { UserRole } from "@/lib/api";
import { cn } from "@/lib/utils";

interface RoleBadgeProps {
  role: UserRole;
  verified?: boolean;
  compact?: boolean;
  className?: string;
}

export function RoleBadge({ role, verified = false, compact = false, className }: RoleBadgeProps) {
  const { locale } = useI18n();
  const isEn = locale === "en";

  const labels: Record<UserRole, { base: string; verified?: string }> = isEn
    ? {
        superadmin: { base: "VTubel · Owner" },
        admin: { base: "System Admin" },
        mod: { base: "Moderator" },
        artist: { base: "Artist", verified: "Verified Artist" },
        user: { base: "Member", verified: "Verified Member" },
      }
    : {
        superadmin: { base: "VTubel · Quản trị tối cao" },
        admin: { base: "Quản trị hệ thống" },
        mod: { base: "Kiểm duyệt viên" },
        artist: { base: "Họa sĩ", verified: "Họa sĩ xác minh" },
        user: { base: "Thành viên", verified: "Thành viên xác minh" },
      };

  const text =
    verified && labels[role].verified ? labels[role].verified! : labels[role].base;

  const tone =
    role === "superadmin"
      ? "border-[#d8be74] bg-[#fbf4dd] text-[#6d5310]"
      : role === "admin"
        ? "border-[#c4c8e8] bg-[#eef0fb] text-[#353d7a]"
        : role === "mod"
          ? "border-[#9bc7c7] bg-[#e6f5f5] text-[#175959]"
          : role === "artist"
            ? verified
              ? "border-[#84b8e2] bg-[#e2f0fc] text-[#154c79]"
              : "border-[#bdd7ec] bg-[#eef6fc] text-[#285c87]"
            : verified
              ? "border-[#93c2e6] bg-[#e9f4fd] text-[#195382]"
              : "border-[var(--border-strong)] bg-[var(--surface-paper)] text-[var(--muted-foreground)]";

  const Icon =
    role === "superadmin"
      ? Crown
      : role === "admin"
        ? Settings2
        : role === "mod"
          ? Shield
          : role === "artist"
            ? verified
              ? BadgeCheck
              : Palette
            : verified
              ? BadgeCheck
              : UserRound;

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border font-medium whitespace-nowrap",
        compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-0.5 text-[11px]",
        tone,
        className
      )}
    >
      <Icon className={compact ? "h-3 w-3 shrink-0" : "h-3.5 w-3.5 shrink-0"} strokeWidth={1.9} />
      <span>{text}</span>
    </span>
  );
}

export function VerifiedTick({
  className,
  title,
}: {
  className?: string;
  title?: string;
}) {
  const { locale } = useI18n();
  const label = title ?? (locale === "en" ? "Verified" : "Đã xác minh tích xanh");
  return (
    <span title={label} aria-label={label} className="inline-flex shrink-0 items-center text-[var(--primary)]">
      <BadgeCheck className={cn("h-3.5 w-3.5 fill-[#dff0fd]", className)} strokeWidth={2} />
    </span>
  );
}
