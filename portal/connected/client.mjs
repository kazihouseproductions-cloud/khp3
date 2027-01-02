import { makeClient, pagedOperations as pages } from "./generated.ts";
import { liveReplay } from "./replay.mjs";

const rotations = new Set([
  "getSession",
  "signIn",
  "signOut",
  "replaceInitialPassword",
  "changeUsername",
  "changePassword",
]);

export function portalClient() {
  let csrf,
    actor,
    generation = 0;
  const listeners = new Set();
  const chatListeners = new Set();
  let sheetListener, editorSocket, sheetGuard, frameGuard;
  function sendSheet(message) {
    if (
      !editorSocket ||
      editorSocket.readyState !== WebSocket.OPEN ||
      editorSocket.bufferedAmount > 524288
    )
      return false;
    editorSocket.send(JSON.stringify(message));
    return true;
  }
  const channel = new BroadcastChannel("khp3-session");
  function notify(event) {
    for (const listener of listeners) listener(event);
  }
  function invalidate() {
    generation++;
    actor = csrf = undefined;
    notify({ kind: "invalidate" });
  }
  channel.onmessage = invalidate;

  const generated = makeClient(async (method, path, fields, options = {}) => {
    const url = new URL(path, location.origin);
    const headers = {};
    let body;
    if (method === "GET") {
      for (const [key, value] of Object.entries(fields || {}))
        if (value != null) url.searchParams.set(key, value);
    } else {
      headers["X-Request-ID"] = options.requestId || crypto.randomUUID();
      if (method === "DELETE" && fields?.base_version)
        headers["X-Base-Version"] = fields.base_version;
      else if (fields !== undefined) {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify(fields);
      }
    }
    if (csrf && path !== "/api/v1/session") headers["X-CSRF-Token"] = csrf;
    const response = await fetch(url, {
      method,
      headers,
      body,
      credentials: "same-origin",
      redirect: "error",
      cache: "no-store",
      signal: options.signal,
    });
    const result = await response.json();
    if (!response.ok) {
      throw Object.assign(new Error("Portal request failed"), {
        status: response.status,
        code: result.code,
        traceId: result.trace_id,
        retryAfter: response.headers.get("Retry-After"),
      });
    }
    return result;
  });

  const client = {
    sendSheet,
    canLeaveDocument(next) {
      return !sheetGuard || sheetGuard(next);
    },
    refreshEditor() {
      if (editorSocket?.readyState===WebSocket.OPEN) sheetListener?.({type:"connected"});
    },
    guardFrame(guard) {
      frameGuard = guard;
      return () => { if (frameGuard === guard) frameGuard = undefined; };
    },
    canNavigate(next) {
      return (!frameGuard || frameGuard(next)) && (!sheetGuard || sheetGuard(next));
    },
    subscribeSheet(listener, guard) {
      sheetListener = listener;
      sheetGuard = guard;
      if (editorSocket) listener({ type: "connected" });
      return () => {
        if (sheetListener === listener) sheetListener = sheetGuard = undefined;
      };
    },
    async part(id, offset, bytes, signal) {
      const response = await fetch(
        "/api/v1/uploads/" + encodeURIComponent(id) + "/content",
        {
          signal,
          method: "PATCH",
          body: bytes,
          cache: "no-store",
          redirect: "error",
          credentials: "same-origin",
          headers: {
            "Tus-Resumable": "1.0.0",
            "Content-Type": "application/offset+octet-stream",
            "Upload-Offset": String(offset),
            "X-CSRF-Token": csrf,
            "X-Request-ID": crypto.randomUUID(),
          },
        },
      );
      if (response.status === 401) invalidate();
      if (response.status !== 204 || !response.headers.has("Upload-Offset"))
        throw Object.assign(new Error("Part not confirmed"), {
          status: response.status,
          retryAfter: response.headers.get("Retry-After"),
        });
      return Number(response.headers.get("Upload-Offset"));
    },
    watch(bootstrap, connected) {
      let closed = false,
        ws,
        retry,
        delay = 1000;
      const controller = new AbortController();
      const stream = liveReplay(
        client,
        bootstrap,
        chatListeners,
        controller.signal,
        invalidate,
        connected,
      );
      function reconnect() {
        if (closed) return;
        retry = setTimeout(connect, delay);
        delay = Math.min(30000, delay * 2);
      }
      async function connect() {
        const connection_id = crypto.randomUUID();
        try {
          const { ticket } = await client.createLiveTicket(
            { connection_id },
            { signal: controller.signal },
          );
          if (closed) return;
          const url = new URL("/api/v1/live", location.origin);
          url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
          ws = new WebSocket(url);
          ws.onopen = () =>
            ws.send(
              JSON.stringify({
                kind: "connect",
                connection_id,
                ticket,
                policy_version: stream.policy(),
              }),
            );
          ws.onmessage = (event) => {
            if (closed) return;
            const payload = JSON.parse(event.data);
            const { kind } = payload;
            if (payload.type) {
              sheetListener?.(payload);
              return;
            }
            if (kind === "ready") {
              editorSocket = ws;
              sheetListener?.({ type: "connected" });
            }
            if (kind === "ready") {
              delay = 1000;
              stream.ready();
            }
            if (/^(message|conversation|notification)\./.test(kind))
              stream.notify();
            if (["session.closed", "policy.changed", "resync"].includes(kind))
              invalidate();
          };
          ws.onclose = (event) => {
            if (closed) return;
            editorSocket = undefined;
            sheetListener?.({ type: "disconnected" });
            if ([4401, 4403].includes(event.code)) invalidate();
            else {
              stream.disconnected();
              reconnect();
            }
          };
        } catch {
          reconnect();
        }
      }
      connect();
      return () => {
        closed = true;
        editorSocket = undefined;
        clearTimeout(retry);
        controller.abort();
        ws?.close();
      };
    },
    subscribeChat(listener) {
      chatListeners.add(listener);
      return () => chatListeners.delete(listener);
    },
    subscribeSession(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  for (const [name, request] of Object.entries(generated)) {
    client[name] = async (...args) => {
      const started = name === "getSession" ? ++generation : generation;
      const requester = actor;
      if (name === "signOut" && args.length > 1) args.shift();
      let envelope;
      try {
        envelope = await request(...args);
      } catch (error) {
        if (
          started === generation &&
          !rotations.has(name) &&
          (error.status === 401 || error.code === "csrf")
        )
          invalidate();
        throw error;
      }
      // The old socket can close before the successful HTTP response. Relay
      // only the confirmation for the original viewer, never stale credentials.
      if ((name === "changePassword" || name === "changeUsername") &&
          requester && envelope.data?.person_id === requester && envelope.data.state === "active")
        notify({kind:"credentialChange",operation:name,person_id:requester});
      if (generation !== started)
        throw new DOMException("Account changed", "AbortError");
      const { data, meta } = envelope;
      const offset = Date.now() - Date.parse(meta.server_time);
      const local = (instant) =>
        new Date(Date.parse(instant) + offset).toISOString();
      if (rotations.has(name)) {
        const { csrf_token, ...session } = data;
        csrf = csrf_token;
        actor = session.person_id;
        generation++;
        if (name !== "getSession") channel.postMessage("changed");
        if (session.expires_at) session.expires_at = local(session.expires_at);
        return session;
      }
      if (meta.expires_at && actor)
        notify({
          kind: "activity",
          person_id: actor,
          expires_at: local(meta.expires_at),
        });
      if (data?.expires_at) data.expires_at = local(data.expires_at);
      if (
        name === "getMyAttendance" ||
        name === "getCashbook" ||
        name === "getProjectLedger"
      )
        return { ...data, next_cursor: meta.next_cursor };
      if (pages.has(name)) return { rows: data, next_cursor: meta.next_cursor };
      return data;
    };
  }
  return client;
}

export async function allPages(read, fields, signal) {
  const rows = [];
  let cursor;
  do {
    signal?.throwIfAborted();
    const page = await read({ ...fields, cursor, limit: 100 }, { signal });
    rows.push(...page.rows);
    cursor = page.next_cursor;
  } while (cursor);
  return rows;
}
