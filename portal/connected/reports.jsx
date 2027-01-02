import { useState } from "react";
import { Btn, Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { useReview } from "./roles";
import { useCommand } from "./tasks";
import { Files } from "./files";

const reasons = {
  approve: "Approve",
  decline: "Decline",
  withdraw: "Withdraw",
  ask: "Ask for information",
  answer: "Reply",
  start: "Start review",
  resolve: "Resolve",
  escalate: "Escalate",
  reopen: "Reopen",
};
const kinds = [
  "Leave",
  "Early leave",
  "Attendance correction",
  "Equipment",
  "Bug report",
];
const views = {
  mine: "My requests",
  needs_me: "Needs me",
  assigned: "Assigned to me",
  closed: "Closed",
};
const labels = {
  kind: "Request",
  leave_type: "Leave type",
  date: "Date",
  end: "Through",
  time: "Departure",
  reason: "Details",
  system: "App or device",
  equipment: "Equipment",
  summary: "Summary",
};

export function Routing({ org, refresh }) {
  const { propose, confirmation, busy, error } = useReview(
    refresh,
    org.version,
  );
  const people = org.supervisors.map(([key, name]) => (
    <option key={key} value={key}>
      {name}
    </option>
  ));
  return (
    <>
      <a href="#/Admin">Users</a>
      <h1>Report routing</h1>
      <p>
        Supervisors receive leave and equipment requests first. Studio
        operations handles bugs, attendance corrections and escalations. An
        independent reviewer handles conflicts.
      </p>
      {confirmation || (
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            const values = new FormData(event.currentTarget);
            propose({
              kind: "routing.edit",
              operations: values.get("operations"),
              substitute: values.get("substitute") || null,
            });
          }}
        >
          <Field label="Studio operations">
            <select
              required
              name="operations"
              aria-label="Studio operations"
              defaultValue={org.operations || ""}
            >
              <option value="">Select a reviewer</option>
              {people}
            </select>
          </Field>
          <Field label="Independent reviewer">
            <select name="substitute" defaultValue={org.substitute || ""}>
              <option value="">Unassigned</option>
              {people}
            </select>
          </Field>
          <Btn type="submit" disabled={busy}>
            Review routing
          </Btn>
          {error && <p role="alert">{error}</p>}
        </form>
      )}
    </>
  );
}

function Facts({ details }) {
  return (
    <div className="connectedList">
      {Object.entries(details)
        .filter(([key]) => key !== "evidence_versions")
        .map(([key, value]) => (
          <div key={key}>
            <strong>{labels[key]}</strong>
            <span>{value}</span>
          </div>
        ))}
    </div>
  );
}

