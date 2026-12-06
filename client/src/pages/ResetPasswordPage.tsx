import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Lock } from "lucide-react";
import { DEFAULT_SEAL_STATE, type SealState } from "@/components/auth/SealMascot";
import { AuthShell } from "@/components/AuthShell";
import { Button } from "@/components/ui/button";
import { Alert, FieldError, Input, Label } from "@/components/ui/input";
import { useI18n } from "@/i18n/I18nContext";
import { api, ApiRequestError } from "@/lib/api";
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

export function ResetPasswordPage() {
  const { locale, t } = useI18n();
  const isEn = locale === "en";
  const [params] = useSearchParams();
  const token = (params.get("token") ?? "").trim();

  const [checking, setChecking] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);

  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [seal, setSeal] = useState<SealState>(DEFAULT_SEAL_STATE);

  useEffect(() => {
    if (token.length < 20) {
      setTokenValid(false);
      setChecking(false);
      return;
    }
    const controller = new AbortController();
    setChecking(true);
    api
      .get<{ valid: boolean }>(
        `/api/auth/reset-password/verify?token=${encodeURIComponent(token)}`,
        controller.signal
      )
      .then((res) => setTokenValid(Boolean(res.valid)))
      .catch(() => setTokenValid(false))
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    return () => controller.abort();
  }, [token]);

  const score = useMemo(() => strengthScore(newPassword), [newPassword]);
  const strengthLabel = newPassword ? t.auth.strengthLabels[score] : "";

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setFields({});

    if (newPassword !== confirm) {
      setFields({ confirm: t.account.passwordMismatch });
      setSeal((prev) => ({ ...prev, mood: "sad", triggerKey: prev.triggerKey + 1 }));
      return;
    }

    setBusy(true);
    try {
      const res = await api.post<{ ok: boolean; message: string }>("/api/auth/reset-password", {
        token,
        newPassword,
      });
      setDoneMessage(
        isEn
          ? "Password updated! All previous sessions were signed out. You can sign in now with your new password."
          : res.message
      );
      setNewPassword("");
      setConfirm("");
      setSeal((prev) => ({ ...prev, mood: "happy", triggerKey: prev.triggerKey + 1 }));
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.code === "invalid_reset_token") {
          setTokenValid(false);
        }
        setFields(err.fields);
        setError(Object.keys(err.fields).length ? null : err.message);
      } else {
        setError(
          isEn
            ? "Could not reset password. Please try again."
            : "Không thể đặt lại mật khẩu. Vui lòng thử lại."
        );
      }
      setSeal((prev) => ({ ...prev, mood: "sad", triggerKey: prev.triggerKey + 1 }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      mode="recovery"
      title={isEn ? "Choose new password" : "Đặt mật khẩu mới"}
      subtitle={
        isEn
          ? "Set a strong new password (min 10 chars, different from your old password)."
          : "Tạo mật khẩu mới an toàn (tối thiểu 10 ký tự và khác mật khẩu hiện tại)."
      }
      sealState={seal}
      footer={
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 font-medium text-[var(--primary)] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {isEn ? "Back to sign in" : "Quay lại đăng nhập"}
        </Link>
      }
    >
      {checking ? (
        <div className="space-y-3 py-6">
          <div className="h-10 animate-pulse rounded-lg bg-[var(--secondary)]" />
          <div className="h-10 animate-pulse rounded-lg bg-[var(--secondary)]" />
        </div>
      ) : doneMessage ? (
        <div className="space-y-5">
          <Alert tone="success" className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{doneMessage}</span>
          </Alert>
          <Button asChild size="lg" className="w-full">
            <Link to="/login">{isEn ? "Sign in with new password" : "Đăng nhập ngay"}</Link>
          </Button>
        </div>
      ) : !tokenValid ? (
        <div className="space-y-4">
          <Alert>
            {error ||
              (isEn
                ? "This password reset link is invalid, already used, or has expired (links expire after 15 minutes)."
                : "Liên kết đặt lại mật khẩu không hợp lệ, đã được sử dụng hoặc đã hết hạn sau 15 phút.")}
          </Alert>
          <Button asChild size="lg" className="w-full">
            <Link to="/forgot-password">
              {isEn ? "Request a new reset link" : "Gửi lại yêu cầu quên mật khẩu"}
            </Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4.5" noValidate>
          {error && <Alert>{error}</Alert>}

          <div className="space-y-1.5">
            <Label htmlFor="rp-new">{t.account.newPw}</Label>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]/75"
                strokeWidth={1.6}
              />
              <Input
                id="rp-new"
                type={showNew ? "text" : "password"}
                autoComplete="new-password"
                autoFocus
                required
                maxLength={128}
                placeholder={t.auth.newPasswordPlaceholder}
                className="pr-10 pl-9"
                aria-invalid={Boolean(fields.newPassword)}
                value={newPassword}
                onFocus={() =>
                  setSeal((prev) => ({ ...prev, mood: showNew ? "peeking" : "covering" }))
                }
                onBlur={() =>
                  setSeal((prev) =>
                    prev.mood === "covering" || prev.mood === "peeking"
                      ? { ...prev, mood: "idle" }
                      : prev
                  )
                }
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  setSeal((prev) => ({ ...prev, mood: showNew ? "peeking" : "covering" }));
                }}
              />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const next = !showNew;
                  setShowNew(next);
                  setSeal((prev) => ({ ...prev, mood: next ? "peeking" : "covering" }));
                }}
                className="absolute inset-y-0 right-0 grid w-10 cursor-pointer place-items-center text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                aria-label={showNew ? t.auth.hidePassword : t.auth.showPassword}
              >
                {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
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
            <FieldError message={fields.newPassword} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rp-confirm">{t.account.confirmPw}</Label>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]/75"
                strokeWidth={1.6}
              />
              <Input
                id="rp-confirm"
                type={showConfirm ? "text" : "password"}
                autoComplete="new-password"
                required
                maxLength={128}
                className="pr-10 pl-9"
                aria-invalid={Boolean(fields.confirm)}
                value={confirm}
                onFocus={() =>
                  setSeal((prev) => ({ ...prev, mood: showConfirm ? "peeking" : "covering" }))
                }
                onBlur={() =>
                  setSeal((prev) =>
                    prev.mood === "covering" || prev.mood === "peeking"
                      ? { ...prev, mood: "idle" }
                      : prev
                  )
                }
                onChange={(e) => setConfirm(e.target.value)}
              />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setShowConfirm((v) => !v)}
                className="absolute inset-y-0 right-0 grid w-10 cursor-pointer place-items-center text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                aria-label={showConfirm ? t.auth.hidePassword : t.auth.showPassword}
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <FieldError message={fields.confirm} />
          </div>

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={busy || !newPassword || !confirm}
          >
            {busy
              ? isEn
                ? "Updating password…"
                : "Đang cập nhật…"
              : isEn
                ? "Save new password"
                : "Cập nhật mật khẩu mới"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
