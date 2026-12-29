import type { Clip, Feedback, Project } from "./types";

export function feedbackFrameTags(item: Feedback) {
  return item.frameTags ?? (item.frameTag ? [item.frameTag] : []);
}

export function unconfirmedFrameTags(saved: Feedback[], pending: Feedback[]) {
  const savedIds = new Set(
    saved.flatMap(feedbackFrameTags).map((tag) => tag.id),
  );
  return pending
    .flatMap(feedbackFrameTags)
    .filter((tag) => !savedIds.has(tag.id));
}

export function pendingAnnotationPins(project: Project, pending: Feedback[]) {
  const pins: Feedback[] = [];
  for (const mark of pending) {
    const clip = { id: mark.clipId, active: mark.versionId };
    const isOwn = (item: Feedback) =>
      item.authorId
        ? item.authorId === mark.authorId
        : item.author === mark.author;
    if (
      !findFrameAnnotation(project, clip, mark.sourceTime, isOwn) &&
      !findFrameAnnotation(
        { ...project, feedback: pins },
        clip,
        mark.sourceTime,
        isOwn,
      )
    )
      pins.push(mark);
  }
  return pins;
}

// Older wand posts have only a flattened PNG and an activity entry.
export function bakedAnnotationBase(item: Feedback, project: Project) {
  if (item.hasBakedAnnotations) return item.frameImage;
  if (!item.image || feedbackFrameTags(item).length || item.strokes?.length)
    return;
  if (
    item.kind === "drawing" ||
    (item.kind === "text" &&
      project.activity.some(
        (a) =>
          a.feedbackId === item.id &&
          a.action === "Feedback posted" &&
          a.message.startsWith("Placed "),
      ))
  )
    return item.image;
}

export function sameSourceFrame(a: number, b: number) {
  return Math.round(a * 24) === Math.round(b * 24);
}

export function findFrameAnnotation(
  project: Project,
  clip: Pick<Clip, "id" | "active">,
  sourceTime: number,
  isOwn: (item: Feedback) => boolean,
) {
  return project.feedback.findLast(
    (item) =>
      item.status === "pending" &&
      item.clipId === clip.id &&
      item.versionId === clip.active &&
      sameSourceFrame(item.sourceTime, sourceTime) &&
      isOwn(item) &&
      (item.kind === "drawing" ||
        feedbackFrameTags(item).length ||
        bakedAnnotationBase(item, project)),
  );
}
