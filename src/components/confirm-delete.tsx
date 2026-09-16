"use client";

import { useEffect, useState } from "react";
import { ProbeField } from "@/components/probe-form";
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
        className="flex w-[min(22rem,calc(100vw-2rem))] max-w-[min(22rem,calc(100vw-2rem))] min-w-0 flex-col overflow-hidden rounded-[3px] bg-[var(--paper)] p-0 text-foreground shadow-[0_8px_24px_rgba(0,0,0,0.28)] ring-1 ring-[var(--rule)]"
      >
        <div className="min-w-0 border-b border-[var(--rule)] px-3 py-2">
          <DialogTitle className="truncate text-[13px] font-semibold leading-5" title={title}>
            {title}
          </DialogTitle>
        </div>
        <DialogDescription className="min-w-0 px-3 py-2 text-[13px] leading-5 break-words text-muted-foreground">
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

export function NameDialog({
  title,
  body,
  confirmLabel,
  initial = "",
  open,
  busy,
  onOpenChange,
  onConfirm,
}: {
  title: string;
  body?: string;
  confirmLabel: string;
  initial?: string;
  open: boolean;
  busy?: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (name: string) => void | Promise<void>;
}) {
  const [name, setName] = useState(initial);

  useEffect(() => {
    if (open) setName(initial);
  }, [open, initial]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="flex w-[min(22rem,calc(100vw-2rem))] max-w-[min(22rem,calc(100vw-2rem))] min-w-0 flex-col overflow-hidden rounded-[3px] bg-[var(--paper)] p-0 text-foreground shadow-[0_8px_24px_rgba(0,0,0,0.28)] ring-1 ring-[var(--rule)]"
      >
        <div className="border-b border-[var(--rule)] px-3 py-2">
          <DialogTitle className="text-[13px] font-semibold leading-5">
            {title}
          </DialogTitle>
        </div>
        {body ? (
          <DialogDescription className="px-3 pt-2 text-[13px] leading-5 text-muted-foreground">
            {body}
          </DialogDescription>
        ) : (
          <DialogDescription className="sr-only">{title}</DialogDescription>
        )}
        <form
          className="px-3 py-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim() || busy) return;
            void onConfirm(name);
          }}
        >
          <ProbeField label="Name" htmlFor="name-dialog-input">
            <input
              id="name-dialog-input"
              autoFocus
              className="probe-input"
              value={name}
              maxLength={80}
              disabled={busy}
              onChange={(event) => setName(event.target.value)}
            />
          </ProbeField>
        </form>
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
            disabled={busy || !name.trim()}
            onClick={() => void onConfirm(name)}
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
        className="flex w-[min(22rem,calc(100vw-2rem))] max-w-[min(22rem,calc(100vw-2rem))] min-w-0 flex-col overflow-hidden rounded-[3px] bg-[var(--paper)] p-0 text-foreground shadow-[0_8px_24px_rgba(0,0,0,0.28)] ring-1 ring-[var(--rule)]"
      >
        <div className="min-w-0 border-b border-[var(--rule)] px-3 py-2">
          <DialogTitle className="text-[13px] font-semibold leading-5">
            Delete?
          </DialogTitle>
        </div>
        <DialogDescription className="min-w-0 px-3 py-2 text-[13px] leading-5 text-muted-foreground">
          <span className="block truncate" title={name}>
            “{name}”
          </span>
          <span className="mt-1 block">This cannot be undone.</span>
        </DialogDescription>
        <div className="flex shrink-0 justify-end gap-1.5 border-t border-[var(--rule)] px-3 py-2">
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
