import type { Clip, Command, DropTarget, Project } from "../project/types";
import { copyClipSpec } from "../project/clipSpecs.ts";
import { splitShotName, nextShotName } from "./shotNaming.ts";

import {fps} from "../project/rate.ts";export {fps};
export const frame = (seconds: number) => Math.round(seconds * fps) / fps;
export const end = (clip: Pick<Clip, "start" | "length">) =>
  frame(clip.start + clip.length);
const active = (clip: Clip) => clip.versions.find((v) => v.id === clip.active);
const ordered = (clips: Clip[]) =>
  [...clips].sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
const track = (p: Project, layer: string) =>
  ordered(p.clips.filter((c) => c.layerId === layer));

export function clipRange(project: Project, from: Clip, to: Clip): string[] {
  const rows = project.layers.map((l) => l.id);
  const a = rows.indexOf(from.layerId),
    b = rows.indexOf(to.layerId);
  const layers = new Set(rows.slice(Math.min(a, b), Math.max(a, b) + 1));
  const start = Math.min(from.start, to.start);
  const finish = Math.max(end(from), end(to));
  return ordered(
    project.clips.filter(
      (c) => layers.has(c.layerId) && c.start < finish && end(c) > start,
    ),
  ).map((c) => c.id);
}

function unlocked(p: Project, layer: string) {
  const l = p.layers.find((l) => l.id === layer);
  if (!l || l.locked)
    throw Error(
      l
        ? `Unlock ${l.name} to make this edit.`
        : "The destination layer no longer exists.",
    );
}
function touch(c: Clip, author: string) {
  c.editor = author;
  c.edited = Date.now();
}
type Block = {
  parent: Clip;
  members: Clip[];
  start: number;
  finish: number;
};

export function shotBlocks(clips: Clip[]): Block[] {
  const byId = new Map(
    ordered(clips.filter((c) => c.layerId === "parent")).map((parent) => [
      parent.id,
      { parent, members: [parent], start: parent.start, finish: end(parent) },
    ]),
  );
  for (const c of clips) {
    const block = c.parentId && byId.get(c.parentId);
    if (!block || c.layerId === "parent") continue;
    block.members.push(c);
    block.start = Math.min(block.start, c.start);
    block.finish = Math.max(block.finish, end(c));
  }
  return [...byId.values()];
}

export function shotColumns(clips: Clip[]) {
  return shotBlocks(clips).map(({ parent, start, finish }) => ({
    ...parent,
    start,
    length: frame(finish - start),
  }));
}

function shiftBlock(p: Project, block: Block, start: number, author?: string) {
  const delta = frame(start - block.start);
  if (!delta) return;
  if (author !== undefined)
    for (const c of block.members) unlocked(p, c.layerId);
  for (const c of block.members) {
    c.start = frame(c.start + delta);
    if (author !== undefined) touch(c, author);
  }
  block.start = start;
  block.finish = frame(block.finish + delta);
}

function ripple(p: Project, blocks: Block[], cursor: number, author?: string) {
  for (const block of blocks) {
    if (block.start < cursor) shiftBlock(p, block, cursor, author);
    cursor = block.finish;
  }
}

export function fitBlocks(p: Project, author?: string) {
  ripple(p, shotBlocks(p.clips), 0, author);
}

function emptyCell(
  name: string,
  layerId: string,
  parentId: string | null,
  start: number,
  length: number,
  author: string,
): Clip {
  return {
    id: crypto.randomUUID(),
    name,
    layerId,
    parentId,
    start,
    length,
    offset: 0,
    versions: [],
    active: "",
    edited: Date.now(),
    editor: author,
  };
}

// Grow an interval into the following items. Consume gaps first and preserve
// intentional overlaps between existing clips when adding room.
function reserveAfter<T extends { start: number; finish: number }>(
  items: T[],
  previousEnd: number,
  newEnd: number,
  shift: (item: T, delta: number) => void,
) {
  for (const item of items) {
    const delta = frame(newEnd - Math.max(previousEnd, item.start));
    if (delta <= 0) break;
    shift(item, delta);
    previousEnd = Math.max(previousEnd, item.finish);
    newEnd = Math.max(newEnd, frame(item.finish + delta));
  }
}

