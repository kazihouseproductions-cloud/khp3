import { useState } from "react";
import { Btn, Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { useCommand } from "./tasks";

export function PublishedBrief({ project, brief, refresh, expanded }) {
  const { client } = usePortalSession();
  const { submit, notice, blocked } = useCommand(refresh);
  const [view, show] = useState(brief);
  const [error, warn] = useState("");
  const [loading, wait] = useState(false);
  async function fetchBrief(version) {
    wait(true);
    warn("");
    try {
      show(await client.getBrief(project.id, { version: String(version) }));
    } catch (e) {
      warn(accessProblem(e));
    } finally {
      wait(false);
    }
  }
  return (
    <details open={expanded}>
      <summary>Project brief{brief ? " · v" + brief.version : ""}</summary>
      <div className="stack">
        {view ? (
          <>
            <div className="row wrap">
              <strong>Version {view.version}</strong>
              <span>{new Date(view.published_at).toLocaleString()}</span>
              <Btn
                disabled={loading || view.version === "1"}
                onClick={() => fetchBrief(Number(view.version) - 1)}
              >
                Previous brief
              </Btn>
              <Btn
                disabled={loading || view.version === brief.version}
                onClick={() => fetchBrief(Number(view.version) + 1)}
              >
                Next brief
              </Btn>
            </div>
            <p style={{ whiteSpace: "pre-wrap" }}>{view.text}</p>
          </>
        ) : (
          <p>No brief published.</p>
        )}
        {error && <p role="alert">{error}</p>}
        {project.can_create_child &&
        (!view || view.version === brief.version) ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const text = e.currentTarget.elements.copy.value.trim();
              if (text)
                submit((options) =>
                  client.publishBrief(
                    project.id,
                    { text, base_version: brief?.version ?? null },
                    options,
                  ),
                );
            }}
          >
            <fieldset className="stack" disabled={blocked || loading}>
              <Field label="Brief text">
                <textarea
                  name="copy"
                  rows={5}
                  required
                  maxLength={30000}
                  defaultValue={brief?.text || ""}
                />
              </Field>
              <div>
                <Btn type="submit" className="primary">
                  Publish brief
                </Btn>
              </div>
            </fieldset>
          </form>
        ) : null}
        {notice}
      </div>
    </details>
  );
}

