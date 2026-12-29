import type { Feedback, Project } from "../project/types";

export type ReviewFilter = {
  feedbackStatuses: readonly string[];
  feedbackDepartment: string;
  feedbackAuthor: string;
  showPrevious: boolean;
};

export function matchesReviewFilter(
  item: Feedback,
  project: Project,
  filter: ReviewFilter,
) {
  if (item.status === "draft" || !filter.feedbackStatuses.includes(item.status))
    return false;
  if (
    filter.feedbackDepartment !== "all" &&
    (item.department || "").toLowerCase() !==
      filter.feedbackDepartment.toLowerCase()
  )
    return false;
  if (
    filter.feedbackAuthor !== "all" &&
    (item.authorId || item.author) !== filter.feedbackAuthor
  )
    return false;
  const clip = project.clips.find((clip) => clip.id === item.clipId);
  return (
    !!clip &&
    (filter.showPrevious ||
      item.versionId === clip.active ||
      (!clip.versions.length && !item.versionId))
  );
}

export function filteredReviewProject(
  project: Project,
  filter: ReviewFilter,
): Project {
  return {
    ...project,
    feedback: project.feedback.filter((item) =>
      matchesReviewFilter(item, project, filter),
    ),
  };
}

export function feedbackCanLoop(
  item: Feedback | undefined,
  statuses: readonly string[],
) {
  return !!item && item.status !== "draft" && statuses.includes(item.status);
}