function planEmptyCell(
  p: Project,
  selected: Clip | undefined,
  side: "left" | "right",
  time: number,
  layer: string,
) {
  unlocked(p, layer);
  const blocks = shotBlocks(p.clips);
  const lane = track(p, layer);
  const anchor =
    selected ?? lane.findLast((c) => c.start <= time && time < end(c));
  const owner = anchor
    ? blocks.find((b) => b.parent.id === (anchor.parentId ?? anchor.id))
    : blocks.findLast((b) => b.start <= time && time < b.finish);
  const parentLane = layer === "parent";
  if (!parentLane && !owner)
    throw Error("Choose a shot on the storyboard for this cell.");
  const anchorStart = parentLane ? owner?.start : anchor?.start;
  const anchorEnd = parentLane ? owner?.finish : anchor && end(anchor);
  const point = side === "left" ? anchorStart : anchorEnd;
  const start = Math.max(0, frame(point ?? time));
  const length = Math.max(
    1 / fps,
    anchorStart !== undefined && anchorEnd !== undefined
      ? frame(anchorEnd - anchorStart)
      : owner
        ? frame(owner.finish - start)
        : 2,
  );
  const previous = lane.findLast((c) => c.start < start);
  const neighbor =
    previous?.name ?? anchor?.name ?? owner?.parent.name ?? lane[0]?.name;
  const moves = new Map<Clip, number>();
  function move(c: Clip, delta: number) {
    unlocked(p, c.layerId);
    moves.set(c, frame(c.start + delta));
  }
  function moveBlock(block: Block, delta: number) {
    for (const member of block.members) move(member, delta);
  }
  const ownerIndex = owner ? blocks.indexOf(owner) : -1;
  if (parentLane) {
    const following = owner
      ? blocks.slice(ownerIndex + (side === "right" ? 1 : 0))
      : blocks.filter((b) => b.start >= start);
    reserveAfter(following, start, frame(start + length), moveBlock);
  } else if (owner) {
    const following = lane
      .filter((c) => c.parentId === owner.parent.id && c.start >= start)
      .map((clip) => ({ clip, start: clip.start, finish: end(clip) }));
    let finish = frame(start + length);
    reserveAfter(following, start, finish, (item, delta) => {
      move(item.clip, delta);
      finish = Math.max(finish, frame(item.finish + delta));
    });
    reserveAfter(blocks.slice(ownerIndex + 1), owner.finish, finish, moveBlock);
  }
  return {
    start,
    length,
    neighbor,
    parentId: parentLane ? null : (owner?.parent.id ?? null),
    moves,
  };
}

export function insertEmptyCell(
  p: Project,
  selectedClipId: string | undefined,
  side: "left" | "right",
  time: number,
  author: string,
  layerId = "parent",
) {
  const selected = p.clips.find((c) => c.id === selectedClipId);
  if (selectedClipId && !selected)
    throw Error("The selected clip is unavailable.");
  const layer = selected?.layerId ?? layerId;
  const { start, length, neighbor, parentId, moves } = planEmptyCell(
    p,
    selected,
    side,
    time,
    layer,
  );
  const cell = emptyCell(
    nextShotName(p, neighbor),
    layer,
    parentId,
    start,
    length,
    author,
  );
  for (const [c, at] of moves) {
    c.start = at;
    touch(c, author);
  }
  p.clips.push(cell);
  p.shots[cell.name] = {};
  return cell;
}

// Reserve room on one lane inside a shot. Its other layers keep their local offsets.
export function makeRoom(
  p: Project,
  layer: string,
  start: number,
  length: number,
  author: string,
  parentId?: string,
  ignoreId?: string,
) {
  if (layer === "parent") {
    const blocks = shotBlocks(p.clips).filter((b) => b.finish > start);
    ripple(p, blocks, frame(start + length), author);
    return;
  }
  let cursor = frame(start + length);
  for (const c of track(p, layer)) {
    if (c.parentId !== parentId || c.id === ignoreId || end(c) <= start)
      continue;
    if (c.start >= cursor) break;
    unlocked(p, layer);
    c.start = cursor;
    touch(c, author);
    cursor = end(c);
  }
}

export function checkTracks(p:Project){
  const ids=new Set(p.layers.map(l=>l.id))
  for(const c of p.clips)if(!ids.has(c.layerId)||!Number.isFinite(c.start)||!(c.length>0))throw Error("Invalid clip or missing track.")
  // Tracks may overlap in time. Timeline 1 is packed at commit.
  p.allowOverlap=true
}

