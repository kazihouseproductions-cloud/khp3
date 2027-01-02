import { useState } from "react";
import { Btn, Field } from "../form-controls";
import { usePortalSession } from "../session-ui";
import { allPages } from "./client.mjs";
import { Files } from "./files";
import { useReview } from "./roles";
import { useCommand } from "./tasks";
import { Picture } from "./mood";

export async function loadExpenses(client, id, signal) {
  const opt = { signal };
  const project = await client.getProject(id, opt);
  const manage = project.cost_access === "manage";
  const details = manage || project.cost_access === "review";
  let version;
  async function ledger(query, options) {
    const result = await client.getProjectLedger(id, query, options);
    if (version && version !== result.version)
      throw Object.assign(new Error("Ledger changed"), { status: 409 });
    version = result.version;
    return result;
  }
  const read = (fn) =>
    allPages((query, options) => fn(id, query, options), {}, signal);
  const [own, requests, summary, lines, rates, people, tasks, images] =
    await Promise.all([
      allPages(client.listOwnClaims, { project_id: id }, signal),
      read(client.listBudgetRequests),
      project.cost_access === "submit"
        ? null
        : client.getCostSummary(id, {}, opt),
      details ? allPages(ledger, {}, signal) : null,
      details ? read(client.getLaborRates) : null,
      details ? read(client.getProjectPeople) : [],
      manage ? allPages(client.listTasks, { project_id: id }, signal) : [],
      manage
        ? allPages(
            client.listResources,
            { space_id: project.space_id },
            signal,
          ).then((rows) => rows.filter((f) => f.still))
        : [],
    ]);
  return {
    project,
    manage,
    own,
    requests,
    summary,
    lines,
    rates,
    people,
    tasks,
    images,
    version,
  };
}

function Submit({ save, refresh, label, children }) {
  const { submit, notice, blocked } = useCommand(refresh);
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        submit((options) => save(Object.fromEntries(data), options, data));
      }}
    >
      <fieldset disabled={blocked} className="stack">
        {children}
        <Btn type="submit" className="primary">
          {label}
        </Btn>
      </fieldset>
      {notice}
    </form>
  );
}

function Amount({ name, label, value }) {
  return (
    <Field label={label}>
      <input
        required
        inputMode="decimal"
        name={name}
        defaultValue={value}
        autoComplete="off"
      />
    </Field>
  );
}
function Reason() {
  return (
    <Field label="Reason">
      <input required name="reason" maxLength={500} />
    </Field>
  );
}
function Day({ name = "day", label = "Date", value, optional = false }) {
  return (
    <Field label={label}>
      <input
        required={!optional}
        type="date"
        name={name}
        defaultValue={value}
      />
    </Field>
  );
}
function Select({ name, label, options }) {
  return (
    <Field label={label}>
      <select name={name} required defaultValue="">
        <option value="" disabled>
          Choose
        </option>
        {options.map(([id, title]) => (
          <option key={id} value={id}>
            {title}
          </option>
        ))}
      </select>
    </Field>
  );
}
function Decision() {
  return (
    <>
      <Select
        name="decision"
        label="Decision"
        options={[
          ["accepted", "Accept"],
          ["declined", "Decline"],
        ]}
      />
      <Reason />
    </>
  );
}
function bdt(value) {
  return value == null ? "Unpriced" : "BDT " + value;
}

export function Claim({ claim, refresh, back }) {
  const { client } = usePortalSession();
  return (
    <>
      {back ? <Btn onClick={back}>Back to project expenses</Btn> : <a href={"#/Expenses/" + claim.project_id}>Back to project expenses</a>}
      <h1>{claim.item}</h1>
      <p>
        {claim.kind} · {claim.day} · {claim.reversed ? "reversed" : claim.state}
      </p>
      <p>
        {claim.quantity} × {bdt(claim.unit_price)} = {bdt(claim.amount)}
      </p>
      {claim.reason && <p>{claim.reason}</p>}
      {claim.receipts.map((r) => (
        <a
          key={r.version_id}
          download
          href={
            "/api/v1/files/" +
            r.file_id +
            "/versions/" +
            r.version_id +
            "/content"
          }
        >
          {r.name}
        </a>
      ))}
      {claim.can_decide && (
        <Submit
          label="Record claim decision"
          refresh={refresh}
          save={(body, o) =>
            client.decideClaim(
              claim.id,
              {
                ...body,
                base_version: claim.version,
                ledger_version: claim.ledger_version,
              },
              o,
            )
          }
        >
          <Decision />
        </Submit>
      )}
    </>
  );
}

