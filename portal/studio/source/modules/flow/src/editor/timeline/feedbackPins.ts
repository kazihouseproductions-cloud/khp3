import type { Clip, Feedback } from "../project/types.ts";
import { feedbackShotTime, feedbackTimelineTime } from "../project/workflow.ts";
import { frame } from "./timelineEdits.ts";

/** The caller supplies visibility/status filters. Align every retained version to its shot. */
export function timelinePins(clips: Clip[], feedback: Feedback[]) {
  const byId = new Map(clips.map((clip) => [clip.id, clip]));
  return feedback
    .flatMap((item) => {
      const clip = byId.get(item.clipId);
      if (
        !clip ||
        (item.versionId &&
          !clip.versions.some((version) => version.id === item.versionId))
      )
        return [];
      const position = feedbackShotTime(item, clip);
      if (
        !Number.isFinite(position) ||
        position < 0 ||
        position >= frame(clip.length)
      )
        return [];
      return [{ time: frame(feedbackTimelineTime(item, clip)), item }];
    })
    .sort(
      (a, b) =>
        a.time - b.time ||
        a.item.created - b.item.created ||
        a.item.id.localeCompare(b.item.id),
    );
}
