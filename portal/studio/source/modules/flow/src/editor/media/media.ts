import "./mediaDialog.css";
import { backendEnabled } from "@khp/platform/server-api";
import { mediaScope } from "../../lib/scene-server";
import { discardMediaBatch, saveMediaBatch } from "../project/storage";
import type { DropTarget, Project } from "../project/types";
import { type AskImport, askImport } from "./mediaDialog";
import { probeVideo } from "./mediaDom";
import { type ImportPlacement, type Intake, placeIntake } from "./mediaPlan";
import { insertBinMedia } from "./binInsert";
import { mergeImportMetadata } from "./importMerge";
import { nextShotName } from "../timeline/shotNaming";
import { prepareSourceFile } from "./prepareSource";
import { uploadSceneFile } from "./serverMedia";

export { exportVideos } from "./mediaExport";
export { visibleAt } from "./mediaPlan";

export const importTimelineKey = (project: Project) =>
  JSON.stringify([project.layers, project.clips]);

export type PreparedImport = ((draft: Project) => void) & {
  discard: () => Promise<void>;
  /** Remove staged media when application to a draft was rejected by the workspace. */
  rollback: () => Promise<void>;
};

// Reuse local decoding when the user submits the metadata form.
const staging = new WeakMap<
  File,
  Promise<{
    source: File;
    metadata: Awaited<ReturnType<typeof probeVideo>>;
  } | null>
>();
export function prepareLocalUpload(file: File) {
  if (backendEnabled) return;
  const existing = staging.get(file);
  if (existing) return existing;
  const signal = new AbortController().signal;
  const task = prepareSourceFile(file, signal)
    .then(async (source) => ({
      source,
      metadata: await probeVideo(source, signal),
    }))
    .catch(() => {
      staging.delete(file);
      return null;
    });
  staging.set(file, task);
  return task;
}

export async function importClips(
  files: File[],
  target: DropTarget,
  project: Project,
  author: string,
  signal: AbortSignal = new AbortController().signal,
  authorId?: string,
  progress?: (message: string) => void,
  placement?: ImportPlacement,
): Promise<PreparedImport> {
  signal.throwIfAborted();
  if (!files.length) throw new Error("Choose at least one video file.");
  if (target.kind === "version" && files.length !== 1)
    throw new Error("Choose one video to add a clip version.");
  const before = importTimelineKey(project);
  const prepared = structuredClone(project);
  const intake: Intake[] = [];
  const sourceFiles: File[] = [];
  const ask: AskImport = (question) => askImport(question, signal);
  for (const [index, file] of files.entries()) {
    progress?.(`Preparing clip ${index + 1} of ${files.length} · ${file.name}`);
    const staged = await staging.get(file);
    signal.throwIfAborted();
    const sourceFile =
      staged?.source ??
      (await prepareSourceFile(file, signal, (fraction) =>
        progress?.(
          `Preparing picture ${index + 1} · ${Math.round(fraction * 100)}%`,
        ),
      ));
    sourceFiles.push(sourceFile);
    const metadata = backendEnabled
      ? await uploadSceneFile(sourceFile, {
          ...mediaScope(),
          kind: "clip",
          targetId: target.clipId,
          signal,
          progress,
        })
      : (staged?.metadata ?? (await probeVideo(sourceFile, signal)));
    const name = target.kind === "version" ? "" : nextShotName(prepared);
    intake.push({
      name,
      version: {
        id: crypto.randomUUID(),
        mediaId: `staged:${index}`,
        filename: file.name,
        fileBytes: sourceFile.size,
        ...metadata,
        stage: "Not Set",
        author,
        authorId,
        created: Date.now(),
      },
    });
  }
  progress?.("Placing clips on the timeline…");
  if (target.kind === "version") {
    await placeIntake(prepared, target, intake, author, ask, {
      ...placement,
      preserveTiming: placement?.preserveTiming ?? true,
    });
  } else {
    let cursor = target.time;
    let destination = { ...target };
    for (const item of intake) {
      const id = insertBinMedia(prepared, item.version, {
        target: { ...destination, time: cursor },
        author,
        authorId,
        magnetic: placement?.magnetic !== false,
      });
      const clip = prepared.clips.find((c) => c.id === id)!;
      item.name = clip.name;
      cursor = clip.start + clip.length;
      destination = {
        kind: "cell",
        layerId: clip.layerId,
        time: cursor,
        parentId: clip.parentId ?? undefined,
      };
    }
  }
  signal.throwIfAborted();
  if (!backendEnabled) progress?.("Saving clip files in this browser…");
  const ids = backendEnabled
    ? intake.map((item) => item.version.mediaId)
    : files.every((file) => file.portalMedia)
      ? files.map(file=>file.portalMedia)
      : await saveMediaBatch(sourceFiles);
  if (signal.aborted) {
    await discardMediaBatch(ids);
    signal.throwIfAborted();
  }
  intake.forEach((item, index) => {
    const stagedId = item.version.mediaId;
    item.version.mediaId = ids[index];
    for (const clip of prepared.clips)
      for (const version of clip.versions)
        if (version.mediaId === stagedId) version.mediaId = ids[index];
  });
  let applied = false;
  let rolledBack = false;
  let cleanup: Promise<void> | undefined;
  function discard(): Promise<void> {
    signal.removeEventListener("abort", aborted);
    if (applied) return Promise.resolve();
    cleanup ??= discardMediaBatch(ids).catch((error) => {
      cleanup = undefined;
      throw error;
    });
    return cleanup;
  }
  function aborted() {
    // The workspace also awaits discard before dismissing the import job.
    void discard().catch(() => {});
  }
  function rollback(): Promise<void> {
    rolledBack = true;
    applied = false;
    return discard();
  }
  signal.addEventListener("abort", aborted, { once: true });
  function apply(draft: Project) {
    signal.throwIfAborted();
    if (applied) throw new Error("These clips have already been imported.");
    if (cleanup || rolledBack)
      throw new DOMException("Import canceled.", "AbortError");
    if (importTimelineKey(draft) !== before) {
      aborted();
      throw new Error(
        "The timeline changed during import. Drop the videos again on the current timeline.",
      );
    }
    const metadata = mergeImportMetadata(project, prepared, draft);
    draft.layers = prepared.layers;
    draft.clips = prepared.clips;
    draft.allowOverlap = prepared.allowOverlap;
    draft.feedback = metadata.feedback;
    draft.shots = metadata.shots;
    draft.shotDetails = metadata.shotDetails;
    draft.workspaceSettings = metadata.workspaceSettings;
    for (const item of intake) if (item.name) draft.shots[item.name] ??= {};
    applied = true;
    signal.removeEventListener("abort", aborted);
  }
  return Object.assign(apply, { discard, rollback });
}