function CostGrants({ project, day, refresh }) {
  const { client } = usePortalSession();
  const [rows, show] = useState(null);
  const [error, warn] = useState("");
  const [person, choose] = useState("");
  const {
    confirmation,
    propose,
    busy,
    error: problem,
  } = useReview(refresh, rows?.[0]?.policy_version);
  const target = rows?.find((p) => p.person_id === person);
  const fields = { project_id: project.id, person_id: person };
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open && !rows)
          client
            .getProjectAccess(project.id, {})
            .then(show)
            .catch(() => warn("Reload access to continue."));
      }}
    >
      <summary>Manage cost access</summary>
      {confirmation ||
        (rows && (
          <form
            className="stack"
            onSubmit={(event) => {
              event.preventDefault();
              const data = Object.fromEntries(
                new FormData(event.currentTarget),
              );
              propose({
                ...fields,
                kind: "cost.grant",
                scope: data.scope,
                start: data.start,
                end: data.end || null,
              });
            }}
          >
            <Field label="Cost access for">
              <select value={person} onChange={(e) => choose(e.target.value)}>
                <option value="">Choose a member</option>
                {rows
                  .filter(
                    (p) =>
                      !p.locked &&
                      (!p.manages_costs || p.cost_grant) &&
                      (p.visible || p.cost_grant),
                  )
                  .map((p) => (
                    <option key={p.person_id} value={p.person_id}>
                      {p.display_name}
                    </option>
                  ))}
              </select>
            </Field>
            {target?.cost_grant && (
              <>
                <strong>Existing grant · {target.cost_grant}</strong>
                <Btn
                  disabled={busy}
                  onClick={() => propose({ ...fields, kind: "cost.revoke" })}
                >
                  Review revocation
                </Btn>
              </>
            )}
            {target?.visible && !target.manages_costs && (
              <>
                <Select
                  name="scope"
                  label="Cost scope"
                  options={[
                    ["summary", "Totals only"],
                    ["review", "Review expenses"],
                  ]}
                />
                <Day name="start" label="Valid from" value={day} />
                <Day name="end" label="First excluded date" optional />
                <Btn disabled={busy} type="submit">
                  Review cost access
                </Btn>
              </>
            )}
          </form>
        ))}
      {(error || problem) && <p role="alert">{error || problem}</p>}
    </details>
  );
}

function RegionView({ region, ratio, change }) {
  const [anchor, begin] = useState(null);
  function point(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    const scale = (v) => Math.max(0, Math.min(10000, Math.round(v * 10000)));
    return {
      x: scale((e.clientX - rect.left) / rect.width),
      y: scale((e.clientY - rect.top) / rect.height),
    };
  }
  const pct = (n) => n / 100 + "%";
  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        maxWidth: 540,
        aspectRatio: ratio,
        cursor: change ? "crosshair" : "auto",
        touchAction: change ? "none" : "auto",
        userSelect: "none",
      }}
      onPointerDown={(e) => {
        if (!change || e.button !== 0 || !e.isPrimary) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        begin(point(e));
      }}
      onPointerMove={(e) => {
        if (
          !change ||
          !anchor ||
          !e.currentTarget.hasPointerCapture(e.pointerId)
        )
          return;
        const p = point(e);
        const width = Math.abs(p.x - anchor.x),
          height = Math.abs(p.y - anchor.y);
        if (width && height)
          change({
            x: Math.min(p.x, anchor.x),
            y: Math.min(p.y, anchor.y),
            width,
            height,
          });
      }}
      onLostPointerCapture={() => begin(null)}
    >
      <Picture key={region.version_id} pin={region} alt="Estimate source" />
      <span
        style={{
          position: "absolute",
          pointerEvents: "none",
          boxSizing: "border-box",
          left: pct(region.x),
          top: pct(region.y),
          width: pct(region.width),
          height: pct(region.height),
          background: "#00a7d52b",
          outline: "2px solid #003042",
          border: "2px solid white",
        }}
      />
    </div>
  );
}

