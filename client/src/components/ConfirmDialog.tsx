import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
}

/** Accessible Radix confirmation modal replacing native window.confirm() across the app. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  destructive = true,
  busy = false,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-w-md overflow-hidden p-0">
        <div className="flex items-start gap-3.5 px-6 pt-6 pb-5">
          {destructive && (
            <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#fbeeee] text-[#a63737]">
              <AlertTriangle className="h-4 w-4" />
            </span>
          )}
          <div className="min-w-0 space-y-1.5 pr-6">
            <DialogTitle className="text-base font-semibold text-[var(--foreground)]">
              {title}
            </DialogTitle>
            {description && (
              <DialogDescription className="text-xs leading-relaxed text-[var(--muted-foreground)]">
                {description}
              </DialogDescription>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--border)] bg-[var(--surface-paper)]/70 px-6 py-3.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => void onConfirm()}
            className={
              destructive
                ? "bg-[#b03a3a] text-white hover:bg-[#962f2f]"
                : undefined
            }
          >
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
