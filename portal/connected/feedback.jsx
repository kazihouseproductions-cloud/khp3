import { useEffect, useState } from "react";
import { usePortalSession, accessProblem } from "../session-ui";
import { Field } from "../form-controls";
import { useCommand } from "./tasks";
import { allPages } from "./client.mjs";

const modes = {
  hour: "One hour after publication",
  manual: "Manual",
  immediate: "Immediately",
};

function Draft({ doc, checkpoint, frame, clear, reload }) {
  const { client } = usePortalSession();
  const { submit, notice, blocked } = useCommand(() => {
    clear();
    reload();
  });
  const active = checkpoint.content.clips.filter((c) => {
    const t = c.takes.find((t) => t.id === c.active);
    return (
      c.visible && t && c.start <= frame && frame < c.start + t.end - t.first
    );
  });
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const values = new FormData(e.currentTarget),
          clip = active.find((c) => c.id === values.get("clip"));
        submit((opts) =>
          client.createFeedback(
            doc.id,
            {
              revision_id: checkpoint.id,
              first: frame,
              end: Number(values.get("end")) + 1,
              category: values.get("category"),
              body: values.get("body"),
              clip_id: clip?.id || null,
              take_id: clip?.active || null,
            },
            opts,
          ),
        );
      }}
    >
      <h3>
        Review frame {frame} · Revision {checkpoint.number}
      </h3>
      <Field label="Review target">
        <select name="clip">
          <option value="">Whole composition</option>
          {active.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label} · Track {c.track + 1} · Take {c.active.slice(0, 8)}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Last included frame">
        <input
          type="number"
          name="end"
          min={frame}
          defaultValue={frame}
          required
        />
      </Field>
      <Field label="Feedback category">
        <select name="category">
          <option value="note">Note</option>
          <option value="correction">Correction</option>
          <option value="question">Question</option>
        </select>
      </Field>
      <Field label="Frame feedback">
        <textarea name="body" maxLength={4000} required />
      </Field>
      <div className="row wrap">
        <button type="submit" disabled={blocked}>
          Save private feedback
        </button>
        <button type="button" onClick={clear}>
          Discard text
        </button>
      </div>
      {notice}
    </form>
  );
}

function Item({ note, rights, channel, reload }) {
  const { client, session } = usePortalSession();
  const [job, set] = useState(null),
    [intent, choose] = useState("note"),
    [problem, warn] = useState("");
  const { submit, notice, blocked } = useCommand(reload);
  const own = note.author === session.person_id;
  const base_version = note.version;
  useEffect(() => {
    if (!own) return;
    const ac = new AbortController();
    client
      .getDispatch(note.id, { signal: ac.signal })
      .then((j) => {
        if (!ac.signal.aborted) set(j);
      })
      .catch((e) => {
        if (!ac.signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client, note, own]);
  const pending = ["pending", "manual"].includes(job?.state);
  const decision = { base_version, job_id: job?.job_id };
  const name = (id) =>
    rights.members.find((p) => p.id === id)?.name || "Former reviewer";
  return (
    <section className="stack">
      <h3>
        {note.category} · {note.first}–{note.end - 1} · {name(note.author)}
      </h3>
      <span>
        {note.published_at ? "Published" : "Private draft"} ·{" "}
        {note.clip_id
          ? "Source frame " +
            note.source_first +
            " · Take " +
            note.take_id.slice(0, 8)
          : "Whole composition"}
      </span>
      <p>{note.body}</p>
      {problem && <p role="alert">{problem}</p>}
      {own && rights.comment && (
        <details>
          <summary>Edit feedback</summary>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const body = new FormData(e.currentTarget).get("text");
              submit((opts) =>
                client.editFeedback(
                  note.id,
                  { base_version, body, category: note.category },
                  opts,
                ),
              );
            }}
          >
            <Field label="Revised feedback">
              <textarea
                name="text"
                maxLength={4000}
                required
                defaultValue={note.body}
              />
            </Field>
            <button disabled={blocked} type="submit">
              Save feedback edit
            </button>
          </form>
        </details>
      )}
      {own && rights.comment && !note.published_at && (
        <details>
          <summary>Review publication</summary>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const assignee =
                intent === "task"
                  ? new FormData(e.currentTarget).get("assignee") || null
                  : null;
              submit((opts) =>
                client.publishFeedback(
                  note.id,
                  {
                    base_version,
                    intent,
                    mode: rights.dispatch.mode,
                    audience: rights.members.map((p) => p.id),
                    assignee,
                    conversation_id: intent === "message" ? channel.id : null,
                  },
                  opts,
                ),
              );
            }}
          >
            <p>
              Visible on publication to{" "}
              {rights.members.map((p) => p.name).join(", ")}
            </p>
            <Field label="Delivery">
              <select
                aria-label="Delivery"
                value={intent}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="note">Publish here only</option>
                {note.category === "correction" && rights.project_delivery && (
                  <option value="task">Create a project correction task</option>
                )}
                {rights.share && rights.project_delivery && channel && (
                  <option value="message">Send to project messages</option>
                )}
              </select>
            </Field>
            {intent === "task" && (
              <Field label="Correction owner">
                <select name="assignee" defaultValue={session.person_id}>
                  {rights.assign && <option value="">Unassigned</option>}
                  {rights.members
                    .filter((m) => rights.assign || m.id === session.person_id)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </Field>
            )}
            {intent !== "note" && (
              <p>
                {modes[rights.dispatch.mode]} · The project will receive the
                feedback text.
              </p>
            )}
            <button type="submit" disabled={blocked}>
              Publish feedback
            </button>
          </form>
        </details>
      )}
      {job?.job_id && (
        <>
          <p>
            {job.intent} · {job.state}
            {job.due &&
              job.state === "pending" &&
              " · " + new Date(job.due).toLocaleString()}
          </p>
          {job.task_id && (
            <a href={"#/Tasks/" + job.task_id}>Open correction task</a>
          )}
          {job.message_id && (
            <a
              href={"#/Messages/" + job.conversation_id + "/" + job.message_id}
            >
              Open shared feedback
            </a>
          )}
          {pending && (
            <div className="row wrap">
              {rights.comment && (
                <button
                  disabled={blocked}
                  onClick={() =>
                    submit((opts) =>
                      client.dispatchFeedback(note.id, decision, opts),
                    )
                  }
                >
                  Dispatch now
                </button>
              )}
              <button
                disabled={blocked}
                onClick={() =>
                  submit((opts) =>
                    client.cancelDispatch(note.id, decision, opts),
                  )
                }
              >
                Cancel delivery
              </button>
            </div>
          )}
        </>
      )}
      {note.replies.map((r) => (
        <p key={r.id}>
          {name(r.author)} · {r.body}
        </p>
      ))}
      {note.published_at && rights.comment && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const body = new FormData(e.currentTarget).get("reply");
            submit((opts) =>
              client.replyFeedback(note.id, { base_version, body }, opts),
            );
          }}
        >
          <Field label="Feedback reply">
            <textarea name="reply" required maxLength={4000} />
          </Field>
          <button type="submit" disabled={blocked}>
            Reply to feedback
          </button>
        </form>
      )}
      {notice}
    </section>
  );
}

