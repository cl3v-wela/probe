import { thumbScreenshotName } from "@/lib/audit/screenshot-names";
import type { Audit, AuditLiveSnapshot, UpdateAuditInput } from "@/lib/audit/types";
import type { Folder, FolderKind, FolderLibrary } from "@/lib/folders/types";
import type { CreatePlanInput, DesktopPlan } from "@/lib/plans/types";
import { readOperatorName } from "@/lib/operator";
import { DEFAULT_PAGE_SIZE } from "@/lib/paging";
import type {
  AuditSummary,
  DraftPhase,
  DraftPhaseListener,
  DraftStepsInput,
  PageParams,
  PageResult,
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

/**
 * The draft route streams NDJSON: `{ phase }` lines while it works, then one
 * `{ script }` or `{ error }`. Each phase is handed to `onPhase` as it lands.
 */
async function readDraftStream(
  url: string,
  payload: DraftStepsInput,
  onPhase?: DraftPhaseListener,
): Promise<string> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok || !response.body) {
    return readJson<{ script: string }>(response).then((body) => body.script);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let script: string | null = null;
  let failure: string | null = null;
  const take = (line: string) => {
    if (!line.trim()) return;
    const event = JSON.parse(line) as {
      phase?: DraftPhase;
      script?: string;
      error?: string;
    };
    if (event.phase) onPhase?.(event.phase);
    if (typeof event.script === "string") script = event.script;
    if (typeof event.error === "string") failure = event.error;
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newline = buffer.indexOf("\n");
    while (newline >= 0) {
      take(buffer.slice(0, newline));
      buffer = buffer.slice(newline + 1);
      newline = buffer.indexOf("\n");
    }
  }
  take(buffer);
  if (failure) throw new Error(failure);
  if (script === null) throw new Error("The model did not return a script.");
  return script;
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
    listAuditsPage: (params?: PageParams) => {
      const offset = params?.offset ?? 0;
      const limit = params?.limit ?? DEFAULT_PAGE_SIZE;
      return fetch(`/api/audits?offset=${offset}&limit=${limit}`, {
        cache: "no-store",
      }).then((r) => readJson<PageResult<AuditSummary>>(r));
    },
    getAudit: (id) => getOrNull<Audit>(`/api/audits/${id}`),
    getAuditLive: (id) => getOrNull<AuditLiveSnapshot>(`/api/audits/${id}/live`),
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
    setBaseline: (id) =>
      postJson<{ runKey: string }>(`/api/audits/${id}/baseline`, {}),
    resolveCompareAuditId: (id) =>
      fetch(`/api/audits/${id}/compare`, { cache: "no-store" }).then((response) =>
        readJson<{ compareId: string | null }>(response).then(
          (body) => body.compareId,
        ),
      ),
    renameAudit: (id, label) =>
      fetch(`/api/audits/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label }),
      }).then((response) => readJson<Audit>(response)),
    favoriteAudit: (id, favorite) =>
      fetch(`/api/audits/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ favorite }),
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
    draftSteps: (input: DraftStepsInput, onPhase) =>
      readDraftStream("/api/ai/draft-steps", input, onPhase),
    listPlansPage: (params?: PageParams) => {
      const offset = params?.offset ?? 0;
      const limit = params?.limit ?? DEFAULT_PAGE_SIZE;
      return fetch(`/api/plans?offset=${offset}&limit=${limit}`, {
        cache: "no-store",
      }).then((r) => readJson<PageResult<PlanSummary>>(r));
    },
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
    listFolders: () =>
      fetch("/api/folders", { cache: "no-store" }).then((r) =>
        readJson<FolderLibrary>(r),
      ),
    createFolder: (name) => postJson<Folder>("/api/folders", { name }),
    renameFolder: (id, name) =>
      fetch(`/api/folders/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      }).then((response) => readJson<Folder>(response)),
    deleteFolder: (id) =>
      fetch(`/api/folders/${id}`, { method: "DELETE" }).then((response) =>
        readJson<{ ok: boolean }>(response).then(() => undefined),
      ),
    assignFolder: (kind: FolderKind, itemId, folderId) =>
      fetch("/api/folders/assign", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, itemId, folderId }),
      }).then((response) =>
        readJson<FolderLibrary>(response).then(() => undefined),
      ),
    screenshotSrc: (auditId, filename, thumb) =>
      `/api/audits/${auditId}/files/${thumb ? thumbScreenshotName(filename) : filename}`,
    async readScreenshot(auditId, filename) {
      const response = await fetch(`/api/audits/${auditId}/files/${filename}`);
      if (!response.ok) return null;
      return blobToDataUri(await response.blob());
    },
    async exportReport(kind, id, format, scope = "full") {
      const name = readOperatorName();
      if (!name) {
        throw new Error("Add your name in Settings before exporting a report.");
      }
      const anchor = document.createElement("a");
      const scopeQuery = kind === "audit" ? `&scope=${scope}` : "";
      const by = encodeURIComponent(name);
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
