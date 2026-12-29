import { clipOpacity, sanitizeClipSpec } from "../project/clipSpecs.ts";
import type { Clip } from "../project/types";

// Feedback captures the source frame at its decoded dimensions. Viewer fit/zoom,
// project output size and surrounding letterboxing are presentation only.
export function frameCanvasSize(
  video: Pick<HTMLVideoElement, "videoWidth" | "videoHeight">,
) {
  return {
    width: Math.max(1, Math.round(video.videoWidth || 1)),
    height: Math.max(1, Math.round(video.videoHeight || 1)),
  };
}

export function sourcePointInFrame(
  geometry: {
    width: number;
    height: number;
    sourceWidth: number;
    sourceHeight: number;
  },
  x: number,
  y: number,
  value: unknown = {},
) {
  const spec = sanitizeClipSpec(value);
  const fit = Math.min(
    geometry.width / geometry.sourceWidth,
    geometry.height / geometry.sourceHeight,
  );
  const dx = x - geometry.width / 2 - (geometry.width * spec.x) / 100;
  const dy = y - geometry.height / 2 - (geometry.height * spec.y) / 100;
  const radians = (-spec.rotation * Math.PI) / 180;
  const scale = spec.scale / 100;
  return {
    x:
      0.5 +
      (dx * Math.cos(radians) - dy * Math.sin(radians)) /
        (geometry.sourceWidth * fit * scale),
    y:
      0.5 +
      (dx * Math.sin(radians) + dy * Math.cos(radians)) /
        (geometry.sourceHeight * fit * scale),
  };
}

export function frameSourcePoint(
  video: HTMLVideoElement,
  clientX: number,
  clientY: number,
) {
  const picture =
    video.closest<HTMLElement>(".sf-compare-pane") ??
    video.closest<HTMLElement>(".sf-picture") ??
    video;
  const box = picture.getBoundingClientRect();
  const width = picture.offsetWidth || box.width;
  const height = picture.offsetHeight || box.height;
  if (!box.width || !box.height || !video.videoWidth || !video.videoHeight)
    return { x: -1, y: -1 };
  let spec = {};
  try {
    spec = JSON.parse(video.dataset.sfSpec || "{}");
  } catch {
    /* Legacy source uses default framing. */
  }
  return sourcePointInFrame(
    {
      width,
      height,
      sourceWidth: video.videoWidth,
      sourceHeight: video.videoHeight,
    },
    ((clientX - box.left) * width) / box.width,
    ((clientY - box.top) * height) / box.height,
    spec,
  );
}

/** A comparison pane captures its own version while retaining the movie cursor. */
export function clipForFrameCapture(
  clip: Clip,
  versionId: string,
  sourceTime: number,
  timelineTime: number,
): Clip | undefined {
  if (
    !clip.versions.some((version) => version.id === versionId) ||
    !Number.isFinite(sourceTime) ||
    !Number.isFinite(timelineTime)
  )
    return;
  return {
    ...clip,
    active: versionId,
    offset: sourceTime - (timelineTime - clip.start),
  };
}

export function paintLayers(
  context: CanvasRenderingContext2D,
  videos: HTMLVideoElement[],
) {
  const { width, height } = context.canvas;
  context.clearRect(0, 0, width, height);
  for (const source of videos) {
    const scale = Math.min(
      width / source.videoWidth,
      height / source.videoHeight,
    );
    const w = source.videoWidth * scale,
      h = source.videoHeight * scale;
    let value = {};
    try {
      value = JSON.parse(source.dataset.sfSpec || "{}");
    } catch {
      /* Legacy video uses default framing. */
    }
    const spec = sanitizeClipSpec(value);
    const offset = Number(source.dataset.sfOffset) || 0;
    const length = Number(source.dataset.sfLength) || source.duration;
    context.save();
    const shownOpacity =
      source.dataset.sfOpacity === undefined
        ? undefined
        : Number(source.dataset.sfOpacity);
    context.globalAlpha =
      shownOpacity !== undefined && Number.isFinite(shownOpacity)
        ? Math.max(0, Math.min(1, shownOpacity))
        : clipOpacity(spec, { start: 0, length }, (source.currentTime-offset)/Number(source.dataset.sfSpeed||1));
    context.translate(
      width / 2 + (width * spec.x) / 100,
      height / 2 + (height * spec.y) / 100,
    );
    context.rotate((spec.rotation * Math.PI) / 180);
    context.scale(spec.scale / 100, spec.scale / 100);
    context.drawImage(source, -w / 2, -h / 2, w, h);
    context.restore();
  }
}

export function frameCapture(video: HTMLVideoElement) {
  const canvas = document.createElement("canvas");
  const size = frameCanvasSize(video);
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Cannot capture this frame");
  if (
    video.readyState < 2 ||
    video.seeking ||
    !video.videoWidth ||
    !video.videoHeight
  )
    throw new Error(
      "Wait for the video frame to load before capturing feedback.",
    );
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas;
}
export function png(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("Frame encoding failed")),
      "image/png",
    ),
  );
}
