import { Link, useNavigate } from "react-router-dom";
import { ImagePlus, LayoutGrid, LogOut, Palette, ShieldCheck, UserRound } from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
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
  const { status, user, isAdmin, logout } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();

  if (status === "loading") {
    return <div className="h-8 w-28 animate-pulse rounded-md bg-[var(--secondary)]" aria-hidden="true" />;
  }

  if (!user) {
    return (
      <div className="flex items-center gap-1.5">
        <Button asChild variant="ghost" size="sm" className="min-w-[82px] justify-center">
          <Link to="/login">
            <GooeyBlurText text={t.authMenu.login} variant="ui" align="center" />
          </Link>
        </Button>
        <Button asChild size="sm" className="min-w-[78px] justify-center">
          <Link to="/register">
            <GooeyBlurText text={t.authMenu.register} variant="ui" align="center" />
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="group flex h-9 cursor-pointer items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--card)] pl-1 pr-3 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          aria-label={t.authMenu.accountMenu}
        >
          <span className="grid h-7 w-7 place-items-center rounded-full bg-[var(--primary)] text-[11px] font-semibold uppercase text-[var(--primary-foreground)]">
            {user.username.slice(0, 1)}
          </span>
          <span className="max-w-28 truncate">{user.username}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>
          <div className="truncate text-xs font-medium text-[var(--foreground)]">{user.username}</div>
          <div className="truncate text-[11px] text-[var(--muted-foreground)]">
            {isAdmin ? t.authMenu.superAdmin : user.email}
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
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
        <DropdownMenuItem asChild>
          <Link to={`/artist/${encodeURIComponent(user.username)}`}>
            <Palette className="h-3.5 w-3.5" />
            {t.authMenu.artistProfile}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/account">
            <UserRound className="h-3.5 w-3.5" />
            {t.authMenu.account}
          </Link>
        </DropdownMenuItem>
        {isAdmin && (
          <DropdownMenuItem asChild>
            <Link to="/admin">
              <ShieldCheck className="h-3.5 w-3.5" />
              {t.authMenu.admin}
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
