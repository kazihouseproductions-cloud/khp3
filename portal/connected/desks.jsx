import { useState, useEffect } from "react";
import { usePortalSession, accessProblem } from "../session-ui";
import { Field, Btn } from "../form-controls";
import { weeksFor, addDays } from "../calendar.mjs";
import { allPages } from "./client.mjs";

function Dates({ week, set, day }) {
  return (
    <div className="row wrap">
      <Btn onClick={() => set(addDays(week, -7))}>Previous week</Btn>
      <span>
        {week} – {addDays(week, 6)}
      </span>
      <Btn onClick={() => set(addDays(week, 7))}>Next week</Btn>
      <Btn onClick={() => set(weeksFor(day, "Week")[0][0])}>This week</Btn>
    </div>
  );
}

function Links({ rows }) {
  const route = { plan: "Plans", person: "Members", task: "Tasks" };
  return (
    <div className="connectedList">
      {rows.map((r) => (
        <a key={r.kind + r.id} href={"#/" + route[r.kind] + "/" + r.id}>
          <strong>{r.title}</strong>
          <span>
            {r.kind === "person"
              ? r.count +
                " active · " +
                r.overdue +
                " overdue · " +
                r.hours.toFixed(1) +
                " estimated hours"
              : r.reason + (r.due ? " · " + r.due : "")}
          </span>
        </a>
      ))}
      {!rows.length && <p>Nothing here for this selection.</p>}
    </div>
  );
}

function Agenda({ day }) {
  const { client } = usePortalSession();
  const [week, set] = useState(weeksFor(day, "Week")[0][0]),
    [month, pick] = useState(day.slice(0, 7)),
    [view, group] = useState("stage");
  const [desk, show] = useState(null),
    [error, warn] = useState("");
  useEffect(() => {
    const ac = new AbortController();
    show(null);
    warn("");
    client
      .getMyDesk(
        {
          week,
          month: month + "-01",
          view,
          timezone:
            Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Dhaka",
        },
        { signal: ac.signal },
      )
      .then((data) => {
        if (!ac.signal.aborted) show(data);
      })
      .catch((e) => {
        if (!ac.signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client, week, month, view]);
  return (
    <div className="stack">
      <Dates week={week} set={set} day={day} />
      {error && <p role="alert">{error}</p>}
      {desk && (
        <>
          <div className="row wrap">
            <strong>
              {desk.active} active · {desk.overdue} overdue
            </strong>
            <a href="#/Notifications">{desk.unread} unread alerts</a>
          </div>
          <h3>Schedule</h3>
          {desk.schedule.map((e) => (
            <a
              key={e.kind + e.id}
              href={e.kind === "task" ? "#/Tasks/" + e.id : "#/Calendar"}
            >
              {e.start} {e.time}
              {e.until ? " – " + e.until : ""} · {e.title}
            </a>
          ))}
          {!desk.schedule.length && <p>Nothing scheduled this week.</p>}
          <h3>Deadlines</h3>
          <Links rows={desk.deadlines} />
          <h3>Handoffs and reviews</h3>
          <Links rows={desk.incoming} />
          <h3>Monthly output</h3>
        </>
      )}
      <div className="fields">
        <Field label="Output month">
          <input
            type="month"
            value={month}
            onChange={(e) => {
              if (e.target.value) pick(e.target.value);
            }}
          />
        </Field>
        <Field label="Group output">
          <select value={view} onChange={(e) => group(e.target.value)}>
            <option value="stage">Stage</option>
            <option value="level">Level</option>
          </select>
        </Field>
      </div>
      {desk && !desk.output.length && (
        <p>No credited footage for this month.</p>
      )}
      {desk?.output.map((g) => (
        <div className="stack" key={g.label}>
          <strong>
            {g.label} · {g.seconds.toFixed(2)} seconds · {g.hours.toFixed(2)}{" "}
            estimated hours
          </strong>
          {g.tasks.map((id, i) => (
            <a key={id} href={"#/Tasks/" + id}>
              Open credited task {i + 1}
            </a>
          ))}
        </div>
      ))}
    </div>
  );
}

export function MyWeek({ day }) {
  const [open, toggle] = useState(false);
  return (
    <details onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>My week</summary>
      {open && <Agenda day={day} />}
    </details>
  );
}

const queues = {
  reviews: "Pending reviews",
  handoffs: "Active handoffs",
  plan: "Needs planning",
  workload: "Active workload",
  week: "Scheduled work",
};
export function Supervision({ members, teams, day }) {
  const { client } = usePortalSession();
  const [week, set] = useState(weeksFor(day, "Week")[0][0]),
    [queue, choose] = useState("reviews"),
    [person, pick] = useState(""),
    [team, group] = useState("");
  const [rows, show] = useState(null),
    [error, warn] = useState("");
  useEffect(() => {
    const ac = new AbortController();
    show(null);
    warn("");
    allPages(
      client.getSupervision,
      { week, queue, person_id: person || null, team_id: team || null },
      ac.signal,
    )
      .then((data) => {
        if (!ac.signal.aborted) show(data);
      })
      .catch((e) => {
        if (!ac.signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client, week, queue, person, team]);
  return (
    <div className="stack">
      <h1>Supervision</h1>
      <div className="fields">
        <Field label="Show queue">
          <select value={queue} onChange={(e) => choose(e.target.value)}>
            {Object.entries(queues).map(([key, label]) => (
              <option value={key} key={key}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Person">
          <select value={person} onChange={(e) => pick(e.target.value)}>
            <option value="">Everyone</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.display_name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Team">
          <select value={team} onChange={(e) => group(e.target.value)}>
            <option value="">All teams</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {queue === "week" && <Dates week={week} set={set} day={day} />}
      {error && <p role="alert">{error}</p>}
      {rows && (
        <>
          <h2>{queues[queue]}</h2>
          <Links rows={rows} />
        </>
      )}
    </div>
  );
}
