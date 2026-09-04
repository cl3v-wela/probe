import type { Audit, UpdateAuditInput } from "@/lib/audit/types";
import type { CreatePlanInput, DesktopPlan } from "@/lib/plans/types";
import { readOperatorName } from "@/lib/operator";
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

function blobToDataUri(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read image"));
    reader.readAsDataURL(blob);
  });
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
    updateAudit: (id, input: UpdateAuditInput) =>
      fetch(`/api/audits/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }).then((response) => readJson<Audit>(response)),
    auditScript: (id) =>
      fetch(`/api/audits/${id}/script`, { cache: "no-store" }).then((response) =>
        readJson<{ script: string }>(response).then((body) => body.script),
      ),
    deleteAudit: (id) =>
      fetch(`/api/audits/${id}`, { method: "DELETE" }).then((response) =>
        readJson<{ ok: boolean }>(response).then(() => undefined),
      ),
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
    deletePlan: (id) =>
      fetch(`/api/plans/${id}`, { method: "DELETE" }).then((response) =>
        readJson<{ ok: boolean }>(response).then(() => undefined),
      ),
    screenshotSrc: (auditId, filename) =>
      `/api/audits/${auditId}/files/${filename}`,
    async readScreenshot(auditId, filename) {
      const response = await fetch(`/api/audits/${auditId}/files/${filename}`);
      if (!response.ok) return null;
      return blobToDataUri(await response.blob());
    },
    async exportReport(kind, id, format, scope = "full") {
      const anchor = document.createElement("a");
      const scopeQuery = kind === "audit" ? `&scope=${scope}` : "";
      const by = encodeURIComponent(readOperatorName());
      anchor.href = `/api/${kind}s/${id}/markdown?format=${format}${scopeQuery}&by=${by}`;
      anchor.download = "";
      anchor.rel = "noopener";
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
    },
    demoUrl: () => Promise.resolve("/sandbox"),
  };
}
