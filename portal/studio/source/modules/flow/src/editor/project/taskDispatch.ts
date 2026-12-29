import type { Feedback, JsonValue, Project } from "./types";
import { allProjectFeedback, newlyPublishedFeedback } from "./workflow.ts";

export type FeedbackDispatchMode = "immediate" | "session" | "local";
export type FeedbackDispatchEntry = {
  mode: FeedbackDispatchMode;
  authorId: string;
  releasedAt?: number;
};
type Actor = { id: string; name: string; role: string };
type PreferenceStore = Pick<Storage, "getItem" | "setItem">;

const validMode = (value: unknown): value is FeedbackDispatchMode =>
  value === "immediate" || value === "session" || value === "local";
const preferenceKey = (projectId: string, actorId: string) =>
  `sceneflow.feedback.dispatch.${projectId}.${actorId}`;
const preferenceCache = new Map<string, FeedbackDispatchMode>();

export function readFeedbackDispatchMode(
  projectId: string,
  actorId: string,
  storage?: PreferenceStore,
): FeedbackDispatchMode {
  const key = preferenceKey(projectId, actorId);
  try {
    const value = (storage ?? localStorage).getItem(key);
    if (validMode(value)) {
      preferenceCache.set(key, value);
      return value;
    }
  } catch {
    /* Preserve the choice shown in this session if browser storage stops responding. */
  }
  return preferenceCache.get(key) ?? "immediate";
}

export function saveFeedbackDispatchMode(
  projectId: string,
  actorId: string,
  mode: FeedbackDispatchMode,
  storage?: PreferenceStore,
): boolean {
  if (!validMode(mode)) return false;
  try {
    const key = preferenceKey(projectId, actorId);
    (storage ?? localStorage).setItem(key, mode);
    preferenceCache.set(key, mode);
    return true;
  } catch {
    return false;
  }
}

function rawDispatch(project: Project): Record<string, JsonValue> {
  const map = project.workspaceSettings?.feedbackDispatch;
  return map && typeof map === "object" && !Array.isArray(map) ? map : {};
}

export function feedbackDispatchEntry(
  project: Project,
  feedbackId: string,
): FeedbackDispatchEntry | undefined {
  const value = rawDispatch(project)[feedbackId];
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    !validMode(value.mode) ||
    typeof value.authorId !== "string"
  )
    return;
  return {
    mode: value.mode,
    authorId: value.authorId,
    ...(typeof value.releasedAt === "number" &&
    Number.isFinite(value.releasedAt) &&
    value.releasedAt > 0
      ? { releasedAt: value.releasedAt }
      : {}),
  };
}

/** Absence is the legacy automatic-delivery behavior. Drafts never leave SceneFlow. */
export function shouldDispatchFeedback(
  project: Project,
  item: Feedback,
): boolean {
  if (item.status === "draft") return false;
  const route = feedbackDispatchEntry(project, item.id);
  return (
    !route ||
    route.mode === "immediate" ||
    (route.mode === "session" && !!route.releasedAt)
  );
}

/** Capture preference per published message so changing defaults cannot unsend old tasks. */
export function captureFeedbackDispatch(
  before: Project,
  after: Project,
  actor: Actor,
  mode: FeedbackDispatchMode,
) {
  let map = { ...rawDispatch(after) };
  let changed = false;
  for (const item of newlyPublishedFeedback(before, after)) {
    if (
      (item.authorId
        ? item.authorId !== actor.id
        : item.author !== actor.name) ||
      map[item.id] !== undefined
    )
      continue;
    map[item.id] = { mode, authorId: actor.id };
    changed = true;
  }
  if (changed) {
    after.workspaceSettings ??= {};
    after.workspaceSettings.feedbackDispatch = map;
  }
}

export function pendingFeedbackDispatch(
  project: Project,
  actorId: string,
): Feedback[] {
  return allProjectFeedback(project)
    .filter((item) => {
      const route = feedbackDispatchEntry(project, item.id);
      return (
        item.status !== "draft" &&
        route?.mode === "session" &&
        !route.releasedAt &&
        route.authorId === actorId
      );
    })
    .sort((a, b) => a.created - b.created);
}

/** Called by an explicit session send action. It does not perform any network work. */
export function releaseFeedbackDispatch(
  project: Project,
  actorId: string,
  now = Date.now(),
): number {
  const items = pendingFeedbackDispatch(project, actorId);
  if (!items.length || !Number.isFinite(now) || now <= 0) return 0;
  const map = { ...rawDispatch(project) };
  for (const item of items)
    map[item.id] = {
      ...feedbackDispatchEntry(project, item.id)!,
      releasedAt: now,
    };
  project.workspaceSettings ??= {};
  project.workspaceSettings.feedbackDispatch = map;
  return items.length;
}

export function newlyDispatchableFeedback(
  before: Project,
  after: Project,
): Feedback[] {
  const prior = new Map(
    allProjectFeedback(before).map((item) => [item.id, item]),
  );
  return allProjectFeedback(after).filter(
    (item) =>
      shouldDispatchFeedback(after, item) &&
      (!prior.has(item.id) ||
        !shouldDispatchFeedback(before, prior.get(item.id)!)),
  );
}

/** Delivery state is outside timeline undo: a sent batch cannot be unsent or resent by history. */
export function preserveFeedbackDispatch(project: Project, current: Project) {
  const existing = rawDispatch(current);
  if (!Object.keys(existing).length) return;
  project.workspaceSettings ??= {};
  project.workspaceSettings.feedbackDispatch = {
    ...rawDispatch(project),
    ...structuredClone(existing),
  };
}

/** Route choices are immutable after posting; only the author or Admin can release a batch. */
export function mayApplyFeedbackDispatch(
  before: Project,
  after: Project,
  actor: Actor,
): boolean {
  const previous = rawDispatch(before),
    next = rawDispatch(after);
  const published = new Map(
    newlyPublishedFeedback(before, after).map((item) => [item.id, item]),
  );
  for (const id of new Set([...Object.keys(previous), ...Object.keys(next)])) {
    if (JSON.stringify(previous[id]) === JSON.stringify(next[id])) continue;
    const prior = feedbackDispatchEntry(before, id),
      current = feedbackDispatchEntry(after, id);
    if (!current) return false;
    if (!prior) {
      const item = published.get(id);
      if (
        !item ||
        current.authorId !== actor.id ||
        (item.authorId
          ? item.authorId !== actor.id
          : item.author !== actor.name) ||
        current.releasedAt !== undefined
      )
        return false;
      continue;
    }
    if (
      prior.authorId !== current.authorId ||
      prior.mode !== current.mode ||
      prior.releasedAt !== undefined ||
      current.mode !== "session" ||
      !current.releasedAt
    )
      return false;
    if (prior.authorId !== actor.id && actor.role !== "Admin") return false;
  }
  return true;
}
