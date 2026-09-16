export type FolderKind = "audits" | "plans";

export type Folder = {
  id: string;
  name: string;
  createdAt: string;
};

export type FolderLibrary = {
  folders: Folder[];
  assignments: {
    audits: Record<string, string>;
    plans: Record<string, string>;
  };
};

export function isFolderKind(value: unknown): value is FolderKind {
  return value === "audits" || value === "plans";
}

export function folderName(library: FolderLibrary, id: string | undefined) {
  if (!id) return undefined;
  return library.folders.find((folder) => folder.id === id)?.name;
}

/** Show a folder in this list if it has items here, or if it is unused so far. */
export function foldersForKind(
  folders: Folder[],
  here: Record<string, string>,
  other: Record<string, string>,
) {
  const usedHere = new Set(Object.values(here));
  const usedOther = new Set(Object.values(other));
  return folders.filter(
    (folder) => usedHere.has(folder.id) || !usedOther.has(folder.id),
  );
}

/** Folders in name order (empty ones included), then unfiled items. */
export function groupByFolder<T extends { id: string }>(
  items: T[],
  folders: Folder[],
  assignments: Record<string, string>,
): { folder: Folder | null; items: T[] }[] {
  const known = new Set(folders.map((folder) => folder.id));
  const buckets = new Map<string, T[]>();
  const loose: T[] = [];
  for (const folder of folders) buckets.set(folder.id, []);
  for (const item of items) {
    const folderId = assignments[item.id];
    if (folderId && known.has(folderId)) {
      buckets.get(folderId)?.push(item);
    } else {
      loose.push(item);
    }
  }
  const named = [...folders]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((folder) => ({ folder, items: buckets.get(folder.id) ?? [] }));
  return [...named, { folder: null, items: loose }];
}
