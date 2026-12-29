import {fps} from "../project/rate.ts";
import { Check, Play, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { currentVersion, type Project, timecode } from "../project/types";
import { stageDefinitions, stageLabel } from "../project/workflow";
import { useMediaUrl } from "../review/reviewCommon";
import { completedFeedbackForUpload, feedbackForUpload } from "./uploadReview";
import { prepareLocalUpload } from "../media/media";
import { isImageSource } from "../media/prepareSource";
import "./uploadReview.css";

export type UploadChoice = {
  resize?: "ripple" | "overwrite" | "trim" | "gap";
  slip?: number;
  stage: string;
  submitted: boolean;
  completedFeedbackIds?: string[];
};
export default function UploadOptions({
  project,
  files,
  canResize,
  remaining,
  initialStage = "Not Set",
  isVersion,
  bin,
  clipId,
  onPreviewFeedback,
  onConfirm,
  busy = false,
  progress = "",
  onCompletedChange,
  close,
}: {
  project: Project;
  files: File[];
  canResize: boolean;
  remaining: number;
  initialStage?: string;
  isVersion: boolean;
  bin?: boolean;
  clipId?: string;
  onPreviewFeedback?: (id: string) => void;
  onConfirm: (choice: UploadChoice) => void;
  busy?: boolean;
  progress?: string;
  onCompletedChange?: (ids: string[]) => void;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [stage, setStage] = useState(initialStage);
  const [submitted, setSubmitted] = useState(true);
  const [resize, setResize] = useState<UploadChoice["resize"]>("ripple"),
    [slip, setSlip] = useState(0),
    [length, setLength] = useState(0),
    [url, setUrl] = useState("");
  useEffect(() => {
    if (!files[0]) return;
    const src = URL.createObjectURL(files[0]);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [files]);
  const [completed, setCompleted] = useState<string[]>([]);
  const notes = isVersion ? feedbackForUpload(project, clipId) : [];
  const [previewId, setPreviewId] = useState<string | undefined>();
  const preview = notes.find((item) => item.id === previewId) ?? notes[0];
  const clip = project.clips.find((entry) => entry.id === clipId);
  const [preparation, setPreparation] = useState("");
  useEffect(() => {
    if (bin) return;
    let closed = false;
    async function stageFiles() {
      for (const [i, file] of files.entries()) {
        const task = prepareLocalUpload(file);
        if (!task) return;
        setPreparation("Preparing " + (i + 1) + " of " + files.length + "…");
        const result = await task;
        if (closed) return;
        if (!result) {
          setPreparation("Could not preview " + file.name);
          return;
        }
        if (i === 0 && clip) {
          const n = Math.round(result.metadata.duration * fps) / fps;
          setLength(n);
          if (isImageSource(file))
            setResize(n > clip.length ? "trim" : "ripple");
        }
      }
      setPreparation("Ready to save");
    }
    void stageFiles();
    return () => {
      closed = true;
    };
  }, [files, bin, clip?.length]);
  const version = clip && currentVersion(clip);
  const sourceUrl = useMediaUrl(version?.mediaId);
  const imageUrl = useMediaUrl(preview?.image);
  const audioUrl = useMediaUrl(preview?.audio);
  const player = useRef<HTMLVideoElement>(null);
  const jump = useRef(false);
  function showFeedback(id: string) {
    jump.current = true;
    setPreviewId(id);
    onPreviewFeedback?.(id);
  }
  function seekPreview() {
    if (!player.current || !preview) return;
    if (!jump.current) player.current.pause();
    if (player.current.readyState > 0)
      player.current.currentTime = Math.max(
        0,
        Math.min(
          preview.sourceTime,
          Math.max(
            0,
            (player.current.duration || version?.duration || 0) - 1 / fps,
          ),
        ),
      );
  }
  useEffect(() => {
    seekPreview();
    if (jump.current && player.current) {
      void player.current.play().catch(() => {});
      jump.current = false;
    }
  }, [preview?.id, sourceUrl]);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="sf-studio-dialog sf-upload-dialog"
      onCancel={close}
    >
      <header>
        <span>
          <Upload size={18} />
          <h2>
            {bin
              ? "Add media to bin"
              : isVersion
                ? (clip?.name ?? "Shot") +
                  " · V" +
                  ((clip?.versions.length ?? 0) + 1) +
                  (remaining ? " · " + remaining + " remaining" : "")
                : "Add shots"}
          </h2>
        </span>
        <button type="button" aria-label="Close upload options" onClick={close}>
          <X size={18} />
        </button>
      </header>
      {preparation && <small role="status">{preparation}</small>}
      {clip && url && (
        <div className="sf-length-choice">
          {isImageSource(files[0]) ? (
            <img
              src={url}
              alt="New version"
              style={{ maxWidth: "100%", maxHeight: 120 }}
            />
          ) : (
            <video
              controls
              src={url}
              preload="metadata"
              onLoadedMetadata={(e) => {
                const n = Math.round(e.currentTarget.duration * fps) / fps;
                if (Number.isFinite(n)) {
                  setLength(n);
                  setResize(n > clip.length ? "trim" : "ripple");
                }
              }}
            />
          )}
          <div>
            {length > 0 ? (
              <>
                <b>
                  Shot {timecode(clip.length)} · File {timecode(length)}
                </b>
                <DurationDiagram
                  shot={clip.length}
                  file={length}
                  mode={canResize ? resize : "trim"}
                  slip={slip}
                />
                {Math.abs(length - clip.length) > 1 / 48 &&
                  (canResize ? (
                    <>
                      <select
                        aria-label="Handle duration difference"
                        value={resize}
                        onChange={(e) =>
                          setResize(e.target.value as UploadChoice["resize"])
                        }
                      >
                        <option value="ripple">
                          {length > clip.length
                            ? "Extend and push later shots"
                            : "Shorten and pull later shots"}
                        </option>
                        {length > clip.length ? (
                          <>
                            <option value="overwrite">
                              Extend and overwrite the following frames
                            </option>
                            <option value="trim">
                              Trim or slip to keep shot length
                            </option>
                          </>
                        ) : (
                          <option value="gap">
                            Shorten and leave empty space
                          </option>
                        )}
                      </select>
                      {resize === "trim" && (
                        <label>
                          Source in {timecode(slip)}
                          <input
                            type="range"
                            min={0}
                            max={length - clip.length}
                            step={1 / fps}
                            value={slip}
                            onChange={(e) => {
                              setSlip(+e.target.value);
                              const v = dialog.current?.querySelector("video");
                              if (v) v.currentTime = +e.target.value;
                            }}
                          />
                        </label>
                      )}
                    </>
                  ) : (
                    <p>Timing stays unchanged for supervisor review.</p>
                  ))}
              </>
            ) : (
              <span>Reading clip duration…</span>
            )}
          </div>
        </div>
      )}
      <div className="sf-upload-files">
        {files.slice(0, 4).map((file, i) => (
          <div key={`${file.name}-${i}`}>
            {file.name}
            <small>{(file.size / 1024 / 1024).toFixed(1)} MB</small>
          </div>
        ))}
        {files.length > 4 && <small>and {files.length - 4} more files</small>}
      </div>
      <label className="sf-form-label">
        Stage
        <select
          autoFocus
          value={stage}
          disabled={busy}
          onChange={(e) => setStage(e.target.value)}
        >
          {stageDefinitions(project).map((s) => (
            <option value={s.id} key={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      {isVersion && stage !== initialStage && (
        <p className="sf-form-hint">
          This version begins the {stageLabel(stage, project).toLowerCase()}{" "}
          stage. Earlier versions keep their stages and feedback.
        </p>
      )}
      {notes.length > 0 && (
        <section
          className="sf-upload-review"
          aria-label="Feedback completion checklist"
        >
          <div className="sf-upload-review-heading">
            <h3>Which notes have you addressed?</h3>
            <span>
              {completedFeedbackForUpload(project, clipId, completed).length} of{" "}
              {notes.length}
            </span>
          </div>
          <p>
            Review the active version’s notes and mark the ones addressed in
            this upload. Selected notes become Done after the new version is
            saved.
          </p>
          <div className="sf-upload-review-body">
            <div className="sf-upload-review-list">
              {notes.map((item) => (
                <div
                  className={
                    "sf-upload-review-row" +
                    (item.id === preview?.id ? " is-current" : "")
                  }
                  key={item.id}
                >
                  <label>
                    <input
                      type="checkbox"
                      aria-label={
                        "Mark addressed: " +
                        (item.text ||
                          "Feedback at " + timecode(item.sourceTime))
                      }
                      checked={completed.includes(item.id)}
                      onChange={(event) =>
                        setCompleted((values) =>
                          (() => {
                            const next = event.target.checked
                              ? [...values, item.id]
                              : values.filter((id) => id !== item.id);
                            onCompletedChange?.(next);
                            return next;
                          })(),
                        )
                      }
                    />
                    <span>
                      {item.text ||
                        (item.image
                          ? "Annotated frame"
                          : item.audio
                            ? "Voice feedback"
                            : "Feedback")}
                      <small>{item.author}</small>
                    </span>
                  </label>
                  <button
                    type="button"
                    aria-label={
                      "Preview feedback at " + timecode(item.sourceTime)
                    }
                    onClick={() => showFeedback(item.id)}
                  >
                    <Play size={12} />
                    {timecode(
                      Math.max(0, item.sourceTime - (clip?.offset ?? 0)),
                    )}
                  </button>
                </div>
              ))}
            </div>
            {preview && (
              <div className="sf-upload-review-preview">
                {imageUrl ? (
                  <img src={imageUrl} alt="Previous version feedback frame" />
                ) : sourceUrl ? (
                  <video
                    ref={player}
                    controls
                    playsInline
                    preload="metadata"
                    src={sourceUrl}
                    onLoadedMetadata={seekPreview}
                    aria-label="Previous version feedback preview"
                  />
                ) : (
                  <div className="sf-upload-preview-placeholder">
                    Frame preview is loading…
                  </div>
                )}
                <small>
                  Previous version · shot{" "}
                  {timecode(
                    Math.max(0, preview.sourceTime - (clip?.offset ?? 0)),
                  )}
                </small>
                {preview.text && <p>{preview.text}</p>}
                {audioUrl && (
                  <audio
                    controls
                    src={audioUrl}
                    aria-label="Previous voice feedback"
                  />
                )}
              </div>
            )}
          </div>
        </section>
      )}
      <label className="sf-submit-choice">
        <input
          type="checkbox"
          checked={submitted}
          disabled={busy}
          onChange={(e) => setSubmitted(e.target.checked)}
        />
        <span>
          <strong>
            <Check size={16} /> Submit for review
          </strong>
          <small>
            {submitted
              ? "Mark this version Done. A supervisor can review and approve it."
              : "Save as In progress until the animator submits it."}
          </small>
        </span>
      </label>
      {busy && (
        <p className="sf-upload-progress" role="status">
          {progress || "Preparing your upload…"} You can continue reviewing and
          marking the notes while the source is prepared.
        </p>
      )}
      <footer>
        <button type="button" onClick={close}>
          {busy ? "Cancel upload" : "Cancel"}
        </button>
        <button
          type="button"
          className="sf-primary"
          disabled={busy}
          onClick={() =>
            onConfirm({
              stage,
              submitted,
              resize: canResize && length && clip ? resize : undefined,
              slip,
              completedFeedbackIds: completedFeedbackForUpload(
                project,
                clipId,
                completed,
              ),
            })
          }
        >
          {busy ? "Uploading…" : submitted ? "Submit for review" : "Upload"}
        </button>
      </footer>
    </dialog>
  );
}

function DurationDiagram({
  shot,
  file,
  mode,
  slip,
}: {
  shot: number;
  file: number;
  mode: UploadChoice["resize"];
  slip: number;
}) {
  const unit = 198 / Math.max(file, shot),
    a = shot * unit,
    b = file * unit,
    offset = mode === "trim" ? slip * unit : 0;
  const result = mode === "trim" ? Math.min(a, b) : b,
    next = mode === "ripple" ? b : Math.max(a, b);
  return (
    <svg
      viewBox="0 0 376 105"
      width="100%"
      role="img"
      aria-label="Incoming file, existing timeline and proposed result"
      style={{ font: "11px system-ui", display: "block", marginBlock: 5 }}
    >
      <defs>
        <pattern
          id="discard"
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
        >
          <path d="M0 6L6 0" stroke="#c9474a" strokeWidth="2" />
        </pattern>
      </defs>
      {["Upload", "Timeline", "Result"].map((name, i) => (
        <text key={name} x="0" y={20 + i * 35} fill="currentColor">
          {name}
        </text>
      ))}
      <g transform="translate(58 0)">
        <rect y="4" width={b} height="23" rx="4" fill="#247e79" />
        <rect y="39" width={a} height="23" rx="4" fill="#536b82" />
        <rect
          x={a + 2}
          y="39"
          width={310 - a}
          height="23"
          rx="4"
          fill="#8971b6"
        />
        <text x={a + 10} y="55" fill="white">
          Next shot
        </text>
        <rect y="74" width={result} height="23" rx="4" fill="#247e79" />
        <rect
          x={next + 2}
          y="74"
          width={310 - next}
          height="23"
          rx="4"
          fill="#8971b6"
        />
        <text x={next + 10} y="90" fill="white">
          {mode === "ripple"
            ? b > a
              ? "→ Push"
              : "← Pull"
            : mode === "overwrite"
              ? "Next · cut"
              : "Next shot"}
        </text>
        {mode === "trim" && b > a && (
          <>
            <rect y="4" width={offset} height="23" fill="url(#discard)" />
            <rect
              x={offset + a}
              y="4"
              width={Math.max(0, b - offset - a)}
              height="23"
              fill="url(#discard)"
            />
            <path
              d={"M" + (offset + a) + " 1v29"}
              stroke="#d75849"
              strokeWidth="2"
            />
          </>
        )}
        {mode === "overwrite" && b > a && (
          <rect x={a} y="39" width={b - a} height="23" fill="url(#discard)" />
        )}
        {b < a && mode !== "ripple" && (
          <rect
            x={b}
            width={a - b}
            y="74"
            height="23"
            stroke="#879ba7"
            strokeDasharray="4 3"
            fill="#85919b22"
          />
        )}
      </g>
    </svg>
  );
}
