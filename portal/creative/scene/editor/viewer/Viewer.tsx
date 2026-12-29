import { Film, Minimize, Upload, X } from "lucide-react";
import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { decodeMessage } from "../media/mediaDom";
import {
  type Clip,
  currentVersion,
  timecode,
  type Version,
} from "../project/types";
import FeedbackWand from "../review/FeedbackWand";
import type { SlipPreview } from "../timeline/SlipClip";
import { DesignIcon } from "../ui/DesignIcon";
import SlipFrames from "./SlipFrames";

type Props = {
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
  clip,
  time,
  playing,
  playbackUrl,
  onFailure,
  onMetadata,
}: {
  clip: Clip;
  time: number;
  playing: boolean;
  playbackUrl: Props["playbackUrl"];
  onFailure: (id: string) => void;
  onMetadata: (id: string, video: HTMLVideoElement) => void;
}) {
  const version = currentVersion(clip);
  const mediaId = version?.mediaId;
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
  const position = clip.offset + time - clip.start;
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
    id = v?.mediaId;
  const [media, setMedia] = useState({ id: "", url: "", error: "" }),
    [failure, setFailure] = useState(""),
    [failedUnderlay, setFailedUnderlay] = useState<string | null>(null),
    [zoom, setZoom] = useState(1),
    [full, setFull] = useState(false);
  const box = useRef<HTMLDivElement>(null),
    [reload, setReload] = useState(0);
  const [viewportRatio, setViewportRatio] = useState(16 / 9);
  const [decoded, setDecoded] = useState({ id: "", ratio: 16 / 9 });
  const canvas = canvasSource ?? v;
  const canvasId = canvas?.mediaId;
  const rememberGeometry = useCallback(
    (id: string, video: HTMLVideoElement) => {
      if (canvasId === id && video.videoHeight > 0)
        setDecoded({ id, ratio: video.videoWidth / video.videoHeight });
    },
    [canvasId],
  );
  const aspect =
    decoded.id === canvasId
      ? decoded.ratio
      : canvas?.width && canvas.height
        ? canvas.width / canvas.height
        : 16 / 9;
  const fitZoom = Math.min(1, viewportRatio / aspect);
  const scale = Math.max(zoom, fitZoom);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setViewportRatio(width / height);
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
    const changed = () => setFull(document.fullscreenElement === box.current);
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  const url = media.id === id ? media.url : undefined;
  const position = clip ? Math.max(0, clip.offset + time - clip.start) : 0;
  const sync = useCallback(() => {
    const el = videoRef.current;
    if (!el || !url || !el.readyState) return;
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
  const [scene, shot] = clip?.name.split("_") ?? [];
  return (
    <section
      aria-label="Media player"
      ref={box}
      className={`sf-viewer${empty ? " is-empty" : ""}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files.length) {
          e.preventDefault();
          onFiles(Array.from(e.dataTransfer.files));
        }
      }}
    >
      <div
        className="sf-picture"
        ref={pictureRef}
        style={{
          aspectRatio: aspect,
          transform: `translate(-50%, -50%) scale(${scale})`,
        }}
      >
        {underlays.map((layer) => (
          <Underlay
            key={`${layer.id}:${reload}`}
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
          data-composite-layer=""
          data-playback-clip={clip?.id}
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
          style={{ visibility: url && !error ? "visible" : "hidden" }}
        />
        <div ref={setHost} className="sf-annotation" />
      </div>
      {clip && (
        <>
          <div className="sf-slate">
            <strong>Scene {scene}</strong>
            <strong>Shot {shot}</strong>
          </div>
          <div className="sf-clock">
            {timecode(time).split(":").join(" : ")}
          </div>
          <div className="sf-credit">Uploaded by: {v?.author}</div>
        </>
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
      {(!clip || error || !url || buffering) && (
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
                    ? "Loading video…"
                    : "No video at the playhead"}
              </output>
            </p>
          )}
        </div>
      )}
      {slipPreview && (
        <SlipFrames key={slipPreview.mediaId} preview={slipPreview} />
      )}
      {postTag && (
        <FeedbackWand
          ownerId={actorId}
          clip={url && !error && !slipPreview ? clip : undefined}
          videoRef={videoRef}
          post={postTag}
          notify={notify}
        />
      )}
      <div className="sf-view-controls">
        <button
          type="button"
          title="Zoom in preview"
          aria-label="Zoom in preview"
          disabled={empty || scale >= 3}
          onClick={() => setZoom(Math.min(3, scale + 0.25))}
        >
          <DesignIcon name="imgFiRrZoomIn" />
        </button>
        <button
          type="button"
          title={full ? "Exit fullscreen" : "Fullscreen"}
          aria-label={full ? "Exit fullscreen" : "Fullscreen"}
          onClick={() =>
            void (
              full
                ? document.exitFullscreen()
                : box.current?.requestFullscreen()
            )?.catch(() => setFailure("Fullscreen is unavailable."))
          }
        >
          {full ? <Minimize /> : <DesignIcon name="imgFiRrExpand" />}
        </button>
        <button
          type="button"
          title="Zoom out preview"
          aria-label="Zoom out preview"
          disabled={empty || scale <= fitZoom + 0.001}
          onClick={() => setZoom(Math.max(fitZoom, scale - 0.25))}
        >
          <DesignIcon name="imgFiRrZoomOut" />
        </button>
      </div>
    </section>
  );
}