function EstimateArea({ project, images, lines, refresh, version }) {
  const { client } = usePortalSession();
  const [choice, choose] = useState("");
  const [bounds, change] = useState({
    x: 1000,
    y: 1000,
    width: 4000,
    height: 4000,
  });
  const [identity] = useState(() => crypto.randomUUID());
  const areas = [
    ...new Map(
      lines.filter((row) => row.area).map((row) => [row.area.id, row.area]),
    ).values(),
  ];
  const existing = areas.find((area) => area.id === choice);
  const image = images.find((f) => f.id === choice);
  const region =
    existing ||
    (image && { file_id: image.id, version_id: image.head, ...bounds });
  if (!images.length && !areas.length) return null;
  return (
    <details>
      <summary>Estimate an image area</summary>
      <Field label="Image or saved area">
        <select value={choice} onChange={(e) => choose(e.target.value)}>
          <option value="">Choose an image or area</option>
          {images.map((f) => (
            <option key={f.id} value={f.id}>
              New area · {f.name}
            </option>
          ))}
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              Revise · {a.label} · {a.version_id.slice(0, 8)}
            </option>
          ))}
        </select>
      </Field>
      {region && (
        <Submit
          key={choice}
          label="Save area estimate"
          refresh={refresh}
          save={({ areaLabel, ...body }, opts) => {
            const { id, ...area } = region;
            return client.setEstimate(
              project.id,
              id || identity,
              {
                ...body,
                base_version: version,
                area: { ...area, label: area.label || areaLabel },
              },
              opts,
            );
          }}
        >
          {!existing && (
            <>
              <Field label="Area name">
                <input name="areaLabel" maxLength={120} required />
              </Field>
              <p>
                Drag across the image or enter the rectangle as percentages.
                Estimates stay with this version.
              </p>
              <div className="row wrap">
                {Object.entries(bounds).map(([key, value]) => (
                  <Field key={key} label={key + " (%)"}>
                    <input
                      type="number"
                      required
                      min={key === "x" || key === "y" ? 0 : 0.01}
                      step="0.01"
                      max={
                        key === "width"
                          ? 100 - bounds.x / 100
                          : key === "height"
                            ? 100 - bounds.y / 100
                            : 99.99
                      }
                      value={value / 100}
                      onChange={(e) =>
                        change({
                          ...bounds,
                          [key]: Math.round(Number(e.target.value) * 100),
                        })
                      }
                    />
                  </Field>
                ))}
              </div>
            </>
          )}
          {existing && (
            <p>
              This updates the forecast for {existing.label}. Its earlier
              estimates stay in the ledger.
            </p>
          )}
          <RegionView
            region={region}
            ratio={image ? image.still.width / image.still.height : undefined}
            change={image ? change : undefined}
          />
          <Select
            name="unit"
            label="Area estimate unit"
            options={["hour", "day", "item", "service"].map((v) => [v, v])}
          />
          <Amount name="quantity" label="Area quantity" />
          <Amount name="unit_price" label="BDT per area unit" />
          <Reason />
        </Submit>
      )}
    </details>
  );
}

