import { useState } from "react";
import { Btn, Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { allPages } from "./client.mjs";
import { Checklist, Schedule } from "./task-detail";
import { TaskDrafts } from "./drafts";
import { useDeviceDraft } from "./device-drafts";
import { Assistant } from "./assistant";
import { Relationships } from "./relationships";
import { TaskReviews } from "./task-reviews";
import { Discussions } from "./discussions";

export function useCommand(onSaved) {
  const { client } = usePortalSession();
  const [failure, warn] = useState("");
  const [uncertain, pending] = useState(null);
  const [busy, working] = useState(false);
  async function submit(command, onConfirmed, commandId) {
    if (busy || uncertain) return;
    const requestId = commandId || crypto.randomUUID();
    working(true);
    warn("");
    try {
      onSaved(await command({ requestId }));
    } catch (e) {
      if (!e.status || e.status >= 500) pending({ requestId, onConfirmed });
      else warn(accessProblem(e));
    } finally {
      working(false);
    }
  }
  async function check() {
    working(true);
    try {
      const receipt = await client.getReceipt(uncertain.requestId);
      const saved = receipt.generation_id
        ? await client.getGeneration(receipt.generation_id)
        : receipt.batch_id
          ? await client.getBatch(receipt.batch_id)
          : receipt.export_id
            ? await client.getExport(receipt.export_id)
            : {
                id:
                  receipt.selection_id ||
                  receipt.task_id ||
                  receipt.document_id ||
                  receipt.group_id ||
                  receipt.plan_id ||
                  receipt.board_id,
                case_id: receipt.case_id,
              };
      await uncertain.onConfirmed?.();
      pending(null);
      onSaved(saved);
    } catch {
      warn(
        "The result is still unknown. Check again before submitting more changes.",
      );
    } finally {
      working(false);
    }
  }
  const notice = (
    <>
      {failure && <p role="alert">{failure}</p>}
      {uncertain && (
        <div className="row wrap" role="status">
          The save wasn’t confirmed.{" "}
          <Btn onClick={check} disabled={busy}>
            Check result
          </Btn>
        </div>
      )}
    </>
  );
  return { submit, notice, blocked: busy || !!uncertain };
}

function Capture({ space, people, manage, refresh }) {
  const { client, session } = usePortalSession();
  const [review, show] = useState(null);
  const [lines, write] = useState("");
  const [rows, edit] = useState([]);
  const [changed, dirty] = useState(false);
  const { submit, notice, blocked } = useCommand((result) => {
    if (result.state === "committed") {
      refresh();
      return;
    }
    show(result.state === "discarded" ? null : result);
    edit(result.rows.map((r) => r.row));
    dirty(false);
  });
  function preview(e) {
    e.preventDefault();
    const rows = lines
      .trim()
      .split(/\r?\n/)
      .map((title) => ({
        row_id: crypto.randomUUID(),
        title: title.trim(),
        owner_id: session.person_id,
      }));
    submit((opts) =>
      client.previewBatch(
        { kind: "task_capture", space_id: space, rows },
        opts,
      ),
    );
  }
  function change(index, fields) {
    edit(rows.map((row, i) => (i === index ? { ...row, ...fields } : row)));
    dirty(true);
  }
  return (
    <details>
      <summary>Add several tasks</summary>
      <fieldset disabled={blocked} className="stack">
        {!review ? (
          <form className="stack" onSubmit={preview}>
            <Field label="One task per line">
              <textarea
                value={lines}
                required
                maxLength={24000}
                onChange={(e) => write(e.target.value)}
              />
            </Field>
            <p>
              Review up to 100 rows. No tasks are created until you confirm.
            </p>
            <Btn
              type="submit"
              disabled={!lines.trim() || lines.trim().split("\n").length > 100}
            >
              Review tasks
            </Btn>
          </form>
        ) : (
          <>
            <strong>Review {rows.length} tasks</strong>
            {rows.map((row, index) => (
              <div key={row.row_id}>
                <div className="fields">
                  <Field label={"Task " + (index + 1)}>
                    <input
                      value={row.title}
                      onChange={(e) => change(index, { title: e.target.value })}
                      maxLength={1000}
                    />
                  </Field>
                  {manage && (
                    <Field label={"Owner " + (index + 1)}>
                      <select
                        value={row.owner_id || ""}
                        onChange={(e) =>
                          change(index, { owner_id: e.target.value || null })
                        }
                      >
                        <option value="">Unassigned</option>
                        {people.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.display_name}
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                </div>
                {review.rows[index].errors.map((code) => (
                  <p role="alert" key={code}>
                    {code === "invalid_title"
                      ? "Enter a title of 1 to 240 characters."
                      : code.replaceAll("_", " ")}
                  </p>
                ))}
              </div>
            ))}
            <div className="row wrap">
              <Btn
                onClick={() =>
                  submit((o) =>
                    client.discardBatch(
                      review.id,
                      { base_version: review.version },
                      o,
                    ),
                  )
                }
              >
                Discard review
              </Btn>
              <Btn
                onClick={() =>
                  submit((o) =>
                    client.correctBatch(
                      review.id,
                      { base_version: review.version, rows },
                      o,
                    ),
                  )
                }
              >
                Check rows
              </Btn>
              <Btn
                className="primary"
                disabled={!review.ready || changed}
                onClick={() =>
                  submit((o) =>
                    client.commitBatch(
                      review.id,
                      { base_version: review.version, digest: review.digest },
                      o,
                    ),
                  )
                }
              >
                Create reviewed tasks
              </Btn>
            </div>
          </>
        )}
      </fieldset>
      {notice}
    </details>
  );
}

export function Tasks({ space, tasks, people, manage, refresh }) {
  const { client, session } = usePortalSession();
  const { submit, notice, blocked } = useCommand((task) => {
    location.hash = "#/Tasks/" + task.id;
  });
  function create(e) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const body = {
      title: fields.get("title").trim(),
      owner_id: manage ? fields.get("owner") || null : session.person_id,
    };
    if (fields.get("due")) body.due_date = fields.get("due");
    submit((opts) => client.createTask(space, body, opts));
  }
  return (
    <>
      <form className="stack" onSubmit={create}>
        <fieldset className="stack" disabled={blocked}>
          <Field label="New task">
            <input name="title" maxLength={240} required />
          </Field>
          {manage && (
            <div className="fields">
              <Field label="Owner">
                <select name="owner" defaultValue={session.person_id}>
                  <option value="">Unassigned</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.display_name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Due date">
                <input type="date" name="due" />
              </Field>
            </div>
          )}
          <div>
            <button className="btn primary">Add task</button>
          </div>
        </fieldset>
      </form>
      {notice}
      <Capture
        space={space}
        people={people}
        manage={manage}
        refresh={refresh}
      />
      <TaskDrafts key={space} space={space} people={people} />
      {tasks.length ? (
        <div className="connectedList">
          {tasks.map((t) => (
            <a key={t.id} href={"#/Tasks/" + t.id}>
              <strong>{t.title}</strong>
              <span>
                {t.completed_at ? "Completed" : t.delivery || "Open"} ·{" "}
                {t.due_date || "No deadline"}
              </span>
            </a>
          ))}
        </div>
      ) : (
        <p>No tasks yet.</p>
      )}
    </>
  );
}

function Evidence({ task, chosen, select }) {
  const { client } = usePortalSession();
  const [files, show] = useState(null);
  const [file, pick] = useState("");
  const [versions, display] = useState([]);
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  async function read(id) {
    wait(true);
    warn("");
    select(null);
    pick(id);
    display([]);
    try {
      if (id)
        display(
          await allPages((q, o) => client.listFileVersions(id, q, o), {}),
        );
      else
        show(await allPages(client.listResources, { space_id: task.space_id }));
    } catch (e) {
      warn(accessProblem(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {!files ? (
        <Btn disabled={busy} onClick={() => read("")}>
          Attach a saved revision
        </Btn>
      ) : !files.length ? (
        <p>Upload a project file before attaching a revision.</p>
      ) : (
        <fieldset className="fields" disabled={busy}>
          <Field label="Project file">
            <select value={file} onChange={(e) => read(e.target.value)}>
              <option value="">Note only</option>
              {files.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </Field>
          {file && (
            <Field label="Saved revision">
              <select
                required
                value={chosen?.version_id || ""}
                onChange={(e) =>
                  select(
                    e.target.value
                      ? { file_id: file, version_id: e.target.value }
                      : null,
                  )
                }
              >
                <option value="">Choose a revision</option>
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    Version {v.number} · {v.byte_count} bytes
                  </option>
                ))}
              </select>
            </Field>
          )}
        </fieldset>
      )}
    </>
  );
}

export function TaskSheet({ task, refresh }) {
  const { client, session } = usePortalSession();
  const { submit, notice, blocked } = useCommand(refresh);
  const [values, set] = useState({
    title: task.title,
    brief: task.brief,
    priority: task.priority,
  });
  const [note, type] = useState("");
  const [evidence, attach] = useState(null);
  const [history, show] = useState(null);
  const [undo, reviewUndo] = useState(null);
  const [rounds, display] = useState(null);
  const [error, warn] = useState("");
  const changes = Object.fromEntries(
    Object.entries(values).filter(([key, v]) => task[key] !== v),
  );
  const dirty = Object.keys(changes).length > 0;
  const patch = { base_version: task.version, changes };
  const local = useDeviceDraft({
    kind: "task",
    id: task.id,
    enabled: task.can_edit,
    content: dirty ? patch : null,
    refresh,
    blocked,
  });
  const allowed = task.can_manage || task.owner_id === session.person_id;
  const expected = {
    base_version: task.version,
    owner_id: task.owner_id,
    due_date: task.due_date,
  };
  const props = (key) => ({
    value: values[key],
    onChange: (e) => set({ ...values, [key]: e.target.value }),
  });
  async function historyRows() {
    try {
      const [events, deliveries] = await Promise.all([
        allPages((q, o) => client.getTaskHistory(task.id, q, o), {}),
        allPages((q, o) => client.listDeliveries(task.id, q, o), {}),
      ]);
      show(events);
      display(deliveries);
    } catch (e) {
      warn(accessProblem(e));
    }
  }
  async function complete(options) {
    const children = await allPages(client.listTasks, { parent_id: task.id });
    return client.completeTask(
      task.id,
      {
        base_version: task.version,
        round_id: task.round_id,
        child_ids: children.map((c) => c.id),
      },
      options,
    );
  }
  return (
    <>
      <a href={task.project_id ? "#/Projects/" + task.project_id : "#/MyTasks"}>
        {task.project_id ? "Project" : "My tasks"}
      </a>
      <div className="connectedHead">
        <h1>{task.title}</h1>
        <span>Version {task.version}</span>
      </div>
      {task.project_id && <Assistant key={task.id} task={task} />}
      {task.source_message_id && (
        <a
          href={
            "#/Messages/" +
            task.source_conversation_id +
            "/" +
            task.source_message_id
          }
        >
          Open source message
        </a>
      )}
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (!navigator.onLine) {
            warn("Reconnect and review the task before submitting.");
            return;
          }
          submit(
            (options) =>
              local.submit(options.requestId, () =>
                client.editTask(task.id, patch, options),
              ),
            local.clear,
            local.commandId,
          );
        }}
      >
        <fieldset disabled={!task.can_edit || blocked} className="stack">
          <Field label="Title">
            <input {...props("title")} required maxLength={240} />
          </Field>
          <Field label="Brief">
            <textarea {...props("brief")} maxLength={8000} />
          </Field>
          <Field label="Priority">
            <select {...props("priority")}>
              {["low", "normal", "high", "urgent"].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </Field>
          {task.can_edit && (
            <div>
              <button disabled={!dirty} className="btn primary">
                Save changes
              </button>
            </div>
          )}
        </fieldset>
      </form>
      {notice}
      {local.view}
      <p>
        {task.completed_at ? "Completed" : task.delivery || "Open"} ·{" "}
        {task.due_date || "No deadline"}
      </p>
      <Schedule task={task} locked={dirty || blocked} submit={submit} />
      {task.project_id && <Discussions task={task} locked={dirty || blocked} />}
      {task.project_id && (
        <TaskReviews task={task} locked={dirty || blocked} submit={submit} />
      )}
      <Relationships
        task={task}
        submit={submit}
        locked={dirty || blocked}
        allowed={allowed}
        Picker={Evidence}
      />
      <Checklist task={task} locked={dirty || blocked} submit={submit} />
      {!task.completed_at && allowed && (
        <fieldset disabled={dirty || blocked} className="stack">
          {!task.project_id || task.delivery === "approved" ? (
            <Btn onClick={() => submit(complete)}>Complete task</Btn>
          ) : task.owner_id && task.due_date && task.delivery !== "pending" ? (
            <>
              <Field label="Delivery note">
                <input
                  value={note}
                  onChange={(e) => type(e.target.value)}
                  maxLength={4000}
                />
              </Field>
              <Evidence task={task} chosen={evidence} select={attach} />
              <Btn
                disabled={!note.trim() && !evidence}
                onClick={() =>
                  submit((opts) =>
                    client.submitDelivery(
                      task.id,
                      { ...expected, note, ...evidence },
                      opts,
                    ),
                  )
                }
              >
                Submit delivery
              </Btn>
            </>
          ) : null}
        </fieldset>
      )}
      <Btn onClick={historyRows}>View history and deliveries</Btn>
      {error && <p role="alert">{error}</p>}
      {rounds?.map((round) => (
        <div key={round.id} className="stack">
          <strong>
            Delivery {round.number} · {round.state}
            {round.self_approval ? " · Self-approved" : ""}
          </strong>
          <p>{round.note}</p>
          {round.file_id && (
            <a
              download
              href={
                "/api/v1/files/" +
                round.file_id +
                "/versions/" +
                round.version_id +
                "/content"
              }
            >
              {round.file_name} · Version {round.file_number}
            </a>
          )}
          <p>{round.feedback}</p>
          {round.state === "pending" &&
            task.can_manage &&
            task.round_id === round.id && (
              <fieldset disabled={blocked || dirty} className="stack">
                <Field label="Review feedback">
                  <input
                    value={note}
                    onChange={(e) => type(e.target.value)}
                    maxLength={4000}
                  />
                </Field>
                <div className="row wrap">
                  <Btn
                    disabled={!note.trim()}
                    onClick={() =>
                      submit((opts) =>
                        client.decideDelivery(
                          round.id,
                          {
                            ...expected,
                            file_id: round.file_id,
                            version_id: round.version_id,
                            decision: "return",
                            feedback: note,
                          },
                          opts,
                        ),
                      )
                    }
                  >
                    Request changes
                  </Btn>
                  <Btn
                    disabled={!task.can_approve}
                    onClick={() =>
                      submit((opts) =>
                        client.decideDelivery(
                          round.id,
                          {
                            ...expected,
                            file_id: round.file_id,
                            version_id: round.version_id,
                            decision: "approve",
                            feedback: note,
                          },
                          opts,
                        ),
                      )
                    }
                  >
                    Approve delivery
                  </Btn>
                </div>
              </fieldset>
            )}
        </div>
      ))}
      {history && (
        <div className="connectedList">
          {history.map((h) => (
            <div key={h.version}>
              <strong>
                Version {h.version} · {h.action}
              </strong>
              <span>{new Date(h.created_at).toLocaleString()}</span>
              {h.undo_request_id &&
                task.can_edit &&
                h.version === task.version &&
                (undo ? (
                  <section className="stack">
                    <h3>{undo.title}</h3>
                    {undo.effects.map((effect) => (
                      <p key={effect}>{effect}</p>
                    ))}
                    <div className="row wrap">
                      <button
                        disabled={dirty || blocked}
                        onClick={() =>
                          submit((opts) =>
                            client.confirmUndo(
                              undo.review_id,
                              { base_version: undo.base_version },
                              opts,
                            ),
                          )
                        }
                      >
                        Confirm undo
                      </button>
                      <button
                        disabled={blocked}
                        onClick={() => reviewUndo(null)}
                      >
                        Keep changes
                      </button>
                    </div>
                  </section>
                ) : (
                  <button
                    disabled={dirty || blocked}
                    onClick={async () => {
                      try {
                        reviewUndo(
                          await client.previewUndo({
                            kind: "task_fields",
                            task_id: task.id,
                            original_request_id: h.undo_request_id,
                            base_version: h.version,
                          }),
                        );
                      } catch (e) {
                        warn(accessProblem(e));
                      }
                    }}
                  >
                    Review undo
                  </button>
                ))}
              {[
                ...new Set([
                  ...Object.keys(h.prior),
                  ...Object.keys(h.accepted),
                ]),
              ].map((k) => (
                <p key={k}>
                  {k} · {String(h.prior[k] ?? "")} →{" "}
                  {String(h.accepted[k] ?? "")}
                </p>
              ))}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
