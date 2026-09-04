import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import type { Audit } from "@/lib/audit/types";
import { auditFileName, renderAuditExport } from "@/lib/audit/report";
import { generateDesktopPlan } from "@/lib/plans/generator";
import { planFileName, renderPlanExport } from "@/lib/plans/report";
import { EXPORT_META, type ExportFormat } from "@/lib/export/formats";
import { isKind, isPlatform } from "@/lib/plans/options";
import type { CreatePlanInput, DesktopPlan } from "@/lib/plans/types";
import {
  summarizeAudit,
  summarizePlan,
  type DraftStepsInput,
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

  return {
    kind: "tauri",
    async listAudits() {
      const audits = await invoke<Audit[]>("list_audits");
      return audits.map(summarizeAudit);
    },
    async getAudit(id) {
      await auditsDirReady;
      return invoke<Audit | null>("get_audit", { id });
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
    renameAudit(id, label) {
      return invoke<Audit>("rename_audit", { id, label });
    },
    draftSteps(input: DraftStepsInput) {
      return invoke<string>("draft_steps", { input });
    },
    async listPlans() {
      const plans = await invoke<DesktopPlan[]>("list_plans");
      return plans.map(summarizePlan);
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
    screenshotSrc(auditId, filename) {
      if (!auditsDir) return "";
      return convertFileSrc(`${auditsDir}/${auditId}/${filename}`);
    },
    async exportReport(kind, id, format) {
      if (kind === "audit") {
        const audit = await invoke<Audit | null>("get_audit", { id });
        if (!audit) throw new Error("Audit not found");
        await saveReport(
          format,
          auditFileName(audit, format),
          renderAuditExport(audit, format),
        );
        return;
      }
      const plan = await invoke<DesktopPlan | null>("get_plan", { id });
      if (!plan) throw new Error("Plan not found");
      await saveReport(
        format,
        planFileName(plan, format),
        renderPlanExport(plan, format),
      );
    },
    demoUrl: () => invoke<string>("demo_url"),
  };
}
