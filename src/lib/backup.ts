// Desktop only: one zip carries every inspection, screenshot, favorite,
// plan, and folder so Probe's data can move to another machine. The archive
// is built and unpacked by src-tauri/src/backup.rs; this side only picks the file.

import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { fileDate } from "@/lib/format";

export type BackupSummary = {
  audits: number;
  plans: number;
  files: number;
  bytes: number;
  path: string;
};

const FILTER = [{ name: "Probe backup", extensions: ["zip"] }];

/** Resolves to null when the user cancels the save dialog. */
export async function backupToFile(): Promise<BackupSummary | null> {
  const target = await save({
    defaultPath: `probe-backup-${fileDate(new Date().toISOString())}.zip`,
    filters: FILTER,
  });
  if (!target) return null;
  return invoke<BackupSummary>("backup_data", { path: target });
}

export async function clearLocalData(): Promise<BackupSummary> {
  const summary = await invoke<BackupSummary>("clear_data");
  window.dispatchEvent(new Event("probe-records"));
  return summary;
}

/** Resolves to null when the user cancels the open dialog. */
export async function restoreFromFile(): Promise<BackupSummary | null> {
  const picked = await open({ multiple: false, directory: false, filters: FILTER });
  const path = Array.isArray(picked) ? picked[0] : picked;
  if (!path) return null;
  const summary = await invoke<BackupSummary>("restore_data", { path });
  window.dispatchEvent(new Event("probe-records"));
  return summary;
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}