function NewRequest({ day, general }) {
  const { client } = usePortalSession();
  const [kind, choose] = useState(kinds[0]);
  const [review, show] = useState(null);
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const { submit, blocked, notice } = useCommand((receipt) => {
    location.hash = "#/Reports/" + receipt.case_id;
  });
  async function prepare(event) {
    event.preventDefault();
    wait(true);
    warn("");
    const fields = new FormData(event.currentTarget);
    const details = Object.fromEntries(fields);
    details.evidence_versions = fields.getAll("evidence_versions");
    try {
      const proposal = await client.previewCase(details);
      show({ proposal, details });
    } catch (e) {
      warn(
        e.code === "reviewer_unavailable"
          ? "No independent reviewer is available. Your request has not been sent."
          : accessProblem(e),
      );
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <h1>New request</h1>
      <form hidden={!!review} onSubmit={prepare}>
        <fieldset disabled={!!review || busy} className="stack">
          <Field label="Request type">
            <select
              value={kind}
              name="kind"
              onChange={(event) => choose(event.target.value)}
            >
              {kinds.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </Field>
          <Field label="Request date">
            <input required name="date" type="date" defaultValue={day} />
          </Field>
          {kind === "Leave" && (
            <>
              <Field label="Leave type">
                <select name="leave_type">
                  <option>Casual</option>
                  <option>Sick</option>
                  <option>Unpaid</option>
                </select>
              </Field>
              <Field label="Through">
                <input required name="end" type="date" defaultValue={day} />
              </Field>
            </>
          )}
          {kind === "Early leave" && (
            <Field label="Departure time">
              <input required name="time" type="time" />
            </Field>
          )}
          {kind === "Equipment" && (
            <Field label="Equipment">
              <input required name="equipment" maxLength={120} />
            </Field>
          )}
          {kind === "Bug report" && (
            <>
              <Field label="App or device">
                <input required name="system" maxLength={120} />
              </Field>
              <Field label="Summary">
                <input required name="summary" maxLength={120} />
              </Field>
            </>
          )}
          <Field label="Request details">
            <textarea required name="reason" maxLength={4000} />
          </Field>
          <details>
            <summary>Attach private evidence</summary>
            <p>
              After verification, refresh and select up to ten attachments. Only
              you and the assigned reviewer can open attached files.
            </p>
            <Files space={general} evidence />
          </details>
          <Btn type="submit">Check recipient</Btn>
        </fieldset>
      </form>
      {review && (
        <>
          <h2>{review.proposal.title}</h2>
          <p>Only you and the assigned reviewer can read the request.</p>
          <Facts details={review.details} />
          {review.proposal.effects.slice(3).map((text, i) => (
            <p key={i}>{text}</p>
          ))}
          <div className="row wrap">
            <Btn
              disabled={blocked}
              className="primary"
              onClick={() =>
                submit((options) =>
                  client.submitCase(
                    review.proposal.review_id,
                    { base_version: review.proposal.base_version },
                    options,
                  ),
                )
              }
            >
              Submit request
            </Btn>
            <Btn disabled={blocked} onClick={() => show(null)}>
              Edit request
            </Btn>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {notice}
    </>
  );
}

function Report({ item, refresh, general }) {
  const { client } = usePortalSession();
  const [action, select] = useState("");
  const { submit, notice, blocked } = useCommand(() => {
    if (action === "escalate") location.hash = "#/Reports/List/assigned";
    else refresh();
  });
  function change(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const reason = fields.get("text").trim();
    const evidence_versions = fields.getAll("evidence_versions");
    const body = { action, base_version: item.version };
    submit((options) =>
      ["answer", "ask"].includes(action)
        ? client.replyToCase(
            item.id,
            { ...body, text: reason, evidence_versions },
            options,
          )
        : client.transitionCase(
            item.id,
            { ...body, reason: reason || null },
            options,
          ),
    );
  }
  return (
    <>
      <h1>{item.kind}</h1>
      <strong>{item.state}</strong>
      <span>
        {item.requester} → {item.reviewer}
      </span>
      <small>Receipt · {item.id}</small>
      {item.kind === "Attendance correction" && (
        <p>
          Approval records a decision. An administrator applies any attendance
          adjustment separately.
        </p>
      )}
      <Facts details={item.details} />
      {item.evidence.map((file) => (
        <a
          key={file.version_id}
          download
          href={
            "/api/v1/files/" +
            file.file_id +
            "/versions/" +
            file.version_id +
            "/content"
          }
        >
          {file.name}
        </a>
      ))}
      {!action ? (
        <div className="row wrap">
          {item.actions.map((k) => (
            <Btn key={k} onClick={() => select(k)}>
              {reasons[k]}
            </Btn>
          ))}
        </div>
      ) : (
        <form onSubmit={change} className="stack">
          <Field label="Decision or reply">
            <textarea
              name="text"
              maxLength={4000}
              required={!["start", "approve", "withdraw"].includes(action)}
            />
          </Field>
          {action === "answer" && item.evidence.length < 10 && (
            <details>
              <summary>Attach reply evidence</summary>
              <p>
                Choose up to {10 - item.evidence.length} more verified files.
                Only you and the current reviewer can open them.
              </p>
              <Files space={general} evidence />
            </details>
          )}
          <div className="row wrap">
            <Btn type="submit" disabled={blocked}>
              Confirm {reasons[action].toLowerCase()}
            </Btn>
            <Btn disabled={blocked} onClick={() => select("")}>
              Cancel
            </Btn>
          </div>
        </form>
      )}
      {notice}
      <h2>Request history</h2>
      <div className="connectedList">
        {item.history.map((e) => (
          <div key={e.version}>
            <strong>
              {e.actor} ·{" "}
              {reasons[e.action] ||
                (e.action === "transfer" ? "Transferred" : "Submitted")}
            </strong>
            <span>{e.explanation}</span>
            <span>
              {e.state} · {e.reviewer}
            </span>
            <time dateTime={e.created_at}>
              {new Date(e.created_at).toLocaleString("en-GB", {
                timeZone: "Asia/Dhaka",
              })}
            </time>
          </div>
        ))}
      </div>
    </>
  );
}

export function Reports({
  id,
  tab = "mine",
  day,
  data,
  viewer,
  refresh,
  general,
}) {
  if (id && id !== "List")
    return (
      <>
        <a href="#/Reports">Reports &amp; requests</a>
        {id === "New" ? (
          <NewRequest day={day} general={general} />
        ) : (
          <Report
            item={data}
            refresh={refresh}
            general={general}
            key={data.id + "-" + data.version}
          />
        )}
      </>
    );
  return (
    <>
      <div className="connectedHead">
        <h1>Reports &amp; requests</h1>
        <a href="#/Reports/New">New request</a>
      </div>
      <div className="row wrap">
        {Object.entries(views)
          .filter(([key]) => key !== "assigned" || viewer.supervise)
          .map(([key, title]) => (
            <a
              key={key}
              href={"#/Reports/List/" + key}
              aria-current={tab === key ? "page" : undefined}
            >
              {title}
            </a>
          ))}
      </div>
      <h2>{views[tab]}</h2>
      {!data.length && <p>No requests in this view.</p>}
      <div className="connectedList">
        {data.map((item) => (
          <a key={item.id} href={"#/Reports/" + item.id}>
            <strong>{item.kind}</strong>
            <span>
              {item.requester} → {item.reviewer}
            </span>
            <span>{item.state}</span>
          </a>
        ))}
      </div>
    </>
  );
}
