import { useRef } from "react";
import type { Clip } from "../project/types";
import { fps } from "./timelineEdits";
import type { TrimSide } from "./trim";

type Props = {
  clip: Clip;
  left: number;
  width: number;
  scale: number;
  preview: (side: TrimSide, delta: number) => void;
  commit: (side: TrimSide, delta: number) => void;
  cancel: () => void;
};

export default function ClipTrimHandles({
  clip,
  left,
  width,
  scale,
  preview,
  commit,
  cancel,
}: Props) {
  const drag = useRef<{ pointer: number; x: number; scale: number } | null>(
    null,
  );
  const handleWidth = Math.min(7, width / 4);
  return (["left", "right"] as const).map((side) => (
    <button
      key={side}
      className="sft-trim-handle"
      type="button"
      aria-label={`Trim ${side} edge of ${clip.name}`}
      title={`Trim ${side} edge`}
      style={{
        left: side === "left" ? left : left + width - handleWidth,
        width: handleWidth,
      }}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        const unit = e.currentTarget.parentElement;
        const ratio = unit?.offsetWidth
          ? unit.getBoundingClientRect().width / unit.offsetWidth
          : 1;
        drag.current = {
          pointer: e.pointerId,
          x: e.clientX,
          scale: scale * ratio,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
        e.stopPropagation();
      }}
      onPointerMove={(e) => {
        if (drag.current?.pointer === e.pointerId)
          preview(side, (e.clientX - drag.current.x) / drag.current.scale);
      }}
      onPointerUp={(e) => {
        const gesture = drag.current;
        if (gesture?.pointer !== e.pointerId) return;
        drag.current = null;
        commit(side, (e.clientX - gesture.x) / gesture.scale);
      }}
      onLostPointerCapture={() => {
        if (drag.current) {
          drag.current = null;
          cancel();
        }
      }}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        e.stopPropagation();
        commit(side, (e.key === "ArrowLeft" ? -1 : 1) / fps);
      }}
    />
  ));
}
