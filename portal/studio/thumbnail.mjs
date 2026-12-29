// The site's document card loads thumbnails lazily through this module.
import { getDocument, GlobalWorkerOptions } from "/pdf.min.mjs";
GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
export async function pdfThumbnail(hash, read, number, region) {
  const data = read();
  if (!data) return "";
  const task = getDocument({ data, isEvalSupported: false });
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(Number(number) || 1);
    const size = page.getViewport({ scale: 1 });
    const part = region || { x: 0, y: 0, width: 1, height: 1 };
    const scale = Math.min(
      3,
      640 / Math.max(1, size.width * part.width, size.height * part.height),
    );
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(viewport.width * part.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height * part.height));
    await page.render({
      canvas,
      canvasContext: canvas.getContext("2d"),
      viewport,
      transform: [
        1,
        0,
        0,
        1,
        -viewport.width * part.x,
        -viewport.height * part.y,
      ],
    }).promise;
    return canvas.toDataURL("image/webp", 0.88);
  } finally {
    await task.destroy();
  }
}
