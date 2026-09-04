import type { Audit } from "@/lib/audit/types";
import type { CreatePlanInput, DesktopPlan } from "@/lib/plans/types";
import type {
  AuditSummary,
  DraftStepsInput,
  PlanSummary,
  ProbeBackend,
  StartAuditInput,
} from "./types";

async function readJson<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => null)) as
    | (T & { error?: string })
    | null;
  if (!response.ok) {
    throw new Error(body?.error || `Request failed (${response.status})`);
  }
  return body as T;
}

async function getOrNull<T>(url: string): Promise<T | null> {
  const response = await fetch(url, { cache: "no-store" });
  if (response.status === 404) return null;
  return readJson<T>(response);
}

function postJson<T>(url: string, payload: unknown) {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }).then((response) => readJson<T>(response));
}

export function createWebBackend(): ProbeBackend {
  return {
    kind: "web",
    listAudits: () =>
      fetch("/api/audits", { cache: "no-store" }).then((r) =>
        readJson<AuditSummary[]>(r),
      ),
    getAudit: (id) => getOrNull<Audit>(`/api/audits/${id}`),
    startAudit: (input: StartAuditInput) =>
      postJson<Audit>("/api/audits", input),
    continueAudit: (id) =>
      postJson<{ ok: boolean }>(`/api/audits/${id}/continue`, {}).then(
        () => undefined,
      ),
    stopAudit: (id) =>
      postJson<{ ok: boolean }>(`/api/audits/${id}/stop`, {}).then(
        () => undefined,
      ),
    rerunAudit: (id) => postJson<Audit>(`/api/audits/${id}/rerun`, {}),
    renameAudit: (id, label) =>
      fetch(`/api/audits/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label }),
      }).then((response) => readJson<Audit>(response)),
    draftSteps: (input: DraftStepsInput) =>
      postJson<{ script: string }>("/api/ai/draft-steps", input).then(
        (body) => body.script,
      ),
    listPlans: () =>
      fetch("/api/plans", { cache: "no-store" }).then((r) =>
        readJson<PlanSummary[]>(r),
      ),
    getPlan: (id) => getOrNull<DesktopPlan>(`/api/plans/${id}`),
    createPlan: (input: CreatePlanInput) =>
      postJson<DesktopPlan>("/api/plans", input),
    renamePlan: (id, appName) =>
      fetch(`/api/plans/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appName }),
      }).then((response) => readJson<DesktopPlan>(response)),
    screenshotSrc: (auditId, filename) =>
      `/api/audits/${auditId}/files/${filename}`,
    async exportReport(kind, id, format) {
      const anchor = document.createElement("a");
      anchor.href = `/api/${kind}s/${id}/markdown?format=${format}`;
      anchor.download = "";
      anchor.rel = "noopener";
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
    },
    demoUrl: () => Promise.resolve("/sandbox"),
  };
}
