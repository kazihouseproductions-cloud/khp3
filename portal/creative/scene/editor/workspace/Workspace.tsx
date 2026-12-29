"use client";
import {
  MediaProcessingPending,
  MediaUploadCancellationError,
  MediaUploadCancelled,
} from "../../../local";
import { backendEnabled, serverApi, projectMedia } from "../../../local";
import { Clapperboard, History, LoaderCircle, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { PlatformSnapshot } from "../../../local";
import { projectsUrl } from "../../../local";
import ExportHistory from "../media/ExportHistory";
import { exportFeedback } from "../media/feedbackExport";
import {
  exportVideos,
  importClips,
  importTimelineKey,
  visibleAt,
} from "../media/media";
import { timelineCanvasVersion, visibleClipsAt } from "../media/mediaPlan";
import { PlaybackPreload } from "../media/preload";
import { exportSceneVideos } from "../media/sceneExports";
import { pendingAnnotationPins } from "../project/frameFeedback";
import {
  activityForViewer,
  canReview,
  projectNames,
} from "../project/sharedReview";
import type {
  Activity,
  Clip,
  Command,
  DropTarget,
  Project,
} from "../project/types";
import type { TaggedFrame } from "../review/frameAnnotations";
import Inspector from "../review/Inspector";
import { useFrameAnnotationQueue } from "../review/useFrameAnnotationQueue";
import type { SlipPreview } from "../timeline/SlipClip";
import Timeline from "../timeline/Timeline";
import Viewer from "../viewer/Viewer";
import Header from "./Header";
import Updates from "./Updates";

import { useWorkspace } from "./useWorkspace";

const useProjectWorkspace = useWorkspace;
const savedStatus = backendEnabled ? "Saved to server" : "Saved locally";

type Modal = { revision: number } | null;
type FailedImport =
  | {
      kind: "prepare";
      error: string;
      processing: boolean;
      files: File[];
      linkedMedia?: string[];
      target: DropTarget;
      timeline: string;
    }
  | { kind: "save"; error: string };
const parentTarget: DropTarget = { kind: "cell", layerId: "parent", time: 0 };
export default function Workspace({
  projectId,
  connection,
  feedbackId,
  replyThread,
  session,
  onFiles,
}: {
  projectId: string;
  session: PlatformSnapshot;
  connection: PlatformSnapshot["connections"][number] | undefined;
  feedbackId: string | null;
  replyThread: string | null;
  onFiles: () => void;
}) {
  const author = session.actor.name;
  const [notice, setNotice] = useState("");
  const timer = useRef(0);
  const notify = useCallback((message: string) => {
    setNotice(message);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNotice(""), 6000);
  }, []);
  const ws = useProjectWorkspace(projectId, session, connection, notify);
  const annotations = useFrameAnnotationQueue({
    session,
    current: () => ws.latest.current,
    edit: ws.edit,
    flush: ws.flush,
    notify,
  });
  const project = useMemo(
    () =>
      backendEnabled
        ? ws.state.project
        : projectNames(ws.state.project, session.directory),
    [ws.state.project, session.directory],
  );
  const activity = useMemo(
    () =>
      backendEnabled
        ? ws.state.project.activity
        : activityForViewer(
            ws.state.project.activity,
            session.actor,
            session.directory,
            ws.state.aliasSeed ?? projectId,
          ),
    [
      ws.state.project.activity,
      ws.state.aliasSeed,
      session.actor,
      session.directory,
      projectId,
    ],
  );
  const [selection, setSelection] = useState<string[]>([]),
    [activeLayerId, setActiveLayerId] = useState("parent"),
    [time, setTime] = useState(0),
    [playing, setPlaying] = useState(false),
    [buffering, setBuffering] = useState(false),
    clock = useRef(0);
  const playbackFrame = useRef(0);
  const picture = useRef<HTMLDivElement>(null);
  const displayedTime = useRef(time);
  const [preload] = useState(() => new PlaybackPreload());
  const playbackUrl = useCallback((id: string) => preload.url(id), [preload]);
  useLayoutEffect(() => {
    displayedTime.current = time;
  }, [time]);
  const revealTimeRef = useRef<((time: number) => void) | null>(null);
  const [slipPreview, setSlipPreview] = useState<SlipPreview | null>(null);
  const selected = useMemo(
    () => selection.filter((id) => project.clips.some((c) => c.id === id)),
    [selection, project.clips],
  );
  const duration = useMemo(
    () => project.clips.reduce((n, c) => Math.max(n, c.start + c.length), 0),
    [project.clips],
  );
  const [snap, setSnap] = useState(true),
    [host, setHost] = useState<HTMLElement | null>(null),
    videoRef = useRef<HTMLVideoElement>(null);
  const [focused, setFocused] = useState<string | null>(null),
    [focusSeq, setFocusSeq] = useState(0),
    [reviewId, setReviewId] = useState<string | null>(null),
    [pinIds, setPinIds] = useState<string[] | null>(null);
  const [modal, setModal] = useState<Modal>(null),
    [mobile, setMobile] = useState("editor");
  const [handTool, setHandTool] = useState(false);
  const toggleHandTool = useCallback(() => {
    setHandTool((active) => !active);
    setMobile("editor");
  }, []);
  const [job, setJob] = useState(""),
    jobRef = useRef<AbortController | null>(null),
    importing = useRef(false),
    picker = useRef<HTMLInputElement>(null),
    target = useRef(parentTarget),
    commandRef = useRef<((cmd: Command) => void) | null>(null);
  const [failedImport, setFailedImport] = useState<FailedImport | null>(null);
  const [savingTimeline, setSavingTimeline] = useState(false);
  const [showExports, setShowExports] = useState(false);
  const [exportWaiting, setExportWaiting] = useState(false);
  const staleImport = useMemo(
    () =>
      failedImport?.kind === "prepare" &&
      failedImport.timeline !== importTimelineKey(ws.state.project),
    [failedImport, ws.state.project],
  );
  useEffect(() => {
    if (failedImport?.kind === "save" && ws.status === savedStatus)
      setFailedImport(null);
  }, [ws.status, failedImport]);
  const timelineProject = useMemo(
    () =>
      pinIds
        ? {
            ...project,
            feedback: project.feedback.filter((f) => pinIds.includes(f.id)),
          }
        : project,
    [project, pinIds],
  );
  const pendingPins = useMemo(
    () => (pinIds ? [] : pendingAnnotationPins(project, annotations.previews)),
    [project, annotations.previews, pinIds],
  );
  useEffect(() => {
    return () => {
      jobRef.current?.abort();
      preload.clear();
      clearTimeout(timer.current);
    };
  }, [preload]);
  const position = useCallback((t: number) => {
    clock.current = Math.max(0, t);
    setTime(clock.current);
  }, []);
  const seek = useCallback(
    (t: number) => {
      setReviewId(null);
      position(Math.min(t, duration));
    },
    [duration, position],
  );
  const pause = useCallback(
    (frameTime?: number) => {
      cancelAnimationFrame(playbackFrame.current);
      setPlaying(false);
      if (frameTime !== undefined) position(frameTime);
    },
    [position],
  );
  const play = useCallback(() => {
    if (!duration) return;
    setReviewId(null);
    if (clock.current >= duration) position(0);
    setPlaying((on) => !on);
  }, [duration, position]);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let waiting = false;
    const frame = (value: number) => Math.floor(value * 24 + 0.000001);
    function tick(now: number) {
      const elapsed = Math.min((now - last) / 1000, 0.1);
      last = now;
      playbackFrame.current = requestAnimationFrame(tick);
      // Wait for React to install the players for this frame at a clip boundary.
      if (frame(displayedTime.current) !== frame(clock.current)) return;
      const videos =
        picture.current?.querySelectorAll<HTMLVideoElement>(
          "video[data-playback-clip]",
        ) ?? [];
      const pending = Array.from(videos).some((video) => {
        const src = video.getAttribute("src");
        return (
          !src ||
          video.currentSrc !== new URL(src, document.baseURI).href ||
          video.seeking ||
          (video.readyState < 3 && !(video.ended && video.readyState >= 2))
        );
      });
      if (pending !== waiting) {
        waiting = pending;
        setBuffering(waiting);
        return;
      }
      if (waiting) return;
      const t = Math.min(duration, clock.current + elapsed);
      clock.current = t;
      setTime(frame(t) / 24);
      if (t >= duration) {
        cancelAnimationFrame(playbackFrame.current);
        setPlaying(false);
      }
    }
    playbackFrame.current = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(playbackFrame.current);
      setBuffering(false);
    };
  }, [playing, duration]);
  useEffect(() => {
    if (clock.current > duration) position(duration);
  }, [duration, position]);
  const stack = visibleClipsAt(project, time);
  const canvasSource = useMemo(() => timelineCanvasVersion(project), [project]);
  const baseClip = stack.at(-1),
    review = project.feedback.find((f) => f.id === reviewId),
    historical = review && project.clips.find((c) => c.id === review.clipId);
  const activeClip =
    review && historical
      ? {
          ...historical,
          active: review.versionId,
          start: time,
          offset: review.sourceTime,
        }
      : baseClip &&
          slipPreview?.id === baseClip.id &&
          slipPreview.version === baseClip.active
        ? { ...baseClip, offset: slipPreview.offset }
        : baseClip;
  const seekFeedback = useCallback(
    (id: string, panel?: "editor" | "inspector") => {
      const p = ws.latest.current.project,
        f = p.feedback.find((f) => f.id === id),
        c = f && p.clips.find((c) => c.id === f.clipId);
      if (!f || !c) {
        notify("This feedback is unavailable.");
        return false;
      }
      const t = c.start + f.sourceTime - c.offset,
        at = Math.min(Math.max(t, c.start), c.start + c.length);
      const timeline = visibleAt(p, at);
      setReviewId(
        t !== at || timeline?.id !== c.id || f.versionId !== c.active
          ? id
          : null,
      );
      pause();
      position(at);
      revealTimeRef.current?.(at);
      setSelection([c.id]);
      if (panel) setMobile(panel);
      return true;
    },
    [ws.latest, pause, position, notify],
  );
  const openFeedback = useCallback(
    (id: string) => {
      if (seekFeedback(id, "inspector")) {
        setFocused(id);
        setFocusSeq((n) => n + 1);
      }
    },
    [seekFeedback],
  );
  const jumped = useRef(false);
  useEffect(() => {
    if (!ws.ready || jumped.current || feedbackId || !duration) return;
    jumped.current = true;
    const params = new URLSearchParams(location.search);
    const at = Number(params.get("at"));
    const clipId=params.get("clip");
    if(clipId) setSelection([clipId]);
    if (Number.isFinite(at) && at > 0) {
      seek(at);
      revealTimeRef.current?.(at);
    }
  }, [ws.ready, feedbackId, duration, seek]);
  const openedFeedback = useRef<string | null>(null);
  useEffect(() => {
    if (ws.ready && feedbackId && openedFeedback.current !== feedbackId) {
      openedFeedback.current = feedbackId;
      openFeedback(feedbackId);
    }
  }, [ws.ready, feedbackId, openFeedback]);
  const command = useCallback((cmd: Command) => {
    if (cmd === "slip") setMobile("editor");
    setReviewId(null);
    commandRef.current?.(cmd);
  }, []);
  function postTag(frame: TaggedFrame) {
    pause(
      Math.min(
        duration,
        Math.max(0, frame.clip.start + frame.sourceTime - frame.clip.offset),
      ),
    );
    void annotations.post({
      ...frame,
      frameTag: { ...frame.frameTag, id: crypto.randomUUID() },
    });
  }
  function select(ids: string[]) {
    setSelection(ids);
    setReviewId(null);
  }
  function toggleClipVisibility(clip: Clip) {
    setReviewId(null);
    ws.edit(
      "Edited",
      `${clip.hidden ? "Showed" : "Hid"} clip ${clip.name}`,
      (draft) => {
        const placement = draft.clips.find((item) => item.id === clip.id);
        if (!placement) return;
        placement.hidden = !placement.hidden;
        placement.editor = author;
        placement.edited = Date.now();
      },
      false,
      clip.id,
    );
  }
  function pick(t: DropTarget) {
    if (jobRef.current) {
      notify("Finish the current media operation first.");
      return;
    }
    target.current = t;
    picker.current?.click();
  }
  const onImport = async (files: File[], target: DropTarget, linkedMedia?:string[]) => {
    if (!files.length || jobRef.current) return;
    const original = ws.latest.current.project;
    const timeline = importTimelineKey(original);
    const t = { ...target };
    setFailedImport(null);
    const controller = new AbortController();
    jobRef.current = controller;
    importing.current = true;
    setJob(
      "Importing " +
        files.length +
        " " +
        (files.length === 1 ? "clip" : "clips") +
        "…",
    );
    let staged: Awaited<ReturnType<typeof importClips>> | undefined;
    let placed = false;
    try {
      const apply = await importClips(
        files,
        t,
        original,
        author,
        controller.signal,
        session.actor.id,
        setJob,
        linkedMedia,
      );
      staged = apply;
      controller.signal.throwIfAborted();
      if (timeline !== importTimelineKey(ws.latest.current.project))
        throw new Error(
          "The timeline changed during import. Drop the clips again.",
        );
      const oldIds = new Set(original.clips.map((c) => c.id));
      let ids: string[] = [],
        start = 0;
      ws.edit(
        "Uploaded",
        (linkedMedia ? "linked " : "uploaded ") + files.map((f) => f.name).join(", "),
        (p) => {
          apply(p);
          placed = true;
          ids =
            t.kind === "version" && t.clipId
              ? [t.clipId]
              : p.clips
                  .filter((c) => !oldIds.has(c.id))
                  .sort((a, b) => a.start - b.start)
                  .map((c) => c.id);
          start = p.clips.find((c) => c.id === ids[0])?.start ?? 0;
        },
        false,
        t.clipId,
      );
      if (ids.length) {
        pause();
        position(start);
        select(ids);
      }
      if (placed) {
        setSavingTimeline(true);
        setJob(
          backendEnabled
            ? "Saving the shared timeline…"
            : "Saving the project timeline…",
        );
        await ws.flushLocal();
      }
    } catch (err) {
      if (
        err instanceof MediaUploadCancellationError ||
        (!controller.signal.aborted &&
          !(err instanceof DOMException && err.name === "AbortError"))
      ) {
        const error =
          err instanceof Error ? err.message : "Could not import the clips.";
        setFailedImport(
          placed
            ? { kind: "save", error }
            : {
                kind: "prepare",
                error,
                processing: err instanceof MediaProcessingPending,
                files,
                linkedMedia,
                target: t,
                timeline,
              },
        );
      }
    } finally {
      try {
        await staged?.discard();
      } catch {
        notify("Could not clean up unused import data.");
      }
      importing.current = false;
      jobRef.current = null;
      setSavingTimeline(false);
      setJob("");
    }
  };
  useEffect(() => {
    async function addVideo(event:MessageEvent) {
      if(event.source!==window.parent || event.origin!==location.origin ||
        event.data?.type!=="khp:insert" || event.data.board!==projectId) return;
      const {file,version,clip}=event.data;
      try {
        if(jobRef.current || !ws.ready) throw Error("Finish the current operation first.");
        const {url,name,key}=await projectMedia(file,version);
        const response=await fetch(url);
        if (!response.ok) throw Error("This file is unavailable.");
        const blob=await response.blob();
        const clips=ws.latest.current.project.clips;
        const current=clips.find(c=>c.id===clip);
        if(clip && !current) throw Error("This shot is no longer available.");
        const destination:DropTarget=current ? {
          kind:"version",layerId:current.layerId,clipId:current.id,time:current.start
        } : {...parentTarget, time:Math.max(0,...clips.map(c=>c.start+c.length))};
        await onImport([new File([blob],name,{type:blob.type})], destination, [key]);
      } catch(e) { notify(e instanceof Error ? e.message : "Cannot add this video."); }
    }
    window.addEventListener("message",addVideo);
    return ()=>window.removeEventListener("message",addVideo);
  });
  async function retryImport() {
    if (!failedImport || jobRef.current) return;
    if (failedImport.kind === "prepare") {
      if (
        failedImport.timeline === importTimelineKey(ws.latest.current.project)
      )
        await onImport(failedImport.files, failedImport.target, failedImport.linkedMedia);
      return;
    }
    // File blobs and placements already exist. Retry only the failed project save.
    jobRef.current = new AbortController();
    setSavingTimeline(true);
    setJob(
      backendEnabled
        ? "Saving the shared timeline…"
        : "Saving the timeline in this browser…",
    );
    try {
      ws.retry();
      await ws.flushLocal();
      setFailedImport(null);
    } catch (cause) {
      setFailedImport({
        kind: "save",
        error:
          cause instanceof Error
            ? cause.message
            : "Could not save the project.",
      });
    } finally {
      jobRef.current = null;
      setSavingTimeline(false);
      setJob("");
    }
  }
  async function work(kind: "full" | "selected" | "preload" | "feedback") {
    if (kind === "feedback" && annotations.hasPending()) {
      notify("Finish saving feedback before exporting it.");
      return;
    }
    if (jobRef.current) return;
    const ctrl = new AbortController();
    jobRef.current = ctrl;
    const serverExport =
      backendEnabled && (kind === "full" || kind === "selected");
    setExportWaiting(serverExport);
    setJob(kind === "feedback" ? "Preparing feedback…" : "Preparing videos…");
    try {
      if (kind === "preload") {
        const layer = project.layers.some((layer) => layer.id === activeLayerId)
          ? activeLayerId
          : "parent";
        const { count, total } = await preload.prepareProject(
          project,
          layer,
          setJob,
          ctrl.signal,
        );
        notify(
          count === total
            ? `${count} ${count === 1 ? "video" : "videos"} preloaded.`
            : `${count} of ${total} videos preloaded. Remaining videos will stream on demand.`,
        );
      } else if (kind === "feedback") {
        await ws.flush();
        ctrl.signal.throwIfAborted();
        const snapshot = backendEnabled
          ? await serverApi.request<{ revision: number; project: Project }>(
              `${projectsUrl}/${encodeURIComponent(projectId)}/timeline`,
              { signal: ctrl.signal },
            )
          : {
              revision: ws.latest.current.revision,
              project: projectNames(
                ws.latest.current.project,
                session.directory,
              ),
            };
        const count = await exportFeedback(
          snapshot.project,
          {
            projectId,
            revision: snapshot.revision,
            storage: backendEnabled ? "server" : "browser",
            exporterId: session.actor.id,
          },
          setJob,
          ctrl.signal,
        );
        notify(`Exported ${count} feedback ${count === 1 ? "pin" : "pins"}.`);
      } else {
        if (serverExport) {
          await ws.flush();
          const result = await exportSceneVideos(
            projectId,
            ws.latest.current.revision,
            session.actor.id,
            kind === "selected" ? selected : null,
            setJob,
            ctrl.signal,
          );
          if (result.state === "failed") {
            setShowExports(true);
            return;
          }
        } else
          await exportVideos(
            project,
            kind === "selected" ? selected : null,
            setJob,
            ctrl.signal,
          );
        notify("Export finished.");
      }
    } catch (e) {
      notify(
        ctrl.signal.aborted
          ? serverExport
            ? "Stopped waiting. Check Export history for submitted jobs."
            : "Cancelled."
          : e instanceof Error
            ? e.message
            : "Media operation failed.",
      );
    } finally {
      jobRef.current = null;
      setJob("");
      setExportWaiting(false);
    }
  }
  async function exit(showLinks = false, view?:string) {
    if (annotations.hasPending()) {
      notify("Finish saving feedback before exiting.");
      return;
    }
    if (voiceBusy) {
      notify("Submit or discard the voice recording first.");
      return;
    }
    if (jobRef.current) {
      notify("Finish or cancel the media operation before exiting.");
      return;
    }
    try {
      await ws.flush();
      pause();
      if (showLinks) {
        const note =
          activeClip &&
          project.feedback.find(
            (f) =>
              f.id === (reviewId || focused) &&
              f.clipId === activeClip?.id &&
              Math.abs(
                f.sourceTime - (time - activeClip.start + activeClip.offset),
              ) < 0.01,
          );
        window.parent.postMessage(
          {
            type: "khp:project",
            view,
            clip: activeClip?.id,
            at: time,
            feedback: note?.id,
          },
          location.origin,
        );
      } else onFiles();
    } catch (e) {
      notify(String(e instanceof Error ? e.message : e));
    }
  }
  function openActivity(a: Activity) {
    if (a.feedbackId) {
      openFeedback(a.feedbackId);
      return;
    }
    const c = project.clips.find((c) => c.id === a.clipId);
    if (c) {
      pause();
      select([c.id]);
      seek(c.start);
      setMobile("editor");
    } else notify("This clip is no longer on the timeline.");
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (defaultPrevented(e) || modal || showExports || !ws.ready) return;
      if (
        e.key.toLowerCase() === "h" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey &&
        !document.querySelector("dialog[open], [aria-modal=true]")
      ) {
        e.preventDefault();
        toggleHandTool();
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        play();
        return;
      }
      let cmd: Command | undefined;
      if (e.key === "Delete" || e.key === "Backspace") cmd = "delete";
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === "z") cmd = e.shiftKey ? "redo" : "undo";
        if (e.key.toLowerCase() === "y") cmd = "redo";
      }
      if (cmd) {
        e.preventDefault();
        command(cmd);
      }
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [modal, showExports, ws.ready, play, command, toggleHandTool]);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (modal) dialog.current?.showModal();
    else dialog.current?.close();
  }, [modal]);
  if (!ws.ready)
    return (
      <main className="sf-opening">
        <Clapperboard />
        <strong>SceneFlow</strong>
        <p>{ws.status}</p>
        {ws.status.startsWith("Could") && (
          <button type="button" onClick={onFiles}>
            Back to Files
          </button>
        )}
      </main>
    );
  return (
    <div className="sf-workspace">
      <Header
        project={project}
        discardFailedFeedback={annotations.discardFailed}
        author={author}
        status={ws.status}
        backgroundSaving={
          annotations.previews.length > 0 ||
          ws.status.startsWith("Saving") ||
          ws.status.startsWith("Restoring")
        }
        backgroundError={
          annotations.error || (ws.status === "Save failed" ? ws.status : "")
        }
        selected={selected.length}
        job={job}
        busy={!!job}
        rename={(name) =>
          ws.edit("Edited", "renamed the project", (p) => {
            p.title = name;
          })
        }
        session={session}
        points={() => setModal({ revision: ws.state.revision })}
        render={(s) => void work(s ? "selected" : "full")}
        exportFeedback={() => void work("feedback")}
        exportHistory={backendEnabled ? () => setShowExports(true) : undefined}
        preload={() => void work("preload")}
        exit={() => void exit()}
        onProject={(view) => void exit(true, view)}
        retry={() => {
          if (ws.status === "Save failed") ws.retry();
          void annotations.retry();
        }}
      />
      {showExports && (
        <ExportHistory
          projectId={projectId}
          actorId={session.actor.id}
          onClose={() => setShowExports(false)}
        />
      )}
      <nav className="sf-mobile-tabs" aria-label="Workspace panels">
        {["activity", "editor", "inspector"].map((view) => (
          <button
            key={view}
            type="button"
            aria-pressed={mobile === view}
            onClick={() => setMobile(view)}
          >
            {view === "inspector"
              ? "Clip panel"
              : view === "activity"
                ? "Updates"
                : "Timeline"}
          </button>
        ))}
      </nav>
      {failedImport && !job && (
        <div className="sf-import-failed" role="alert">
          <span>
            <strong>
              {failedImport.kind === "save"
                ? "Timeline save failed"
                : failedImport.processing
                  ? "Upload received"
                  : "Clip import failed"}
            </strong>
            {failedImport.error}
            {staleImport && (
              <small>
                The timeline changed. Choose the files and their placement
                again.
              </small>
            )}
          </span>
          <button
            type="button"
            disabled={staleImport}
            onClick={() => void retryImport()}
          >
            {failedImport.kind === "save"
              ? "Retry save"
              : failedImport.processing
                ? "Check processing"
                : "Retry import"}
          </button>
          <button
            type="button"
            aria-label="Dismiss import error"
            onClick={() => setFailedImport(null)}
          >
            <X size={15} />
          </button>
        </div>
      )}
      <main className="sf-layout" data-panel={mobile}>
        <Updates
          items={activity}
          author={author}
          actorId={session.actor.id}
          open={openActivity}
          historyUrl={
            backendEnabled
              ? `/api/v1/sceneflow/projects/${projectId}/activity`
              : undefined
          }
        />
        <div className="sf-center">
          <Viewer
            underlays={review && historical ? [] : stack.slice(0, -1)}
            actorId={session.actor.id}
            clip={activeClip}
            canvasSource={review && historical ? undefined : canvasSource}
            slipPreview={slipPreview}
            time={time}
            playing={playing && !buffering}
            buffering={playing && buffering}
            empty={!project.clips.length}
            videoRef={videoRef}
            pictureRef={picture}
            playbackUrl={playbackUrl}
            setHost={setHost}
            notify={notify}
            postTag={canReview(session.actor) ? postTag : undefined}
            pick={() => pick(parentTarget)}
            onFiles={(fs) => void onImport(fs, parentTarget)}
            review={
              historical && review
                ? "Reviewing " +
                  historical.name +
                  " · V" +
                  (historical.versions.findIndex(
                    (v) => v.id === review.versionId,
                  ) +
                    1)
                : ""
            }
            closeReview={() => setReviewId(null)}
          />
          <Timeline
            paletteScope={
              backendEnabled
                ? { projectId, actorId: session.actor.id }
                : undefined
            }
            revealTimeRef={revealTimeRef}
            onToggleClipVisibility={toggleClipVisibility}
            onSlipPreview={setSlipPreview}
            onActiveLayer={setActiveLayerId}
            project={timelineProject}
            pendingPins={pendingPins}
            edit={ws.edit}
            selected={selected}
            select={select}
            time={time}
            seek={seek}
            playing={playing}
            play={play}
            undo={ws.undo}
            redo={ws.redo}
            canUndo={ws.canUndo}
            canRedo={ws.canRedo}
            onImport={onImport}
            pick={pick}
            notify={notify}
            author={author}
            onPin={openFeedback}
            commandRef={commandRef}
            handTool={handTool}
            toggleHandTool={toggleHandTool}
            snap={snap}
            setSnap={setSnap}
          />
        </div>
        <div className="sf-inspector-shell">
          <Inspector
            directory={session.directory}
            aliasSeed={ws.state.aliasSeed ?? projectId}
            replyThread={replyThread}
            projectId={projectId}
            sectionId={connection?.sectionId}
            threads={
              connection ? session.threads : session.detachedFeedbackThreads
            }
            flush={ws.flush}
            actor={session.actor}
            onShowInspector={() => setMobile("inspector")}
            activeLayerId={activeLayerId}
            project={project}
            pendingAnnotations={annotations.previews}
            edit={ws.edit}
            selected={selected}
            time={time}
            activeClip={activeClip}
            author={author}
            command={command}
            handTool={handTool}
            toggleHandTool={toggleHandTool}
            pick={pick}
            notify={notify}
            postStroke={annotations.post}
            pause={pause}
            seekFeedback={seekFeedback}
            focusedFeedback={focused}
            focusSeq={focusSeq}
            overlayHost={host}
            videoRef={videoRef}
            canUndo={ws.canUndo}
            canRedo={ws.canRedo}
            snap={snap}
            onPinFilter={setPinIds}
            onVoiceBusy={setVoiceBusy}
            onVersionSelected={() => setReviewId(null)}
          />
        </div>
      </main>
      <input
        ref={picker}
        type="file"
        className="sf-file"
        accept={
          backendEnabled
            ? "video/*,.mp4,.mov,.m4v,.webm,.mxf,.avi,.mkv,.mts,.m2ts"
            : "video/*,.mp4,.mov,.m4v,.webm,.mkv"
        }
        multiple
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          void onImport(files, target.current);
        }}
      />
      {job && (
        <output className="sf-job">
          <LoaderCircle size={15} />
          {job}
          {!savingTimeline && (
            <button
              type="button"
              onClick={() =>
                jobRef.current?.abort(
                  backendEnabled && importing.current
                    ? new MediaUploadCancelled()
                    : undefined,
                )
              }
            >
              {exportWaiting ? "Stop waiting" : "Cancel"}
            </button>
          )}
        </output>
      )}
      {notice && (
        <output className="sf-toast">
          {notice}
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => setNotice("")}
          >
            <X size={14} />
          </button>
        </output>
      )}
      <dialog
        ref={dialog}
        className="sf-dialog"
        onCancel={() => setModal(null)}
      >
        <div className="sf-dialog-title">
          <h2>Checkpoints</h2>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={() => setModal(null)}
          >
            <X size={17} />
          </button>
        </div>
        {ws.state.checkpoints.length ? (
          <ul>
            {ws.state.checkpoints.map((point) => (
              <li key={point.id}>
                <History size={17} />
                <span>
                  {point.reason}
                  <small>{new Date(point.created).toLocaleString()}</small>
                </span>
                {canReview(session.actor) && (
                  <button
                    type="button"
                    disabled={!modal || ws.status !== savedStatus}
                    onClick={async () => {
                      if (modal && (await ws.restore(point, modal.revision))) {
                        pause();
                        setReviewId(null);
                        select([]);
                        setModal(null);
                        notify("Checkpoint restored.");
                      }
                    }}
                  >
                    Restore
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p>
            Checkpoints appear here before a layer or multiple clips are
            deleted.
          </p>
        )}
      </dialog>
    </div>
  );
}
function defaultPrevented(e: KeyboardEvent) {
  const el = e.target;
  return (
    e.defaultPrevented ||
    e.repeat ||
    e.isComposing ||
    e.keyCode === 229 ||
    (el instanceof HTMLElement &&
      (el.isContentEditable ||
        !!el.closest(
          "textarea,select,[role=textbox],dialog[open],[popover]",
        ))) ||
    (el instanceof HTMLInputElement &&
      !(el.type === "range" && e.key.toLowerCase() === "h")) ||
    (e.code === "Space" && el instanceof HTMLElement && !!el.closest("button"))
  );
}
