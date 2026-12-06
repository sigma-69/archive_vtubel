import { Link, useNavigate } from "react-router-dom";
import {
  ImagePlus,
  LayoutGrid,
  LogOut,
  Mail,
  Palette,
  Settings2,
  Shield,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { RoleBadge, VerifiedTick } from "@/components/RoleBadge";
import { UserAvatar } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";
import { GooeyBlurText } from "@/components/ui/GooeyBlurText";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/i18n/I18nContext";

export function AuthMenu() {
  const { status, user, isSuperAdmin, isSystemAdmin, isStaff, isArtist, canUploadArtwork, logout } =
    useAuth();
  const { locale, t } = useI18n();
  const isEn = locale === "en";
  const navigate = useNavigate();

  if (status === "loading") {
    return <div className="h-9 w-28 animate-pulse rounded-full bg-[var(--secondary)]" aria-hidden="true" />;
  }

  if (!user) {
    return (
      <div className="flex items-center gap-1.5">
        <Button asChild variant="ghost" size="sm" className="w-[96px] justify-center">
          <Link to="/login">
            <GooeyBlurText text={t.authMenu.login} variant="ui" align="center" />
          </Link>
        </Button>
        <Button asChild size="sm" className="w-[88px] justify-center">
          <Link to="/register">
            <GooeyBlurText text={t.authMenu.register} variant="ui" align="center" />
          </Link>
        </Button>
      </div>
    );
  }

  const StaffIcon = isSuperAdmin ? ShieldCheck : isSystemAdmin ? Settings2 : Shield;
  const staffLabel = isSuperAdmin
    ? t.authMenu.admin
    : isSystemAdmin
      ? isEn
        ? "System Settings"
        : "Cài đặt hệ thống"
      : isEn
        ? "Moderation Queue"
        : "Kiểm duyệt (Mod)";

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="group flex h-9 cursor-pointer items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--card)] px-1 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:pl-1 sm:pr-3"
          aria-label={t.authMenu.accountMenu}
        >
          <UserAvatar
            name={user.displayName || user.username}
            avatarUrl={user.avatarUrl}
            className="h-7 w-7 text-[11px]"
          />
          <span className="hidden max-w-28 truncate sm:inline">{user.displayName || user.username}</span>
          {user.verified && <VerifiedTick className="hidden sm:inline-flex" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel className="space-y-1">
          <div className="truncate text-xs font-medium text-[var(--foreground)]">
            {user.displayName || user.username}
          </div>
          <div className="truncate text-[11px] text-[var(--muted-foreground)]">@{user.username}</div>
          <div className="pt-0.5">
            <RoleBadge role={user.role} isArtist={user.isArtist} verified={user.verified} compact />
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/community">
            <Mail className="h-3.5 w-3.5" />
            {isEn ? "Community Wall" : "Góc cộng đồng"}
          </Link>
        </DropdownMenuItem>
        {canUploadArtwork && (
          <>
            <DropdownMenuItem asChild>
              <Link to="/upload">
                <ImagePlus className="h-3.5 w-3.5" />
                {t.authMenu.upload}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link to="/me">
                <LayoutGrid className="h-3.5 w-3.5" />
                {t.authMenu.myArtworks}
              </Link>
            </DropdownMenuItem>
          </>
        )}
        {isArtist && (
          <DropdownMenuItem asChild>
            <Link to={`/artist/${encodeURIComponent(user.username)}`}>
              <Palette className="h-3.5 w-3.5" />
              {t.authMenu.artistProfile}
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link to="/account">
            <UserRound className="h-3.5 w-3.5" />
            {t.authMenu.account}
          </Link>
        </DropdownMenuItem>
        {isStaff && (
          <DropdownMenuItem asChild>
            <Link to="/admin">
              <StaffIcon className="h-3.5 w-3.5" />
              {staffLabel}
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={async () => {
            await logout();
            navigate("/");
          }}
        >
          <LogOut className="h-3.5 w-3.5" />
          {t.authMenu.logout}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
