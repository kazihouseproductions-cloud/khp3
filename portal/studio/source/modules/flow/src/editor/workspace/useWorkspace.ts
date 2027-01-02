import {follow} from "../timeline/connections"
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type PlatformSnapshot, platform } from "../../lib/platform";
import {
  applyFeedbackTaskMoves,
  createFeedbackTaskPublisher,
  feedbackTaskSnapshot,
  rebaseFeedbackTaskMoves,
} from "../project/feedbackTasks";
import {
  canRestoreCheckpoint,
  canReview,
  feedbackDelivery,
  feedbackThreadSource,
  mayApplyFeedback,
  projectRoute,
  restoreTimelineFeedback,
} from "../project/sharedReview";
import {
  type Checkpoint,
  loadWorkspace,
  type Saved,
  saveWorkspace,
} from "../project/storage";
import { type Edit, emptyProject, type Project } from "../project/types";
import {
  allProjectFeedback,
  mayApplyProjectChange,
  newlyPublishedFeedback,
  normalizeProjectWorkflow,
  preserveVersionReviewState,
  synchronizeActiveSequence,
} from "../project/workflow";
import { mayApplyShotFeedback } from "../project/shotWorkflow";
import { normalizeShotBlocks } from "../timeline/timelineEdits";
import {
  captureFeedbackDispatch,
  mayApplyFeedbackDispatch,
  newlyDispatchableFeedback,
  preserveFeedbackDispatch,
  readFeedbackDispatchMode,
  shouldDispatchFeedback,
} from "../project/taskDispatch";

