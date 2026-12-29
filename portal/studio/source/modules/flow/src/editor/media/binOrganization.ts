import type { JsonValue, Project, Version } from "../project/types";
import { allProjectClips } from "../project/workflow.ts";

export type MediaFolder = { id: string; name: string; parentId?: string };
export type SourceRange = { in: number; out: number };
export type BinView = "grid" | "list"|"strip";
export const ALL_MEDIA = "all";
export const UNFILED_MEDIA = "unfiled";
export const binFolderDragType = "application/x-sceneflow-bin-sources";

export const binSourceKey = (version: Pick<Version, "id" | "mediaId">) => version.mediaId || version.id;

export function binSources(project: Project): Version[] {
  const sources = new Map<string, Version>();
  for (const version of [...(project.mediaBin ?? []).map((entry) => entry.version), ...allProjectClips(project).flatMap((clip) => clip.versions)]) {
    const key = binSourceKey(version);
    const previous = sources.get(key);
    if (!previous || version.created >= previous.created) sources.set(key, version);
  }
  return [...sources.values()].sort((a, b) => b.created - a.created || a.filename.localeCompare(b.filename));
}

export function mediaFolders(project: Project): MediaFolder[] {
  const stored = project.workspaceSettings?.mediaFolders;
  if (!Array.isArray(stored)) return [];
  const folders = new Map<string, MediaFolder>();
  for (const value of stored) {
    if (!value || typeof value !== "object" || Array.isArray(value) || typeof value.id !== "string" || !value.id || typeof value.name !== "string" || !value.name.trim()) continue;
    if (value.id === ALL_MEDIA || value.id === UNFILED_MEDIA || folders.has(value.id)) continue;
    folders.set(value.id, { id: value.id, name: value.name.trim(), ...(typeof value.parentId === "string" && value.parentId ? { parentId: value.parentId } : {}) });
  }
  for (const folder of folders.values()) {
    const visited = new Set([folder.id]);
    let parent = folder.parentId;
    while (parent) {
      if (!folders.has(parent) || visited.has(parent)) { delete folder.parentId; break; }
      visited.add(parent);
      parent = folders.get(parent)?.parentId;
    }
  }
  return [...folders.values()];
}

export function binFolderAssignments(project: Project): Record<string, string> {
  const value = project.workspaceSettings?.mediaBinFolders;
  const ids = new Set(mediaFolders(project).map((folder) => folder.id));
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string" && ids.has(entry[1])));
}

export function binView(project: Project): BinView {
  return project.workspaceSettings?.mediaBinView==="strip"?"strip":project.workspaceSettings?.mediaBinView === "list" ? "list" : "grid";
}

export function activeMediaFolder(project: Project): string {
  const id = project.workspaceSettings?.mediaBinFolder;
  return typeof id === "string" && (id === ALL_MEDIA || id === UNFILED_MEDIA || mediaFolders(project).some((folder) => folder.id === id)) ? id : ALL_MEDIA;
}

export function folderDescendants(folders: MediaFolder[], id: string): Set<string> {
  const descendants = new Set([id]);
  let added = true;
  while (added) {
    added = false;
    for (const folder of folders) if (folder.parentId && descendants.has(folder.parentId) && !descendants.has(folder.id)) { descendants.add(folder.id); added = true; }
  }
  return descendants;
}

export function orderedMediaFolders(project: Project): (MediaFolder & { depth: number; path: string })[] {
  const folders = mediaFolders(project);
  const rows: (MediaFolder & { depth: number; path: string })[] = [];
  const add = (parentId: string | undefined, depth: number, path: string) => {
    for (const folder of folders.filter((entry) => entry.parentId === parentId).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
      const nextPath = path ? `${path} / ${folder.name}` : folder.name;
      rows.push({ ...folder, depth, path: nextPath });
      add(folder.id, depth + 1, nextPath);
    }
  };
  add(undefined, 0, "");
  return rows;
}

function writeFolders(project: Project, folders: MediaFolder[]) {
  const values: JsonValue[] = folders.map((folder) => {
    const value: { [key: string]: JsonValue } = { id: folder.id, name: folder.name };
    if (folder.parentId) value.parentId = folder.parentId;
    return value;
  });
  project.workspaceSettings = { ...project.workspaceSettings, mediaFolders: values };
}

