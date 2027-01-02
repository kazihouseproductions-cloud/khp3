import { useState } from "react";
import { ArrowUp, ArrowDown, Pencil, Trash2 } from "lucide-react";
import { Btn, Field } from "../form-controls";
import { usePortalSession } from "../session-ui";

export function Checklist({ task, submit, locked }) {
  const { client } = usePortalSession();
  const [editing, setEditing] = useState(null);
  const list = task.checklist;
  function edit(item, fields) {
    submit((options) =>
      client.editChecklistItem(
        task.id,
        item.id,
        { base_version: item.version, ...fields },
        options,
      ),
    );
  }
  function move(index, step) {
    const ids = list.map((item) => item.id);
    [ids[index], ids[index + step]] = [ids[index + step], ids[index]];
    submit((options) =>
      client.orderChecklist(
        task.id,
        { base_version: task.checklist_version, item_ids: ids },
        options,
      ),
    );
  }
  function save(event) {
    event.preventDefault();
    const label = event.currentTarget.elements.label.value.trim();
    if (!label) return;
    if (editing) edit(editing, { label });
    else
      submit((options) =>
        client.addChecklistItem(
          task.id,
          { base_version: task.checklist_version, label },
          options,
        ),
      );
  }
  return (
    <section className="stack">
      <div className="connectedHead">
        <h2>Checklist</h2>
        <span>
          {list.filter((item) => item.checked_at).length} of {list.length}{" "}
          checked · {task.progress}% progress
        </span>
      </div>
      <fieldset className="stack" disabled={locked || !task.can_edit}>
        {list.map((item, i) => (
          <div key={item.id} className="connectedCheck">
            <label>
              <input
                type="checkbox"
                checked={!!item.checked_at}
                onChange={(e) => edit(item, { checked: e.target.checked })}
              />
              {item.label}
            </label>
            {task.can_edit && (
              <div className="row">
                <Btn
                  icon={ArrowUp}
                  label={"Move up " + item.label}
                  disabled={!i}
                  onClick={() => move(i, -1)}
                />
                <Btn
                  icon={ArrowDown}
                  label={"Move down " + item.label}
                  disabled={i === list.length - 1}
                  onClick={() => move(i, 1)}
                />
                <Btn
                  icon={Pencil}
                  label={"Edit " + item.label}
                  onClick={() => setEditing(item)}
                />
                <Btn
                  icon={Trash2}
                  label={"Remove " + item.label}
                  onClick={() =>
                    submit((opts) =>
                      client.removeChecklistItem(
                        task.id,
                        item.id,
                        { base_version: item.version },
                        opts,
                      ),
                    )
                  }
                />
              </div>
            )}
          </div>
        ))}
        {task.can_edit && (
          <form key={editing?.id || "add"} className="stack" onSubmit={save}>
            <Field
              label={editing ? "Edit checklist item" : "New checklist item"}
            >
              <input
                name="label"
                required
                maxLength={500}
                defaultValue={editing?.label || ""}
              />
            </Field>
            <div className="row wrap">
              <Btn type="submit">{editing ? "Save item" : "Add item"}</Btn>
              {editing && <Btn onClick={() => setEditing(null)}>Cancel</Btn>}
            </div>
          </form>
        )}
      </fieldset>
    </section>
  );
}

export function Schedule({ task, submit, locked }) {
  const { session, client } = usePortalSession();
  const [response, reply] = useState("");
  const range = {
    base_version: task.version,
    start_date: task.start_date,
    due_date: task.due_date,
  };
  const request = task.extension;
  const expected = {
    base_version: task.version,
    request_version: request?.version,
  };
  const owner = session.person_id === task.owner_id;
  const canManage = task.can_manage || !task.project_id;
  if (
    task.completed_at ||
    task.delivery === "approved" ||
    (!task.can_manage && !owner)
  )
    return null;
  function decide(decision) {
    submit((opts) =>
      client.decideExtension(
        request.id,
        { ...expected, ...range, decision, response: response.trim() || null },
        opts,
      ),
    );
  }
  if (request)
    return (
      <section className="stack">
        <h2>Pending extension</h2>
        <p>
          {task.start_date || "No start"} – {task.due_date} →{" "}
          {request.proposed_start || "No start"} – {request.proposed_due}
        </p>
        <p>{request.reason}</p>
        <fieldset disabled={locked} className="stack">
          {request.requester === session.person_id ? (
            <Btn
              onClick={() =>
                submit((opts) =>
                  client.withdrawExtension(request.id, expected, opts),
                )
              }
            >
              Withdraw request
            </Btn>
          ) : (
            task.can_manage && (
              <>
                <Field label="Response">
                  <input
                    value={response}
                    onChange={(e) => reply(e.target.value)}
                    maxLength={1500}
                  />
                </Field>
                <div className="row wrap">
                  <Btn
                    disabled={!response.trim()}
                    onClick={() => decide("decline")}
                  >
                    Decline extension
                  </Btn>
                  <Btn onClick={() => decide("approve")}>Approve extension</Btn>
                </div>
              </>
            )
          )}
        </fieldset>
      </section>
    );
  const canAsk = owner && task.project_id && task.due_date;
  if (!canAsk && !canManage) return null;
  return (
    <details>
      <summary>Schedule and deadline</summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          const proposal = {
            ...range,
            proposed_start: fields.get("start") || null,
            proposed_due: fields.get("due"),
            reason: fields.get("reason").trim() || null,
          };
          const command =
            event.nativeEvent.submitter?.value === "request"
              ? client.requestExtension
              : client.rescheduleTask;
          submit((opts) => command(task.id, proposal, opts));
        }}
      >
        <fieldset disabled={locked} className="stack">
          <div className="fields">
            <Field label="Proposed start">
              <input
                name="start"
                type="date"
                defaultValue={task.start_date || ""}
              />
            </Field>
            <Field label="Proposed deadline">
              <input
                name="due"
                type="date"
                required
                defaultValue={task.due_date || ""}
              />
            </Field>
          </div>
          <Field label="Reason for extension">
            <input name="reason" required={!canManage} maxLength={1500} />
          </Field>
          <div className="row wrap">
            {canAsk && (
              <Btn type="submit" value="request">
                Request extension
              </Btn>
            )}
            {canManage && (
              <Btn type="submit" value="schedule">
                Save dates
              </Btn>
            )}
          </div>
        </fieldset>
      </form>
    </details>
  );
}

export function Reviews({ tasks }) {
  return (
    <>
      <a href="#/MyTasks">My tasks</a>
      <h1>Review queue</h1>
      {!tasks.length && <p>No pending reviews.</p>}
      <div className="connectedList">
        {tasks.map((task) => (
          <a key={task.id} href={"#/Tasks/" + task.id}>
            <strong>{task.title}</strong>
            <span>
              {[
                task.extension && "Deadline extension",
                task.delivery === "pending" && "Delivery",
                task.ticket &&
                  (task.ticket.kind === "handoff"
                    ? "Stage handoff"
                    : "Task review"),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </a>
        ))}
      </div>
    </>
  );
}