export function commandReason(
  cmd: Command,
  p: Project,
  ids: string[],
  time: number,
  canUndo: boolean,
  canRedo: boolean,
  layerId?: string,
) {
  if (cmd === "undo") return canUndo ? "" : "No earlier edit to undo.";
  if (cmd === "redo") return canRedo ? "" : "No edit to redo.";
  if (cmd === "snap") return "";
  if (cmd === "swap-left" || cmd === "swap-right")
    return planNeighborSwap(p, ids, cmd).reason;
  const selected = p.clips.filter((c) => ids.includes(c.id));
  if (cmd === "add-left" || cmd === "add-right") {
    if (selected.length > 1) return "Choose one clip or layer for insertion.";
    try {
      planEmptyCell(
        p,
        selected[0],
        cmd === "add-left" ? "left" : "right",
        time,
        selected[0]?.layerId ?? layerId ?? "parent",
      );
      return "";
    } catch (error) {
      return error instanceof Error
        ? error.message
        : "Choose a cell for insertion.";
    }
  }
  if (!selected.length) return "Select a clip first.";
  const single = ["split", "trim-left", "trim-right", "slip"].includes(cmd);
  if (single && selected.length !== 1) return "Select exactly one clip.";
  const affected =
    cmd === "delete"
      ? [
          ...selected,
          ...p.clips.filter((c) => c.parentId && ids.includes(c.parentId)),
        ]
      : selected;
  const locked = p.layers.find(
    (l) =>
      l.locked &&
      (affected.some((c) => c.layerId === l.id) ||
        (cmd === "split" && l.id === "parent")),
  );
  if (locked) return `Unlock ${locked.name} to make this edit.`;
  const c = selected[0];
  if (single && !active(c) && (c.versions.length > 0 || cmd === "slip"))
    return "The active version is unavailable.";
  if (cmd === "slip")
    return maxSlipFrames(c) > 0
      ? ""
      : "Slip needs source footage longer than the clip.";
  if (single) {
    const cut = frame(time);
    if (cut <= c.start || cut >= end(c))
      return "Place the playhead inside the selected clip.";
    if (
      cmd !== "trim-right" &&
      active(c) &&
      frame(c.offset+(cut-c.start)*(c.speed??1)) >= (active(c)?.duration ?? 0)
    )
      return "Place the playhead within this version’s source footage.";
  }
  return "";
}
export function canCommand(
  cmd: Command,
  project: Project,
  selected: string[],
  time: number,
  canUndo: boolean,
  canRedo: boolean,
  layerId?: string,
) {
  return !commandReason(
    cmd,
    project,
    selected,
    time,
    canUndo,
    canRedo,
    layerId,
  );
}

function bindSplitVersions(right:Clip){
  const splitIds = new Map<string,string>();
  if(process.env.KHP_AUTH) {
    // Bind the same protected media to fresh take IDs on the right.
    // Both halves can then acquire independent versions and decisions.
    for(const version of right.versions){
      const previous=version.id;
      version.splitFrom=previous;
      version.id=crypto.randomUUID();
      splitIds.set(previous,version.id);
    }
    right.active=splitIds.get(right.active)??right.active;
    if(right.soundId)right.soundId=splitIds.get(right.soundId)??right.soundId;
  }
  return splitIds;
}

export function editRange(
  p: Project,
  id: string,
  cmd: "split" | "trim-left" | "trim-right",
  time: number,
  author: string,
) {
  const reason = commandReason(cmd, p, [id], time, false, false);
  if (reason) throw Error(reason);
  const c = p.clips.find((c) => c.id === id);
  if (!c) throw Error("The selected clip is unavailable.");
  const cut = frame(time);
  const left = frame(cut - c.start);
  const right = frame(c.length - left);
  const offset = c.versions.length ? frame(c.offset + left*(c.speed??1)) : 0;
  if (cmd === "split") {
    const name = splitShotName(p,c.name,c.id);
    const next = {
      ...structuredClone(c),
      id: crypto.randomUUID(),
      name,
      start: cut,
      length: right,
      offset,
    };
    const splitIds=bindSplitVersions(next);
    if (c.parentId) {
      const parent = emptyCell(name, "parent", null, cut, right, author);
      next.parentId = parent.id;
      p.clips.push(parent);
    }
    p.shots[name] = {};
    touch(next, author);
    // Keep both halves below any clip that was already stacked above the original.
    if (p.allowOverlap) p.clips.splice(p.clips.indexOf(c) + 1, 0, next);
    else p.clips.push(next);
    copyClipSpec(p, c.id, next.id);
    for (const f of p.feedback)
      if (f.clipId === c.id && f.sourceTime >= offset){
        f.clipId = next.id;
        f.versionId=splitIds.get(f.versionId)??f.versionId;
      }
  }
  if (cmd === "trim-left")
    Object.assign(c, { start: cut, length: right, offset });
  else c.length = left;
  touch(c, author);
  if (cmd === "split") {
    // Splitting one lane keeps all other media and source-time anchors in place.
    const blocks = shotBlocks(p.clips);
    if (blocks.some((b, i) => i > 0 && b.start < blocks[i - 1].finish))
      p.allowOverlap = true;
  }
}

export function deleteClips(p: Project, ids: string[]) {
  const removed = p.clips.filter(
    (c) => ids.includes(c.id) || (c.parentId && ids.includes(c.parentId)),
  );
  if (!removed.length) throw Error("Select a clip first.");
  for (const c of removed) unlocked(p, c.layerId);
  const removedIds = new Set(removed.map((c) => c.id));
  p.feedback = p.feedback.filter((f) => !removedIds.has(f.clipId));
  p.clips = p.clips.filter((c) => !removed.includes(c));
}

