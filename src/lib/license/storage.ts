import type { License } from "./index";

const LICENSE_KEY = "probe-license";

export function readLicense(): License | null {
  try {
    const raw = localStorage.getItem(LICENSE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<License>;
    if (
      typeof parsed.key !== "string" ||
      typeof parsed.deviceId !== "string" ||
      typeof parsed.checkedAt !== "string"
    ) {
      return null;
    }
    return {
      key: parsed.key,
      keyHint: parsed.keyHint ?? parsed.key.slice(-4),
      deviceId: parsed.deviceId,
      deviceName: parsed.deviceName ?? "This device",
      activatedAt: parsed.activatedAt ?? parsed.checkedAt,
      checkedAt: parsed.checkedAt,
      expiresAt: parsed.expiresAt ?? null,
      maxDevices: parsed.maxDevices ?? 1,
    };
  } catch {
    return null;
  }
}

export function writeLicense(license: License) {
  try {
    localStorage.setItem(LICENSE_KEY, JSON.stringify(license));
  } catch {
    // Private mode: the user will be asked again next launch.
  }
}

export function clearLicense() {
  try {
    localStorage.removeItem(LICENSE_KEY);
  } catch {
    // Nothing to clear.
  }
}
