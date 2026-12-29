import { useRef, useState } from "react";
import type { Clip } from "../project/types";
import type { ClipSpec } from "../project/clipSpecs";
import { frame } from "./timelineEdits";

export default function TransitionHandles({
  clip,
  spec,
  left,
  width,
  scale,
  onCommit,
}: {
  clip: Clip;
  spec: ClipSpec;
  left: number;
  width: number;
  scale: number;
  onCommit: (key: "fadeIn" | "fadeOut", value: number) => void;
}) {
  const drag = useRef<{
    pointer: number;
    x: number;
    value: number;
    scale: number;
    side: "fadeIn" | "fadeOut";
  } | null>(null);
  const [preview, setPreview] = useState<{
    side: "fadeIn" | "fadeOut";
    value: number;
  } | null>(null);
  const limit = Math.min(30, clip.length / 2);
  function valueAt(x: number) {
    const gesture = drag.current;
    return gesture
      ? Math.max(
          0,
          Math.min(
            limit,
            frame(
              gesture.value +
                ((x - gesture.x) / gesture.scale) *
                  (gesture.side === "fadeIn" ? 1 : -1),
            ),
          ),
        )
      : 0;
  }
  return (["fadeIn", "fadeOut"] as const).map((side) => {
    const value =
      preview?.side === side ? preview.value : Math.min(limit, spec[side]);
    const size = Math.min(width / 2, value * scale);
    return (
      <span
        key={side}
        className={`sft-transition sft-${side}`}
        style={{
          left: side === "fadeIn" ? left : left + width - size,
          width: size,
        }}
      >
        {value > 0 && (
          <span className="sft-transition-ramp" aria-hidden="true" />
        )}
        <button
          type="button"
          aria-label={`${side === "fadeIn" ? "Fade in" : "Fade out"} of ${clip.name}`}
          title={`${side === "fadeIn" ? "Fade in" : "Fade out"}: ${value.toFixed(2)}s. Drag to change, double-click to remove.`}
          style={{ left: side === "fadeIn" ? Math.max(4, size - 5) : -5 }}
          onPointerDown={(event) => {
            if (event.button !== 0 || !event.isPrimary) return;
            event.preventDefault();
            event.stopPropagation();
            const lane = event.currentTarget.closest<HTMLElement>(".sft-lane");
            const ratio = lane
              ? lane.getBoundingClientRect().width / lane.offsetWidth
              : 1;
            drag.current = {
              pointer: event.pointerId,
              x: event.clientX,
              value,
              scale: scale * ratio,
              side,
            };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (drag.current?.pointer === event.pointerId)
              setPreview({ side, value: valueAt(event.clientX) });
          }}
          onPointerUp={(event) => {
            if (drag.current?.pointer !== event.pointerId) return;
            const next = valueAt(event.clientX);
            drag.current = null;
            setPreview(null);
            onCommit(side, next);
          }}
          onPointerCancel={() => {
            drag.current = null;
            setPreview(null);
          }}
          onLostPointerCapture={() => {
            drag.current = null;
            setPreview(null);
          }}
          onDoubleClick={() => onCommit(side, 0)}
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            event.stopPropagation();
            onCommit(
              side,
              Math.max(
                0,
                Math.min(
                  limit,
                  frame(value + (event.key === "ArrowRight" ? 1 : -1) / 24),
                ),
              ),
            );
          }}
        />
      </span>
    );
  });
}