/** Cut a placement (including an empty gap) while retaining source frames and note anchors. */
export function splitIntervalClip(
  p: Project,
  clipId: string,
  time: number,
  author: string,
  linked = false,
): Clip | undefined {
  const clip = p.clips.find((item) => item.id === clipId);
  const cut = frame(time);
  if (!clip || cut <= clip.start || cut >= end(clip)) return undefined;
  unlocked(p, clip.layerId);
  const children =
    linked && clip.layerId === "parent"
      ? p.clips.filter((item) => item.parentId === clip.id)
      : [];
  for (const child of children)
    if (end(child) > cut) unlocked(p, child.layerId);
  const delta = frame(cut - clip.start);
  const right: Clip = {
    ...structuredClone(clip),
    id: crypto.randomUUID(),
    name: splitShotName(p, clip.name),
    start: cut,
    length: frame(clip.length - delta),
    offset: clip.versions.length ? frame(clip.offset + delta*(clip.speed??1)) : 0,
    editor: author,
    edited: Date.now(),
  };
  const splitIds=bindSplitVersions(right);
  clip.length = delta;
  touch(clip, author);
  p.clips.splice(p.clips.indexOf(clip) + 1, 0, right);
  p.shots[right.name] = { ...(p.shots[clip.name] ?? {}) };
  if (p.shotDetails?.[clip.id])
    p.shotDetails[right.id] = { ...p.shotDetails[clip.id] };
  copyClipSpec(p, clip.id, right.id);
  const activePlacement = active(clip)?.originalPlacement?.offset ?? 0;
  for (const note of p.feedback) {
    if (note.clipId !== clip.id) continue;
    const versionPlacement =
      clip.versions.find((version) => version.id === note.versionId)
        ?.originalPlacement?.offset ?? activePlacement;
    if (note.sourceTime - (versionPlacement - activePlacement) >= right.offset){
      note.clipId = right.id;
      note.versionId=splitIds.get(note.versionId)??note.versionId;
    }
  }
  for (const child of children) {
    if (child.start >= cut) child.parentId = right.id;
    else if (end(child) > cut) {
      const next = splitIntervalClip(p, child.id, cut, author);
      if (next) next.parentId = right.id;
    }
  }
  return right;
}

/** Remove only material covered on a lane. Upper media linked to a cut shot follows its surviving segments. */
export function overwriteInterval(
  p: Project,
  layerId: string,
  from: number,
  to: number,
  author: string,
  ignore: ReadonlySet<string> = new Set(),
) {
  const start = frame(from),
    finish = frame(to);
  if (finish <= start) return;
  const affected = p.clips.filter(
    (clip) =>
      clip.layerId === layerId &&
      !ignore.has(clip.id) &&
      clip.start < finish &&
      end(clip) > start,
  );
  for (const clip of affected) {
    unlocked(p, clip.layerId);
    if (layerId === "parent")
      for (const child of p.clips.filter((item) => item.parentId === clip.id))
        unlocked(p, child.layerId);
  }
  for (const original of affected) {
    splitIntervalClip(p, original.id, finish, author, layerId === "parent");
    const covered =
      splitIntervalClip(p, original.id, start, author, layerId === "parent") ??
      original;
    for (const child of p.clips.filter(
      (item) => item.parentId === covered.id,
    )) {
      splitIntervalClip(p, child.id, finish, author);
      splitIntervalClip(p, child.id, start, author);
    }
    const children = p.clips.filter((item) => item.parentId === covered.id);
    // A legacy child can extend beyond its storyboard anchor. Keep that media in a blank anchor.
    const outside = children.filter(
      (child) => child.start >= finish || end(child) <= start,
    );
    for (const child of outside) {
      const anchor = emptyCell(
        nextShotName(p, child.name),
        "parent",
        null,
        child.start,
        child.length,
        author,
      );
      p.clips.push(anchor);
      p.shots[anchor.name] = {};
      child.parentId = anchor.id;
    }
    deleteClips(p, [covered.id]);
  }
}

/** Split at the playhead and shift the right side by the exact inserted duration. */
export function rippleInsertInterval(
  p: Project,
  layerId: string,
  time: number,
  length: number,
  author: string,
) {
  const at = frame(time),
    amount = frame(length);
  unlocked(p, layerId);
  const primary = layerId === "parent";
  const crossing = p.clips.filter(
    (clip) => clip.layerId === layerId && clip.start < at && end(clip) > at,
  );
  for (const clip of crossing)
    splitIntervalClip(p, clip.id, at, author, primary);
  const parents = new Set(
    p.clips
      .filter((clip) => clip.layerId === "parent" && clip.start >= at)
      .map((clip) => clip.id),
  );
  const shifted = p.clips.filter((clip) =>
    primary
      ? clip.layerId === "parent"
        ? parents.has(clip.id)
        : parents.has(clip.parentId ?? "")
      : clip.layerId === layerId && clip.start >= at,
  );
  for (const clip of shifted) unlocked(p, clip.layerId);
  for (const clip of shifted) {
    clip.start = frame(clip.start + amount);
    touch(clip, author);
  }
  // Upper-lane inserts remain independent; their longer block may overlap the next storyboard placement.
  if (!primary) p.allowOverlap = true;
}

