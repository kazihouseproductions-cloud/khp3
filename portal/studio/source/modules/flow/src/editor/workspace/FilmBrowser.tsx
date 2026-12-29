import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type Version, timecode } from "../project/types";
import { fps, frame } from "../timeline/timelineEdits";
import { type SourceRange, binFolderDragType } from "../media/binOrganization";
import { mediaDragType } from "../timeline/timelineInteraction";
import { useMediaUrl } from "../review/reviewCommon";
import Filmstrip from "../timeline/Filmstrip";

type Hover = { x: number; y: number; at: number; v: Version };
function FloatingPreview({ hover }: { hover: Hover }) {
  const url = useMediaUrl(hover.v.mediaId),
    ref = useRef<HTMLVideoElement>(null);
  function update() {
    const el = ref.current;
    if (el && el.readyState >= 1)
      el.currentTime = Math.max(0, Math.min(hover.at, hover.v.duration - 0.01));
  }
  useEffect(update, [hover.at, url]);
  return createPortal(
    <div
      className="sf-source-float"
      style={{
        left: Math.max(6, Math.min(window.innerWidth - 190, hover.x - 90)),
        top: hover.y > 147 ? hover.y - 145 : hover.y + 18,
      }}
    >
      <video
        src={url || undefined}
        ref={ref}
        poster={hover.v.thumbnail}
        onLoadedMetadata={update}
        muted
        playsInline
        preload="auto"
      />
      <small>
        {timecode(hover.at)} · {hover.v.displayName || hover.v.filename}
      </small>
    </div>,
    document.body,
  );
}
export default function FilmBrowser({
  versions,
  size,
  insert,
  canEdit,
  choose,
  selected,
  preview,
}: {
  versions: Version[];
  size: number;
  insert: (v: Version, r: SourceRange) => void;
  canEdit: boolean;
  choose: (ids: string[]) => void;
  selected: string[];
  preview: (v: Version) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0),
    [hover, setHover] = useState<Hover | null>(null),
    [range, setRange] = useState<SourceRange>({ in: 0, out: 0 }),
    [active, setActive] = useState<Version | null>(null);
  const moving = useRef<"in" | "out" | null>(null),
    last = useRef(0);
  useEffect(() => {
    const el = host.current!;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const pieces: {
    v: Version;
    px: number;
    start: number;
    finish: number;
    left: boolean;
    right: boolean;
  }[] = [];
  let room = width;
  if (width >= 64)
    for (const v of versions) {
      let total = Math.max(
          62,
          Math.min(width * 60, Math.round((v.duration * 65) / size)),
        ),
        remaining = total;
      if (room !== width && room < 28) room = width;
      const gap = pieces.length ? 7 : 0;
      room -= gap;
      while (remaining > 0) {
        if (room <= 0) room = width;
        const px = Math.min(room, remaining);
        pieces.push({
          v,
          px,
          start: ((total - remaining) / total) * v.duration,
          finish: ((total - remaining + px) / total) * v.duration,
          left: remaining !== total,
          right: px < remaining,
        });
        remaining -= px;
        room -= px;
      }
    }
  function mark(side: "in" | "out", at: number, v: Version) {
    const n = Math.max(0, Math.min(v.duration, frame(at))),
      step = 1 / fps;
    setRange((r) =>
      side === "in"
        ? { ...r, in: Math.max(0, Math.min(n, r.out - step)) }
        : { ...r, out: Math.min(v.duration, Math.max(n, r.in + step)) },
    );
  }
  return (
    <div
      className="sf-rushes"
      ref={host}
      tabIndex={0}
      aria-label="Filmstrips. Click a clip, skim and press I or O. Enter inserts the range."
      onMouseLeave={() => setHover(null)}
      onKeyDown={(e) => {
        if (
          !active ||
          !versions.includes(active) ||
          e.ctrlKey ||
          e.metaKey ||
          e.altKey
        )
          return;
        const k = e.key.toLowerCase();
        if (!["i", "o", "enter", "escape"].includes(k)) return;
        e.stopPropagation();
        e.preventDefault();
        if (k === "escape") {
          setActive(null);
          choose([]);
        } else if (k === "enter") {
          if (canEdit) insert(active, range);
        } else mark(k === "i" ? "in" : "out", last.current, active);
      }}
      onPointerUp={() => (moving.current = null)}
      onPointerCancel={() => (moving.current = null)}
    >
      {pieces.map(({ v, px, start, finish, left, right }, idx) => {
        const current = active === v,
          frac = (n: number) =>
            Math.max(0, Math.min(1, (n - start) / (finish - start || 1))) * 100;
        return (
          <div
            className="sf-rush"
            key={v.id + ":" + idx}
            data-left={left || undefined}
            data-right={right || undefined}
            data-picked={selected.includes(v.mediaId) || undefined}
            style={{
              marginLeft: !left && idx > 0 ? 7 : 0,
              width: px,
              flex: "0 0 " + px + "px",
            }}
            draggable={canEdit && !moving.current}
            onDragStart={(e) => {
              if (
                moving.current ||
                (e.target as HTMLElement).closest(".sf-mark")
              ) {
                e.preventDefault();
                return;
              }
              setHover(null);
              e.dataTransfer.setData(
                mediaDragType,
                JSON.stringify({ mediaId: v.mediaId }),
              );
              e.dataTransfer.setData(
                binFolderDragType,
                JSON.stringify(
                  selected.includes(v.mediaId) ? selected : [v.mediaId],
                ),
              );
              if (current)
                e.dataTransfer.setData(
                  "application/x-sceneflow-source-range",
                  JSON.stringify(range),
                );
              e.dataTransfer.effectAllowed = "copyMove";
            }}
            onDoubleClick={() => preview(v)}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              host.current?.focus({ preventScroll: true });
              if (e.shiftKey && active) {
                const i = versions.indexOf(active),
                  j = versions.indexOf(v);
                choose(
                  versions
                    .slice(Math.min(i, j), Math.max(i, j) + 1)
                    .map((x) => x.mediaId),
                );
                return;
              }
              if (!current) {
                setActive(v);
                setRange({ in: 0, out: v.duration });
                choose([v.mediaId]);
              }
              const r = e.currentTarget.getBoundingClientRect();
              last.current =
                start + ((finish - start) * (e.clientX - r.left)) / r.width;
            }}
            onPointerMove={(e) => {
              if (e.buttons === 0) moving.current = null;
              const r = e.currentTarget.getBoundingClientRect(),
                at =
                  start +
                  (finish - start) *
                    Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
              if (current) {
                last.current = at;
                if (moving.current) mark(moving.current, at, v);
              }
              setHover({ x: e.clientX, y: e.clientY, at, v });
            }}
          >
            <Filmstrip
              mediaId={v.mediaId}
              thumbnail={v.thumbnail}
              offset={start}
              length={finish - start}
              width={px}
            />
            <small>{!left && (v.displayName || v.filename)}</small>
            {current && range.in < finish && range.out > start && (
              <span
                className="sf-rush-range"
                style={{
                  left: frac(range.in) + "%",
                  right: 100 - frac(range.out) + "%",
                }}
              >
                {(["in", "out"] as const).map(
                  (side) =>
                    range[side] >= start &&
                    range[side] <= finish && (
                      <span
                        key={side}
                        title={"Drag " + side}
                        className={"sf-mark " + side}
                        onPointerDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          moving.current = side;
                          host.current?.focus({ preventScroll: true });
                        }}
                      />
                    ),
                )}
              </span>
            )}
            {hover?.v === v && hover.at >= start && hover.at <= finish && (
              <i style={{ left: frac(hover.at) + "%" }} />
            )}
          </div>
        );
      })}
      {hover && <FloatingPreview hover={hover} />}
      {active && versions.includes(active) && (
        <div className="sf-rush-info">
          I {timecode(range.in)} · O {timecode(range.out)}{" "}
          {canEdit && " · ↵ Insert"}
        </div>
      )}
    </div>
  );
}
