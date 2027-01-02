import { useEffect, useState } from "react";
import { Btn, Field } from "../form-controls";
import { usePortalSession, accessProblem } from "../session-ui";
import { allPages } from "./client.mjs";
import { useCommand } from "./tasks";

function addDays(day, n) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

function Notes({ space, day, person }) {
  const { client } = usePortalSession();
  const [text, edit] = useState("");
  const [notes, show] = useState([]);
  const [error, warn] = useState("");
  const [revision, refresh] = useState(0);
  const { submit, blocked, notice } = useCommand(() => {
    edit("");
    refresh((n) => n + 1);
  });
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    allPages(
      (q, o) => client.listStaffNotes(space.division_id, person, q, o),
      {},
      signal,
    )
      .then((rows) => {
        if (!signal.aborted) {
          show(rows);
          warn("");
        }
      })
      .catch((e) => {
        if (!signal.aborted) {
          show([]);
          warn(accessProblem(e));
        }
      });
    return () => controller.abort();
  }, [client, space.division_id, person, revision]);
  return (
    <details>
      <summary>Restricted staff notes</summary>
      <div className="stack">
        <p>Only current leads for this division can read these notes.</p>
        <Field label={"Planning note for " + day}>
          <textarea
            maxLength={3000}
            value={text}
            onChange={(e) => edit(e.target.value)}
          />
        </Field>
        <Btn
          disabled={blocked || !text.trim()}
          onClick={() =>
            submit((o) =>
              client.addStaffNote(space.division_id, person, { day, text }, o),
            )
          }
        >
          Add staff note
        </Btn>
        {notice}
        {error && <p role="alert">{error}</p>}
        {notes.map((n) => (
          <article key={n.id}>
            <strong>
              {n.day} ·{" "}
              {space.people.find((p) => p.id === n.author)?.display_name ||
                "Former member"}
            </strong>
            <p>{n.text}</p>
          </article>
        ))}
      </div>
    </details>
  );
}

const hours = (r) =>
  r.kind === "absence" ? "Absent" : r.start + " – " + r.end;

