"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { backend, IS_TAURI } from "@/lib/backend";

const HARBOR_WINDOW = "harbor";

/**
 * Opens the Harbor demo product. In the browser it is just another route; in
 * the desktop app it gets its own decorated window so the frameless shell
 * (and its only way to close the app) never navigates away.
 */
export function DemoProductLink({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);

  if (!IS_TAURI) {
    return (
      <Link href="/sandbox" className={className}>
        {children}
      </Link>
    );
  }

  async function open() {
    setBusy(true);
    try {
      const url = await backend().demoUrl();
      const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
      const existing = await WebviewWindow.getByLabel(HARBOR_WINDOW);
      if (existing) {
        await existing.unminimize();
        await existing.setFocus();
        return;
      }
      new WebviewWindow(HARBOR_WINDOW, {
        url,
        title: "Harbor — demo product",
        width: 1100,
        height: 760,
        minWidth: 720,
        minHeight: 480,
        center: true,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      onClick={() => void open()}
    >
      {children}
    </button>
  );
}
