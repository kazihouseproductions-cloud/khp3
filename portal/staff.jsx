import { useState } from "react";
import { ArrowUpRight, Download, Plus } from "lucide-react";
import {
  use,
  id,
  name,
  people,
  me,
  Btn,
  Field,
  Select,
  Heading,
  Empty,
  Avatar,
  dates,
  time,
  plural,
  matches,
} from "./shared";
import { day } from "./business-date.mjs";
import "./staff.css";

const hm = (m) => Math.floor(m / 60) + "h " + (m % 60) + "m";
export function EditProfile() {
  const { d, send, show, busy } = use();
  const [display, setDisplay] = useState(me.name),
    [bio, setBio] = useState(me.bio || "");
  const [version] = useState(d.orgVersion),
    [error, warn] = useState("");
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        warn("");
        if (
          await send(
            { op: "profile", name: display, bio, version },
            "Profile updated",
            null,
            undefined,
            warn,
          )
        )
          show(null);
      }}
    >
      <Field label="Display name">
        <input
          required
          maxLength={80}
          value={display}
          onChange={(e) => setDisplay(e.target.value)}
        />
      </Field>
      <Field label="About me">
        <textarea
          maxLength={220}
          rows={3}
          placeholder="Skills, focus or when to reach you"
          value={bio}
          onChange={(e) => setBio(e.target.value)}
        />
      </Field>
      <small>
        Visible to people you work with. Your assignments and previous mentions
        stay linked to your account.
      </small>
      <div className="staffInset">
        <b>
          {me.role} · {me.team}
        </b>
        <small>
          {me.accessRole} access
          {d.personal?.email ? " · " + d.personal.email : ""}
        </small>
        <small>Admins manage job titles, departments and permissions.</small>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="row end">
        <Btn onClick={() => show(null)}>Cancel</Btn>
        <Btn
          type="submit"
          className="primary"
          disabled={
            busy ||
            !display.trim() ||
            (me.name === display.trim() && bio.trim() === me.bio)
          }
        >
          Save profile
        </Btn>
      </div>
    </form>
  );
}

export function StaffMetrics({ person }) {
  const { d, go } = use(),
    s = d.summaries?.[person];
  if (!s) return null;
  const { shift } = s;
  return (
    <div className="staffMetrics">
      <div className="staffSplit">
        <div>
          <small>Attendance</small>
          <strong>{shift?.state || "Exempt"}</strong>
          {shift ? (
            <small>
              {shift.lastDay ? [shift.mode,dates(shift.lastDay)].filter(Boolean).join(" · ") : shift.last
                ? [shift.mode, dates(shift.last), time(shift.last)].join(" · ")
                : "No punches yet"}
            </small>
          ) : (
            <small>Attendance isn’t required</small>
          )}
          {process.env.KHP_AUTH && shift?.finished!=null && <small>{plural(shift.finished,"completed shift")} · Last 30 days</small>}
          {shift && (
            <small>
              {shift.days
                ? hm(shift.minutes) +
                  " across " +
                  plural(shift.days, "day") +
                  " · Last 30 days"
                : "No completed shifts in 30 days"}
            </small>
          )}
        </div>
        <div>
          <small>Delivery rating</small>
          <strong>{s.average === "—" ? "Unrated" : s.average}</strong>
          <small>
            {s.count
              ? plural(s.count, "completed task")
              : "No dated deliveries yet"}
          </small>
          <small>Across visible projects</small>
        </div>
      </div>
      <details>
        <summary>How these are calculated</summary>
        <p>
          Attendance includes completed shifts by start date in Dhaka. Open
          shifts and unresolved punches are excluded. Completed tasks earn 110%
          for early submission, 100% on time, then lose 10 points per day to a
          minimum of zero. Attempts are averaged per task. Attendance has no
          effect on the rating.
        </p>
      </details>
      {id === person && shift && (
        <button className="staffLink" onClick={() => go("Attendance")}>
          Attendance history <ArrowUpRight size={14} />
        </button>
      )}
    </div>
  );
}

export function StaffLine({ person }) {
  const s = use().d.summaries?.[person];
  if (!s) return null;
  return (
    <span className="staffLine">
      <span data-on={s.shift?.state === "On shift"}>
        {s.shift?.state === "On shift"
          ? s.shift.mode + " · On shift"
          : s.shift?.state || "Exempt"}
      </span>
      <span>{s.count ? "Delivery " + s.average : "Unrated"}</span>
    </span>
  );
}

