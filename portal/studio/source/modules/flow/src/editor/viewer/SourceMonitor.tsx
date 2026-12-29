import {fps} from "../project/rate.ts";
import {
  type DragEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ListPlus,
  Replace,
  ListEnd,
  Layers,
  ArrowLeftToLine,
  ArrowRightToLine,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { SourceRange } from "../media/binOrganization";
import {
  normalizeSourceRange,
  setSourceMark,
  sourceSeekTime,
} from "../media/sourceRange";
import { mediaUrl } from "../project/storage";
import { timecode, type Project, type Version } from "../project/types";
import { stageColor, stageLabel } from "../project/workflow";
import "./sourceMonitor.css";
import { mediaDragType } from "../timeline/timelineInteraction";

export type SourceMonitorProps = {
  project: Project;
  version: Version;
  close: () => void;
  insert: (
    range?: SourceRange,
    mode?: "insert" | "overwrite" | "append" | "above",
  ) => void;
  canEdit: boolean;
  initialRange?: SourceRange;
};

export default function SourceMonitor({
  project,
  version,
  close,
  insert,
  canEdit,
  initialRange,
}: SourceMonitorProps) {
  const [src, setSrc] = useState("");
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [ready, setReady] = useState(false);
  const [insertionMode, setInsertionMode] = useState<
    "insert" | "overwrite" | "append" | "above"
  >("insert");
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(version.duration);
  const [range, setRange] = useState<SourceRange>(() =>
    normalizeSourceRange(version.duration, initialRange),
  );
  const video = useRef<HTMLVideoElement>(null);
  const selection = normalizeSourceRange(duration, range);
  const rangeRef = useRef(selection);
  rangeRef.current = selection;
  useEffect(() => {
    let live = true;
    setError("");
    setSrc("");
    setPlaying(false);
    setReady(false);
    setTime(0);
    setDuration(version.duration);
    setRange(normalizeSourceRange(version.duration, initialRange));
    mediaUrl(version.mediaId).then(
      (url) => {
        if (live) setSrc(url);
      },
      () => {
        if (live) setError("Source video is unavailable.");
      },
    );
    return () => {
      live = false;
    };
  }, [
    version.id,
    version.mediaId,
    version.duration,
    initialRange?.in,
    initialRange?.out,
  ]);
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      const element = video.current;
      if (!element || element.paused) return;
      if (element.currentTime >= rangeRef.current.out) {
        element.pause();
        element.currentTime = sourceSeekTime(
          rangeRef.current.out - 1 / fps,
          duration,
        );
        setTime(element.currentTime);
        return;
      }
      setTime(element.currentTime);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, duration]);

  function seek(value: number) {
    const at = sourceSeekTime(value, duration);
    if (video.current) {
      video.current.pause();
      video.current.currentTime = at;
    }
    setTime(at);
  }
  function play() {
    const element = video.current;
    if (!element || !ready) return;
    if (!element.paused) {
      element.pause();
      return;
    }
    const marks = rangeRef.current;
    if (
      element.currentTime < marks.in ||
      element.currentTime >= marks.out - 1 / 48
    )
      element.currentTime = marks.in;
    setError("");
    void element
      .play()
      .catch(() =>
        setError("Playback could not start. Press Play to try again."),
      );
  }
  function mark(which: "in" | "out") {
    setRange((previous) =>
      setSourceMark(
        previous,
        duration,
        video.current?.currentTime ?? time,
        which,
      ),
    );
  }
  useEffect(() => {
    function sourceMark(event: globalThis.KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        !ready ||
        target.closest(
          "textarea,select,[contenteditable=true],dialog[open],[aria-modal=true]",
        ) ||
        (target instanceof HTMLInputElement && target.type !== "range")
      )
        return;
      const key = event.key.toLowerCase();
      const mode = (
        {
          ",": "insert",
          ".": "overwrite",
          "/": "append",
          ";": "above",
        } as const
      )[key as "," | "." | "/" | ";"];
      if (mode && canEdit && selection.out > selection.in) {
        event.preventDefault();
        insert(selection, mode);
        return;
      }
      if (key !== "i" && key !== "o") return;
      event.preventDefault();
      setRange((previous) =>
        setSourceMark(
          previous,
          duration,
          video.current?.currentTime ?? time,
          key === "i" ? "in" : "out",
        ),
      );
    }
    document.addEventListener("keydown", sourceMark);
    return () => document.removeEventListener("keydown", sourceMark);
  }, [ready, duration, time, selection.in, selection.out, canEdit, insert]);
  function dragRange(event: DragEvent<HTMLElement>) {
    if (!canEdit || !ready) {
      event.preventDefault();
      return;
    }
    video.current?.pause();
    event.dataTransfer.effectAllowed = "copy";
    event.dataTransfer.setData(
      mediaDragType,
      JSON.stringify({ mediaId: version.mediaId }),
    );
    event.dataTransfer.setData(
      "application/x-sceneflow-source-range",
      JSON.stringify(rangeRef.current),
    );
  }
  function keyDown(event: KeyboardEvent<HTMLElement>) {
    event.stopPropagation();
    if (
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.nativeEvent.isComposing
    )
      return;
    const target = event.target as HTMLElement;
    const isScrubber =
      target.tagName === "INPUT" &&
      (target as HTMLInputElement).type === "range";
    if (!isScrubber && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
      return;
    const key = event.key.toLowerCase();
    if (key === "i" || key === "o") {
      event.preventDefault();
      if (ready) mark(key === "i" ? "in" : "out");
    } else if (key === " ") {
      event.preventDefault();
      play();
    } else if (!isScrubber && (key === "arrowleft" || key === "arrowright")) {
      event.preventDefault();
      seek(time + (key === "arrowleft" ? -1 : 1) / fps);
    } else if (key === "escape") {
      event.preventDefault();
      close();
    }
  }
  const inPercent = duration > 0 ? (100 * selection.in) / duration : 0;
  const outPercent = duration > 0 ? (100 * selection.out) / duration : 0;
  return (
    <section
      className="sf-source-monitor sm-monitor"
      aria-label="Source viewer"
      tabIndex={0}
      onKeyDown={keyDown}
    >
      <header>
        <span>
          <small>Source</small>
          <strong title={version.filename}>
            {version.displayName || version.filename}
          </strong>
        </span>
        <button
          type="button"
          onClick={close}
          aria-label="Close source viewer"
          title="Close source viewer"
        >
          <X size={17} />
        </button>
      </header>
      <div
        className="sm-picture"
        draggable={canEdit && ready}
        onDragStart={dragRange}
        title={
          canEdit
            ? "Drag the picture to place the marked In / Out range on a timeline lane"
            : undefined
        }
      >
        <video
          ref={video}
          key={version.id}
          src={src || undefined}
          poster={version.thumbnail || undefined}
          muted={muted}
          playsInline
          preload="metadata"
          draggable={false}
          aria-label={`Source ${version.filename}`}
          onClick={play}
          onLoadedMetadata={(event) => {
            const element = event.currentTarget;
            const length =
              Number.isFinite(element.duration) && element.duration > 0
                ? element.duration
                : version.duration;
            const marks = normalizeSourceRange(length, initialRange);
            setDuration(length);
            setRange(marks);
            setReady(true);
            element.currentTime = marks.in;
            setTime(marks.in);
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
          onError={() => {
            if (src) {
              setError("This source cannot be played.");
              setReady(false);
            }
          }}
        />
        {!src && !error && <span className="sm-loading">Loading source…</span>}
        {error && (
          <p className="sm-error" role="status">
            {error}
          </p>
        )}
      </div>
      <div className="sm-controls">
        <div className="sm-seek">
          <span
            className="sm-seek-band"
            draggable={canEdit && ready}
            onDragStart={dragRange}
            title="Marked source range"
            style={{
              left: `${inPercent}%`,
              width: `${Math.max(0, outPercent - inPercent)}%`,
            }}
          />
          {(["in", "out"] as const).map((side) => (
            <button
              key={side}
              type="button"
              className="sf-range-handle"
              aria-label={"Drag source " + side}
              title={"Drag " + side + " point"}
              style={{ left: (side === "in" ? inPercent : outPercent) + "%" }}
              disabled={!ready}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                const el = e.currentTarget,
                  r = el.parentElement!.getBoundingClientRect();
                el.setPointerCapture(e.pointerId);
                el.onpointermove = (ev) => {
                  const at = Math.max(
                    0,
                    Math.min(
                      duration,
                      (duration * (ev.clientX - r.left)) / r.width,
                    ),
                  );
                  setRange((prev) => setSourceMark(prev, duration, at, side));
                  seek(at);
                };
                el.onlostpointercapture = () => (el.onpointermove = null);
              }}
            >
              {side === "in" ? "[" : "]"}
            </button>
          ))}
          <input
            type="range"
            min={0}
            max={Math.max(0, duration - 1 / 240)}
            step={1 / fps}
            value={Math.min(time, Math.max(0, duration - 1 / 240))}
            disabled={!ready}
            aria-label="Scrub source video"
            onChange={(event) => seek(Number(event.target.value))}
          />
        </div>
        <div className="sm-transport">
          <button
            type="button"
            aria-label="Go to source In mark"
            title="Go to In"
            disabled={!ready}
            onClick={() => seek(selection.in)}
          >
            <SkipBack size={13} />
          </button>
          <button
            type="button"
            className="sm-play"
            aria-label={
              playing ? "Pause source video" : "Play source selection"
            }
            title="Play selection"
            disabled={!ready}
            onClick={play}
          >
            {playing ? <Pause size={15} /> : <Play size={15} />}
          </button>
          <button
            type="button"
            aria-label="Go to source Out mark"
            title="Go to Out"
            disabled={!ready}
            onClick={() => seek(selection.out - 1 / fps)}
          >
            <SkipForward size={13} />
          </button>
          <time>
            {timecode(time)}
            <small> / {timecode(duration)}</small>
          </time>
          <button
            type="button"
            aria-label={muted ? "Unmute source video" : "Mute source video"}
            title={muted ? "Unmute" : "Mute"}
            onClick={() => setMuted((value) => !value)}
          >
            {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
          </button>
        </div>
        <div className="sm-marks">
          <button
            type="button"
            disabled={!ready}
            aria-label="Mark source In"
            title="Mark In (I)"
            onClick={() => mark("in")}
          >
            <ArrowRightToLine size={13} />
            <span>
              In <time>{timecode(selection.in)}</time>
            </span>
            <kbd>I</kbd>
          </button>
          <button
            type="button"
            disabled={!ready}
            aria-label="Mark source Out"
            title="Mark Out (O); includes this frame"
            onClick={() => mark("out")}
          >
            <ArrowLeftToLine size={13} />
            <span>
              Out <time>{timecode(selection.out)}</time>
            </span>
            <kbd>O</kbd>
          </button>
          <button
            type="button"
            aria-label="Clear source In and Out marks"
            title="Clear marks"
            disabled={
              !ready || (selection.in === 0 && selection.out === duration)
            }
            onClick={() => setRange(normalizeSourceRange(duration))}
          >
            <RotateCcw size={13} />
          </button>
        </div>
      </div>
      <footer>
        <span
          className="sm-stage"
          style={{ color: stageColor(version.stage, project) }}
        >
          {stageLabel(version.stage, project)}
        </span>
        <span className="sm-selection-duration">
          {timecode(selection.out - selection.in)} selected
        </span>
        <div className="sf-source-actions">
          {(
            [
              ["insert", ListPlus, "Insert (,)"],
              ["overwrite", Replace, "Override (.)"],
              ["append", ListEnd, "Append (/)"],
              ["above", Layers, "Add above (;)"],
            ] as const
          ).map(([mode, Icon, label]) => (
            <button
              type="button"
              title={label}
              aria-label={label}
              disabled={!canEdit || !ready || selection.out <= selection.in}
              key={mode}
              onClick={() => insert(selection, mode)}
            >
              <Icon size={17} />
            </button>
          ))}
        </div>
      </footer>
    </section>
  );
}
