import { backendEnabled, serverApi } from "../../../local";
import {
  getProjects,
  mediaScope,
  projectsUrl,
  type ServerProject,
} from "../../../local";
import type { FeedbackDelivery } from "./sharedReview";
import { currentVersion, emptyProject, type Project } from "./types";

export type Checkpoint = {
  id: string;
  reason: string;
  created: number;
  project: Project;
  removedFeedbackIds?: string[];
};
export type Saved = {
  revision: number;
  project: Project;
  checkpoints: Checkpoint[];
  aliasSeed?: string;
  pendingFeedback?: (FeedbackDelivery & { senderId: string })[];
  appliedFeedbackTaskMoves?: {
    versionId: string;
    moveId: string;
    createdAt: number;
  }[];
};
type ProjectRecord = Saved | { deleted: true };
export type ProjectFile = {
  creatorId?: string;
  lifecycle?: ServerProject["lifecycle"];
  sectionId?: string | null;
  revision?: number;
  id: string;
  title: string;
  updatedAt: number;
  shots: number;
  thumbnails: string[];
};

function projectFile(
  id: string,
  project: Project,
  updatedAt: number,
): ProjectFile {
  const shots = project.clips
    .filter((clip) => clip.layerId === "parent")
    .sort((a, b) => a.start - b.start);
  return {
    id,
    title: project.title,
    updatedAt,
    shots: shots.length,
    thumbnails: shots
      .map((clip) => currentVersion(clip)?.thumbnail)
      .filter((thumbnail): thumbnail is string => !!thumbnail)
      .slice(0, 3),
  };
}

let opening: Promise<IDBDatabase> | undefined;
const urls = new Map<string, Promise<string>>();

function database() {
  if (!opening)
    opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("sceneflow-workspace", 3);
      request.onupgradeneeded = (event) => {
        if (event.oldVersion === 0) {
          request.result.createObjectStore("project");
          request.result.createObjectStore("media");
        }
        if (event.oldVersion < 3) {
          const tags = request.result.createObjectStore("wandTags", {
            keyPath: ["ownerId", "key"],
          });
          tags.createIndex("ownerId", "ownerId");
        }
        if (event.oldVersion >= 2) return;
        const files = request.result.createObjectStore("files", {
          keyPath: "id",
        });
        if (event.oldVersion === 1 && request.transaction) {
          const legacy = request.transaction
            .objectStore("project")
            .get("workspace");
          legacy.onsuccess = () => {
            const saved: Saved | undefined = legacy.result;
            if (saved) {
              const edited = saved.project.activity.reduce(
                (t, a) => Math.max(t, a.created),
                0,
              );
              files.add(
                projectFile("workspace", saved.project, edited || Date.now()),
              );
            }
          };
        }
      };
      let blocked = false;
      request.onblocked = () => {
        blocked = true;
        opening = undefined;
        reject(
          new Error("Close other SceneFlow tabs and retry to open Files."),
        );
      };
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) {
          db.close();
          return;
        }
        db.onversionchange = () => {
          db.close();
          opening = undefined;
        };
        resolve(db);
      };
      request.onerror = () => {
        opening = undefined;
        reject(request.error);
      };
    });
  return opening;
}
export async function listWandTags(ownerId: string): Promise<string[]> {
  if (backendEnabled)
    return serverApi.request<string[]>("/api/v1/sceneflow/me/tags");
  const db = await database();
  return new Promise((resolve, reject) => {
    const request = db
      .transaction("wandTags")
      .objectStore("wandTags")
      .index("ownerId")
      .getAll(ownerId);
    request.onsuccess = () =>
      resolve(request.result.map((record) => record.label));
    request.onerror = () => reject(request.error);
  });
}

export async function saveWandTag(ownerId: string, label: string) {
  if (backendEnabled) {
    await serverApi.request("/api/v1/sceneflow/me/tags", {
      method: "POST",
      actorId: ownerId,
      body: { label },
    });
    return;
  }
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction("wandTags", "readwrite");
    tx.objectStore("wandTags").add({
      ownerId,
      key: label.toLowerCase(),
      label,
    });
    tx.oncomplete = () => resolve();
    tx.onabort = () =>
      reject(
        tx.error?.name === "ConstraintError"
          ? new Error("That tag already exists.")
          : (tx.error ?? new Error("Could not save the tag.")),
      );
  });
}
export async function listProjectFiles(): Promise<ProjectFile[]> {
  if (backendEnabled)
    return (await getProjects()).map((p) => ({
      ...p,
      updatedAt: Date.parse(p.updatedAt),
      shots: p.shotCount,
      thumbnails: p.thumbnailUrl ? [p.thumbnailUrl] : [],
    }));
  const db = await database();
  return new Promise((resolve, reject) => {
    const req = db.transaction("files").objectStore("files").getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function createProjectFile(actorId?: string): Promise<string> {
  if (backendEnabled)
    return (
      await serverApi.request<{ id: string }>(projectsUrl, {
        method: "POST",
        actorId,
        body: { title: "Untitled project", operationId: crypto.randomUUID() },
      })
    ).id;
  const id = crypto.randomUUID();
  await saveWorkspace(
    id,
    { revision: 1, project: emptyProject(), checkpoints: [] },
    0,
  );
  return id;
}

export { loadWorkspace,saveWorkspace, saveMediaBatch,saveMedia,mediaUrl,discardMediaBatch } from "../../../local"
