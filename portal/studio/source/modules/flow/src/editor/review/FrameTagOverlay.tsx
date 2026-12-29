import { type CSSProperties, useLayoutEffect, useMemo, useRef } from "react";
import {
  bakedAnnotationBase,
  feedbackFrameTags,
  unconfirmedFrameTags,
} from "../project/frameFeedback";
import type { Clip, Feedback, Project } from "../project/types";
import { paintFrameTag } from "./paintFrameTag";
import { onFeedbackFrame, useMediaUrl } from "./reviewCommon";

export default function FrameTagOverlay({
  project,
  pending,
  clip,
  time,
  focusedId,
  width,
  height,
  style,
}: {
  project: Project;
  pending: Feedback[];
  clip: Clip;
  time: number;
  focusedId?: string;
  width: number;
  height: number;
  style: CSSProperties;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const items = useMemo(
    () =>
      project.feedback.filter(
        (item) =>
          item.image &&
          item.status !== "draft" &&
          onFeedbackFrame(item, clip, time),
      ),
    [project.feedback, clip, time],
  );
  const tags = useMemo(
    () => [
      ...items.flatMap(feedbackFrameTags),
      ...unconfirmedFrameTags(
        items,
        pending.filter((item) => onFeedbackFrame(item, clip, time)),
      ),
    ],
    [items, pending, clip, time],
  );
  const legacy = useMemo(() => {
    const stamped = items.filter((item) => bakedAnnotationBase(item, project));
    const item =
      stamped.find((item) => item.id === focusedId) ?? stamped.at(-1);
    return item && bakedAnnotationBase(item, project);
  }, [items, project, focusedId]);
  const snapshot = useMediaUrl(legacy);
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    for (const tag of tags) paintFrameTag(ctx, tag);
  }, [tags, width, height]);
  return (
    <>
      {snapshot && (
        // biome-ignore lint/performance/noImgElement: The saved review frame is a local blob.
        <img
          className="rv-frame-tags"
          style={style}
          src={snapshot}
          alt="Tagged feedback frame"
        />
      )}
      {!!tags.length && (
        <canvas
          className="rv-frame-tags"
          ref={canvas}
          width={width}
          height={height}
          style={style}
          role="img"
          aria-label={`Frame tags: ${tags.map((t) => t.label).join(", ")}`}
        />
      )}
    </>
  );
}
