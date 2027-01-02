import { useState, useEffect } from "react";
import { Btn, Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { allPages } from "./client.mjs";
import { useCommand } from "./tasks";

export function ProjectPlans({ project, onPlan, selected }) {
  const { client } = usePortalSession();
  const [open, toggle] = useState(false);
  const [plans, show] = useState([]);
  const [error, warn] = useState("");
  const { submit, notice, blocked } = useCommand((p) => {
    if(onPlan)onPlan(p.id);
    else location.hash = "#/Plans/" + p.id;
  });
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const { signal } = controller;
    allPages((q, o) => client.listPlans(project.space_id, q, o), {}, signal)
      .then((rows) => {
        if (!signal.aborted) {
          show(rows);
          warn("");
        }
      })
      .catch((e) => {
        if (!signal.aborted) warn(accessProblem(e));
      });
    return () => controller.abort();
  }, [open, client, project.space_id, selected]);
  return (
    <details className="stack" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>Project plans</summary>
      {error && <p role="alert">{error}</p>}
      <div className="connectedList">
        {plans.map((p) => (
          onPlan ? <Btn key={p.id} onClick={()=>onPlan(p.id)}>{p.name} · {p.state}</Btn> : <a key={p.id} href={"#/Plans/" + p.id}>
            {p.name} · {p.state}
          </a>
        ))}
      </div>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const name = new FormData(e.currentTarget).get("name");
          submit((o) => client.createPlan(project.space_id, { name }, o));
        }}
      >
        <Field label="Plan name">
          <input name="name" required maxLength={120} />
        </Field>
        <button className="btn" disabled={blocked}>
          Create private plan
        </button>
      </form>
      {notice}
    </details>
  );
}

