import { confirmMediaAttached } from "@khp/platform/media-client";
import { ApiError, errorText, serverApi } from "@khp/platform/server-api";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PlatformSnapshot } from "../../lib/platform";
import { bindMediaScope, projectsUrl } from "../../lib/scene-server";
import { mayApplyFeedback } from "../project/sharedReview";
import { allProjectFeedback, canEditTimeline, mayApplyProjectChange, newlyPublishedFeedback, normalizeProjectWorkflow } from "../project/workflow";
import type { Checkpoint, Saved } from "../project/storage";
import {
  type Edit,
  emptyProject,
  type Feedback,
  type Project,
} from "../project/types";

type Request = {
  url: string;
  method: "POST" | "PATCH" | "DELETE";
  fields: object;
  operationId: string;
  base?: number;
  submittedDraftId?: string;
};
const geometry = (p: Project) => ({
  layers: p.layers,
  clips: p.clips,
  shots: p.shots,
  shotDetails: p.shotDetails,
  allowOverlap: !!p.allowOverlap,
  stageDefinitions: p.stageDefinitions,
  workspaceSettings: p.workspaceSettings,
  mediaBin: p.mediaBin,
  sequences: p.sequences,
  activeSequenceId: p.activeSequenceId,
});
const equal = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

function editRequest(
  projectId: string,
  old: Project,
  next: Project,
  feedbackId?: string,
  action?: string,
  storedDraft?: Feedback,
): Request | undefined {
  const root = projectsUrl + "/" + projectId;
  const operationId = crypto.randomUUID();
  const additions = newlyPublishedFeedback(old, next).filter((item) => !old.feedback.some((prior) => prior.id === item.id));
  const stateChanges = next.feedback.filter(item => {
    const prior = old.feedback.find(entry => entry.id === item.id);
    return prior && prior.status !== "draft" && item.status !== "draft" && prior.status !== item.status;
  }).map(item => ({ id: item.id, status: item.status }));
  feedbackId ??= next.feedback.find((item) => !equal(item, old.feedback.find((prior) => prior.id === item.id)))?.id ??
    old.feedback.find((item) => !next.feedback.some((entry) => entry.id === item.id))?.id;
  if (old.title !== next.title)
    return {
      url: root,
      method: "PATCH",
      fields: { title: next.title },
      operationId,
    };
  if (!equal(geometry(old), geometry(next)) || additions.length > 1 || stateChanges.length > 1)
    return {
      url: root + "/commands",
      method: "POST",
      fields: {
        timeline: geometry(next),
        ...(additions.length > 0 && { feedbackAdditions: additions }),
        ...(stateChanges.length > 0 && { feedbackStateChanges: stateChanges }),
        ...(action === "Snap All" && { timingAction: "snap" }),
        ...(action === "Rearrange" && { timingAction: "rearrange" }),
      },
      operationId,
    };
  const previous = old.feedback.find((f) => f.id === feedbackId);
  const before = previous?.status === "draft" ? storedDraft : previous;
  const after = next.feedback.find((f) => f.id === feedbackId);
  if (equal(before, after)) return;
  const item = "/api/v1/sceneflow/feedback/" + feedbackId;
  if (!after) return { url: item, method: "DELETE", fields: {}, operationId };
  if (!before)
    return {
      url: root + (after.frameImage ? "/frame-annotations" : "/feedback"),
      method: "POST",
      fields: { feedback: after },
      operationId,
    };
  const feedback = {
    ...after,
    ...Object.fromEntries(
      (
        [
          "image",
          "audio",
          "frameImage",
          "strokes",
          "frameTags",
          "colorLabels",
          "hasBakedAnnotations",
          "assigneeId",
          "department",
        ] as const
      )
        .filter((key) => before[key] !== undefined && after[key] === undefined)
        .map((key) => [key, null]),
    ),
  };
  if (before.status !== after.status)
    return {
      url: item + (before.status === "draft" ? "/publish" : "/state"),
      method: "POST",
      fields: { feedback },
      operationId,
    };
  return {
    url: item,
    method: "PATCH",
    fields: { feedback },
    operationId,
  };
}

