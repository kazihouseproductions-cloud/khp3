import type {
  ConnectedApp,
  BoardDiscussionChange,
  FeedbackInput,
  FeedbackTaskItem,
  FeedbackTaskSnapshot,
  FeedbackThreadSource,
  FeedbackReplyInput,
  SectionProjectRef,
  TodoInput,
  StandaloneBoardInput,
} from "./types";

export const channel = "khp.frontend.v1";

export type Command =
  | { method: "saveStandaloneBoard"; input: StandaloneBoardInput }
  | { method: "changeBoardDiscussion"; input: BoardDiscussionChange }
  | { method: "createTodo"; input: TodoInput }
  | { method: "deleteSectionProject"; input: SectionProjectRef }
  | { method: "publishFeedback"; input: FeedbackInput }
  | { method: "syncFeedbackTasks"; input: FeedbackTaskSnapshot }
  | { method: "ensureFeedbackThread"; input: FeedbackThreadSource }
  | { method: "readFeedbackThread"; input: { source: FeedbackThreadSource; lastReplyId: string } }
  | { method: "replyToFeedback"; input: FeedbackReplyInput }
  | { method: "markRead"; input: string | { id: string; seenCount: number } };

export type Request = Command & {
  channel: typeof channel;
  type: "request";
  id: string;
  actorId: string;
};

