import type { ProbeBackend } from "./types";
import { createTauriBackend } from "./tauri";
import { createWebBackend } from "./web";

export const IS_TAURI = process.env.NEXT_PUBLIC_PROBE_TARGET === "tauri";

let instance: ProbeBackend | null = null;

/** The backend for the build target; created lazily so it only runs in the browser. */
export function backend(): ProbeBackend {
  if (!instance) {
    instance = IS_TAURI ? createTauriBackend() : createWebBackend();
  }
  return instance;
}

export type * from "./types";
export { pinnedFirst } from "./types";
