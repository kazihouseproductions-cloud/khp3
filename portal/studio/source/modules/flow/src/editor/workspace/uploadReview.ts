import type { Project } from "../project/types";

/** Only the notes on the currently active version can be submitted with its replacement. */
export function feedbackForUpload(
  project: Pick<Project, "clips" | "feedback">,
  clipId?: string,
) {
  const clip = project.clips.find((entry) => entry.id === clipId);
  if (!clip) return [];
  return project.feedback
    .filter(
      (item) =>
        item.clipId === clip.id &&
        item.versionId === clip.active &&
        item.status === "pending",
    )
    .sort(
      (a, b) =>
        a.sourceTime - b.sourceTime ||
        a.created - b.created ||
        a.id.localeCompare(b.id),
    );
}

export function completedFeedbackForUpload(
  project: Pick<Project, "clips" | "feedback">,
  clipId: string | undefined,
  selected: readonly string[],
) {
  const eligible = new Set(
    feedbackForUpload(project, clipId).map((item) => item.id),
  );
  return [...new Set(selected)].filter((id) => eligible.has(id));
}