function Management({ project, people, day, tasks, version, refresh, rates }) {
  const { client } = usePortalSession();
  const id = project.id;
  const staff = people.map((p) => [p.id, p.display_name]);
  const subjects = tasks.map((task) => [task.id, task.title]);
  const units = [
    ["hour", "Hour"],
    ["day", "Day"],
  ];
  const taskVersion = (key) => tasks.find((t) => t.id === key)?.version;
  return (
    <>
      <details>
        <summary>Set budget ceiling</summary>
        <Submit
          label="Set ceiling"
          refresh={refresh}
          save={(body, o) =>
            client.setBudget(id, { ...body, base_version: version }, o)
          }
        >
          <Amount name="ceiling" label="Ceiling in BDT" />
          <Day name="effective" label="Effective date" value={day} />
          <Reason />
        </Submit>
      </details>
      <details>
        <summary>Add labor rate</summary>
        <Submit
          label="Save rate"
          refresh={refresh}
          save={(body, o) =>
            client.addLaborRate(
              id,
              { ...body, end: body.end || null, base_version: version },
              o,
            )
          }
        >
          <Select name="person_id" label="Worker" options={staff} />
          <Select name="unit" label="Rate unit" options={units} />
          <Amount name="unit_price" label="BDT per unit" />
          <Day name="start" label="Valid from" value={day} />
          <Day name="end" label="First excluded date" optional />
        </Submit>
      </details>
      {subjects.length > 0 && (
        <details>
          <summary>Estimate a task</summary>
          <Submit
            label="Save estimate"
            refresh={refresh}
            save={({ task_id, ...body }, o) =>
              client.setEstimate(
                id,
                task_id,
                {
                  ...body,
                  task_version: taskVersion(task_id),
                  base_version: version,
                },
                o,
              )
            }
          >
            <Select name="task_id" label="Task" options={subjects} />
            <Select
              name="unit"
              label="Estimate unit"
              options={[...units, ["item", "Item"], ["service", "Service"]]}
            />
            <Amount name="quantity" label="Estimated quantity" />
            <Amount name="unit_price" label="Estimated BDT per unit" />
            <Reason />
          </Submit>
        </details>
      )}
      {tasks.some((t) => t.completed_at) && (
        <details>
          <summary>Post approved labor</summary>
          <Submit
            label="Post labor"
            refresh={refresh}
            save={(body, o) => {
              const rate = rates.find(
                (r) =>
                  r.person_id === body.person_id &&
                  r.unit === body.unit &&
                  r.start <= body.day &&
                  (!r.end || body.day < r.end),
              );
              return client.postLabor(
                id,
                {
                  ...body,
                  base_version: version,
                  rate_revision: rate?.revision || null,
                  task_version: taskVersion(body.task_id),
                },
                o,
              );
            }}
          >
            <p>
              Use an assigned worker on a completed task. Missing rates leave
              the line unpriced.
            </p>
            <Select
              name="task_id"
              label="Completed task"
              options={tasks
                .filter((t) => t.completed_at)
                .map((t) => [t.id, t.title])}
            />
            <Select name="person_id" label="Assigned worker" options={staff} />
            <Select name="unit" label="Labor unit" options={units} />
            <Amount name="quantity" label="Labor quantity" />
            <Day value={day} />
          </Submit>
        </details>
      )}
    </>
  );
}

