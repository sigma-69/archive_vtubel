import { Link, NavLink } from "react-router-dom";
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

  const links = [
    { to: "/gallery", label: t.nav.gallery, widthClass: "w-[90px]" },
    { to: "/artists", label: isEn ? "Artists" : "Họa sĩ", widthClass: "w-[68px]" },
    { to: "/community", label: isEn ? "Community" : "Cộng đồng", widthClass: "w-[88px]" },
    { to: "/upload", label: t.nav.upload, widthClass: "w-[84px]" },
  ];

  return (
    <div className="sticky top-0 z-40">
      <AnnouncementBanner />
      <header className="border-b border-[var(--border)] bg-[var(--background)]/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-6 sm:grid sm:grid-cols-[1fr_auto_1fr] sm:px-10">
          <Link to="/" className="group flex items-center gap-2.5 justify-self-start shrink-0">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[var(--secondary)] text-[var(--primary)] transition-transform duration-200 group-hover:scale-105">
              <SealMonogram className="h-4 w-4" />
            </span>
            <span className="font-serif-editorial text-2xl font-semibold tracking-tight text-[var(--foreground)]">
              {siteConfig.brandName}
            </span>
          </Link>

          <nav className="hidden items-center justify-center gap-2 justify-self-center text-xs font-medium sm:flex">
            {links.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    `inline-flex ${item.widthClass} justify-center text-center whitespace-nowrap transition-colors hover:text-[var(--foreground)]`,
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
          </div>
        </div>
      </header>
    </div>
  );
}
