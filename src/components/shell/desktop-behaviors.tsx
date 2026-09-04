"use client";

import { useEffect } from "react";
import { IS_TAURI } from "@/lib/backend";

const IS_RELEASE = process.env.NODE_ENV === "production";

/**
 * Strips the browser habits out of the desktop build: no right-click menu, no
 * reload/print shortcuts, no navigating away when a file is dropped on the
 * window. Development keeps them so devtools stay reachable.
 */
export function DesktopBehaviors() {
  useEffect(() => {
    if (!IS_TAURI) return;

    const onDrag = (event: DragEvent) => event.preventDefault();
    document.addEventListener("dragover", onDrag);
    document.addEventListener("drop", onDrag);

    if (!IS_RELEASE) {
      return () => {
        document.removeEventListener("dragover", onDrag);
        document.removeEventListener("drop", onDrag);
      };
    }

    const onContextMenu = (event: MouseEvent) => event.preventDefault();
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (
        event.key === "F5" ||
        (mod && (key === "r" || key === "p" || key === "u")) ||
        (mod && event.shiftKey && key === "i")
      ) {
        event.preventDefault();
      }
    };
    document.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("dragover", onDrag);
      document.removeEventListener("drop", onDrag);
      document.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return null;
}
