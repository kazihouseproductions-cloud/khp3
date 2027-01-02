import { useEffect, useState } from "react";
import { Btn, Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { allPages } from "./client.mjs";
import { useCommand } from "./tasks";

const modes = {
  all: "All messages",
  mentions: "Mentions only",
  watched: "Watches and mentions",
  mute: "Mute alerts",
};

export function Watches({ channel, posts }) {
  const { client } = usePortalSession();
  const [open, expand] = useState(false);
  const [revision, bump] = useState(0);
  const [data, show] = useState(null);
  const [error, warn] = useState("");
  const [kind, choose] = useState("thread");
  const { submit, notice, blocked } = useCommand(() => bump((n) => n + 1));
  useEffect(() => {
    if (!open) return;
    const ac = new AbortController(),
      { signal } = ac;
    Promise.all([
      client.getSubscriptions({ conversation_id: channel.id }, { signal }),
      channel.project_id
        ? allPages(client.listConversations, { type: "project" }, signal)
        : [],
    ])
      .then(([result, rooms]) => {
        if (!signal.aborted) {
          show({ ...result, rooms });
          warn("");
        }
      })
      .catch((e) => {
        if (!signal.aborted) {
          show(null);
          warn(accessProblem(e));
        }
      });
    return () => ac.abort();
  }, [client, open, revision, channel.id, channel.project_id]);
  function save(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const body = {
      conversation_id: form.get("source") || channel.id,
      thread_id: form.get("thread") || null,
      phrase: form.get("phrase")?.trim() || null,
      destination_id: kind === "receive" ? channel.id : null,
    };
    const id = crypto.randomUUID();
    submit((o) => client.saveSubscription(id, body, o));
  }
  const roomName = (id) =>
    data.rooms.find((r) => r.id === id)?.name || "Project";
  const roots = posts.filter((p) => !p.thread_id && !p.retracted);
  return (
    <details className="stack" onToggle={(e) => expand(e.currentTarget.open)}>
      <summary>Watches and alerts</summary>
      {error && <p role="alert">{error}</p>}
      {notice}
      {data && (
        <fieldset className="stack" key={revision} disabled={blocked}>
          <p>Alert setting · {modes[data.setting.mode]}</p>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const mode = new FormData(e.currentTarget).get("mode");
              submit((o) =>
                client.saveAlertSettings(
                  {
                    conversation_id: channel.id,
                    base_version: data.setting.version,
                    mode,
                  },
                  o,
                ),
              );
            }}
          >
            <Field label="Message alerts">
              <select name="mode" defaultValue={data.setting.mode}>
                {Object.entries(modes).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <button className="btn">Save alert setting</button>
          </form>
          <p>Watches · {data.watches.length}</p>
          {data.watches.map((w) => (
            <div className="row wrap" key={w.id}>
              {w.thread_id ? (
                <a href={"#/Messages/" + w.conversation_id + "/" + w.thread_id}>
                  Watched thread
                </a>
              ) : (
                <span>
                  {w.destination_id
                    ? roomName(w.conversation_id) +
                      " → " +
                      roomName(w.destination_id) +
                      " · "
                    : ""}
                  {w.phrase || "All posts"}
                </span>
              )}
              <Btn
                onClick={() =>
                  submit((o) =>
                    client.removeSubscription(
                      w.id,
                      { base_version: w.version },
                      o,
                    ),
                  )
                }
              >
                Remove watch
              </Btn>
            </div>
          ))}
          <form className="stack" onSubmit={save}>
            <Field label="Watch type">
              <select value={kind} onChange={(e) => choose(e.target.value)}>
                <option value="thread">Replies in a thread</option>
                <option value="phrase">Matching phrase</option>
                {channel.project_id && (
                  <option value="receive">Receive from a project</option>
                )}
              </select>
            </Field>
            {kind === "thread" ? (
              <Field label="Thread to watch">
                <select required name="thread">
                  <option value="">Select a message</option>
                  {roots.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.text.slice(0, 80)}
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <>
                {kind === "receive" && (
                  <>
                    <Field label="Receive from">
                      <select name="source" required>
                        <option value="">Select project</option>
                        {data.rooms
                          .filter((r) => r.id !== channel.id)
                          .map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                      </select>
                    </Field>
                    <p>
                      Only you see new matches. The original posts stay in their
                      project.
                    </p>
                  </>
                )}
                <Field label="Match phrase">
                  <input
                    name="phrase"
                    required={kind === "phrase"}
                    maxLength={120}
                  />
                </Field>
              </>
            )}
            <button className="btn">Save watch</button>
          </form>
          {data.received.map((r) => (
            <a
              key={r.message_id}
              href={"#/Messages/" + r.conversation_id + "/" + r.message_id}
            >
              {roomName(r.conversation_id)} · {r.excerpt}
            </a>
          ))}
        </fieldset>
      )}
    </details>
  );
}
