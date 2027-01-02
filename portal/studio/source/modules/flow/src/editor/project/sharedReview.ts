import type {
  DetachedSceneFlowProject,
  FeedbackInput,
  FeedbackThread,
  FeedbackThreadSource,
  PlatformSnapshot,
} from "../../lib/platform";
import type { Checkpoint } from "./storage";
import type { Activity, Clip, Feedback, Project } from "./types";
import {
  allProjectClips,
  canApproveReview,
  canCompleteReview,
  canEditTimeline,
} from "./workflow.ts";
import { shouldDispatchFeedback } from "./taskDispatch.ts";

type Actor = PlatformSnapshot["actor"];
type Identity = { author: string; authorId?: string };
type Connection = PlatformSnapshot["connections"][number];

export const canReview = (actor: Actor) =>
  !!actor.id && ["Admin", "Executive", "Member"].includes(actor.role);

export function projectRoute(
  connections: Connection[],
  sectionId: string | null,
  itemId: string | null,
  detachedProjects: DetachedSceneFlowProject[] = [],
) {
  const matches = (section: string, project: string) =>
    (sectionId !== null || itemId !== null) &&
    (sectionId === null || section === sectionId) &&
    (itemId === null || project === itemId);
  const connection = connections.find(
    (entry) =>
      entry.app === "sceneflow" && matches(entry.sectionId, entry.itemId),
  );
  const detachedProject = connection
    ? undefined
    : detachedProjects.find((entry) =>
        matches(entry.sectionId, entry.projectId),
      );
  const restricted = sectionId !== null || !!itemId?.startsWith("khp-section-");
  return {
    denied: restricted && !connection && !detachedProject,
    projectId: connection?.itemId ?? detachedProject?.projectId ?? itemId,
    connection,
    detachedProject,
  };
}

export function canDeleteProjectFile(
  session: PlatformSnapshot,
  sectionId: string | null,
  projectId: string,
) {
  return (
    canEditTimeline(session.actor) &&
    !projectRoute(
      session.connections,
      sectionId,
      projectId,
      session.detachedProjects,
    ).denied
  );
}

// Name-only records predate shared accounts. Ambiguous names cannot identify a recipient.
export function resolveIdentity(record: Identity, directory: Actor[]) {
  if (record.authorId)
    return directory.find((user) => user.id === record.authorId);
  const matches = directory.filter((user) => user.name === record.author);
  return matches.length === 1 ? matches[0] : undefined;
}

export function projectNames(project: Project, directory: Actor[]): Project {
  const name = (record: Identity) =>
    resolveIdentity(record, directory)?.name ?? record.author;
  return {
    ...project,
    clips: project.clips.map((clip) => ({
      ...clip,
      editor: name({ author: clip.editor, authorId: clip.editorId }),
      versions: clip.versions.map((v) => ({ ...v, author: name(v) })),
    })),
    feedback: project.feedback.map((f) => ({
      ...f,
      author: name(f),
      replies: f.replies?.map((r) => ({ ...r, author: name(r) })),
    })),
  };
}

function nickname(seed: string, id: string) {
  // Each locally stored project has a randomly generated seed, independent of its public ID.
  let hash = 2166136261;
  for (const c of seed + id) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  const colors = [
    "Amber",
    "Blue",
    "Bronze",
    "Coral",
    "Crimson",
    "Emerald",
    "Golden",
    "Gray",
    "Green",
    "Indigo",
    "Ivory",
    "Jade",
    "Lime",
    "Maple",
    "Olive",
    "Opal",
    "Pearl",
    "Plum",
    "Purple",
    "Red",
    "Rose",
    "Ruby",
    "Sable",
    "Sage",
    "Scarlet",
    "Silver",
    "Slate",
    "Snow",
    "Teal",
    "Violet",
  ];
  const animals = [
    "Badger",
    "Bear",
    "Beaver",
    "Crane",
    "Deer",
    "Dove",
    "Eagle",
    "Falcon",
    "Finch",
    "Fox",
    "Gecko",
    "Hare",
    "Hawk",
    "Heron",
    "Jay",
    "Kestrel",
    "Lark",
    "Lynx",
    "Marten",
    "Moth",
    "Otter",
    "Owl",
    "Panda",
    "Piper",
    "Raven",
    "Robin",
    "Sparrow",
    "Swift",
    "Tern",
    "Thrush",
    "Wolf",
    "Wren",
  ];
  return `${colors[(hash >>> 16) % colors.length]} ${animals[(hash >>> 0) % animals.length]}`;
}

function viewerName(
  record: Identity,
  actor: Actor,
  directory: Actor[],
  seed: string,
) {
  const user = resolveIdentity(record, directory);
  if (
    actor.role !== "Member" ||
    record.authorId === actor.id ||
    user?.id === actor.id ||
    (user && user.role !== "Member")
  )
    return (
      user?.name ?? (record.authorId === actor.id ? actor.name : record.author)
    );
  return nickname(seed, user?.id ?? record.authorId ?? record.author);
}

