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
    context.drawImage(source, (width - w) / 2, (height - h) / 2, w, h);
  }
}

export function frameCapture(video: HTMLVideoElement) {
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Cannot capture this frame");
  const layers = Array.from(
    video.parentElement?.querySelectorAll<HTMLVideoElement>(
      "video[data-composite-layer]",
    ) ?? [],
  );
  if (layers.some((source) => source.readyState < 2 || source.seeking))
    throw new Error(
      "Wait for the visible footage to load before capturing this frame.",
    );
  paintLayers(context, layers.length ? layers : [video]);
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
