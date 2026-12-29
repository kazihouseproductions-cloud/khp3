import type { Clip, DropTarget, Project, Version } from "../project/types";
import {
  checkTracks,
  commitTimelineDraft,
  end,
  fps,
  frame,
  overwriteInterval,
  rippleInsertInterval,
  shotBlocks,
  splitIntervalClip,
  timelineDraft,
} from "../timeline/timelineEdits";
import { nextShotName } from "../timeline/shotNaming";

export type BinInsertionMode = "insert" | "overwrite" | "append" | "above";

export type BinInsertOptions = {
  target: DropTarget;
  author: string;
  authorId?: string;
  magnetic: boolean;
  insertionMode?: BinInsertionMode;
  clipId?: string;
  sourceRange?: { in: number; out: number };
};

function insertionParent(
  project: Project,
  target: DropTarget,
  time: number,
): Clip | undefined {
  const parents = project.clips.filter((clip) => clip.layerId === "parent");
  if (target.parentId) {
    const parent = parents.find((clip) => clip.id === target.parentId);
    if (!parent)
      throw new Error("The linked storyboard shot is no longer available.");
    return parent;
  }
  if (target.clipId) {
    const anchor = project.clips.find((clip) => clip.id === target.clipId);
    if (!anchor)
      throw new Error("The destination clip is no longer available.");
    return parents.find(
      (parent) => parent.id === (anchor.parentId ?? anchor.id),
    );
  }
  const blocks = shotBlocks(project.clips);
  // A right-edge insertion belongs to the shot ending here, not the next shot.
  if (target.side === "right") {
    const ending = blocks.findLast(
      (block) => Math.abs(block.finish - time) < 1 / (fps * 2),
    );
    if (ending) return ending.parent;
  }
  return blocks.findLast((block) => block.start <= time && time < block.finish)
    ?.parent;
}

/** Insert a bin source on the active timeline, committing only after every affected lock validates. */
export function insertBinMedia(
  project: Project,
  version: Version,
  options: BinInsertOptions,
): string {
  const { target, author, authorId, magnetic } = options;
  if (!Number.isFinite(target.time))
    throw new Error("Choose a position on the timeline.");
  if (
    !version.mediaId ||
    !Number.isFinite(version.duration) ||
    version.duration <= 0
  )
    throw new Error("This source video is unavailable.");
  const id = options.clipId ?? crypto.randomUUID();
  if (project.clips.some((clip) => clip.id === id))
    throw new Error("That timeline clip already exists.");
  const mode = options.insertionMode ?? (magnetic ? "insert" : "overwrite");
  const time =
    mode === "append"
      ? Math.max(0, ...project.clips.map(end))
      : Math.max(0, frame(target.time));
  const sourceIn = options.sourceRange?.in ?? 0;
  const sourceOut = options.sourceRange?.out ?? version.duration;
  if (
    !Number.isFinite(sourceIn) ||
    !Number.isFinite(sourceOut) ||
    sourceIn < 0 ||
    sourceOut > version.duration + 1 / fps ||
    sourceOut - sourceIn < Math.min(1 / fps, version.duration) - 1e-8
  )
    throw new Error("Set an Out point after the In point within this source.");
  const offset = Math.max(0, frame(sourceIn));
  const length = Math.max(
    1 / fps,
    frame(Math.min(sourceOut, version.duration)) - offset,
  );
  const draft = timelineDraft(project);
  const layerIndex = draft.layers.findIndex(
    (layer) => layer.id === (mode === "append" ? "parent" : target.layerId),
  );
  if (layerIndex < 0)
    throw new Error("The destination layer is no longer available.");
  let layer = draft.layers[layerIndex];
  const newLayer = target.kind === "new-layer" || mode === "above";
  if (newLayer) {
    layer = {
      id: crypto.randomUUID(),
      name:"Timeline "+(draft.layers.length+1),independent:!target.parentId,
      visible: true,
      locked: false,
    };
    draft.layers.splice(layerIndex + 1, 0, layer);
  } else if (layer.locked) {
    throw new Error(`Unlock ${layer.name} before inserting media.`);
  }
  let parent =
    layer.id === "parent" || layer.independent ? undefined : insertionParent(draft, target, time);
  if (
    layer.id !== "parent" && !layer.independent &&
    !parent &&
    !draft.clips.some((clip) => clip.layerId === "parent")
  ) {
    parent = {
      id: crypto.randomUUID(),
      name: nextShotName(draft),
      layerId: "parent",
      parentId: null,
      start: 0,
      length: frame(time + length),
      offset: 0,
      versions: [],
      active: "",
      editor: author,
      edited: Date.now(),
    };
    draft.clips.push(parent);
    draft.shots[parent.name] = {};
  }
  if (layer.id !== "parent" && !layer.independent && !parent)
    throw new Error(
      "Choose a storyboard shot before inserting onto an upper layer.",
    );
  if (target.kind === "version") {
    const gap = draft.clips.find(
      (clip) => clip.id === target.clipId && clip.layerId === layer.id,
    );
    if (!gap || gap.versions.length)
      throw new Error(
        "Choose an empty gap to fill from the bin. Use Upload version for a populated shot.",
      );
    const used = Math.min(gap.length, length);
    if (used < gap.length)
      splitIntervalClip(
        draft,
        gap.id,
        frame(gap.start + used),
        author,
        layer.id === "parent",
      );
    const fill: Version = {
      ...structuredClone(version),
      id: crypto.randomUUID(),
      originalPlacement: { start: gap.start, length: used, offset },
    };
    Object.assign(gap, {
      offset,
      length: used,
      versions: [fill],
      active: fill.id,
      editor: author,
      edited: Date.now(),
      ...(authorId ? { editorId: authorId } : {}),
    });
    checkTracks(draft);
    commitTimelineDraft(project, draft);
    return gap.id;
  }
  const neighbor =
    parent?.name ??
    [...draft.clips]
      .filter((clip) => clip.layerId === "parent" && clip.start <= time)
      .sort((a, b) => a.start - b.start)
      .at(-1)?.name;
  const name = nextShotName(draft, neighbor);
  const insertedVersion: Version = {
    ...structuredClone(version),
    id: crypto.randomUUID(),
    originalPlacement: { start: time, length, offset },
  };
  const clip: Clip = {
    id,
    name,
    layerId: layer.id,
    parentId: parent?.id ?? null,
    start: time,
    length,
    offset,
    versions: [insertedVersion],
    active: insertedVersion.id,
    edited: Date.now(),
    editor: author,
    ...(authorId ? { editorId: authorId } : {}),
  };
  if (newLayer) {
    draft.allowOverlap = true;
  } else if (mode === "insert") {
    rippleInsertInterval(draft, layer.id, time, length, author);
  } else if (mode === "overwrite") {
    overwriteInterval(draft, layer.id, time, frame(time + length), author);
  }
  draft.clips.push(clip);
  if (layer.id !== "parent") draft.allowOverlap = true;
  checkTracks(draft);
  const placed = draft.clips.find((entry) => entry.id === id)!;
  insertedVersion.originalPlacement = {
    start: placed.start,
    length: placed.length,
    offset: placed.offset,
  };
  draft.shots[name] ??= {};
  commitTimelineDraft(project, draft);
  return id;
}
