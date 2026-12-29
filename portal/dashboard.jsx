// @ts-check
import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Settings2,
  Database,
  Plus,
} from "lucide-react";
import {
  use,
  id,
  manager,
  pick,
  name,
  dates,
  Btn,
  Heading,
  Field,
  Tabs,
  Select,
  Empty,
  Avatar,
  pathOf,
  useViewSetting,
} from "./shared";
import { TaskSymbol } from "./task-symbol";
import { day } from "./seed.mjs";
import { addDays, weeksFor, intersects } from "./calendar.mjs";
import { deliveries, pendingExtension, taskRoute } from "./task-work.mjs";
import { nextActor, requestTitle } from "./requests.mjs";
import { isDone, unplanned } from "./space-shared";
import {
  scoreWorkbook,
  download,
  scoreAttempts,
  routedPosts,
} from "./desk-data.mjs";
import { DeskUndo, PersonFilter } from "./desk-local";

import { ReviewQueue } from "./qboard-flow";
import {
  averageScore,
  productionOutput,
  responsible,
} from "./qboard-model.mjs";
export function scoreRow(t, options = {}) {
  const attempts = deliveries(t)
    .filter((r) => r.at && (r.due || t.due))
    .map((r) => ({ id: r.id, date: day(r.at), due: r.due || t.due }));
  return { t, ...scoreAttempts(attempts, options) };
}

function assignments(d, k, local) {
  return d.tasks.filter(
    (t) => responsible(t, local.plans?.[t.id], k) && !isDone(d, t),
  );
}
function teamIds(d) {
  return Object.keys(d.summaries).filter((k) => d.people[k]);
}