export function Feedback({ doc, checkpoint, frame, clear }) {
  const { client } = usePortalSession();
  const [version, tick] = useState(0),
    [data, show] = useState(null),
    [error, warn] = useState("");
  const reload = () => tick((v) => v + 1);
  const { submit, notice, blocked } = useCommand(reload);
  useEffect(() => {
    const ac = new AbortController(),
      signal = ac.signal;
    warn("");
    show(null);
    Promise.all([
      client.getDocument(doc.id, { signal }),
      allPages(
        client.listFeedback.bind(null, doc.id),
        { revision_id: checkpoint.id },
        signal,
      ),
      doc.review.share
        ? allPages(
            client.listConversations,
            { project_id: doc.project_id },
            signal,
          )
        : [],
    ])
      .then(([record, notes, [channel]]) => {
        if (!signal.aborted && record.review)
          show({ rights: record.review, notes, channel });
      })
      .catch((e) => {
        if (!signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client, doc, checkpoint, version]);
  const rights = data?.rights;
  return (
    <>
      {frame !== null && (
        <Draft
          key={frame}
          doc={doc}
          checkpoint={checkpoint}
          frame={frame}
          clear={clear}
          reload={reload}
        />
      )}
      <details open={frame !== null || version > 0}>
        <summary>Frame feedback · Revision {checkpoint.number}</summary>
        {error && <p role="alert">{error}</p>}
        {data && (
          <>
            {rights.comment && (
              <>
                <p>
                  Pause the saved preview to pin a private note to a displayed
                  frame.
                </p>
                <form
                  className="stack"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const mode = new FormData(e.currentTarget).get("mode");
                    submit((opts) =>
                      client.setDispatchPolicy(
                        doc.id,
                        { base_version: rights.dispatch.version, mode },
                        opts,
                      ),
                    );
                  }}
                >
                  <Field label="My delivery timing">
                    <select name="mode" defaultValue={rights.dispatch.mode}>
                      {Object.entries(modes).map(([key, value]) => (
                        <option key={key} value={key}>
                          {value}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <button type="submit" disabled={blocked}>
                    Save timing preference
                  </button>
                </form>
                {notice}
              </>
            )}
            {data.notes.map((note) => (
              <Item
                key={note.id}
                note={note}
                rights={rights}
                channel={data.channel}
                reload={reload}
              />
            ))}
            {!data.notes.length && <p>No feedback for this revision.</p>}
          </>
        )}
        <button onClick={reload}>Refresh feedback</button>
      </details>
    </>
  );
}
