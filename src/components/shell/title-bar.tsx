"use client";

import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * In-app title bar for the frameless Tauri window. The bar itself is the drag
 * region; children are pointer-transparent so a press anywhere on the strip
 * starts a move (double-click toggles maximize, handled by Tauri).
 *
 * On macOS the window keeps its native traffic lights (see
 * tauri.macos.conf.json), so we only reserve room for them.
 */
export function TitleBar() {
  const [maximized, setMaximized] = useState(false);
  const [mac, setMac] = useState(false);

  useEffect(() => {
    setMac(/Mac/.test(navigator.userAgent));
    const win = getCurrentWindow();
    let cancelled = false;
    let unlisten: (() => void) | undefined;

    const sync = () =>
      win.isMaximized().then((value) => {
        if (!cancelled) setMaximized(value);
      });

    void sync();
    win.onResized(() => void sync()).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  return (
    <header
      data-tauri-drag-region
      className={`probe-chrome flex h-9 shrink-0 items-stretch border-b border-[var(--sidebar-border)] bg-[var(--chrome)] text-[var(--chrome-ink)] ${
        mac ? "pl-[78px]" : "pl-2.5"
      }`}
    >
      <div className="pointer-events-none flex items-center gap-2">
        <span className="grid size-4 place-items-center rounded-[3px] bg-[var(--seal)] text-[9px] font-semibold text-[var(--primary-foreground)]">
          P
        </span>
        <span className="text-xs font-medium tracking-tight text-[var(--chrome-ink)]/80">
          Probe
        </span>
      </div>
      <div className="pointer-events-none flex-1" />
      {mac ? null : (
        <div className="flex items-stretch">
          <WindowButton
            label="Minimize"
            onClick={() => void getCurrentWindow().minimize()}
          >
            <Minus className="size-3.5" strokeWidth={1.5} />
          </WindowButton>
          <WindowButton
            label={maximized ? "Restore" : "Maximize"}
            onClick={() => void getCurrentWindow().toggleMaximize()}
          >
            {maximized ? (
              <Copy className="size-3" strokeWidth={1.5} />
            ) : (
              <Square className="size-3" strokeWidth={1.5} />
            )}
          </WindowButton>
          <WindowButton
            label="Close"
            onClick={() => void getCurrentWindow().close()}
            className="hover:bg-[#c42b1c] hover:text-white"
          >
            <X className="size-4" strokeWidth={1.5} />
          </WindowButton>
        </div>
      )}
    </header>
  );
}

function WindowButton({
  label,
  onClick,
  className = "hover:bg-[var(--chrome-ink)]/8",
  children,
}: {
  label: string;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`inline-flex w-[46px] items-center justify-center text-[var(--chrome-ink)]/80 outline-none focus-visible:bg-[var(--chrome-ink)]/8 ${className}`}
    >
      {children}
    </button>
  );
}