function adjustedAverage(d, local, person) {
  return averageScore(
    d.tasks
      .filter((t) => t.owner === person && isDone(d, t))
      .map((t) => scoreRow(t, local.scores?.[t.id])),
  );
}
function Agenda({ person }) {
  const {
    d,
    go,
    open,
    desk: { local },
  } = use();
  const [date, change] = useViewSetting("agendaDay", day());
  const [month, setMonth] = useViewSetting("outputMonth", day().slice(0, 7));
  const week = weeksFor(date, "Week")[0],
    work = assignments(d, person, local);
  const shift = d.summaries[person]?.shift;
  const shots = d.tasks.flatMap((t) => {
    const plan = local.plans?.[t.id];
    if (!plan) return [];
    const saved = productionOutput(plan, person)
      .filter((c) => day(c.at).startsWith(month))
      .map((c) => ({ ...c, t }));
    const delivered = deliveries(t).at(-1)?.at;
    if (
      isDone(d, t) &&
      delivered &&
      day(delivered).startsWith(month) &&
      plan.seconds &&
      !plan.credits?.some((c) => c.index === (plan.history?.length || 0))
    ) {
      const members = pick(d.projects, t.project).participants;
      const who = [
        ...new Set(
          plan.stageOwner
            ? [plan.stageOwner]
            : [t.owner, ...(plan.helpers || [])],
        ),
      ].filter((k) => members.includes(k));
      if (who.includes(person))
        saved.push({
          t,
          stage: plan.stage || "Unspecified",
          level: plan.level || "Unspecified",
          seconds: plan.seconds / who.length,
          hours: (+plan.hours || 0) / who.length,
        });
    }
    return saved;
  });
  const total = shots.reduce((sum, r) => sum + r.seconds, 0);
  const [by, group] = useState("Stage");
  const output = new Map();
  for (const r of shots) {
    const key = r[by.toLowerCase()];
    output.set(key, (output.get(key) || 0) + r.seconds);
  }
  const shifts = Object.entries(d.spaces).flatMap(([key, s]) => {
    const entry = s.shifts?.[person + "/" + date];
    if (!entry) return [];
    return [
      (pick(key.startsWith("p:") ? d.projects : d.teams, key.slice(2))?.name ||
        "Work") +
        " · " +
        (entry.absent ? "Absent" : entry.start + " – " + entry.end),
    ];
  });
  const upcoming = work.filter((t) => intersects(t, date));
  const late = work.filter((t) => t.due && t.due < day());
  const alerts = routedPosts(d.posts, Object.values(local.rules || {})).filter(
    (m) => m.author !== id && !d.read.includes(m.id),
  );
  return (
    <>
      <div className="deskSplit">
        <section>
          <div className="between">
            <h2>{dates(date, { month: "long", year: "numeric" })}</h2>
            <div className="row">
              <Btn
                icon={ChevronLeft}
                label="Previous week"
                onClick={() => change(addDays(date, -7))}
              />
              <Btn onClick={() => change(day())}>Today</Btn>
              <Btn
                icon={ChevronRight}
                label="Next week"
                onClick={() => change(addDays(date, 7))}
              />
            </div>
          </div>
          <div className="deskWeek">
            {week.map((k) => {
              const n = work.filter((t) => intersects(t, k)).length;
              return (
                <button
                  key={k}
                  aria-label={dates(k) + " · " + n + " assignments"}
                  aria-pressed={k === date}
                  onClick={() => change(k)}
                >
                  <small>{dates(k, { weekday: "short" })}</small>
                  <strong>{Number(k.slice(-2))}</strong>
                  <span>{n || "–"}</span>
                </button>
              );
            })}
          </div>
          <div className="between">
            <h3>
              {dates(date)} · {upcoming.length} scheduled
            </h3>
            <Btn className="ghost" onClick={() => go("Calendar", date)}>
              Calendar
            </Btn>
          </div>
          {person === id &&
            Object.values(local.markers || {})
              .filter(
                (m) =>
                  m.remind &&
                  m.date === date &&
                  (!m.project || pick(d.projects, m.project)),
              )
              .map((m) => (
                <button
                  key={m.id}
                  className="deskLine"
                  onClick={() => open("Calendar marker", { marker: m.id })}
                >
                  {m.calendar} · {m.title}
                </button>
              ))}
          {person === id && <ReviewQueue personal />}
          <WorkLinks tasks={upcoming} empty="No work scheduled for this day" />
          {!!late.length && (
            <>
              <h3 className="dashboardDivider">Overdue</h3>
              <WorkLinks tasks={late} />
            </>
          )}
        </section>
        <section className="deskSide">
          <h2>{name(person)}</h2>
          <p>
            {shift
              ? shift.state +
                " · " +
                shift.days +
                " days worked in the last 30 days"
              : "Attendance not required"}
          </p>
          {shifts.map((s, i) => (
            <p key={i}>{s}</p>
          ))}
          <div className="deskStats">
            <button onClick={() => go("My tasks", "Sheet", person)}>
              <strong>{work.length}</strong>Active tasks
            </button>
            <button onClick={() => go("Dashboard", "Delivery", person)}>
              <strong>{adjustedAverage(d, local, person)}</strong>Delivery score
            </button>
          </div>
          {person === id && (
            <div className="row wrap">
              <Btn onClick={() => go("Profile")}>My profile</Btn>
              <Btn onClick={() => go("Attendance")}>Attendance</Btn>
            </div>
          )}
          {person !== id && (
            <Btn
              onClick={() =>
                go("Messages", "dm:" + [id, person].sort().join(":"))
              }
            >
              Message {name(person)}
            </Btn>
          )}
          <h3>To plan</h3>
          <WorkLinks
            tasks={work.filter((t) => unplanned(d, t))}
            empty="All assignments have dates"
          />
          {person === id && !!alerts.length && (
            <>
              <h3>Watching</h3>
              {alerts.map((m) => (
                <button
                  className="deskLine"
                  key={m.id}
                  onClick={() => open("Replies", { post: m.parent || m.id })}
                >
                  {name(m.author)} · {m.text || "Attachment"}
                </button>
              ))}
            </>
          )}
        </section>
      </div>
      {local.visibility?.projects !== false && (
        <section className="deskSection">
          <div className="deskBar">
            <h2>
              Production output · {+total.toFixed(2)} s ·{" "}
              {+shots.reduce((n, r) => n + r.hours, 0).toFixed(2)} h
            </h2>
            <input
              type="month"
              aria-label="Delivery month"
              value={month}
              onChange={(e) => setMonth(e.target.value || day().slice(0, 7))}
            />
            <Tabs values={["Stage", "Level"]} active={by} set={group} />
          </div>
          {shots.length > 0 ? (
            <>
              <div className="deskChart">
                {[...output].map(([k, value]) => (
                  <div key={k}>
                    <span>{k}</span>
                    <meter min={0} max={total || 1} value={value} />
                    <b>{+value.toFixed(2)} s</b>
                  </div>
                ))}
              </div>
              <WorkLinks tasks={[...new Set(shots.map((r) => r.t))]} />
            </>
          ) : (
            <p>
              Record stage output from a task’s production plan to see monthly
              credits.
            </p>
          )}
        </section>
      )}
    </>
  );
}
function WorkLinks({ tasks, empty = "No matching tasks" }) {
  const { d, go } = use();
  return tasks.length ? (
    tasks.map((t) => (
      <button
        key={t.id}
        className="deskLine dashboardTask"
        onClick={() => go(...taskRoute(t))}
      >
        <TaskSymbol task={t} />
        <span>
          {t.title}
          <small>
            {pathOf(d, t.project)} · {name(t.owner)}
          </small>
        </span>
        <span className="dashboardPhase">{t.review || t.phase}</span>
        <time>{dates(t.due)}</time>
      </button>
    ))
  ) : (
    <Empty>{empty}</Empty>
  );
}
function Supervisor() {
  const {
    d,
    go,
    desk: { local },
  } = use();
  const [filter, choose] = useViewSetting("queue", "Review");
  const [person, set] = useViewSetting("loadPerson", "");
  const people = teamIds(d);
  const queue = d.tasks.filter(
    (t) =>
      (!person || responsible(t, local.plans?.[t.id], person)) &&
      (filter === "Review"
        ? manager &&
          (t.review === "Submitted" ||
            (pendingExtension(t)?.by && pendingExtension(t).by !== id))
        : filter === "Handoffs"
          ? local.plans?.[t.id]?.handoff
          : filter === "To plan"
            ? unplanned(d, t)
            : !isDone(d, t)),
  );
  const reports = d.reports.filter((r) => nextActor(r) === id);
  return (
    <div className="deskSplit">
      <section>
        <div className="deskBar">
          <Tabs
            values={["Review", "Handoffs", "To plan", "Workload"]}
            active={filter}
            set={choose}
          />
          <PersonFilter values={people} value={person} set={set} />
        </div>
        {filter === "Review" && <ReviewQueue />}
        <WorkLinks tasks={queue} empty="No assignments in this queue" />
        {filter === "Review" && !!reports.length && (
          <>
            <h2 className="dashboardDivider">Requests awaiting you</h2>
            {reports.map((r) => (
              <button
                className="deskLine"
                key={r.id}
                onClick={() => go("Reports", r.id)}
              >
                {requestTitle(r)}
              </button>
            ))}
          </>
        )}
      </section>
      <section className="deskSide">
        <h2>Team workload</h2>
        {people.map((k) => (
          <button
            key={k}
            className="deskLine"
            aria-pressed={person === k}
            onClick={() => {
              choose("Workload");
              set(person === k ? "" : k);
            }}
          >
            <Avatar u={k} />
            <span>
              {name(k)}
              <small>{d.summaries[k].shift?.state || "Remote"}</small>
            </span>
            <strong>{assignments(d, k, local).length}</strong>
          </button>
        ))}
      </section>
    </div>
  );
}

