import { useEffect, useRef, useState } from "react";
import { Btn, Field } from "../form-controls";
import { usePortalSession, accessProblem } from "../session-ui";
import { allPages } from "./client.mjs";
import { useCommand } from "./tasks";
import { PostActions, Attach, SavedItems, RoomTools } from "./message-tools";
import { Watches } from "./watches";
import { useDeviceDraft } from "./device-drafts";

function useInbox(mode, id, anchor) {
  const { client } = usePortalSession();
  const [data, show] = useState(null);
  const [error, warn] = useState("");
  const [revision, bump] = useState(0);
  const [pages, extend] = useState(1);
  const refresh = () => bump((n) => n + 1);
  useEffect(() => {
    let active;
    async function load(signal) {
      const people = await allPages(client.listMembers, {}, signal);
      const names = new Map(people.map((p) => [p.id, p.display_name]));
      if (mode === "Notifications") {
        const alerts = await allPages(client.listNotifications, {}, signal);
        return { alerts, names };
      }
      if (!id)
        return {
          channels: await allPages(client.listConversations, {}, signal),
          saved: await allPages(client.getSavedItems, {}, signal),
          names,
          people,
        };
      const channel = await client.getConversation(id, { signal });
      const posts = [];
      let more = false;
      for (let i = 0; i < pages; i++) {
        const next = await client.listMessages(
          id,
          {
            before: posts[0]?.id,
            around: i === 0 ? anchor : undefined,
            limit: 50,
          },
          { signal },
        );
        posts.unshift(...next.rows);
        more = !!next.next_cursor;
        if (!more) break;
      }
      return { channel, posts, names, more };
    }
    async function reload(kind) {
      active?.abort();
      active = new AbortController();
      const signal = active.signal;
      try {
        const value = await load(signal);
        if (signal.aborted) return;
        show(value);
        warn("");
      } catch (e) {
        if (signal.aborted) return;
        warn(accessProblem(e));
        if ([403, 404].includes(e.status)) show(null);
        else if (kind) throw e;
      }
    }
    const close = client.subscribeChat(reload);
    reload();
    return () => {
      close();
      active?.abort();
    };
  }, [mode, id, client, revision, pages, anchor]);
  return { data, error, warn, refresh, older: () => extend((n) => n + 1) };
}

function useVisibleReads(container, posts, channel, refresh) {
  const { client } = usePortalSession();
  const sending = useRef(false);
  useEffect(() => {
    const visible = new Set();
    let timer;
    let ended = false;
    const observe = () => {
      clearTimeout(timer);
      if (
        !document.hasFocus() ||
        document.visibilityState !== "visible" ||
        !visible.size
      )
        return;
      timer = setTimeout(async () => {
        if (
          ended ||
          sending.current ||
          !document.hasFocus() ||
          document.visibilityState !== "visible"
        )
          return;
        const visible_ids = [...visible].slice(0, 100);
        if (!visible_ids.length) return;
        sending.current = true;
        try {
          await client.readMessages(channel, { visible_ids });
          if (!ended) refresh();
        } catch {
          // A failed observation never updates the local read state.
        } finally {
          sending.current = false;
        }
      }, 300);
    };
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const id = entry.target.dataset.unread;
        if (entry.isIntersecting && entry.intersectionRect.height > 0)
          visible.add(id);
        else visible.delete(id);
      }
      observe();
    });
    container.current
      .querySelectorAll("[data-unread]")
      .forEach((node) => observer.observe(node));
    document.addEventListener("visibilitychange", observe);
    window.addEventListener("focus", observe);
    return () => {
      ended = true;
      clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener("visibilitychange", observe);
      window.removeEventListener("focus", observe);
    };
  }, [client, channel, posts]);
}