function Week({ space, data, week, reload }) {
  const { client } = usePortalSession();
  const [rows, change] = useState(() =>
    data.rows.map(({ day, person_id, kind, start, end }) => ({
      day,
      person_id,
      kind,
      start,
      end,
    })),
  );
  const [person, select] = useState(space.people[0]?.id || "");
  const [date, pick] = useState(week);
  const [start, from] = useState("09:00");
  const [end, until] = useState("18:00");
  const [review, preview] = useState(null);
  const { submit, notice, blocked } = useCommand(reload);
  const head = data.weeks[0];
  function set(kind) {
    const next = rows.filter((r) => r.person_id !== person || r.day !== date);
    if (kind)
      next.push({
        person_id: person,
        day: date,
        kind,
        start: kind === "work" ? start : null,
        end: kind === "work" ? end : null,
      });
    change(next.sort((a, b) => a.day.localeCompare(b.day)));
  }
  const summary = (
    <div className="connectedList">
      {rows.map((r) => (
        <div key={r.person_id + r.day}>
          <strong>
            {space.people.find((p) => p.id === r.person_id)?.display_name} ·{" "}
            {r.day}
          </strong>
          <span>{hours(r)}</span>
        </div>
      ))}
      {!rows.length && <p>No planned work or absences for this week.</p>}
    </div>
  );
  if (review)
    return (
      <div className="stack">
        <h3>Review this week</h3>
        {summary}
        <p>
          {review === "published"
            ? "Replace the whole published week with these entries. Days omitted from this list will be cleared."
            : "Save the whole week for division leads. The published plan stays in place."}
        </p>
        <div className="row wrap">
          <Btn
            disabled={blocked}
            onClick={() =>
              submit((o) =>
                client.saveShiftPlan(
                  space.division_id,
                  week,
                  {
                    base_version: head.version,
                    policy_version: data.policy_version,
                    state: review,
                    rows,
                  },
                  o,
                ),
              )
            }
          >
            {review === "published" ? "Publish week" : "Save plan draft"}
          </Btn>
          <Btn disabled={blocked} onClick={() => preview(null)}>
            Back
          </Btn>
        </div>
        {notice}
      </div>
    );
  return (
    <div className="stack">
      <strong>
        {head.has_draft ? "Team draft" : "Published view"} · v{head.version}
      </strong>
      {summary}
      <div className="row wrap">
        <Field label="Plan for">
          <select value={person} onChange={(e) => select(e.target.value)}>
            {space.people.map((p) => (
              <option value={p.id} key={p.id}>
                {p.display_name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Planning date">
          <select value={date} onChange={(e) => pick(e.target.value)}>
            {Array.from({ length: 7 }, (_, i) => (
              <option key={i}>{addDays(week, i)}</option>
            ))}
          </select>
        </Field>
      </div>
      <div className="row wrap">
        <Field label="Start time">
          <input
            type="time"
            value={start}
            onChange={(e) => from(e.target.value)}
          />
        </Field>
        <Field label="End time">
          <input
            type="time"
            value={end}
            onChange={(e) => until(e.target.value)}
          />
        </Field>
        <Btn
          disabled={!person || !start || !end || end <= start}
          onClick={() => set("work")}
        >
          Set hours
        </Btn>
        <Btn disabled={!person} onClick={() => set("absence")}>
          Plan absence
        </Btn>
        <Btn disabled={!person} onClick={() => set(null)}>
          Clear day
        </Btn>
      </div>
      <div className="row wrap">
        <Btn onClick={() => preview("draft")}>Review draft</Btn>
        <Btn onClick={() => preview("published")}>Review week</Btn>
      </div>
      {person && (
        <Notes key={person} space={space} person={person} day={date} />
      )}
    </div>
  );
}

export function Planning({ day, space }) {
  const { client } = usePortalSession();
  const [week, move] = useState(() =>
    addDays(day, -((new Date(day).getUTCDay() + 6) % 7)),
  );
  const [data, show] = useState(null);
  const [error, warn] = useState("");
  const [revision, bump] = useState(0);
  const reload = () => {
    show(null);
    bump((n) => n + 1);
  };
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    client
      .listPlannedShifts(
        {
          start: week,
          end: addDays(week, 6),
          division_id: space?.division_id,
          state: space ? "working" : "published",
        },
        { signal },
      )
      .then((value) => {
        if (!signal.aborted) {
          show(value);
          warn("");
        }
      })
      .catch((e) => {
        if (!signal.aborted) {
          show(null);
          warn(accessProblem(e));
        }
      });
    return () => controller.abort();
  }, [week, client, space, revision]);
  return (
    <div className="stack">
      <p>Scheduled hours use Dhaka time. Attendance is recorded separately.</p>
      <div className="row wrap">
        <Btn
          onClick={() => {
            show(null);
            move(addDays(week, -7));
          }}
        >
          Previous week
        </Btn>
        <strong>
          {week} to {addDays(week, 6)}
        </strong>
        <Btn
          onClick={() => {
            show(null);
            move(addDays(week, 7));
          }}
        >
          Next week
        </Btn>
      </div>
      {error && <p role="alert">{error}</p>}
      {data &&
        (space ? (
          <Week space={space} week={week} data={data} reload={reload} />
        ) : (
          <>
            {!data.rows.length && <p>No published shifts.</p>}
            {data.rows.map((row) => (
              <p key={row.division_id + row.day}>
                {row.day} · {hours(row)}
              </p>
            ))}
          </>
        ))}
    </div>
  );
}

export function SchedulePanel({ day, space }) {
  const [open, expand] = useState(false);
  return (
    <details onToggle={(e) => expand(e.currentTarget.open)}>
      <summary>{space ? "Work calendar" : "My planned shifts"}</summary>
      {open && <Planning day={day} space={space} />}
    </details>
  );
}
