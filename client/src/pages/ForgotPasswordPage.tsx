import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { PasswordStrengthMeter } from "@/components/auth/PasswordStrengthMeter";
import { DEFAULT_SEAL_STATE, type SealState } from "@/components/auth/SealMascot";
import { AuthShell } from "@/components/AuthShell";
import { Button } from "@/components/ui/button";
import { Alert, FieldError, Input, Label } from "@/components/ui/input";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import { useI18n } from "@/i18n/I18nContext";
import { api, ApiRequestError } from "@/lib/api";

type Step = "email" | "verify" | "done";

/**
 * Forgot password via email OTP:
 *  1. Enter account email -> server emails a 6-digit code (10 min, single use, 5 tries).
 *  2. Enter code + new password -> password reset, all sessions signed out.
 */
export function ForgotPasswordPage() {
  const { locale, t } = useI18n();
  const isEn = locale === "en";

  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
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

  function fail() {
    setSeal((prev) => ({ ...prev, mood: "sad", triggerKey: prev.triggerKey + 1 }));
  }

  async function requestCode() {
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
          ? "If this email matches an active account, we have sent a 6-digit verification code valid for 10 minutes. Please check your Spam folder too."
          : res.message
      );
      setStep("verify");
      setCode("");
      setCooldown(60);
      toast.success(
        isEn ? "Verification code sent (valid 10 min)." : "Đã gửi mã xác minh 6 số (hiệu lực 10 phút)."
      );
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
      fail();
    } finally {
      setBusy(false);
    }
  }

  async function onSubmitEmail(e: FormEvent) {
    e.preventDefault();
    await requestCode();
  }

  async function onSubmitReset(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setFields({});

    const cleanCode = code.replace(/\D/g, "");
    if (cleanCode.length !== 6) {
      setFields({ code: isEn ? "Enter the 6-digit code from the email." : "Hãy nhập đủ 6 chữ số trong email." });
      fail();
      return;
    }
    if (newPassword !== confirm) {
      setFields({ confirm: t.account.passwordMismatch });
      fail();
      return;
    }

    setBusy(true);
    try {
      const res = await api.post<{ ok: boolean; message: string }>("/api/auth/reset-password", {
        email: email.trim(),
        code: cleanCode,
        newPassword,
      });
      setDoneMessage(
        isEn
          ? "Password updated! All previous sessions were signed out. You can sign in now with your new password."
          : res.message
      );
      setStep("done");
      setCode("");
      setNewPassword("");
      setConfirm("");
      setSeal((prev) => ({ ...prev, mood: "happy", triggerKey: prev.triggerKey + 1 }));
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setFields(err.fields);
        setError(Object.keys(err.fields).length ? null : err.message);
      } else {
        setError(
          isEn
            ? "Could not reset password. Please try again."
            : "Không thể đặt lại mật khẩu. Vui lòng thử lại."
        );
      }
      fail();
    } finally {
      setBusy(false);
    }
  }

  const passwordToggleClass =
    "absolute inset-y-0 right-0 grid w-10 cursor-pointer place-items-center text-[var(--muted-foreground)] hover:text-[var(--foreground)]";
  const iconClass =
    "pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]/75";

  return (
    <AuthShell
      mode="recovery"
      title={
        step === "email"
          ? isEn
            ? "Reset password"
            : "Quên mật khẩu"
          : isEn
            ? "Enter code & new password"
            : "Nhập mã xác minh"
      }
      subtitle={
        step === "email"
          ? isEn
            ? "Enter your account email and we will send a single-use 6-digit code valid for 10 minutes."
            : "Nhập email đã đăng ký tài khoản để nhận mã xác minh 6 số dùng 1 lần (hiệu lực 10 phút)."
          : isEn
            ? "Enter the 6-digit code from the email and choose a strong new password (min 10 chars)."
            : "Nhập mã 6 số trong email và tạo mật khẩu mới an toàn (tối thiểu 10 ký tự, khác mật khẩu cũ)."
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
      {step === "done" ? (
        <div className="space-y-5">
          <Alert tone="success" className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{doneMessage}</span>
          </Alert>
          <Button asChild size="lg" className="w-full">
            <Link to="/login">{isEn ? "Sign in with new password" : "Đăng nhập ngay"}</Link>
          </Button>
        </div>
      ) : step === "email" ? (
        <form onSubmit={onSubmitEmail} className="space-y-5" noValidate>
          {error && <Alert>{error}</Alert>}

          <div className="space-y-1.5">
            <Label htmlFor="fp-email">{isEn ? "Account email" : "Email tài khoản"}</Label>
            <div className="relative">
              <Mail className={iconClass} strokeWidth={1.6} />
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
                  ? "Send verification code"
                  : "Gửi mã xác minh"}
          </Button>

          <p className="text-[11px] leading-relaxed text-[var(--muted-foreground)]">
            {isEn
              ? "For security, we show the same confirmation regardless of whether an email exists. Codes expire after 10 minutes, are invalidated after 5 wrong attempts, and completing the reset signs out all old sessions."
              : "Vì lý do bảo mật, hệ thống hiển thị thông báo đồng nhất bất kể email có tồn tại hay không. Mã tự hủy sau 10 phút hoặc khi nhập sai 5 lần, và mọi phiên cũ sẽ bị đăng xuất khi hoàn tất."}
          </p>
        </form>
      ) : (
        <form onSubmit={onSubmitReset} className="space-y-4.5" noValidate>
          {sentMessage && (
            <Alert tone="success" className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{sentMessage}</span>
            </Alert>
          )}
          {error && <Alert>{error}</Alert>}

          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-paper)]/70 px-3 py-2 text-xs">
            <span className="text-[var(--muted-foreground)]">Email: </span>
            <strong className="font-mono-code">{email.trim()}</strong>{" "}
            <button
              type="button"
              className="ml-1 cursor-pointer font-medium text-[var(--primary)] hover:underline"
              onClick={() => {
                setStep("email");
                setError(null);
                setFields({});
              }}
            >
              {isEn ? "Change" : "Đổi email"}
            </button>
          </div>

          <div className="space-y-1.5">
            <Label>{isEn ? "6-digit code" : "Mã xác minh (6 số)"}</Label>
            <InputOTP
              maxLength={6}
              pattern={REGEXP_ONLY_DIGITS}
              autoFocus
              value={code}
              onChange={setCode}
              aria-label={isEn ? "6-digit verification code" : "Mã xác minh 6 chữ số"}
            >
              <InputOTPGroup>
                <InputOTPSlot index={0} />
                <InputOTPSlot index={1} />
                <InputOTPSlot index={2} />
              </InputOTPGroup>
              <InputOTPSeparator />
              <InputOTPGroup>
                <InputOTPSlot index={3} />
                <InputOTPSlot index={4} />
                <InputOTPSlot index={5} />
              </InputOTPGroup>
            </InputOTP>
            <FieldError message={fields.code} />
            <div className="flex items-center justify-between pt-0.5 text-[11px] text-[var(--muted-foreground)]">
              <span>{isEn ? "Didn't get it? Check Spam." : "Chưa nhận được? Kiểm tra thư mục Spam."}</span>
              <button
                type="button"
                disabled={busy || cooldown > 0}
                onClick={() => void requestCode()}
                className="cursor-pointer font-medium text-[var(--primary)] hover:underline disabled:cursor-not-allowed disabled:opacity-60 disabled:no-underline"
              >
                {cooldown > 0
                  ? isEn
                    ? `Resend in ${cooldown}s`
                    : `Gửi lại sau ${cooldown}s`
                  : isEn
                    ? "Resend code"
                    : "Gửi lại mã"}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="fp-new">{t.account.newPw}</Label>
            <div className="relative">
              <Lock className={iconClass} strokeWidth={1.6} />
              <Input
                id="fp-new"
                type={showNew ? "text" : "password"}
                autoComplete="new-password"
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
                className={passwordToggleClass}
                aria-label={showNew ? t.auth.hidePassword : t.auth.showPassword}
              >
                {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <PasswordStrengthMeter password={newPassword} />
            <FieldError message={fields.newPassword} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="fp-confirm">{t.account.confirmPw}</Label>
            <div className="relative">
              <Lock className={iconClass} strokeWidth={1.6} />
              <Input
                id="fp-confirm"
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
                className={passwordToggleClass}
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
            disabled={busy || code.replace(/\D/g, "").length !== 6 || !newPassword || !confirm}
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