function Delivery({ person }) {
  const {
    d,
    open,
    go,
    desk: { local },
  } = use();
  const [preview, setPreview] = useState(true);
  const members = local.visibility?.people === false ? [id] : teamIds(d);
  const scoped = d.tasks.filter((t) => t.owner === person && isDone(d, t));
  const rows = scoped
    .map((t) => scoreRow(t, preview ? local.scores?.[t.id] : {}))
    .filter((r) => r.values.length)
    .sort((a, b) => a.values.at(-1).date.localeCompare(b.values.at(-1).date));
  const ratings = local.ratings?.[person] || [];
  const canReview =
    person !== id &&
    members.includes(person) &&
    (manager || d.directReports?.includes(person));
  const [history, setHistory] = useState(false);
  const [selectedDay, selectDay] = useState("");
  const series = new Map();
  for (const r of rows) {
    if (r.final == null) continue;
    const date = r.values.at(-1).date;
    if (!series.has(date)) series.set(date, []);
    series.get(date).push(r.final);
  }
  const days = [...series].map(([date, scores]) => ({
    date,
    average: Math.round(scores.reduce((n, x) => n + x, 0) / scores.length),
  }));
  const highest = Math.max(110, ...days.map((x) => x.average));
  const selected = days.some((d) => d.date === selectedDay) ? selectedDay : "";
  function exportScores() {
    download(
      scoreWorkbook(
        rows.map((r) => ({
          title: r.t.title,
          owner: name(person),
          values: r.values,
          final: r.final,
          override: preview ? local.scores?.[r.t.id]?.override : undefined,
        })),
      ),
      "delivery-" + person + ".xml",
      "application/vnd.ms-excel",
    );
  }
  return (
    <>
      <div className="deskSplit">
        <section>
          <div className="deskBar">
            <h2>Delivery history</h2>
            <label className="row">
              <input
                type="checkbox"
                checked={preview}
                onChange={(e) => setPreview(e.target.checked)}
              />
              Include adjustments
            </label>
            <Btn icon={Download} onClick={exportScores} disabled={!rows.length}>
              Export equations
            </Btn>
          </div>
          {!rows.length && (
            <Empty>No completed tasks with a dated delivery</Empty>
          )}
          {days.length > 1 && (
            <>
              <div className="between">
                <h3>Average by delivery date</h3>
                {selected && <Btn onClick={() => selectDay("")}>All dates</Btn>}
              </div>
              <div className="deliveryChart">
                {days.map((row) => (
                  <button
                    key={row.date}
                    aria-pressed={row.date === selected}
                    aria-label={row.date + " · " + row.average + "%"}
                    onClick={() =>
                      selectDay(row.date === selected ? "" : row.date)
                    }
                  >
                    <span>{row.average}%</span>
                    <i
                      style={{
                        height: Math.max(
                          2,
                          Math.round((row.average * 120) / highest),
                        ),
                      }}
                    />
                    <small>{dates(row.date)}</small>
                  </button>
                ))}
              </div>
            </>
          )}
          {rows
            .filter((r) => !selected || r.values.at(-1).date === selected)
            .map(({ t, values, final }) => (
              <div key={t.id} className="deskScore">
                <button
                  className="deskLine"
                  onClick={() => go(...taskRoute(t, "delivery"))}
                >
                  <TaskSymbol task={t} small />
                  <span>
                    {t.title}
                    <small>
                      {dates(values.at(-1).date)} · {values.length} attempts
                    </small>
                  </span>
                  <meter
                    min={0}
                    max={Math.max(110, final || 0)}
                    value={final || 0}
                  />
                  <b>{final == null ? "—" : final + "%"}</b>
                </button>
                {(manager || canReview) && (
                  <Btn onClick={() => open("Adjust score", { task: t.id })}>
                    Adjust
                  </Btn>
                )}
              </div>
            ))}
          <p>
            Early delivery earns 110%. On-time delivery earns 100%. Each late
            day deducts 10 points down to zero. The final score averages the
            counted attempts.
          </p>
        </section>
        <section className="deskSide">
          {local.visibility?.team !== false && members.length > 1 && (
            <>
              <h2>Team comparison</h2>
              {members.map((k) => (
                <button
                  key={k}
                  className="deskLine"
                  aria-pressed={person === k}
                  onClick={() => go("Dashboard", "Delivery", k)}
                >
                  <span>{name(k)}</span>
                  <b>
                    {preview
                      ? adjustedAverage(d, local, k)
                      : d.summaries[k].average}
                  </b>
                </button>
              ))}
            </>
          )}
          <h3>Performance notes</h3>
          {canReview && (
            <Btn onClick={() => open("Rate performance", { person })}>
              Add rating
            </Btn>
          )}
          <p>Adjustments apply to QBoard reports in this browser.</p>
          <label className="row">
            <input
              type="checkbox"
              checked={history}
              onChange={(e) => setHistory(e.target.checked)}
            />
            Show private ratings ({ratings.length})
          </label>
          {history &&
            ratings.map((r) => (
              <p key={r.at}>
                {dates(r.at)} · {r.score}/100 · {r.note}
              </p>
            ))}
        </section>
      </div>
    </>
  );
}