export function insertGapAt(
  p: Project,
  time: number,
  length: number,
  author: string,
  layerId = "parent",
) {
  const draft = timelineDraft(p);
  const start = Math.max(0, frame(time));
  const duration = Math.max(1 / fps, frame(length));
  const parentId =
    layerId === "parent"
      ? null
      : shotBlocks(draft.clips).findLast(
          (block) => block.start <= start && start < block.finish,
        )?.parent.id;
  if (layerId !== "parent" && !parentId && !draft.layers.find(l=>l.id===layerId)?.independent)
    throw Error("Choose a shot before adding an upper-layer gap.");
  rippleInsertInterval(draft, layerId, start, duration, author);
  const cell = emptyCell(
    nextShotName(draft),
    layerId,
    draft.layers.find(l=>l.id===layerId)?.independent?null:parentId ?? null,
    start,
    duration,
    author,
  );
  draft.clips.push(cell);
  draft.shots[cell.name] = {};
  checkTracks(draft);
  commitTimelineDraft(p, draft);
  return cell;
}

export function closeTimelineGap(
  p: Project,
  layerId: string,
  from: number,
  to: number,
  author: string,
) {
  return resizeEmptyGap(p,layerId,from,to,0,author);
}
export function resizeEmptyGap(p:Project,layerId:string,from:number,to:number,length:number,author:string){
  const draft = timelineDraft(p);
  const start = frame(from),
    finish = frame(to),
    distance = frame(finish-start-Math.max(0,frame(length)));
  if(!distance||finish<=start)return;
  unlocked(draft, layerId);
  if (
    draft.clips.some(
      (clip) =>
        clip.layerId === layerId && clip.start < finish && end(clip) > start,
    )
  )
    throw Error("This area is no longer an empty gap.");
  const owners = new Set(
    draft.clips
      .filter((clip) => clip.layerId === "parent" && clip.start >= finish)
      .map((clip) => clip.id),
  );
  const moved = draft.clips.filter((clip) =>
    layerId === "parent"
      ? owners.has(clip.parentId ?? clip.id)
      : clip.layerId === layerId && clip.start >= finish,
  );
  for (const clip of moved) unlocked(draft, clip.layerId);
  for (const clip of moved) {
    clip.start = frame(clip.start - distance);
    touch(clip, author);
  }
  checkTracks(draft);
  commitTimelineDraft(p, draft);
}

/** Editing transactions also copy notes/settings because a split can move notes and copy specs. */
export function timelineDraft(project: Project): Project {
  return {
    ...project,
    layers: project.layers.map((layer) => ({ ...layer })),
    clips: project.clips.map((clip) => ({ ...clip })),
    feedback: project.feedback.map((note) => ({ ...note })),
    shots: { ...project.shots },
    ...(project.shotDetails ? { shotDetails: { ...project.shotDetails } } : {}),
    ...(project.workspaceSettings
      ? { workspaceSettings: { ...project.workspaceSettings } }
      : {}),
  };
}
export function commitTimelineDraft(project: Project, draft: Project) {
  project.layers = draft.layers;
  project.clips = draft.clips;
  project.feedback = draft.feedback;
  project.shots = draft.shots;
  project.allowOverlap = draft.allowOverlap;
  if (draft.shotDetails) project.shotDetails = draft.shotDetails;
  if (draft.workspaceSettings)
    project.workspaceSettings = draft.workspaceSettings;
}
export function maxSlipFrames(clip: Clip) {
  return Math.max(
    0,
    Math.floor(((active(clip)?.duration ?? 0) - clip.length) * fps + 1e-7),
  );
}

export function slip(p: Project, id: string, start: number, author: string) {
  const c = p.clips.find((c) => c.id === id);
  if (!c) throw Error("Select a clip first.");
  unlocked(p, c.layerId);
  const max = maxSlipFrames(c) / fps;
  if (
    max <= 0 ||
    !Number.isFinite(start) ||
    frame(start) < 0 ||
    frame(start) > max
  )
    throw Error("The source interval must fit within the original footage.");
  c.offset = frame(start);
  touch(c, author);
}

export function snapAll(p: Project, ids: string[], author: string) {
  const selected = new Set(
    p.clips.filter((c) => ids.includes(c.id)).map((c) => c.parentId ?? c.id),
  );
  let cursor: number | undefined;
  let changed = false;
  for (const block of shotBlocks(p.clips)) {
    if (!selected.has(block.parent.id)) {
      cursor = undefined;
      continue;
    }
    if (cursor !== undefined && cursor < block.start) {
      shiftBlock(p, block, cursor, author);
      changed = true;
    }
    cursor = block.finish;
  }
  if (!changed) throw Error("The selected shots have no gaps to close.");
  checkTracks(p);
}

function blockOrderMoves(original: Block[], proposed: Block[]) {
  const moves: { block: Block; start: number }[] = [];
  let cursor = 0;
  for (const [index, block] of proposed.entries()) {
    const start = Math.max(original[index].start, cursor);
    if (start !== block.start) moves.push({ block, start });
    cursor = frame(start + (block.finish - block.start));
  }
  return moves;
}

