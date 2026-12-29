import { channel, type Command } from "./protocol";
import type {
  FeedbackInput,
  BoardDiscussionChange,
  FeedbackTaskSnapshot,
  FeedbackReplyInput,
  FeedbackThreadSource,
  PlatformSnapshot,
  SectionProjectRef,
  TodoInput,
  StandaloneBoardInput,
} from "./types";
import { platformBridgeUrl } from "./urls";

type Pending = { finish: (error?: string) => void };
type SessionStatus = "connecting" | "ready" | "signed-out" | "unavailable";
const unavailable = "Workspace is unavailable. Open Workspace and try again.";

export function createPlatformClient() {
  let frame: HTMLIFrameElement | null = null;
  let snapshot: PlatformSnapshot | null = null;
  let status: SessionStatus = "connecting";
  let fingerprint = "";
  let lastReply = 0;
  let lastLoad = 0;
  let startupTimer: number;
  let heartbeat: number;
  let handshake: number;
  const pending = new Map<string, Pending>();
  const listeners = new Set<() => void>();
  const bridgeUrl = platformBridgeUrl();
  const origin = bridgeUrl.origin;

  function update(next: PlatformSnapshot | null, nextStatus: SessionStatus) {
    const serialized = next ? JSON.stringify(next) : "";
    if (fingerprint === serialized && status === nextStatus) return;
    fingerprint = serialized;
    snapshot = next;
    status = nextStatus;
    for (const listener of listeners) listener();
  }
  function subscribeHost() {
    frame?.contentWindow?.postMessage({ channel, type: "subscribe" }, origin);
  }
  function receive(event: MessageEvent) {
    if (event.origin !== origin || !frame || event.source !== frame.contentWindow) return;
    const data = event.data;
    if (!data || data.channel !== channel) return;
    if (data.type === "ready") subscribeHost();
    if (data.type === "pong") lastReply = Date.now();
    if (data.type === "snapshot") {
      window.clearInterval(handshake);
      lastReply = Date.now();
      update(data.snapshot, data.snapshot ? "ready" : "unavailable");
    }
    if (data.type === "signed-out") {
      window.clearInterval(handshake);
      lastReply = Date.now();
      update(null, "signed-out");
    }
    if (data.type === "result") pending.get(data.id)?.finish(data.error);
  }
  function connect() {
    if (frame) return;
    frame = document.createElement("iframe");
    // The bridge is infrastructure rather than visible UI. Load it eagerly in a
    // noninteractive rendered frame and establish its listener before paint.
    frame.loading = "eager";
    frame.tabIndex = -1;
    frame.ariaHidden = "true";
    frame.style.cssText = "position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:0;pointer-events:none;border:0;z-index:-1";
    frame.title = "Workspace connection";
    frame.src = bridgeUrl.href;
    frame.addEventListener("load", subscribeHost);
    window.addEventListener("message", receive);
    window.addEventListener("pageshow", subscribeHost);
    window.addEventListener("focus", subscribeHost);
    window.addEventListener("online", subscribeHost);
    lastLoad = Date.now();
    document.body.appendChild(frame);
    // The iframe load event can precede a client framework installing its listener.
    // Retry the ordinary authenticated handshake until it responds.
    subscribeHost();
    handshake = window.setInterval(subscribeHost, 750);
    startupTimer = window.setTimeout(() => {
      window.clearInterval(handshake);
      if (status === "connecting") update(null, "unavailable");
    }, 6000);
    // Refresh the session after a tab resumes or Workspace restarts.
    heartbeat = window.setInterval(() => {
      if (!frame || document.hidden) return;
      const now = Date.now();
      if (now - Math.max(lastReply, lastLoad) > 30000) {
        update(null, "unavailable");
        lastLoad = now;
        frame.src = bridgeUrl.href;
      } else if (snapshot && lastReply) {
        frame.contentWindow?.postMessage({ channel, type: "ping" }, origin);
      } else {
        subscribeHost();
      }
    }, 10000);
  }

  function disconnectIfIdle() {
    if (!frame || listeners.size || pending.size) return;
    window.clearTimeout(startupTimer);
    window.clearInterval(heartbeat);
    window.clearInterval(handshake);
    window.removeEventListener("message", receive);
    window.removeEventListener("pageshow", subscribeHost);
    window.removeEventListener("focus", subscribeHost);
    window.removeEventListener("online", subscribeHost);
    frame.removeEventListener("load", subscribeHost);
    frame.remove();
    frame = null;
    lastReply = 0;
    update(null, "connecting");
  }

  function send(command: Command, expectedActorId?: string): Promise<void> {
    if (!snapshot || !frame?.contentWindow) return Promise.reject(new Error(unavailable));
    const target = frame.contentWindow;
    const actorId = snapshot.actor.id;
    if (expectedActorId !== undefined && expectedActorId !== actorId)
      return Promise.reject(new Error("The Workspace account changed. Try again."));
    const id = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => pending.get(id)?.finish(unavailable), 10000);
      pending.set(id, {
        finish(error) {
          clearTimeout(timer);
          pending.delete(id);
          if (error) reject(new Error(error));
          else resolve();
          if (!listeners.size) queueMicrotask(disconnectIfIdle);
        },
      });
      target.postMessage({ channel, type: "request", id, actorId, ...command }, origin);
    });
  }
  return {
    getSnapshot: () => snapshot,
    getStatus: () => status,
    subscribe(listener: () => void) {
      listeners.add(listener);
      connect();
      return () => {
        listeners.delete(listener);
        if (!listeners.size) queueMicrotask(disconnectIfIdle);
      };
    },
    changeBoardDiscussion: (input: BoardDiscussionChange, actorId?: string) =>
      send({ method: "changeBoardDiscussion", input }, actorId),
    saveStandaloneBoard: (input: StandaloneBoardInput, actorId: string) =>
      send({ method: "saveStandaloneBoard", input }, actorId),
    createTodo: (input: TodoInput, actorId?: string) =>
      send({ method: "createTodo", input }, actorId),
    deleteSectionProject: (input: SectionProjectRef, actorId?: string) =>
      send({ method: "deleteSectionProject", input }, actorId),
    publishFeedback: (input: FeedbackInput, actorId?: string) =>
      send({ method: "publishFeedback", input }, actorId),
    syncFeedbackTasks: (input: FeedbackTaskSnapshot, actorId?: string) =>
      send({ method: "syncFeedbackTasks", input }, actorId),
    // Keep the existing wire method for open tabs. It registers feedback that members can reply to.
    registerFeedbackSource: (input: FeedbackThreadSource, actorId?: string) =>
      send({ method: "ensureFeedbackThread", input }, actorId),
    readFeedbackThread: (source: FeedbackThreadSource, lastReplyId: string, actorId?: string) =>
      send({ method: "readFeedbackThread", input: { source, lastReplyId } }, actorId),
    replyToFeedback: (input: FeedbackReplyInput, actorId?: string) =>
      send({ method: "replyToFeedback", input }, actorId),
    markRead: (id: string, actorId?: string, seenCount?: number) =>
      send({ method: "markRead", input: seenCount === undefined ? id : { id, seenCount } }, actorId),
  };
}