export function ScoreForm() {
  const {
    d,
    modal,
    desk: { local, put },
    show,
  } = use();
  const t = pick(d.tasks, modal.task),
    person = t?.owner || modal.person,
    ratings = local.ratings?.[person] || [];
  const [draft, set] = useState((t && local.scores?.[t.id]) || {});
  const [note, write] = useState("");
  if (
    !teamIds(d).includes(person) ||
    (!manager && !d.directReports?.includes(person)) ||
    (person === id && (!t || !manager))
  )
    return <Empty>Review unavailable</Empty>;
  const row = t && scoreRow(t, draft);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!note.trim()) return;
        if (t)
          put(
            "scores",
            t.id,
            {
              ...draft,
              note: note.trim(),
              by: id,
              at: Date.now(),
              log: [
                ...(draft.log || []),
                { by: id, at: Date.now(), note: note.trim(), final: row.final },
              ],
            },
            "score adjustment",
          );
        else
          put(
            "ratings",
            person,
            [
              { at: Date.now(), by: id, score: draft.score, note: note.trim() },
              ...ratings,
            ],
            "performance rating",
          );
        show(null);
      }}
    >
      <p>{name(person)} · QBoard performance record</p>
      {t ? (
        <>
          <h3>{t.title}</h3>
          {row.values.map((a) => (
            <label key={a.id} className="row">
              <input
                type="checkbox"
                checked={a.excluded}
                onChange={(e) =>
                  set({
                    ...draft,
                    exclude: e.target.checked
                      ? [...(draft.exclude || []), a.id]
                      : draft.exclude.filter((x) => x !== a.id),
                  })
                }
              />
              Forgive {dates(a.date)} attempt · {a.value}%
            </label>
          ))}
          <Field label="Final scoring deadline">
            <input
              type="date"
              value={draft.due || ""}
              onChange={(e) => set({ ...draft, due: e.target.value })}
            />
          </Field>
          <Field label="Override (%)">
            <input
              type="number"
              min={0}
              max={110}
              value={draft.override ?? ""}
              placeholder="Automatic"
              onChange={(e) => set({ ...draft, override: e.target.value })}
            />
          </Field>
          <p>Preview score · {row.final ?? "No counted attempts"}</p>
          {draft.log?.length > 0 && (
            <details>
              <summary>Adjustment history</summary>
              {draft.log.map((r, i) => (
                <p key={i}>
                  {name(r.by)} · {dates(r.at)} · {r.final ?? "Excluded"} ·{" "}
                  {r.note}
                </p>
              ))}
            </details>
          )}
        </>
      ) : (
        <Field label="Rating (0–100)">
          <input
            required
            type="number"
            min={0}
            max={100}
            onChange={(e) => set({ ...draft, score: +e.target.value })}
          />
        </Field>
      )}
      <Field label="Reason">
        <textarea
          required
          maxLength={500}
          value={note}
          onChange={(e) => write(e.target.value)}
        />
      </Field>
      <button className="btn primary" disabled={!note.trim()}>
        {t ? "Save adjustment" : "Save rating"}
      </button>
      {t && (
        <Btn
          onClick={() => {
            put(
              "scores",
              t.id,
              {
                log: [
                  ...(draft.log || []),
                  {
                    by: id,
                    at: Date.now(),
                    note: "Restored automatic scoring",
                    final: scoreRow(t).final,
                  },
                ],
              },
              "automatic score",
            );
            show(null);
          }}
        >
          Use automatic score
        </Btn>
      )}
    </form>
  );
}

