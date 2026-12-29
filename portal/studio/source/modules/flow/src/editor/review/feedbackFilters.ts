import type { Feedback, Project } from "../project/types";

export type FeedbackStatusFilter = "all" | Exclude<Feedback["status"], "draft">;

export function feedbackForView(
  project: Pick<Project, "clips" | "feedback">,
  options: {
    status: FeedbackStatusFilter;
    allShots: boolean;
    currentShotId?: string;
    showPrevious: boolean;
    previewClipId?: string;
    previewVersionId?: string;
    revealId?: string;
  },
): Feedback[] {
  const clips = new Map(project.clips.map((clip) => [clip.id, clip]));
  return project.feedback
    .filter((item) => {
      // A selected version pin must remain reachable through presentation filters.
      if (item.id === options.revealId && clips.has(item.clipId)) return true;
      if (options.status !== "all" && item.status !== options.status)
        return false;
      const clip = clips.get(item.clipId);
      if (!clip) return false;
      if (
        !options.allShots &&
        (!options.currentShotId ||
          (clip.parentId ?? clip.id) !== options.currentShotId)
      )
        return false;
      const versionId =
        clip.id === options.previewClipId && options.previewVersionId
          ? options.previewVersionId
          : clip.active;
      return options.showPrevious || item.versionId === versionId;
    })
    .sort((a, b) => b.created - a.created);
}
