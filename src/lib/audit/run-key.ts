import { createHash } from "node:crypto";

export function auditRunKeyInput(audit: {
  targetUrl: string;
  script?: string;
}): string {
  return `${audit.targetUrl.trim()}\n${(audit.script ?? "").trim()}`;
}

/** Stable id for the same target + script pair. Stored on each audit. */
export function auditRunKey(audit: { targetUrl: string; script?: string }): string {
  return createHash("sha256")
    .update(auditRunKeyInput(audit), "utf8")
    .digest("hex")
    .slice(0, 16);
}

export function runKeyOf(audit: { targetUrl: string; script?: string; runKey?: string }) {
  return audit.runKey ?? auditRunKey(audit);
}
