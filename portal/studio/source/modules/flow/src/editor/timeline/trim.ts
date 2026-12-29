import { type Clip, currentVersion, type Project } from "../project/types";
import {
  checkTracks,
  commitTimelineDraft,
  end,
  fps,
  frame,
  shotBlocks,
  timelineDraft,
} from "./timelineEdits";

export type TrimRange = Pick<Clip, "start" | "length" | "offset">;
export type TrimSide = "left" | "right";

export function trimmedRange(
  project: Project,
  clip: Clip,
  side: TrimSide,
  delta: number,
  magnetic = false,
): TrimRange {
  const version = currentVersion(clip);
  const finish = end(clip);
  // A magnetic left trim may temporarily go negative. The complete edit is
  // translated back to zero after moving the preceding shots.
  let earliest = version
    ? magnetic
      ? frame(clip.start - clip.offset / (clip.speed ?? 1))
      : Math.max(0, clip.start - clip.offset / (clip.speed ?? 1))
    : magnetic
      ? -Infinity
      : 0;
  let latest = version && !version.boardRender
    ? Math.max(
        finish,
        clip.start +
          Math.floor(
            ((version.duration - clip.offset) / (clip.speed ?? 1)) * fps + 1e-7,
          ) /
            fps,
      )
    : Infinity;
  if (
    !magnetic &&
    ((side === "left" && delta < 0) || (side === "right" && delta > 0))
  ) {
    for (const other of project.clips) {
      if (other.layerId !== clip.layerId || other.id === clip.id) continue;
      if (end(other) <= clip.start) earliest = Math.max(earliest, end(other));
      if (other.start >= finish) latest = Math.min(latest, other.start);
    }
  }
  if (side === "left") {
    const start = frame(
      Math.max(earliest, Math.min(finish - 1 / fps, frame(clip.start + delta))),
    );
    return {
      start,
      length: frame(finish - start),
      offset: version
        ? frame(clip.offset + (start - clip.start) * (clip.speed ?? 1))
        : 0,
    };
  }
  const nextEnd = Math.min(
    latest,
    Math.max(clip.start + 1 / fps, frame(finish + delta)),
  );
  return {
    start: clip.start,
    length: frame(nextEnd - clip.start),
    offset: clip.offset,
  };
}

/** Apply a trim and its ripple as one validated, undoable edit. */
export function trimTimelineClip(
  project: Project,
  clipId: string,
  side: TrimSide,
  delta: number,
  author: string,
  magnetic: boolean,
) {
  if (!Number.isFinite(delta)) throw Error("Choose a valid trim position.");
  const before = project.clips.find((clip) => clip.id === clipId);
  if (!before) throw Error("The clip is no longer available.");
  const draft = timelineDraft(project);
  const clip = draft.clips.find((item) => item.id === clipId)!;
  const upper=before.layerId!=="parent"&&project.layers.some(l=>l.id===before.layerId&&l.independent)
  const range = trimmedRange(project, before, side, delta, magnetic&&!upper);
  if (range.start === before.start && range.length === before.length) return;
  const blocks = shotBlocks(project.clips);
  const owner = blocks.find(
    (block) => block.parent.id === (before.parentId ?? before.id),
  );
  Object.assign(clip, range);

  if(upper){
    const oldPin=before.start+(before.anchorOffset||0)
    clip.anchorOffset=Math.max(0,Math.min(clip.length-.001,oldPin-clip.start))
  }
  if (magnetic && owner&&!upper) {
    const edgeDelta =
      side === "left"
        ? frame(range.start - before.start)
        : frame(end(range) - end(before));
    // Several pieces can belong to one shot on an upper layer. Ripple these
    // pieces first, then move other shots by the changed block boundary.
    for (const member of owner.members) {
      if (member.id === clipId || member.layerId !== before.layerId) continue;
      if (
        side === "left"
          ? end(member) <= before.start
          : member.start >= end(before)
      ) {
        const next = draft.clips.find((item) => item.id === member.id)!;
        next.start = frame(next.start + edgeDelta);
      }
    }
    const changed = shotBlocks(draft.clips).find(
      (block) => block.parent.id === owner.parent.id,
    )!;
    const rippleDelta = frame(
      side === "left"
        ? changed.start - owner.start
        : changed.finish - owner.finish,
    );
    const index = blocks.indexOf(owner);
    const affected =
      side === "left" ? blocks.slice(0, index) : blocks.slice(index + 1);
    const affectedIds = new Set(
      affected.flatMap((block) => block.members.map((item) => item.id)),
    );
    for (const item of draft.clips)
      if (affectedIds.has(item.id))
        item.start = frame(item.start + rippleDelta);
    const linked = (c: Clip) =>
      !draft.layers.find((l) => l.id === c.layerId)?.independent;
    const firstBefore = Math.min(
      ...project.clips.filter(linked).map((item) => item.start),
    );
    const firstAfter = Math.min(
      ...draft.clips.filter(linked).map((item) => item.start),
    );
    // Extending left can push the cut before zero. Trimming inward moves the
    // preceding sequence right; remove only the new leading whitespace caused
    // by that trim. Existing leading space and explicit gap clips are retained.
    const translation =
      firstAfter < 0
        ? -firstAfter
        : side === "left" && firstAfter > firstBefore
          ? firstBefore - firstAfter
          : 0;
    if (translation)
      for (const item of draft.clips)
        if (!draft.layers.find((l) => l.id === item.layerId)?.independent)
          item.start = frame(item.start + translation);
  }
  const previous = new Map(project.clips.map((item) => [item.id, item]));
  const now = Date.now();
  for (const item of draft.clips) {
    const original = previous.get(item.id)!;
    if (
      item.start === original.start &&
      item.length === original.length &&
      item.offset === original.offset
    )
      continue;
    const layer = draft.layers.find((entry) => entry.id === item.layerId);
    if (!layer || layer.locked)
      throw Error(
        `Unlock ${layer?.name || "the affected layer"} before trimming.`,
      );
    item.editor = author;
    item.edited = now;
  }
  checkTracks(draft);
  commitTimelineDraft(project, draft);
}

