import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { summarizePlan, type PlanSummary } from "../backend/types";
import { dataRoot } from "../data-dir";
import { pageResult, type PageResult } from "../paging";
import type { DesktopPlan } from "./types";
import { listPlans } from "./store";

const FILE = path.join(dataRoot(), "meta", "plans-index.json");

type Stored = {
  version: number;
  items: Record<string, PlanSummary>;
};

function empty(): Stored {
  return { version: 1, items: {} };
}

async function loadRaw(): Promise<Stored | null> {
  try {
    const raw = await readFile(FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<Stored>;
    if (!parsed.items || typeof parsed.items !== "object") return null;
    return { version: 1, items: parsed.items };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    return null;
  }
}

async function saveRaw(data: Stored): Promise<void> {
  await mkdir(path.dirname(FILE), { recursive: true });
  await writeFile(FILE, JSON.stringify(data), "utf8");
}

export async function upsertPlanIndex(plan: DesktopPlan): Promise<void> {
  const data = (await loadRaw()) ?? empty();
  data.items[plan.id] = summarizePlan(plan);
  await saveRaw(data);
}

export async function removePlanIndex(id: string): Promise<void> {
  const data = await loadRaw();
  if (!data?.items[id]) return;
  delete data.items[id];
  await saveRaw(data);
}

async function rebuildIndex(): Promise<PlanSummary[]> {
  const plans = await listPlans();
  const data = empty();
  for (const plan of plans) {
    data.items[plan.id] = summarizePlan(plan);
  }
  await saveRaw(data);
  return Object.values(data.items);
}

export async function listPlanSummariesFromIndex(
  offset: number,
  limit: number,
): Promise<PageResult<PlanSummary>> {
  const data = await loadRaw();
  const items =
    data && Object.keys(data.items).length > 0
      ? Object.values(data.items)
      : await rebuildIndex();
  const sorted = [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return pageResult(sorted, offset, limit);
}
