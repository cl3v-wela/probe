"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

/** In-app dialog so desktop never hits Tauri's blocked window.confirm. */
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  open,
  busy,
  onOpenChange,
  onConfirm,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  open: boolean;
  busy?: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void | Promise<void>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="w-[min(24rem,calc(100%-2rem))] gap-0 rounded-[3px] bg-[var(--paper)] p-0 text-foreground shadow-[0_8px_24px_rgba(0,0,0,0.28)] ring-1 ring-[var(--rule)] sm:max-w-sm"
      >
        <div className="border-b border-[var(--rule)] px-3 py-2">
          <DialogTitle className="text-[13px] font-semibold leading-5">
            {title}
          </DialogTitle>
        </div>
        <DialogDescription className="px-3 py-2 text-[13px] leading-5 text-muted-foreground">
          {body}
        </DialogDescription>
        <div className="flex justify-end gap-1.5 border-t border-[var(--rule)] px-3 py-2">
          <button
            type="button"
            className="probe-btn"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="probe-btn-primary"
            disabled={busy}
            onClick={() => void onConfirm()}
          >
            {confirmLabel}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteDialog({
  name,
  open,
  busy,
  onOpenChange,
  onConfirm,
}: {
  name: string;
  open: boolean;
  busy?: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void | Promise<void>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="w-[min(22rem,calc(100%-2rem))] gap-0 rounded-[3px] bg-[var(--paper)] p-0 text-foreground shadow-[0_8px_24px_rgba(0,0,0,0.28)] ring-1 ring-[var(--rule)] sm:max-w-sm"
      >
        <div className="border-b border-[var(--rule)] px-3 py-2">
          <DialogTitle className="text-[13px] font-semibold leading-5">
            Delete “{name}”?
          </DialogTitle>
        </div>
        <DialogDescription className="px-3 py-2 text-[13px] leading-5 text-muted-foreground">
          This cannot be undone.
        </DialogDescription>
        <div className="flex justify-end gap-1.5 border-t border-[var(--rule)] px-3 py-2">
          <button
            type="button"
            className="probe-btn"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="probe-btn-primary"
            disabled={busy}
            onClick={() => void onConfirm()}
          >
            Delete
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