export function clipInfoForViewer(
  clip: Clip,
  actor: Actor,
  directory: Actor[],
  seed: string,
): Clip {
  return {
    ...clip,
    editor: viewerName(
      { author: clip.editor, authorId: clip.editorId },
      actor,
      directory,
      seed,
    ),
    versions: clip.versions.map((v) => ({
      ...v,
      author: viewerName(v, actor, directory, seed),
    })),
  };
}

export function activityForViewer(
  items: Activity[],
  actor: Actor,
  directory: Actor[],
  seed: string,
): Activity[] {
  const display = (record: Identity) =>
    viewerName(record, actor, directory, seed);
  const names = new Map<string, string>();
  for (const person of directory)
    names.set(
      person.name,
      display({ author: person.name, authorId: person.id }),
    );
  for (const item of items) names.set(item.author, display(item));
  const replacements = [...names.keys()]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  const pattern = replacements.length
    ? new RegExp(
        `(?<![\\p{L}\\p{N}])(?:${replacements.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}\\p{N}])`,
        "giu",
      )
    : null;
  const folded = new Map(
    [...names].map(([key, value]) => [key.toLowerCase(), value]),
  );
  return items.map((a) => ({
    ...a,
    author: display(a),
    message: pattern
      ? a.message.replace(
          pattern,
          (value) => folded.get(value.toLowerCase()) ?? value,
        )
      : a.message,
  }));
}

export type FeedbackDelivery = FeedbackInput;

type DiscussionRead = {
  actorId: string;
  feedbackId: string;
  lastReplyId?: string;
  source?: FeedbackThreadSource;
};
export function discussionReadAtOpen(
  previous: DiscussionRead | null,
  actorId: string,
  feedbackId: string,
  thread?: FeedbackThread,
): DiscussionRead {
  if (previous?.actorId === actorId && previous.feedbackId === feedbackId)
    return previous;
  return {
    actorId,
    feedbackId,
    lastReplyId: thread?.replies.at(-1)?.id,
    source: thread?.source,
  };
}

export function feedbackThreadSource(
  project: Project,
  item: Feedback,
  projectId: string,
  sectionId: string,
): FeedbackThreadSource | undefined {
  if (!shouldDispatchFeedback(project, item)) return;
  const clip = allProjectClips(project).find((c) => c.id === item.clipId);
  const version = clip?.versions.find((v) => v.id === item.versionId);
  if (!clip || !version) return;
  const label =
    item.kind === "drawing"
      ? "Drawing feedback"
      : item.kind === "voice"
        ? "Voice feedback"
        : "Image feedback";
  return {
    projectId,
    sectionId,
    clipId: clip.id,
    versionId: item.versionId,
    feedbackId: item.id,
    ...(item.authorId ? { authorId: item.authorId } : {}),
    ...(version.authorId ? { uploaderId: version.authorId } : {}),
    clipName: clip.name,
    projectName: project.title,
    summary: item.text.trim().slice(0, 180) || label,
    createdAt: item.created,
  };
}

export function feedbackDelivery(
  project: Project,
  item: Feedback,
  projectId: string,
  sectionId: string | undefined,
  directory: Actor[],
): FeedbackDelivery | undefined {
  if (!shouldDispatchFeedback(project, item)) return;
  const clip = allProjectClips(project).find((c) => c.id === item.clipId);
  const version = clip?.versions.find((v) => v.id === item.versionId);
  if (!clip || !version) return;
  const recipientId =
    (item.assigneeId &&
      directory.find((person) => person.id === item.assigneeId)?.id) ||
    version.authorId ||
    resolveIdentity(version, directory)?.id;
  if (!recipientId || recipientId === item.authorId) return;
  return {
    projectId,
    sectionId,
    clipId: clip.id,
    versionId: version.id,
    feedbackId: item.id,
    recipientId,
    clipName: `${clip.name} (V${clip.versions.indexOf(version) + 1})`,
    projectName: project.title,
    createdAt: Date.now(),
  };
}

export function canManageFeedback(
  item: Feedback,
  actor: Actor,
  directory: Actor[],
) {
  return (
    (!process.env.KHP_AUTH && canEditTimeline(actor)) ||
    (item.authorId ?? resolveIdentity(item, directory)?.id) === actor.id
  );
}

export type FeedbackContent = Partial<
  Pick<
    Feedback,
    | "text"
    | "image"
    | "audio"
    | "frameImage"
    | "hasBakedAnnotations"
    | "strokes"
  >
>;

function contentChanged(a: Feedback, b: Feedback) {
  return (
    a.text !== b.text ||
    a.image !== b.image ||
    a.audio !== b.audio ||
    a.kind !== b.kind ||
    a.frameImage !== b.frameImage ||
    a.hasBakedAnnotations !== b.hasBakedAnnotations ||
    a.assigneeId !== b.assigneeId ||
    a.department !== b.department ||
    JSON.stringify(a.tagLabels) !== JSON.stringify(b.tagLabels) ||
    JSON.stringify(a.strokes) !== JSON.stringify(b.strokes) ||
    JSON.stringify(a.frameTags) !== JSON.stringify(b.frameTags) ||
    JSON.stringify(a.frameTag) !== JSON.stringify(b.frameTag)
  );
}