export function TeamReview() {
  const { d, go } = use();
  const [query, find] = useState(""),
    [team, setTeam] = useState("");
  const leads = d.teams.filter((t) => t.leads.includes(id) || d.admin);
  const members = Object.keys(d.summaries).filter((k) => k !== id);
  const visible = members.filter(
    (k) =>
      matches(name(k) + " " + people[k].role, query) &&
      (!team ||
        (team === "direct"
          ? d.directReports.includes(k)
          : leads.find((t) => t.id === team)?.members.includes(k))),
  );
  return (
    <section className="panel box stack">
      <div className="between wrap">
        <h2>
          Team overview <em>{visible.length}</em>
        </h2>
        <small>{d.admin ? "Active staff" : "Only people you manage"}</small>
      </div>
      <div className="staffSplit staffTools">
        <input
          aria-label="Find a team member"
          type="search"
          placeholder="Search by name or position"
          value={query}
          onChange={(e) => find(e.target.value)}
        />
        <Select
          value={team}
          label="Review team"
          first={d.admin ? "All staff" : "All my teams"}
          options={[
            ["direct", "Direct reports"],
            ...leads.map((t) => [t.id, t.name]),
          ]}
          onChange={setTeam}
        />
      </div>
      {!visible.length && <Empty>No people match these filters.</Empty>}
      <div>
        {visible.map((k) => (
          <button
            key={k}
            className="staffReview"
            onClick={() => go("Members", k)}
          >
            <Avatar u={k} s={30} />
            <span>
              <b>{name(k)}</b>
              <small>
                {people[k].role} · {people[k].team}
              </small>
            </span>
            <StaffLine person={k} />
            <ArrowUpRight size={15} />
          </button>
        ))}
      </div>
      {d.admin && (
        <div>
          <Btn onClick={() => go("Admin", "Users", "new")} icon={Plus}>
            Add user
          </Btn>
        </div>
      )}
    </section>
  );
}

const money = (n) =>
  new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
    maximumFractionDigits: 2,
  }).format(n / 100);
