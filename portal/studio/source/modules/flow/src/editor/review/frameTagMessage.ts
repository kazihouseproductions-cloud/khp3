import type { FrameTag } from "../project/types";

export function frameTagMessage(
  text: string,
  previous: readonly FrameTag[],
  next: readonly FrameTag[],
) {
  const labels = (tags: readonly FrameTag[]) => [
    ...new Set(tags.map((tag) => tag.label.trim()).filter(Boolean)),
  ];
  const oldLabels = labels(previous);
  const newLabels = labels(next);
  const oldSummary = oldLabels.join(", ");
  const existing = text.trim();
  // Generated tag summaries can be replaced; the reviewer's own prose is preserved.
  if (
    !existing ||
    existing === oldSummary ||
    (oldLabels.length && existing === oldLabels[0])
  )
    return newLabels.join(", ");
  const additions = newLabels.filter((label) => !oldLabels.includes(label));
  return additions.length ? `${existing}, ${additions.join(", ")}` : existing;
}
