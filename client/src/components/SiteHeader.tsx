import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { AnnouncementBanner } from "@/components/AnnouncementBanner";
import { AuthMenu } from "@/components/AuthMenu";
import { LanguageToggle } from "@/components/LanguageToggle";
import { SealMonogram } from "@/components/icons/SealMonogram";
import { GooeyBlurText } from "@/components/ui/GooeyBlurText";
import { siteConfig } from "@/config/siteConfig";
import { useI18n } from "@/i18n/I18nContext";
import { cn } from "@/lib/utils";

export function SiteHeader() {
  const { locale, t } = useI18n();
  const isEn = locale === "en";
  const [mobileOpen, setMobileOpen] = useState(false);

  const links = [
    { to: "/gallery", label: t.nav.gallery, widthClass: "w-[90px]" },
    { to: "/artists", label: isEn ? "Artists" : "Họa sĩ", widthClass: "w-[68px]" },
    { to: "/community", label: isEn ? "Community" : "Cộng đồng", widthClass: "w-[88px]" },
    { to: "/upload", label: t.nav.upload, widthClass: "w-[84px]" },
  ];

  return (
    <div className="sticky top-0 z-40">
      <AnnouncementBanner />
      <header className="border-b border-[var(--border)] bg-[var(--background)]/88 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-4 sm:grid sm:grid-cols-[1fr_auto_1fr] sm:gap-3 sm:px-10">
          <Link
            to="/"
            onClick={() => setMobileOpen(false)}
            className="group flex shrink-0 items-center gap-2 justify-self-start sm:gap-2.5"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[var(--secondary)] text-[var(--primary)] transition-transform duration-200 group-hover:scale-105">
              <SealMonogram className="h-4 w-4" />
            </span>
            <span className="font-serif-editorial text-xl font-semibold tracking-tight text-[var(--foreground)] sm:text-2xl">
              {siteConfig.brandName}
            </span>
          </Link>

          <nav
            aria-label="Primary"
            className="hidden items-center justify-center gap-2 justify-self-center text-xs font-medium sm:flex"
          >
            {links.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    `inline-flex ${item.widthClass} justify-center whitespace-nowrap text-center transition-colors hover:text-[var(--foreground)]`,
                    isActive ? "text-[var(--foreground)]" : "text-[var(--muted-foreground)]"
                  )
                }
              >
                <GooeyBlurText text={item.label} variant="ui" align="center" />
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center justify-end gap-2 justify-self-end">
            <AuthMenu />
            <LanguageToggle />
            <button
              type="button"
              onClick={() => setMobileOpen((o) => !o)}
              aria-expanded={mobileOpen}
              aria-label={mobileOpen ? (isEn ? "Close navigation menu" : "Đóng menu") : isEn ? "Open navigation menu" : "Mở menu điều hướng"}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)] sm:hidden"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-[var(--border)] bg-[var(--card)] px-6 py-3 shadow-[0_14px_30px_-20px_rgba(15,28,43,0.22)] sm:hidden"
          >
            <div className="grid grid-cols-2 gap-2">
              {links.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      "rounded-xl border px-3.5 py-2.5 text-center text-xs font-medium transition-colors",
                      isActive
                        ? "border-[#9bc4e6] bg-[#e9f4fd] text-[var(--primary)]"
                        : "border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </div>
          </nav>
        )}
      </header>
    </div>
  );
}
