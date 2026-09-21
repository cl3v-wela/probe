import { IS_TAURI } from "@/lib/backend";

/** Closes the splash window and shows the main shell. Safe to call more than once. */
export async function revealMainWindow() {
  if (!IS_TAURI) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  if (getCurrentWindow().label !== "main") return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("reveal_main").catch(() => undefined);
}
