import type { Audit, AuditStatus, ReleaseCall } from "@/lib/audit/types";
import type { ExportFormat } from "@/lib/export/formats";
import type {
  CreatePlanInput,
  DesktopKind,
  DesktopPlan,
  DesktopPlatform,
} from "@/lib/plans/types";

export type AuditSummary = {
  id: string;
  createdAt: string;
  targetUrl: string;
  label: string;
  status: AuditStatus;
  score?: number;
  releaseCall?: ReleaseCall;
  findingCount: number;
};

export type PlanSummary = {
  id: string;
  createdAt: string;
  appName: string;
  platform: DesktopPlatform;
  kind: DesktopKind;
  caseCount: number;
};

export type DraftStepsInput = {
  url: string;
  goal: string;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
};

export type StartAuditInput = {
  source: "demo" | "url";
  url?: string;
  maxPages?: number;
  interact?: boolean;
  label?: string;
  script?: string;
  headed?: boolean;
};

/**
 * Everything the UI needs from "the other side". On the web that is the
 * Next.js API routes; in the desktop app it is Tauri commands plus the Node
 * crawler sidecar. Pages only ever talk to this interface.
 */
export interface ProbeBackend {
  readonly kind: "web" | "tauri";
  listAudits(): Promise<AuditSummary[]>;
  getAudit(id: string): Promise<Audit | null>;
  startAudit(input: StartAuditInput): Promise<Audit>;
  continueAudit(id: string): Promise<void>;
  stopAudit(id: string): Promise<void>;
  rerunAudit(id: string): Promise<Audit>;
  renameAudit(id: string, label: string): Promise<Audit>;
  draftSteps(input: DraftStepsInput): Promise<string>;
  listPlans(): Promise<PlanSummary[]>;
  getPlan(id: string): Promise<DesktopPlan | null>;
  createPlan(input: CreatePlanInput): Promise<DesktopPlan>;
  renamePlan(id: string, appName: string): Promise<DesktopPlan>;
  /** A URL the webview can load for a stored screenshot. */
  screenshotSrc(auditId: string, filename: string): string;
  /** Hands a report file to the user (download or save dialog). */
  exportReport(
    kind: "audit" | "plan",
    id: string,
    format: ExportFormat,
  ): Promise<void>;
  /** Where the Harbor demo product is being served. */
  demoUrl(): Promise<string>;
}

export function summarizeAudit(audit: Audit): AuditSummary {
  return {
    id: audit.id,
    createdAt: audit.createdAt,
    targetUrl: audit.targetUrl,
    label: audit.label,
    status: audit.status,
    score: audit.score,
    releaseCall: audit.releaseCall,
    findingCount: audit.findings.length,
  };
}

export function summarizePlan(plan: DesktopPlan): PlanSummary {
  return {
    id: plan.id,
    createdAt: plan.createdAt,
    appName: plan.appName,
    platform: plan.platform,
    kind: plan.kind,
    caseCount: plan.cases.length,
  };
}