export function callerApp(
  origin: string,
  urls: Record<ConnectedApp, string>,
  parentHref?: string,
): ConnectedApp | null {
  let parentUrl: URL | undefined;
  if (parentHref !== undefined) {
    try {
      parentUrl = new URL(parentHref);
    } catch {
      return null;
    }
    if (!["http:", "https:"].includes(parentUrl.protocol) || parentUrl.origin !== origin) return null;
  }
  const candidates: { app: ConnectedApp; path: string }[] = [];
  for (const app of ["moodboard", "sceneflow"] as const) {
    try {
      const allowed = new URL(urls[app]);
      if (["http:", "https:"].includes(allowed.protocol) && allowed.origin === origin)
        candidates.push({ app, path: allowed.pathname.replace(/\/+$/, "") });
    } catch {
      // Invalid configuration cannot identify an allowed caller.
    }
  }
  if (candidates.length === 1) return candidates[0].app;
  // Shared origins need the browser-observed parent URL, never a message claim.
  if (!parentUrl) return null;
  const pathname = parentUrl.pathname;
  const matching = candidates
    .filter(({ path }) => pathname === path || pathname.startsWith(path + "/"))
    .sort((left, right) => right.path.length - left.path.length);
  if (!matching.length || matching[0].path.length === matching[1]?.path.length) return null;
  return matching[0].app;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function text(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function isThreadSource(value: unknown): value is FeedbackThreadSource {
  return (
    record(value) &&
    text(value.sectionId) &&
    text(value.projectId) &&
    text(value.clipId) &&
    text(value.versionId) &&
    text(value.feedbackId) &&
    (value.authorId === undefined || text(value.authorId)) &&
    (value.uploaderId === undefined || text(value.uploaderId)) &&
    text(value.clipName) &&
    text(value.projectName) &&
    typeof value.summary === "string" &&
    typeof value.createdAt === "number" &&
    Number.isFinite(value.createdAt)
  );
}

function isFeedbackTaskItem(value: unknown): value is FeedbackTaskItem {
  return record(value) && text(value.feedbackId) && text(value.clipId) && text(value.clipName) &&
    (value.title === undefined || text(value.title)) &&
    text(value.versionId) && typeof value.versionNumber === "number" &&
    Number.isSafeInteger(value.versionNumber) && value.versionNumber > 0 &&
    (value.uploaderId === undefined || text(value.uploaderId)) && typeof value.uploaderName === "string" &&
    (value.status === "ongoing" || value.status === "done" || value.status === "approved") &&
    typeof value.createdAt === "number" && Number.isFinite(new Date(value.createdAt).getTime());
}

export function isStandaloneBoardInput(value: unknown): value is StandaloneBoardInput {
  return record(value) && text(value.boardId) &&
    /^moodboard-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value.boardId) &&
    text(value.title) && value.title.trim().length <= 120 && typeof value.create === "boolean";
}

export function readRequest(app: ConnectedApp, value: unknown): Request | null {
  if (
    !record(value) ||
    value.channel !== channel ||
    value.type !== "request" ||
    !text(value.id) ||
    !text(value.actorId)
  )
    return null;
  const { input, method } = value;
  const envelope = { channel, type: "request", id: value.id, actorId: value.actorId } as const;
  if (method === "markRead" && text(input)) return { ...envelope, method, input };
  if (!record(input)) return null;
  if (app === "moodboard" && method === "saveStandaloneBoard" && isStandaloneBoardInput(input))
    return { ...envelope, method, input: { boardId: input.boardId, title: input.title, create: input.create } };
  if (method === "markRead" && text(input.id) && typeof input.seenCount === "number" && Number.isSafeInteger(input.seenCount) && input.seenCount >= 0)
    return { ...envelope, method, input: { id: input.id, seenCount: input.seenCount } };
  if (app === "sceneflow" && method === "syncFeedbackTasks") {
    const { sectionId, projectId, revision, items, appliedMoves } = input;
    if (appliedMoves !== undefined && (!Array.isArray(appliedMoves) ||
      !appliedMoves.every((m) => record(m) && text(m.versionId) && text(m.moveId)))) return null;
    if (text(sectionId) && text(projectId) && typeof revision === "number" &&
      Number.isSafeInteger(revision) && revision >= 0 && Array.isArray(items) &&
      items.every(isFeedbackTaskItem) && new Set(items.map((item) => item.feedbackId)).size === items.length)
      return { ...envelope, method, input: { sectionId, projectId, revision, items, ...(appliedMoves && { appliedMoves }) } };
  }
  if (app === "sceneflow" && method === "deleteSectionProject") {
    const { sectionId, projectId } = input;
    if (text(sectionId) && text(projectId))
      return { ...envelope, method, input: { sectionId, projectId } };
  }
  if (app === "sceneflow" && method === "readFeedbackThread" && isThreadSource(input.source) && text(input.lastReplyId))
    return { ...envelope, method, input: { source: input.source, lastReplyId: input.lastReplyId } };
  if (app === "sceneflow" && method === "ensureFeedbackThread" && isThreadSource(input))
    return { ...envelope, method, input };
  if (
    app === "sceneflow" &&
    method === "replyToFeedback" &&
    isThreadSource(input.source) &&
    text(input.replyId) &&
    text(input.text)
  )
    return {
      ...envelope,
      method,
      input: { source: input.source, replyId: input.replyId, text: input.text },
    };
  if (app === "moodboard" && method === "changeBoardDiscussion" && text(input.boardId) && text(input.cardId)) {
    const { boardId, cardId } = input;
    if (input.deleted === true) return { ...envelope, method, input: { boardId, cardId, deleted: true } };
    if (text(input.id) && text(input.text)) return { ...envelope, method, input: { boardId, cardId, id: input.id, text: input.text } };
  }
  if (app === "moodboard" && method === "createTodo") {
    const { boardId, sectionId, cardId, rowId, title } = input;
    if (text(boardId) && text(sectionId) && text(cardId) && text(rowId) && text(title)) {
      const basic = { boardId, sectionId, cardId, rowId, title };
      const { revision, titleRevision, doneRevision, done, deleted } = input;
      if ([revision, titleRevision, doneRevision, done, deleted].every((field) => field === undefined))
        return { ...envelope, method, input: basic };
      if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1 ||
          typeof titleRevision !== "number" || typeof doneRevision !== "number" ||
          ![titleRevision, doneRevision].every((field) => Number.isSafeInteger(field) && field >= 0 && field <= revision) ||
          typeof done !== "boolean" || (deleted !== undefined && typeof deleted !== "boolean")) return null;
      return { ...envelope, method, input: { ...basic, revision, titleRevision, doneRevision, done,
        ...(deleted !== undefined && { deleted }) } };
    }
  }
  if (app === "sceneflow" && method === "publishFeedback") {
    const {
      projectId,
      sectionId,
      clipId,
      versionId,
      feedbackId,
      recipientId,
      clipName,
      projectName,
      createdAt,
    } = input;
    if (
      text(projectId) &&
      (sectionId === undefined || text(sectionId)) &&
      text(clipId) &&
      text(versionId) &&
      text(feedbackId) &&
      text(recipientId) &&
      text(clipName) &&
      text(projectName) &&
      typeof createdAt === "number" &&
      Number.isFinite(createdAt)
    ) {
      return {
        ...envelope,
        method,
        input: {
          projectId,
          ...(sectionId === undefined ? {} : { sectionId }),
          clipId,
          versionId,
          feedbackId,
          recipientId,
          clipName,
          projectName,
          createdAt,
        },
      };
    }
  }
  return null;
}
