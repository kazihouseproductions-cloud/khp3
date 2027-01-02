import { useMediaUrl } from "../review/reviewCommon";
import { bufferWindow } from "../media/buffering.mjs";
import { Film, MessageSquarePlus, Minimize, Upload, X } from "lucide-react";
import {
  type RefObject,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { InformationField } from "../workspace/studioState";
import { decodeMessage } from "../media/mediaDom";
import { frameSourcePoint, frameCapture } from "../media/frameCapture";
import {
  type Clip,
  currentVersion,
  timecode,
  type Version,
  type Project,
} from "../project/types";
import {
  personColor,
  personInitials,
  shotCode,
  stageColor,
  stageLabel,
  feedbackStatusLabel,
} from "../project/workflow";
import { sceneColor } from "../timeline/sceneColors";
import { shotReviewStatus } from "../project/shotWorkflow";
import type { TaggedFrame } from "../review/frameAnnotations";
import { ReviewSymbol } from "../workspace/StudioControls";
import FeedbackWand from "../review/FeedbackWand";
import type { SlipPreview } from "../timeline/SlipClip";
import { DesignIcon } from "../ui/DesignIcon";
import SlipFrames from "./SlipFrames";
import {
  clipOpacity,
  clipVideoStyle,
  readClipSpec,
} from "../project/clipSpecs";

type Props = {
  project?: Project;
  information?: "minimal" | "standard" | "detailed";
  overlay?: ReactNode;
  comparing?: boolean;
  desaturated?: boolean;
  allowPointClick?: boolean;
  informationFields?: InformationField[];
  simpleView?: boolean;
  controlsHost?: HTMLElement | null;
  pause?: () => void;
  onQuickComment?:()=>void;
  onPlaceFeedback?: (id: string, x: number, y: number) => void;
  onTextTag?: (label: string) => void;
  actorId: string;
  underlays: Clip[];
  clip?: Clip;
  canvasSource?: Version;
  time: number;
  playing: boolean;
  buffering: boolean;
  slipPreview: SlipPreview | null;
  empty: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  pictureRef: RefObject<HTMLDivElement | null>;
  playbackUrl: (id: string) => Promise<string>;
  setHost: (el: HTMLDivElement | null) => void;
  onFiles: (files: File[]) => void;
  pick: () => void;
  review: string;
  closeReview: () => void;
  postTag?: React.ComponentProps<typeof FeedbackWand>["post"];
  notify: (message: string) => void;
};

function Underlay({
  project,
  clip,
  time,
  playing,
  playbackUrl,
  onFailure,
  onMetadata,
}: {
  project?: Project;
  clip: Clip;
  time: number;
  playing: boolean;
  playbackUrl: Props["playbackUrl"];
  onFailure: (id: string) => void;
  onMetadata: (id: string, video: HTMLVideoElement) => void;
}) {
  const version = currentVersion(clip);
  const mediaId = version?.projectFiles?.find(
    (f) => f.id === version.highResPreview,
  )?.video
    ? version.highResPreview
    : version?.mediaId;
  const [media, setMedia] = useState({ id: "", url: "" });
  const url = media.id === mediaId ? media.url : "";
  const clipId = clip.id;
  useEffect(() => {
    if (!mediaId) return;
    let live = true;
    playbackUrl(mediaId).then(
      (source) => {
        if (live) setMedia({ id: mediaId, url: source });
      },
      () => {
        if (live) onFailure(clipId);
      },
    );
    return () => {
      live = false;
    };
  }, [mediaId, clipId, playbackUrl, onFailure]);
  const ref = useRef<HTMLVideoElement>(null);
  const position = clip.offset + (time - clip.start) * (clip.speed ?? 1);
  const sync = useCallback(() => {
    const video = ref.current;
    if (!video?.readyState || !url) return;
    if (!playing) video.pause();
    if (
      !video.seeking &&
      Math.abs(video.currentTime - position) > (playing ? 0.18 : 0.012)
    )
      video.currentTime = Math.max(0, position);
    if (playing && video.paused && !video.ended)
      void video.play().catch((error) => {
        if (error.name !== "AbortError") onFailure(clipId);
      });
  }, [position, playing, url, onFailure, clipId]);
  useEffect(sync, [sync]);
  return (
    <video
      ref={ref}
      data-composite-layer=""
      data-playback-clip={clipId}
      data-sf-spec={JSON.stringify(readClipSpec(project, clip.id))}
      data-sf-speed={clip.speed ?? 1}
      data-sf-offset={clip.offset}
      data-sf-length={clip.length}
      data-sf-opacity={clipOpacity(readClipSpec(project, clip.id), clip, time)}
      style={clipVideoStyle(readClipSpec(project, clip.id), clip, time)}
      src={url || undefined}
      muted
      playsInline
      preload="auto"
      onLoadedMetadata={({ currentTarget }) => {
        if (mediaId) onMetadata(mediaId, currentTarget);
      }}
      onLoadedData={sync}
      onSeeked={sync}
      onError={() => {
        if (url) onFailure(clipId);
      }}
      aria-label={`Underlying footage from ${clip.name}`}
    />
  );
}
export default function Viewer({
  simpleView = false,
  project,
  information = "standard",
  overlay,
  comparing = false,
  desaturated = false,
  allowPointClick = true,
  informationFields = ["shot", "stage", "version", "status", "movieTime"],
  controlsHost,
  pause,
  onQuickComment,onPlaceFeedback,
  onTextTag,
  actorId,
  underlays,
  clip,
  canvasSource,
  time,
  playing,
  buffering,
  slipPreview,
  empty,
  videoRef,
  pictureRef,
  playbackUrl,
  setHost,
  onFiles,
  pick,
  review,
  closeReview,
  postTag,
  notify,
}: Props) {
  const v = clip && currentVersion(clip),
    highRes = v?.projectFiles?.find((f) => f.id === v.highResPreview),
    id = highRes?.video ? highRes.id : v?.mediaId;
  const stillUrl = useMediaUrl(highRes?.image ? highRes.id : undefined);
  const shows = (field: InformationField) => informationFields.includes(field);
  const [media, setMedia] = useState({ id: "", url: "", error: "" }),
    [failure, setFailure] = useState(""),
    [failedUnderlay, setFailedUnderlay] = useState<string | null>(null),
    [pan, setPan] = useState({ x: 0, y: 0 }),
    [zoom, setZoom] = useState(0),
    [full, setFull] = useState(false);
  const box = useRef<HTMLDivElement>(null),
    [reload, setReload] = useState(0);
  const [viewportRatio, setViewportRatio] = useState(16 / 9);
  const [pointNote, setPointNote] = useState<{
    frame: Omit<TaggedFrame, "frameTag">;
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!(e.target as Element).closest(".sf-point-editor"))
        setPointNote(null);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, []);
  const [pointText, setPointText] = useState("");
  const [placeNote, setPlaceNote] = useState(false);
  useEffect(() => {
    if (!postTag) {
      setPlaceNote(false);
      setPointNote(null);
      setPointText("");
    }
  }, [!!postTag]);
  const pointerStart = useRef<{ x: number; y: number; moved: boolean } | null>(
    null,
  );
  const [decoded, setDecoded] = useState({
    id: "",
    ratio: 16 / 9,
    width: 1280,
    height: 720,
  });
  const canvas = canvasSource ?? v;
  const canvasId = canvas?.mediaId;
  const rememberGeometry = useCallback(
    (id: string, video: HTMLVideoElement) => {
      if (canvasId === id && video.videoHeight > 0)
        setDecoded({
          id,
          ratio: video.videoWidth / video.videoHeight,
          width: video.videoWidth,
          height: video.videoHeight,
        });
    },
    [canvasId],
  );
  const [rootHeight, setRootHeight] = useState(720);
  const [w, h] = String(project?.workspaceSettings?.resolution || "")
    .split("x")
    .map(Number);
  const aspect =
    w && h
      ? w / h
      : decoded.id === canvasId
        ? decoded.ratio
        : canvas?.width && canvas.height
          ? canvas.width / canvas.height
          : 16 / 9;
  const fitZoom = Math.min(1, viewportRatio / aspect);
  const logicalClip =
    clip && (project?.clips.find((item) => item.id === clip.id) ?? clip);
  const spec = readClipSpec(project, clip?.id);
  const [codes46,show46]=useState(localStorage.codes46!=='no')
  useEffect(()=>{const sync=()=>show46(localStorage.codes46!=='no');window.addEventListener('codes46',sync);return()=>window.removeEventListener('codes46',sync)},[])
  const adjacent46=logicalClip&&project&&spec.transition46?project.clips.find(c=>{
    if(c.id===logicalClip.id||c.layerId!==logicalClip.layerId||c.spacer)return false
    const v=currentVersion(c);if(!v?.mediaId)return false
    const head=logicalClip.start,end=head+logicalClip.length,s=c.speed||1
    return (time>=head&&time<head+spec.fadeIn&&Math.abs(c.start+c.length-head)<.001&&c.offset+(c.length+spec.fadeIn)*s<=v.duration)||(time<end&&time>=end-spec.fadeOut&&Math.abs(c.start-end)<.001&&c.offset>=spec.fadeOut*s)
  }):null
  const natural =
    (h || canvas?.height || (decoded.id === canvasId ? decoded.height : 720)) /
    rootHeight;
  const scale = simpleView || zoom === 0 ? fitZoom : natural * zoom;
  useEffect(() => {
    setZoom(0);
    setPan({ x: 0, y: 0 });
  }, [simpleView, w, h]);
  useEffect(() => {
    const el = box.current;
    if (!el || simpleView) return;
    function wheel(e: WheelEvent) {
      if (
        !el ||
        !(e.target instanceof Element) ||
        e.target.closest(
          "button,select,input,textarea,.sf-wand-menu,[role=dialog]",
        )
      )
        return;
      e.preventDefault();
      const r = el.getBoundingClientRect(),
        next = Math.max(
          0.05,
          Math.min(6, (scale / natural) * Math.exp(-e.deltaY * 0.0018)),
        ),
        k = (next * natural) / scale;
      const x = e.clientX - r.left - r.width / 2,
        y = e.clientY - r.top - r.height / 2;
      setPan((p) => ({ x: x - (x - p.x) * k, y: y - (y - p.y) * k }));
      setZoom(next);
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [scale, natural, simpleView]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) {
        setViewportRatio(width / height);
        setRootHeight(height);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Retry must reload even when the media ID is unchanged.
  useEffect(() => {
    let alive = true;
    setFailure("");
    if (id)
      playbackUrl(id)
        .then((url) => {
          if (alive) setMedia({ id, url, error: "" });
        })
        .catch((e) => {
          if (alive) setMedia({ id, url: "", error: e.message });
        });
    return () => {
      alive = false;
    };
  }, [id, reload, playbackUrl]);
  useEffect(() => {
    const changed = () =>
      setFull(
        !!document.fullscreenElement &&
          !!box.current &&
          document.fullscreenElement.contains(box.current),
      );
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  const url = media.id === id ? media.url : undefined;
  const [buffer, setBuffer] = useState({ahead: 0, target: 3, waiting: false});
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !url) return;
    const update = () => {
      const waiting = video.readyState < 2 || (video.readyState < 3 && playing);
      const stats = bufferWindow(video.buffered, video.currentTime, video.duration);
      setBuffer({ ...stats, waiting });
    };
    const events = ["loadstart", "progress", "waiting", "canplay", "loadeddata", "playing", "seeked"];
    for (const event of events) video.addEventListener(event, update);
    update();
    return () => { for (const event of events) video.removeEventListener(event, update); };
  }, [url, videoRef, playing]);
  const position = clip
    ? Math.max(0, clip.offset + (time - clip.start) * (clip.speed ?? 1))
    : 0;
  const sync = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    // At an exclusive out point the current clip disappears. The browser
    // may still have the preceding video buffered, including its audio.
    if (!url) {
      el.pause();
      return;
    }
    if (!el.readyState) return;
    if (!playing) el.pause();
    const goal = Math.min(
      position,
      Math.max(
        0,
        (Number.isFinite(el.duration) ? el.duration : position + 1) - 0.001,
      ),
    );
    if (
      !el.seeking &&
      Math.abs(el.currentTime - goal) > (playing ? 0.18 : 0.012)
    )
      el.currentTime = goal;
    if (playing && el.paused && !el.ended)
      el.play().catch((err) => {
        if (err.name !== "AbortError")
          setFailure(
            "Playback could not start. Pause and press Play to retry.",
          );
      });
  }, [videoRef, url, position, playing]);
  useEffect(sync, [sync]);
  const underlay = underlays.find((layer) => layer.id === failedUnderlay);
  const error =
    failure ||
    (media.id === id && media.error) ||
    (underlay &&
      `Could not play the underlying footage from ${underlay.name}.`);
  const code = shotCode(clip?.name || "");
  function startPointNote(event: MouseEvent, dragged = false) {
    if (
      !postTag ||
      !clip ||
      !url ||
      error ||
      comparing ||
      (!dragged &&
        ((!allowPointClick && !placeNote) || pointerStart.current?.moved)) ||
      (event.target as Element).closest("button,input,textarea,select,form")
    )
      return;
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.seeking) {
      notify("Wait for the frame to load before placing feedback.");
      return;
    }
    const { x, y } = frameSourcePoint(video, event.clientX, event.clientY);
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    try {
      const canvas = frameCapture(video);
      pause?.();
      const outer = box.current!.getBoundingClientRect();
      setPointText("");
      setPointNote({
        frame: { clip, sourceTime: video.currentTime, canvas },
        x,
        y,
        left: Math.min(
          65,
          Math.max(3, ((event.clientX - outer.left) / outer.width) * 100),
        ),
        top: Math.min(
          65,
          Math.max(12, ((event.clientY - outer.top) / outer.height) * 100),
        ),
      });
      setPlaceNote(false);
    } catch (cause) {
      notify(
        cause instanceof Error ? cause.message : "Could not capture the frame.",
      );
    }
  }
  // DrawingSurface is a React portal. Native capture keeps picture interactions
  // consistent whether the pointer hits the video, annotations, or the note tool.
  useEffect(() => {
    const element = pictureRef.current;
    if (!element) return;
    const start = (event: PointerEvent) => {
      pointerStart.current = {
        x: event.clientX,
        y: event.clientY,
        moved: false,
      };
    };
    const move = (event: PointerEvent) => {
      const p = pointerStart.current;
      if (p && Math.hypot(event.clientX - p.x, event.clientY - p.y) > 3)
        p.moved = true;
    };
    const click = (event: MouseEvent) => startPointNote(event);
    const over = (event: DragEvent) => {
      if (
        event.dataTransfer?.types.includes(
          "application/x-sceneflow-feedback",
        ) ||
        event.dataTransfer?.types.includes("Files")
      ) {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
      }
    };
    const drop = (event: DragEvent) => {
      const data = event.dataTransfer;
      if (!data) return;
      const raw = data.getData("application/x-sceneflow-feedback");
      if (raw && onPlaceFeedback) {
        event.preventDefault();
        event.stopPropagation();
        try {
          const { id } = JSON.parse(raw),
            video = videoRef.current;
          if (typeof id !== "string" || !video?.videoWidth) return;
          const { x, y } = frameSourcePoint(
            video,
            event.clientX,
            event.clientY,
          );
          if (x >= 0 && x <= 1 && y >= 0 && y <= 1) onPlaceFeedback(id, x, y);
        } catch {
          notify("This feedback could not be placed.");
        }
      } else if (data.files.length) {
        event.preventDefault();
        event.stopPropagation();
        onFiles(Array.from(data.files));
      }
    };
    element.addEventListener("pointerdown", start, true);
    element.addEventListener("pointermove", move, true);
    element.addEventListener("click", click, true);
    element.addEventListener("dragover", over, true);
    element.addEventListener("drop", drop, true);
    return () => {
      element.removeEventListener("pointerdown", start, true);
      element.removeEventListener("pointermove", move, true);
      element.removeEventListener("click", click, true);
      element.removeEventListener("dragover", over, true);
      element.removeEventListener("drop", drop, true);
    };
  });
  return (
    <section
      aria-label="Media player"
      ref={box}
      className={`sf-viewer${empty ? " is-empty" : ""}${comparing ? " is-comparing" : ""}${placeNote ? " is-placing-note" : ""}${playing ? " is-playing" : ""}${desaturated ? " is-desaturated" : ""}`}
      onDragOver={(e) => {
        if (
          e.dataTransfer.types.includes("application/x-new-picture-note") ||
          e.dataTransfer.types.includes("Files")
        )
          e.preventDefault();
      }}
      onDrop={(e) => {
        if (e.dataTransfer.types.includes("application/x-new-picture-note")) {
          e.preventDefault();
          e.stopPropagation();
          startPointNote(e.nativeEvent, true);
          return;
        }
        if (e.dataTransfer.files.length) {
          e.preventDefault();
          onFiles(Array.from(e.dataTransfer.files));
        }
      }}
    >
      <div
        className="sf-picture"
        onPointerDown={(e) => {
          if (
            simpleView ||
            e.button !== 0 ||
            placeNote ||
            comparing ||
            (e.target as HTMLElement).closest(
              "button,input,textarea,canvas,.rv-drawing-pad,.rv-drawing-surface,[data-drawing]",
            )
          )
            return;
          const el = e.currentTarget,
            x = e.clientX - pan.x,
            y = e.clientY - pan.y;
          el.setPointerCapture(e.pointerId);
          el.onpointermove = (ev) => {
            if (ev.buttons) setPan({ x: ev.clientX - x, y: ev.clientY - y });
          };
          el.onlostpointercapture = () => {
            el.onpointermove = null;
          };
        }}
        ref={pictureRef}
        data-capture-width={
          canvas?.width ||
          (decoded.id === canvasId ? decoded.width : Math.round(720 * aspect))
        }
        data-capture-height={
          canvas?.height || (decoded.id === canvasId ? decoded.height : 720)
        }
        style={{
          aspectRatio: aspect,
          width: "auto",
          height: "100%",
          maxHeight: "none",
          maxWidth: "none",
          transform: `translate(-50%, -50%) translate(${pan.x}px,${pan.y}px) scale(${scale})`,
        }}
      >
        {(adjacent46?[...underlays,adjacent46]:underlays).map((layer) => (
          <Underlay
            key={`${layer.id}:${reload}`}
            project={project}
            clip={layer}
            time={time}
            playing={playing}
            playbackUrl={playbackUrl}
            onFailure={setFailedUnderlay}
            onMetadata={rememberGeometry}
          />
        ))}
        {/* biome-ignore lint/a11y/useMediaCaption: Source videos are local review material. */}
        <video
          ref={videoRef}
          muted={!!clip?.silent39||!!clip?.versions.some(v=>v.id===clip.soundId)||!!project?.layers.find((l) => l.id === clip?.layerId)?.muted}
          data-composite-layer=""
          data-playback-clip={v?.mediaId ? clip?.id : undefined}
          data-sf-spec={JSON.stringify(spec)}
          data-sf-speed={clip?.speed ?? 1}
          data-sf-offset={clip?.offset}
          data-sf-length={clip?.length}
          data-sf-opacity={
            logicalClip ? clipOpacity(spec, logicalClip, time) : 1
          }
          src={url || undefined}
          preload="auto"
          playsInline
          onLoadedMetadata={({ currentTarget }) => {
            if (id) rememberGeometry(id, currentTarget);
          }}
          onLoadedData={sync}
          onSeeked={sync}
          onError={() => {
            if (url) setFailure(decodeMessage(v?.filename ?? "Video"));
          }}
          style={{
            visibility: url && !error ? "visible" : "hidden",
            ...(logicalClip ? clipVideoStyle(spec, logicalClip, time) : {}),
          }}
        />
        {stillUrl && (
          <img
            alt="High-resolution playback"
            draggable={false}
            src={stillUrl}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "contain",
              pointerEvents: "none",
              ...(logicalClip ? clipVideoStyle(spec, logicalClip, time) : {}),
            }}
          />
        )}
        <div ref={setHost} className="sf-annotation" />
        {placeNote && <div className="sf-point-note-hit" />}
      </div>
      {clip && information !== "minimal" && (
        <div className="sf-corner-overlay">
          <div
            className={`sf-viewer-slate ${information === "detailed" ? "is-detailed" : ""}`}
          >
            {codes46 && shows("shot") && (
              <span className="sf-shot-code">
                <b style={{ background: sceneColor(code.scene, {}) }}>
                  {code.scene}
                </b>
                {code.shot && <strong> - {code.shot}</strong>}
              </span>
            )}
            {shows("stage") && (
              <span
                className="sf-viewer-stage"
                style={{ color: stageColor(v?.stage, project) }}
              >
                {stageLabel(v?.stage, project)}
              </span>
            )}
            {shows("version") && (
              <span>
                {v
                  ? `V${clip.versions.findIndex((version) => version.id === v.id) + 1}`
                  : "Gap"}
              </span>
            )}
            {shows("status") && (
              <span
                className={`sf-overlay-status is-${project ? shotReviewStatus(project, clip) : v?.reviewStatus || "pending"}`}
              >
                <ReviewSymbol
                  status={
                    project ? shotReviewStatus(project, clip) : v?.reviewStatus
                  }
                  size={16}
                />
                {feedbackStatusLabel(
                  project
                    ? shotReviewStatus(project, clip)
                    : v?.reviewStatus || "pending",
                )}
              </span>
            )}
            {shows("uploader") && v && (
              <span className="sf-viewer-author">
                <i
                  style={{
                    background: personColor(v?.authorId || v?.author || ""),
                  }}
                >
                  {personInitials(v.author || "?")}
                </i>
                {v.author}
              </span>
            )}
            {shows("date") && v?.created && (
              <time
                className="sf-viewer-date"
                dateTime={new Date(v.created).toISOString()}
              >
                {new Date(v.created).toLocaleDateString(undefined, {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </time>
            )}
          </div>
          <div className="sf-clock">
            {shows("movieTime") && <span>TC {timecode(time)}</span>}
            {shows("shotTime") && (
              <span>Shot TC {timecode(Math.max(0, time - clip.start))}</span>
            )}
          </div>
        </div>
      )}
      {review && (
        <button
          type="button"
          onClick={closeReview}
          className="sf-version-review"
        >
          {review}
          <X size={13} />
        </button>
      )}
      {(!clip || error || !url || buffering || buffer.waiting) && (
        <div className="sf-preview-message">
          {empty ? (
            <>
              <span className="sf-film">
                <Film size={29} strokeWidth={1.4} />
              </span>
              <h1>Your timeline is empty</h1>
              <p>Drop video clips here to start your storyboard.</p>
              <button className="sf-primary" onClick={pick} type="button">
                <Upload size={14} /> Add clips
              </button>
            </>
          ) : error ? (
            <>
              <strong>Video unavailable</strong>
              <p>{error}</p>
              <button
                type="button"
                onClick={() => {
                  for (const video of pictureRef.current?.querySelectorAll(
                    "video[data-playback-clip]",
                  ) ?? [])
                    (video as HTMLVideoElement).load();
                  setFailedUnderlay(null);
                  setReload((x) => x + 1);
                }}
              >
                Retry
              </button>
            </>
          ) : (
            <p>
              <output>
                {buffering
                  ? "Buffering video…"
                  : clip
                    ? v
                      ? "Loading video…"
                      : "Gap"
                    : "No video at the playhead"}
              </output>
              {clip && v && (
                <span style={{display:"grid",gap:6,justifyItems:"center",marginTop:8}}>
                  <progress aria-label="Video buffered ahead" max={buffer.target}
                    value={url ? Math.min(buffer.ahead, buffer.target) : undefined}
                    style={{width:190,accentColor:"#56d6b0"}} />
                  {url && <small>{buffer.ahead.toFixed(1)} s ready ahead</small>}
                </span>
              )}
            </p>
          )}
        </div>
      )}
      {slipPreview && (
        <SlipFrames key={slipPreview.mediaId} preview={slipPreview} />
      )}
      {overlay}
      {postTag && (
        <FeedbackWand
          ownerId={actorId}
          clip={!slipPreview ? clip : undefined}
          time={time}
          videoRef={videoRef}
          post={postTag}
          onTextTag={onTextTag}
          notify={notify}
        />
      )}
      {postTag && pointNote && (
        <form
          className="sf-point-editor"
          style={{ left: `${pointNote.left}%`, top: `${pointNote.top}%` }}
          onClick={(e) => e.stopPropagation()}
          onSubmit={(e) => {
            e.preventDefault();
            if (!pointText.trim() || !postTag) return;
            const { frame, x, y } = pointNote;
            postTag({
              ...frame,
              frameTag: {
                label: pointText.trim(),
                x,
                y,
                sourcePixelsPerUnit: Math.max(1, frame.canvas.width / 900),
              },
            });
            setPointNote(null);
            setPointText("");
          }}
        >
          <textarea
            aria-label="Feedback at this position"
            autoFocus
            placeholder="Write feedback here…"
            maxLength={1000}
            value={pointText}
            onChange={(e) => setPointText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setPointNote(null);
            }}
          />
          <div>
            <button type="button" onClick={() => setPointNote(null)}>
              Cancel
            </button>
            <button type="submit" disabled={!pointText.trim()}>
              Post feedback
            </button>
          </div>
        </form>
      )}
      {controlsHost &&
        createPortal(
          <div className="sf-view-controls sf-view-controls-below">
            {!simpleView && (
              <select
                aria-label="Picture zoom"
                onPointerDown={() => {
                  if (zoom === 0) setPan({ x: 0, y: 0 });
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && zoom === 0) setPan({ x: 0, y: 0 });
                }}
                title="Fit shows the complete frame. 100% uses the project pixel dimensions."
                value={zoom}
                onChange={(e) => {
                  setZoom(+e.target.value);
                  setPan({ x: 0, y: 0 });
                }}
              >
                <option value={0}>Fit</option>
                {zoom !== 0 && ![0.5, 0.75, 1, 1.5, 2].includes(zoom) && (
                  <option value={zoom}>{Math.round(zoom * 100)}%</option>
                )}
                {[0.5, 0.75, 1, 1.5, 2].map((n) => (
                  <option key={n} value={n}>
                    {n * 100}%
                  </option>
                ))}
              </select>
            )}
            {postTag && !comparing && (
              <button
                type="button"
                aria-label="Place feedback on the picture"
                aria-pressed={placeNote}
                title="Write feedback, then click the picture to mark a point"
                disabled={!url}
                onClick={onQuickComment||(() => setPlaceNote(!placeNote))}
              >
                <MessageSquarePlus size={17} />
              </button>
            )}
            <button
              type="button"
              title={full ? "Exit fullscreen" : "Fullscreen"}
              aria-label={full ? "Exit fullscreen" : "Fullscreen"}
              onClick={() =>
                void (
                  full
                    ? document.exitFullscreen()
                    : (
                        box.current?.closest(".sf-program-monitor") ??
                        box.current
                      )?.requestFullscreen()
                )?.catch(() => setFailure("Fullscreen is unavailable."))
              }
            >
              {full ? <Minimize /> : <DesignIcon name="imgFiRrExpand" />}
            </button>
          </div>,
          controlsHost,
        )}
    </section>
  );
}
