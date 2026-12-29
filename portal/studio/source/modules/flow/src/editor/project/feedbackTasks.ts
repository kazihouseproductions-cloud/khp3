import type {
  FeedbackTaskMove,
  FeedbackTaskSnapshot,
  SectionProjectRef,
} from "../../lib/platform";
import type { Saved } from "./storage";
import type { Activity, Feedback } from "./types";
import {
  allProjectClips,
  allProjectFeedback,
  synchronizeActiveSequence,
} from "./workflow.ts";
import { shouldDispatchFeedback } from "./taskDispatch.ts";

export function feedbackTaskSnapshot(
  scope: SectionProjectRef,
  saved: Saved,
): FeedbackTaskSnapshot {
  const { project } = saved;
  const clips = new Map(
    allProjectClips(project).map((clip) => [clip.id, clip]),
  );
  const items: FeedbackTaskSnapshot["items"] = [];
  for (const feedback of allProjectFeedback(project)) {
    if (
      feedback.status === "draft" ||
      !shouldDispatchFeedback(project, feedback)
    )
      continue;
    const clip = clips.get(feedback.clipId);
    if (!clip) continue;
    const number = clip.versions.findIndex((v) => v.id === feedback.versionId);
    const version = clip.versions[number];
    if (!version) continue;
    items.push({
      feedbackId: feedback.id,
      title:
        feedback.kind === "drawing" || feedback.image
          ? "Image Feedback"
          : feedback.text?.trim() ||
            (feedback.kind === "voice" ? "Voice Feedback" : "Feedback"),
      clipId: clip.id,
      clipName: clip.name,
      versionId: version.id,
      versionNumber: number + 1,
      ...(version.authorId ? { uploaderId: version.authorId } : {}),
      uploaderName: version.author,
      // The linked Tasks app has three columns. Finalized feedback stays finalized in SceneFlow.
      status:
        feedback.status === "pending"
          ? "ongoing"
          : feedback.status === "complete"
            ? "approved"
            : feedback.status,
      createdAt: feedback.created,
    });
  }
  const appliedMoves = saved.appliedFeedbackTaskMoves?.map(
    ({ versionId, moveId }) => ({ versionId, moveId }),
  );
  return {
    ...scope,
    revision: saved.revision,
    items,
    ...(appliedMoves?.length ? { appliedMoves } : {}),
  };
}

export function applyFeedbackTaskMoves(
  scope: SectionProjectRef,
  saved: Saved,
  moves: FeedbackTaskMove[],
): Saved {
  const applied = new Map(
    saved.appliedFeedbackTaskMoves?.map((record) => [record.versionId, record]),
  );
  const pending = new Map<string, FeedbackTaskMove>();
  const approvedVersions = new Set(
    allProjectFeedback(saved.project)
      .filter(
        (item) =>
          shouldDispatchFeedback(saved.project, item) &&
          (item.status === "approved" || item.status === "complete"),
      )
      .map((item) => item.versionId),
  );
  for (const move of moves) {
    if (
      move.projectId !== scope.projectId ||
      move.sectionId !== scope.sectionId
    )
      continue;
    if (move.status === "approved" && move.actorRole !== "Admin") continue;
    if (move.actorRole === "Member" && approvedVersions.has(move.versionId))
      continue;
    const last = pending.get(move.versionId) ?? applied.get(move.versionId);
    if (
      last &&
      (last.moveId === move.moveId || last.createdAt >= move.createdAt)
    )
      continue;
    pending.set(move.versionId, move);
  }
  if (!pending.size) return saved;
  const updated = new Set<string>();
  const apply = (item: Feedback): Feedback => {
    const move = pending.get(item.versionId);
    if (
      !move ||
      !shouldDispatchFeedback(saved.project, item) ||
      item.status === "complete"
    )
      return item;
    const status = move.status === "ongoing" ? "pending" : move.status;
    if (item.status === status) return item;
    updated.add(item.versionId);
    const reopen = status === "pending";
    return {
      ...item,
      status,
      reverted: reopen,
      revertCount:
        (item.revertCount ?? (item.reverted ? 1 : 0)) + Number(reopen),
    };
  };
  const feedback = saved.project.feedback.map(apply);
  const sequences = saved.project.sequences?.map((sequence) => ({
    ...sequence,
    feedback: sequence.feedback.map(apply),
  }));
  const activity: Activity[] = [];
  for (const move of pending.values()) {
    const { versionId, moveId, createdAt } = move;
    applied.set(versionId, { versionId, moveId, createdAt });
    if (updated.has(versionId))
      activity.push({
        id: moveId,
        action: "Feedback status changed",
        message: `Moved feedback to ${move.status} in Workspace`,
        authorId: move.actorId,
        author: move.actorName,
        created: createdAt,
      });
  }
  const project = activity.length
    ? {
        ...saved.project,
        feedback,
        sequences,
        activity: [
          ...activity.sort((a, b) => b.created - a.created),
          ...saved.project.activity,
        ],
      }
    : saved.project;
  synchronizeActiveSequence(project);
  return {
    ...saved,
    project,
    revision: saved.revision + 1,
    appliedFeedbackTaskMoves: [...applied.values()],
  };
}

// A user can edit while the IndexedDB commit is in flight. Apply only the status
// changes from that commit to feedback whose local status is still on the old base.
export function rebaseFeedbackTaskMoves(
  local: Saved,
  before: Saved,
  after: Saved,
): Saved {
  const changed = new Map<string, { before: Feedback; after: Feedback }>();
  const updatedItems = new Map(
    allProjectFeedback(after.project).map((item) => [item.id, item]),
  );
  allProjectFeedback(before.project).forEach((item) => {
    const updated = updatedItems.get(item.id);
    if (updated && updated.status !== item.status)
      changed.set(item.id, { before: item, after: updated });
  });
  const patchItem = (item: Feedback) => {
    const patch = changed.get(item.id);
    if (
      !patch ||
      patch.before.status !== item.status ||
      !shouldDispatchFeedback(local.project, item)
    )
      return item;
    const { status, reverted, revertCount } = patch.after;
    return { ...item, status, reverted, revertCount };
  };
  const feedback = local.project.feedback.map(patchItem);
  const sequences = local.project.sequences?.map((sequence) => ({
    ...sequence,
    feedback: sequence.feedback.map(patchItem),
  }));
  const added = after.project.activity.length - before.project.activity.length;
  return {
    ...local,
    appliedFeedbackTaskMoves: after.appliedFeedbackTaskMoves,
    project: {
      ...local.project,
      feedback,
      sequences,
      activity: [
        ...after.project.activity.slice(0, added),
        ...local.project.activity,
      ],
    },
  };
}

export function createFeedbackTaskPublisher(options: {
  read: () => Promise<Saved | null>;
  canSend: () => boolean;
  send: (saved: Saved) => Promise<void>;
  reportFailure: () => void;
}) {
  let acknowledged = -1;
  let requested = false;
  let failed = false;
  let running: Promise<void> | undefined;
  async function drain() {
    try {
      do {
        requested = false;
        try {
          const saved = await options.read();
          if (!saved || !options.canSend()) return;
          if (saved.revision > acknowledged) {
            await options.send(saved);
            acknowledged = saved.revision;
          }
          failed = false;
        } catch {
          if (!requested && !failed && options.canSend())
            options.reportFailure();
          failed = !requested;
        }
      } while (requested && options.canSend());
    } finally {
      running = undefined;
    }
  }
  return function synchronize() {
    if (!options.canSend()) return Promise.resolve();
    requested = true;
    running ??= drain();
    return running;
  };
}
