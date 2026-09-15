import { IS_TAURI } from "@/lib/backend";

/**
 * License keys for the desktop build.
 *
 * Keys live in Supabase (see supabase/licenses.sql). The app holds only the
 * anon key and talks to three RPC functions: activate, check, deactivate.
 * A successful activation is cached locally; the app re-checks it in the
 * background once a day and keeps working offline for up to GRACE_MS.
 *
 * The web build is a developer tool and is not gated. A desktop build with
 * no Supabase URL configured is not gated either, so `npm run tauri:dev`
 * works out of the box; release builds must set the two env vars.
 */
export const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const LICENSE_CONFIGURED = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
export const LICENSE_REQUIRED = IS_TAURI && LICENSE_CONFIGURED;

/** How long a cached activation is trusted without a successful check. */
export const GRACE_MS = 7 * 24 * 60 * 60 * 1000;
/** How often to re-check while online. */
export const RECHECK_MS = 24 * 60 * 60 * 1000;

export const KEY_PLACEHOLDER = "PROBE-XXXX-XXXX-XXXX-XXXX";

/** What the app remembers after a successful activation. */
export type License = {
  key: string;
  keyHint: string;
  deviceId: string;
  deviceName: string;
  activatedAt: string;
  checkedAt: string;
  expiresAt: string | null;
  maxDevices: number;
};

export type LicenseCode =
  | "invalid_key"
  | "not_found"
  | "revoked"
  | "expired"
  | "device_limit"
  | "not_activated"
  | "offline"
  | "server";

export type LicenseResult =
  | { ok: true; license: License }
  | { ok: false; code: LicenseCode; message: string };

/**
 * PROBE-XXXX-XXXX-XXXX-XXXX, from whatever the user pasted: any case, with or
 * without dashes or spaces. Null if it cannot be a key.
 */
export function normalizeKey(raw: string): string | null {
  const flat = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = flat.startsWith("PROBE") ? flat.slice(5) : flat;
  if (!/^[A-Z0-9]{16}$/.test(body)) return null;
  return `PROBE-${body.match(/.{4}/g)!.join("-")}`;
}

export function maskKey(hint: string) {
  return `PROBE-••••-••••-••••-${hint}`;
}

export function describeCode(code: LicenseCode, detail?: { expiresAt?: string | null; maxDevices?: number }) {
  switch (code) {
    case "invalid_key":
      return `That does not look like a key. Keys read ${KEY_PLACEHOLDER}.`;
    case "not_found":
      return "This key is not recognized. Check for typos, or ask for a new key.";
    case "revoked":
      return "This key has been revoked.";
    case "expired":
      return detail?.expiresAt
        ? `This key expired on ${new Date(detail.expiresAt).toLocaleDateString()}.`
        : "This key has expired.";
    case "device_limit":
      return detail?.maxDevices && detail.maxDevices > 1
        ? `This key is already in use on ${detail.maxDevices} devices. Deactivate one of them first.`
        : "This key is already in use on another device. Deactivate it there first (Settings → License).";
    case "not_activated":
      return "This device is no longer activated for that key.";
    case "offline":
      return "Could not reach the license server. Check your connection and try again.";
    case "server":
      return "The license server returned an error. Try again in a moment.";
  }
}
