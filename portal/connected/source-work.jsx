import { useState, useEffect } from "react";
import { Field, Btn } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { allPages } from "./client.mjs";
import { useCommand } from "./tasks";

export function SourceWork({ doc, source, taskTitle, feedback, existingOnly=false, expanded=false, onChange }) {
  const { client, session } = usePortalSession();
  const [data, set] = useState(null),
    [error, warn] = useState(""),
    [review, show] = useState(null);
  const [open, expand] = useState(expanded),
    [version, bump] = useState(0),
    [busy, wait] = useState(false);
  const { submit, notice, blocked } = useCommand(() => {
    show(null);
    onChange?.();
    bump((v) => v + 1);
  });
  const disabled = busy || blocked || !!review;
  useEffect(() => {
    if (!open) return;
    const ac = new AbortController(),
      signal = ac.signal;
    warn("");
    set(null);
    Promise.all([
      allPages(
        client.listSourceWork.bind(null, doc.id),
        { source_id: source.id },
        signal,
      ),
      doc.can_edit
        ? allPages(client.listTasks, { project_id: doc.project_id }, signal)
        : [],
      doc.can_edit && doc.can_schedule
        ? allPages(
            client.getProjectPeople.bind(null, doc.project_id),
            {},
            signal,
          )
        : [],
    ])
      .then(([links, tasks, people]) => {
        if (!signal.aborted)
          set({ links, tasks: tasks.filter((t) => t.can_edit), people });
      })
      .catch((e) => {
        if (!signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [open, client, doc, source, version]);
  async function preview(change) {
    warn("");
    wait(true);
    try {
      show(
        await client.previewSourceWork(doc.id, {
          document_id: doc.id,
          base_version: doc.version,
          source_id: source.id,
          revision_id: source.revision_id,
          ...(feedback && ["create","link"].includes(change.intent) && {feedback_id:feedback.id,feedback_version:feedback.version}),
          change,
        }),
      );
    } catch (e) {
      warn(accessProblem(e));
    } finally {
      wait(false);
    }
  }
  function modify(row, intent) {
    preview({
      intent,
      task_id: row.task_id,
      task_version: row.task_version,
      link_id: row.id,
      link_version: row.version,
    });
  }
  function propose(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const task = data.tasks.find((t) => t.id === form.get("task"));
    if(existingOnly && !task){warn("Choose an available project task.");return;}
    const relation = form.get("relation");
    if (task)
      preview({
        intent: "link",
        task_id: task.id,
        task_version: task.version,
        relation,
      });
    else
      preview({
        intent: "create",
        title: form.get("title").trim() || null,
        relation,
        owner_id: doc.can_schedule
          ? form.get("owner") || null
          : session.person_id,
      });
  }
  return (
    <details open={open} onToggle={(e) => expand(e.currentTarget.open)}>
      <summary>Work from this source</summary>
      {error && <p role="alert">{error}</p>}
      {notice}
      {data && (
        <>
          {data.links.map((row) => (
            <section className="stack" key={row.id}>
              <a href={expanded ? "#/Projects/" + doc.project_id + "/Task/" + row.task_id : "#/Tasks/" + row.task_id}>{row.title}</a>
              <strong>
                {row.relation === "primary"
                  ? "Synchronized task"
                  : "Related task"}
              </strong>
              {row.relation === "primary" && row.protected.length > 0 && (
                <small>Preserved fields · {row.protected.join(", ")}</small>
              )}
              {row.can_change && (
                <div className="row wrap">
                  {row.relation === "primary" && (
                    <Btn
                      disabled={disabled}
                      onClick={() => modify(row, "sync")}
                    >
                      Review sync
                    </Btn>
                  )}
                  <Btn
                    disabled={disabled}
                    onClick={() => modify(row, "unlink")}
                  >
                    Review unlink
                  </Btn>
                </div>
              )}
            </section>
          ))}
          {!data.links.length && <p>No linked work.</p>}
          {doc.can_edit && (!feedback || !data.links.some(link=>link.feedback_id===feedback.id)) && (
            <form onSubmit={propose} hidden={!!review}>
              <fieldset className="stack" disabled={disabled}>
                <Field label="Work relation">
                  <select aria-label="Work relation" name="relation">
                    {!data.links.some((l) => l.relation === "primary") && (
                      <option value="primary">
                        Primary · allow reviewed sync
                      </option>
                    )}
                    <option value="related">Related only</option>
                  </select>
                </Field>
                <Field label="Project task">
                  <select name="task" aria-label="Project task" required={existingOnly}>
                    <option value="">{existingOnly?"Choose a task":"Create a task"}</option>
                    {data.tasks
                      .filter(
                        (task) =>
                          !data.links.some((l) => l.task_id === task.id),
                      )
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title}
                        </option>
                      ))}
                  </select>
                </Field>
                {!existingOnly && <Field label="New task title">
                  <input
                    name="title"
                    defaultValue={taskTitle}
                    maxLength={240}
                    placeholder={
                      source.label.slice(0, 100) || "Use source name"
                    }
                  />
                </Field>}
                {!existingOnly && doc.can_schedule && (
                  <Field label="New task owner">
                    <select
                      aria-label="New task owner"
                      name="owner"
                      defaultValue={feedback?.owner||session.person_id}
                    >
                      <option value="">Unassigned</option>
                      {data.people.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.display_name}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
                <button type="submit">Review work link</button>
              </fieldset>
            </form>
          )}
          {review && (
            <section className="stack">
              <h3>{review.title}</h3>
              <ul>
                {review.effects.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
              <div className="row wrap">
                <Btn disabled={blocked} onClick={() => show(null)}>
                  Back to links
                </Btn>
                <Btn
                  disabled={blocked}
                  onClick={() =>
                    submit((opts) =>
                      client.commitSourceWork(
                        review.review_id,
                        { base_version: review.base_version },
                        opts,
                      ),
                    )
                  }
                >
                  Confirm work link
                </Btn>
              </div>
            </section>
          )}
        </>
      )}
    </details>
  );
}
