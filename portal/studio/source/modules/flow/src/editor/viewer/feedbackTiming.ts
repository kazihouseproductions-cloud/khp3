import type { Clip, Project } from "../project/types";
import { feedbackTimelineTime } from "../project/workflow.ts";

export function feedbackAtMoment(
  project: Project,
  clip: Clip | undefined,
  time: number,
  showPrevious: boolean,
  hovered?: string | null,
  windowSeconds?: number,
) {
  if (!clip && !hovered) return [];
  return project.feedback
    .filter((item) => {
      if (item.status === "draft") return false;
      if (item.id === hovered) return true;
      if (!clip) return false;
      if (
        item.clipId !== clip.id ||
        (!showPrevious && item.versionId !== clip.active)
      )
        return false;
      const point = feedbackTimelineTime(item, clip);
      return (
        time >= point - (windowSeconds ?? 0.8) &&
        time <= point + (windowSeconds ?? 3.2)
      );
    })
    .sort(
      (a, b) =>
        Number(b.id === hovered) - Number(a.id === hovered) ||
        a.sourceTime - b.sourceTime,
    )
    .slice(0, 3);
}
