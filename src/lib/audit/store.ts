import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Audit, CreateAuditInput } from "./types";
import { dataRoot } from "../data-dir";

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
    findings: [],
    pages: [],
    tests: [],
  };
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