// Keep the source in/out interval intact while changing timeline duration.
export function retime(
  project: Project,
  id: string,
  speed: number,
  magnetic: boolean,
  author: string,
) {
  const draft = timelineDraft(project),
    clip = draft.clips.find((c) => c.id === id);
  if (
    !clip ||
    !currentVersion(clip) ||
    !Number.isFinite(speed) ||
    speed < 0.25 ||
    speed > 4
  )
    throw Error("Choose a clip and a speed from 25% to 400%.");
  const finish = end(clip),
    length = frame((clip.length * (clip.speed ?? 1)) / speed);
  if (length < 1 / fps) throw Error("The result must be at least one frame.");
  const delta = frame(length - clip.length);
  const later = new Set(
    draft.clips
      .filter((c) => c.layerId === clip.layerId && c.start >= finish)
      .map((c) => c.id),
  );
  for (const c of draft.clips) {
    if (
      c !== clip &&
      (!(magnetic || delta > 0) ||
        (!later.has(c.id) &&
          !(clip.layerId === "parent" && c.parentId && later.has(c.parentId))))
    )
      continue;
    if (draft.layers.find((l) => l.id === c.layerId)?.locked)
      throw Error("Unlock affected tracks before changing speed.");
    if (c === clip) {
      c.speed = speed;
      c.length = length;
    } else c.start = frame(c.start + delta);
    c.editor = author;
    c.edited = Date.now();
  }
  checkTracks(draft);
  commitTimelineDraft(project, draft);
}

// The cut is stored relative to zero. During a left drag keep the outgoing
// frame under the same screen coordinate, including across repeated moves.
export function previewTrim(
  project: Project,
  id: string,
  side: TrimSide,
  delta: number,
  author: string,
  magnetic: boolean,
) {
  const original = project.clips.find((c) => c.id === id)!;
  const draft = timelineDraft(project);
  trimTimelineClip(draft, id, side, delta, author, magnetic);
  const selected = draft.clips.find((c) => c.id === id)!;
  const amount = frame(selected.length - original.length);
  if (magnetic && side === "left") {
    const shift = frame(end(original) - end(selected));
    const independent = project.layers.find(
      (l) => l.id === original.layerId,
    )?.independent;
    for (const item of draft.clips) {
      if (
        independent
          ? item.layerId === original.layerId
          : !project.layers.find((l) => l.id === item.layerId)?.independent
      )
        item.start = frame(item.start + shift);
    }
  }
  const source =
    selected.offset +
    (side === "left"
      ? 0
      : Math.max(0, selected.length - 1 / fps) * (selected.speed ?? 1));
  return { clips: draft.clips, source, amount, length: selected.length };
}
