import type { DropTarget, Project } from "../project/types";

export function uploadTargetForMode(
  project: Project,
  target: DropTarget,
  mode: "view" | "review" | "edit",
  editing: boolean,
): DropTarget {
  if (editing && mode === "edit") return target;
  if (
    mode === "review" &&
    target.clipId &&
    (target.kind === "version" || target.kind === "cell")
  ) {
    const clip = project.clips.find((entry) => entry.id === target.clipId);
    if (clip)
      return {
        kind: "version",
        layerId: clip.layerId,
        clipId: clip.id,
        time: clip.start,
      };
  }
  throw new Error(
    mode === "view"
      ? "Viewer is for playback. Switch to Review to upload a shot version, or Edit to add shots."
      : "The timeline is locked. Upload onto an existing shot, or switch to Edit mode to add footage.",
  );
}
