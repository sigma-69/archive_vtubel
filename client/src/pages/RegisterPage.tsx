import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, EyeOff, Lock, Mail, User } from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { safeNext } from "@/auth/guards";
import { DEFAULT_SEAL_STATE, type SealState } from "@/components/auth/SealMascot";
import { AuthShell } from "@/components/AuthShell";
import { Button } from "@/components/ui/button";
import { Alert, FieldError, Input, Label } from "@/components/ui/input";
import { useI18n } from "@/i18n/I18nContext";
import { api, ApiRequestError, type PublicSiteSettings } from "@/lib/api";
import { cn } from "@/lib/utils";

function strengthScore(pw: string): number {
  if (!pw) return 0;
  let score = 0;
  if (pw.length >= 10) score++;
  if (pw.length >= 14) score++;
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  if (classes >= 2) score++;
  if (classes >= 3 && pw.length >= 12) score++;
  return score;
}

export function RegisterPage() {
  const { status, user, register } = useAuth();
  const { locale, t } = useI18n();
  const isEn = locale === "en";
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));

  const [registrationOpen, setRegistrationOpen] = useState(true);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [seal, setSeal] = useState<SealState>(DEFAULT_SEAL_STATE);

  useEffect(() => {
    const controller = new AbortController();
    api
      .get<PublicSiteSettings>("/api/settings/public", controller.signal)
      .then((s) => setRegistrationOpen(s.registrationOpen))
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const score = useMemo(() => strengthScore(password), [password]);
  const strengthLabel = password ? t.auth.strengthLabels[score] : "";
  const usernameInvalid = username.length > 0 && !/^[A-Za-z0-9_]{3,24}$/.test(username);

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
        setSeal((prev) => ({ ...prev, mood: nextShow ? "peeking" : "covering" }));
      }
      return nextShow;
    });
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await register(username, email.trim(), password);
      setSeal((prev) => ({ ...prev, mood: "happy", triggerKey: prev.triggerKey + 1 }));
      window.setTimeout(() => navigate(next, { replace: true }), 460);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setFields(err.fields);
        setError(Object.keys(err.fields).length ? null : err.message);
      } else {
        setError(t.auth.registerErrorFallback);
      }
      setSeal((prev) => ({ ...prev, mood: "sad", triggerKey: prev.triggerKey + 1 }));
      setBusy(false);
    }
  }

  const nextQuery = next !== "/gallery" ? `?next=${encodeURIComponent(next)}` : "";

  return (
    <AuthShell
      mode="register"
      nextQuery={nextQuery}
      title={t.auth.registerTitle}
      subtitle={t.auth.registerSubtitle}
      sealState={seal}
      footer={
        <>
          {t.auth.hasAccount}{" "}
          <Link to={`/login${nextQuery}`} className="font-medium text-[var(--primary)] hover:underline">
            {t.auth.tabLogin}
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4.5" noValidate>
        {!registrationOpen && (
          <Alert>
            {isEn
              ? "New account registration is currently paused by the System Admin. Please check back later."
              : "Hệ thống hiện đang tạm đóng đăng ký tài khoản mới. Vui lòng quay lại sau."}
          </Alert>
        )}
        {error && <Alert>{error}</Alert>}

        <div className="space-y-1.5">
          <Label htmlFor="username">{t.auth.usernameLabel}</Label>
          <div className="relative">
            <User
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]/75"
              strokeWidth={1.6}
            />
            <Input
              id="username"
              autoComplete="username"
              autoFocus
              required
              maxLength={24}
              placeholder={t.auth.usernamePlaceholder}
              className="pl-9"
              aria-invalid={usernameInvalid || !!fields.username}
              value={username}
              onFocus={() => lookAt(username)}
              onBlur={() => setSeal((prev) => (prev.mood === "looking" ? { ...prev, mood: "idle" } : prev))}
              onChange={(e) => {
                setUsername(e.target.value);
                lookAt(e.target.value);
              }}
            />
          </div>
          <p className="text-[11px] text-[var(--muted-foreground)]">{t.auth.usernameHint}</p>
          <FieldError message={fields.username ?? (usernameInvalid ? t.auth.usernameInvalid : undefined)} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="email">{t.auth.emailLabel}</Label>
          <div className="relative">
            <Mail
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]/75"
              strokeWidth={1.6}
            />
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              placeholder={t.auth.emailPlaceholder}
              className="pl-9"
              aria-invalid={!!fields.email}
              value={email}
              onFocus={() => lookAt(email)}
              onBlur={() => setSeal((prev) => (prev.mood === "looking" ? { ...prev, mood: "idle" } : prev))}
              onChange={(e) => {
                setEmail(e.target.value);
                lookAt(e.target.value);
              }}
            />
          </div>
          <FieldError message={fields.email} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="password">{t.auth.passwordLabel}</Label>
          <div className="relative">
            <Lock
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]/75"
              strokeWidth={1.6}
            />
            <Input
              id="password"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              required
              maxLength={128}
              placeholder={t.auth.newPasswordPlaceholder}
              className="pr-10 pl-9"
              aria-invalid={!!fields.password}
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
          <div className="flex items-center gap-2 pt-1" aria-live="polite">
            <div className="flex flex-1 gap-1">
              {[1, 2, 3, 4].map((i) => (
                <span
                  key={i}
                  className={cn(
                    "h-1 flex-1 rounded-full bg-[var(--border-strong)] transition-colors",
                    score >= i &&
                      (score <= 1
                        ? "bg-[#d98b8b]"
                        : score === 2
                          ? "bg-[#dfc474]"
                          : "bg-[#5f9ec9]")
                  )}
                />
              ))}
            </div>
            <span className="w-16 text-right text-[11px] text-[var(--muted-foreground)]">
              {strengthLabel}
            </span>
          </div>
          <p className="text-[11px] text-[var(--muted-foreground)]">{t.auth.passwordRule}</p>
          <FieldError message={fields.password} />
        </div>

        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={!registrationOpen || busy || !username || !email || !password}
        >
          {busy ? t.auth.registerSubmitting : t.auth.registerSubmit}
        </Button>
      </form>
    </AuthShell>
  );
}
