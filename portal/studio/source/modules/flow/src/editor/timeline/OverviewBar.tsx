import {
  type PointerEvent,
  type ReactNode,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { visibleAt } from "../media/mediaPlan";
import {
  type Clip,
  currentVersion,
  type Layer,
  timecode,
} from "../project/types";
import { sourceAt } from "../review/reviewCommon";
import SourceFrameVideo from "../viewer/SourceFrameVideo";
import { fps } from "./timelineEdits";
import "./overviewPreview.css";

export type TimeRange = {
  first: number;
  last: number;
  start: number;
  end: number;
};
type Hover = { fraction: number; x: number; top: number; bottom: number };

function timeAt(ranges: TimeRange[], position: number) {
  const last = ranges[ranges.length - 1];
  const tick = Math.max(0, Math.min(last.end, Math.floor(position)));
  const range = ranges.find((segment) => tick < segment.end) ?? last;
  return (range.first + tick - range.start) / fps;
}

function FramePreview({
  hover,
  clip,
  time,
}: {
  hover: Hover;
  clip?: Clip;
  time: number;
}) {
  const popup = useRef<HTMLElement>(null);
  const mediaId = clip && currentVersion(clip)?.mediaId;
  useLayoutEffect(() => {
    const el = popup.current;
    if (!el) return;
    if (!el.matches(":popover-open")) el.showPopover();
    const box = el.getBoundingClientRect();
    const scale = box.width / el.offsetWidth;
    const left = Math.max(
      4,
      Math.min(hover.x - box.width / 2, window.innerWidth - box.width - 4),
    );
    const top =
      hover.top >= box.height + 8
        ? hover.top - box.height - 6
        : hover.bottom + 6;
    el.style.left = `${left / scale}px`;
    el.style.top = `${top / scale}px`;
  }, [hover.x, hover.top, hover.bottom]);
  return (
    <figure
      className="sft-frame-preview"
      popover="manual"
      ref={popup}
      aria-hidden="true"
    >
      <div className="sft-frame-image">
        {clip && mediaId ? (
          <SourceFrameVideo
            key={mediaId}
            mediaId={mediaId}
            time={sourceAt(clip, time)}
            label="Overview frame"
          />
        ) : (
          <span>No video here</span>
        )}
      </div>
      <figcaption>
        <span>{clip?.name}</span>
        <time>{timecode(time)}</time>
      </figcaption>
    </figure>
  );
}

export default function OverviewBar({
  clips,
  layers,
  time,
  ranges,
  cursor,
  onSeek,
  children,
}: {
  clips: Clip[];
  layers: Layer[];
  time: number;
  ranges: TimeRange[];
  cursor: number;
  onSeek: (time: number) => void;
  children: ReactNode;
}) {
  const [hover, setHover] = useState<Hover | null>(null);
  const total = ranges.at(-1)?.end ?? 0;
  const previewTime =
    hover && total
      ? timeAt(ranges, Math.min(total - 1, hover.fraction * total))
      : null;
  function point(e: PointerEvent<HTMLDivElement>, seek: boolean) {
    const bounds = e.currentTarget.getBoundingClientRect();
    if (!total || !bounds.width) return;
    const fraction = Math.max(
      0,
      Math.min(1, (e.clientX - bounds.left) / bounds.width),
    );
    if (seek) onSeek(timeAt(ranges, total * fraction));
    if (e.pointerType !== "touch" || seek)
      setHover({
        fraction,
        x: e.clientX,
        top: bounds.top,
        bottom: bounds.bottom,
      });
  }
  return (
    <>
      <div
        className="sft-overview-bar"
        role="slider"
        tabIndex={total ? 0 : -1}
        aria-label="Timeline overview"
        aria-disabled={!total}
        aria-valuemin={0}
        aria-valuemax={total / fps}
        aria-valuenow={cursor / fps}
        aria-valuetext={timecode(time)}
        onPointerEnter={(e) => point(e, false)}
        onPointerDown={(e) => {
          if (total && e.button === 0) {
            e.currentTarget.setPointerCapture(e.pointerId);
            point(e, true);
          }
        }}
        onPointerMove={(e) =>
          point(e, e.currentTarget.hasPointerCapture(e.pointerId))
        }
        onPointerLeave={() => setHover(null)}
        onPointerCancel={() => setHover(null)}
        onPointerUp={(e) => {
          if (e.pointerType === "touch") setHover(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setHover(null);
          const step = e.shiftKey ? fps : 1;
          const next = {
            Home: 0,
            End: total,
            ArrowRight: cursor + step,
            ArrowLeft: cursor - step,
          }[e.key];
          if (next !== undefined && total) {
            e.preventDefault();
            e.stopPropagation();
            onSeek(timeAt(ranges, next));
          }
        }}
      >
        {children}
      </div>
      {hover && previewTime !== null && (
        <FramePreview
          hover={hover}
          clip={visibleAt({ clips, layers }, previewTime)}
          time={previewTime}
        />
      )}
    </>
  );
}
