import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { dataRoot } from "../data-dir";
import { auditRunKey, runKeyOf } from "./run-key";
import { getAudit, saveAudit } from "./store";

type Stored = {
  version: number;
  /** runKey → audit id chosen as baseline */
  audits: Record<string, string>;
};

const FILE = path.join(dataRoot(), "meta", "baselines.json");

function empty(): Stored {
  return { version: 1, audits: {} };
}

async function load(): Promise<Stored> {
  try {
    const raw = await readFile(FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<Stored>;
    return {
      version: 1,
      audits: parsed.audits ?? {},
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return empty();
    throw new Error("Baseline list is unreadable.");
  }
}

async function save(data: Stored): Promise<void> {
  await mkdir(path.dirname(FILE), { recursive: true });
  await writeFile(FILE, JSON.stringify(data, null, 2), "utf8");
}

export async function getBaselineAuditId(runKey: string): Promise<string | null> {
  const data = await load();
  return data.audits[runKey] ?? null;
}

export async function setBaselineForAudit(auditId: string): Promise<{ runKey: string }> {
  const audit = await getAudit(auditId);
  if (!audit) throw new Error("Inspection not found");
  if (
    audit.status !== "completed" &&
    !(audit.status === "stopped" && audit.pages.length > 0)
  ) {
    throw new Error("Finish the inspection before setting a baseline.");
  }
  if (!audit.runKey) {
    audit.runKey = auditRunKey(audit);
    await saveAudit(audit);
  }
  const runKey = runKeyOf(audit);
  const data = await load();
  data.audits[runKey] = auditId;
  await save(data);
  return { runKey };
}

/** Baseline for this run, else the inspection it was rerun from. */
export async function resolveCompareAuditId(audit: {
  id: string;
  runKey?: string;
  targetUrl: string;
  script?: string;
  sourceAuditId?: string;
}): Promise<string | null> {
  const runKey = runKeyOf(audit);
  const baseline = await getBaselineAuditId(runKey);
  if (baseline && baseline !== audit.id) return baseline;
  if (audit.sourceAuditId && audit.sourceAuditId !== audit.id) {
    return audit.sourceAuditId;
  }
  return null;
}
