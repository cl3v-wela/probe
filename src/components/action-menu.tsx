"use client";

import { Ellipsis } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

const CloseMenu = createContext<() => void>(() => undefined);

export function ActionMenu({
  disabled,
  children,
}: {
  disabled?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <CloseMenu.Provider value={() => setOpen(false)}>
      <span ref={root} className="relative inline-flex">
        <button
          type="button"
          className="probe-btn px-1.5"
          aria-label="More actions"
          aria-expanded={open}
          aria-haspopup="menu"
          disabled={disabled}
          onClick={() => setOpen((value) => !value)}
        >
          <Ellipsis className="size-3.5" strokeWidth={1.75} />
        </button>
        {open ? (
          <div
            role="menu"
            className="absolute top-full right-0 z-20 mt-1 min-w-44 border border-[var(--rule)] bg-[var(--paper)] py-1 shadow-sm"
          >
            {children}
          </div>
        ) : null}
      </span>
    </CloseMenu.Provider>
  );
}

export function ActionMenuItem({
  disabled,
  onSelect,
  children,
}: {
  disabled?: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  const close = useContext(CloseMenu);

  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      className="flex w-full items-center px-2.5 py-1.5 text-left text-[13px] hover:bg-muted disabled:opacity-50"
      onClick={() => {
        close();
        onSelect();
      }}
    >
      {children}
    </button>
  );
}

export function ActionMenuSeparator() {
  return <div role="separator" className="my-1 border-t border-[var(--rule)]" />;
}

export function ActionMenuLabel({ children }: { children: ReactNode }) {
  return (
    <p className="px-2.5 pt-1.5 pb-0.5 text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase">
      {children}
    </p>
  );
}
