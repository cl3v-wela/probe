import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { dataRoot } from "../data-dir";
import {
  isFolderKind,
  type Folder,
  type FolderKind,
  type FolderLibrary,
} from "./types";

type Stored = {
  version: number;
  folders: Folder[];
  assignments: {
    audits: Record<string, string>;
    plans: Record<string, string>;
  };
};

const FILE = path.join(dataRoot(), "meta", "folders.json");
const NAME_MAX = 80;

function empty(): Stored {
  return {
    version: 1,
    folders: [],
    assignments: { audits: {}, plans: {} },
  };
}

function isSafeId(id: string) {
  return /^[a-zA-Z0-9_-]+$/.test(id);
}

async function load(): Promise<Stored> {
  try {
    const raw = await readFile(FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<Stored>;
    return {
      version: 1,
      folders: Array.isArray(parsed.folders) ? parsed.folders : [],
      assignments: {
        audits: parsed.assignments?.audits ?? {},
        plans: parsed.assignments?.plans ?? {},
      },
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return empty();
    throw new Error("Folder list is unreadable.");
  }
}

async function save(data: Stored): Promise<void> {
  await mkdir(path.dirname(FILE), { recursive: true });
  await writeFile(FILE, JSON.stringify(data, null, 2), "utf8");
}

function view(data: Stored): FolderLibrary {
  return { folders: data.folders, assignments: data.assignments };
}

function cleanName(name: string) {
  const next = name.trim().replace(/\s+/g, " ");
  if (!next) throw new Error("Name the folder.");
  if (next.length > NAME_MAX) throw new Error("Folder name is too long.");
  return next;
}

function assertUnique(data: Stored, name: string, except?: string) {
  const taken = data.folders.some(
    (folder) =>
      folder.id !== except && folder.name.toLowerCase() === name.toLowerCase(),
  );
  if (taken) throw new Error("A folder with that name already exists.");
}

export async function listFolders(): Promise<FolderLibrary> {
  return view(await load());
}

export async function createFolder(name: string): Promise<Folder> {
  const data = await load();
  const next = cleanName(name);
  assertUnique(data, next);
  const folder: Folder = {
    id: crypto.randomUUID(),
    name: next,
    createdAt: new Date().toISOString(),
  };
  data.folders.push(folder);
  await save(data);
  return folder;
}

export async function renameFolder(id: string, name: string): Promise<Folder> {
  if (!isSafeId(id)) throw new Error("Folder not found");
  const data = await load();
  const folder = data.folders.find((item) => item.id === id);
  if (!folder) throw new Error("Folder not found");
  const next = cleanName(name);
  assertUnique(data, next, id);
  folder.name = next;
  await save(data);
  return folder;
}

export async function deleteFolder(id: string): Promise<void> {
  if (!isSafeId(id)) throw new Error("Folder not found");
  const data = await load();
  const before = data.folders.length;
  data.folders = data.folders.filter((folder) => folder.id !== id);
  if (data.folders.length === before) throw new Error("Folder not found");
  for (const kind of ["audits", "plans"] as const) {
    for (const [itemId, folderId] of Object.entries(data.assignments[kind])) {
      if (folderId === id) delete data.assignments[kind][itemId];
    }
  }
  await save(data);
}

export async function assignFolder(
  kind: FolderKind,
  itemId: string,
  folderId: string | null,
): Promise<FolderLibrary> {
  if (!isFolderKind(kind)) throw new Error("Unknown list.");
  if (!isSafeId(itemId)) throw new Error("Item not found");
  const data = await load();
  if (folderId) {
    if (!isSafeId(folderId) || !data.folders.some((folder) => folder.id === folderId)) {
      throw new Error("Folder not found");
    }
    data.assignments[kind][itemId] = folderId;
  } else {
    delete data.assignments[kind][itemId];
  }
  await save(data);
  return view(data);
}

export async function unassignItem(kind: FolderKind, itemId: string): Promise<void> {
  try {
    await assignFolder(kind, itemId, null);
  } catch {
    // Missing or unreadable folder file: the item is already gone.
  }
}

export async function copyAssignment(
  kind: FolderKind,
  fromId: string,
  toId: string,
): Promise<void> {
  if (!isFolderKind(kind) || !isSafeId(fromId) || !isSafeId(toId)) return;
  const data = await load();
  const folderId = data.assignments[kind][fromId];
  if (!folderId) return;
  data.assignments[kind][toId] = folderId;
  await save(data);
}
