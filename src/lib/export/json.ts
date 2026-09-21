import type { Audit, ReleaseCall, Severity } from "@/lib/audit/types";
import { gateFailed } from "@/lib/audit/gate";

export type InspectCounts = Record<Severity, number>;

export type InspectResult = {
  id: string;
  status: Audit["status"];
  targetUrl: string;
  label: string;
  releaseCall?: ReleaseCall;
  score?: number;
  counts: InspectCounts;
  /** False when --fail-on threshold was exceeded or the run did not finish. */
  passed: boolean;
  failOn?: ReleaseCall;
  error?: string;
  summary?: string;
};

function countFindings(audit: Audit): InspectCounts {
  const counts: InspectCounts = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    info: 0,
  };
  for (const finding of audit.findings) {
    counts[finding.severity] += 1;
  }
  return counts;
}

export function auditToInspectResult(
  audit: Audit,
  failOn?: ReleaseCall,
): InspectResult {
  const finished =
    audit.status === "completed" ||
    (audit.status === "stopped" && audit.pages.length > 0);
  const gateOk = failOn ? !gateFailed(audit.releaseCall, failOn) : true;
  const passed = finished && audit.status !== "failed" && gateOk;

  return {
    id: audit.id,
    status: audit.status,
    targetUrl: audit.targetUrl,
    label: audit.label,
    releaseCall: audit.releaseCall,
    score: audit.score,
    counts: countFindings(audit),
    passed,
    failOn,
    error: audit.error,
    summary: audit.summary,
  };
}

export function renderAuditJson(audit: Audit, failOn?: ReleaseCall): string {
  return `${JSON.stringify(auditToInspectResult(audit, failOn), null, 2)}\n`;
}