function exportRows(rows) {
  const safe = (v) => {
    let s = String(v);
    return (
      '"' + (/^[=+@\-\t\r]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"'
    );
  };
  const csv = [
    ["Date", "Type", "Category", "Description", "BDT", "Status", "Void reason"],
    ...rows.map((r) => [
      r.date,
      r.kind,
      r.category,
      r.note,
      (r.cents / 100).toFixed(2),
      r.voided ? "Void" : "Posted",
      r.voided?.reason || "",
    ]),
  ]
    .map((row) => row.map(safe).join(","))
    .join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "Accounts-" + day() + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function Accounts() {
  const { d, open, remote } = use();
  const [exporting, confirmExport] = useState(false);
  const [month, select] = useState(day().slice(0, 7)),
    [query, filter] = useState("");
  if (!d.finance) return <Empty>Page unavailable.</Empty>;
  const rows = d.finance.entries
    .filter(
      (r) =>
        (!month || r.date.startsWith(month)) &&
        matches([r.category, r.note, r.kind].join(" "), query),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const sum = (k) =>
    rows.reduce((s, r) => (!r.voided && r.kind === k ? s + r.cents : s), 0);
  const income = sum("Income"),
    expenses = sum("Expense");
  return (
    <>
      <Heading
        sub="Private cashbook · BDT"
        actions={
          <>
            <Btn
              icon={Download}
              disabled={!rows.length || (process.env.KHP_AUTH && !!query)}
              title={process.env.KHP_AUTH && query ? "Clear the search to export the selected month" : undefined}
              onClick={() => process.env.KHP_AUTH ? confirmExport(true) : exportRows(rows)}
            >
              Export CSV
            </Btn>
            <Btn
              icon={Plus}
              className="primary"
              onClick={() => open("New entry")}
            >
              New entry
            </Btn>
          </>
        }
      >
        Accounts
      </Heading>
      {process.env.KHP_AUTH && exporting && <CashExport month={month} close={() => confirmExport(false)} />}
      {process.env.KHP_AUTH && d.cashExport && <remote.Export key={d.cashExport.id} initial={d.cashExport} />}
      <div className="panel box stack">
        <div className="between wrap">
          <div className="spBar">
            <input
              type="month"
              aria-label="Entry month"
              value={month}
              onChange={(e) => select(e.target.value)}
            />
            <Btn onClick={() => select(month ? "" : day().slice(0, 7))}>
              {month ? "All dates" : "This month"}
            </Btn>
          </div>
          <input
            type="search"
            className="cashSearch"
            aria-label="Search accounts"
            placeholder="Search entries"
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
        </div>
        <div className="cashTotals">
          {[
            ["Income", income],
            ["Expenses", expenses],
            ["Net", income - expenses],
          ].map(([n, v]) => (
            <div key={n}>
              <small>{n}</small>
              <strong>{money(v)}</strong>
            </div>
          ))}
        </div>
        <small>
          Totals follow these filters and exclude voids. Project expense
          requests are separate.
        </small>
        <div>
          {rows.map((r) => (
            <div className="spLine cashLine" key={r.id}>
              <span className="spFill">
                {r.note}
                <small>
                  {dates(r.date, {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}{" "}
                  · {r.kind} · {r.category}
                </small>
                {r.voided && (
                  <small>
                    Voided · {dates(r.voided.at)} · {r.voided.reason}
                  </small>
                )}
              </span>
              <b style={{ textDecoration: r.voided ? "line-through" : "none" }}>
                {money(r.cents)}
              </b>
              {!r.voided && (
                <Btn
                  className="ghost"
                  onClick={() => open("Void entry", { entry: r.id })}
                >
                  Void
                </Btn>
              )}
            </div>
          ))}
        </div>
        {!rows.length && (
          <Empty>
            {query || d.finance.entries.length
              ? "No entries match. Change the month or search."
              : "Add your first income or expense to start the cashbook."}
          </Empty>
        )}
      </div>
    </>
  );
}

function CashExport({ month, close }) {
  const { send, busy } = use();
  const [error, warn] = useState("");
  return <form className="panel box stack" onSubmit={async e => {
    e.preventDefault();
    const password = e.currentTarget.elements.password.value;
    e.currentTarget.reset();
    const range = {};
    if (month) {
      range.start = month + "-01";
      const [year, m] = month.split("-").map(Number);
      range.end = new Date(Date.UTC(year, m, 0)).toISOString().slice(0,10);
    }
    if (await send({ op: "journal", export: range, password }, null, null, undefined, warn)) close();
  }}>
    <h3>Export {month || "all entries"} · CSV</h3>
    <Field label="Current password">
      <input required type="password" autoComplete="current-password" name="password" />
    </Field>
    {error && <p role="alert">{error}</p>}
    <div className="row">
      <Btn onClick={close}>Cancel</Btn>
      <Btn disabled={busy} type="submit" className="primary">Prepare export</Btn>
    </div>
  </form>;
}

export function JournalForm() {
  const { modal, d, send, show, busy } = use();
  const [kind, choose] = useState("Expense"),
    [error, warn] = useState("");
  const entry = d.finance?.entries.find((r) => r.id === modal.entry);
  if (!d.finance || (modal.entry && !entry))
    return <Empty>Entry unavailable.</Empty>;
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget));
        const payload = entry
          ? { void: entry.id, reason: f.reason, ...(process.env.KHP_AUTH ? { password: f.password } : {}) }
          : { ...f, kind, cents: Math.round(Number(f.amount) * 100) };
        if (process.env.KHP_AUTH && entry) e.currentTarget.elements.password.value = "";
        if (
          await send(
            { op: "journal", ...payload },
            "Cashbook saved",
            null,
            undefined,
            warn,
          )
        )
          show(null);
      }}
    >
      {entry ? (
        <>
          <p>
            {entry.note} · {money(entry.cents)}. The entry stays in history and
            is excluded from totals.
          </p>
          <Field label="Reason for voiding">
            <input required name="reason" maxLength={160} />
          </Field>
          {process.env.KHP_AUTH && <Field label="Current password">
            <input required type="password" autoComplete="current-password" name="password" />
          </Field>}
        </>
      ) : (
        <>
          <div className="staffSplit">
            <Field label="Type">
              <Select
                value={kind}
                onChange={choose}
                options={["Expense", "Income"]}
              />
            </Field>
            <Field label="Amount in BDT">
              <input
                name="amount"
                required
                type="number"
                min="0.01"
                step="0.01"
                max="10000000000"
              />
            </Field>
          </div>
          <Field label="Date">
            <input
              type="date"
              name="date"
              required
              defaultValue={day()}
              max={day()}
            />
          </Field>
          <Field label="Category">
            <input
              name="category"
              placeholder="e.g. Equipment rental"
              maxLength={52}
              required
            />
          </Field>
          <Field label="Description">
            <input name="note" required maxLength={160} />
          </Field>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="between">
        <Btn onClick={() => show(null)}>Cancel</Btn>
        <Btn type="submit" disabled={busy} className="primary">
          {entry ? "Void entry" : "Save entry"}
        </Btn>
      </div>
    </form>
  );
}
