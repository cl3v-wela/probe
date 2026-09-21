export type Severity = "critical" | "high" | "medium" | "low" | "info";

export type FindingCategory =
  | "crash"
  | "network"
  | "accessibility"
  | "functional"
  | "content"
  | "performance"
  | "security";

export type AuditStatus =
  | "draft"
  | "queued"
  | "running"
  | "waiting"
  | "completed"
  | "failed"
  | "stopped";

export type ReleaseCall = "block" | "caution" | "ship";

export type Finding = {
  id: string;
  severity: Severity;
  category: FindingCategory;
  title: string;
  description: string;
  pageUrl: string;
  selector?: string;
  evidence?: string;
  reproduction: string[];
  suggestedFix: string;
  testCase: string;
};

export type PageResult = {
  url: string;
  title: string;
  status: number | null;
  loadMs: number;
  screenshotDesktop: string | null;
  screenshotMobile: string | null;
  consoleErrors: { type: string; text: string }[];
  pageErrors: string[];
  networkFailures: { url: string; status: number; method: string }[];
};

export type CriterionResult = "pass" | "fail" | "skipped" | "pending" | "running";

export type AcceptanceCriterion = {
  id: string;
  step: string;
  expected: string;
  result: CriterionResult;
  detail?: string;
  pageUrl?: string;
  screenshot?: string;
  screenshotAt?: string;
};

export type GeneratedTest = {
  id: string;
  title: string;
  area: string;
  steps: string[];
  expected: string;
};

export type Audit = {
  id: string;
  createdAt: string;
  updatedAt: string;
  targetUrl: string;
  label: string;
  /** Short note so a truncated title still makes sense in lists. */
  description?: string;
  /** Pinned to the top of lists by the user. */
  favorite?: boolean;
  /** Set when this run was started with Run again. */
  sourceAuditId?: string;
  /** Hash of target + script; used for baseline lookup. */
  runKey?: string;
  status: AuditStatus;
  progress: string;
  currentUrl?: string;
  /** MJPEG stream of the inspection browser; present only while the run is live. */
  liveUrl?: string;
  error?: string;
  maxPages: number;
  interact: boolean;
  /** Redacted copy of the user's script. Secrets are not stored here. */
  script?: string;
  headed?: boolean;
  durationMs?: number;
  score?: number;
  releaseCall?: ReleaseCall;
  summary?: string;
  /** Scripted steps treated as the release gate. */
  criteria?: AcceptanceCriterion[];
  findings: Finding[];
  pages: PageResult[];
  tests: GeneratedTest[];
};

/** Lightweight payload for live-run polling (no findings/pages/tests). */
export type AuditLiveSnapshot = Pick<
  Audit,
  | "id"
  | "status"
  | "progress"
  | "currentUrl"
  | "liveUrl"
  | "updatedAt"
  | "criteria"
  | "error"
  | "targetUrl"
  | "label"
  | "script"
  | "headed"
>;

export type CreateAuditInput = {
  targetUrl: string;
  label?: string;
  description?: string;
  maxPages?: number;
  interact?: boolean;
  script?: string;
  headed?: boolean;
  sourceAuditId?: string;
};

export type UpdateAuditInput = {
  label: string;
  description?: string;
  targetUrl: string;
  script: string;
  headed: boolean;
};

const DESCRIPTION_MAX = 200;

/** One line, optional. Empty becomes undefined. */
export function cleanDescription(value?: string) {
  const next = (value ?? "").trim().replace(/\s+/g, " ");
  if (!next) return undefined;
  return next.length > DESCRIPTION_MAX ? next.slice(0, DESCRIPTION_MAX) : next;
}
