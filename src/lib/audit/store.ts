import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Audit, CreateAuditInput } from "./types";
import { dataRoot } from "../data-dir";
import { parseScript, redactScript, scriptNeedsPause } from "./script-lang";

const ROOT = path.join(dataRoot(), "audits");

function auditDir(id: string) {
  return path.join(ROOT, id);
}

function auditFile(id: string) {
  return path.join(auditDir(id), "audit.json");
}

export function screenshotPath(id: string, filename: string) {
  return path.join(auditDir(id), filename);
}

export async function createAudit(input: CreateAuditInput): Promise<Audit> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const rawScript = input.script?.trim() || "";
  const steps = rawScript ? parseScript(rawScript) : [];
  const headed = Boolean(input.headed) || steps.length > 0 || scriptNeedsPause(steps);
  const audit: Audit = {
    id,
    createdAt: now,
    updatedAt: now,
    targetUrl: input.targetUrl,
    label: input.label?.trim() || hostnameOf(input.targetUrl),
    status: "queued",
    progress: "Queued",
    maxPages: clamp(input.maxPages ?? 4, 1, 8),
    interact: input.interact ?? true,
    script: rawScript ? redactScript(rawScript) : undefined,
    headed,
    criteria: [],
    findings: [],
    pages: [],
    tests: [],
  };
  await saveAudit(audit);
  if (rawScript) {
    await writeFile(rawStepsFile(id), rawScript, "utf8");
  }
  return audit;
}

export async function scriptForRerun(id: string): Promise<string | undefined> {
  const raw = await readRawSteps(id);
  if (raw?.trim()) return raw;
  const audit = await getAudit(id);
  const script = audit?.script?.trim();
  if (script?.includes("[redacted]")) {
    throw new Error(
      "This run did not keep the password. Edit the steps, then inspect again.",
    );
  }
  return script || undefined;
}

export async function readRawSteps(id: string): Promise<string | null> {
  try {
    return await readFile(rawStepsFile(id), "utf8");
  } catch {
    return null;
  }
}

export async function clearRawSteps(id: string): Promise<void> {
  await unlink(rawStepsFile(id)).catch(() => undefined);
}

export class AuditStopped extends Error {
  constructor() {
    super("Stopped");
    this.name = "AuditStopped";
  }
}

export async function requestStop(id: string): Promise<void> {
  const audit = await getAudit(id);
  if (!audit) throw new Error("Audit not found");
  if (
    audit.status !== "queued" &&
    audit.status !== "running" &&
    audit.status !== "waiting"
  ) {
    throw new Error("This inspection is not running.");
  }
  await mkdir(auditDir(id), { recursive: true });
  await writeFile(stopFile(id), "1", "utf8");
}

export async function isStopped(id: string): Promise<boolean> {
  try {
    await readFile(stopFile(id));
    return true;
  } catch {
    return false;
  }
}

export async function throwIfStopped(id: string): Promise<void> {
  if (await isStopped(id)) throw new AuditStopped();
}

export async function requestContinue(id: string): Promise<void> {
  const audit = await getAudit(id);
  if (!audit) throw new Error("Audit not found");
  if (audit.status !== "waiting") {
    throw new Error("This inspection is not waiting for you.");
  }
  await mkdir(auditDir(id), { recursive: true });
  await writeFile(continueFile(id), "1", "utf8");
}

export async function consumeContinue(id: string): Promise<boolean> {
  try {
    await unlink(continueFile(id));
    return true;
  } catch {
    return false;
  }
}

function rawStepsFile(id: string) {
  return path.join(auditDir(id), "steps.raw.txt");
}

function continueFile(id: string) {
  return path.join(auditDir(id), "continue");
}

function stopFile(id: string) {
  return path.join(auditDir(id), "stop");
}

export async function renameAudit(id: string, label: string): Promise<Audit> {
  const audit = await getAudit(id);
  if (!audit) throw new Error("Inspection not found");
  const next = label.trim();
  if (!next) throw new Error("Name the inspection.");
  audit.label = next;
  await saveAudit(audit);
  return audit;
}

export async function saveAudit(audit: Audit): Promise<void> {
  audit.updatedAt = new Date().toISOString();
  const dir = auditDir(audit.id);
  await mkdir(dir, { recursive: true });
  await writeFile(auditFile(audit.id), JSON.stringify(audit, null, 2), "utf8");
}

export async function getAudit(id: string): Promise<Audit | null> {
  try {
    const raw = await readFile(auditFile(id), "utf8");
    return JSON.parse(raw) as Audit;
  } catch {
    return null;
  }
}

export async function listAudits(): Promise<Audit[]> {
  try {
    const ids = await readdir(ROOT);
    const audits = await Promise.all(ids.map((id) => getAudit(id)));
    return audits
      .filter((audit): audit is Audit => Boolean(audit))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

export function isSafeScreenshotName(filename: string) {
  return /^[a-z0-9._-]+\.png$/i.test(filename);
}

function hostnameOf(url: string) {
  try {
    return new URL(url).hostname || url;
  } catch {
    return url;
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
