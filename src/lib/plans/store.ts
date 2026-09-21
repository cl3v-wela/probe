import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PlanSummary } from "../backend/types";
import type { PageResult } from "../paging";
import type { DesktopPlan } from "./types";
import { dataRoot } from "../data-dir";

const ROOT = path.join(dataRoot(), "plans");

function planFile(id: string) {
  return path.join(ROOT, `${id}.json`);
}

export async function deletePlan(id: string): Promise<void> {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error("Playbook not found");
  const plan = await getPlan(id);
  if (!plan) throw new Error("Playbook not found");
  await unlink(planFile(id));
  const { unassignItem } = await import("@/lib/folders/store");
  await unassignItem("plans", id);
  const { removePlanIndex } = await import("./index");
  await removePlanIndex(id);
}

export async function renamePlan(id: string, appName: string): Promise<DesktopPlan> {
  const plan = await getPlan(id);
  if (!plan) throw new Error("Playbook not found");
  const next = appName.trim();
  if (!next) throw new Error("Name the playbook.");
  plan.appName = next;
  await savePlan(plan);
  return plan;
}

export async function savePlan(plan: DesktopPlan) {
  await mkdir(ROOT, { recursive: true });
  await writeFile(planFile(plan.id), JSON.stringify(plan), "utf8");
  const { upsertPlanIndex } = await import("./index");
  await upsertPlanIndex(plan);
}

export async function getPlan(id: string): Promise<DesktopPlan | null> {
  try {
    const raw = await readFile(planFile(id), "utf8");
    return JSON.parse(raw) as DesktopPlan;
  } catch {
    return null;
  }
}

export async function listPlans(): Promise<DesktopPlan[]> {
  try {
    const files = await readdir(ROOT);
    const plans = await Promise.all(
      files
        .filter((file) => file.endsWith(".json"))
        .map((file) => getPlan(file.replace(/\.json$/, ""))),
    );
    return plans
      .filter((plan): plan is DesktopPlan => Boolean(plan))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

export async function listPlanSummariesPage(
  offset: number,
  limit: number,
): Promise<PageResult<PlanSummary>> {
  const { listPlanSummariesFromIndex } = await import("./index");
  return listPlanSummariesFromIndex(offset, limit);
}