export function useServerWorkspace(
  projectId: string,
  session: PlatformSnapshot,
  _connection: unknown,
  notify: (message: string) => void,
) {
  const actor = session.actor;
  const root = projectsUrl + "/" + projectId;
  const [state, setState] = useState<Saved>(() => ({
    revision: 0,
    project: emptyProject(),
    checkpoints: [],
  }));
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState("Opening project");
  const latest = useRef(state);
  const revision = useRef(0);
  const generation = useRef(0);
  const requests = useRef<Request[]>([]);
  const processing = useRef<Promise<void> | undefined>(undefined);
  const failure = useRef<Error | null>(null);
  // Draft edits stay in this editor. Keep the server version for drafts saved by older clients.
  const drafts = useRef(new Map<string, Feedback>());
  const storedDrafts = useRef(new Map<string, Feedback>());
  const undoStack = useRef<Project[]>([]);
  const redoStack = useRef<Project[]>([]);
  const restoring = useRef(false);
  const assign = useCallback((value: Saved) => {
    value = { ...value, project: normalizeProjectWorkflow(value.project) };
    confirmMediaAttached([
      ...value.project.clips.flatMap((c) => c.versions.map((v) => v.mediaId)),
      ...(value.project.mediaBin ?? []).map((item) => item.version.mediaId),
      ...value.project.feedback.flatMap((f) =>
        [f.image, f.frameImage, f.audio].filter((id): id is string => !!id),
      ),
    ]);
    const feedback = new Map(
      value.project.feedback.map((item) => [item.id, item]),
    );
    const clips = new Map(value.project.clips.map((clip) => [clip.id, clip]));
    const visible = new Map(
      latest.current.project.feedback.map((item) => [item.id, item]),
    );
    const hasVersion = (item: Feedback) =>
      clips
        .get(item.clipId)
        ?.versions.some((version) => version.id === item.versionId);
    for (const [id, draft] of drafts.current) {
      const remote = feedback.get(id);
      const current = visible.get(id);
      const location =
        remote ?? (current && hasVersion(current) ? current : draft);
      if (
        !hasVersion(location) ||
        (remote ? remote.status !== "draft" : storedDrafts.current.has(id))
      ) {
        drafts.current.delete(id);
      } else {
        const next = {
          ...draft,
          clipId: location.clipId,
          versionId: location.versionId,
          sourceTime: location.sourceTime,
        };
        drafts.current.set(id, next);
        feedback.set(id, next);
      }
    }
    storedDrafts.current = new Map(
      value.project.feedback
        .filter((item) => item.status === "draft")
        .map((item) => [item.id, item]),
    );
    value = {
      ...value,
      project: { ...value.project, feedback: [...feedback.values()] },
    };
    latest.current = value;
    revision.current = value.revision;
    setState(value);
    setReady(true);
    setStatus("Saved to server");
  }, []);
  const load = useCallback(
    () =>
      serverApi.request<Saved>(`${root}/timeline`, {
        signal: AbortSignal.timeout(30000),
      }),
    [root],
  );
  const process = useCallback(() => {
    if (processing.current) return processing.current;
    const ticket = generation.current;
    const current = () => ticket === generation.current;
    const work = (async () => {
      failure.current = null;
      try {
        while (current()) {
          while (requests.current.length && current()) {
            const request = requests.current[0];
            request.base ??= revision.current;
            setStatus("Saving to server");
            const result = await serverApi.request<{ revision: number }>(
              request.url,
              {
                method: request.method,
                actorId: actor.id,
                signal: AbortSignal.timeout(30000),
                body: {
                  ...request.fields,
                  expectedRevision: request.base,
                  operationId: request.operationId,
                },
              },
            );
            if (!current()) return;
            revision.current = result.revision;
            if (request.submittedDraftId)
              drafts.current.delete(request.submittedDraftId);
            requests.current.shift();
          }
          const fresh = await load();
          if (!current()) return;
          if (!requests.current.length) {
            if (fresh.revision !== revision.current) {
              undoStack.current = [];
              redoStack.current = [];
            }
            assign(fresh);
            return;
          }
        }
      } catch (error) {
        if (!current()) return;
        const message = errorText(error);
        if (
          error instanceof ApiError &&
          error.status >= 400 &&
          error.status < 500
        ) {
          requests.current = [];
          undoStack.current = [];
          redoStack.current = [];
          try {
            const fresh = await load();
            if (current()) {
              assign(fresh);
              setStatus("Save failed");
            }
          } catch {
            if (current()) {
              setStatus("Could not open this project. " + message);
              setReady(false);
            }
          }
        } else setStatus("Save failed");
        if (current()) {
          failure.current = error instanceof Error ? error : new Error(message);
          notify(message);
        }
      }
    })().finally(() => {
      if (current()) processing.current = undefined;
    });
    processing.current = work;
    return work;
  }, [actor.id, assign, load, notify]);
  useEffect(() => {
    const ticket = ++generation.current;
    let checking = false;
    const current = () => ticket === generation.current;
    const unbind = bindMediaScope(() => ({
      projectId,
      actorId: actor.id,
      revision: revision.current,
    }));
    async function refresh() {
      if (
        checking ||
        processing.current ||
        requests.current.length ||
        restoring.current
      )
        return;
      checking = true;
      const base = revision.current;
      try {
        if (base > 0) {
          const changes = await serverApi.request<{ revision: number }>(
            root + "/changes?after=" + base,
          );
          if (changes.revision === base) return;
        }
        const fresh = await load();
        if (
          current() &&
          !processing.current &&
          !requests.current.length &&
          revision.current === base
        ) {
          undoStack.current = [];
          redoStack.current = [];
          assign(fresh);
        }
      } catch (e) {
        if (
          current() &&
          (!base ||
            (e instanceof ApiError && [401, 403, 404].includes(e.status)))
        ) {
          setStatus("Could not open this project. " + errorText(e));
          setReady(false);
          revision.current = 0;
        }
      } finally {
        checking = false;
      }
    }
    void refresh();
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 4000);
    const guard = (e: BeforeUnloadEvent) => {
      if (processing.current || requests.current.length) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("khp:server-changes", refresh);
    window.addEventListener("beforeunload", guard);
    return () => {
      generation.current++;
      unbind();
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("khp:server-changes", refresh);
      window.removeEventListener("beforeunload", guard);
    };
  }, [root, load, assign, actor.id, projectId]);
  const updateProject = (project: Project) => {
    const value = { ...latest.current, project };
    latest.current = value;
    setState(value);
  };
  const enqueue = (project: Project, request: Request) => {
    requests.current.push(request);
    updateProject(project);
    void process();
  };
  const edit: Edit = (
    action,
    _message,
    change,
    _checkpoint,
    _clipId,
    feedbackId,
  ) => {
    if (!ready || restoring.current) return false;
    const old = latest.current.project;
    const project = structuredClone(old);
    change(project);
    Object.assign(project, normalizeProjectWorkflow(project));
    if (!mayApplyProjectChange(old, project, actor)) {
      notify("Your role allows uploads and feedback. Timeline edits require an editor; finalization requires a director.");
      return false;
    }
    if (
      !mayApplyFeedback(
        allProjectFeedback(old),
        allProjectFeedback(project),
        actor,
        session.directory,
      )
    ) {
      notify("Your role does not allow this feedback change.");
      return false;
    }
    const storedDraft = feedbackId
      ? storedDrafts.current.get(feedbackId)
      : undefined;
    const previous = old.feedback.find((item) => item.id === feedbackId);
    const next = project.feedback.find((item) => item.id === feedbackId);
    if (
      feedbackId &&
      (next?.status === "draft" ||
        (previous?.status === "draft" && !next && !storedDraft))
    ) {
      if (equal(previous, next)) return false;
      if (next) drafts.current.set(feedbackId, next);
      else drafts.current.delete(feedbackId);
      updateProject(project);
      return true;
    }
    const request = editRequest(
      projectId,
      old,
      project,
      feedbackId,
      action,
      storedDraft,
    );
    if (!request) return false;
    if (previous?.status === "draft") {
      if (next) {
        drafts.current.set(previous.id, { ...next, status: "draft" });
        request.submittedDraftId = previous.id;
      } else {
        drafts.current.delete(previous.id);
      }
    }
    if (action && request.url.endsWith("/commands")) {
      undoStack.current = [...undoStack.current.slice(-59), old];
      redoStack.current = [];
    } else {
      undoStack.current = [];
      redoStack.current = [];
    }
    enqueue(project, request);
    return true;
  };
  function history(back: typeof undoStack, forward: typeof undoStack) {
    if (!ready || restoring.current || !canEditTimeline(actor)) return;
    const previous = back.current.at(-1);
    if (!previous) return;
    const old = latest.current.project;
    const next = { ...old, ...geometry(previous) };
    if (!mayApplyProjectChange(old, next, actor)) {
      notify("Your role does not allow restoring this review state.");
      return;
    }
    const request = editRequest(projectId, old, next);
    if (!request) return;
    request.fields = {
      ...request.fields,
      history: back === undoStack ? "undo" : "redo",
    };
    back.current.pop();
    forward.current.push(old);
    enqueue(next, request);
  }
  async function flush() {
    if (processing.current) await processing.current;
    if (failure.current) {
      const error = failure.current;
      if (requests.current.length === 0) failure.current = null;
      throw error;
    }
  }
  async function restore(point: Checkpoint, expected: number) {
    if (!canEditTimeline(actor)) return false;
    if (restoring.current || processing.current || requests.current.length)
      return false;
    restoring.current = true;
    setStatus("Restoring checkpoint");
    try {
      await serverApi.request(root + "/checkpoints/" + point.id + "/restore", {
        method: "POST",
        actorId: actor.id,
        body: { operationId: crypto.randomUUID(), expectedRevision: expected },
      });
      undoStack.current = [];
      redoStack.current = [];
      assign(await load());
      return true;
    } catch (e) {
      setStatus("Saved to server");
      notify(errorText(e));
      return false;
    } finally {
      restoring.current = false;
    }
  }
  return {
    state,
    latest,
    ready,
    status,
    edit,
    restore,
    flush,
    flushLocal: flush,
    retry: () => {
      void process();
    },
    undo: () => history(undoStack, redoStack),
    redo: () => history(redoStack, undoStack),
    canUndo: !!undoStack.current.length,
    canRedo: !!redoStack.current.length,
  };
}
