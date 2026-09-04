"use client";

import { useEffect, useState } from "react";
import { useToast } from "@/components/shell/toast";

export function RenameTitle({
  value,
  disabled,
  onSave,
}: {
  value: string;
  disabled?: boolean;
  onSave: (next: string) => Promise<void>;
}) {
  const toast = useToast();
  const [text, setText] = useState(value);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setText(value);
  }, [value]);

  const dirty = text.trim() !== value.trim();

  async function commit() {
    const next = text.trim();
    if (!next || next === value || busy || disabled) {
      setText(value);
      return;
    }
    setBusy(true);
    try {
      await onSave(next);
      toast(`Saved “${next}”.`);
    } catch {
      setText(value);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <input
        aria-label="Name"
        disabled={disabled || busy}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void commit();
          }
          if (event.key === "Escape") setText(value);
        }}
        className="min-w-0 max-w-[16rem] bg-transparent text-[13px] font-semibold tracking-tight outline-none focus-visible:border-b focus-visible:border-[var(--seal)] disabled:opacity-60"
      />
      {dirty || busy ? (
        <button
          type="button"
          className="probe-btn"
          disabled={disabled || busy || !text.trim()}
          onClick={() => void commit()}
        >
          {busy ? "Saving…" : "Save"}
        </button>
      ) : null}
    </span>
  );
}
