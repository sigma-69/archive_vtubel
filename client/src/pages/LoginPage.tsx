import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, EyeOff, Lock, User } from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { safeNext } from "@/auth/guards";
import { DEFAULT_SEAL_STATE, type SealState } from "@/components/auth/SealMascot";
import { AuthShell } from "@/components/AuthShell";
import { Button } from "@/components/ui/button";
import { Alert, Input, Label } from "@/components/ui/input";
import { useI18n } from "@/i18n/I18nContext";
import { ApiRequestError } from "@/lib/api";

export function LoginPage() {
  const { status, user, login } = useAuth();
  const { locale, t } = useI18n();
  const isEn = locale === "en";
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seal, setSeal] = useState<SealState>(DEFAULT_SEAL_STATE);

  if (status === "ready" && user && seal.mood !== "happy") return <Navigate to={next} replace />;

  function lookAt(value: string) {
    setSeal((prev) => ({
      ...prev,
      mood: "looking",
      lookProgress: Math.min(value.length / 22, 1),
    }));
  }

  function toggleShowPassword() {
    setShow((prevShow) => {
      const nextShow = !prevShow;
      if (passwordFocused || password.length > 0) {
        setSeal((prev) => ({
          ...prev,
          mood: nextShow ? "peeking" : "covering",
        }));
      }
      return nextShow;
    });
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await login(identifier.trim(), password);
      setSeal((prev) => ({ ...prev, mood: "happy", triggerKey: prev.triggerKey + 1 }));
      window.setTimeout(() => navigate(next, { replace: true }), 460);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t.auth.loginErrorFallback);
      setSeal((prev) => ({ ...prev, mood: "sad", triggerKey: prev.triggerKey + 1 }));
      setBusy(false);
    }
  }

  const nextQuery = next !== "/gallery" ? `?next=${encodeURIComponent(next)}` : "";

  return (
    <AuthShell
      mode="login"
      nextQuery={nextQuery}
      title={t.auth.loginTitle}
      subtitle={t.auth.loginSubtitle}
      sealState={seal}
      footer={
        <>
          {t.auth.noAccount}{" "}
          <Link
            to={`/register${nextQuery}`}
            className="font-medium text-[var(--primary)] hover:underline"
          >
            {t.auth.registerFree}
          </Link>
          <div className="mt-2.5">
            <Link to="/gallery" className="hover:text-[var(--foreground)]">
              {t.auth.continueGuest}
            </Link>
          </div>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        {error && <Alert>{error}</Alert>}

        <div className="space-y-1.5">
          <Label htmlFor="identifier">{t.auth.identifierLabel}</Label>
          <div className="relative">
            <User
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]/75"
              strokeWidth={1.6}
            />
            <Input
              id="identifier"
              autoComplete="username"
              autoFocus
              required
              maxLength={254}
              placeholder={t.auth.identifierPlaceholder}
              className="pl-9"
              value={identifier}
              onFocus={() => lookAt(identifier)}
              onBlur={() => setSeal((prev) => (prev.mood === "looking" ? { ...prev, mood: "idle" } : prev))}
              onChange={(e) => {
                setIdentifier(e.target.value);
                lookAt(e.target.value);
              }}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="password">{t.auth.passwordLabel}</Label>
            <Link
              to="/forgot-password"
              className="text-[11.5px] font-medium text-[var(--primary)] hover:underline"
            >
              {isEn ? "Forgot password?" : "Quên mật khẩu?"}
            </Link>
          </div>
          <div className="relative">
            <Lock
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]/75"
              strokeWidth={1.6}
            />
            <Input
              id="password"
              type={show ? "text" : "password"}
              autoComplete="current-password"
              required
              maxLength={128}
              placeholder={t.auth.passwordPlaceholder}
              className="pr-10 pl-9"
              value={password}
              onFocus={() => {
                setPasswordFocused(true);
                setSeal((prev) => ({ ...prev, mood: show ? "peeking" : "covering" }));
              }}
              onBlur={() => {
                setPasswordFocused(false);
                setSeal((prev) =>
                  prev.mood === "covering" || prev.mood === "peeking" ? { ...prev, mood: "idle" } : prev
                );
              }}
              onChange={(e) => {
                setPassword(e.target.value);
                setSeal((prev) => ({ ...prev, mood: show ? "peeking" : "covering" }));
              }}
            />
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={toggleShowPassword}
              className="absolute inset-y-0 right-0 grid w-10 cursor-pointer place-items-center text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              aria-label={show ? t.auth.hidePassword : t.auth.showPassword}
            >
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <Button type="submit" size="lg" className="w-full" disabled={busy || !identifier || !password}>
          {busy ? t.auth.loginSubmitting : t.auth.loginSubmit}
        </Button>
      </form>
    </AuthShell>
  );
}
