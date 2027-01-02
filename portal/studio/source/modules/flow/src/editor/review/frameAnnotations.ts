import type { PlatformSnapshot } from "../../lib/platform";
import { png } from "../media/frameCapture";
import {
  bakedAnnotationBase,
  feedbackFrameTags,
  findFrameAnnotation,
} from "../project/frameFeedback";
import { resolveIdentity } from "../project/sharedReview";
import {
  discardMediaBatch,
  mediaUrl,
  saveReviewMediaBatch as saveMediaBatch,
} from "../project/storage";
import type {
  Clip,
  Edit,
  Feedback,
  FrameStroke,
  FrameTag,
  Project,
} from "../project/types";

import { paintFrameTag } from "./paintFrameTag";
import { withFeedbackTimecodes } from "../project/workflow";
import { brushStyle, strokeTextSize } from "./brush";
import { frameTagMessage } from "./frameTagMessage";
import type { FeedbackDefaults } from "./feedbackDefaults";

export type CapturedFrame = {
  clip: Clip;
  sourceTime: number;
  canvas: HTMLCanvasElement;
};
export type TaggedFrame = CapturedFrame & { frameTag: FrameTag };
export type DrawnFrame = CapturedFrame & { stroke: FrameStroke };
export const strokeColor = "#ff5751";
export const strokeWidthRatio = 0.005;

export function paintStrokes(
  ctx: CanvasRenderingContext2D,
  strokes: FrameStroke[],
) {
  const { width, height } = ctx.canvas;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const stroke of strokes) {
    const { points } = stroke;
    const style = brushStyle(stroke);
    if (stroke.shape === "text" && stroke.text?.trim() && points[0]) {
      ctx.save();
      ctx.fillStyle = style.color;
      ctx.font = `600 ${strokeTextSize(stroke, width)}px sans-serif`;
      ctx.textBaseline = "top";
      ctx.fillText(
        stroke.text.trim().slice(0, 240),
        points[0][0] * width,
        points[0][1] * height,
      );
      ctx.restore();
      continue;
    }
    ctx.strokeStyle = style.color;
    ctx.lineWidth = width * style.width;
    ctx.beginPath();
    points.forEach(([x, y], i) => {
      if (i === 0) ctx.moveTo(x * width, y * height);
      else ctx.lineTo(x * width, y * height);
    });
    ctx.stroke();
  }
}

export async function saveFrameAnnotation(
  frame: TaggedFrame | DrawnFrame,
  session: Pick<PlatformSnapshot, "actor" | "directory">,
  currentProject: () => Project,
  edit: Edit,
  captureRevision?: number,
  draftId?: string,
  defaults?: FeedbackDefaults,
) {
  const project = currentProject();
  const { clip, sourceTime, canvas } = frame;
  if (
    !project.clips.some(
      (item) =>
        item.id === clip.id &&
        item.versions.some((version) => version.id === clip.active),
    )
  )
    throw new Error("This clip version is no longer available.");
  const tag = "frameTag" in frame ? frame.frameTag : undefined;
  const previous = findFrameAnnotation(
    project,
    clip,
    sourceTime,
    (item) =>
      (item.authorId ?? resolveIdentity(item, session.directory)?.id) ===
        session.actor.id &&
      item.assigneeId === defaults?.assigneeId &&
      item.department === defaults?.department,
  );
  const tags = previous ? [...feedbackFrameTags(previous)] : [];
  if (tag?.id && tags.some((t) => t.id === tag.id) && previous)
    return { id: previous.id, updated: true };
  if (tag) tags.push(tag);
  const strokes = [...(previous?.strokes ?? [])];
  if ("stroke" in frame) {
    if (previous && strokes.some((s) => s.id === frame.stroke.id))
      return { id: previous.id, updated: true };
    strokes.push(frame.stroke);
  }
  const baked = previous && bakedAnnotationBase(previous, project);
  const baseId = baked || previous?.frameImage;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not paint the feedback frame.");
  let original: Blob | undefined;
  if (baseId) {
    const image = new Image();
    image.src = await mediaUrl(baseId);
    await image.decode();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  } else {
    original = await png(canvas);
  }
  for (const stamp of tags) paintFrameTag(ctx, stamp);
  paintStrokes(ctx, strokes);
  const snapshot = await png(canvas);
  const ids = await saveMediaBatch(
    original ? [snapshot, original] : [snapshot],
    AbortSignal.timeout(120000),
  );
  const id = previous?.id ?? draftId ?? crypto.randomUUID();
  try {
    edit(
      previous ? "Feedback updated" : "Feedback posted",
      tag
        ? `Placed ${tag.label} on ${clip.name}`
        : `Added a drawing on ${clip.name}`,
      (draft) => {
        if (
          !draft.clips.some(
            (c) =>
              c.id === clip.id && c.versions.some((v) => v.id === clip.active),
          )
        )
          throw new Error("This clip version is no longer available.");
        const target = draft.feedback.find((f) => f.id === id);
        if (
          previous &&
          (!target ||
            target.clipId !== clip.id ||
            target.versionId !== clip.active ||
            target.sourceTime !== previous.sourceTime ||
            target.image !== previous.image ||
            target.status !== "pending")
        )
          throw new Error(
            "The feedback changed while saving. Please add the annotation again.",
          );
        const item: Feedback =
          target ??
          withFeedbackTimecodes(
            {
              id,
              clipId: clip.id,
              versionId: clip.active,
              sourceTime,
              captureRevision,
              author: session.actor.name,
              authorId: session.actor.id,
              kind: "drawing",
              text: "",
              status: "pending",
              created: Date.now(),
              ...defaults,
            },
            clip,
          );
        if (target) Object.assign(item, withFeedbackTimecodes(item, clip));
        if (tags.length || (baked && previous?.kind === "text")) {
          item.kind = "text";
          if (tag)
            item.text = frameTagMessage(
              item.text,
              previous ? feedbackFrameTags(previous) : [],
              tags,
            );
        }
        if (
          "stroke" in frame &&
          frame.stroke.shape === "text" &&
          frame.stroke.text?.trim() &&
          !item.text
        )
          item.text = frame.stroke.text.trim().slice(0, 240);
        item.frameTags = tags;
        delete item.frameTag;
        item.strokes = strokes;
        item.image = ids[0];
        item.frameImage = baseId || ids[1];
        if (baked) item.hasBakedAnnotations = true;
        if (!target) draft.feedback.push(item);
      },
      false,
      clip.id,
      id,
    );
    if (
      !currentProject().feedback.some((f) => f.id === id && f.image === ids[0])
    )
      throw new Error("The feedback image could not be saved.");
  } catch (error) {
    await discardMediaBatch(ids);
    throw error;
  }
  return { id, updated: !!previous };
}