function PhaseEditor({ board, project, refresh }) {
  const { client } = usePortalSession();
  const { submit, notice, blocked } = useCommand(refresh);
  const [phases, change] = useState(() =>
    board.phases.map((p) => ({ ...p, key: p.id })),
  );
  const [destinations, choose] = useState({});
  const [review, show] = useState(null);
  const removed = board.phases.filter(
    (p) => !phases.some((item) => item.id === p.id),
  );
  function edit(item, fields) {
    change(phases.map((p) => (p === item ? { ...p, ...fields } : p)));
  }
  function shift(index, offset) {
    const copy = [...phases];
    const [item] = copy.splice(index, 1);
    copy.splice(index + offset, 0, item);
    change(copy);
  }
  const compatible = (src) => phases.filter((p) => p.finish === src.finish);
  const valid =
    phases.length >= 2 &&
    phases.some((p) => p.finish) &&
    phases.every((p) => p.label.trim()) &&
    removed.every(
      (src) =>
        !src.tasks ||
        compatible(src).some((p) => p.key === destinations[src.id]),
    );
  function prepare(e) {
    e.preventDefault();
    if (valid)
      show({
        base_version: board.version,
        occupancy: board.occupancy,
        phases: phases.map(({ id, label, color, finish }) => ({
          id,
          label,
          color,
          finish,
        })),
        remap: removed
          .filter((p) => p.tasks)
          .map((p) => ({
            source: p.id,
            destination_index: phases.findIndex(
              (dest) => dest.key === destinations[p.id],
            ),
          })),
      });
  }
  if (review)
    return (
      <div className="stack">
        <strong>Review board changes</strong>
        <ol>
          {phases.map((p) => (
            <li key={p.key}>
              {p.label}
              {p.finish ? " · Completion" : ""}
            </li>
          ))}
        </ol>
        {removed.map((p) => (
          <p key={p.id}>
            Remove {p.label}
            {p.tasks
              ? " · " +
                p.tasks +
                " tasks to " +
                phases.find((item) => item.key === destinations[p.id]).label
              : ""}
          </p>
        ))}
        <div className="row wrap">
          <Btn
            className="primary"
            disabled={blocked}
            onClick={() =>
              submit((options) =>
                client.saveWorkflow(project.id, review, options),
              )
            }
          >
            Save phases
          </Btn>
          <Btn disabled={blocked} onClick={() => show(null)}>
            Back to phases
          </Btn>
        </div>
        {notice}
      </div>
    );
  return (
    <details>
      <summary>Edit phases</summary>
      <form onSubmit={prepare}>
        <fieldset disabled={blocked} className="stack">
          {phases.map((item, i) => (
            <div key={item.key} className="connectedPhaseRow">
              <Field label={"Phase " + (i + 1)}>
                <input
                  required
                  maxLength={120}
                  value={item.label}
                  onChange={(e) => edit(item, { label: e.target.value })}
                />
              </Field>
              <input
                type="color"
                aria-label={"Color for phase " + (i + 1)}
                value={item.color}
                onChange={(e) => edit(item, { color: e.target.value })}
              />
              <span>{item.tasks} tasks</span>
              <label className="connectedFlag">
                <input
                  type="radio"
                  name="finish"
                  checked={item.finish}
                  disabled={
                    !!item.tasks || phases.some((p) => p.finish && p.tasks)
                  }
                  onChange={() =>
                    change(phases.map((p) => ({ ...p, finish: item === p })))
                  }
                />
                Completion
              </label>
              <div className="row wrap">
                <Btn disabled={!i} onClick={() => shift(i, -1)}>
                  Earlier
                </Btn>
                <Btn
                  disabled={i === phases.length - 1}
                  onClick={() => shift(i, 1)}
                >
                  Later
                </Btn>
                <Btn
                  disabled={phases.length <= 2}
                  onClick={() => change(phases.filter((p) => p !== item))}
                >
                  Remove
                </Btn>
              </div>
            </div>
          ))}
          {removed
            .filter((p) => p.tasks)
            .map((p) => (
              <Field
                key={p.id}
                label={"Move " + p.tasks + " tasks from " + p.label + " to"}
              >
                <select
                  required
                  value={destinations[p.id] || ""}
                  onChange={(e) =>
                    choose({ ...destinations, [p.id]: e.target.value })
                  }
                >
                  <option value="">Choose a compatible phase</option>
                  {compatible(p).map((dest) => (
                    <option value={dest.key} key={dest.key}>
                      {dest.label}
                    </option>
                  ))}
                </select>
              </Field>
            ))}
          <p>
            Keep one completion phase. Move tasks only between phases with the
            same completion status.
          </p>
          <div className="row wrap">
            <Btn
              disabled={phases.length >= 64}
              onClick={() =>
                change([
                  ...phases,
                  {
                    key: crypto.randomUUID(),
                    id: null,
                    label: "",
                    tasks: 0,
                    color: "#567491",
                    finish: false,
                  },
                ])
              }
            >
              Add phase
            </Btn>
            <Btn type="submit" className="primary" disabled={!valid}>
              Review phases
            </Btn>
            <Btn
              onClick={() => {
                change(board.phases.map((p) => ({ ...p, key: p.id })));
                choose({});
              }}
            >
              Reset phases
            </Btn>
          </div>
        </fieldset>
      </form>
    </details>
  );
}

export function ProjectBoard({ board, project, tasks, refresh }) {
  const { client } = usePortalSession();
  const { submit, notice, blocked } = useCommand(refresh);
  return (
    <details>
      <summary>Taskboard</summary>
      <div className="stack">
        <div className="connectedBoard">
          {board.phases.map((p) => (
            <section key={p.id} style={{ borderColor: p.color }}>
              <h3>
                {p.label} · {p.tasks}
              </h3>
              {tasks
                .filter((t) => t.phase_id === p.id)
                .map((t) => (
                  <div key={t.id} className="stack">
                    <a href={"#/Tasks/" + t.id}>{t.title}</a>
                    {t.can_manage && !t.completed_at && (
                      <select
                        aria-label={"Move " + t.title}
                        value={p.id}
                        disabled={blocked}
                        onChange={(e) => {
                          const phase_id = e.target.value;
                          submit((options) =>
                            client.moveTask(
                              t.id,
                              {
                                phase_id,
                                workflow_version: board.version,
                                base_version: t.version,
                              },
                              options,
                            ),
                          );
                        }}
                      >
                        {board.phases
                          .filter((item) => !item.finish)
                          .map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.label}
                            </option>
                          ))}
                      </select>
                    )}
                  </div>
                ))}
            </section>
          ))}
        </div>
        {notice}
        <p>Open a task to submit a delivery, review it or mark it complete.</p>
        {project.can_create_child && (
          <PhaseEditor board={board} project={project} refresh={refresh} />
        )}
      </div>
    </details>
  );
}
