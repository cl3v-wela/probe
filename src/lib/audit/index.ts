import { access, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { pinnedFirst, summarizeAudit, type AuditSummary } from "../backend/types";
import { dataRoot } from "../data-dir";
import { pageResult, type PageResult } from "../paging";
import type { Audit, AuditStatus } from "./types";

const FILE = path.join(dataRoot(), "meta", "audits-index.json");
const AUDITS_ROOT = path.join(dataRoot(), "audits");

type Stored = {
  version: number;
  items: Record<string, AuditSummary>;
};

function isLiveStatus(status: AuditStatus) {
  return status === "queued" || status === "running" || status === "waiting";
}

function empty(): Stored {
  return { version: 1, items: {} };
}

function auditFile(id: string) {
  return path.join(AUDITS_ROOT, id, "audit.json");
}

function favoriteFile(id: string) {
  return path.join(AUDITS_ROOT, id, "favorite");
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

async function isFavorite(id: string): Promise<boolean> {
  try {
    await stat(favoriteFile(id));
    return true;
  } catch {
    return false;
  }
}

export async function upsertAuditIndex(audit: Audit, favorite?: boolean): Promise<void> {
  const data = (await loadRaw()) ?? empty();
  const pinned = favorite ?? (await isFavorite(audit.id));
  data.items[audit.id] = {
    ...summarizeAudit({ ...audit, favorite: pinned }),
    favorite: pinned,
  };
  await saveRaw(data);
}

export async function removeAuditIndex(id: string): Promise<void> {
  const data = await loadRaw();
  if (!data?.items[id]) return;
  delete data.items[id];
  await saveRaw(data);
}

export async function setAuditIndexFavorite(id: string, favorite: boolean): Promise<void> {
  const data = await loadRaw();
  const entry = data?.items[id];
  if (!entry) return;
  entry.favorite = favorite;
  await saveRaw(data);
}

async function rebuildIndex(): Promise<AuditSummary[]> {
  const { listAudits } = await import("./store");
  const audits = await listAudits();
  const data = empty();
  for (const audit of audits) {
    data.items[audit.id] = summarizeAudit(audit);
  }
  await saveRaw(data);
  return Object.values(data.items);
}

async function allSummaries(): Promise<AuditSummary[]> {
  const data = await loadRaw();
  if (!data || Object.keys(data.items).length === 0) {
    return rebuildIndex();
  }
  return Object.values(data.items);
}

async function reconcileLiveSummaries(items: AuditSummary[]): Promise<AuditSummary[]> {
  const live = items.filter((item) => isLiveStatus(item.status));
  if (!live.length) return items;
  const { getAudit } = await import("./store");
  const byId = new Map(items.map((item) => [item.id, item]));
  await Promise.all(
    live.map(async (summary) => {
      const audit = await getAudit(summary.id);
      if (!audit) {
        byId.delete(summary.id);
        await removeAuditIndex(summary.id);
        return;
      }
      const next = summarizeAudit(audit);
      byId.set(summary.id, next);
      await upsertAuditIndex(audit, next.favorite);
    }),
  );
  return [...byId.values()];
}

function sortSummaries(items: AuditSummary[]): AuditSummary[] {
  return pinnedFirst(
    [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  );
}

export async function listAuditSummariesFromIndex(
  offset: number,
  limit: number,
): Promise<PageResult<AuditSummary>> {
  const sorted = sortSummaries(await reconcileLiveSummaries(await allSummaries()));
  return pageResult(sorted, offset, limit);
}

export async function auditExists(id: string): Promise<boolean> {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) return false;
  try {
    await access(auditFile(id));
    return true;
  } catch {
    return false;
  }
}
