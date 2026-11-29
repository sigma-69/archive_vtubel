import { Navigate, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "@/auth/AuthContext";

function Splash() {
  return (
    <div className="min-h-screen grid place-items-center bg-[var(--background)] text-xs text-[var(--muted-foreground)]">
      Đang tải…
    </div>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === "loading") return <Splash />;
  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  return <>{children}</>;
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  const { status, user, isAdmin } = useAuth();
  if (status === "loading") return <Splash />;
  if (!user) return <Navigate to="/login?next=%2Fadmin" replace />;
  if (!isAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
}

/** Only same-site relative paths are accepted (prevents open-redirect after login). */
export function safeNext(raw: string | null, fallback = "/gallery"): string {
  if (!raw) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f]/.test(raw)) return fallback;
  return raw;
}