function Thread({ data, refresh, warn, older, anchor }) {
  const { client, session } = usePortalSession();
  const { channel, posts, names } = data;
  const [draft, write] = useState("");
  const [links, attach] = useState({});
  const [reset, bump] = useState(0);
  useEffect(() => {
    if (anchor)
      document
        .getElementById("message-" + anchor)
        ?.scrollIntoView({ block: "center" });
  }, [anchor]);
  const [saved, chooseDraft] = useState(null);
  const [choices, list] = useState(null);
  const [confirmDiscard, discard] = useState(null);
  const [reply, quote] = useState(null);
  const [editing, edit] = useState(null);
  const [uncertain, pending] = useState(null);
  const [busy, wait] = useState(false);
  const container = useRef(null);
  useVisibleReads(container, posts, channel.id, refresh);
  const byId = new Map(posts.map((post) => [post.id, post]));
  async function loadDrafts() {
    wait(true);
    try {
      list(await allPages(client.listDrafts, { conversation_id: channel.id }));
    } catch (e) {
      list(null);
      warn(accessProblem(e));
    } finally {
      wait(false);
    }
  }
  const changes = useCommand(() => {
    write("");
    quote(null);
    chooseDraft(null);
    discard(null);
    loadDrafts();
  });
  const removal = useCommand(() => {
    discard(null);
    loadDrafts();
  });
  function saveDraft() {
    changes.submit((o) =>
      saved
        ? client.editDraft(
            saved.id,
            { text: draft, base_version: saved.version },
            o,
          )
        : client.createDraft(
            {
              kind: reply ? "reply" : "message",
              conversation_id: channel.id,
              reply_to: reply?.id,
              text: draft,
            },
            o,
          ),
    );
  }
  function resume(row) {
    const parent = row.reply_to && byId.get(row.reply_to);
    if (row.reply_to && (!parent || parent.retracted)) {
      warn(
        "Load the original message before resuming this reply. Removed messages cannot receive replies.",
      );
      return;
    }
    chooseDraft(row);
    write(row.text);
    quote(parent || null);
    list(null);
    discard(null);
  }
  const clear = () => {
    local.clear();
    attach({});
    bump((n) => n + 1);
    chooseDraft(null);
    list(null);
    discard(null);
    write("");
    quote(null);
    edit(null);
    pending(null);
    refresh();
  };
  async function deliver(event) {
    event.preventDefault();
    if (
      busy ||
      uncertain ||
      changes.blocked ||
      removal.blocked ||
      !draft.trim()
    )
      return;
    if (!navigator.onLine) {
      warn("Reconnect and review recipients before sending.");
      return;
    }
    const requestId = local.commandId || crypto.randomUUID();
    wait(true);
    try {
      if (editing) {
        if (editing.remove)
          await client.retractMessage(
            editing.id,
            { base_version: editing.version, reason: draft },
            { requestId },
          );
        else
          await client.editMessage(
            editing.id,
            { base_version: editing.version, text: draft },
            { requestId },
          );
      } else {
        await local.submit(requestId, () =>
          client.sendMessage(
            channel.id,
            {
              text: draft,
              audience: channel.audience,
              ...(plain ? {} : links),
              draft: saved
                ? { id: saved.id, base_version: saved.version }
                : undefined,
              reply_to: reply?.id,
              thread_id: reply?.thread_id || reply?.id,
            },
            { requestId },
          ),
        );
      }
      clear();
    } catch (e) {
      if (!e.status || e.status >= 500) pending(requestId);
      else warn(accessProblem(e));
    } finally {
      wait(false);
    }
  }
  async function check() {
    try {
      const receipt = await client.getReceipt(uncertain);
      if (receipt.conversation_id === channel.id && receipt.message_id) clear();
    } catch {
      warn(
        "Delivery is still unconfirmed. Check the conversation before trying again.",
      );
    }
  }
  const frozen = busy || !!uncertain || changes.blocked || removal.blocked;
  const plain =
    !editing &&
    !reply &&
    !saved &&
    !Object.values(links).some((x) => x?.length);
  const local = useDeviceDraft({
    kind: "message",
    id: channel.id,
    enabled: channel.can_send,
    content:
      plain && draft ? { text: draft, audience: channel.audience } : null,
    refresh,
    names,
    blocked: frozen || !plain,
  });
  return (
    <>
      <a href="#/Messages">All conversations</a>
      <div className="connectedHead">
        <h1>{channel.name}</h1>
        {!!channel.unread && (
          <Btn
            onClick={() =>
              client
                .readMessages(channel.id, { through_id: channel.through_id })
                .then(refresh)
                .catch((e) => warn(accessProblem(e)))
            }
          >
            Mark all read
          </Btn>
        )}
      </div>
      <p>
        {channel.kind === "direct"
          ? "Direct message"
          : channel.audience.length + " people"}{" "}
        · {channel.unread} unread
      </p>
      <RoomTools channel={channel} refresh={refresh} />
      <Watches channel={channel} posts={posts} />
      {anchor && (
        <a href={"#/Messages/" + channel.id}>Jump to latest messages</a>
      )}
      {data.more && <Btn onClick={older}>Load earlier messages</Btn>}
      <section ref={container} className="connectedList" aria-label="Messages">
        {!posts.length && <p>No messages yet.</p>}
        {posts.map((post) => (
          <article
            key={post.id}
            data-unread={!post.read && !post.retracted ? post.id : undefined}
            id={"message-" + post.id}
          >
            <strong>{names.get(post.author) || "Former member"}</strong>
            <span>
              {new Date(post.created_at).toLocaleString()}
              {post.edited_at ? " · Edited" : ""}
              {post.read ? "" : " · Unread"}
            </span>
            {post.reply_to && (
              <blockquote>
                {byId.get(post.reply_to)?.text || "Message removed"}
              </blockquote>
            )}
            <p className="messageBody">
              {post.retracted ? "Message removed" : post.text}
            </p>
            {!post.retracted && (
              <PostActions
                post={post}
                names={names}
                channel={channel}
                refresh={refresh}
                frozen={frozen}
              />
            )}
            {!post.retracted && channel.can_send && (
              <div className="row wrap">
                <Btn
                  disabled={frozen || !!editing || !!saved}
                  onClick={() => quote(post)}
                >
                  Reply
                </Btn>
                {post.author === session.person_id && (
                  <>
                    <Btn
                      disabled={frozen || !!draft || !!saved}
                      onClick={() => {
                        edit(post);
                        quote(null);
                        write(post.text);
                      }}
                    >
                      Edit
                    </Btn>
                    <Btn
                      disabled={frozen || !!draft || !!saved}
                      onClick={() => {
                        edit({ ...post, remove: true });
                        quote(null);
                      }}
                    >
                      Retract
                    </Btn>
                  </>
                )}
              </div>
            )}
          </article>
        ))}
      </section>
      {channel.can_send ? (
        <form onSubmit={deliver}>
          <fieldset disabled={frozen} className="stack">
            {saved && (
              <p>
                Resumed private draft · Send to{" "}
                {channel.audience
                  .map((id) => names.get(id) || "You")
                  .join(", ")}
              </p>
            )}
            {reply && (
              <p>
                Replying to {names.get(reply.author)} · {reply.text}
              </p>
            )}
            <Field
              label={
                editing?.remove
                  ? "Reason for removal"
                  : editing
                    ? "Edit message"
                    : "Message"
              }
            >
              <textarea
                value={draft}
                required
                maxLength={editing?.remove ? 500 : 8000}
                onChange={(e) => write(e.target.value)}
              />
            </Field>
            {!editing && (
              <Attach
                key={reset}
                channel={channel}
                names={names}
                links={links}
                attach={attach}
              />
            )}
            <div className="row wrap">
              <Btn type="submit" className="primary" disabled={!draft.trim()}>
                {editing?.remove
                  ? "Confirm removal"
                  : editing
                    ? "Save edit"
                    : "Send"}
              </Btn>
              {!editing && (
                <Btn disabled={!draft.trim()} onClick={saveDraft}>
                  {saved ? "Update saved draft" : "Save message draft"}
                </Btn>
              )}
              {(reply || editing || saved) && (
                <Btn
                  onClick={() => {
                    if (editing || saved) write("");
                    chooseDraft(null);
                    quote(null);
                    edit(null);
                  }}
                >
                  Cancel
                </Btn>
              )}
            </div>
          </fieldset>
        </form>
      ) : (
        <p>This colleague is inactive.</p>
      )}
      {uncertain && <Btn onClick={check}>Check delivery</Btn>}
      {local.view}
      {!plain && draft && (
        <p role="status">
          These changes are only in this tab until saved or sent.
        </p>
      )}
      {changes.notice}
      {removal.notice}
      {!saved && !editing && channel.can_send && (
        <>
          <Btn
            disabled={frozen}
            onClick={() => {
              discard(null);
              if (choices) list(null);
              else loadDrafts();
            }}
          >
            {choices ? "Hide private drafts" : "Open private drafts"}
          </Btn>
          {choices?.length === 0 && <p>No saved messages here.</p>}
          {choices?.map((row) => (
            <article className="stack" key={row.id}>
              <p>{row.text}</p>
              <div className="row wrap">
                <Btn
                  disabled={frozen || !!draft || !!reply}
                  onClick={() => resume(row)}
                >
                  Resume draft
                </Btn>
                {confirmDiscard === row.id ? (
                  <Btn
                    disabled={frozen}
                    onClick={() =>
                      removal.submit((o) =>
                        client.discardDraft(
                          row.id,
                          { base_version: row.version },
                          o,
                        ),
                      )
                    }
                  >
                    Confirm discard
                  </Btn>
                ) : (
                  <Btn disabled={frozen} onClick={() => discard(row.id)}>
                    Discard message draft
                  </Btn>
                )}
              </div>
            </article>
          ))}
        </>
      )}
    </>
  );
}

