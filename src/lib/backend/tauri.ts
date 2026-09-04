import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import type { Audit } from "@/lib/audit/types";
import { auditToMarkdown } from "@/lib/audit/markdown";
import { generateDesktopPlan } from "@/lib/plans/generator";
import { planToMarkdown } from "@/lib/plans/markdown";
import { isKind, isPlatform } from "@/lib/plans/options";
import type { CreatePlanInput, DesktopPlan } from "@/lib/plans/types";
import {
  summarizeAudit,
  summarizePlan,
  type DraftStepsInput,
  type ProbeBackend,
  type StartAuditInput,
} from "./types";

function slug(value: string) {
  return value.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
}

export function createTauriBackend(): ProbeBackend {
  // Screenshots are plain files under the app data dir; the webview loads them
  // through Tauri's asset protocol, which needs an absolute path.
  let auditsDir: string | null = null;
  const auditsDirReady = invoke<string>("audits_dir").then((dir) => {
    auditsDir = dir;
    return dir;
  });

  async function saveMarkdown(defaultName: string, contents: string) {
    const target = await save({
      defaultPath: defaultName,
      filters: [{ name: "Markdown", extensions: ["md"] }],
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
    rerunAudit(id) {
      return invoke<Audit>("rerun_audit", { id });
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
    screenshotSrc(auditId, filename) {
      if (!auditsDir) return "";
      return convertFileSrc(`${auditsDir}/${auditId}/${filename}`);
    },
    async exportMarkdown(kind, id) {
      if (kind === "audit") {
        const audit = await invoke<Audit | null>("get_audit", { id });
        if (!audit) throw new Error("Audit not found");
        await saveMarkdown(`probe-${slug(audit.label)}.md`, auditToMarkdown(audit));
        return;
      }
      const plan = await invoke<DesktopPlan | null>("get_plan", { id });
      if (!plan) throw new Error("Plan not found");
      await saveMarkdown(
        `probe-playbook-${slug(plan.appName)}.md`,
        planToMarkdown(plan),
      );
    },
    demoUrl: () => invoke<string>("demo_url"),
  };
}
