import { useMemo } from "react";
import { Check, Circle } from "lucide-react";
import { useI18n } from "@/i18n/I18nContext";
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

interface PasswordStrengthMeterProps {
  password: string;
  /** Optional comparison string: currentPassword (for change) or username (for registration). */
  compareKind?: "different-from-current" | "not-username";
  compareValue?: string;
  layout?: "inline" | "columns";
  className?: string;
}

/** Shared password strength meter and live rule checklist used across Register, Reset, and Account. */
export function PasswordStrengthMeter({
  password,
  compareKind,
  compareValue = "",
  layout = "inline",
  className,
}: PasswordStrengthMeterProps) {
  const { locale, t } = useI18n();
  const isEn = locale === "en";

  const score = useMemo(() => strengthScore(password), [password]);
  const strengthLabel = password ? t.auth.strengthLabels[score] : "";

  const rules = useMemo(() => {
    const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length;
    const base = [
      {
        ok: password.length >= 10,
        label: isEn ? "At least 10 characters" : "Tối thiểu 10 ký tự",
      },
      {
        ok: classes >= 2 || password.length >= 16,
        label: isEn
          ? "Mix 2+ character types (or 16+ char passphrase)"
          : "Kết hợp ít nhất 2 loại ký tự (hoặc cụm từ ≥ 16 ký tự)",
      },
    ];
    if (compareKind === "different-from-current") {
      base.push({
        ok: Boolean(password) && password !== compareValue,
        label: isEn ? "Different from current password" : "Khác mật khẩu hiện tại",
      });
    } else if (compareKind === "not-username") {
      base.push({
        ok:
          Boolean(password) &&
          (!compareValue || !password.toLowerCase().includes(compareValue.toLowerCase())),
        label: isEn ? "Does not contain your username" : "Không chứa tên đăng nhập",
      });
    }
    return base;
  }, [password, compareKind, compareValue, isEn]);

  return (
    <div
      className={cn(
        "space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-paper)]/55 p-3",
        layout === "columns" && "p-3.5",
        className
      )}
    >
      <div className="flex items-center gap-2.5" aria-live="polite">
        <div className="flex flex-1 gap-1.5">
          {[1, 2, 3, 4].map((i) => (
            <span
              key={i}
              className={cn(
                "h-1.5 flex-1 rounded-full bg-[var(--border-strong)] transition-colors",
                score >= i &&
                  (score <= 1
                    ? "bg-[#d98b8b]"
                    : score === 2
                      ? "bg-[#dfc474]"
                      : "bg-[#2f945a]")
              )}
            />
          ))}
        </div>
        <span className="min-w-16 text-right text-[11px] font-medium text-[var(--muted-foreground)]">
          {strengthLabel || (isEn ? "Strength" : "Độ mạnh")}
        </span>
      </div>

      <ul
        className={cn(
          "gap-1 pt-0.5 text-[11px]",
          layout === "columns"
            ? rules.length === 3
              ? "grid grid-cols-1 sm:grid-cols-3"
              : "grid grid-cols-1 sm:grid-cols-2"
            : "space-y-1"
        )}
      >
        {rules.map((rule) => (
          <li
            key={rule.label}
            className={cn(
              "flex items-center gap-1.5 transition-colors",
              rule.ok ? "text-[#1e6a3c]" : "text-[var(--muted-foreground)]"
            )}
          >
            {rule.ok ? (
              <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.4} />
            ) : (
              <Circle className="h-3 w-3 shrink-0 opacity-50" />
            )}
            <span>{rule.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