export function Inbox({ mode, id, anchor }) {
  const { client, session } = usePortalSession();
  const { data, refresh, error, warn, older } = useInbox(mode, id, anchor);
  const [recipient, choose] = useState("");
  async function run(command) {
    try {
      await command();
      refresh();
    } catch (e) {
      warn(accessProblem(e));
    }
  }
  if (!data)
    return error ? <p role="alert">{error}</p> : <p role="status">Loading…</p>;
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {mode === "Notifications" ? (
        <>
          <div className="connectedHead">
            <h1>Notifications</h1>
            {data.alerts.some((a) => !a.read_at) && (
              <Btn
                onClick={() =>
                  run(() =>
                    client.markNotifications({ through_id: data.alerts[0].id }),
                  )
                }
              >
                Mark all read
              </Btn>
            )}
          </div>
          {!data.alerts.length && <p>No notifications.</p>}
          <div className="connectedList">
            {data.alerts.map((a) => (
              <article key={a.id} className="stack">
                {a.task_id ? (
                  <a href={"#/Tasks/" + a.task_id}>Task review update</a>
                ) : a.case_id ? (
                  <a href={"#/Reports/" + a.case_id}>Private request update</a>
                ) : (
                  <a href={"#/Messages/" + a.conversation_id}>
                    Message from {data.names.get(a.author) || "Former member"}
                  </a>
                )}
                <span>{new Date(a.created_at).toLocaleString()}</span>
                <div className="row wrap">
                  {!a.read_at && (
                    <Btn
                      onClick={() =>
                        run(() =>
                          client.markNotifications({ visible_ids: [a.id] }),
                        )
                      }
                    >
                      Mark read
                    </Btn>
                  )}
                  <Btn
                    onClick={() => run(() => client.dismissNotification(a.id))}
                  >
                    Dismiss
                  </Btn>
                </div>
              </article>
            ))}
          </div>
        </>
      ) : id ? (
        <Thread
          key={data.channel.id}
          anchor={anchor}
          data={data}
          refresh={refresh}
          warn={warn}
          older={older}
        />
      ) : (
        <>
          <h1>Messages</h1>
          <SavedItems
            rows={data.saved}
            channels={data.channels}
            refresh={refresh}
          />
          <div className="row wrap">
            <Field label="Direct message">
              <select
                value={recipient}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">Choose a colleague</option>
                {data.people
                  .filter((p) => p.id !== session.person_id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.display_name}
                    </option>
                  ))}
              </select>
            </Field>
            <Btn
              disabled={!recipient}
              onClick={() =>
                run(async () => {
                  const conversation = await client.getOrCreateDirect({
                    recipient_id: recipient,
                  });
                  location.hash = "#/Messages/" + conversation.id;
                })
              }
            >
              Open conversation
            </Btn>
          </div>
          <div className="connectedList">
            {data.channels.map((c) => (
              <a href={"#/Messages/" + c.id} key={c.id}>
                <strong>{c.name}</strong>
                <span>
                  {c.kind} · {c.unread} unread
                </span>
              </a>
            ))}
          </div>
        </>
      )}
    </>
  );
}