function applyBlockOrder(
  p: Project,
  original: Block[],
  proposed: Block[],
  author: string,
) {
  for (const { block, start } of blockOrderMoves(original, proposed))
    shiftBlock(p, block, start, author);
}

type SwapDirection = "swap-left" | "swap-right";

function neighborSwapMoves(blocks: Block[], shots: Set<string>, left: boolean) {
  const moves: { block: Block; start: number }[] = [];
  for (let first = 0; first < blocks.length; first++) {
    if (!shots.has(blocks[first].parent.id)) continue;
    let last = first;
    while (last + 1 < blocks.length && shots.has(blocks[last + 1].parent.id))
      last++;
    const neighborIndex = left ? first - 1 : last + 1;
    const neighbor = blocks[neighborIndex];
    if (neighbor) {
      if (shots.size === 1) {
        // A single shot uses the same placement and ripple as a drag-to-swap.
        const order = [...blocks];
        [order[first], order[neighborIndex]] = [neighbor, blocks[first]];
        return blockOrderMoves(blocks, order);
      }
      // Exchange the two spans, retaining the gap between them and all gaps inside the selection.
      const start = blocks[first].start;
      const finish = blocks[last].finish;
      const delta = left ? neighbor.start - start : neighbor.finish - finish;
      moves.push({
        block: neighbor,
        start: left
          ? frame(finish - (neighbor.finish - neighbor.start))
          : start,
      });
      for (const block of blocks.slice(first, last + 1))
        moves.push({ block, start: frame(block.start + delta) });
    }
    first = last;
  }
  return moves;
}

function planNeighborSwap(p: Project, ids: string[], direction: SwapDirection) {
  const selected = new Set(ids);
  const shots = new Set(
    p.clips.filter((c) => selected.has(c.id)).map((c) => c.parentId ?? c.id),
  );
  if (!shots.size) return { reason: "Select a shot to swap.", moves: [] };
  const left = direction === "swap-left";
  const moves = neighborSwapMoves(shotBlocks(p.clips), shots, left);
  if (!moves.length)
    return {
      reason: `No neighboring shot to the ${left ? "left" : "right"}.`,
      moves,
    };
  const locked = p.layers.find(
    (l) =>
      l.locked &&
      moves.some(({ block }) => block.members.some((c) => c.layerId === l.id)),
  );
  return {
    reason: locked ? `Unlock ${locked.name} to swap these shots.` : "",
    moves,
  };
}

export function swapWithNeighbor(
  p: Project,
  ids: string[],
  direction: SwapDirection,
  author: string,
) {
  const { reason, moves } = planNeighborSwap(p, ids, direction);
  if (reason) throw Error(reason);
  for (const { block, start } of moves) shiftBlock(p, block, start, author);
  checkTracks(p);
}

export function rearrange(p: Project, ids: string[], author: string) {
  const blocks = shotBlocks(p.clips);
  const selected = new Set(ids);
  const chosen = blocks.filter((b) =>
    b.members.some((c) => selected.has(c.id)),
  );
  if (!chosen.length) throw Error("Select a shot or a child to rearrange.");
  const remaining = blocks.filter((b) => !chosen.includes(b));
  const originalIndex = new Map(blocks.map((b, i) => [b, i]));
  const compare = (a: Block, b: Block) =>
    a.parent.name.localeCompare(b.parent.name, "en", { numeric: true }) ||
    (originalIndex.get(a) ?? 0) - (originalIndex.get(b) ?? 0);
  for (const block of chosen.sort(compare)) {
    const next = remaining.findIndex((other) => compare(other, block) > 0);
    remaining.splice(next < 0 ? remaining.length : next, 0, block);
  }
  if (remaining.every((b, i) => b === blocks[i]))
    throw Error("The selected shots are already in filename order.");
  applyBlockOrder(p, blocks, remaining, author);
  checkTracks(p);
}

// Reserve the selected intervals first. A noncontiguous selection can still have
// room for an unselected shot between two of its members at the destination.
function placeSelection(
  p: Project,
  moving: Block[],
  others: Block[],
  start: number,
  author: string,
  insert: boolean,
  swap?: Block,
) {
  const first = moving[0].start;
  if (swap && first < swap.start)
    start = Math.max(start, frame(first + swap.finish - swap.start));
  const delta = frame(start - first);
  const positions = new Map<Block, number>(
    moving.map((b) => [b, frame(b.start + delta)]),
  );
  // Edge insertion puts the entire selection on the indicated side of the target.
  const reservations = insert
    ? [{ start: first, finish: moving[moving.length - 1].finish }]
    : moving;
  const requested = (b: Block) => (b === swap ? first : b.start);
  let cursor = 0,
    reserved = 0;
  for (const block of others.sort((a, b) => requested(a) - requested(b))) {
    let at = Math.max(requested(block), cursor);
    const length = frame(block.finish - block.start);
    while (reserved < reservations.length) {
      const occupied = reservations[reserved];
      if (frame(at + length) <= frame(occupied.start + delta)) break;
      at = Math.max(at, frame(occupied.finish + delta));
      reserved++;
    }
    positions.set(block, at);
    cursor = frame(at + length);
  }
  for (const [block, at] of positions) {
    if (at !== block.start)
      for (const member of block.members) unlocked(p, member.layerId);
  }
  for (const [block, at] of positions) shiftBlock(p, block, at, author);
}

