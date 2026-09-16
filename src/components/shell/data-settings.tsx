"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/confirm-delete";
import { IS_TAURI } from "@/lib/backend";
import { backupToFile, clearLocalData, formatBytes, plural, restoreFromFile } from "@/lib/backup";

export function DataSettings() {
  const router = useRouter();
  const [busy, setBusy] = useState<"backup" | "restore" | "clear" | null>(null);
  const [askRestore, setAskRestore] = useState(false);
  const [askClear, setAskClear] = useState(false);
  const [note, setNote] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  if (!IS_TAURI) {
    return (
      <div className="border-t border-[var(--rule)] px-3 py-3">
        <h2 className="text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase">
          Data
        </h2>
        <p className="mt-1 text-[12px] text-muted-foreground">
          Backup and restore are part of the desktop app. On the web this build
          keeps its data on the server.
        </p>
      </div>
    );
  }

  async function onBackup() {
    setBusy("backup");
    setNote(null);
    try {
      const summary = await backupToFile();
      if (summary) {
        setNote({
          kind: "ok",
          text: `Saved ${plural(summary.audits, "inspection")} and ${plural(summary.plans, "playbook")} (${formatBytes(summary.bytes)}) to ${summary.path}`,
        });
      }
    } catch (error) {
      setNote({ kind: "error", text: String(error) });
    } finally {
      setBusy(null);
    }
  }

  async function onRestore() {
    setAskRestore(false);
    setBusy("restore");
    setNote(null);
    try {
      const summary = await restoreFromFile();
      if (summary) {
        setNote({
          kind: "ok",
          text: `Restored ${plural(summary.audits, "inspection")} and ${plural(summary.plans, "playbook")}.`,
        });
        router.refresh();
      }
    } catch (error) {
      setNote({ kind: "error", text: String(error) });
    } finally {
      setBusy(null);
    }
  }

  async function onClear() {
    setAskClear(false);
    setBusy("clear");
    setNote(null);
    try {
      const summary = await clearLocalData();
      setNote({
        kind: "ok",
        text: `Cleared ${plural(summary.audits, "inspection")} and ${plural(summary.plans, "playbook")}.`,
      });
      router.refresh();
    } catch (error) {
      setNote({ kind: "error", text: String(error) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="border-t border-[var(--rule)] px-3 py-3">
      <h2 className="text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase">
        Data
      </h2>
      <p className="mt-1 max-w-prose text-[12px] text-muted-foreground">
        Back up writes one .zip with every inspection, its screenshots and
        favorites, every playbook, and your folders. Restore that file on
        another device to pick up where you left off. Clear data empties this
        device. Your license and settings stay and are not included.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className="probe-btn" disabled={busy !== null} onClick={onBackup}>
          {busy === "backup" ? "Backing up…" : "Back up…"}
        </button>
        <button
          type="button"
          className="probe-btn"
          disabled={busy !== null}
          onClick={() => setAskRestore(true)}
        >
          {busy === "restore" ? "Restoring…" : "Restore…"}
        </button>
        <button
          type="button"
          className="probe-btn"
          disabled={busy !== null}
          onClick={() => setAskClear(true)}
        >
          {busy === "clear" ? "Clearing…" : "Clear data…"}
        </button>
      </div>
      <ConfirmDialog
        title="Restore from a backup?"
        body="Everything currently in Probe on this device — inspections, screenshots, favorites, playbooks, and folders — is replaced by the backup’s contents. Back up first if you want to keep it."
        confirmLabel={busy === "restore" ? "Restoring…" : "Restore"}
        open={askRestore}
        busy={busy === "restore"}
        onOpenChange={setAskRestore}
        onConfirm={onRestore}
      />
      <ConfirmDialog
        title="Clear all data?"
        body="This deletes every inspection, screenshot, favorite, playbook, and folder on this device. It cannot be undone. Back up first if you want to keep it. Your license and settings stay."
        confirmLabel={busy === "clear" ? "Clearing…" : "Clear data"}
        open={askClear}
        busy={busy === "clear"}
        onOpenChange={setAskClear}
        onConfirm={onClear}
      />
      {note ? (
        <p
          className={`mt-2 text-[12px] break-all ${note.kind === "error" ? "text-destructive" : "text-muted-foreground"}`}
        >
          {note.text}
        </p>
      ) : null}
    </div>
  );
}