export function Expenses({
  onClaim,
  project,
  manage,
  own,
  requests,
  summary,
  lines,
  rates,
  people,
  tasks,
  images,
  version,
  viewer,
  day,
  refresh,
}) {
  const { client } = usePortalSession();
  const id = project.id;
  const name = (person) =>
    people.find((p) => p.id === person)?.display_name || "Former member";
  return (
    <>
      <a href={"#/Projects/" + id}>{project.path}</a>
      <h1>Project expenses</h1>
      {summary && (
        <div className="connectedList">
          {[
            ["Budget", summary.ceiling ?? "Not set"],
            ["Forecast", summary.forecast],
            ["Pending", summary.pending],
            ["Posted", summary.posted],
          ].map(([label, total]) => (
            <div key={label}>
              <strong>{label}</strong>
              <span>{total === "Not set" ? total : bdt(total)}</span>
            </div>
          ))}
          {!!summary.unpriced && (
            <p>Unpriced labor lines · {summary.unpriced}</p>
          )}
        </div>
      )}
      {viewer.admin && (
        <CostGrants project={project} day={day} refresh={refresh} />
      )}
      <details>
        <summary>Submit a claim</summary>
        <Submit
          label="Submit expense"
          refresh={refresh}
          save={(body, o, form) =>
            client.submitClaim(
              id,
              { ...body, receipt_versions: form.getAll("receipt_versions") },
              o,
            )
          }
        >
          <Select
            name="kind"
            label="Expense type"
            options={[
              ["item", "Item"],
              ["service", "Service"],
            ]}
          />
          <Field label="Item or service">
            <input required name="item" maxLength={120} />
          </Field>
          <Day value={day} />
          <Amount name="quantity" label="Quantity" value="1" />
          <Amount name="unit_price" label="Unit price in BDT" />
          <p>
            After verification, refresh and select receipts to attach. Uploading
            alone keeps the receipt private.
          </p>
          <Files space={project.space_id} receipts />
        </Submit>
      </details>
      <h2>My claims</h2>
      {!own.length && <p>No claims submitted.</p>}
      {own.map((c) => (
        onClaim ? <button key={c.id} className="recordLink" onClick={()=>onClaim(c.id)}>
          {c.item} · {bdt(c.amount)} · {c.reversed ? "reversed" : c.state}
        </button> : <a key={c.id} href={"#/Claims/" + c.id}>
          {c.item} · {bdt(c.amount)} · {c.reversed ? "reversed" : c.state}
        </a>
      ))}
      <details>
        <summary>Request a budget</summary>
        <Submit
          label="Request ceiling"
          refresh={refresh}
          save={(body, o) => client.requestBudget(id, body, o)}
        >
          <Amount name="amount" label="Proposed ceiling in BDT" />
          <Day name="start" label="Period start" value={day} />
          <Day name="end" label="Period end" value={day} />
          <Field label="Purpose">
            <input required name="purpose" maxLength={500} />
          </Field>
        </Submit>
      </details>
      {requests.map((r) => (
        <details key={r.id}>
          <summary>
            {r.purpose} · {bdt(r.amount)} · {r.state}
          </summary>
          <p>
            {manage && name(r.requester) + " · "}
            {r.start} to {r.end}
          </p>
          {r.reason && <p>{r.reason}</p>}
          {manage && r.state === "pending" && r.requester !== viewer.id && (
            <Submit
              label="Record budget decision"
              refresh={refresh}
              save={(body, o) =>
                client.decideBudget(
                  r.id,
                  { ...body, base_version: r.version, ledger_version: version },
                  o,
                )
              }
            >
              <p>
                Acceptance sets the ceiling to {bdt(r.amount)} from {r.start}.
              </p>
              <Decision />
            </Submit>
          )}
        </details>
      ))}
      {manage && (
        <EstimateArea {...{ project, images, lines, refresh, version }} />
      )}
      {manage && (
        <Management
          {...{ project, people, day, tasks, version, refresh, rates }}
        />
      )}
      {rates && (
        <details>
          <summary>Labor rates</summary>
          {!rates.length && <p>No rates recorded.</p>}
          {rates.map((r) => (
            <p key={r.id}>
              {name(r.person_id)} · {bdt(r.unit_price)} per {r.unit} · from{" "}
              {r.start}
              {r.end ? " until " + r.end : ""}
            </p>
          ))}
        </details>
      )}
      {lines && (
        <>
          <h2>Ledger · v{version}</h2>
          {!lines.length && <p>No costs recorded.</p>}
          {lines.map((row) => (
            <article className="stack" key={row.id}>
              <strong>
                {row.label} · {bdt(row.amount)}
              </strong>
              {row.area && (
                <span>
                  {row.area.label} · Image version{" "}
                  {row.area.version_id.slice(0, 8)}
                </span>
              )}
              <span>
                {row.day} · {row.kind} · {row.state} · {name(row.actor)}
              </span>
              {row.person_id && (
                <span>
                  {name(row.person_id)} · {row.quantity} {row.unit} ×{" "}
                  {bdt(row.unit_price)}
                </span>
              )}
              {row.claim_id && (
                onClaim ? <button className="recordLink" onClick={()=>onClaim(row.claim_id)}>Open claim for {row.label}</button> :
                <a href={"#/Claims/" + row.claim_id}>
                  Open claim for {row.label}
                </a>
              )}
              {row.can_reverse && (manage || row.kind === "claim") && (
                <details>
                  <summary>Reverse posting</summary>
                  <Submit
                    label="Post reversal"
                    refresh={refresh}
                    save={(body, o) =>
                      client.reverseLedgerEntry(
                        id,
                        row.id,
                        {
                          ...body,
                          base_version: version,
                          request_id: row.request_id,
                        },
                        o,
                      )
                    }
                  >
                    <Reason />
                  </Submit>
                </details>
              )}
            </article>
          ))}
        </>
      )}
    </>
  );
}
