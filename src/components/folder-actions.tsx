"use client";

import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { ActionMenuItem, ActionMenuLabel, ActionMenuSeparator } from "./action-menu";
import { NameDialog } from "./confirm-delete";
import { useToast } from "./shell/toast";
import {
  backend,
  type FolderKind,
  type FolderLibrary,
} from "@/lib/backend";

export function FolderMenuItems({
  kind,
  itemId,
  disabled,
}: {
  kind: FolderKind;
  itemId: string;
  disabled?: boolean;
}) {
  const toast = useToast();
  const [library, setLibrary] = useState<FolderLibrary | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    backend()
      .listFolders()
      .then((next) => {
        if (!cancelled) setLibrary(next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [itemId]);

  const current = library?.assignments[kind][itemId];
  const folders = library?.folders ?? [];

  async function move(folderId: string | null, name?: string) {
    setBusy(true);
    try {
      await backend().assignFolder(kind, itemId, folderId);
      window.dispatchEvent(new Event("probe-records"));
      toast(folderId ? `Moved to “${name ?? "folder"}”.` : "Removed from folder.");
      const next = await backend().listFolders();
      setLibrary(next);
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function create(name: string) {
    setBusy(true);
    try {
      const folder = await backend().createFolder(name);
      await backend().assignFolder(kind, itemId, folder.id);
      window.dispatchEvent(new Event("probe-records"));
      toast(`Moved to “${folder.name}”.`);
      setCreateOpen(false);
      setLibrary(await backend().listFolders());
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ActionMenuLabel>Move to folder</ActionMenuLabel>
      {folders.map((folder) => (
        <ActionMenuItem
          key={folder.id}
          disabled={disabled || busy}
          onSelect={() => void move(folder.id, folder.name)}
        >
          <span className="flex w-full items-center gap-2">
            <span className="min-w-0 flex-1 truncate">{folder.name}</span>
            {folder.id === current ? (
              <Check className="size-3 shrink-0" strokeWidth={1.75} />
            ) : null}
          </span>
        </ActionMenuItem>
      ))}
      <ActionMenuItem disabled={disabled || busy} onSelect={() => setCreateOpen(true)}>
        New folder…
      </ActionMenuItem>
      {current ? (
        <ActionMenuItem disabled={disabled || busy} onSelect={() => void move(null)}>
          Remove from folder
        </ActionMenuItem>
      ) : null}
      <ActionMenuSeparator />
      <NameDialog
        title="New folder"
        confirmLabel={busy ? "Creating…" : "Create"}
        open={createOpen}
        busy={busy}
        onOpenChange={setCreateOpen}
        onConfirm={create}
      />
    </>
  );
}