function moveSelectedLayers(
  p: Project,
  selected: Set<string>,
  lead: Clip,
  layer: string,
  target: Clip | undefined,
  author: string,
) {
  if (lead.layerId === layer) return;
  const rows = p.layers.map((l) => l.id);
  const delta = rows.indexOf(layer) - rows.indexOf(lead.layerId);
  const moves = new Map<Clip, string>();
  for (const c of p.clips) {
    if (!selected.has(c.id) || c.layerId === "parent") continue;
    const next = rows[rows.indexOf(c.layerId) + delta];
    if (!next || next === "parent")
      throw Error("Choose a destination with room for all selected layers.");
    unlocked(p, c.layerId);
    unlocked(p, next);
    moves.set(c, next);
  }
  if (target) moves.set(target, lead.layerId);
  // A swap can exchange shot positions even if another sibling occupies the desired lane.
  if (
    target &&
    [...moves].some(([c, next]) =>
      p.clips.some(
        (other) =>
          other !== c &&
          (moves.get(other) ?? other.layerId) === next &&
          other.start < end(c) &&
          end(other) > c.start,
      ),
    )
  )
    return;
  for (const [c, next] of moves) {
    c.layerId = next;
    touch(c, author);
  }
}

export type ClipDrag = {
  id: string;
  ids: string[];
  shots: Set<string>;
  offset: number;
};

export function clipDragTarget(
  clips: Clip[],
  columns: Clip[],
  drag: ClipDrag,
  layerId: string,
  pointer: number,
  scale: number,
  snap: boolean,
): DropTarget | null {
  let time = Math.max(0, frame(pointer - drag.offset));
  if (!snap) return { kind: "cell", layerId, time };
  const source = clips.find((c) => c.id === drag.id);
  if (!source) return null;
  const grab = source.start + drag.offset;
  const hits = clips.filter((c) => {
    if (c.layerId !== layerId || c.id === source.id) return false;
    if (
      drag.shots.has(c.parentId ?? c.id) &&
      (drag.ids.length > 1 || c.layerId === source.layerId)
    )
      return false;
    return pointer >= c.start && pointer <= end(c);
  });
  // At a shared boundary, target the card traversed from the original grab.
  // Inside overlapping cards, the last one is the visibly topmost card.
  const target =
    hits.findLast((c) => (grab < pointer ? end(c) : c.start) === pointer) ??
    hits.at(-1);
  if (target) {
    const distance =
      grab <= target.start + target.length / 2
        ? end(target) - pointer
        : pointer - target.start;
    if (distance * scale > Math.min(17, target.length * scale * 0.22))
      return null;
    return { kind: "version", layerId, time: target.start, clipId: target.id };
  }
  if (layerId !== "parent") {
    const boundaries = columns.flatMap((c) => [c.start, end(c)]);
    const nearest = boundaries.sort(
      (a, b) => Math.abs(time - a) - Math.abs(time - b),
    )[0];
    if (nearest !== undefined && Math.abs(nearest - time) * scale <= 16)
      time = nearest;
  }
  return { kind: "cell", layerId, time };
}

