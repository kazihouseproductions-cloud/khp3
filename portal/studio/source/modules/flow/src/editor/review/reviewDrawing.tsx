import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  frameCanvasSize,
  frameCapture,
  frameSourcePoint,
} from "../media/frameCapture";
import { visibleAt } from "../media/mediaPlan";
import type { Clip, Feedback, FrameStroke, Project } from "../project/types";
import FrameTagOverlay from "./FrameTagOverlay";
import {
  type CapturedFrame,
  type DrawnFrame,
  strokeColor,
  strokeWidthRatio,
} from "./frameAnnotations";
import { onFeedbackFrame } from "./reviewCommon";
import {
  brushStyle,
  defaultBrush,
  shapedPoints,
  strokeTextSize,
  type BrushSettings,
} from "./brush";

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
function StrokePreview({
  stroke,
  width,
  height,
}: {
  stroke: FrameStroke;
  width: number;
  height: number;
}) {
  const style = brushStyle(stroke);
  if (stroke.shape === "text" && stroke.text && stroke.points[0])
    return (
      <text
        x={stroke.points[0][0] * width}
        y={stroke.points[0][1] * height}
        dominantBaseline="hanging"
        fill={style.color}
        stroke="none"
        fontFamily="sans-serif"
        fontWeight={600}
        fontSize={strokeTextSize(stroke, width)}
      >
        {stroke.text}
      </text>
    );
  return (
    <polyline
      points={svgPoints(stroke.points, width, height)}
      stroke={style.color}
      strokeWidth={width * style.width}
    />
  );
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
  brush?: BrushSettings;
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
  brush = defaultBrush,
}: DrawingProps) {
  const wrapper = useRef<HTMLDivElement>(null);
  const pending = useRef<Gesture | null>(null);
  const preview49=useRef<SVGPolylineElement>(null),raf49=useRef(0)
  function clear49(){cancelAnimationFrame(raf49.current);raf49.current=0;preview49.current?.removeAttribute('points')}
  useEffect(()=>()=>clear49(),[])
  const [bounds, setBounds] = useState({
    left: 0,
    top: 0,
    width: 0,
    height: 0,
  });
  const [playing, setPlaying] = useState(false);
  const [pictureTransform, setPictureTransform] = useState("none");
  useEffect(() => {
    if (allowFeedback) return;
    const pointerId = pending.current?.pointer;
    const pad = wrapper.current?.querySelector(".rv-drawing-pad");
    if (pointerId !== undefined && pad?.hasPointerCapture(pointerId))
      pad.releasePointerCapture(pointerId);
    pending.current = null;
    clear49();
  }, [allowFeedback]);
  const activeId = activeClip?.active;
  useEffect(() => {
    const host = wrapper.current;
    const video = videoRef.current;
    if (!host || !video || !activeId) {
      setBounds({ left: 0, top: 0, width: 0, height: 0 });
      return;
    }
    function measure() {
      if (!host || !video) return;
      if (!video.videoWidth || !video.videoHeight) {
        setBounds({ left: 0, top: 0, width: 0, height: 0 });
        return;
      }
      const hostBox = host.getBoundingClientRect(),
        pictureBox = (
          video.closest(".sf-picture") ?? video
        ).getBoundingClientRect(),
        canvasSize = frameCanvasSize(video);
      if (!hostBox.width || !hostBox.height) return;
      const scale = Math.min(
        pictureBox.width / canvasSize.width,
        pictureBox.height / canvasSize.height,
      );
      const w = canvasSize.width * scale,
        h = canvasSize.height * scale;
      setPictureTransform(getComputedStyle(video).transform);
      setBounds({
        left:
          (100 *
            (pictureBox.left - hostBox.left + (pictureBox.width - w) / 2)) /
          hostBox.width,
        top:
          (100 * (pictureBox.top - hostBox.top + (pictureBox.height - h) / 2)) /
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
    const picture = video.closest(".sf-picture");
    if (picture)
      styleObserver.observe(picture, {
        attributes: true,
        attributeFilter: [
          "style",
          "class",
          "data-capture-width",
          "data-capture-height",
        ],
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
    const position = videoRef.current
      ? frameSourcePoint(videoRef.current, e.clientX, e.clientY)
      : { x: 0, y: 0 };
    return [
      Math.max(0, Math.min(1, position.x)),
      Math.max(0, Math.min(1, position.y)),
    ];
  };
  function start(e: ReactPointerEvent<SVGSVGElement>) {
    if (allowFeedback) e.stopPropagation();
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
    if (brush.shape === "text") {
      e.preventDefault();
      if (!brush.text?.trim()) {
        notify(
          "Type your text in the drawing toolbar, then click the picture to place it.",
        );
        return;
      }
      const video = videoRef.current;
      try {
        video.pause();
        const sourceTime = video.currentTime;
        const canvas = frameCapture(video);
        pause();
        void postStroke({
          clip: activeClip,
          sourceTime,
          canvas,
          stroke: {
            id: crypto.randomUUID(),
            points: [first],
            ...brush,
            text: brush.text.trim().slice(0, 240),
          },
        }).then((id) => {
          if (id) focus(id);
        });
      } catch (cause) {
        notify(
          cause instanceof Error
            ? cause.message
            : "This frame could not be captured.",
        );
      }
      return;
    }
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
    if(!raf49.current)raf49.current=requestAnimationFrame(()=>{
      raf49.current=0
      if(pending.current===gesture)preview49.current?.setAttribute('points',svgPoints(shapedPoints(gesture.points,brush.shape,video.videoWidth/video.videoHeight),w,h))
    })
  }
  function finish(e: ReactPointerEvent<SVGSVGElement>) {
    const gesture = pending.current;
    if (!allowFeedback || !gesture || gesture.pointer !== e.pointerId) return;
    pending.current = null;
    clear49();
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
    if (!gesture.frame) return;
    const entry = {
      ...gesture.frame,
      stroke: {
        id: gesture.strokeId,
        points: shapedPoints(
          gesture.points,
          brush.shape,
          gesture.frame.canvas.width / gesture.frame.canvas.height,
        ),
        ...brush,
      },
    };
    document.querySelector<HTMLTextAreaElement>('.sf-drawing-caption')?.focus({preventScroll:true})
    void postStroke(entry).then((id) => {
      if (id) focus(id);
    });
  }
  const { width: w, height: h } = videoRef.current
    ? frameCanvasSize(videoRef.current)
    : { width: 1, height: 1 };
  const frameBounds = {
    left: `${bounds.left}%`,
    top: `${bounds.top}%`,
    width: `${bounds.width}%`,
    height: `${bounds.height}%`,
    transform: pictureTransform,
    transformOrigin: "50% 50%",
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
            pointerEvents: allowFeedback ? "all" : "none",
            touchAction: "none",
            cursor: allowFeedback ? "crosshair" : undefined,
            ...frameBounds,
          }}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={finish}
          onPointerCancel={() => {
            pending.current = null;
            clear49();
          }}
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
              <StrokePreview key={s.id} stroke={s} width={w} height={h} />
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
                  <StrokePreview
                    key={stroke.id}
                    stroke={stroke}
                    width={w}
                    height={h}
                  />
                ))}
            <polyline ref={preview49} stroke={brush.color} strokeWidth={w*brush.width}/>
          </g>
        </svg>
      )}
    </div>
  );
}
