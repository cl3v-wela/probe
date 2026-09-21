"use client";

import { useEffect, useSyncExternalStore } from "react";
import { activateLicense, checkLicense, deactivateLicense } from "./client";
import { currentDevice } from "./device";
import { GRACE_MS, LICENSE_REQUIRED, RECHECK_MS, type License, type LicenseCode } from "./index";
import { clearLicense, readLicense, writeLicense } from "./storage";
import { markWelcomePending } from "./welcome";

/**
 * One license state for the whole window, shared by the gate and Settings.
 *
 * - off:        this build is not gated (web, or no Supabase configured)
 * - loading:    reading the cache; render nothing rather than flash the shell
 * - unlicensed: no key yet, or the server rejected the cached one
 * - active:     cached activation is trusted; may be re-verifying quietly
 * - locked:     cache is older than the grace period and the server could
 *               not be reached; a successful check unlocks
 */
export type LicenseStatus =
  | { phase: "off" }
  | { phase: "loading" }
  | { phase: "unlicensed"; message?: string }
  | { phase: "active"; license: License; verifying: boolean }
  | { phase: "locked"; license: License; message: string; retrying: boolean };

let status: LicenseStatus = LICENSE_REQUIRED ? { phase: "loading" } : { phase: "off" };
let started = false;
const listeners = new Set<() => void>();

function set(next: LicenseStatus) {
  status = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const SERVER_STATUS: LicenseStatus = { phase: "loading" };

/** Codes that mean "the server said no", as opposed to "we could not ask". */
const DEFINITIVE: ReadonlySet<LicenseCode> = new Set([
  "not_found",
  "revoked",
  "expired",
  "device_limit",
  "not_activated",
  "invalid_key",
]);

function start() {
  if (started || !LICENSE_REQUIRED) return;
  started = true;
  const cached = readLicense();
  if (!cached) {
    set({ phase: "unlicensed" });
    return;
  }
  const age = Date.now() - new Date(cached.checkedAt).getTime();
  if (Number.isNaN(age) || age > GRACE_MS) {
    set({
      phase: "locked",
      license: cached,
      message: "Probe has not been able to verify its license for a while. Connect to the internet to continue.",
      retrying: true,
    });
    void recheck();
    return;
  }
  set({ phase: "active", license: cached, verifying: age > RECHECK_MS });
  if (age > RECHECK_MS) void recheck();
}

async function recheck(): Promise<void> {
  const before = status;
  if (before.phase !== "active" && before.phase !== "locked") return;
  set(before.phase === "active" ? { ...before, verifying: true } : { ...before, retrying: true });

  const result = await checkLicense(before.license);
  // Something else (deactivate) may have moved on while we waited.
  const after = status;
  if (after.phase !== "active" && after.phase !== "locked") return;

  if (result.ok) {
    writeLicense(result.license);
    set({ phase: "active", license: result.license, verifying: false });
    return;
  }
  if (DEFINITIVE.has(result.code)) {
    clearLicense();
    set({ phase: "unlicensed", message: result.message });
    return;
  }
  // Offline or server trouble: keep whatever trust we had.
  set(
    after.phase === "active"
      ? { ...after, verifying: false }
      : { ...after, message: result.message, retrying: false },
  );
}

async function activate(rawKey: string): Promise<string | null> {
  const device = await currentDevice();
  const result = await activateLicense(rawKey, device);
  if (!result.ok) return result.message;
  writeLicense(result.license);
  markWelcomePending();
  set({ phase: "active", license: result.license, verifying: false });
  return null;
}

async function deactivate(): Promise<string | null> {
  const before = status;
  if (before.phase !== "active" && before.phase !== "locked") return null;
  const result = await deactivateLicense(before.license);
  if (!result.ok) return result.message ?? "Could not deactivate.";
  clearLicense();
  set({ phase: "unlicensed", message: "This device was deactivated. The key is free to use elsewhere." });
  return null;
}

export function useLicense() {
  const current = useSyncExternalStore(
    subscribe,
    () => status,
    () => SERVER_STATUS,
  );
  useEffect(() => {
    start();
  }, []);
  return { status: current, activate, recheck, deactivate };
}
