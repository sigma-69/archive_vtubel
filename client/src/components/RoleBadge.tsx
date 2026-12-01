import { BadgeCheck, Crown, Palette, Settings2, Shield, UserRound } from "lucide-react";
import { useI18n } from "@/i18n/I18nContext";
import type { UserRole } from "@/lib/api";
import { cn } from "@/lib/utils";

interface RoleBadgeProps {
  role: UserRole;
  isArtist?: boolean;
  verified?: boolean;
  compact?: boolean;
  className?: string;
}

export function RoleBadge({
  role,
  isArtist = false,
  verified = false,
  compact = false,
  className,
}: RoleBadgeProps) {
  const { locale } = useI18n();
  const isEn = locale === "en";
  const pillSize = compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-0.5 text-[11px]";
  const iconSize = compact ? "h-3 w-3 shrink-0" : "h-3.5 w-3.5 shrink-0";

  if (role === "superadmin") {
    return (
      <span
        className={cn(
          "inline-flex shrink-0 items-center gap-1 rounded-full border border-[#d8be74] bg-[#fbf4dd] font-medium whitespace-nowrap text-[#6d5310]",
          pillSize,
          className
        )}
      >
        <Crown className={iconSize} strokeWidth={1.9} />
        <span>{isEn ? "VTubel · Owner" : "VTubel · Quản trị tối cao"}</span>
      </span>
    );
  }

  if (role === "admin" || role === "mod") {
    const StaffIcon = role === "admin" ? Settings2 : Shield;
    const staffTone =
      role === "admin"
        ? "border-[#c4c8e8] bg-[#eef0fb] text-[#353d7a]"
        : "border-[#9bc7c7] bg-[#e6f5f5] text-[#175959]";
    const staffLabel =
      role === "admin"
        ? isEn
          ? "System Admin"
          : "Quản trị hệ thống"
        : isEn
          ? "Moderator"
          : "Kiểm duyệt viên";

    return (
      <span className={cn("inline-flex flex-wrap items-center gap-1", className)}>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-full border font-medium whitespace-nowrap",
            pillSize,
            staffTone
          )}
        >
          <StaffIcon className={iconSize} strokeWidth={1.9} />
          <span>{staffLabel}</span>
          {!isArtist && verified && <BadgeCheck className={iconSize} strokeWidth={2} />}
        </span>
        {isArtist && (
          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-1 rounded-full border font-medium whitespace-nowrap",
              pillSize,
              verified
                ? "border-[#84b8e2] bg-[#e2f0fc] text-[#154c79]"
                : "border-[#bdd7ec] bg-[#eef6fc] text-[#285c87]"
            )}
          >
            {verified ? (
              <BadgeCheck className={iconSize} strokeWidth={1.9} />
            ) : (
              <Palette className={iconSize} strokeWidth={1.9} />
            )}
            <span>
              {verified
                ? isEn
                  ? "Verified Artist"
                  : "Họa sĩ xác minh"
                : isEn
                  ? "Artist"
                  : "Họa sĩ"}
            </span>
          </span>
        )}
      </span>
    );
  }

  // Regular `user` authority tier — distinguished by orthogonal `isArtist` and `verified` flags.
  const tone = isArtist
    ? verified
      ? "border-[#84b8e2] bg-[#e2f0fc] text-[#154c79]"
      : "border-[#bdd7ec] bg-[#eef6fc] text-[#285c87]"
    : verified
      ? "border-[#93c2e6] bg-[#e9f4fd] text-[#195382]"
      : "border-[var(--border-strong)] bg-[var(--surface-paper)] text-[var(--muted-foreground)]";

  const Icon = verified ? BadgeCheck : isArtist ? Palette : UserRound;
  const label = isArtist
    ? verified
      ? isEn
        ? "Verified Artist"
        : "Họa sĩ xác minh"
      : isEn
        ? "Artist"
        : "Họa sĩ"
    : verified
      ? isEn
        ? "Verified Member"
        : "Thành viên xác minh"
      : isEn
        ? "Member"
        : "Thành viên";

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border font-medium whitespace-nowrap",
        pillSize,
        tone,
        className
      )}
    >
      <Icon className={iconSize} strokeWidth={1.9} />
      <span>{label}</span>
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
