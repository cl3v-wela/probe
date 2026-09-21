import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import type { AuditSummary } from "../backend/types";
import type { PageResult } from "../paging";
import type {
  Audit,
  AuditLiveSnapshot,
  CreateAuditInput,
  UpdateAuditInput,
} from "./types";
import { cleanDescription } from "./types";
import { auditRunKey } from "./run-key";
import { appLabel, tryParseAppTarget } from "./app-target";
import { dataRoot } from "../data-dir";
import { parseScript, redactScript } from "./script-lang";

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
  if (rawScript) parseScript(rawScript); // Reject bad scripts before anything is written.
  // Scripted runs stream into the app's live panel; a window is opt-in.
  const headed = Boolean(input.headed);
  const audit: Audit = {
    id,
    createdAt: now,
    updatedAt: now,
    targetUrl: input.targetUrl,
    label: input.label?.trim() || hostnameOf(input.targetUrl),
    description: cleanDescription(input.description),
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
    runKey: auditRunKey({
      targetUrl: input.targetUrl,
      script: rawScript ? redactScript(rawScript) : undefined,
    }),
  };
  if (input.sourceAuditId) audit.sourceAuditId = input.sourceAuditId;
  await saveAudit(audit);
  if (rawScript) {
    await writeFile(rawStepsFile(id), rawScript, "utf8");
  }
  const { upsertAuditIndex } = await import("./index");
  await upsertAuditIndex(audit);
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

/**
 * A run is alive while its engine keeps touching the heartbeat file. If the
 * process died (app restart, crash, sidecar rebuilt mid-run) the file goes
 * stale and nobody would ever pick up a stop flag, so readers mark the run
 * stopped themselves. Mirrored in src-tauri/src/store.rs.
 */
export const HEARTBEAT_MS = 3000;
const DEAD_AFTER_MS = 15_000;
const ORPHAN_NOTE = "Stopped — Probe was closed while this run was in progress.";

export function isLiveStatus(status: Audit["status"]) {
  return status === "queued" || status === "running" || status === "waiting";
}

export async function touchHeartbeat(id: string): Promise<void> {
  await writeFile(heartbeatFile(id), String(Date.now()), "utf8").catch(
    () => undefined,
  );
}

async function lastSeen(id: string): Promise<number> {
  const times = await Promise.all(
    [heartbeatFile(id), auditFile(id)].map((file) =>
      stat(file)
        .then((info) => info.mtimeMs)
        .catch(() => 0),
    ),
  );
  return Math.max(...times);
}

async function reconcileDead(audit: Audit): Promise<Audit> {
  if (!isLiveStatus(audit.status)) return audit;
  const seen = await lastSeen(audit.id);
  if (seen === 0 || Date.now() - seen < DEAD_AFTER_MS) return audit;
  audit.status = "stopped";
  audit.progress = ORPHAN_NOTE;
  audit.error = undefined;
  audit.liveUrl = undefined;
  await saveAudit(audit);
  await Promise.all([
    unlink(stopFile(audit.id)).catch(() => undefined),
    unlink(continueFile(audit.id)).catch(() => undefined),
  ]);
  return audit;
}

export async function requestStop(id: string): Promise<void> {
  const audit = await getAudit(id);
  if (!audit) throw new Error("Audit not found");
  // getAudit already marked a dead run stopped; nothing left to signal.
  if (!isLiveStatus(audit.status)) return;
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

function favoriteFile(id: string) {
  return path.join(auditDir(id), "favorite");
}

function heartbeatFile(id: string) {
  return path.join(auditDir(id), "heartbeat");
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
  const { unassignItem } = await import("@/lib/folders/store");
  await unassignItem("audits", id);
  const { removeAuditIndex } = await import("./index");
  await removeAuditIndex(id);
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

/** Allowed while a run is live; it only touches the marker, not the run. */
export async function favoriteAudit(id: string, favorite: boolean): Promise<Audit> {
  if (!isSafeId(id)) throw new Error("Inspection not found");
  const audit = await getAudit(id);
  if (!audit) throw new Error("Inspection not found");
  if (favorite) {
    await writeFile(favoriteFile(id), "1", "utf8");
    audit.favorite = true;
  } else {
    await unlink(favoriteFile(id)).catch(() => undefined);
    delete audit.favorite;
  }
  const { setAuditIndexFavorite } = await import("./index");
  await setAuditIndexFavorite(id, favorite);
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
  const description = cleanDescription(input.description);
  if (description) audit.description = description;
  else delete audit.description;
  audit.targetUrl = targetUrl;
  audit.headed = input.headed;
  audit.script = raw.trim() ? redactScript(raw) : undefined;
  audit.runKey = auditRunKey({
    targetUrl: audit.targetUrl,
    script: audit.script,
  });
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
  const body = JSON.stringify(audit);
  const tmp = `${dest}.${process.pid}.tmp`;
  await writeFile(tmp, body, "utf8");
  try {
    await rename(tmp, dest);
  } catch {
    await writeFile(dest, body, "utf8");
    await unlink(tmp).catch(() => undefined);
  }
  if (
    audit.status !== "queued" &&
    audit.status !== "running" &&
    audit.status !== "waiting"
  ) {
    const { upsertAuditIndex } = await import("./index");
    await upsertAuditIndex(audit).catch(() => undefined);
  }
}

export async function getAudit(id: string): Promise<Audit | null> {
  const audit = await readAudit(id);
  if (!audit) return null;
  // The pin lives in its own marker file so a running engine, which rewrites
  // audit.json from memory, cannot clobber it. Mirrored in store.rs.
  const pinned = await stat(favoriteFile(id)).then(() => true, () => false);
  if (pinned) audit.favorite = true;
  else delete audit.favorite;
  return reconcileDead(audit);
}

/** Raw read with no liveness check; the engine uses this on its own run. */
export async function readAudit(id: string): Promise<Audit | null> {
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
    // getAudit reconciles dead runs, so a stale "running" row never lingers.
    return audits
      .filter((audit): audit is Audit => Boolean(audit))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

export async function listAuditSummariesPage(
  offset: number,
  limit: number,
): Promise<PageResult<AuditSummary>> {
  const { listAuditSummariesFromIndex } = await import("./index");
  return listAuditSummariesFromIndex(offset, limit);
}

export function toLiveSnapshot(audit: Audit): AuditLiveSnapshot {
  return {
    id: audit.id,
    status: audit.status,
    progress: audit.progress,
    currentUrl: audit.currentUrl,
    liveUrl: audit.liveUrl,
    updatedAt: audit.updatedAt,
    criteria: audit.criteria,
    error: audit.error,
    targetUrl: audit.targetUrl,
    label: audit.label,
    script: audit.script,
    headed: audit.headed,
  };
}

export function mergeLiveSnapshot(audit: Audit, live: AuditLiveSnapshot): Audit {
  return { ...audit, ...live };
}

export async function getAuditLive(id: string): Promise<AuditLiveSnapshot | null> {
  const audit = await getAudit(id);
  return audit ? toLiveSnapshot(audit) : null;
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
  const app = tryParseAppTarget(url);
  if (app) return appLabel(app.executable);
  try {
    return new URL(url).hostname || url;
  } catch {
    return url;
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
