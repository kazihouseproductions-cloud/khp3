import { useState, useEffect } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import {
  use,
  id,
  name,
  dates,
  since,
  Avatar,
  Btn,
  Empty,
  Select,
  Field,
  Toggle,
  Tabs,
  pick,
  fileUrl,
  unique,
  manager,
  MemberLink,
} from "./shared";
import { day } from "./business-date.mjs";
import { results } from "./staff.mjs";
export { results };
import { scopeData } from "./space-shared";
const dateShift = (s, n) =>
  new Date(Date.parse(s) + 86400000 * n).toISOString().slice(0, 10);
const monday = (s) => dateShift(s, -((new Date(s).getUTCDay() + 6) % 7));
export function WorkWeek({ ctx }) {
  const { d, open, go, remote } = use();
  const [start, set] = useState(monday(day())),
    [view, change] = useState("Grouped"),
    [person, choose] = useState(""),
    [more, add] = useState([]);
  const days = Array.from({ length: 7 }, (_, i) => dateShift(start, i));
  const [work, setWork] = useState(null);
  const divisions = [ctx.target.id,...more].join(",");
  const key = [divisions,start,d.rev,d.shiftRevision].join("/");
  useEffect(() => {
    if(!process.env.KHP_AUTH)return;
    const request = new AbortController();
    remote.schedules(divisions.split(","),start,dateShift(start,6),request.signal).then(rows=>{
      if(!request.signal.aborted)setWork({key,rows});
    }).catch(error=>{
      if(!request.signal.aborted)setWork({key,error:remote.problem(error)});
    });
    return ()=>request.abort();
  },[divisions,start,key,remote]);
  const current = work?.key===key ? work : null;
  const list = [
    ctx,
    ...more.map((k) => scopeData(d, "d:" + k)).filter(Boolean),
  ].map(c=>{
    if(!process.env.KHP_AUTH)return c;
    const record = current?.rows?.[c.target.id];
    return {...c,members:record?.members || c.members,space:{...c.space,
      manage:!!record?.plan,shifts:record?.shifts || {},plan:record?.plan}};
  });
  const editDay=(c,person,date)=>open("Work hours",{space:c.key,person,date,
    ...(process.env.KHP_AUTH ? {plan:c.space.plan,shift:c.space.shifts[person+"/"+date]} : {})});
  const ids = unique(list.flatMap((c) => c.members));
  function grid(scopes) {
    const pairs = scopes.flatMap((c) =>
      c.members.filter((k) => !person || person === k).map((k) => [c, k]),
    );
    return (
      <div className="spScroll">
        <table className="spTable spWeek">
          <thead>
            <tr>
              <th>Team</th>
              {days.map((k) => (
                <th key={k}>
                  {dates(k, { weekday: "short", day: "numeric" })}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pairs.map(([c, k]) => (
              <tr key={c.key + k}>
                <td>
                  <button
                    onClick={() =>
                      go("Members", k, c.key)
                    }
                  >
                    {name(k)}
                    {scopes.length > 1 && <small>{c.target.name}</small>}
                  </button>
                </td>
                {days.map((date) => {
                  const shift = c.space.shifts[k + "/" + date];
                  return (
                    <td key={date}>
                      <button
                        className={shift?.absent ? "off" : shift ? "on" : ""}
                        disabled={!c.space.manage}
                        aria-label={name(k) + " · " + date}
                        onClick={() =>
                          editDay(c,k,date)
                        }
                      >
                        {shift?.absent
                          ? "Absent"
                          : shift
                            ? shift.start + " – " + shift.end
                            : "·"}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <div className="panel box spStack">
      <div className="between">
        <h2>Work calendar</h2>
        <div className="spBar">
          <Btn
            icon={ArrowLeft}
            label="Previous week"
            onClick={() => set(dateShift(start, -7))}
          />
          <Btn onClick={() => set(monday(day()))}>This week</Btn>
          <Btn
            icon={ArrowRight}
            label="Next week"
            onClick={() => set(dateShift(start, 7))}
          />
          <b>
            {dates(start)} – {dates(days[6])}
          </b>
        </div>
      </div>
      <div className="spBar">
        <Tabs
          values={["Grouped", "Overlay", "Cards"]}
          active={view}
          set={change}
        />
        <Select
          label="Team member"
          first="Everyone"
          options={ids.map((k) => [k, name(k)])}
          value={person}
          onChange={choose}
        />
        <details className="spPick">
          <summary>Divisions · {list.length}</summary>
          <div className="panel box">
            {d.teams.map((t) => (
              <label className="spCheck" key={t.id}>
                <input
                  type="checkbox"
                  disabled={t.id === ctx.target.id}
                  checked={list.some((c) => c.target.id === t.id)}
                  onChange={() => {
                    add(
                      more.includes(t.id)
                        ? more.filter((k) => k !== t.id)
                        : [...more, t.id],
                    );
                    choose("");
                  }}
                />
                {t.name}
              </label>
            ))}
          </div>
        </details>
      </div>
      {process.env.KHP_AUTH && !current && <small role="status">Loading work hours…</small>}
      {current?.error && <small role="alert">{current.error}</small>}
      {list.filter(c=>c.space.plan?.draft).map(c=><small key={c.key}>{c.target.name} · Draft hours are visible to leads only.</small>)}
      {view === "Overlay"
        ? grid(list)
        : list.map((c) => (
            <section key={c.key}>
              <h3>{c.target.name}</h3>
              {view === "Grouped" ? (
                grid([c])
              ) : (
                <div className="spCards">
                  {c.members
                    .filter((k) => !person || person === k)
                    .map((k) => (
                      <div className="spTile" key={k}>
                        <b><MemberLink u={k} space={c.key} /></b>
                        {days.map((date) => {
                          const shift = c.space.shifts[k + "/" + date];
                          return (
                            <button
                              key={date}
                              className="between"
                              disabled={!c.space.manage}
                              onClick={() =>
                                editDay(c,k,date)
                              }
                            >
                              {dates(date)}
                              <span>
                                {shift?.absent
                                  ? "Absent"
                                  : shift
                                    ? shift.start + " – " + shift.end
                                    : "·"}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ))}
                </div>
              )}
            </section>
          ))}
      <small>
        Scheduled hours are shown in Dhaka time. Attendance comes from punches
        or a WFH check-in.
      </small>
      {!!(ctx.space.manage || ctx.space.settings.showScore !== false) && (
        <div className="spRole spStack">
          <h3>Team delivery · {results(d, ctx.tasks).average}</h3>
          <small>
            Completed tasks with dated submissions only. Early delivery earns
            110%, on time earns 100%, and each late day subtracts 10 points.
            Attempts are averaged per task.
          </small>
          {ctx.space.manage &&
            ctx.members.map((k) => (
              <button
                className="spLine"
                key={k}
                onClick={() =>
                  go("Members", k, ctx.key)
                }
              >
                <Avatar u={k} />
                <span className="spFill">{name(k)}</span>
                {
                  results(
                    d,
                    ctx.tasks.filter((t) => t.owner === k),
                  ).average
                }
                <small>Delivery & notes</small>
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
export function ShiftForm() {
  const {
      d,
      modal: { person, date, space, plan, shift },
      remote, busy,
      send,
      show,
    } = use(),
    ctx = scopeData(d, space);
  const [value, set] = useState({
    person,
    date,
    start: "09:00",
    end: "18:00",
    ...(process.env.KHP_AUTH ? shift : ctx.space.shifts[person + "/" + date]),
  });
  const [review,propose] = useState(null);
  const [error,fail] = useState("");
  const save = async (clear,draft) => {
    if(process.env.KHP_AUTH && !review){
      try {
        propose({clear,rows:remote.proposedWeek(plan,{...value,clear})});
        fail("");
      } catch(e) { fail(remote.problem(e)); }
      return;
    }
    if (
      await send(
        { op: "space", space, action: "shift", value: { ...value, clear },
          ...(process.env.KHP_AUTH ? {plan,draft} : {}) },
        draft ? "Week draft saved" : "Work calendar updated",
      )
    )
      show(null);
  };
  if(review)return <div className="stack">
    <b>{ctx.target.name} · Week of {dates(plan.week)}</b>
    {review.clear && <small>Clear {name(person)} · {dates(date)}</small>}
    {review.rows.map(r=><div className="between" key={r.person_id+r.day}>
      <MemberLink u={r.person_id} /><span>{dates(r.day)}</span>
      <span>{r.kind==="absence"?"Absent":r.start+" – "+r.end}</span>
    </div>)}
    <small>Publishing replaces the full week. Only leads can see a draft. Attendance stays unchanged.</small>
    <div className="row">
      <Btn disabled={busy} onClick={()=>propose(null)}>Back to editing</Btn>
      <Btn disabled={busy} onClick={()=>save(review.clear,true)}>Save plan draft</Btn>
      <Btn disabled={busy} className="primary" onClick={()=>save(review.clear,false)}>Publish week</Btn>
    </div>
  </div>;
  return (
    <div className="stack">
      {error && <small role="alert">{error}</small>}
      <b>
        <MemberLink u={person} /> ·{" "}
        {dates(date, { weekday: "long", day: "numeric", month: "long" })}
      </b>
      <div className="spFields">
        {["start", "end"].map((k) => (
          <Field key={k} label={k === "start" ? "Start" : "End"}>
            <input
              type="time"
              disabled={value.absent}
              value={value[k]}
              onChange={(e) => set({ ...value, [k]: e.target.value })}
            />
          </Field>
        ))}
      </div>
      <Toggle
        label="Absent"
        on={!!value.absent}
        toggle={() => set({ ...value, absent: !value.absent })}
      />
      <div className="between">
        <Btn onClick={() => save(true)}>Clear day</Btn>
        <Btn className="primary" onClick={() => save(false)}>
          Save hours
        </Btn>
      </div>
    </div>
  );
}
export function MemberContext({ person: k, space }) {
  const { d, send, open, busy } = use(),
    ctx = scopeData(d, space);
  const [text, write] = useState("");
  if (!ctx?.members.includes(k)) return null;
  const tasks = ctx.tasks.filter((t) => t.owner === k),
    { scored, average } = results(d, tasks);
  const admin = ctx.division && (process.env.KHP_AUTH ? ctx.space.canPlan : ctx.space.manage);
  return (
    <div className="stack">
      {ctx.space.groups
        .filter((t) => t.members.includes(k))
        .map((t) => (
          <div key={t.id}>
            {t.name} · {t.roles[k]?.title || "Member"}
          </div>
        ))}
      {admin && (
        <>
          {scored.length > 0 && <h3>Division delivery · {average}</h3>}
          <div className="spTrend">
            {scored.map((t) => (
              <button
                key={t.id}
                title={t.title + " · " + t.score + "% · " + t.date}
                onClick={() => open("Task details", { task: t.id })}
                style={{ height: Math.max(3, t.score / 1.1) + "%" }}
              />
            ))}
          </div>
          <h3>Recent work calendar changes</h3>
          {ctx.space.shiftChanges
            .filter((c) => c.person === k)
            .slice(0, 5)
            .map((c) => (
              <small key={c.at+"/"+c.date}>
                {dates(c.date)} · {c.value} · <MemberLink u={c.by} />
              </small>
            ))}
          <h3>Lead notes</h3>
          <small>
            Visible to division leads and administrators with access.
          </small>
          {ctx.space.staffNotes
            .filter((n) => n.person === k)
            .map((n) => (
              <div key={n.id || n.at}>
                <small>
                  <MemberLink u={n.by} /> · {since(n.at)}
                </small>
                <p>{n.text}</p>
              </div>
            ))}
          <div className="row">
            <input
              aria-label="Add a lead note"
              placeholder="Add a lead note"
              value={text}
              onChange={(e) => write(e.target.value)}
            />
            <Btn
              disabled={busy || !text.trim()}
              onClick={async () => {
                if (
                  await send(
                    {
                      op: "space",
                      space,
                      action: "staffNote",
                      value: { person: k, text },
                    },
                    "Note added",
                  )
                )
                  write("");
              }}
            >
              Save note
            </Btn>
          </div>
        </>
      )}
    </div>
  );
}
import { budgetSnapshot } from "./qboard-model.mjs";
function BudgetSummary({ project }) {
  const {
    desk: { local, put },
  } = use();
  const snapshot = local.costs?.[project],
    limit = local.limits?.[project];
  const [draft, change] = useState(limit ?? "");
  useEffect(() => change(limit ?? ""), [limit, project]);
  const format = (n) =>
    Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 }) + " BDT";
  return (
    <section className="qbInset stack">
      <h3>Project budget</h3>
      {manager ? (
        <div className="deskBar">
          <Field label="Budget (BDT)">
            <input
              type="number"
              min={0}
              step="0.01"
              value={draft}
              onChange={(e) => change(e.target.value)}
            />
          </Field>
          <Btn
            disabled={draft !== "" && (!Number.isFinite(+draft) || +draft < 0)}
            onClick={() =>
              put(
                "limits",
                project,
                draft === "" ? null : +draft,
                "project budget",
              )
            }
          >
            Save budget
          </Btn>
        </div>
      ) : (
        limit != null && <span>Budget · {format(limit)}</span>
      )}
      {!snapshot ? (
        <p>No totals recorded yet.</p>
      ) : (
        <>
          <div className="between">
            <strong>Approved and labor</strong>
            <strong>{format(snapshot.amount)}</strong>
          </div>
          <span>
            Labor · {format(snapshot.labor)} · Pending ·{" "}
            {format(snapshot.pending)}
          </span>
          {limit != null && (
            <span>
              {limit >= snapshot.amount ? "Remaining" : "Over budget"} ·{" "}
              {format(Math.abs(limit - snapshot.amount))}
            </span>
          )}
          {!!snapshot.unpriced && (
            <p role="status">
              {snapshot.unpriced} labor entries are missing a rate. Totals
              exclude them.
            </p>
          )}
          <small>
            Ledger revision {snapshot.revision} · {dates(snapshot.at)}
          </small>
        </>
      )}
    </section>
  );
}
export function Expenses() {
  const {
    d,
    modal,
    show,
    say,
    desk: { local, put, batch },
  } = use();
  const ctx = scopeData(d, modal.space, false);
  const [project, choose] = useState(ctx.projects[0]?.id),
    [mode, change] = useState("Expense"),
    [ledger, set] = useState(null),
    [busy, wait] = useState(false),
    [photo, attach] = useState(null);
  const [x, patch] = useState({
    date: day(),
    kind: "Item",
    item: "",
    qty: 1,
    price: 0,
  });
  const [last, remember] = useState(null),
    [error, fail] = useState("");
  const [worker, person] = useState(""),
    [unit, units] = useState("Hours"),
    [qty, amount] = useState("1");
  const members = pick(d.projects, project)?.participants || [];
  const chosen = members.includes(worker) ? worker : members[0];
  const rateKey = project + "/" + chosen + "/" + unit;
  const currentRate = local.rates?.[rateKey] ?? "";
  const [rate, rateChange] = useState(currentRate);
  useEffect(() => rateChange(currentRate), [rateKey, currentRate]);
  const summaryAvailable =
    manager || !!local.costs?.[project] || local.limits?.[project] != null;
  useEffect(() => {
    if (!manager || !ledger?.rows || ledger.scope !== "p/" + project) return;
    const { prices, ...totals } = budgetSnapshot(
      ledger.rows,
      local.prices?.[project] || {},
      local.rates || {},
      project,
      Object.fromEntries(members.map((k) => [k, d.people[k]])),
    );
    const previous = local.costs?.[project];
    if (
      previous?.revision === ledger.revision &&
      previous.amount === totals.amount &&
      previous.unpriced === totals.unpriced
    )
      return;
    batch(
      [
        ["prices", project, prices],
        [
          "costs",
          project,
          { ...totals, project, revision: ledger.revision, at: Date.now() },
        ],
      ],
      "ledger totals",
      true,
    );
  }, [ledger, project, currentRate]);
  const grants = local.accessDraft?.[project] || [];
  const [pay, setPay] = useState({ salary: "", days: "22", hours: "8" });
  const estimated =
    +pay.salary > 0 && +pay.days > 0 && +pay.hours > 0
      ? +pay.salary / +pay.days / (unit === "Days" ? 1 : +pay.hours)
      : 0;
  async function submit(op, extra = {}) {
    const token = op === "undo" ? last.token : crypto.randomUUID();
    wait(true);
    fail("");
    try {
      const receipt =
        op === "submit" && photo
          ? await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result);
              reader.onerror = reject;
              reader.readAsDataURL(photo);
            })
          : undefined;
      const res = await fetch(
        "/studio-api/ledger?" + new URLSearchParams({ as: id, project }),
        {
          method: "POST",
          headers: {
            "X-Portal-Studio": "1",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ...x,
            op,
            scope: "p/" + project,
            token,
            qty: +x.qty,
            price: +x.price,
            receipt,
            request: mode === "Request budget",
            revision: op === "undo" ? last.revision : ledger?.revision,
            ...extra,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) throw Error(data.error || "Could not save this entry.");
      if (op === "read") set(data);
      else if (op === "receipt") attach(data.receipt);
      else {
        remember(
          op === "undo" ? null : { token, revision: data.revision, project },
        );
        if (op === "submit") {
          patch({ ...x, item: "", price: 0, qty: 1 });
          attach(null);
          say("Sent to the project manager");
        } else {
          say(op === "undo" ? "Last change undone" : "Ledger updated");
          if (mode === "Review" || mode === "Labor") await submit("read");
        }
      }
    } catch (e) {
      fail(e.message || "Ledger unavailable. Try again.");
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    set(null);
    attach(null);
    fail("");
    if (project && ["Review", "Labor", "Budget"].includes(mode) && manager)
      submit("read");
  }, [mode, project]);
  if (!project) return <Empty>No project available for this expense.</Empty>;
  return (
    <fieldset className="stack spForm" disabled={busy}>
      <Field label="Charge to">
        <Select
          value={project}
          options={ctx.projects.map((p) => [p.id, p.path])}
          onChange={(p) => {
            setPay({ ...pay, salary: "" });
            choose(p);
          }}
        />
      </Field>
      <Tabs
        values={
          manager
            ? ["Expense", "Request budget", "Review", "Labor", "Budget"]
            : [
                "Expense",
                "Request budget",
                ...(summaryAvailable ? ["Budget"] : []),
              ]
        }
        active={mode}
        set={change}
      />
      {busy && <progress aria-label="Updating ledger" />}
      {error && (
        <div role="alert">
          {error}{" "}
          {["Review", "Labor", "Budget"].includes(mode) && manager && (
            <Btn onClick={() => submit("read")}>Reload</Btn>
          )}
        </div>
      )}
      {last?.project === project && (
        <Btn onClick={() => submit("undo")}>Undo last ledger change</Btn>
      )}
      {mode === "Budget" ? (
        <div className="stack">
          {summaryAvailable ? (
            <BudgetSummary project={project} />
          ) : (
            <Empty>Budget access unavailable</Empty>
          )}
          {manager && (
            <>
              <h3>Share totals with</h3>
              <p>
                Selected members can view budget totals in this browser. Rates,
                names and receipts stay in the manager view.
              </p>
              {members.map((k) => (
                <label className="deskCheck" key={k}>
                  <input
                    type="checkbox"
                    checked={grants.includes(k)}
                    onChange={(e) =>
                      put(
                        "accessDraft",
                        project,
                        e.target.checked
                          ? [...grants, k]
                          : grants.filter((u) => u !== k),
                        "budget access",
                      )
                    }
                  />
                  {name(k)}
                </label>
              ))}
            </>
          )}
        </div>
      ) : mode === "Labor" && manager ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            submit("labor", { item: name(chosen), kind: unit, qty: +qty });
          }}
        >
          <Field label="Project member">
            <Select
              value={chosen}
              options={members.map((k) => [k, name(k)])}
              onChange={(u) => {
                setPay({ ...pay, salary: "" });
                person(u);
              }}
            />
          </Field>
          <Field label="Work date">
            <input
              required
              type="date"
              value={x.date}
              onChange={(e) => patch({ ...x, date: e.target.value })}
            />
          </Field>
          <div className="fields">
            <Field label="Unit">
              <Select
                options={["Hours", "Days"]}
                value={unit}
                onChange={units}
              />
            </Field>
            <Field label="Quantity">
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={qty}
                onChange={(e) => amount(e.target.value)}
              />
            </Field>
          </div>
          <details>
            <summary>Estimate a rate from monthly pay</summary>
            <p>
              Use sample figures. The calculator does not save salary
              information.
            </p>
            <div className="fields">
              {Object.entries({
                salary: "Monthly pay (BDT)",
                days: "Paid days a month",
                hours: "Hours per day",
              }).map(([k, label]) => (
                <label key={k} className="field">
                  <span>{label}</span>
                  <input
                    type="number"
                    min={0.01}
                    step="any"
                    value={pay[k]}
                    onChange={(e) => setPay({ ...pay, [k]: e.target.value })}
                  />
                </label>
              ))}
            </div>
            <Btn
              disabled={!estimated}
              onClick={() => rateChange(estimated.toFixed(2))}
            >
              Use {estimated.toFixed(2)} BDT per{" "}
              {unit === "Days" ? "day" : "hour"}
            </Btn>
          </details>
          <Field label="Rate per unit (BDT)">
            <input
              type="number"
              min={0}
              step="0.01"
              value={rate}
              onChange={(e) => rateChange(e.target.value)}
            />
          </Field>
          <Btn
            disabled={
              String(currentRate) === String(rate) ||
              +rate < 0 ||
              !Number.isFinite(+rate)
            }
            onClick={() =>
              put("rates", rateKey, rate === "" ? null : rate, "labor rate")
            }
          >
            Save rate
          </Btn>
          <small>
            Save the rate before posting. Existing priced labor keeps its booked
            rate. Use sample figures on shared computers.
          </small>
          <p>
            Estimate · {(+qty * +rate).toLocaleString()} BDT. Only the member,
            date, unit and quantity will be posted.
          </p>
          <button
            className="btn primary"
            disabled={
              !ledger || !chosen || String(currentRate) !== String(rate)
            }
          >
            Post labor
          </button>
        </form>
      ) : mode === "Review" ? (
        <div className="spStack">
          {typeof photo === "string" && (
            <img alt="Saved receipt" style={{ maxWidth: "100%" }} src={photo} />
          )}
          {ledger?.rows.map((r) => (
            <div key={r.id} className="spStack spRole">
              <b>
                {r.item} · {r.qty} × {r.price ?? r.kind}
              </b>
              <small>
                {r.request ? "Budget request" : r.kind} · {r.by} ·{" "}
                {dates(r.date)} ·{" "}
                {r.pending ? "Pending" : r.declined ? "Declined" : "Approved"}
              </small>
              <div className="spBar">
                {!r.pending && (
                  <Btn
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm("Remove this ledger entry?"))
                        submit("remove", { id: r.id });
                    }}
                  >
                    Remove
                  </Btn>
                )}
                {r.receipt && (
                  <Btn
                    disabled={busy}
                    onClick={() => submit("receipt", { id: r.id })}
                  >
                    Receipt
                  </Btn>
                )}
                {r.pending && (
                  <>
                    <Btn
                      disabled={busy}
                      onClick={() => submit("decline", { id: r.id })}
                    >
                      Decline
                    </Btn>
                    <Btn
                      className="primary"
                      disabled={busy}
                      onClick={() => submit("approve", { id: r.id })}
                    >
                      Approve
                    </Btn>
                  </>
                )}
              </div>
            </div>
          ))}
          {ledger && !ledger.rows.length && (
            <Empty>No expenses or budget requests.</Empty>
          )}
        </div>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            submit("submit");
          }}
        >
          <div className="spFields">
            <Field label="Date">
              <input
                required
                type="date"
                value={x.date}
                onChange={(e) => patch({ ...x, date: e.target.value })}
              />
            </Field>
            <Field label="Type">
              <Select
                value={x.kind}
                options={["Item", "Service"]}
                onChange={(kind) => patch({ ...x, kind })}
              />
            </Field>
          </div>
          <Field label="Description">
            <input
              required
              value={x.item}
              onChange={(e) => patch({ ...x, item: e.target.value })}
            />
          </Field>
          <div className="spFields">
            {["qty", "price"].map((k) => (
              <Field key={k} label={k === "qty" ? "Quantity" : "Unit price"}>
                <input
                  required
                  type="number"
                  step="0.01"
                  min={k === "qty" ? 0.01 : 0}
                  value={x[k]}
                  onChange={(e) => patch({ ...x, [k]: e.target.value })}
                />
              </Field>
            ))}
          </div>
          <Field label="Receipt (optional, up to 1.3 MB)">
            <input
              key={last?.token || "new"}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => attach(e.target.files[0])}
            />
          </Field>
          <button
            className="btn primary"
            disabled={busy || photo?.size > 1300000}
          >
            Submit for review · {(x.qty * x.price).toLocaleString()}
          </button>
        </form>
      )}
    </fieldset>
  );
}

export function SpaceIdentity({ ctx }) {
  const { d } = use(),
    opts = ctx.space.settings,
    f = pick(d.files, opts.cover);
  if (!f) return null;
  return (
    <img
      className="spCover"
      alt=""
      src={fileUrl(f)}
    />
  );
}
