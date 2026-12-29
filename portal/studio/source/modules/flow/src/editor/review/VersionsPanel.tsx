import {Audio39,Media39} from '../../../Audio39'
import { VersionFiles } from "./reviewDetails";
import {
  Check,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Columns2,
  Contrast,
  Eye,
  EyeOff,
  FileVideo,
  GitCompareArrows,
  Info,
  Layers,
  PanelTop,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Upload,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { type CSSProperties, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { PlatformSnapshot } from "../../lib/platform";
import { activateVersion } from "../project/activateVersion";
import { mediaUrl } from "../project/storage";
import {
  type Clip,
  type DropTarget,
  type Edit,
  type Feedback,
  type Project,
  type ReviewStatus,
  type Version,
  timecode,
} from "../project/types";
import {
  canApproveReview,
  canCompleteReview,
  canEditTimeline,
  feedbackStatusLabel,
  feedbackShotTime,
  stageColor,
  stageDefinitions,
  stageLabel,
  withFeedbackTimecodes,
} from "../project/workflow";
import type {
  ComparisonMode,
  ComparisonSelection,
} from "../workspace/studioState";
import { FeedbackStatusIcon } from "./reviewCards";
import ShotLabel from "./ShotLabel";
import {
  comparisonPair,
  groupedVersions,
  newestVersions,
} from "./versionOrder";
import {
  comparisonLayers,
  comparisonOffset,
  comparisonOpacity,
  reorderComparison,
} from "../viewer/comparisonLayers";
import { comparisonInPoint } from "../viewer/comparisonTime";
import "./versionsPanel.css";

export interface VersionsPanelProps {
  project: Project;
  clip?: Clip;
  edit: Edit;
  author: string;
  actor?: PlatformSnapshot["actor"];
  pick: (target: DropTarget) => void;
  readOnly?: boolean;
  onCompare?: (clipId: string, versionA: string, versionB: string) => void;
  onCompareMode?: (
    clipId: string,
    versionA: string,
    versionB: string,
    mode: ComparisonMode,
  ) => void;
  comparisonMode?: ComparisonMode;
  comparisonSelection?: ComparisonSelection | null;
  onComparisonChange?: (selection: ComparisonSelection) => void;
  onVersionVisibility?: (
    clipId: string,
    versionId: string,
    visible: boolean,
  ) => void;
  onPreview?: (clipId: string, versionId: string) => void;
  onClearPreview?: () => void;
  previewVersionId?: string;
  onVersionSelected?: () => void;
  onSubmitVersion?: (clipId: string, versionId: string) => void;
  onFeedback?: (id: string) => void;
}

const versionName = (version: Version, index: number, _project: Project) =>
  `V${index + 1}${version.displayName?.trim() ? ` · ${version.displayName.trim()}` : ""}`;
const dateLabel = (created: number) =>
  new Date(created).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
export function VersionsPanel({
  project,
  clip,
  edit,
  author,
  actor,
  pick,
  readOnly = false,
  onCompare,
  onCompareMode,
  comparisonMode = "pip",
  comparisonSelection,
  onVersionVisibility,
  onComparisonChange,
  onPreview,
  onClearPreview,
  previewVersionId,
  onVersionSelected,
  onSubmitVersion,
  onFeedback,
}: VersionsPanelProps) {
  const [expanded, setExpanded] = useState<string[]>([]);
  const [miniVersion, setMiniVersion] = useState<string | null>(null);
  const [returnId, setReturnId] = useState<string | null>(null);
  const [returnNote, setReturnNote] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    setExpanded([]);
    setMiniVersion(null);
    setReturnId(null);
    setError("");
  }, [clip?.id]);
  if (!clip)
    return (
      <div className="rv-empty">
        <FileVideo />
        <strong>Select a shot</strong>
      </div>
    );
  const selectedClip = clip;
  const locked = project.layers.some(
    (layer) => layer.id === clip.layerId && layer.locked,
  );
  const manager = !!actor && canEditTimeline(actor);
  const editable = (version: Version) =>
    !locked && !!actor && (manager || version.authorId === actor.id);
  const canApprove = !!actor && canApproveReview(actor);
  const canComplete = !!actor && canCompleteReview(actor);
  const canReturn = (version: Version) =>
    version.reviewStatus === "complete" ? canComplete : canApprove;
  const currentComparison =
    comparisonSelection?.clipId === clip.id ? comparisonSelection : undefined;
  const comparedIds = new Set(
    currentComparison
      ? comparisonLayers(clip.versions, currentComparison).map(
          (version) => version.id,
        )
      : [],
  );
  const shownVersion = currentComparison?.b || previewVersionId || clip.active;
  const defaultPair = currentComparison
    ? [currentComparison.a, currentComparison.b]
    : comparisonPair(clip.versions, shownVersion);

  function run(
    action: string,
    change: (draft: Project) => void,
    feedbackId?: string,
  ) {
    setError("");
    try {
      const accepted = edit(
        action,
        `${action} for ${selectedClip.name}`,
        change,
        false,
        selectedClip.id,
        feedbackId,
      );
      if (!accepted)
        setError(
          "This change could not be saved. Check your access and try again.",
        );
      return accepted;
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "This change could not be saved.",
      );
      return false;
    }
  }
  function updateVersion(
    version: Version,
    action: string,
    update: (target: Version) => void,
  ) {
    if (!editable(version)) return;
    run(action, (draft) => {
      const target = draft.clips
        .find((item) => item.id === selectedClip.id)
        ?.versions.find((item) => item.id === version.id);
      if (!target) throw new Error("That version is no longer available.");
      update(target);
    });
  }
  function review(version: Version, status: ReviewStatus, note = "") {
    if (
      !actor ||
      locked ||
      (status === "approved" && !canApprove) ||
      (status === "complete" && !canComplete) ||
      (status === "pending" && !canReturn(version)) ||
      (status === "done" && !editable(version)) ||
      (version.reviewStatus === "complete" && !canComplete)
    )
      return;
    const action =
      status === "done"
        ? "Version delivered"
        : status === "approved"
          ? "Version approved"
          : status === "complete"
            ? "Version completed"
            : "Version returned";
    const feedbackId = note.trim() ? crypto.randomUUID() : undefined;
    const accepted = run(
      action,
      (draft) => {
        const targetClip = draft.clips.find(
          (item) => item.id === selectedClip.id,
        );
        const target = targetClip?.versions.find(
          (item) => item.id === version.id,
        );
        if (!target || !targetClip)
          throw new Error("That version is no longer available.");
        target.reviewStatus = status;
        if (status === "done") target.submittedAt = Date.now();
        if (feedbackId)
          draft.feedback.push(
            withFeedbackTimecodes(
              {
                id: feedbackId,
                clipId: targetClip.id,
                versionId: target.id,
                sourceTime:
                  target.originalPlacement?.offset ?? targetClip.offset,
                author,
                authorId: actor.id,
                text: note.trim(),
                status: "pending",
                kind: "text",
                created: Date.now(),
              },
              targetClip,
            ),
          );
      },
      feedbackId,
    );
    if (accepted) {
      setReturnId(null);
      setReturnNote("");
    }
  }
  function compare(mode: ComparisonMode, clickedId?: string) {
    const pair = clickedId
      ? comparisonPair(selectedClip.versions, shownVersion, clickedId)
      : defaultPair;
    if (!pair) return;
    setMiniVersion(null);
    if (onCompareMode) onCompareMode(selectedClip.id, pair[0], pair[1], mode);
    else onCompare?.(selectedClip.id, pair[0], pair[1]);
    if (currentComparison && onComparisonChange)
      onComparisonChange({
        ...currentComparison,
        a: pair[0],
        b: pair[1],
        ...(clickedId ? { scope: "pair" } : {}),
      });
  }
  function preview(version: Version) {
    setMiniVersion(null);
    onPreview?.(selectedClip.id, version.id);
  }
  return (
    <div className="rv-scroll vp-panel">
      <header className="vp-heading">
        <ShotLabel name={clip.name} />
      </header>
      <VersionFiles
        {...{ project, clip, edit, actor, pick, author }}
        multiple={false}
        versionId={shownVersion}
      />
      {error && (
        <p className="vp-error" role="alert">
          {error}
        </p>
      )}
      {clip.versions.length > 1 && (
        <VersionAlignment
          project={project}
          clip={clip}
          selected={shownVersion}
          selection={currentComparison}
          onPreview={onPreview}
          onFeedback={onFeedback}
          onChange={onComparisonChange}
          onStart={(next) => {
            onCompareMode?.(clip.id, next.a, next.b, "stack");
            onComparisonChange?.(next);
          }}
        />
      )}
      {groupedVersions(project, clip.versions).map(({ stage, versions }) => (
        <section className="vp-stage" key={stage}>
          <h3>
            <span style={{ backgroundColor: stageColor(stage, project) }} />
            {stageLabel(stage, project)}
            <small>{versions.length}</small>
          </h3>
          {versions.map(({ version, index }) => {
            const open = expanded.includes(version.id),
              status = version.reviewStatus ?? "pending";
            const compared = !!currentComparison && comparedIds.has(version.id);
            const visible = compared
              ? !currentComparison?.hidden?.includes(version.id)
              : !currentComparison && shownVersion === version.id;
            const isMain =
              visible &&
              !compared &&
              !previewVersionId &&
              version.id === clip.active;
            const name = versionName(version, index, project);
            return (
              <article
                className={`vp-card${visible ? " is-visible" : ""}`}
                key={version.id}
                style={{ borderLeftColor: stageColor(version.stage, project) }}
              >
                <div className="vp-card-header">
                  <button
                    type="button"
                    className="vp-thumbnail"
                    aria-label={`Play ${name} in mini preview`}
                    title="Play here"
                    onClick={() =>
                      setMiniVersion((value) =>
                        value === version.id ? null : version.id,
                      )
                    }
                  >
                    {version.thumbnail ? (
                      <img src={version.thumbnail} alt="" loading="lazy" />
                    ) : (
                      <FileVideo size={20} />
                    )}
                    <span>
                      <Play size={13} fill="currentColor" />
                    </span>
                  </button>
                  <div className="vp-title">
                    <button
                      type="button"
                      onClick={() => preview(version)}
                      disabled={!onPreview}
                    >
                      {name}
                    </button>
                    <small>
                      {version.id === clip.active ? "Current cut · " : ""}
                      {new Date(version.created).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                      })}
                    </small>
                  </div>
                  <span
                    className={`vp-status is-${status}`}
                    title={feedbackStatusLabel(status)}
                    aria-label={feedbackStatusLabel(status)}
                  >
                    <FeedbackStatusIcon status={status} />
                  </span>
                  <div className="vp-card-controls">
                    <button
                      type="button"
                      title={
                        isMain
                          ? "Current timeline version"
                          : visible
                            ? "Hide this version"
                            : "Show this version"
                      }
                      aria-label={`${visible ? "Hide" : "Show"} ${name}`}
                      aria-pressed={visible}
                      disabled={!onPreview || isMain}
                      onClick={() => {
                        if (compared && onVersionVisibility)
                          onVersionVisibility(clip.id, version.id, !visible);
                        else if (visible && onClearPreview) onClearPreview();
                        else preview(version);
                      }}
                    >
                      {visible ? <Eye size={14} /> : <EyeOff size={14} />}
                    </button>
                    {clip.versions.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Compare ${name} with viewed version`}
                        title="Compare with viewed version"
                        disabled={!onCompare && !onCompareMode}
                        onClick={() => compare(comparisonMode, version.id)}
                      >
                        <GitCompareArrows size={14} />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Details for version ${index + 1}`}
                      title="Details and review actions"
                      aria-expanded={open}
                      onClick={() =>
                        setExpanded((values) =>
                          open
                            ? values.filter((id) => id !== version.id)
                            : [...values, version.id],
                        )
                      }
                    >
                      <Info size={14} />
                    </button>
                  </div>
                </div>
                {miniVersion === version.id && (
                  <MiniVersionPlayer
                    key={version.id}
                    version={version}
                    name={name}
                    close={() => setMiniVersion(null)}
                    onOpen={() => preview(version)}
                  />
                )}
                {open && (
                  <div className="vp-details">
                    <div className="vp-review-actions">
                      {editable(version) && status === "pending" && (
                        <button
                          type="button"
                          onClick={() =>
                            onSubmitVersion
                              ? onSubmitVersion(clip.id, version.id)
                              : review(version, "done")
                          }
                        >
                          <Send size={12} />
                          Submit for review
                        </button>
                      )}
                      {status === "done" && canApprove && (
                        <button
                          type="button"
                          className="is-approve"
                          onClick={() => review(version, "approved")}
                        >
                          <FeedbackStatusIcon status="approved" size={12} />
                          Approve
                        </button>
                      )}
                      {status === "approved" && canComplete && (
                        <button
                          type="button"
                          className="is-complete"
                          onClick={() => review(version, "complete")}
                        >
                          <FeedbackStatusIcon status="complete" size={12} />
                          Complete
                        </button>
                      )}
                      {status !== "pending" && canReturn(version) && (
                        <button
                          type="button"
                          onClick={() => {
                            setReturnId(version.id);
                            setReturnNote("");
                          }}
                        >
                          <RotateCcw size={12} />
                          Return
                        </button>
                      )}
                      {!readOnly &&
                        !locked &&
                        manager &&
                        version.id !== clip.active && (
                          <button
                            type="button"
                            onClick={() => {
                              activateVersion(clip, version.id, author, edit);
                              onVersionSelected?.();
                            }}
                          >
                            <Check size={12} />
                            Use in timeline
                          </button>
                        )}
                    </div>
                    {returnId === version.id && (
                      <form
                        className="vp-return"
                        onSubmit={(event) => {
                          event.preventDefault();
                          if (returnNote.trim())
                            review(version, "pending", returnNote);
                        }}
                      >
                        <textarea
                          autoFocus
                          aria-label="Reason for returning version"
                          rows={2}
                          placeholder="What needs to change?"
                          value={returnNote}
                          onChange={(event) =>
                            setReturnNote(event.target.value)
                          }
                        />
                        <div>
                          <button
                            type="button"
                            onClick={() => setReturnId(null)}
                          >
                            Cancel
                          </button>
                          <button type="submit" disabled={!returnNote.trim()}>
                            Return with feedback
                          </button>
                        </div>
                      </form>
                    )}
                    <label>
                      Display name
                      <input
                        aria-label={`Display name for version ${index + 1}`}
                        key={version.id + (version.displayName ?? "")}
                        defaultValue={version.displayName ?? ""}
                        placeholder={name}
                        readOnly={!editable(version)}
                        maxLength={180}
                        onBlur={(event) => {
                          const value = event.target.value.trim();
                          if (value !== (version.displayName ?? ""))
                            updateVersion(
                              version,
                              "Version renamed",
                              (target) => {
                                target.displayName = value || undefined;
                              },
                            );
                        }}
                      />
                    </label>
                    <label>
                      Stage
                      <select
                        aria-label={`Stage for version ${index + 1}`}
                        value={version.stage}
                        disabled={!editable(version)}
                        onChange={(event) =>
                          updateVersion(
                            version,
                            "Version stage changed",
                            (target) => {
                              target.stage = event.target.value;
                            },
                          )
                        }
                      >
                        {stageDefinitions(project).map((entry) => (
                          <option key={entry.id} value={entry.id}>
                            {entry.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <dl>
                      <dt>File</dt>
                      <dd>{version.filename}<Media39 clip={clip} version={version} edit={edit} allow={manager&&!locked&&!readOnly}/></dd>
                      <dt>Uploaded</dt>
                      <dd>
                        {version.author} · {dateLabel(version.created)}
                      </dd>
                      <dt>Duration</dt>
                      <dd>{timecode(version.duration)}</dd>
                      <dt>Status</dt>
                      <dd>{feedbackStatusLabel(status)}</dd>
                      {version.width && version.height && (
                        <>
                          <dt>Size</dt>
                          <dd>
                            {version.width} × {version.height}
                          </dd>
                        </>
                      )}
                      {version.submittedAt && (
                        <>
                          <dt>Submitted</dt>
                          <dd>{dateLabel(version.submittedAt)}</dd>
                        </>
                      )}
                      {version.originalPlacement && (
                        <>
                          <dt>Original timing</dt>
                          <dd>
                            {timecode(version.originalPlacement.start)} · source
                            in {timecode(version.originalPlacement.offset)}
                          </dd>
                        </>
                      )}
                    </dl>
                  </div>
                )}
              </article>
            );
          })}
        </section>
      ))}
      {!clip.versions.length && (
        <div className="rv-empty">
          <FileVideo />
          <strong>No version uploaded</strong>
          <p>Upload a clip to begin this shot.</p>
        </div>
      )}
    </div>
  );
}

function MiniVersionPlayer({
  version,
  name,
  close,
  onOpen,
}: {
  version: Version;
  name: string;
  close: () => void;
  onOpen: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState("");
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [time, setTime] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    mediaUrl(version.mediaId).then(
      (url) => {
        if (live) setSrc(url);
      },
      () => {
        if (live) setError("This version is unavailable.");
      },
    );
    return () => {
      live = false;
    };
  }, [version.mediaId]);
  function play() {
    const element = video.current;
    if (!element) return;
    if (!element.paused) element.pause();
    else {
      setError("");
      if (element.ended) element.currentTime = 0;
      void element.play().catch(() => setError("Press play to try again."));
    }
  }
  return (
    <div
      className="vp-mini-player"
      aria-label={`${name} mini preview`}
      onKeyDown={(event) => {
        if (event.code === "Space" && !event.repeat) {
          event.preventDefault();
          event.stopPropagation();
          play();
        }
      }}
    >
      <div className="vp-mini-picture">
        <video
          ref={video}
          src={src || undefined}
          poster={version.thumbnail || undefined}
          muted={muted}
          autoPlay
          playsInline
          preload="metadata"
          onPlay={() => {
            setPlaying(true);
            setError("");
          }}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
          onError={() => {
            if (src) setError("This version cannot be played.");
          }}
        />
        {error && <p role="status">{error}</p>}
        <button
          type="button"
          onClick={close}
          aria-label={`Close ${name} mini preview`}
        >
          <X size={12} />
        </button>
      </div>
      <div className="vp-mini-transport">
        <button
          type="button"
          aria-label={`${playing ? "Pause" : "Play"} ${name}`}
          disabled={!src}
          onClick={play}
        >
          {playing ? <Pause size={12} /> : <Play size={12} />}
        </button>
        <input
          type="range"
          min={0}
          max={Math.max(0, version.duration - 1 / 240)}
          step={1 / 24}
          value={Math.min(time, Math.max(0, version.duration - 1 / 240))}
          aria-label={`Scrub ${name} mini preview`}
          disabled={!src}
          onChange={(event) => {
            const value = Number(event.target.value);
            if (video.current) video.current.currentTime = value;
            setTime(value);
          }}
        />
        <time>{timecode(time)}</time>
        <button
          type="button"
          aria-label={muted ? "Unmute mini preview" : "Mute mini preview"}
          onClick={() => setMuted((value) => !value)}
        >
          {muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
        </button>
      </div>
      <button type="button" className="vp-open-viewer" onClick={onOpen}>
        <Eye size={12} />
        Open in viewer
      </button>
    </div>
  );
}

export function ComparisonSettings({
  clip,
  selection,
  mode,
  change,
}: {
  clip: Clip;
  selection: ComparisonSelection;
  mode: ComparisonMode;
  change: (selection: ComparisonSelection) => void;
}) {
  const title = (version: Version) =>
    `V${clip.versions.findIndex((item) => item.id === version.id) + 1}${version.displayName ? ` · ${version.displayName}` : ""}`;
  const setPair = (side: "a" | "b", value: string) => {
    const other = side === "a" ? "b" : "a";
    change({
      ...selection,
      [side]: value,
      ...(selection[other] === value ? { [other]: selection[side] } : {}),
    });
  };
  return (
    <section
      className="vp-comparison-settings"
      aria-label="Comparison settings"
    >
      <div className="vp-comparison-pair">
        {(["a", "b"] as const).map((side) => (
          <label key={side}>
            <b>{side.toUpperCase()}</b>
            <select
              aria-label={`Comparison version ${side.toUpperCase()}`}
              value={selection[side]}
              onChange={(event) => setPair(side, event.target.value)}
            >
              {newestVersions(clip.versions).map(({ version }) => (
                <option key={version.id} value={version.id}>
                  {title(version)}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      {["wipe-v", "wipe-h", "opacity"].includes(mode) && (
        <label className="vp-comparison-range">
          <span>{mode === "opacity" ? "A opacity" : "Wipe position"}</span>
          <input
            type="range"
            min={0}
            max={100}
            value={selection.amount ?? 50}
            aria-label={
              mode === "opacity"
                ? "Comparison opacity"
                : "Comparison wipe position"
            }
            onChange={(event) =>
              change({ ...selection, amount: Number(event.target.value) })
            }
          />
          <output>{selection.amount ?? 50}%</output>
        </label>
      )}
      {mode === "stack" && (
        <label className="vp-comparison-scope">
          Layers
          <select
            aria-label="Comparison layer scope"
            value={selection.scope ?? "pair"}
            onChange={(event) =>
              change({
                ...selection,
                scope: event.target.value as ComparisonSelection["scope"],
              })
            }
          >
            <option value="pair">Selected pair</option>
            <option value="stages">Latest of each stage</option>
            <option value="all">All versions</option>
          </select>
        </label>
      )}
    </section>
  );
}

function VersionAlignment({
  project,
  clip,
  selected,
  selection,
  onPreview,
  onFeedback,
  onChange,
  onStart,
}: {
  project: Project;
  clip: Clip;
  selected: string;
  selection?: ComparisonSelection;
  onPreview?: VersionsPanelProps["onPreview"];
  onFeedback?: VersionsPanelProps["onFeedback"];
  onChange?: VersionsPanelProps["onComparisonChange"];
  onStart: (selection: ComparisonSelection) => void;
}) {
  const pair = comparisonPair(clip.versions, selected);
  const defaults: ComparisonSelection = selection ?? {
    clipId: clip.id,
    a: pair?.[0] ?? clip.versions[0].id,
    b: pair?.[1] ?? selected,
    scope: "all",
  };
  const allSelection = { ...defaults, scope: "all" as const };
  const ordered = comparisonLayers(clip.versions, allSelection);
  const rows = ordered.map((version) => ({
    version,
    index: clip.versions.findIndex((item) => item.id === version.id),
    placement: {
      start: clip.start,
      offset: comparisonInPoint(clip, version),
      length: clip.length,
    },
  }));
  const margin = Math.max(1, clip.length * 0.15);
  const start =
    Math.min(clip.start, ...rows.map((row) => row.placement.start)) - margin;
  const end =
    Math.max(
      clip.start + clip.length,
      ...rows.map((row) => row.placement.start + row.placement.length),
    ) + margin;
  const duration = Math.max(1 / 24, end - start);
  const moveRef = useRef<{
    id: string;
    pointer: number;
    x: number;
    offset: number;
    secondsPerPixel: number;
    selection: ComparisonSelection;
  } | null>(null);
  const dragged = useRef<string | null>(null);
  const suppressClick = useRef(false);
  function update(next: ComparisonSelection, versionId?: string) {
    if (
      !selection ||
      (versionId &&
        selection.scope !== "all" &&
        ![selection.a, selection.b].includes(versionId))
    )
      onStart({ ...next, scope: "all" });
    else onChange?.(next);
  }
  function makeAll(next: ComparisonSelection) {
    return { ...next, scope: "all" as const };
  }
  return (
    <section
      className="rv-version-alignment vp-alignment"
      aria-label="Version layers"
    >
      <header>
        <Layers size={13} />
        <strong>Layers</strong>
        <button
          type="button"
          title="Reset comparison alignment, order and opacity"
          aria-label="Reset comparison layers"
          disabled={!selection || !onChange}
          onClick={() =>
            onChange?.({
              ...selection!,
              offsets: {},
              opacity: {},
              order: undefined,
              hidden: [],
            })
          }
        >
          <RotateCcw size={12} />
        </button>
      </header>
      <div className="rv-version-lanes">
        {rows.map(({ version, index, placement }, rowIndex) => {
          const offset = comparisonOffset(defaults, version.id),
            opacity = comparisonOpacity(defaults, version.id);
          const hidden = defaults.hidden?.includes(version.id) ?? false;
          const left = ((placement.start + offset - start) / duration) * 100;
          return (
            <div
              className={`rv-version-lane vp-alignment-lane${selected === version.id ? " is-selected" : ""}${hidden ? " is-hidden" : ""}`}
              key={version.id}
              onDragOver={(event) => {
                if (dragged.current) event.preventDefault();
              }}
              onDrop={(event) => {
                if (!dragged.current || !onChange) return;
                event.preventDefault();
                const order = ordered
                  .map((item) => item.id)
                  .filter((id) => id !== dragged.current);
                order.splice(rowIndex, 0, dragged.current);
                dragged.current = null;
                onStart(makeAll({ ...defaults, order }));
              }}
            >
              <div className="vp-layer-identity">
                <button
                  type="button"
                  className="vp-layer-grip"
                  draggable={!!onChange}
                  disabled={!onChange}
                  aria-label={`Reorder version ${index + 1}`}
                  title="Drag to reorder comparison layers"
                  onDragStart={(event) => {
                    dragged.current = version.id;
                    event.dataTransfer.setData(
                      "application/x-sceneflow-comparison-layer",
                      version.id,
                    );
                    event.dataTransfer.effectAllowed = "move";
                  }}
                  onDragEnd={() => {
                    dragged.current = null;
                  }}
                >
                  <GripVertical size={12} />
                </button>
                <button
                  type="button"
                  title={`Preview version ${index + 1}`}
                  onClick={() => onPreview?.(clip.id, version.id)}
                >
                  V{index + 1}
                </button>
              </div>
              <div
                className="rv-version-track"
                style={{ opacity: hidden ? 0.28 : 1 }}
              >
                <button
                  type="button"
                  className="rv-version-range"
                  aria-label={`Align version ${index + 1}`}
                  title={`Drag to align comparison; ${offset ? `${offset.toFixed(2)}s adjustment` : "original timing"}`}
                  style={{
                    left: `${left}%`,
                    width: `${Math.max(1, (placement.length / duration) * 100)}%`,
                    backgroundColor: stageColor(version.stage, project),
                  }}
                  onPointerDown={(event) => {
                    if (!onChange || event.button !== 0) return;
                    const width =
                      event.currentTarget.parentElement?.clientWidth ?? 1;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    moveRef.current = {
                      id: version.id,
                      pointer: event.pointerId,
                      x: event.clientX,
                      offset,
                      secondsPerPixel: duration / width,
                      selection: defaults,
                    };
                    suppressClick.current = false;
                  }}
                  onPointerMove={(event) => {
                    const gesture = moveRef.current;
                    if (
                      !gesture ||
                      gesture.id !== version.id ||
                      gesture.pointer !== event.pointerId
                    )
                      return;
                    if (
                      Math.abs(event.clientX - gesture.x) < 3 &&
                      !suppressClick.current
                    )
                      return;
                    suppressClick.current = true;
                    const delta =
                      (event.clientX - gesture.x) * gesture.secondsPerPixel;
                    const next = Math.max(
                      -version.duration,
                      Math.min(
                        version.duration,
                        Math.round((gesture.offset + delta) * 24) / 24,
                      ),
                    );
                    update(
                      {
                        ...gesture.selection,
                        offsets: {
                          ...gesture.selection.offsets,
                          [version.id]: next,
                        },
                      },
                      version.id,
                    );
                  }}
                  onPointerUp={(event) => {
                    if (moveRef.current?.pointer === event.pointerId)
                      moveRef.current = null;
                    if (event.currentTarget.hasPointerCapture(event.pointerId))
                      event.currentTarget.releasePointerCapture(
                        event.pointerId,
                      );
                  }}
                  onPointerCancel={() => {
                    moveRef.current = null;
                  }}
                  onClick={() => {
                    if (!suppressClick.current)
                      onPreview?.(clip.id, version.id);
                    suppressClick.current = false;
                  }}
                >
                  <span>{stageLabel(version.stage, project)}</span>
                </button>
                {project.feedback
                  .filter(
                    (item) =>
                      item.clipId === clip.id &&
                      item.versionId === version.id &&
                      item.status !== "draft",
                  )
                  .map((item) => {
                    const at =
                      placement.start +
                      offset +
                      item.sourceTime -
                      placement.offset;
                    return (
                      <VersionFeedbackPin
                        key={item.id}
                        item={item}
                        clip={clip}
                        versionNumber={index + 1}
                        style={{
                          left: `${Math.max(0, Math.min(100, ((at - start) / duration) * 100))}%`,
                        }}
                        onFeedback={onFeedback}
                      />
                    );
                  })}
              </div>
              <div className="vp-layer-controls">
                <button
                  type="button"
                  title={`${hidden ? "Show" : "Hide"} version ${index + 1}`}
                  aria-label={`${hidden ? "Show" : "Hide"} version ${index + 1} layer`}
                  aria-pressed={!hidden}
                  disabled={!onChange}
                  onClick={() =>
                    update(
                      {
                        ...defaults,
                        hidden: hidden
                          ? defaults.hidden?.filter((id) => id !== version.id)
                          : [...(defaults.hidden ?? []), version.id],
                      },
                      version.id,
                    )
                  }
                >
                  {hidden ? <EyeOff size={12} /> : <Eye size={12} />}
                </button>
                <button
                  type="button"
                  aria-label={`Move version ${index + 1} layer up`}
                  title="Move layer up"
                  disabled={!onChange || rowIndex === 0}
                  onClick={() =>
                    onStart(
                      reorderComparison(
                        allSelection,
                        clip.versions,
                        version.id,
                        -1,
                      ),
                    )
                  }
                >
                  <ChevronUp size={11} />
                </button>
                <button
                  type="button"
                  aria-label={`Move version ${index + 1} layer down`}
                  title="Move layer down"
                  disabled={!onChange || rowIndex === rows.length - 1}
                  onClick={() =>
                    onStart(
                      reorderComparison(
                        allSelection,
                        clip.versions,
                        version.id,
                        1,
                      ),
                    )
                  }
                >
                  <ChevronDown size={11} />
                </button>
              </div>
              <label className="vp-layer-opacity">
                <span>Opacity</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={opacity}
                  disabled={!onChange}
                  aria-label={`Version ${index + 1} opacity`}
                  onChange={(event) =>
                    update(
                      {
                        ...defaults,
                        opacity: {
                          ...defaults.opacity,
                          [version.id]: Number(event.target.value),
                        },
                      },
                      version.id,
                    )
                  }
                />
                <output>{opacity}%</output>
              </label>
              <label className="vp-layer-offset">
                <span>Offset</span>
                <input
                  type="number"
                  step={1 / 24}
                  min={-version.duration}
                  max={version.duration}
                  value={Number(offset.toFixed(3))}
                  disabled={!onChange}
                  aria-label={`Version ${index + 1} comparison offset in seconds`}
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    if (Number.isFinite(next))
                      update(
                        {
                          ...defaults,
                          offsets: {
                            ...defaults.offsets,
                            [version.id]: Math.max(
                              -version.duration,
                              Math.min(version.duration, next),
                            ),
                          },
                        },
                        version.id,
                      );
                  }}
                />
                <span>s</span>
              </label>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function VersionFeedbackPin({
  item,
  clip,
  versionNumber,
  style,
  onFeedback,
}: {
  item: Feedback;
  clip: Clip;
  versionNumber: number;
  style: CSSProperties;
  onFeedback?: VersionsPanelProps["onFeedback"];
}) {
  const tooltipId = useId();
  const [position, setPosition] = useState<{
    left: number;
    top: number;
  } | null>(null);
  const show = (element: HTMLElement) => {
    const box = element.getBoundingClientRect();
    setPosition({
      left: Math.max(8, Math.min(window.innerWidth - 296, box.left - 132)),
      top: Math.max(8, Math.min(window.innerHeight - 150, box.bottom + 8)),
    });
  };
  useEffect(() => {
    if (!position) return;
    const hide = () => setPosition(null);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [position]);
  return (
    <>
      <button
        type="button"
        className={`rv-version-feedback-pin is-${item.status}`}
        aria-label={`Open feedback: ${item.text || "Note"}, version ${versionNumber}, TC ${timecode(feedbackShotTime(item, clip))}`}
        aria-describedby={position ? tooltipId : undefined}
        style={style}
        onPointerEnter={(event) => show(event.currentTarget)}
        onPointerLeave={() => setPosition(null)}
        onFocus={(event) => show(event.currentTarget)}
        onBlur={() => setPosition(null)}
        onClick={(event) => {
          event.stopPropagation();
          setPosition(null);
          onFeedback?.(item.id);
        }}
      >
        <FeedbackStatusIcon status={item.status} size={12} />
      </button>
      {position &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            id={tooltipId}
            role="tooltip"
            className="vp-feedback-tooltip"
            style={position}
          >
            <p>
              {item.text.trim() ||
                (item.kind === "voice" ? "Voice note" : "Drawing")}
            </p>
            <small>
              {item.author} · {dateLabel(item.created)}
            </small>
            <footer>
              <span>V{versionNumber}</span>
              <span>TC {timecode(feedbackShotTime(item, clip))}</span>
              <span>{feedbackStatusLabel(item.status)}</span>
            </footer>
          </div>,
          document.body,
        )}
    </>
  );
}

export default VersionsPanel;
