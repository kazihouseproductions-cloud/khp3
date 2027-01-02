import { useEffect, useState } from "react";
import { Field, Btn } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { allPages } from "./client.mjs";

const revision = ({ id, version }) => ({ id, version });

export function Relationships({ task, submit, locked, allowed, Picker }) {
  const { client, session } = usePortalSession();
  const [open, expand] = useState(false);
  const [rows, load] = useState(null);
  const [error, warn] = useState("");
  const [parent, move] = useState(task.parent_id || "");
  const [before, precede] = useState(task.predecessor_ids);
  const [reason, explain] = useState("");
  const [chosen, select] = useState(null);
  const edit =
    task.can_edit && !["pending", "approved"].includes(task.delivery);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const { signal } = controller;
    allPages(client.listTasks, { space_id: task.space_id }, signal)
      .then((result) => {
        if (!signal.aborted) {
          load(result);
          warn("");
        }
      })
      .catch((e) => {
        if (!signal.aborted) warn(accessProblem(e));
      });
    return () => controller.abort();
  }, [open, client, task.space_id]);
  const candidates = rows?.filter((row) => row.id !== task.id) || [];
  const nodes = new Map(candidates.map((item) => [item.id, item]));
  const required = new Set(
    [...before, ...task.predecessor_ids, task.parent_id, parent].filter(
      Boolean,
    ),
  );
  const expected = candidates.filter((r) => required.has(r.id)).map(revision);
  const ancestors = [];
  let missing = false;
  const seen = new Set([task.id]);
  for (let id = task.parent_id; id;) {
    const current = nodes.get(id);
    if (!current || seen.has(id)) {
      missing = true;
      break;
    }
    seen.add(id);
    if (current.completed_at) ancestors.push(current);
    id = current.parent_id;
  }
  const base_version = task.version;
  const saveLinks = () =>
    submit((opts) =>
      client.setTaskLinks(
        task.id,
        {
          base_version,
          parent_id: parent || null,
          predecessor_ids: before,
          expected,
        },
        opts,
      ),
    );
  const pin = (items) =>
    submit((opts) =>
      client.setTaskReferences(
        task.id,
        {
          base_version,
          files: items.map(({ file_id, version_id }) => ({
            file_id,
            version_id,
          })),
        },
        opts,
      ),
    );
  return (
    <details onToggle={(event) => expand(event.currentTarget.open)}>
      <summary>
        {task.completed_at && allowed
          ? "Relationships and reopening"
          : "Task relationships"}
      </summary>
      {error && <p role="alert">{error}</p>}
      {!rows && !error && <p role="status">Loading related tasks…</p>}
      {rows && (
        <fieldset className="stack" disabled={locked}>
          {[task.parent_id, ...task.predecessor_ids]
            .filter(Boolean)
            .map((id) => {
              const row = nodes.get(id);
              return row ? (
                <a key={id} href={"#/Tasks/" + id}>
                  {id === task.parent_id ? "Parent" : "Predecessor"} ·{" "}
                  {row.title}
                </a>
              ) : (
                <span key={id}>Related task unavailable</span>
              );
            })}
          {edit && (
            <>
              <Field label="Parent task">
                <select value={parent} onChange={(e) => move(e.target.value)}>
                  <option value="">No parent</option>
                  {candidates
                    .filter(
                      (p) =>
                        p.id === task.parent_id ||
                        (p.can_edit &&
                          !["approved", "pending"].includes(p.delivery)),
                    )
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Add predecessor">
                <select
                  value=""
                  onChange={(e) => precede([...before, e.target.value])}
                >
                  <option value="" disabled>
                    Choose another task
                  </option>
                  {candidates
                    .filter((p) => !before.includes(p.id) && p.id !== parent)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                </select>
              </Field>
              {before.map((key) => (
                <Btn
                  key={key}
                  onClick={() => precede(before.filter((id) => id !== key))}
                >
                  Remove predecessor · {nodes.get(key)?.title || "Unavailable"}
                </Btn>
              ))}
              <Btn
                disabled={expected.length !== required.size}
                onClick={saveLinks}
              >
                Save task links
              </Btn>
            </>
          )}
          {task.completed_at && allowed && (
            <>
              <p>
                Reopen this task
                {ancestors.length ? " and the completed parents below" : ""}.
                Project work requires a new delivery and approval.
              </p>
              {ancestors.map((node) => (
                <strong key={node.id}>
                  {node.title} · v{node.version}
                </strong>
              ))}
              {missing && <p role="alert">Refresh to review every parent.</p>}
              <Field label="Reason for reopening">
                <input
                  value={reason}
                  onChange={(e) => explain(e.target.value)}
                  maxLength={500}
                />
              </Field>
              <Btn
                disabled={
                  !reason.trim() ||
                  missing ||
                  ancestors.some(
                    (n) => !n.can_manage && n.owner_id !== session.person_id,
                  )
                }
                onClick={() =>
                  submit((o) =>
                    client.reopenTask(
                      task.id,
                      {
                        base_version,
                        reason,
                        ancestors: ancestors.map(revision),
                      },
                      o,
                    ),
                  )
                }
              >
                Reopen task
              </Btn>
            </>
          )}
          <strong>Reference files</strong>
          {task.references.map((item) => (
            <div key={item.version_id} className="row wrap">
              <a
                download
                href={
                  "/api/v1/files/" +
                  item.file_id +
                  "/versions/" +
                  item.version_id +
                  "/content"
                }
              >
                {item.name} · v{item.number}
              </a>
              {task.can_edit && (
                <Btn
                  onClick={() =>
                    pin(
                      task.references.filter(
                        (v) => v.version_id !== item.version_id,
                      ),
                    )
                  }
                >
                  Remove reference
                </Btn>
              )}
            </div>
          ))}
          {task.can_edit && (
            <>
              <Picker task={task} chosen={chosen} select={select} />
              {chosen && (
                <Btn
                  disabled={task.references.some(
                    (v) => v.version_id === chosen.version_id,
                  )}
                  onClick={() => pin([...task.references, chosen])}
                >
                  Pin reference
                </Btn>
              )}
            </>
          )}
        </fieldset>
      )}
    </details>
  );
}
