import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { thumbScreenshotName } from "@/lib/audit/screenshot-names";
import type { Audit, UpdateAuditInput } from "@/lib/audit/types";
import { redactScript } from "@/lib/audit/script-lang";
import {
  auditFileName,
  collectAuditImages,
  renderAuditExport,
} from "@/lib/audit/report";
import { generateDesktopPlan } from "@/lib/plans/generator";
import { planFileName, renderPlanExport } from "@/lib/plans/report";
import { EXPORT_META, type ExportFormat } from "@/lib/export/formats";
import { currentPreparedBy, readOperatorName } from "@/lib/operator";
import { isKind, isPlatform } from "@/lib/plans/options";
import type { Folder, FolderKind, FolderLibrary } from "@/lib/folders/types";
import type { CreatePlanInput, DesktopPlan } from "@/lib/plans/types";
import { DEFAULT_PAGE_SIZE } from "@/lib/paging";
import {
  type AuditSummary,
  type DraftPhase,
  type DraftStepsInput,
  type PageParams,
  type PageResult,
  type PlanSummary,
  type ProbeBackend,
  type StartAuditInput,
} from "./types";

export function createTauriBackend(): ProbeBackend {
  // Screenshots are plain files under the app data dir; the webview loads them
  // through Tauri's asset protocol, which needs an absolute path.
  let auditsDir: string | null = null;
  const auditsDirReady = invoke<string>("audits_dir").then((dir) => {
    auditsDir = dir;
    return dir;
  });

  async function saveReport(
    format: ExportFormat,
    defaultName: string,
    contents: string,
  ) {
    const meta = EXPORT_META[format];
    const target = await save({
      defaultPath: defaultName,
      filters: [{ name: meta.label, extensions: [meta.extension] }],
    });
    if (!target) return;
    await writeTextFile(target, contents);
  }

  async function readScreenshot(auditId: string, filename: string) {
    try {
      const encoded = await invoke<string>("read_audit_file", {
        id: auditId,
        filename,
      });
      return `data:image/png;base64,${encoded}`;
    } catch {
      return null;
    }
  }

  return {
    kind: "tauri",
    listAuditsPage(params?: PageParams) {
      const offset = params?.offset ?? 0;
      const limit = params?.limit ?? DEFAULT_PAGE_SIZE;
      return invoke<PageResult<AuditSummary>>("list_audits_page", { offset, limit });
    },
    async getAudit(id) {
      await auditsDirReady;
      return invoke<Audit | null>("get_audit", { id });
    },
    getAuditLive(id) {
      return invoke<import("@/lib/audit/types").AuditLiveSnapshot | null>(
        "get_audit_live",
        { id },
      );
    },
    startAudit(input: StartAuditInput) {
      return invoke<Audit>("start_audit", { input });
    },
    continueAudit(id) {
      return invoke<void>("continue_audit", { id });
    },
    stopAudit(id) {
      return invoke<void>("stop_audit", { id });
    },
    rerunAudit(id) {
      return invoke<Audit>("rerun_audit", { id });
    },
    setBaseline(id) {
      return invoke<{ runKey: string }>("set_baseline", { id });
    },
    resolveCompareAuditId(id) {
      return invoke<string | null>("resolve_compare_audit_id", { id });
    },
    renameAudit(id, label) {
      return invoke<Audit>("rename_audit", { id, label });
    },
    favoriteAudit(id, favorite) {
      return invoke<Audit>("favorite_audit", { id, favorite });
    },
    updateAudit(id, input: UpdateAuditInput) {
      return invoke<Audit>("update_audit", {
        id,
        input: {
          label: input.label,
          description: input.description ?? "",
          targetUrl: input.targetUrl,
          script: input.script.trim() ? redactScript(input.script) : "",
          raw: input.script,
          headed: input.headed,
        },
      });
    },
    auditScript(id) {
      return invoke<string>("audit_script", { id });
    },
    deleteAudit(id) {
      return invoke<void>("delete_audit", { id });
    },
    async draftSteps(input: DraftStepsInput, onPhase) {
      // Phases arrive as events while the command runs; the invoke resolves
      // with the finished script.
      const stop = onPhase
        ? await listen<DraftPhase>("draft-progress", (event) => onPhase(event.payload))
        : null;
      try {
        return await invoke<string>("draft_steps", { input });
      } finally {
        stop?.();
      }
    },
    listPlansPage(params?: PageParams) {
      const offset = params?.offset ?? 0;
      const limit = params?.limit ?? DEFAULT_PAGE_SIZE;
      return invoke<PageResult<PlanSummary>>("list_plans_page", { offset, limit });
    },
    getPlan: (id) => invoke<DesktopPlan | null>("get_plan", { id }),
    async createPlan(input: CreatePlanInput) {
      if (!input.appName.trim()) throw new Error("Name the desktop app.");
      if (!isPlatform(input.platform)) throw new Error("Pick a platform.");
      if (!isKind(input.kind)) throw new Error("Pick a product kind.");
      const plan = generateDesktopPlan(input);
      await invoke("save_plan", { plan });
      return plan;
    },
    renamePlan(id, appName) {
      return invoke<DesktopPlan>("rename_plan", { id, appName });
    },
    deletePlan(id) {
      return invoke<void>("delete_plan", { id });
    },
    listFolders() {
      return invoke<FolderLibrary>("list_folders");
    },
    createFolder(name) {
      return invoke<Folder>("create_folder", { name });
    },
    renameFolder(id, name) {
      return invoke<Folder>("rename_folder", { id, name });
    },
    deleteFolder(id) {
      return invoke<void>("delete_folder", { id });
    },
    assignFolder(kind: FolderKind, itemId, folderId) {
      return invoke<FolderLibrary>("assign_folder", { kind, itemId, folderId }).then(
        () => undefined,
      );
    },
    screenshotSrc(auditId, filename, thumb) {
      if (!auditsDir) return "";
      const name = thumb ? thumbScreenshotName(filename) : filename;
      return convertFileSrc(`${auditsDir}/${auditId}/${name}`);
    },
    readScreenshot,
    async exportReport(kind, id, format, scope = "full") {
      if (!readOperatorName()) {
        throw new Error("Add your name in Settings before exporting a report.");
      }
      if (kind === "audit") {
        const audit = await invoke<Audit | null>("get_audit", { id });
        if (!audit) throw new Error("Audit not found");
        const images =
          format === "html"
            ? await collectAuditImages(audit, (filename) =>
                readScreenshot(audit.id, filename),
              )
            : {};
        await saveReport(
          format,
          auditFileName(audit, format, scope),
          renderAuditExport(audit, format, images, scope, currentPreparedBy()),
        );
        return;
      }
      const plan = await invoke<DesktopPlan | null>("get_plan", { id });
      if (!plan) throw new Error("Plan not found");
      await saveReport(
        format,
        planFileName(plan, format),
        renderPlanExport(plan, format, currentPreparedBy()),
      );
    },
    demoUrl: () => invoke<string>("demo_url"),
  };
}
