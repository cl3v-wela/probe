import type {
  Audit,
  AuditStatus,
  ReleaseCall,
  UpdateAuditInput,
} from "@/lib/audit/types";
import type { AuditLiveSnapshot } from "@/lib/audit/types";
import type { ExportFormat, ExportScope } from "@/lib/export/formats";
import type { DraftPhaseListener } from "@/lib/ai/draft";
import type {
  CreatePlanInput,
  DesktopKind,
  DesktopPlan,
  DesktopPlatform,
} from "@/lib/plans/types";
import type { Folder, FolderKind, FolderLibrary } from "@/lib/folders/types";
import type { PageParams, PageResult } from "@/lib/paging";

export type { Folder, FolderKind, FolderLibrary };

export type AuditSummary = {
  id: string;
  createdAt: string;
  targetUrl: string;
  label: string;
  description?: string;
  favorite: boolean;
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

export type { DraftPhase, DraftPhaseListener } from "@/lib/ai/draft";
export type { PageParams, PageResult } from "@/lib/paging";

export type DraftStepsInput = {
  url: string;
  goal: string;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
};

export type StartAuditInput = {
  source: "demo" | "url" | "app";
  url?: string;
  maxPages?: number;
  interact?: boolean;
  label?: string;
  description?: string;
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
  listAuditsPage(params?: PageParams): Promise<PageResult<AuditSummary>>;
  getAudit(id: string): Promise<Audit | null>;
  getAuditLive(id: string): Promise<AuditLiveSnapshot | null>;
  startAudit(input: StartAuditInput): Promise<Audit>;
  continueAudit(id: string): Promise<void>;
  stopAudit(id: string): Promise<void>;
  rerunAudit(id: string): Promise<Audit>;
  setBaseline(id: string): Promise<{ runKey: string }>;
  resolveCompareAuditId(id: string): Promise<string | null>;
  renameAudit(id: string, label: string): Promise<Audit>;
  favoriteAudit(id: string, favorite: boolean): Promise<Audit>;
  updateAudit(id: string, input: UpdateAuditInput): Promise<Audit>;
  auditScript(id: string): Promise<string>;
  deleteAudit(id: string): Promise<void>;
  /** `onPhase` fires as the drafter moves through its steps. */
  draftSteps(input: DraftStepsInput, onPhase?: DraftPhaseListener): Promise<string>;
  listPlansPage(params?: PageParams): Promise<PageResult<PlanSummary>>;
  getPlan(id: string): Promise<DesktopPlan | null>;
  createPlan(input: CreatePlanInput): Promise<DesktopPlan>;
  renamePlan(id: string, appName: string): Promise<DesktopPlan>;
  deletePlan(id: string): Promise<void>;
  listFolders(): Promise<FolderLibrary>;
  createFolder(name: string): Promise<Folder>;
  renameFolder(id: string, name: string): Promise<Folder>;
  deleteFolder(id: string): Promise<void>;
  assignFolder(
    kind: FolderKind,
    itemId: string,
    folderId: string | null,
  ): Promise<void>;
  /** A URL the webview can load for a stored screenshot. Pass `thumb` for the small variant. */
  screenshotSrc(auditId: string, filename: string, thumb?: boolean): string;
  /** PNG as a data URI for embedding in an HTML/PDF report. */
  readScreenshot(auditId: string, filename: string): Promise<string | null>;
  /** Hands a report file to the user (download or save dialog). */
  exportReport(
    kind: "audit" | "plan",
    id: string,
    format: ExportFormat,
    scope?: ExportScope,
  ): Promise<void>;
  /** Where the Harbor demo product is being served. */
  demoUrl(): Promise<string>;
}

/** Favorites first; within each group the original (newest-first) order holds. */
export function pinnedFirst<T extends { favorite: boolean }>(items: T[]): T[] {
  return [...items].sort((a, b) => Number(b.favorite) - Number(a.favorite));
}

export function summarizeAudit(audit: Audit): AuditSummary {
  return {
    id: audit.id,
    createdAt: audit.createdAt,
    targetUrl: audit.targetUrl,
    label: audit.label,
    description: audit.description,
    favorite: Boolean(audit.favorite),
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
