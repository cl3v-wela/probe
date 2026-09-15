import { IS_TAURI } from "@/lib/backend";

export type Device = { id: string; name: string };

const FALLBACK_KEY = "probe-device";

/**
 * Which machine this is, for binding a license seat.
 *
 * Desktop: the platform machine id from Rust, hashed here so the raw id
 * never leaves the device. Web: a random id kept in localStorage; the web
 * build is not gated, this only exists so Settings can show something.
 */
export async function currentDevice(): Promise<Device> {
  if (IS_TAURI) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const raw = await invoke<{ id: string; name: string }>("device_identity");
      return { id: await sha256Hex(`probe:${raw.id}`), name: raw.name || "This device" };
    } catch {
      // Fall through to the stored id.
    }
  }
  return { id: storedId(), name: "This device" };
}

function storedId() {
  try {
    const existing = localStorage.getItem(FALLBACK_KEY);
    if (existing && existing.length >= 8) return existing;
    const fresh = crypto.randomUUID().replace(/-/g, "");
    localStorage.setItem(FALLBACK_KEY, fresh);
    return fresh;
  } catch {
    return "anonymous-device";
  }
}

async function sha256Hex(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
