import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { frameCapture } from "../media/frameCapture";
import { visibleAt } from "../media/mediaPlan";
import type { Clip, Feedback, Project } from "../project/types";
import FrameTagOverlay from "./FrameTagOverlay";
import {
  type CapturedFrame,
  type DrawnFrame,
  strokeColor,
  strokeWidthRatio,
} from "./frameAnnotations";
import { onFeedbackFrame } from "./reviewCommon";

type Point = [number, number];
type Gesture = {
  pointer: number;
  first: Point;
  points: Point[];
  frame?: CapturedFrame;
  strokeId: string;
};
function svgPoints(points: Point[], width: number, height: number) {
  return points.map(([x, y]) => `${x * width},${y * height}`).join(" ");
}
interface DrawingProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  activeClip?: Clip;
  time: number;
  author: string;
  authorId: string;
  allowFeedback: boolean;
  focused: Feedback | undefined;
  project: Project;
  pendingAnnotations: Feedback[];
  postStroke: (frame: DrawnFrame) => Promise<string | undefined>;
  pause: (at?: number) => void;
  focus: (id: string) => void;
  notify: (value: string) => void;
}

export function DrawingSurface({
  videoRef,
  activeClip,
  time,
  author,
  authorId,
  allowFeedback,
  focused,
  project,
  pendingAnnotations,
  postStroke,
  pause,
  focus,
  notify,
}: DrawingProps) {
  const wrapper = useRef<HTMLDivElement>(null);
  const pending = useRef<Gesture | null>(null);
  const [live, setLive] = useState<Point[]>([]);
  const [bounds, setBounds] = useState({
    left: 0,
    top: 0,
    width: 0,
    height: 0,
  });
  const [playing, setPlaying] = useState(false);
  const activeId = activeClip?.active;
  useEffect(() => {
    const host = wrapper.current;
    const video = videoRef.current;
    if (!host || !video || !activeId) return;
    function measure() {
      if (!host || !video) return;
      if (!video.videoWidth || !video.videoHeight) {
        setBounds({ left: 0, top: 0, width: 0, height: 0 });
        return;
      }
      const hostBox = host.getBoundingClientRect(),
        videoBox = video.getBoundingClientRect();
      if (!hostBox.width || !hostBox.height) return;
      const scale = Math.min(
        videoBox.width / video.videoWidth,
        videoBox.height / video.videoHeight,
      );
      const w = video.videoWidth * scale,
        h = video.videoHeight * scale;
      setBounds({
        left:
          (100 * (videoBox.left - hostBox.left + (videoBox.width - w) / 2)) /
          hostBox.width,
        top:
          (100 * (videoBox.top - hostBox.top + (videoBox.height - h) / 2)) /
          hostBox.height,
        width: (100 * w) / hostBox.width,
        height: (100 * h) / hostBox.height,
      });
    }
    const playback = () => setPlaying(!video.paused);
    measure();
    playback();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    observer.observe(video);
    const styleObserver = new MutationObserver(measure);
    styleObserver.observe(video, {
      attributes: true,
      attributeFilter: ["style", "class"],
    });
    video.addEventListener("loadedmetadata", measure);
    video.addEventListener("resize", measure);
    video.addEventListener("play", playback);
    video.addEventListener("pause", playback);
    return () => {
      observer.disconnect();
      styleObserver.disconnect();
      video.removeEventListener("loadedmetadata", measure);
      video.removeEventListener("resize", measure);
      video.removeEventListener("play", playback);
      video.removeEventListener("pause", playback);
    };
  }, [videoRef, activeId]);
  const matchesFrame = (item: Feedback) =>
    !!item.strokes?.length && onFeedbackFrame(item, activeClip, time);
  const isOwn = (item: Feedback) =>
    item.authorId ? item.authorId === authorId : item.author === author;
  const drawing = playing
    ? undefined
    : focused && matchesFrame(focused)
      ? focused
      : project.feedback.findLast((item) => isOwn(item) && matchesFrame(item));
  const point = (e: ReactPointerEvent<SVGSVGElement>): Point => {
    const box = e.currentTarget.getBoundingClientRect();
    return [
      Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)),
      Math.max(0, Math.min(1, (e.clientY - box.top) / box.height)),
    ];
  };
  function start(e: ReactPointerEvent<SVGSVGElement>) {
    if (
      !allowFeedback ||
      !activeClip ||
      !videoRef.current ||
      e.button !== 0 ||
      !e.isPrimary ||
      pending.current
    )
      return;
    const first = point(e);
    pending.current = {
      pointer: e.pointerId,
      first,
      points: [first],
      strokeId: crypto.randomUUID(),
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: ReactPointerEvent<SVGSVGElement>) {
    const gesture = pending.current,
      video = videoRef.current;
    if (
      !allowFeedback ||
      !gesture ||
      gesture.pointer !== e.pointerId ||
      !activeClip ||
      !video
    )
      return;
    const p = point(e);
    if (!gesture.frame) {
      const box = e.currentTarget.getBoundingClientRect();
      if (
        Math.hypot(
          (p[0] - gesture.first[0]) * box.width,
          (p[1] - gesture.first[1]) * box.height,
        ) < 2
      )
        return;
      if (video.readyState < 2 || video.seeking) {
        pending.current = null;
        notify("Wait for the frame to load before drawing.");
        return;
      }
      video.pause();
      const sourceTime = video.currentTime;
      const at = activeClip.start + sourceTime - activeClip.offset;
      const visible = visibleAt(project, at);
      try {
        gesture.frame = {
          clip: activeClip,
          sourceTime,
          canvas: frameCapture(video),
        };
      } catch {
        pending.current = null;
        notify("This frame could not be captured.");
        return;
      }
      pause(
        visible?.id === activeClip.id && visible.active === activeClip.active
          ? at
          : time,
      );
    }
    gesture.points.push(p);
    setLive([...gesture.points]);
  }
  function finish(e: ReactPointerEvent<SVGSVGElement>) {
    const gesture = pending.current;
    if (!allowFeedback || !gesture || gesture.pointer !== e.pointerId) return;
    pending.current = null;
    setLive([]);
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
    if (!gesture.frame) return;
    const entry = {
      ...gesture.frame,
      stroke: { id: gesture.strokeId, points: gesture.points },
    };
    void postStroke(entry).then((id) => {
      if (id) focus(id);
    });
  }
  const w = videoRef.current?.videoWidth || 1,
    h = videoRef.current?.videoHeight || 1;
  const frameBounds = {
    left: `${bounds.left}%`,
    top: `${bounds.top}%`,
    width: `${bounds.width}%`,
    height: `${bounds.height}%`,
  };
  return (
    <div ref={wrapper} className="rv-drawing-surface">
      {!playing && activeClip && bounds.width > 0 && (
        <FrameTagOverlay
          project={project}
          pending={pendingAnnotations}
          clip={activeClip}
          time={time}
          focusedId={focused?.id}
          width={w}
          height={h}
          style={frameBounds}
        />
      )}
      {activeClip && bounds.width > 0 && (
        <svg
          className="rv-drawing-pad"
          aria-label={
            allowFeedback
              ? "Draw feedback on this frame"
              : "Drawing feedback on this frame"
          }
          role="img"
          viewBox={`0 0 ${w} ${h}`}
          style={{
            pointerEvents: allowFeedback ? undefined : "none",
            ...frameBounds,
          }}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={finish}
          onPointerCancel={finish}
        >
          <title>
            {allowFeedback
              ? "Draw feedback on this frame"
              : "Drawing feedback on this frame"}
          </title>
          <g
            fill="none"
            stroke={strokeColor}
            strokeWidth={w * strokeWidthRatio}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {drawing?.strokes?.map((s) => (
              <polyline key={s.id} points={svgPoints(s.points, w, h)} />
            ))}
            {!playing &&
              activeClip &&
              pendingAnnotations
                .filter((item) => onFeedbackFrame(item, activeClip, time))
                .flatMap((item) => item.strokes ?? [])
                .filter(
                  (stroke) =>
                    !drawing?.strokes?.some((saved) => saved.id === stroke.id),
                )
                .map((stroke) => (
                  <polyline
                    key={stroke.id}
                    points={svgPoints(stroke.points, w, h)}
                  />
                ))}
            {live.length > 0 && <polyline points={svgPoints(live, w, h)} />}
          </g>
        </svg>
      )}
    </div>
  );
}
