import { ApiError, backendEnabled, errorText } from "@khp/platform/server-api";
import { useEffect, useRef, useState } from "react";
import type { PlatformSnapshot } from "../../lib/platform";
import { feedbackFrameTags } from "../project/frameFeedback";
import { withFeedbackTimecodes } from "../project/workflow";
import type { Clip, Edit, Feedback, Project } from "../project/types";
import type { FeedbackDefaults } from "./feedbackDefaults";
import {
  type DrawnFrame,
  saveFrameAnnotation,
  type TaggedFrame,
} from "./frameAnnotations";

type AnnotationJob = {
  frame: TaggedFrame | DrawnFrame;
  preview: Feedback;
  revision: number;
  result?: Awaited<ReturnType<typeof saveFrameAnnotation>>;
  resolve: (id?: string) => void;
};

export function useFrameAnnotationQueue({
  session,
  current,
  edit,
  flush,
  notify,
  defaults,
}: {
  session: PlatformSnapshot;
  current: () => { project: Project; revision: number };
  edit: Edit;
  flush: () => Promise<void>;
  notify: (message: string) => void;
  defaults?: (clip: Clip) => FeedbackDefaults;
}) {
  const jobs = useRef<AnnotationJob[]>([]);
  const active = useRef(false);
  const running = useRef(false);
  const [previews, setPreviews] = useState<Feedback[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    active.current = true;
    function beforeUnload(event: BeforeUnloadEvent) {
      if (jobs.current.length) event.preventDefault();
    }
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      active.current = false;
      window.removeEventListener("beforeunload", beforeUnload);
      for (const job of jobs.current) job.resolve();
      jobs.current = [];
    };
  }, []);

  async function save(job: AnnotationJob) {
    const { frame, preview } = job;
    for (let attempt = 0; active.current; attempt++) {
      try {
        if (backendEnabled) await flush();
        if (!job.result && active.current) {
          // Each attempt starts from the original capture, before any marks were painted.
          const canvas = document.createElement("canvas");
          canvas.width = frame.canvas.width;
          canvas.height = frame.canvas.height;
          const context = canvas.getContext("2d");
          if (!context)
            throw new Error("Could not copy the captured review frame.");
          context.drawImage(frame.canvas, 0, 0);
          const editActive: Edit = (...args) => active.current && edit(...args);
          job.result = await saveFrameAnnotation(
            { ...frame, canvas },
            session,
            () => current().project,
            editActive,
            backendEnabled ? job.revision : undefined,
            preview.id,
            { assigneeId: preview.assigneeId, department: preview.department },
          );
          if (backendEnabled) await flush();
        }
        return job.result;
      } catch (cause) {
        // If the editor still owns the optimistic write, retry its queued command with the same operation ID.
        const stillQueued =
          job.result &&
          current().project.feedback.some(
            (item) =>
              item.id === job.result?.id &&
              ("frameTag" in frame
                ? feedbackFrameTags(item).some(
                    (tag) => tag.id === frame.frameTag.id,
                  )
                : item.strokes?.some(
                    (stroke) => stroke.id === frame.stroke.id,
                  )),
          );
        if (stillQueued) throw cause;
        job.result = undefined;
        if (
          !(
            backendEnabled &&
            cause instanceof ApiError &&
            cause.status === 409 &&
            attempt < 2
          )
        )
          throw cause;
      }
    }
  }

  async function drain() {
    if (running.current || !jobs.current.length) return;
    running.current = true;
    setError("");
    try {
      while (active.current && jobs.current.length) {
        const job = jobs.current[0];
        const result = await save(job);
        if (!active.current) return;
        jobs.current.shift();
        setPreviews(jobs.current.map((entry) => entry.preview));
        job.resolve(result?.id);
      }
    } catch (cause) {
      if (active.current) {
        const message = errorText(cause);
        setError(message);
        notify(message);
      }
    } finally {
      running.current = false;
    }
  }

  function discardFailed() {
    if (running.current || !error || jobs.current[0]?.result) return;
    jobs.current.shift()?.resolve();
    setPreviews(jobs.current.map((entry) => entry.preview));
    setError("");
    void drain();
  }

  function post(frame: TaggedFrame | DrawnFrame) {
    const tag = "frameTag" in frame ? frame.frameTag : undefined;
    const preview: Feedback = withFeedbackTimecodes(
      {
        id: crypto.randomUUID(),
        clipId: frame.clip.id,
        versionId: frame.clip.active,
        sourceTime: frame.sourceTime,
        author: session.actor.name,
        authorId: session.actor.id,
        kind: tag ? "text" : "drawing",
        text:
          tag?.label ??
          ("stroke" in frame && frame.stroke.shape === "text"
            ? (frame.stroke.text ?? "")
            : ""),
        status: "pending",
        created: Date.now(),
        ...defaults?.(frame.clip),
        frameTags: tag ? [tag] : undefined,
        strokes: "stroke" in frame ? [frame.stroke] : undefined,
      },
      frame.clip,
    );
    return new Promise<string | undefined>((resolve) => {
      jobs.current.push({
        frame,
        preview,
        revision: current().revision,
        resolve,
      });
      setPreviews(jobs.current.map((entry) => entry.preview));
      if (!error) void drain();
    }).then((id) => {
      if (id && tag) notify(`Saved image feedback: ${tag.label}`);
      return id;
    });
  }

  return {
    previews,
    error,
    post,
    retry: drain,
    discardFailed:
      error && !jobs.current[0]?.result ? discardFailed : undefined,
    hasPending: () => jobs.current.length > 0,
  };
}