export function PlanSheet({ plan, people, choices, tasks, refresh, viewer, close, onTask }) {
  const { client } = usePortalSession();
  const { submit, blocked, notice } = useCommand(refresh);
  const [name, rename] = useState(plan.name);
  const [items, set] = useState(plan.items);
  const [selected, select] = useState("");
  const [to, sendTo] = useState("");
  const [response, reply] = useState("");
  const [confirm, review] = useState(false);
  const dirty =
    name !== plan.name || JSON.stringify(items) !== JSON.stringify(plan.items);
  const base_version = plan.version;
  const canSend = plan.can_edit && !dirty && items.length > 0;
  const byId = new Map(people.map((p) => [p.id, p.display_name]));
  const live = new Map(tasks.map((t) => [t.id, t]));
  const reviewerIds = viewer.manage
    ? choices.reviewers.plan_final
    : choices.triage_audience;
  const candidates = people.filter(
    (p) => p.id !== viewer.id && reviewerIds.includes(p.id),
  );
  function append(t) {
    set([
      ...items,
      {
        item_id: crypto.randomUUID(),
        title: t?.title || "",
        brief: t?.brief || "",
        owner_id: t ? t.owner_id : viewer.id,
        parent_item_id: null,
        start_date: t?.start_date || null,
        due_date: t?.due_date || null,
        task_id: t?.id || null,
        task_version: t?.version || null,
      },
    ]);
    select("");
  }
  function replace(i, patch) {
    set(items.map((r, j) => (i === j ? { ...r, ...patch } : r)));
  }
  function decide(decision) {
    submit((o) =>
      client.decideReview(
        plan.review_id,
        {
          plan_id: plan.id,
          base_version,
          ticket_version: plan.review_version,
          decision,
          response: response.trim() || null,
        },
        o,
      ),
    );
  }
  const expected = Object.fromEntries(
    items.filter((i) => i.task_id).map((i) => [i.task_id, i.task_version]),
  );
  const stale =
    plan.state !== "published" &&
    items.some(
      (i) => i.task_id && live.get(i.task_id)?.version !== i.task_version,
    );
  return (
    <article className="stack">
      {close ? <div className="between"><h2>{plan.name}</h2><Btn onClick={close}>Close plan</Btn></div> :
        <><a href={"#/Projects/" + plan.project_id}>Return to project</a><h1>{plan.name}</h1></>}
      <p>
        Plan · {plan.state} · v{plan.version}
      </p>
      {plan.reviewer && (
        <p>Reviewer · {byId.get(plan.reviewer) || "Former member"}</p>
      )}
      {plan.response && <p>{plan.response}</p>}
      {stale && (
        <p role="alert">
          A linked task changed. Review the current task and link its new
          revision before publication.
        </p>
      )}
      {notice}
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          submit((o) =>
            client.editPlan(plan.id, { base_version, name, items }, o),
          );
        }}
      >
        <fieldset
          className="stack"
          disabled={blocked || !plan.can_edit || confirm}
        >
          {plan.can_edit && (
            <Field label="Plan name">
              <input
                required
                maxLength={120}
                value={name}
                onChange={(e) => rename(e.target.value)}
              />
            </Field>
          )}
          {items.map((row, i) => (
            <section className="stack" key={row.item_id}>
              <strong>
                Item {i + 1} ·{" "}
                {row.task_id ? "Linked task v" + row.task_version : "New task"}
              </strong>
              <Field label={"Item " + (i + 1) + " title"}>
                <input
                  required
                  value={row.title}
                  maxLength={240}
                  onChange={(e) => replace(i, { title: e.target.value })}
                />
              </Field>
              <Field label={"Item " + (i + 1) + " brief"}>
                <textarea
                  value={row.brief}
                  maxLength={8000}
                  onChange={(e) => replace(i, { brief: e.target.value })}
                />
              </Field>
              {row.task_id ? (
                <p>
                  {byId.get(row.owner_id) || "Unassigned"} ·{" "}
                  {row.start_date || "No start"} –{" "}
                  {row.due_date || "No deadline"}
                </p>
              ) : (
                <>
                  <Field label={"Owner for item " + (i + 1)}>
                    <select
                      value={row.owner_id || ""}
                      onChange={(e) =>
                        replace(i, { owner_id: e.target.value || null })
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
                  <Field label={"Parent for item " + (i + 1)}>
                    <select
                      value={row.parent_item_id || ""}
                      onChange={(e) =>
                        replace(i, { parent_item_id: e.target.value || null })
                      }
                    >
                      <option value="">No parent</option>
                      {items
                        .filter((k) => k !== row)
                        .map((k) => (
                          <option key={k.item_id} value={k.item_id}>
                            {k.title}
                          </option>
                        ))}
                    </select>
                  </Field>
                  <div className="fields">
                    {["start_date", "due_date"].map((k) => (
                      <Field
                        key={k}
                        label={
                          (k === "start_date" ? "Start" : "Deadline") +
                          " for item " +
                          (i + 1)
                        }
                      >
                        <input
                          type="date"
                          value={row[k] || ""}
                          onChange={(e) =>
                            replace(i, { [k]: e.target.value || null })
                          }
                        />
                      </Field>
                    ))}
                  </div>
                </>
              )}
              {plan.can_edit && (
                <Btn
                  onClick={() =>
                    set(
                      items
                        .filter((k) => k !== row)
                        .map((k) =>
                          k.parent_item_id === row.item_id
                            ? { ...k, parent_item_id: null }
                            : k,
                        ),
                    )
                  }
                >
                  Remove item {i + 1}
                </Btn>
              )}
            </section>
          ))}
          {plan.can_edit && (
            <>
              <Btn disabled={items.length >= 100} onClick={() => append()}>
                Add plan item
              </Btn>
              <Field label="Link existing work">
                <select
                  value={selected}
                  onChange={(e) => select(e.target.value)}
                >
                  <option value="">Choose an open task</option>
                  {tasks
                    .filter(
                      (t) =>
                        !t.ticket &&
                        !["pending", "approved"].includes(t.delivery) &&
                        !items.some((i) => i.task_id === t.id),
                    )
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                </select>
              </Field>
              <Btn
                disabled={!selected || items.length >= 100}
                onClick={() => append(live.get(selected))}
              >
                Link task revision
              </Btn>
              {dirty && plan.state !== "draft" && (
                <p>
                  Saving cancels the current review and returns this plan to a
                  private draft.
                </p>
              )}
              <button className="btn primary" disabled={!dirty || stale}>
                Save private plan
              </button>
            </>
          )}
        </fieldset>
      </form>
      {items
        .filter((i) => i.task_id)
        .map((i) => (
          onTask ? <Btn key={i.item_id} onClick={()=>onTask(i.task_id)}>Open task · {i.title}</Btn>
           : <a key={i.item_id} href={"#/Tasks/" + i.task_id}>
            Open task · {i.title}
          </a>
        ))}
      <fieldset className="stack" disabled={blocked || dirty}>
        {canSend && !confirm && (
          <>
            <Field label="Plan reviewer">
              <select value={to} onChange={(e) => sendTo(e.target.value)}>
                <option value="">Choose a reviewer</option>
                {candidates.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.display_name}
                  </option>
                ))}
              </select>
            </Field>
            <Btn
              disabled={!to || stale}
              onClick={() =>
                submit((o) =>
                  client.reviewPlan(plan.id, { base_version, reviewer: to }, o),
                )
              }
            >
              Send plan for review
            </Btn>
          </>
        )}
        {plan.can_decide && (
          <>
            <Field label="Plan response">
              <textarea
                value={response}
                maxLength={1500}
                onChange={(e) => reply(e.target.value)}
              />
            </Field>
            <div className="row wrap">
              <Btn disabled={stale} onClick={() => decide("approve")}>
                Approve plan
              </Btn>
              <Btn disabled={!response.trim()} onClick={() => decide("return")}>
                Return plan
              </Btn>
            </div>
          </>
        )}
        {plan.can_publish &&
          items.length > 0 &&
          !stale &&
          (confirm ? (
            <>
              <strong>Publish plan v{plan.version}</strong>
              <p>
                Create {items.length - Object.keys(expected).length} tasks and
                apply {Object.keys(expected).length} linked titles and briefs.
                Existing owners, parents and dates stay unchanged.
              </p>
              <Btn
                onClick={() =>
                  submit((o) =>
                    client.publishPlan(
                      plan.id,
                      { base_version, digest: plan.digest, expected },
                      o,
                    ),
                  )
                }
              >
                Publish plan
              </Btn>
              <Btn onClick={() => review(false)}>Keep draft</Btn>
            </>
          ) : (
            <Btn onClick={() => review(true)}>Review publication</Btn>
          ))}
      </fieldset>
    </article>
  );
}
