import { useEffect, useState } from "react";
import { Megaphone } from "lucide-react";
import { api, type PublicSiteSettings } from "@/lib/api";

export function AnnouncementBanner() {
  const [banner, setBanner] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    api
      .get<PublicSiteSettings>("/api/settings/public", controller.signal)
      .then((s) => setBanner(s.announcementBanner ?? ""))
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  if (!banner.trim()) return null;

  return (
    <div className="border-b border-[#dfd2a8] bg-[#faf4df] px-4 py-1.5 text-center text-xs text-[#5d4811]">
      <div className="mx-auto flex max-w-6xl items-center justify-center gap-2">
        <Megaphone className="h-3.5 w-3.5 shrink-0 text-[#8b6b19]" />
        <span className="truncate font-medium">{banner}</span>
      </div>
    </div>
  );
}
