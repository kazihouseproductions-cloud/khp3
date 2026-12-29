import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { Clip, Project, Version } from "../project/types";
import { stageColor, stageLabel } from "../project/workflow";
import type {
  ComparisonMode,
  ComparisonSelection,
} from "../workspace/studioState";
import {
  comparisonFrame,
  comparisonLayers,
  comparisonOffset,
  comparisonOpacity,
} from "./comparisonLayers";
import "./comparisonReview.css";
import { clipVideoStyle, readClipSpec } from "../project/clipSpecs";

function SyncedVersion({
  project,
  version,
  clip,
  time,
  playing,
  playbackUrl,
  alignment = 0,
}: {
  project: Project;
  version: Version;
  clip: Clip;
  time: number;
  playing: boolean;
  playbackUrl: (id: string) => Promise<string>;
  alignment?: number;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [media, setMedia] = useState({ id: "", url: "", failed: false });
  const url = media.id === version.mediaId ? media.url : "";
  useEffect(() => {
    let live = true;
    playbackUrl(version.mediaId).then(
      (url) => {
        if (live) setMedia({ id: version.mediaId, url, failed: false });
      },
      () => {
        if (live) setMedia({ id: version.mediaId, url: "", failed: true });
      },
    );
    return () => {
      live = false;
    };
  }, [version.mediaId, playbackUrl]);
  const frame = comparisonFrame(clip, version, time, alignment);
  const position = frame.time;
  const sourcePlaying = playing && frame.inRange;
  const sync = useCallback(() => {
    const video = ref.current;
    if (!video?.readyState || !url) return;
    if (!sourcePlaying) video.pause();
    const goal = Math.min(position, Math.max(0, video.duration - 0.004));
    if (
      !video.seeking &&
      Math.abs(video.currentTime - goal) > (sourcePlaying ? 0.12 : 0.012)
    )
      video.currentTime = goal;
    if (sourcePlaying && video.paused && !video.ended)
      void video.play().catch(() => {});
  }, [position, sourcePlaying, url]);
  useEffect(sync, [sync]);
  return (
    <>
      {media.failed ? (
        <span className="sf-compare-error">Version unavailable</span>
      ) : (
        <video
          ref={ref}
          src={url || undefined}
          aria-label={`Compare ${version.displayName || version.filename}`}
          data-sf-spec={JSON.stringify(readClipSpec(project, clip.id))}
          muted
          playsInline
          preload="auto"
          style={clipVideoStyle(readClipSpec(project, clip.id), clip, time)}
          onLoadedData={sync}
          onSeeked={sync}
          onError={() => setMedia((m) => ({ ...m, failed: true }))}
        />
      )}
    </>
  );
}

export default function ComparisonView({
  project,
  clip,
  selection,
  mode,
  time,
  playing,
  playbackUrl,
  close,
}: {
  project: Project;
  clip: Clip;
  selection: ComparisonSelection;
  mode: ComparisonMode;
  setMode: (mode: ComparisonMode) => void;
  onSelect: (selection: ComparisonSelection) => void;
  time: number;
  playing: boolean;
  playbackUrl: (id: string) => Promise<string>;
  close: () => void;
}) {
  const amount = Math.max(0, Math.min(100, selection.amount ?? 50));
  const a = clip.versions.find((v) => v.id === selection.a);
  const b = clip.versions.find((v) => v.id === selection.b);
  if (!a || !b) return null;
  const hidden = selection.hidden ?? [];
  const visible = (version: Version) => !hidden.includes(version.id);
  const label = (v: Version) =>
    v.displayName ||
    `V${clip.versions.findIndex((item) => item.id === v.id) + 1} · ${stageLabel(v.stage, project)}`;
  const stacked = comparisonLayers(clip.versions, selection);
  function pane(version: Version, role: string, style?: React.CSSProperties) {
    return (
      <div
        key={`${role}-${version.id}`}
        className={`sf-compare-pane sf-compare-${role}`}
        data-feedback-version={version.id}
        style={
          {
            opacity: comparisonOpacity(selection, version.id) / 100,
            ...style,
            "--compare-stage": stageColor(version.stage, project),
          } as React.CSSProperties
        }
      >
        <SyncedVersion
          project={project}
          version={version}
          clip={clip}
          time={time}
          playing={playing}
          playbackUrl={playbackUrl}
          alignment={comparisonOffset(selection, version.id)}
        />
        <span className="sf-compare-label">
          {role === "a" ? "A · " : role === "b" ? "B · " : ""}
          {label(version)}
        </span>
      </div>
    );
  }
  const aStyle =
    mode === "wipe-v"
      ? { clipPath: `inset(0 ${100 - amount}% 0 0)` }
      : mode === "wipe-h"
        ? { clipPath: `inset(0 0 ${100 - amount}% 0)` }
        : mode === "opacity"
          ? {
              opacity:
                ((amount / 100) * comparisonOpacity(selection, a.id)) / 100,
            }
          : mode === "difference"
            ? { mixBlendMode: "difference" as const }
            : undefined;
  return (
    <div className="sf-comparison" aria-label="Version comparison">
      <div className="sf-comparison-toolbar sf-comparison-minimal">
        <button
          type="button"
          className="sf-comparison-close"
          onClick={close}
          aria-label="Close comparison"
          title="Close comparison (Escape)"
        >
          <X size={16} />
          <span>Close comparison</span>
        </button>
      </div>
      <div className={`sf-compare-surface mode-${mode}`}>
        {mode === "stack" ? (
          stacked
            .filter(visible)
            .map((version, index) => pane(version, `stack-${index}`))
        ) : (
          <>
            {visible(b) && pane(b, "b")}
            {visible(a) && pane(a, "a", visible(b) ? aStyle : undefined)}
          </>
        )}
        {!visible(a) && !visible(b) && mode !== "stack" && (
          <div className="sf-comparison-hidden">
            Both versions are hidden. Show a layer in Versions.
          </div>
        )}
        {(mode === "wipe-v" || mode === "wipe-h") &&
          visible(a) &&
          visible(b) && (
            <div
              className={`sf-wipe-line ${mode === "wipe-h" ? "horizontal" : ""}`}
              style={
                mode === "wipe-v"
                  ? { left: `${amount}%` }
                  : { top: `${amount}%` }
              }
            />
          )}
      </div>
    </div>
  );
}
