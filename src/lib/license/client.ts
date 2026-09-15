import { APP_VERSION } from "@/lib/app";
import {
  describeCode,
  normalizeKey,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  type License,
  type LicenseCode,
  type LicenseResult,
} from "./index";
import type { Device } from "./device";

/** Shape of the jsonb the SQL functions return. */
type RpcReply =
  | { ok: true; keyHint: string; expiresAt: string | null; maxDevices: number; checkedAt: string }
  | { ok: false; code: string; expiresAt?: string | null; maxDevices?: number };

const TIMEOUT_MS = 10_000;

export async function activateLicense(rawKey: string, device: Device): Promise<LicenseResult> {
  const key = normalizeKey(rawKey);
  if (!key) return failure("invalid_key");
  const reply = await rpc("license_activate", {
    key,
    device_id: device.id,
    device_name: device.name,
    app_version: APP_VERSION,
  });
  return toResult(reply, key, device, new Date().toISOString());
}

export async function checkLicense(current: License): Promise<LicenseResult> {
  const reply = await rpc("license_check", {
    key: current.key,
    device_id: current.deviceId,
    app_version: APP_VERSION,
  });
  return toResult(
    reply,
    current.key,
    { id: current.deviceId, name: current.deviceName },
    current.activatedAt,
  );
}

export async function deactivateLicense(current: License): Promise<{ ok: boolean; message?: string }> {
  const reply = await rpc("license_deactivate", {
    key: current.key,
    device_id: current.deviceId,
  });
  if (reply.kind === "reply" && reply.body.ok) return { ok: true };
  if (reply.kind === "reply") return { ok: false, message: describeCode("not_found") };
  return { ok: false, message: describeCode(reply.code) };
}

function toResult(
  reply: Awaited<ReturnType<typeof rpc>>,
  key: string,
  device: Device,
  activatedAt: string,
): LicenseResult {
  if (reply.kind !== "reply") return failure(reply.code);
  const body = reply.body;
  if (!body.ok) {
    const code = toCode(body.code);
    return {
      ok: false,
      code,
      message: describeCode(code, { expiresAt: body.expiresAt, maxDevices: body.maxDevices }),
    };
  }
  return {
    ok: true,
    license: {
      key,
      keyHint: body.keyHint,
      deviceId: device.id,
      deviceName: device.name,
      activatedAt,
      checkedAt: new Date().toISOString(),
      expiresAt: body.expiresAt ?? null,
      maxDevices: body.maxDevices ?? 1,
    },
  };
}

function toCode(code: string): LicenseCode {
  switch (code) {
    case "not_found":
    case "revoked":
    case "expired":
    case "device_limit":
    case "not_activated":
      return code;
    case "invalid":
      return "invalid_key";
    default:
      return "server";
  }
}

function failure(code: LicenseCode): LicenseResult {
  return { ok: false, code, message: describeCode(code) };
}

/**
 * Calls a PostgREST RPC function with the anon key. Network trouble and
 * server errors come back as codes rather than throwing, so callers can tell
 * "the server said no" from "we could not ask".
 */
async function rpc(
  name: string,
  args: Record<string, string | null>,
): Promise<{ kind: "reply"; body: RpcReply } | { kind: "error"; code: "offline" | "server" }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_ANON_KEY,
        // Legacy anon keys are JWTs and also go in Authorization; the newer
        // sb_publishable_… keys are apikey-only.
        ...(SUPABASE_ANON_KEY.startsWith("eyJ")
          ? { Authorization: `Bearer ${SUPABASE_ANON_KEY}` }
          : {}),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
      signal: controller.signal,
    });
    if (!response.ok) return { kind: "error", code: "server" };
    const body = (await response.json()) as RpcReply;
    if (!body || typeof body !== "object" || typeof body.ok !== "boolean") {
      return { kind: "error", code: "server" };
    }
    return { kind: "reply", body };
  } catch {
    return { kind: "error", code: "offline" };
  } finally {
    clearTimeout(timer);
  }
}