const initial = (): Saved => ({
  revision: 0,
  project: emptyProject(),
  checkpoints: [],
});
export function useWorkspace(
  projectId: string,
  session: PlatformSnapshot,
  connection: PlatformSnapshot["connections"][number] | undefined,
  notify: (message: string) => void,
) {
  const { actor, directory } = session;
  const author = actor.name;
  const sectionId = connection?.sectionId;
  const detached = session.detachedProjects?.find(
    (entry) => entry.projectId === projectId,
  );
  const originalSectionId = sectionId ?? detached?.sectionId;
  const initialTitle = useRef(
    connection?.itemTitle ?? connection?.sectionName ?? detached?.title,
  );
  const active = useRef(false);
  const [state, setState] = useState(initial);
  const latest = useRef(state);
  const committed = useRef<Saved | null>(null);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState("Opening project");
  const diskRevision = useRef(0);
  const queue = useRef(Promise.resolve());
  const saveSequence = useRef(0);
  useEffect(()=>{
    const q=parent.qStudio
    q.flush=async()=>{
      await queue.current
      if(failure.current)throw Error(failure.current)
    }
    return ()=>{delete q.flush}
  },[])
  const restoring = useRef(false);
  const failure = useRef("");
  const undoList = useRef<Project[]>([]),
    redoList = useRef<Project[]>([]);
  const editorSession = useCallback(() => {
    const current = platform.getSnapshot();
    if (
      !active.current ||
      !current ||
      current.actor.id !== actor.id ||
      current.actor.role !== actor.role
    )
      return null;
    if (
      projectRoute(
        current.connections,
        originalSectionId ?? null,
        projectId,
        current.detachedProjects,
      ).denied
    )
      return null;
    return current;
  }, [actor.id, actor.role, originalSectionId, projectId]);

  // Queued local saves survive a detach. Deliveries to the former board stop immediately.
  const deliverySession = useCallback(() => {
    const current = editorSession();
    if (
      originalSectionId &&
      !current?.connections.some(
        (entry) =>
          entry.app === "sceneflow" &&
          entry.sectionId === originalSectionId &&
          entry.itemId === projectId,
      )
    )
      return null;
    return current;
  }, [editorSession, originalSectionId, projectId]);

  const syncTasks = useMemo(() => {
    if (!sectionId) return () => Promise.resolve();
    const scope = { sectionId, projectId };
    return createFeedbackTaskPublisher({
      canSend: () => !!deliverySession() && !!committed.current,
      read: () => {
        // Share the disk queue with editor saves, but never block it on the bridge.
        const work = queue.current.then(async () => {
          if (!deliverySession()) return null;
          const before = await loadWorkspace(projectId);
          const current = deliverySession();
          if (!current) return null;
          const moves = (current.feedbackTaskMoves ?? []).filter(
            (move) =>
              move.sectionId === sectionId && move.projectId === projectId,
          );
          const next = applyFeedbackTaskMoves(scope, before, moves);
          if (next !== before) {
            const stillRequested = () => {
              const session = deliverySession();
              return (
                !!session &&
                moves.every((move) =>
                  session.feedbackTaskMoves?.some(
                    (entry) => entry.moveId === move.moveId,
                  ),
                )
              );
            };
            await saveWorkspace(
              projectId,
              next,
              before.revision,
              stillRequested,
            );
          }
          if (!deliverySession()) return null;
          if (next.revision > diskRevision.current) {
            const dirty = latest.current !== committed.current;
            // A dirty editor on an older base keeps its local edits and its CAS guard.
            if (!dirty || before.revision === diskRevision.current) {
              const local = dirty
                ? rebaseFeedbackTaskMoves(latest.current, before, next)
                : next;
              if (!dirty) normalizeShotBlocks(local.project);
              diskRevision.current = next.revision;
              committed.current = next;
              latest.current = local;
              setState(local);
              undoList.current = [];
              redoList.current = [];
            }
          }
          return next;
        });
        queue.current = work.then(
          () => {},
          () => {},
        );
        return work;
      },
      send: (saved) =>
        platform.syncFeedbackTasks(
          feedbackTaskSnapshot(scope, saved),
          actor.id,
        ),
      reportFailure: () =>
        notify(
          "Feedback tasks will retry when the Workspace connection is available.",
        ),
    });
  }, [actor.id, projectId, sectionId, notify, deliverySession]);
  const requestedTaskMoves = (session.feedbackTaskMoves ?? [])
    .filter(
      (move) => move.sectionId === sectionId && move.projectId === projectId,
    )
    .map((move) => move.moveId)
    .join(",");
  const previousTaskMoves = useRef("");
  useEffect(() => {
    if (ready && requestedTaskMoves !== previousTaskMoves.current) {
      previousTaskMoves.current = requestedTaskMoves;
      void syncTasks();
    }
  }, [ready, requestedTaskMoves, syncTasks]);
  useEffect(() => {
    if (!ready || !sectionId) return;
    void syncTasks();
    const timer = window.setInterval(syncTasks, 30000);
    window.addEventListener("focus", syncTasks);
    window.addEventListener("online", syncTasks);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", syncTasks);
      window.removeEventListener("online", syncTasks);
    };
  }, [ready, sectionId, syncTasks]);
  useEffect(() => {
    let alive = true;
    active.current = true;
    const refresh = () => loadWorkspace(projectId, initialTitle.current)
      .then((value) => {
        if (!alive) return;
        normalizeShotBlocks(value.project);
        latest.current = value;
        committed.current = value;
        diskRevision.current = value.revision;
        setState(value);
        setStatus("Saved to KHP Portal");
        setReady(true);
      })
      .catch((e) => {
        if (alive)
          setStatus(`Could not open local storage. ${String(e.message)}`);
      });
    const reload = () => {
      if (!parent.qStudio.dirty) {
        undoList.current = [];
        redoList.current = [];
        void refresh();
      }
    };
    void refresh();
    window.addEventListener("khp:refresh",reload);
    return () => {
      window.removeEventListener("khp:refresh",reload);
      alive = false;
      active.current = false;
    };
  }, [projectId]);
  useEffect(() => {
    if (!process.env.KHP_AUTH || !ready) return;
    const q = parent.qStudio;
    if (!q.review) return;
    let stopped = false, reading = false;
    const idle = () => !stopped && !document.hidden && !q.dirty &&
      !restoring.current && latest.current === committed.current &&
      !document.activeElement?.matches("input, textarea, select, [contenteditable=true]") &&
      !document.querySelector("dialog[open]");
    async function receive() {
      if (reading || !idle()) return;
      const before = latest.current;
      reading = true;
      try {
        let changed;
        try {
          changed = await q.review.load(() => idle() && latest.current === before);
        } catch (error) {
          if (stopped || ![401,403,404].includes((error as {status?:number}).status ?? 0)) return;
          q.canComment = false;
          changed = q.review.revoke();
        }
        if (!changed || stopped || latest.current !== before) return;
        const feedback = structuredClone(q.review.list(q.read())) as Project["feedback"];
        // Keep the existing timeline, playhead and local history. An undo of
        // an unrelated trim must not undo another reviewer's reply.
        const rebase = (project: Project) => ({ ...project, feedback: [
          ...project.feedback.filter(item => !changed.has(item.id)),
          ...feedback.filter(item => changed.has(item.id)),
        ] });
        undoList.current = undoList.current.map(rebase);
        redoList.current = redoList.current.map(rebase);
        const next = {...before, project:rebase(before.project)};
        latest.current = committed.current = next;
        setState(next);
      } finally {
        reading = false;
      }
    }
    const timer = window.setInterval(receive, 8000);
    document.addEventListener("visibilitychange", receive);
    window.addEventListener("online", receive);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", receive);
      window.removeEventListener("online", receive);
    };
  }, [ready, projectId]);
  const publish = useCallback(
    (updated: Saved) => {
      if (!editorSession() || restoring.current) return;
      latest.current = updated;
      setState(updated);
      parent.qStudio.setDirty?.(true);
      setStatus("Saving to KHP Portal");
      const sequence = ++saveSequence.current;
      queue.current = queue.current.then(async () => {
        if (saveSequence.current !== sequence || !editorSession()) return;
        const value = latest.current;
        try {
          const revision = diskRevision.current + 1;
          const saved = { ...value, revision };
          await saveWorkspace(
            projectId,
            saved,
            diskRevision.current,
            () => !!editorSession(),
          );
          diskRevision.current = revision;
          committed.current = saved;
          failure.current = "";
          if (latest.current === value) {
            latest.current = saved;
            setState(saved);
            parent.qStudio.setDirty?.(false);
            setStatus("Saved to KHP Portal");
          }
          void syncTasks();
        } catch (e) {
          failure.current =
            e instanceof Error ? e.message : "Local storage is unavailable.";
          setStatus("Save failed");
          notify(failure.current);
        }
      });
    },
    [notify, projectId, editorSession, syncTasks],
  );
  useEffect(() => {
    function guard(e: BeforeUnloadEvent) {
      if (status === "Saving to KHP Portal" || status === "Save failed") {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [status]);
  const edit = useCallback<Edit>(
    (action, message, change, checkpoint = false, clipId, feedbackId) => {
      if (!editorSession() || restoring.current) return false;
      const old = latest.current;
      const project = structuredClone(old.project);
      change(project);
      if(window.qMagnetic&&JSON.stringify(old.project.clips.map(c=>[c.id,c.start,c.length,c.layerId,c.anchorOffset]))!==JSON.stringify(project.clips.map(c=>[c.id,c.start,c.length,c.layerId,c.anchorOffset]))){
        try{follow(old.project,project)}catch(error){notify(error.message);return false}
      }
      Object.assign(project, normalizeProjectWorkflow(project));
      if (!mayApplyProjectChange(old.project, project, actor)) {
        notify(
          "Upload to a shot assigned to you or explicitly allowed by a supervisor. Timeline edits and shot assignments require a supervisor; finalization requires a director.",
        );
        return false;
      }
      if (
        !mayApplyShotFeedback(old.project, project, actor) ||
        !mayApplyFeedback(
          allProjectFeedback(old.project),
          allProjectFeedback(project),
          actor,
          directory,
        )
      ) {
        notify("Your Workspace role does not allow this feedback change.");
        return false;
      }
      const oldClips = new Map(
        old.project.clips.map((clip) => [clip.id, clip]),
      );
      for (const clip of project.clips) {
        const before = oldClips.get(clip.id);
        if (
          clip.editor === author &&
          (!before ||
            clip.edited !== before.edited ||
            clip.editor !== before.editor)
        )
          clip.editorId = actor.id;
      }
      for (const item of newlyPublishedFeedback(old.project, project)) {
        if (item.authorId === actor.id || item.author === author) {
          item.authorId = actor.id;
          item.author = author;
        }
      }
      captureFeedbackDispatch(
        old.project,
        project,
        actor,
        readFeedbackDispatchMode(projectId, actor.id),
      );
      if (!mayApplyFeedbackDispatch(old.project, project, actor)) {
        notify(
          "Only the feedback author or an administrator can release a saved feedback batch.",
        );
        return false;
      }
      let pendingFeedback = detached ? undefined : old.pendingFeedback;
      for (const item of newlyDispatchableFeedback(old.project, project)) {
        if (
          item.authorId === actor.id ||
          item.author === author ||
          actor.role === "Admin"
        ) {
          const delivery =
            !detached &&
            feedbackDelivery(project, item, projectId, sectionId, directory);
          if (
            delivery &&
            !pendingFeedback?.some((p) => p.feedbackId === item.id)
          )
            pendingFeedback = [
              ...(pendingFeedback ?? []),
              { ...delivery, senderId: item.authorId || actor.id },
            ];
        }
      }
      let checkpoints = old.checkpoints;
      if (action) {
        project.activity.unshift({
          id: crypto.randomUUID(),
          action,
          message,
          author,
          authorId: actor.id,
          created: Date.now(),
          clipId:
            clipId ??
            (action === "Uploaded"
              ? project.clips.find(
                  (c) =>
                    !old.project.clips.some((before) => before.id === c.id),
                )?.id
              : undefined),
          feedbackId,
        });
        undoList.current = [...undoList.current.slice(-59), old.project];
        redoList.current = [];
      }
      if (checkpoint)
        checkpoints = [
          {
            id: crypto.randomUUID(),
            created: Date.now(),
            reason: message,
            project: old.project,
            removedFeedbackIds: old.project.feedback
              .filter(
                (item) =>
                  !project.feedback.some((entry) => entry.id === item.id),
              )
              .map((item) => item.id),
          },
          ...checkpoints,
        ];
      synchronizeActiveSequence(project);
      if (process.env.KHP_AUTH && feedbackId &&
          (action === "Feedback deleted" || !action) &&
          old.project.feedback.some(f => f.id === feedbackId) &&
          !project.feedback.some(f => f.id === feedbackId)) {
        parent.qStudio.review?.requestRemoval(feedbackId);
      }
      publish({
        ...old,
        revision: old.revision + 1,
        project,
        checkpoints,
        pendingFeedback,
      });
      return true;
    },
    [
      author,
      actor,
      detached,
      directory,
      projectId,
      sectionId,
      notify,
      publish,
      editorSession,
    ],
  );
  function history(direction: "undo" | "redo") {
    if (!editorSession() || restoring.current) return;
    const back = direction === "undo" ? undoList : redoList,
      forward = direction === "undo" ? redoList : undoList;
    const previous = back.current.at(-1);
    if (!previous) return;
    const project = structuredClone(previous);
    const old = latest.current;
    preserveFeedbackDispatch(project, old.project);
    if (!mayApplyProjectChange(old.project, project, actor)) {
      notify(
        "Your role does not allow restoring this timeline or review state.",
      );
      return;
    }
    if (
      !mayApplyShotFeedback(old.project, project, actor) ||
      !mayApplyFeedback(
        allProjectFeedback(old.project),
        allProjectFeedback(project),
        actor,
        directory,
      )
    ) {
      notify(
        "Your Workspace role does not allow restoring this feedback state.",
      );
      return;
    }
    back.current.pop();
    forward.current.push(old.project);
    publish({ ...old, revision: old.revision + 1, project });
  }
  async function restore(point: Checkpoint, expected: number) {
    if (restoring.current) return false;
    restoring.current = true;
    const work = queue.current.then(async () => {
      const old = latest.current;
      const authorized = () => {
        const current = editorSession();
        return (
          !!current &&
          latest.current === old &&
          committed.current === old &&
          canRestoreCheckpoint(current.actor, expected, old.revision)
        );
      };
      if (
        !authorized() ||
        !old.checkpoints.some((entry) => entry.id === point.id)
      )
        throw new Error(
          "The project or your access changed. Reopen Checkpoints to see the latest revision.",
        );
      const project = structuredClone(point.project);
      preserveFeedbackDispatch(project, old.project);
      project.feedback = restoreTimelineFeedback(
        project,
        old.project,
        old.checkpoints,
      );
      preserveVersionReviewState(
        project,
        old.project,
        old.checkpoints.map((entry) => entry.project),
      );
      normalizeShotBlocks(project);
      synchronizeActiveSequence(project);
      project.activity = [
        {
          id: crypto.randomUUID(),
          action: "Edited",
          author,
          authorId: actor.id,
          created: Date.now(),
          message: "restored a checkpoint",
        },
        ...old.project.activity,
      ];
      const checkpoints = [
        {
          id: crypto.randomUUID(),
          created: Date.now(),
          reason: "Before restoring a checkpoint",
          project: old.project,
        },
        ...old.checkpoints,
      ];
      const saved = {
        ...old,
        revision: old.revision + 1,
        checkpoints,
        project,
      };
      await saveWorkspace(projectId, saved, expected, authorized);
      diskRevision.current = saved.revision;
      committed.current = saved;
      latest.current = saved;
      undoList.current.push(old.project);
      redoList.current = [];
      setState(saved);
      setStatus("Saved to KHP Portal");
      void syncTasks();
      return true;
    });
    queue.current = work.then(
      () => {},
      () => {},
    );
    try {
      return await work;
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "The checkpoint could not be restored.",
      );
      return false;
    } finally {
      restoring.current = false;
    }
  }
  const delivering = useRef<Promise<void> | null>(null);
  const registered = useRef(new Set<string>());
  const reportedFailure = useRef(false);
  const syncFeedback = useCallback(() => {
    if (delivering.current) return delivering.current;
    const session = deliverySession();
    const saved = committed.current;
    if (
      !active.current ||
      !saved ||
      !session ||
      session.actor.id !== actor.id ||
      !canReview(session.actor)
    )
      return Promise.resolve();
    const canSend = () => !!deliverySession();
    const known = new Set(
      session.threads
        .filter((t) => t.source.projectId === projectId)
        .map((t) => t.source.feedbackId),
    );
    let failed = false;
    async function registerSources(project: Project) {
      if (!sectionId) return;
      for (const item of allProjectFeedback(project)) {
        if (!canSend()) return;
        if (actor.role === "Member" && item.authorId !== actor.id) continue;
        if (known.has(item.id) || registered.current.has(item.id)) continue;
        const source = feedbackThreadSource(
          project,
          item,
          projectId,
          sectionId,
        );
        if (source) {
          try {
            await platform.registerFeedbackSource(source, actor.id);
            registered.current.add(item.id);
          } catch {
            failed = true;
          }
        }
      }
    }
    async function notifications(
      pending: NonNullable<Saved["pendingFeedback"]>,
    ) {
      const delivered = new Set<string>();
      for (const { senderId, ...payload } of pending) {
        if (!canSend()) return;
        if (senderId !== actor.id) continue;
        const currentProject = committed.current?.project;
        const item =
          currentProject &&
          allProjectFeedback(currentProject).find(
            (entry) => entry.id === payload.feedbackId,
          );
        // A removed or withheld note must not leak through an older delivery queue.
        if (
          !currentProject ||
          !item ||
          !shouldDispatchFeedback(currentProject, item)
        ) {
          delivered.add(payload.feedbackId);
          continue;
        }
        try {
          await platform.publishFeedback(
            sectionId && payload.projectId === projectId
              ? { ...payload, sectionId }
              : payload,
            senderId,
          );
          delivered.add(payload.feedbackId);
        } catch {
          failed = true;
        }
      }
      if (canSend() && delivered.size) {
        const current = latest.current;
        if (
          !current.pendingFeedback?.some((entry) =>
            delivered.has(entry.feedbackId),
          )
        )
          return;
        publish({
          ...current,
          pendingFeedback: current.pendingFeedback?.filter(
            (entry) => !delivered.has(entry.feedbackId),
          ),
        });
      }
    }
    delivering.current = Promise.all([
      registerSources(saved.project),
      notifications(saved.pendingFeedback ?? []),
    ])
      .then(() => {
        if (failed && canSend() && !reportedFailure.current)
          notify(
            "Feedback saved locally. Workspace delivery will retry when the connection is available.",
          );
        reportedFailure.current = failed;
      })
      .finally(() => {
        delivering.current = null;
      });
    return delivering.current;
  }, [
    actor.id,
    actor.role,
    projectId,
    sectionId,
    publish,
    notify,
    deliverySession,
  ]);
  useEffect(() => {
    if (status !== "Saved to KHP Portal") return;
    void syncFeedback();
    const timer = window.setInterval(syncFeedback, 30000);
    window.addEventListener("online", syncFeedback);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", syncFeedback);
    };
  }, [status, syncFeedback]);
  async function flushLocal() {
    let pending: Promise<void>;
    do {
      pending = queue.current;
      await pending;
    } while (pending !== queue.current);
    if (failure.current) throw new Error(failure.current);
  }
  async function flush() {
    await flushLocal();
    // A new review may have been saved while a previous delivery was in flight.
    await delivering.current;
    await Promise.all([syncFeedback(), syncTasks()]);
    await flushLocal();
  }
  return {
    state,
    latest,
    ready,
    status,
    edit,
    restore,
    flush,
    flushLocal,
    retry: () => publish(latest.current),
    undo: () => history("undo"),
    redo: () => history("redo"),
    canUndo: !!undoList.current.length,
    canRedo: !!redoList.current.length,
  };
}
