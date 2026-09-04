import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import type { Audit, CreateAuditInput, UpdateAuditInput } from "./types";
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

export async function createDraft(input: CreateAuditInput): Promise<Audit> {
  const audit = await createAudit(input);
  audit.status = "draft";
  audit.progress = "Not run";
  await saveAudit(audit);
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

export async function deleteAudit(id: string): Promise<void> {
  if (!isSafeId(id)) throw new Error("Inspection not found");
  const audit = await getAudit(id);
  if (!audit) throw new Error("Inspection not found");
  if (
    audit.status === "queued" ||
    audit.status === "running" ||
    audit.status === "waiting"
  ) {
    throw new Error("Stop the inspection before deleting it.");
  }
  await rm(auditDir(id), { recursive: true, force: true });
}

function isSafeId(id: string) {
  return /^[a-zA-Z0-9_-]+$/.test(id);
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

export async function updateAudit(
  id: string,
  input: UpdateAuditInput,
): Promise<Audit> {
  if (!isSafeId(id)) throw new Error("Inspection not found");
  const audit = await getAudit(id);
  if (!audit) throw new Error("Inspection not found");
  if (
    audit.status === "queued" ||
    audit.status === "running" ||
    audit.status === "waiting"
  ) {
    throw new Error("Stop the inspection before editing it.");
  }
  const label = input.label.trim();
  if (!label) throw new Error("Name the inspection.");
  const targetUrl = input.targetUrl.trim();
  if (!targetUrl) throw new Error("Enter a URL.");
  const raw = input.script;
  audit.label = label;
  audit.targetUrl = targetUrl;
  audit.headed = input.headed;
  audit.script = raw.trim() ? redactScript(raw) : undefined;
  await saveAudit(audit);
  if (raw.trim()) {
    await writeFile(rawStepsFile(id), raw, "utf8");
  } else {
    await clearRawSteps(id);
  }
  return audit;
}

export async function auditScript(id: string): Promise<string> {
  const raw = await readRawSteps(id);
  if (raw?.trim()) return raw;
  const audit = await getAudit(id);
  return audit?.script ?? "";
}

export async function saveAudit(audit: Audit): Promise<void> {
  audit.updatedAt = new Date().toISOString();
  const dir = auditDir(audit.id);
  await mkdir(dir, { recursive: true });
  const dest = auditFile(audit.id);
  const body = JSON.stringify(audit, null, 2);
  const tmp = `${dest}.${process.pid}.tmp`;
  await writeFile(tmp, body, "utf8");
  try {
    await rename(tmp, dest);
  } catch {
    await writeFile(dest, body, "utf8");
    await unlink(tmp).catch(() => undefined);
  }
}

export async function getAudit(id: string): Promise<Audit | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const raw = await readFile(auditFile(id), "utf8");
      if (!raw.trim()) {
        await wait(40);
        continue;
      }
      return JSON.parse(raw) as Audit;
    } catch {
      await wait(40);
    }
  }
  return null;
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

export async function readScreenshotDataUri(
  id: string,
  filename: string,
): Promise<string | null> {
  if (!isSafeScreenshotName(filename)) return null;
  try {
    const bytes = await readFile(screenshotPath(id, filename));
    return `data:image/png;base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function loadAuditImageUris(audit: Audit) {
  const images: Record<string, string> = {};
  const names = new Set<string>();
  for (const page of audit.pages) {
    if (page.screenshotDesktop) names.add(page.screenshotDesktop);
    if (page.screenshotMobile) names.add(page.screenshotMobile);
  }
  for (const item of audit.criteria ?? []) {
    if (item.screenshot) names.add(item.screenshot);
  }
  await Promise.all(
    [...names].map(async (name) => {
      const uri = await readScreenshotDataUri(audit.id, name);
      if (uri) images[name] = uri;
    }),
  );
  return images;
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
