import { backendEnabled, serverApi } from "@khp/platform/server-api";
import {
  getProjects,
  mediaScope,
  projectsUrl,
  type ServerProject,
} from "../../lib/scene-server";
import type { FeedbackDelivery } from "./sharedReview";
import { currentVersion, emptyProject, type Project } from "./types";
import { allProjectClips, allProjectFeedback, normalizeProjectWorkflow } from "./workflow";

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

export async function loadWorkspace(
  id: string,
  connectedTitle?: string,
): Promise<Saved> {return window.flowLoad();
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["project", "files"], "readwrite");
    const table = tx.objectStore("project");
    const req = table.get(id);
    let saved: Saved | undefined;
    req.onsuccess = () => {
      const record: ProjectRecord | undefined = req.result;
      if (record && "deleted" in record) return;
      saved = record;
      if (!saved && connectedTitle !== undefined) {
        const project = { ...emptyProject(), title: connectedTitle };
        saved = { revision: 1, project, checkpoints: [] };
        tx.objectStore("files").put(projectFile(id, project, Date.now()));
      }
      if (saved && !saved.aliasSeed) {
        saved.aliasSeed = crypto.randomUUID();
        table.put(saved, id);
      }
      if (saved) {
        // Upgrade additively in memory. The next revisioned save persists captured timecodes.
        saved.project = normalizeProjectWorkflow(saved.project);
        saved.checkpoints = saved.checkpoints.map((point) => ({ ...point, project: normalizeProjectWorkflow(point.project) }));
      }
    };
    tx.oncomplete = () =>
      saved
        ? resolve(saved)
        : reject(new Error("This project is unavailable in this browser."));
    tx.onabort = () =>
      reject(tx.error ?? new Error("Could not open the local project."));
  });
}
export async function saveWorkspace(
  id: string,
  state: Saved,
  expected: number,
  maySave?: () => boolean,
): Promise<void> {if(maySave&&!maySave())throw Error("Access changed");return window.flowSave(state);
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["project", "files"], "readwrite"),
      table = tx.objectStore("project");
    const req = table.get(id);
    let conflict = false;
    let accessChanged = false;
    req.onsuccess = () => {
      if (maySave && !maySave()) {
        accessChanged = true;
        tx.abort();
        return;
      }
      const record: ProjectRecord | undefined = req.result;
      if (
        (record && "deleted" in record) ||
        (record?.revision ?? 0) !== expected
      ) {
        conflict = true;
        tx.abort();
        return;
      }
      table.put({ ...state, project: normalizeProjectWorkflow(state.project) }, id);
      tx.objectStore("files").put(projectFile(id, state.project, Date.now()));
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () =>
      reject(
        accessChanged
          ? new Error("Workspace access or the requested task move changed.")
          : conflict
            ? new Error(
                "Another tab saved a change. Reload this tab to open that revision.",
              )
            : (tx.error ?? new Error("Local save failed.")),
      );
  });
}

export async function renameProjectFile(
  id: string,
  newTitle: string,
  actor: { id: string; name: string },
  connectedTitle?: string,
) {
  const title = newTitle.trim();
  if (!title || title.length > 90)
    throw new Error("Enter a project name between 1 and 90 characters.");
  const saved = await loadWorkspace(id, connectedTitle);
  if (saved.project.title === title) return;
  const project = saved.project;
  project.title = title;
  project.activity.unshift({
    id: crypto.randomUUID(),
    action: "Edited",
    message: "renamed the project",
    author: actor.name,
    authorId: actor.id,
    created: Date.now(),
  });
  await saveWorkspace(
    id,
    { ...saved, revision: saved.revision + 1 },
    saved.revision,
  );
}

function projectMedia(saved: Saved) {
  const ids = new Set<string>();
  for (const project of [
    saved.project,
    ...saved.checkpoints.map((point) => point.project),
  ]) {
    for (const clip of allProjectClips(project))
      for (const version of clip.versions) {ids.add(version.mediaId);for(const file of version.projectFiles??[])ids.add(file.id);if(version.delivery){ids.add(version.delivery.master);if(version.delivery.source)ids.add(version.delivery.source)}}
    for (const item of project.mediaBin ?? []) ids.add(item.version.mediaId);
    for (const item of allProjectFeedback(project)) {
      if (item.audio) ids.add(item.audio);
      if (item.image) ids.add(item.image);
      if (item.frameImage) ids.add(item.frameImage);
    }
  }
  return ids;
}

