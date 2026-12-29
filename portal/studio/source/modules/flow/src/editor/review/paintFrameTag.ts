import type { FrameTag } from "../project/types";

export function paintFrameTag(
  ctx: CanvasRenderingContext2D,
  { label: tag, x, y, sourcePixelsPerUnit: units }: FrameTag,
) {
  ctx.save();
  ctx.scale(units, units);
  const w = ctx.canvas.width / units,
    h = ctx.canvas.height / units;
  ctx.font = "500 14px Inter, sans-serif";
  const width = Math.min(w, ctx.measureText(tag).width + 38);
  const height = Math.min(h, 31);
  const left = Math.max(0, Math.min(x * w - width / 2, w - width));
  const top = Math.max(0, Math.min(y * h - height / 2, h - height));
  ctx.fillStyle = "white";
  ctx.strokeStyle = "#0b625c";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(
    left + 1.5,
    top + 1.5,
    Math.max(1, width - 3),
    Math.max(1, height - 3),
    height / 2,
  );
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#0b625c";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(tag, left + width / 2, top + height / 2, Math.max(1, width - 6));
  ctx.restore();
}
