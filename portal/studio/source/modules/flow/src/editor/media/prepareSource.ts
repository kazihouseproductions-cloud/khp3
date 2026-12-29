/** Images become ordinary five-second sources, so editing, versions and export share one media path. */
export const stillDuration = 5;
const stillFps = 24;

export function isImageSource(file: Pick<File, "type" | "name">) {
  return (
    file.type.startsWith("image/") ||
    /\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i.test(file.name)
  );
}

export function stillFrameSize(width: number, height: number) {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < 1 ||
    height < 1
  )
    throw new Error("This image has no readable dimensions.");
  const scale = Math.min(1, 4096 / Math.max(width, height));
  const imageWidth = Math.max(1, Math.round(width * scale));
  const imageHeight = Math.max(1, Math.round(height * scale));
  return {
    width: 2 * Math.ceil(imageWidth / 2),
    height: 2 * Math.ceil(imageHeight / 2),
    imageWidth,
    imageHeight,
  };
}

export async function prepareSourceFile(
  file: File,
  signal: AbortSignal,
  progress: (fraction: number) => void = () => {},
): Promise<File> {
  signal.throwIfAborted();
  if (!isImageSource(file)) return file;
  if (
    typeof createImageBitmap === "undefined" ||
    typeof VideoEncoder === "undefined"
  )
    throw new Error(
      "Picture import needs a browser with video encoding support. Open SceneFlow in Chrome or Edge, or import a video of the picture.",
    );
  progress(0);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    signal.throwIfAborted();
    throw new Error(
      `“${file.name}” could not be opened as a picture. Try PNG, JPEG, WebP or another browser-supported image.`,
    );
  }
  const canvas = document.createElement("canvas");
  let output: import("mediabunny").Output | undefined;
  try {
    signal.throwIfAborted();
    const size = stillFrameSize(bitmap.width, bitmap.height);
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d", { alpha: true });
    if (!context)
      throw new Error("Could not prepare a canvas for this picture.");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(
      bitmap,
      (size.width - size.imageWidth) / 2,
      (size.height - size.imageHeight) / 2,
      size.imageWidth,
      size.imageHeight,
    );
    const {
      BufferTarget,
      CanvasSource,
      canEncodeVideo,
      Output,
      QUALITY_HIGH,
      WebMOutputFormat,
    } = await import("mediabunny");
    signal.throwIfAborted();
    if (
      !(await canEncodeVideo("vp9", {
        width: size.width,
        height: size.height,
        frameRate: stillFps,
        alpha: "keep",
      }))
    )
      throw new Error(
        "This browser cannot encode the picture as a VP9 video. Try Chrome or Edge, or a smaller picture.",
      );
    const target = new BufferTarget();
    output = new Output({ format: new WebMOutputFormat(), target });
    const source = new CanvasSource(canvas, {
      codec: "vp9",
      alpha: "keep",
      quality: QUALITY_HIGH,
    });
    output.addVideoTrack(source, { frameRate: stillFps });
    await output.start();
    for (let index = 0; index < stillDuration * stillFps; index++) {
      signal.throwIfAborted();
      await source.add(index / stillFps, 1 / stillFps);
      progress(((index + 1) / (stillDuration * stillFps)) * 0.95);
    }
    signal.throwIfAborted();
    await output.finalize();
    signal.throwIfAborted();
    if (!target.buffer)
      throw new Error(
        "The picture conversion produced no video. Please try again.",
      );
    progress(1);
    return new File(
      [target.buffer],
      file.name.replace(/\.[^.]+$/, "") + ".still.webm",
      { type: "video/webm", lastModified: file.lastModified },
    );
  } finally {
    bitmap.close();
    canvas.width = 1;
    canvas.height = 1;
    if (output?.state === "started") await output.cancel();
  }
}
