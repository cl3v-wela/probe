import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { DesktopPlan } from "./types";
import { dataRoot } from "../data-dir";

const ROOT = path.join(dataRoot(), "plans");

function planFile(id: string) {
  return path.join(ROOT, `${id}.json`);
}

export async function savePlan(plan: DesktopPlan) {
  await mkdir(ROOT, { recursive: true });
  await writeFile(planFile(plan.id), JSON.stringify(plan, null, 2), "utf8");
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
