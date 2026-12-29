import { type Clip, currentVersion, type Project } from "../project/types";
import { end, fps, frame, shotBlocks } from "./timelineEdits";

export type TrimRange = Pick<Clip, "start" | "length" | "offset">;
export type TrimSide = "left" | "right";

export function trimmedRange(
  project: Project,
  clip: Clip,
  side: TrimSide,
  delta: number,
): TrimRange {
  const version = currentVersion(clip);
  const finish = end(clip);
  let earliest = version ? Math.max(0, clip.start - clip.offset) : 0;
  let latest = version
    ? Math.max(
        finish,
        clip.start +
          Math.floor((version.duration - clip.offset) * fps + 1e-7) / fps,
      )
    : Infinity;
  if (
    !project.allowOverlap &&
    ((side === "left" && delta < 0) || (side === "right" && delta > 0))
  ) {
    const owner = clip.parentId ?? clip.id;
    for (const block of shotBlocks(project.clips)) {
      if (block.parent.id === owner) continue;
      if (block.finish <= clip.start)
        earliest = Math.max(earliest, block.finish);
      if (block.start >= finish) latest = Math.min(latest, block.start);
    }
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
      offset: version ? frame(clip.offset + start - clip.start) : 0,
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
