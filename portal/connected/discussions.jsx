import { useEffect, useState } from "react";
import { Btn, Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { allPages } from "./client.mjs";
import { useCommand } from "./tasks";

export function Discussions({ task, locked }) {
  const { client, session } = usePortalSession();
  const [open, expand] = useState(false);
  const [revision, bump] = useState(0);
  const [data, load] = useState(null);
  const [error, warn] = useState("");
  const [reply, quote] = useState(null);
  const [selection, review] = useState(null);
  const [text, write] = useState("");
  const { submit, blocked, notice } = useCommand(() => {
    write("");
    quote(null);
    review(null);
    bump((n) => n + 1);
  });
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function hydrate() {
      const [latest, people, rooms] = await Promise.all([
        client.getTask(task.id, { signal }),
        allPages(
          (q, o) => client.getProjectPeople(task.project_id, q, o),
          {},
          signal,
        ),
        allPages(
          client.listConversations,
          { project_id: task.project_id },
          signal,
        ),
      ]);
      const groups = [];
      for (const id of latest.discussion_ids) {
        groups.push(
          await allPages((q, o) => client.getDiscussion(id, q, o), {}, signal),
        );
      }
      if (!signal.aborted) {
        load({
          names: new Map(people.map((p) => [p.id, p.display_name])),
          channel: rooms[0],
          groups,
          version: latest.version,
        });
        warn("");
      }
    }
    hydrate().catch((e) => {
      if (!signal.aborted) {
        load(null);
        warn(accessProblem(e));
      }
    });
    return () => controller.abort();
  }, [open, client, task.id, task.project_id, revision]);
  const channel = data?.channel;
  const audience = channel?.audience;
  const labels = audience?.map((p) => data.names.get(p) || "Member").join(", ");
  const stale = data && data.version !== task.version;
  function add(e) {
    e.preventDefault();
    if (reply)
      submit((o) =>
        client.addComment(
          reply.discussion_id,
          { reply_to: reply.id, text, audience },
          o,
        ),
      );
    else
      submit((o) =>
        client.startDiscussion(
          {
            kind: "task",
            task_id: task.id,
            task_version: task.version,
            text,
            audience,
          },
          o,
        ),
      );
  }
  function publish() {
    submit((o) =>
      client.publishComment(
        selection.id,
        {
          conversation_id: channel.id,
          task_version: task.version,
          audience,
          base_version: selection.version,
        },
        o,
      ),
    );
  }
  return (
    <details className="stack" onToggle={(e) => expand(e.currentTarget.open)}>
      <summary>Task discussion</summary>
      {error && <p role="alert">{error}</p>}
      {notice}
      {stale && <p role="alert">Refresh the changed task before commenting.</p>}
      {channel && (
        <fieldset className="stack" disabled={locked || blocked || !!stale}>
          <p>
            Task comments stay here until shared. Current participants ·{" "}
            {labels}
          </p>
          {data.groups.map((group) => (
            <section className="connectedList" key={group[0]?.discussion_id}>
              {group.map((c) => (
                <article key={c.id} className="stack">
                  <strong>
                    {data.names.get(c.author) || "Former member"} · Task v
                    {c.source_version}
                    {c.resolved_by ? " · Resolved" : ""}
                  </strong>
                  {c.reply_to && (
                    <blockquote>
                      {group.find((x) => x.id === c.reply_to)?.text ||
                        "Removed"}
                    </blockquote>
                  )}
                  <p className="messageBody">{c.text || "Message withdrawn"}</p>
                  {c.message_id && !c.withdrawn && (
                    <a
                      href={
                        "#/Messages/" + c.conversation_id + "/" + c.message_id
                      }
                    >
                      View project post
                    </a>
                  )}
                  {!c.withdrawn && !selection && (
                    <div className="row wrap">
                      <Btn onClick={() => quote(c)}>Reply here</Btn>
                      {!text &&
                        (c.author === session.person_id || task.can_manage) && (
                          <Btn
                            onClick={() =>
                              submit((o) =>
                                client.resolveComment(
                                  c.id,
                                  {
                                    base_version: c.version,
                                    resolved: !c.resolved_by,
                                  },
                                  o,
                                ),
                              )
                            }
                          >
                            {c.resolved_by
                              ? "Reopen comment"
                              : "Resolve comment"}
                          </Btn>
                        )}
                      {!text &&
                        !c.message_id &&
                        c.author === session.person_id &&
                        task.version === c.source_version && (
                          <Btn onClick={() => review(c)}>Review sharing</Btn>
                        )}
                    </div>
                  )}
                </article>
              ))}
            </section>
          ))}
          {selection ? (
            <section className="stack">
              <strong>Share only this comment in {channel.name}</strong>
              <p>{selection.text}</p>
              <p>Recipients · {labels}</p>
              <div className="row wrap">
                <Btn onClick={publish}>Share in project messages</Btn>
                <Btn onClick={() => review(null)}>Keep on task</Btn>
              </div>
            </section>
          ) : (
            <form onSubmit={add} className="stack">
              {reply && (
                <>
                  <blockquote>{reply.text}</blockquote>
                  <Btn onClick={() => quote(null)}>Cancel reply</Btn>
                </>
              )}
              <Field label="Task comment">
                <textarea
                  required
                  value={text}
                  onChange={(e) => write(e.target.value)}
                  maxLength={8000}
                />
              </Field>
              <button className="btn" disabled={!text.trim()}>
                {reply ? "Save reply on task" : "Save comment on task"}
              </button>
            </form>
          )}
        </fieldset>
      )}
    </details>
  );
}