export async function deleteProjectFile(id: string, mayDelete: () => boolean) {
  const db = await database();
  const removed = await new Promise<Set<string>>((resolve, reject) => {
    const tx = db.transaction(["project", "files", "media"], "readwrite");
    const projects = tx.objectStore("project");
    const read = projects.get(id);
    let media = new Set<string>();
    let denied = false;
    read.onsuccess = () => {
      if (!mayDelete()) {
        denied = true;
        tx.abort();
        return;
      }
      const saved: ProjectRecord | undefined = read.result;
      if (saved && !("deleted" in saved)) media = projectMedia(saved);
      // A stale section link may still try to initialize this ID in another tab.
      if (id.startsWith("khp-section-")) projects.put({ deleted: true }, id);
      else projects.delete(id);
      tx.objectStore("files").delete(id);
      if (!media.size) return;
      const scan = projects.openCursor();
      scan.onsuccess = () => {
        const cursor = scan.result;
        if (cursor) {
          const other: ProjectRecord = cursor.value;
          if (!("deleted" in other)) {
            for (const used of projectMedia(other)) media.delete(used);
          }
          if (media.size) cursor.continue();
        } else {
          for (const key of media) tx.objectStore("media").delete(key);
        }
      };
    };
    tx.oncomplete = () => resolve(media);
    tx.onabort = () =>
      reject(
        denied
          ? new Error("Your access changed before the project was deleted.")
          : (tx.error ?? new Error("Could not delete the local project.")),
      );
  });
  for (const key of removed) {
    const url = urls.get(key);
    urls.delete(key);
    if (url) void url.then(URL.revokeObjectURL, () => {});
  }
}

export async function saveReviewMediaBatch(blobs: Blob[],signal?:AbortSignal):Promise<string[]> {
  if (!process.env.KHP_AUTH) return saveMediaBatch(blobs,signal);
  const ids:string[]=[];
  for(const blob of blobs) {
    signal?.throwIfAborted();
    ids.push(await (parent as any).qStudio.uploadFeedback(blob,signal));
  }
  return ids;
}
export async function saveReviewMedia(blob:Blob) {
  return (await saveReviewMediaBatch([blob]))[0];
}

export async function saveMediaBatch(
  blobs: Blob[],
  signal?: AbortSignal,
): Promise<string[]> {
  if (parent.qStudio?.upload) {
    const ids: string[] = [];
    for (const blob of blobs) {
      signal?.throwIfAborted();
      ids.push(await parent.qStudio.upload(blob, signal));
    }
    return ids;
  }
  if (backendEnabled) {
    const { uploadSceneFile } = await import("../media/serverMedia");
    const scope = mediaScope();
    const ids = [];
    for (const blob of blobs) {
      const voice = blob.type.startsWith("audio/");
      const file =
        blob instanceof File
          ? blob
          : new File(
              [blob],
              voice ? "voice-recording.webm" : "review-frame.png",
              { type: blob.type },
            );
      const saved = await uploadSceneFile(file, {
        ...scope,
        kind: voice ? "voice" : "image",
        signal,
      });
      ids.push(saved.mediaId);
    }
    return ids;
  }
  const db = await database();
  const ids = blobs.map(() => crypto.randomUUID());
  return new Promise((resolve, reject) => {
    const tx = db.transaction("media", "readwrite");
    blobs.forEach((blob, i) => {
      tx.objectStore("media").add(blob, ids[i]);
    });
    tx.oncomplete = () => resolve(ids);
    tx.onabort = () =>
      reject(
        tx.error ?? new Error("Could not store the media in this browser."),
      );
  });
}
export async function saveMedia(blob: Blob) {
  return (await saveMediaBatch([blob]))[0];
}
export async function discardMediaBatch(ids: string[]): Promise<void> {
  if (process.env.KHP_AUTH || backendEnabled) return; // Verified server uploads remain available after a placement conflict.
  if (!ids.length) return;
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("media", "readwrite");
    for (const id of ids) tx.objectStore("media").delete(id);
    tx.oncomplete = () => resolve();
    tx.onabort = () =>
      reject(tx.error ?? new Error("Could not discard the incomplete import."));
  });
  for (const id of ids) {
    const url = urls.get(id);
    urls.delete(id);
    if (url) URL.revokeObjectURL(await url);
  }
}
export async function mediaUrl(id: string): Promise<string> {
  if (process.env.KHP_AUTH) {
    if (/^\/api\/v1\/files\/[a-f0-9-]{36}\/versions\/[a-f0-9-]{36}\/content$/.test(id)) return id;
    throw Error("Choose a verified Portal version.");
  }
  if(id.startsWith("/media/"))return id;
  if (backendEnabled) return "/media/" + encodeURIComponent(id) + "/playback";
  const cached = urls.get(id);
  if (cached) return cached;
  const pending = database().then(
    (db) =>
      new Promise<string>((resolve, reject) => {
        const req = db.transaction("media").objectStore("media").get(id);
        req.onsuccess = () =>
          req.result instanceof Blob
            ? resolve(URL.createObjectURL(req.result))
            : reject(new Error("Media is missing from this browser."));
        req.onerror = () => reject(req.error);
      }),
  );
  urls.set(id, pending);
  try {
    return await pending;
  } catch (error) {
    urls.delete(id);
    throw error;
  }
}
