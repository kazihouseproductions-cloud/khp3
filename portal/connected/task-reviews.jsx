import { useState, useEffect } from "react";
import { Btn, Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { allPages } from "./client.mjs";

const kinds = {
  brief: "Revise brief",
  stage: "Change stage",
  review: "Work review",
  plan_final: "Finalize production plan",
};
const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Dhaka" }).format(
    new Date(),
  );

function People({ people }) {
  return (
    <>
      <option value="">Choose a person</option>
      {people.map((p) => (
        <option key={p.id} value={p.id}>
          {p.display_name}
        </option>
      ))}
    </>
  );
}

export function Delegations({ people, names, rows, project, submit, expanded }) {
  const { client, session } = usePortalSession();
  const [pending, show] = useState(null);
  const [stop, end] = useState(null);
  function inspect(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    show({
      lead_id: session.person_id,
      delegate_id: form.get("delegate"),
      starts: form.get("starts"),
      ends: form.get("ends"),
      kinds: [form.get("scope")],
    });
  }
  function confirm(e) {
    e.preventDefault();
    const current_password = new FormData(e.currentTarget).get("password");
    e.currentTarget.reset();
    if (stop)
      submit((o) =>
        client.endDelegation(
          stop.id,
          { base_version: stop.version, stop_date: today(), current_password },
          o,
        ),
      );
    else
      submit((o) =>
        client.createDelegation(project, { ...pending, current_password }, o),
      );
  }
  return (
    <details className="stack" open={expanded}>
      <summary>Delegate project reviews</summary>
      <p>
        These decisions apply to all tasks in this project. Final delivery
        approval is separate.
      </p>
      {pending || stop ? (
        <form className="stack" onSubmit={confirm}>
          <strong>
            {stop ? "End authority today for" : "Grant review authority to"}{" "}
            {names.get((stop || pending).delegate_id)}
          </strong>
          <p>
            {(stop || pending).kinds.map((k) => kinds[k]).join(", ")} ·{" "}
            {(stop || pending).starts} – {(stop || pending).ends} · Dhaka
          </p>
          <Field label="Confirm with your current password">
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              required
            />
          </Field>
          <div className="row wrap">
            <button className="btn primary">
              {stop ? "End delegation" : "Grant review authority"}
            </button>
            <Btn
              onClick={() => {
                show(null);
                end(null);
              }}
            >
              Cancel review
            </Btn>
          </div>
        </form>
      ) : (
        <>
          {rows.map((row) => (
            <div key={row.id} className="stack">
              <p>
                {names.get(row.delegate_id) || "Former member"} ·{" "}
                {row.kinds.map((k) => kinds[k]).join(", ")} · {row.starts} –{" "}
                {row.ends} · {row.effective ? "Active" : "Inactive"}
                {row.stop_date ? " · Ends before " + row.stop_date : ""}
              </p>
              {row.ends >= today() &&
                (!row.stop_date || row.stop_date > today()) &&
                (row.lead_id === session.person_id || session.admin) && (
                  <Btn onClick={() => end(row)}>End now</Btn>
                )}
            </div>
          ))}
          <form className="stack" onSubmit={inspect}>
            <Field label="Delegate">
              <select name="delegate" required>
                <People people={people} />
              </select>
            </Field>
            <Field label="Authority">
              <select name="scope">
                {Object.entries(kinds).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="First day">
              <input
                type="date"
                min={today()}
                defaultValue={today()}
                required
                name="starts"
              />
            </Field>
            <Field label="Last day">
              <input type="date" min={today()} required name="ends" />
            </Field>
            <button className="btn">Review delegation</button>
          </form>
        </>
      )}
    </details>
  );
}

export function TaskReviews({ task, submit, locked }) {
  const { client, session } = usePortalSession();
  const [open, expand] = useState(false);
  const [data, load] = useState(null);
  const [failure, warn] = useState("");
  const canSendHandoff =
    task.can_manage ||
    [task.owner_id, task.stage_owner_id].includes(session.person_id);
  const [kind, choose] = useState(canSendHandoff ? "handoff" : "review");
  const [response, reply] = useState("");
  const { ticket, project_id, version: base_version, can_manage } = task;
  const me = session.person_id;
  const handoff = ticket?.kind === "handoff";
  const available =
    !task.completed_at && !["pending", "approved"].includes(task.delivery);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController(),
      { signal } = controller;
    Promise.all([
      allPages((q, o) => client.getProjectPeople(project_id, q, o), {}, signal),
      client.getTaskOptions(task.space_id, { task_id: task.id }, { signal }),
      can_manage
        ? allPages(
            (q, o) => client.listDelegations(project_id, q, o),
            {},
            signal,
          )
        : [],
    ])
      .then(([people, options, grants]) => {
        if (!signal.aborted) {
          load({ people, options, grants });
          warn("");
        }
      })
      .catch((e) => {
        if (!signal.aborted) warn(accessProblem(e));
      });
    return () => controller.abort();
  }, [open, client, task.id, task.space_id, project_id, can_manage]);
  const people = (data?.people || []).filter((p) => p.id !== me);
  const names = new Map(data?.people.map((p) => [p.id, p.display_name]));
  const eligible = people.filter(
    (p) => kind === "handoff" || data.options.reviewers[kind]?.includes(p.id),
  );
  function send(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = {
      base_version,
      recipient: f.get("recipient"),
      note: f.get("note"),
    };
    if (kind === "handoff")
      return submit((o) =>
        client.createHandoff(task.id, { ...body, stage: f.get("stage") }, o),
      );
    const proposal =
      kind === "brief"
        ? { brief: f.get("brief") }
        : kind === "stage"
          ? { stage: f.get("stage") }
          : {};
    submit((o) =>
      client.requestReview(task.id, { ...body, kind, ...proposal }, o),
    );
  }
  function decide(yes) {
    const body = {
      base_version,
      ticket_version: ticket.version,
      response: response.trim() || null,
    };
    if (handoff)
      submit((o) =>
        client.decideHandoff(
          ticket.id,
          { ...body, decision: yes ? "accept" : "decline" },
          o,
        ),
      );
    else
      submit((o) =>
        client.decideReview(
          ticket.id,
          { ...body, decision: yes ? "approve" : "return" },
          o,
        ),
      );
  }
  return (
    <details className="stack" onToggle={(e) => expand(e.currentTarget.open)}>
      <summary>Stage and reviews</summary>
      {failure && <p role="alert">{failure}</p>}
      {data && (
        <fieldset className="stack" disabled={locked}>
          {task.stage && (
            <p>
              Stage · {task.stage} ·{" "}
              {names.get(task.stage_owner_id) || "Unassigned"}
            </p>
          )}
          {ticket && (
            <section className="stack">
              <strong>
                {handoff ? "Stage handoff" : kinds[ticket.kind]} ·{" "}
                {names.get(ticket.sender)} → {names.get(ticket.recipient)}
              </strong>
              <p>{ticket.note}</p>
              {ticket.proposed !== null && <p>Proposed · {ticket.proposed}</p>}
              {ticket.recipient === me && available && (
                <>
                  <Field label="Response to sender">
                    <textarea
                      maxLength={1500}
                      value={response}
                      onChange={(e) => reply(e.target.value)}
                    />
                  </Field>
                  <div className="row wrap">
                    <Btn onClick={() => decide(true)}>
                      {handoff ? "Accept handoff" : "Approve request"}
                    </Btn>
                    <Btn
                      disabled={!response.trim()}
                      onClick={() => decide(false)}
                    >
                      {handoff ? "Decline handoff" : "Return with feedback"}
                    </Btn>
                  </div>
                </>
              )}
              <p>Saving another task change retires this proposal.</p>
            </section>
          )}
          {available &&
            (task.can_edit || task.stage_owner_id === me) &&
            (!ticket || ticket.sender === me || can_manage) && (
              <form className="stack" onSubmit={send}>
                <Field label="Request type">
                  <select value={kind} onChange={(e) => choose(e.target.value)}>
                    {canSendHandoff && (
                      <option value="handoff">Stage handoff</option>
                    )}
                    {Object.entries(kinds).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Send to">
                  <select name="recipient" key={kind} required>
                    <People people={eligible} />
                  </select>
                </Field>
                {["handoff", "stage"].includes(kind) && (
                  <Field label="Proposed stage">
                    <input name="stage" required maxLength={120} />
                  </Field>
                )}
                {kind === "brief" && (
                  <Field label="Proposed brief">
                    <textarea
                      name="brief"
                      defaultValue={task.brief}
                      maxLength={8000}
                    />
                  </Field>
                )}
                <Field label="Request note">
                  <textarea name="note" maxLength={1500} required />
                </Field>
                <button disabled={!eligible.length} className="btn primary">
                  {ticket
                    ? "Replace request"
                    : kind === "handoff"
                      ? "Send handoff"
                      : "Send for review"}
                </button>
              </form>
            )}
          {can_manage && (
            <Delegations
              people={people}
              names={names}
              rows={data.grants}
              project={project_id}
              submit={submit}
            />
          )}
        </fieldset>
      )}
    </details>
  );
}