export function editPublishedFeedback(
  current: Feedback,
  original: Feedback,
  changes: FeedbackContent,
): Feedback {
  if (
    current.id !== original.id ||
    current.status === "draft" ||
    contentChanged(current, original)
  )
    throw new Error(
      "This feedback changed. Close the editor and reopen it to see the latest content.",
    );
  return { ...current, ...changes };
}

export function canRestoreCheckpoint(
  actor: Actor,
  expected: number,
  current: number,
) {
  return canEditTimeline(actor) && expected === current;
}

// Restore timeline anchors without replaying old approval, reply or content state.
export function restoreTimelineFeedback(
  snapshot: Project,
  current: Project,
  checkpoints: Checkpoint[] = [],
): Feedback[] {
  const clips = new Map(snapshot.clips.map((c) => [c.id, c]));
  const previous = new Map(snapshot.feedback.map((f) => [f.id, f]));
  const restored = current.feedback.map((item) => {
    const historic = previous.get(item.id);
    const clipId = historic?.clipId ?? item.clipId;
    if (!clips.has(clipId) || (item.versionId !== "" && !clips.get(clipId)?.versions.some((v) => v.id === item.versionId)))
      throw new Error(
        "This checkpoint would remove the clip or version for current feedback.",
      );
    return { ...item, clipId };
  });
  const currentClips = new Set(current.clips.map((c) => c.id));
  const currentFeedback = new Set(current.feedback.map((f) => f.id));
  for (const item of snapshot.feedback) {
    if (currentClips.has(item.clipId) || currentFeedback.has(item.id)) continue;
    const removal = checkpoints.find((point) =>
      point.removedFeedbackIds?.includes(item.id),
    );
    if (
      !removal ||
      current.activity.some(
        (event) =>
          event.feedbackId === item.id &&
          event.action === "Feedback deleted" &&
          event.created >= removal.created,
      )
    )
      continue;
    const lastReview = removal.project.feedback.find(
      (entry) => entry.id === item.id,
    );
    if (lastReview) restored.push({ ...lastReview, clipId: item.clipId });
  }
  return restored;
}

// Check transitions at the edit boundary as well as the buttons, including history restores.
export function mayApplyFeedback(
  before: Feedback[],
  after: Feedback[],
  actor: Actor,
  directory: Actor[] = [],
) {
  if (!canReview(actor)) return false;
  const previous = new Map(before.map((f) => [f.id, f]));
  const remaining = new Set(after.map((f) => f.id));
  if (
    before.some(
      (f) => !remaining.has(f.id) && !canManageFeedback(f, actor, directory),
    )
  )
    return false;
  return after.every((item) => {
    const prior = previous.get(item.id);
    if (!prior)
      return (
        (item.status === "draft" || item.status === "pending") &&
        (item.authorId
          ? item.authorId === actor.id
          : item.author === actor.name)
      );
    if (prior.authorId !== item.authorId || prior.author !== item.author)
      return false;
    // Ripple edits recalculate timeline time without changing feedback content or source.
    if(canEditTimeline(actor)&&prior.timelineTime!==item.timelineTime&&
      JSON.stringify({...prior,timelineTime:item.timelineTime})===JSON.stringify(item))return true
    const statusChanged = prior.status !== item.status;
    if (statusChanged) {
      if (item.status === "draft") return false;
      if (item.status === "approved" && !canApproveReview(actor)) return false;
      if (item.status === "complete" && !canCompleteReview(actor)) return false;
      if (
        prior.status === "complete" &&
        (item.status !== "pending" || !canCompleteReview(actor))
      )
        return false;
      if (
        prior.status === "approved" &&
        item.status !== "complete" &&
        (item.status !== "pending" || !canApproveReview(actor))
      )
        return false;
      if (
        prior.status === "draft" &&
        (item.status !== "pending" ||
          !canManageFeedback(prior, actor, directory))
      )
        return false;
    }
    if (
      prior.versionId !== item.versionId ||
      prior.sourceTime !== item.sourceTime
    ) {
      if (
        !canManageFeedback(prior, actor, directory) ||
        (prior.status !== "pending" && prior.status !== "draft")
      )
        return false;
    }
    if (
      prior.clipId !== item.clipId &&
      !canEditTimeline(actor) &&
      (!canManageFeedback(prior, actor, directory) ||
        (prior.status !== "pending" && prior.status !== "draft"))
    )
      return false;
    if (
      ((prior.timelineTime !== undefined &&
        prior.timelineTime !== item.timelineTime) ||
        (prior.shotTime !== undefined && prior.shotTime !== item.shotTime)) &&
      (!canManageFeedback(prior, actor, directory) ||
        (prior.status !== "pending" && prior.status !== "draft") ||
        (prior.clipId === item.clipId &&
          prior.versionId === item.versionId &&
          prior.sourceTime === item.sourceTime &&
          !contentChanged(prior, item)))
    )
      return false;
    return (
      !contentChanged(prior, item) ||
      (canManageFeedback(prior, actor, directory) &&
        (prior.status === "draft" || !statusChanged))
    );
  });
}
