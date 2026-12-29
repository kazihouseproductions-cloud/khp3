import type { FrameStroke } from "../project/types";

export type BrushSettings = Required<
  Pick<FrameStroke, "color" | "width" | "shape">
> & { text?: string };
export const defaultBrush: BrushSettings = {
  color: "#ff5751",
  width: 0.005,
  shape: "freehand",
};
export function brushStyle(stroke: Partial<FrameStroke>): BrushSettings {
  return {
    color:
      typeof stroke.color === "string" && /^#[0-9a-f]{6}$/i.test(stroke.color)
        ? stroke.color
        : defaultBrush.color,
    width:
      typeof stroke.width === "number" && Number.isFinite(stroke.width)
        ? Math.max(0.001, Math.min(0.03, stroke.width))
        : defaultBrush.width,
    shape: [
      "freehand",
      "line",
      "arrow",
      "rectangle",
      "ellipse",
      "text",
    ].includes(stroke.shape ?? "")
      ? stroke.shape!
      : "freehand",
  };
}
type Point = [number, number];
export function shapedPoints(
  points: Point[],
  shape: BrushSettings["shape"],
  aspect = 1,
): Point[] {
  if (shape === "text") return points.length ? [points[0]] : [];
  if (shape === "freehand" || points.length < 2) return points;
  const a = points[0],
    b = points.at(-1)!;
  if (shape === "line") return [a, b];
  if (shape === "rectangle") return [a, [b[0], a[1]], b, [a[0], b[1]], a];
  if (shape === "ellipse") {
    const cx = (a[0] + b[0]) / 2,
      cy = (a[1] + b[1]) / 2;
    return Array.from({ length: 49 }, (_, index) => {
      const angle = (index / 48) * Math.PI * 2;
      return [
        cx + (Math.abs(b[0] - a[0]) / 2) * Math.cos(angle),
        cy + (Math.abs(b[1] - a[1]) / 2) * Math.sin(angle),
      ] as Point;
    });
  }
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const dx = b[0] - a[0],
    dy = (b[1] - a[1]) / ratio;
  const length = Math.hypot(dx, dy);
  if (length < 0.00001) return [a, b];
  const head = Math.min(0.025, length * 0.35),
    angle = Math.atan2(dy, dx);
  const wing = (offset: number): Point => [
    Math.max(0, Math.min(1, b[0] - head * Math.cos(angle + offset))),
    Math.max(0, Math.min(1, b[1] - head * Math.sin(angle + offset) * ratio)),
  ];
  return [a, b, wing(0.55), b, wing(-0.55)];
}

export function strokeTextSize(
  stroke: Partial<FrameStroke>,
  canvasWidth: number,
) {
  return Math.max(
    12,
    canvasWidth * Math.max(0.012, brushStyle(stroke).width * 5),
  );
}
