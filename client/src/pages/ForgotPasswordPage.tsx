import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Mail } from "lucide-react";
import { DEFAULT_SEAL_STATE, type SealState } from "@/components/auth/SealMascot";
import { AuthShell } from "@/components/AuthShell";
import { Button } from "@/components/ui/button";
import { Alert, FieldError, Input, Label } from "@/components/ui/input";
import { useI18n } from "@/i18n/I18nContext";
import { api, ApiRequestError } from "@/lib/api";

export function ForgotPasswordPage() {
  const { locale } = useI18n();
  const isEn = locale === "en";

  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [seal, setSeal] = useState<SealState>(DEFAULT_SEAL_STATE);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  function lookAt(value: string) {
    setSeal((prev) => ({
      ...prev,
      mood: "looking",
      lookProgress: Math.min(value.length / 26, 1),
    }));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy || cooldown > 0) return;
    setBusy(true);
    setError(null);
    setFields({});

    try {
      const res = await api.post<{ ok: boolean; message: string }>("/api/auth/forgot-password", {
        email: email.trim(),
      });
      setSentMessage(
        isEn
          ? "If this email matches an active account, we have sent a password reset link valid for 15 minutes. Please check your Spam folder too."
          : res.message
      );
      setCooldown(60);
      setSeal((prev) => ({ ...prev, mood: "happy", triggerKey: prev.triggerKey + 1 }));
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setFields(err.fields);
        setError(Object.keys(err.fields).length ? null : err.message);
        if (err.retryAfterSec) setCooldown(Math.min(err.retryAfterSec, 900));
      } else {
        setError(
          isEn
            ? "Could not submit your request. Please try again."
            : "Không thể gửi yêu cầu lúc này. Vui lòng thử lại."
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
      title={isEn ? "Reset password" : "Quên mật khẩu"}
      subtitle={
        isEn
          ? "Enter your account email and we will send a single-use reset link valid for 15 minutes."
          : "Nhập email đã đăng ký tài khoản để nhận liên kết đặt lại mật khẩu dùng 1 lần (hiệu lực 15 phút)."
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
      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        {sentMessage && (
          <Alert tone="success" className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{sentMessage}</span>
          </Alert>
        )}
        {error && <Alert>{error}</Alert>}

        <div className="space-y-1.5">
          <Label htmlFor="fp-email">{isEn ? "Account email" : "Email tài khoản"}</Label>
          <div className="relative">
            <Mail
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]/75"
              strokeWidth={1.6}
            />
            <Input
              id="fp-email"
              type="email"
              autoComplete="email"
              autoFocus
              required
              maxLength={254}
              placeholder="name@example.com"
              className="pl-9"
              aria-invalid={Boolean(fields.email)}
              value={email}
              onFocus={() => lookAt(email)}
              onBlur={() =>
                setSeal((prev) => (prev.mood === "looking" ? { ...prev, mood: "idle" } : prev))
              }
              onChange={(e) => {
                setEmail(e.target.value);
                lookAt(e.target.value);
              }}
            />
          </div>
          <FieldError message={fields.email} />
        </div>

        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={busy || cooldown > 0 || !email.trim()}
        >
          {busy
            ? isEn
              ? "Sending…"
              : "Đang gửi…"
            : cooldown > 0
              ? isEn
                ? `Resend available in ${cooldown}s`
                : `Gửi lại sau ${cooldown} giây`
              : isEn
                ? "Send reset link"
                : "Gửi liên kết đặt lại mật khẩu"}
        </Button>

        <p className="text-[11px] leading-relaxed text-[var(--muted-foreground)]">
          {isEn
            ? "For security, we show the same confirmation regardless of whether an email exists. Reset links automatically expire after 15 minutes and revoke all old sessions."
            : "Vì lý do bảo mật, hệ thống hiển thị thông báo đồng nhất bất kể email có tồn tại hay không. Liên kết tự hủy sau 15 phút và sẽ đăng xuất mọi phiên cũ khi hoàn tất."}
        </p>
      </form>
    </AuthShell>
  );
}