export function moveClip(
  p: Project,
  id: string,
  target: DropTarget,
  author: string,
  selection: readonly string[] = [id],
  snap = true,
) {
  const c = p.clips.find((c) => c.id === id);
  if (!c) throw Error("The dragged clip is unavailable.");
  const selected = new Set([...selection, id]);
  const blocks = shotBlocks(p.clips);
  const moving = blocks.filter((block) =>
    block.members.some((member) => selected.has(member.id)),
  );
  if (!moving.length) throw Error("The source shot is unavailable.");
  for (const member of p.clips)
    if (selected.has(member.id)) unlocked(p, member.layerId);
  const other = p.clips.find((o) => o.id === target.clipId);
  const dest = blocks.find(
    (b) => b.parent.id === (other?.parentId ?? other?.id ?? target.parentId),
  );
  const swapping = target.kind === "version";
  if (swapping && (!other || !dest)) throw Error("Choose a clip to swap with.");
  const sameShot = dest && moving.includes(dest);
  if (
    snap &&
    other &&
    sameShot &&
    !(swapping && selected.size === 1 && c.layerId !== other.layerId)
  )
    throw Error("Choose a shot outside the selection.");
  if (
    (target.layerId === "parent" && target.kind !== "new-layer") !==
    (c.layerId === "parent")
  )
    throw Error(
      "Keep parent clips on the parent layer and children on upper layers.",
    );
  let layer = target.layerId;
  if (target.kind === "new-layer") {
    const index = p.layers.findIndex((l) => l.id === layer);
    if (index < 0) throw Error("The destination layer is unavailable.");
    layer = crypto.randomUUID();
    p.layers.splice(index + 1, 0, {
      id: layer,
      name: "new layer",
      visible: true,
      locked: false,
    });
  }
  unlocked(p, layer);
  if (!snap) {
    const movingShots = new Set(moving.map((block) => block.parent.id));
    const members = p.clips.filter((clip) =>
      movingShots.has(clip.parentId ?? clip.id),
    );
    const delta = Math.max(
      frame(target.time - c.start),
      -Math.min(...members.map((clip) => clip.start)),
    );
    for (const clip of members) unlocked(p, clip.layerId);
    moveSelectedLayers(p, selected, c, layer, undefined, author);
    for (const clip of members) {
      clip.start = frame(clip.start + delta);
      touch(clip, author);
    }
    // Array order is also the paint order used by the player and exporter.
    const lifted = new Set(members);
    p.clips = [
      ...p.clips.filter((clip) => !lifted.has(clip)),
      ...members.filter((clip) => clip !== c),
      c,
    ];
    p.allowOverlap = true;
    checkTracks(p);
    return;
  }
  const first = moving[0];
  if (swapping && dest && moving.length === 1) {
    const proposed = [...blocks];
    proposed[blocks.indexOf(first)] = dest;
    proposed[blocks.indexOf(dest)] = first;
    applyBlockOrder(p, blocks, proposed, author);
  } else {
    const others = blocks.filter((b) => !moving.includes(b));
    let at = Math.max(0, frame(target.time - (c.start - first.start)));
    if (dest && (swapping || target.kind === "insert")) {
      at = target.side === "right" ? dest.finish : dest.start;
    } else {
      const inside = others.find((b) => b.start < at && at < b.finish);
      if (inside)
        at =
          at - inside.start < inside.finish - at ? inside.start : inside.finish;
    }
    placeSelection(
      p,
      moving,
      others,
      at,
      author,
      target.kind === "insert",
      swapping ? dest : undefined,
    );
  }
  moveSelectedLayers(
    p,
    selected,
    c,
    layer,
    swapping ? other : undefined,
    author,
  );
  checkTracks(p);
}

// Older projects allowed detached children and overlapping shots. Repair the loaded
// copy, retaining clip IDs, source ranges, versions, pins and existing checkpoints.
export function normalizeShotBlocks(p: Project) {
  p.allowOverlap=true
  for(const l of p.layers)if(l.id!=="parent")l.independent=true
  for(const c of p.clips)if(c.layerId!=="parent")c.parentId=null
  let parents = track(p, "parent");
  if (!parents.length && p.clips.some(c=>!p.layers.find(l=>l.id===c.layerId)?.independent)) {
    const first = p.layers.find((l) => !l.independent && p.clips.some((c) => c.layerId === l.id));
    for (const c of p.clips.filter((c) => c.layerId === first?.id)) {
      c.layerId = "parent";
      c.parentId = null;
    }
    parents = track(p, "parent");
  }
  for (const c of p.clips) {
    if (
      c.layerId === "parent" ||
      p.layers.find(l=>l.id===c.layerId)?.independent || parents.some((parent) => parent.id === c.parentId)
    )
      continue;
    const parent =
      parents.find((p) => p.start <= c.start && c.start < end(p)) ??
      parents.find((p) => p.name === c.name) ??
      parents.reduce((best, p) =>
        Math.abs(p.start - c.start) < Math.abs(best.start - c.start) ? p : best,
      );
    c.parentId = parent.id;
    if (c.start < parent.start || c.start >= end(parent))
      c.start = parent.start;
  }
  if (p.allowOverlap) return;
  for (const b of shotBlocks(p.clips)) {
    const lanes = new Map<string, number>();
    for (const c of ordered(b.members)) {
      c.start = Math.max(c.start, lanes.get(c.layerId) ?? 0);
      lanes.set(c.layerId, end(c));
    }
  }
  fitBlocks(p);
}

// Move a free-placement hole as an insert, preserving the source intervals.
export function moveGap(p:Project,layerId:string,from:number,to:number,destination:number,author:string){
 const draft=timelineDraft(p),length=frame(to-from);
 if(length<=0||!Number.isFinite(destination)||destination>=from&&destination<=to)return;
 closeTimelineGap(draft,layerId,from,to,author);
 const at=Math.max(0,frame(destination>to?destination-length:destination));
 if(draft.clips.some(c=>c.layerId===layerId&&c.start>=at)){
   rippleInsertInterval(draft,layerId,at,length,author);
 }else{
   const gap=insertGapAt(draft,at,length,author,layerId);
   gap.spacer=true;
 }
 checkTracks(draft);commitTimelineDraft(p,draft);
}