export function Dashboard() {
  const {
    d,
    pid,
    tab,
    go,
    open,
    desk: { local },
  } = use();
  const members = local.visibility?.people === false ? [id] : teamIds(d),
    person = members.includes(tab) ? tab : id;
  const values = [
    "Week",
    "Delivery",
    ...(manager || d.reviewer || members.length > 1 ? ["Supervisor"] : []),
  ];
  const view = values.includes(pid) ? pid : "Week";
  return (
    <>
      <Heading
        sub={local.company}
        actions={
          <>
            <DeskUndo />
            <Btn
              icon={Database}
              label="Workspace data"
              onClick={() => open("Workspace data")}
            >
              <span className="qbDataLabel">Workspace data</span>
            </Btn>
            <Btn
              icon={Settings2}
              label="Display settings"
              onClick={() => open("Display settings")}
            />
            {!!d.projects.length && (
              <Btn
                icon={Plus}
                className="primary"
                onClick={() => open("New task")}
              >
                New task
              </Btn>
            )}
          </>
        }
      >
        Dashboard
      </Heading>
      <div className="deskBar">
        <Tabs
          values={values}
          active={view}
          set={(v) => go("Dashboard", v, person)}
        />
        {members.length > 1 && view !== "Supervisor" && (
          <Select
            label="View dashboard for"
            value={person}
            options={members.map((k) => [k, name(k)])}
            onChange={(k) => go("Dashboard", view, k)}
          />
        )}
      </div>
      {view === "Week" ? (
        <Agenda person={person} />
      ) : view === "Delivery" ? (
        <Delivery person={person} />
      ) : (
        <Supervisor />
      )}
    </>
  );
}
