import {
  Pencil,
  Minus,
  MoveUpRight,
  Square,
  Circle,
  Type,
  Bookmark,
} from "lucide-react";
import type { BrushSettings } from "./brush";
export default function BrushControls({
  brush,
  change,
}: {
  brush: BrushSettings;
  change: (v: BrushSettings) => void;
}) {
  return (
    <div
      className="rv-brush-controls sf-brush"
      role="toolbar"
      aria-label="Drawing tools"
    >
      <div className="sf-draw-tools">
        {(
          ["freehand", "line", "arrow", "rectangle", "ellipse", "text"] as const
        ).map((shape, i) => {
          const Icon = [Pencil, Minus, MoveUpRight, Square, Circle, Type][i];
          return (
            <button
              key={shape}
              type="button"
              title={shape}
              aria-label={shape}
              aria-pressed={brush.shape === shape}
              onClick={() => change({ ...brush, shape })}
            >
              <Icon size={14} />
            </button>
          );
        })}
        <input
          type="range"
          aria-label="Brush thickness"
          min={1}
          max={16}
          value={Math.round(brush.width * 1000)}
          onChange={(e) => change({ ...brush, width: +e.target.value / 1000 })}
        />
      </div>
      <div className="sf-draw-colors">
        {[
          "#ff5751",
          "#ffd33a",
          "#35be72",
          "#38a4ff",
          "#ac7aff",
          "#ffffff",
          "#101820",
        ].map((color) => (
          <button
            className="sf-ink"
            type="button"
            key={color}
            title={color}
            aria-label={"Brush " + color}
            aria-pressed={brush.color === color}
            style={{ background: color }}
            onClick={() => change({ ...brush, color })}
          />
        ))}
        <input
          type="color"
          aria-label="Custom brush color"
          value={brush.color}
          onChange={(e) => change({ ...brush, color: e.target.value })}
        />
        <button
          type="button"
          title="Save default brush color"
          onClick={(e) => {
            localStorage.setItem("sf.brushColor", brush.color);
            e.currentTarget.title = "Default saved";
            e.currentTarget.style.color = brush.color;
          }}
        >
          <Bookmark size={14} />
        </button>
      </div>
      {brush.shape === "text" && (
        <input
          aria-label="Text to place on frame"
          placeholder="Type, then click the picture"
          maxLength={240}
          value={brush.text ?? ""}
          onChange={(e) => change({ ...brush, text: e.target.value })}
        />
      )}
    </div>
  );
}