function folderName(folders: MediaFolder[], name: string, parentId?: string, ownId?: string) {
  const value = name.trim();
  if (!value || value.length > 80) throw new Error("Use a folder name between 1 and 80 characters.");
  if (folders.some((entry) => entry.id !== ownId && entry.parentId === parentId && entry.name.toLocaleLowerCase() === value.toLocaleLowerCase())) throw new Error("A folder with that name already exists here.");
  return value;
}

export function createMediaFolder(project: Project, name: string, parentId?: string, id = crypto.randomUUID()): string {
  const folders = mediaFolders(project);
  if (parentId && !folders.some((entry) => entry.id === parentId)) throw new Error("The parent folder is unavailable.");
  if (id === ALL_MEDIA || id === UNFILED_MEDIA || folders.some((entry) => entry.id === id)) throw new Error("That folder already exists.");
  folders.push({ id, name: folderName(folders, name, parentId), ...(parentId ? { parentId } : {}) });
  writeFolders(project, folders);
  return id;
}

export function renameMediaFolder(project: Project, id: string, name: string) {
  const folders = mediaFolders(project);
  const folder = folders.find((entry) => entry.id === id);
  if (!folder) throw new Error("That folder is unavailable.");
  folder.name = folderName(folders, name, folder.parentId, id);
  writeFolders(project, folders);
}

export function moveMediaFolder(project: Project, id: string, parentId?: string) {
  const folders = mediaFolders(project);
  const folder = folders.find((entry) => entry.id === id);
  if (!folder || parentId && !folders.some((entry) => entry.id === parentId)) throw new Error("That folder is unavailable.");
  if (parentId && folderDescendants(folders, id).has(parentId)) throw new Error("A folder cannot be moved inside itself.");
  folderName(folders, folder.name, parentId, id);
  if (parentId) folder.parentId = parentId;
  else delete folder.parentId;
  writeFolders(project, folders);
}

export function moveMediaSources(project: Project, keys: string[], folderId?: string) {
  if (folderId && !mediaFolders(project).some((entry) => entry.id === folderId)) throw new Error("That folder is unavailable.");
  const available = new Set(binSources(project).map(binSourceKey));
  if (keys.some((key) => !available.has(key))) throw new Error("One of the selected sources is no longer available.");
  const assignments = new Map(Object.entries(binFolderAssignments(project)));
  for (const key of keys) {
    if (folderId) assignments.set(key, folderId);
    else assignments.delete(key);
  }
  project.workspaceSettings = { ...project.workspaceSettings, mediaBinFolders: Object.fromEntries(assignments) };
}

export function removeMediaFolder(project: Project, id: string) {
  const folders = mediaFolders(project);
  const folder = folders.find((entry) => entry.id === id);
  if (!folder) throw new Error("That folder is unavailable.");
  const wasSelected = activeMediaFolder(project) === id;
  const assignments = binFolderAssignments(project);
  for (const [key, value] of Object.entries(assignments)) if (value === id) {
    if (folder.parentId) assignments[key] = folder.parentId;
    else delete assignments[key];
  }
  for (const child of folders) if (child.parentId === id) {
    if (folder.parentId) child.parentId = folder.parentId;
    else delete child.parentId;
  }
  writeFolders(project, folders.filter((entry) => entry.id !== id));
  project.workspaceSettings = { ...project.workspaceSettings, mediaBinFolders: assignments,
    ...(wasSelected ? { mediaBinFolder: folder.parentId ?? UNFILED_MEDIA } : {}) };
}

export function sourcesInFolder(project: Project, versions: Version[], folderId: string): Version[] {
  if (folderId === ALL_MEDIA) return versions;
  const assignments = binFolderAssignments(project);
  if (folderId === UNFILED_MEDIA) return versions.filter((version) => !assignments[binSourceKey(version)]);
  const ids = folderDescendants(mediaFolders(project), folderId);
  return versions.filter((version) => ids.has(assignments[binSourceKey(version)]));
}
