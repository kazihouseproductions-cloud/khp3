import type { Clip, Feedback, Project } from "../project/types";
import { sameSourceFrame } from "../project/frameFeedback.ts";

export function appendTextTag(
  project: Project,
  clip: Clip,
  note: Feedback,
  label: string,
): string {
  const text = label.trim();
  if (!text) throw new Error("Choose a tag to post.");
  if (note.clipId !== clip.id)
    throw new Error("This tag belongs to a different shot.");
  const match = project.feedback.findLast((item) => {
    const labels = item.tagLabels;
    const sameAuthor = note.authorId
      ? item.authorId === note.authorId
      : !item.authorId && item.author === note.author;
    return (
      item.clipId === note.clipId &&
      item.versionId === note.versionId &&
      sameSourceFrame(item.sourceTime, note.sourceTime) &&
      sameAuthor &&
      item.status === "pending" &&
      item.kind === "text" &&
      !item.image &&
      !item.audio &&
      item.assigneeId === note.assigneeId &&
      item.department === note.department &&
      !!labels?.length &&
      item.text === labels.join(", ")
    );
  });
  if (match) {
    match.tagLabels = [...new Set([...(match.tagLabels ?? []), text])];
    match.text = match.tagLabels.join(", ");
    return match.id;
  }
  project.feedback.push({ ...note, kind: "text", text, tagLabels: [text] });
  return note.id;
}
