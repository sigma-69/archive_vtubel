import * as React from "react";
import { OTPInput, OTPInputContext } from "input-otp";
import { Minus } from "lucide-react";
import { cn } from "@/lib/utils";

export const InputOTP = React.forwardRef<
  React.ComponentRef<typeof OTPInput>,
  React.ComponentPropsWithoutRef<typeof OTPInput>
>(({ className, containerClassName, ...props }, ref) => (
  <OTPInput
    ref={ref}
    containerClassName={cn(
      "flex items-center gap-2 has-[:disabled]:opacity-50",
      containerClassName
    )}
    className={cn("disabled:cursor-not-allowed", className)}
    {...props}
  />
));
InputOTP.displayName = "InputOTP";

export const InputOTPGroup = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn("flex items-center gap-1.5", className)} {...props} />
));
InputOTPGroup.displayName = "InputOTPGroup";

export const InputOTPSlot = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { index: number }
>(({ index, className, ...props }, ref) => {
  const inputOTPContext = React.useContext(OTPInputContext);
  const { char, hasFakeCaret, isActive } = inputOTPContext.slots[index];

  return (
    <div
      ref={ref}
      className={cn(
        "font-mono-code relative flex h-11 w-10 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--card)] text-base font-semibold text-[var(--foreground)] shadow-[0_1px_2px_rgba(15,28,43,0.03)] transition-all",
        isActive && "z-10 border-[var(--primary)] bg-white ring-2 ring-[var(--ring)]",
        char && !isActive && "border-[#8fb7d8] bg-white",
        className
      )}
      {...props}
    >
      {char}
      {hasFakeCaret && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="caret-blink h-4 w-0.5 rounded-full bg-[var(--primary)]" />
        </div>
      )}
    </div>
  );
});
InputOTPSlot.displayName = "InputOTPSlot";

export function InputOTPSeparator({ className }: { className?: string }) {
  return (
    <div role="separator" className={cn("text-[var(--subtle-foreground)]", className)}>
      <Minus className="h-3.5 w-3.5" />
    </div>
  );
}
