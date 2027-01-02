// @ts-check
import { useState, useEffect } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Settings2,
  Database,
} from "lucide-react";
import {
  use,
  id,
  manager,
  pick,
  name,
  plural,
  dates,
  Btn,
  Field,
  Tabs,
  Select,
  Empty,
  Avatar,
  useViewSetting,
  MemberLink,
} from "./shared";
import { ProjectLocation } from "./project-navigation";
import { TaskSymbol } from "./task-symbol";
import { day } from "./business-date.mjs";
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
  responsible,
} from "./qboard-model.mjs";
import { deliveryRow } from "./connected/performance.mjs";
import { deliveryCredit } from "./frontend-rules.mjs";
export function scoreRow(t, options = {}) {
  if(process.env.KHP_AUTH && options.record)return deliveryRow(t,options);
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
  if(process.env.KHP_AUTH && d.summaries[person])return d.summaries[person].adjusted;
  return averageScore(
    d.tasks
      .filter((t) => t.owner === person && isDone(d, t))
      .map((t) => scoreRow(t, local.scores?.[t.id])),
  );
}
function Agenda({ person, team = false }) {
  const {
    d, remote,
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
    const row = deliveryCredit(t, pick(d.projects,t.project), local.plans?.[t.id], person);
    if (!row) return [];
    const date = typeof row.at === "string" ? row.at : day(row.at);
    return date.startsWith(month) ? [row] : [];
  });
  const total = shots.reduce((sum, r) => sum + r.seconds, 0);
  const [by, group] = useState("Stage");
  const output = new Map();
  for (const r of shots) {
    const key = r[by.toLowerCase()];
    output.set(key, (output.get(key) || 0) + r.seconds);
  }
  const [hours,setHours]=useState(null);
  useEffect(()=>{
    if(!process.env.KHP_AUTH)return;
    const scope=person===d.user ? undefined : {person,teams:d.teams
      .filter(t=>d.spaces["d:"+t.id]?.canPlan && t.members.includes(person)).map(t=>t.id)};
    const request=new AbortController();
    remote.hoursFor(date,request.signal,scope).then(rows=>{
      if(!request.signal.aborted)setHours({person,date,rows});
    }).catch(error=>{
      if(!request.signal.aborted)setHours({person,date,error:remote.problem(error)});
    });
    return ()=>request.abort();
  },[person,d.user,date,d.rev,remote]);
  const shifts = process.env.KHP_AUTH ? hours?.person===person && hours.date===date ?
    hours.error ? [hours.error] : hours.rows.map(r=>
      (pick(d.teams,r.division)?.name || "Work")+" · "+(r.absent?"Absent":r.start+" – "+r.end)) : [] :
    Object.entries(d.spaces).flatMap(([key, s]) => {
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
          <h2><MemberLink u={person} /></h2>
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
            <button
              onClick={() =>
                team
                  ? go("Admin", "Supervisor", "Workload", person)
                  : go("My tasks", "Sheet", person)
              }
            >
              <strong>{work.length}</strong>Active tasks
            </button>
            <button
              onClick={() =>
                team
                  ? go("Admin", "Supervisor", "Performance", person)
                  : go("My tasks", "Performance")
              }
            >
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
                <div key={m.id} className="deskLine">
                  <MemberLink u={m.author} />
                  <button onClick={() => open("Replies", { post: m.parent || m.id })}>{m.text || "Attachment"}</button>
                </div>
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
              Completed tasks with footage appear in the month of submission or, if missing, completion.
            </p>
          )}
        </section>
      )}
    </>
  );
}
function WorkLinks({ tasks, empty = "No matching tasks" }) {
  const { go } = use();
  return tasks.length ? (
    tasks.map((t) => (
      <div key={t.id} className="deskLine dashboardTask locationRow">
        <TaskSymbol task={t} />
        <span>
          <button className="recordLink" onClick={() => go(...taskRoute(t))}>
            {t.title}
          </button>
          <small>
            <ProjectLocation project={t.project} /> · <MemberLink u={t.owner} />
          </small>
        </span>
        <span className="dashboardPhase">{t.review || t.phase}</span>
        <time>{dates(t.due)}</time>
      </div>
    ))
  ) : (
    <Empty>{empty}</Empty>
  );
}
function Queues({ filter, choose, person, people }) {
  const {
    d,
    go,
    desk: { local },
  } = use();
  const extension = (t) => {
    const request = pendingExtension(t);
    return request && request.by !== id;
  };
  const queue = d.tasks.filter(
    (t) =>
      (!person || responsible(t, local.plans?.[t.id], person) ||
        (filter==="Handoffs" && local.plans?.[t.id]?.handoff===person)) &&
      (!d.queueIds || filter==="Workload" || d.queueIds.has(t.id) || (filter==="To plan" && !t.start)) &&
      (filter === "Review"
        ? manager && (t.review === "Submitted" || extension(t))
        : filter === "Handoffs"
          ? local.plans?.[t.id]?.handoff
          : filter === "To plan"
            ? unplanned(d, t)
            : !isDone(d, t)),
  );
  const extensions = filter === "Review" ? queue.filter(extension) : [];
  const deliveriesToReview =
    filter === "Review" ? queue.filter((t) => !extension(t)) : [];
  const reports = d.reports.filter((r) => nextActor(r) === id && (!person || person===r.user));
  return (
    <div className={people.length ? "deskSplit" : "deskSection"}>
      <section>
        <div className="deskBar">
          <h2>{filter === "Review" ? "Review queue" : filter}</h2>
          {people.length > 1 && (
            <PersonFilter
              values={people}
              value={person}
              set={(k) => choose(filter, k)}
            />
          )}
        </div>
        {filter === "Review" && <ReviewQueue person={person} />}
        {extensions.length > 0 && (
          <>
            <h3>Extension requests</h3>
            <WorkLinks tasks={extensions} />
          </>
        )}
        {deliveriesToReview.length > 0 && (
          <>
            <h3>Deliveries to review</h3>
            <WorkLinks tasks={deliveriesToReview} />
          </>
        )}
        {(filter !== "Review" || (!queue.length && !reports.length &&
          !d.planReviews?.some(r=>!person || r.people.includes(person)) &&
          !Object.values(local.tickets || {}).some(r=>r.status==="Pending" && (!person || r.by===person || r.to===person)))) && (
          <WorkLinks tasks={queue} empty="No assignments in this queue" />
        )}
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
      {people.length > 0 && (
        <section className="deskSide">
          <h2>Team workload</h2>
          {people.map((k) => (
            <div key={k} className="deskLine memberActionRow">
              <Avatar link u={k} />
              <span>
                <MemberLink u={k} />
                <small>{d.summaries[k].shift?.state || "Remote"}</small>
              </span>
              <button aria-label={"Filter by " + name(k)} aria-pressed={person === k}
                onClick={() => choose("Workload", person === k ? "" : k)}>
                <strong>{d.workload ? (d.workload[k] || 0) : assignments(d, k, local).length}</strong>
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
function Delivery({ person, personal = false }) {
  const {
    d,
    open,
    go,
    desk: { local },
  } = use();
  const [preview, setPreview] = useState(true);
  const members = local.visibility?.people === false ? [id] : teamIds(d);
  const scoped = d.tasks.filter((t) => t.owner === person && isDone(d, t));
  const report=process.env.KHP_AUTH && d.performance?.[person];
  const rows = (report ? report.tasks.flatMap(record=>{
    const t=pick(d.tasks,record.task_id);
    const saved=local.scores?.[record.task_id];
    return t && saved ? [deliveryRow(t,saved,!preview)] : [];
  }) : scoped.map((t) => scoreRow(t, preview ? local.scores?.[t.id] : {})))
    .filter((r) => r.values.length)
    .sort((a, b) => a.values.at(-1).date.localeCompare(b.values.at(-1).date));
  const ratings = local.ratings?.[person] || [];
  const canReview = process.env.KHP_AUTH ? report?.can_rate :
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
            {!personal && (
              <label className="row">
                <input
                  type="checkbox"
                  checked={preview}
                  onChange={(e) => setPreview(e.target.checked)}
                />
                Include adjustments
              </label>
            )}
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
                      {dates(values.at(-1).date)} ·{" "}
                      {plural(values.length, "attempt")}
                    </small>
                  </span>
                  <meter
                    min={0}
                    max={Math.max(110, final || 0)}
                    value={final || 0}
                  />
                  <b>{final == null ? "—" : final + "%"}</b>
                </button>
                {!personal && (process.env.KHP_AUTH ? report?.can_adjust : manager || canReview) && (
                  <Btn onClick={() => open("Adjust score", { task: t.id, person })}>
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
        {personal ? (
          <PersonalPerformance rows={rows} completed={scoped.length} />
        ) : (
          <section className="deskSide">
            {local.visibility?.team !== false && members.length > 1 && (
              <>
                <h2>Team comparison</h2>
                {members.map((k) => (
                  <div key={k} className="deskLine memberActionRow">
                  <MemberLink u={k} />
                  <button aria-label={"Performance of " + name(k)} aria-pressed={person === k}
                    onClick={() => go("Admin", "Supervisor", "Performance", k)}>
                    <b>
                      {preview
                        ? adjustedAverage(d, local, k)
                        : d.summaries[k].average}
                    </b>
                  </button>
                </div>
                ))}
              </>
            )}
            <h3>Performance notes</h3>
            {canReview && (
              <Btn onClick={() => open("Rate performance", { person })}>
                Add rating
              </Btn>
            )}
            <p>{process.env.KHP_AUTH ? "Saved adjustments apply to authorized performance reports." : "Adjustments apply to reports in this browser."}</p>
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
        )}
      </div>
    </>
  );
}

function PersonalPerformance({ rows, completed }) {
  const attempts = rows.flatMap((row) => row.values).filter((a) => !a.excluded);
  const onTime = attempts.filter((a) => a.value >= 100).length;
  return (
    <section className="deskSide performanceSummary">
      <h2>My results</h2>
      <dl>
        <div>
          <dt>Delivery score</dt>
          <dd>{averageScore(rows)}</dd>
        </div>
        <div>
          <dt>Completed tasks</dt>
          <dd>{completed}</dd>
        </div>
        <div>
          <dt>Tasks with a dated delivery</dt>
          <dd>{rows.length}</dd>
        </div>
        <div>
          <dt>On time or early</dt>
          <dd>{attempts.length ? onTime + " of " + attempts.length : "—"}</dd>
        </div>
      </dl>
      <small>
        Scores use your recorded delivery dates. The on-time total counts
        included submissions.
      </small>
    </section>
  );
}

function AttemptAdjustments({record,save,disabled}){
  const [round,select]=useState(""),[kind,choose]=useState(""),[value,set]=useState("");
  const current=record.attempts.find(a=>a.round_id===round);
  const valid=value!=="" && Number.isInteger(Number(value)) && Number(value)>=0 && Number(value)<=110;
  return <details>
    <summary>Individual submission adjustments</summary>
    <div className="stack">
      <Field label="Submission">
        <select value={round} onChange={e=>{select(e.target.value);choose("");set("");}}>
          <option value="">Select a submission</option>
          {record.attempts.map(a=><option value={a.round_id} key={a.round_id}>
            v{a.number} · {a.submitted} · {a.score??"Excluded"}</option>)}
        </select>
      </Field>
      {current && <>
        {current.adjustments.map(a=><small key={a.version}><MemberLink u={a.actor}/> · {a.kind} · {a.reason}</small>)}
        <Field label="Submission action"><select value={kind} onChange={e=>choose(e.target.value)}>
          <option value="">Choose an action</option>
          {current.score!=null && current.score<100 && <option value="forgive">Remove late penalty</option>}
          {current.score!=null && <option value="exclude">Exclude submission</option>}
          <option value="override">Set submission score</option>
          {current.adjustments.length>0 && current.adjustments.at(-1).kind!=="reverse" && <option value="reverse">Reverse last change</option>}
        </select></Field>
        {kind==="override" && <Field label="Submission score"><input type="number" min={0} max={110} value={value} onChange={e=>set(e.target.value)}/></Field>}
        <small>Use the reason below. This saves only the selected submission.</small>
        <Btn disabled={disabled || !kind || (kind==="override" && !valid)} onClick={()=>save({...current,kind,value})}>Save submission change</Btn>
      </>}
    </div>
  </details>;
}

export function ScoreForm() {
  const {
    d, send, busy,
    modal,
    desk: { local, put },
    show,
  } = use();
  const t = pick(d.tasks, modal.task),
    person = modal.person || t?.owner,
    ratings = local.ratings?.[person] || [];
  const [draft, set] = useState((t && local.scores?.[t.id]) || {});
  const [note, write] = useState("");
  const report=d.performance?.[person];
  if (process.env.KHP_AUTH ? !(t ? report?.can_adjust && draft.record : report?.can_rate) :
    !teamIds(d).includes(person) ||
    (!manager && !d.directReports?.includes(person)) ||
    (person === id && (!t || !manager))
  )
    return <Empty>Review unavailable</Empty>;
  const row = t && scoreRow(t, draft);
  const commit=async(value,reason,attempt)=>{
    if(await send({op:"performance",task:t?.id,person,value,reason,attempt},t?"Score saved":"Rating saved")) show(null);
  };
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!note.trim()) return;
        if(process.env.KHP_AUTH)return commit(draft,note);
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
      <p><MemberLink u={person} /> · Performance record</p>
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
          {process.env.KHP_AUTH && <AttemptAdjustments record={draft.record} disabled={busy||!note.trim()}
            save={attempt=>commit({record:draft.record},note,attempt)}/>}
          {draft.log?.length > 0 && (
            <details>
              <summary>Adjustment history</summary>
              {draft.log.map((r, i) => (
                <p key={i}>
                  <MemberLink u={r.by} /> · {dates(r.at)} · {r.final ?? "Excluded"} ·{" "}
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
      <button className="btn primary" disabled={!note.trim() || busy}>
        {t ? "Save adjustment" : "Save rating"}
      </button>
      {t && (
        <Btn
          disabled={busy}
          onClick={() => {
            if(process.env.KHP_AUTH)return commit({record:draft.record},"Restored automatic scoring");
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

export function WorkspaceActions({ undo = true, data = true }) {
  const { open } = use();
  return (
    <div className="row workspaceActions">
      {undo && <DeskUndo />}
      {data && (
        <Btn
          icon={Database}
          label="Workspace data"
          onClick={() => open("Workspace data")}
        >
          <span className="qbDataLabel">Workspace data</span>
        </Btn>
      )}
      <Btn
        icon={Settings2}
        label="Display settings"
        onClick={() => open("Display settings")}
      />
    </div>
  );
}

export function MyWeek() {
  return <Agenda person={id} />;
}
export function MyPerformance() {
  return <Delivery person={id} personal />;
}

export function Supervisor() {
  const {
    d,
    tab: pid,
    sub: tab,
    go,
    desk: { local },
  } = use();
  const people = local.visibility?.people === false ? [] : teamIds(d);
  const selected = people.includes(tab) ? tab : "";
  const person = selected || people.find((k) => k !== id) || id;
  const views = [
    "Review",
    "Handoffs",
    "To plan",
    "Workload",
    ...(people.some((k) => k !== id) ? ["Team week", "Performance"] : []),
  ];
  const requested =
    pid === "Week" ? "Team week" : pid === "Plan" ? "To plan" : pid;
  const section = views.includes(requested) ? requested : "Review";
  const team = section === "Team week" || section === "Performance";
  const change = (value, member = team ? "" : selected) => {
    const route =
      value === "Team week" ? "Week" : value === "To plan" ? "Plan" : value;
    if (value === "Team week" || value === "Performance")
      go("Admin", "Supervisor", route, member || person);
    else if (member) go("Admin", "Supervisor", route, member);
    else if (value === "Review") go("Admin", "Supervisor");
    else go("Admin", "Supervisor", route);
  };
  return (
    <>
      <div className="deskBar workspaceTabs">
        <Tabs values={views} active={section} set={change} />
        {team && (
          <Select
            label="View team member"
            value={person}
            options={people.map((k) => [k, name(k)])}
            onChange={(k) => go("Admin", "Supervisor", pid, k)}
          />
        )}
      </div>
      {team ? (
        section === "Team week" ? (
          <Agenda person={person} team />
        ) : (
          <Delivery person={person} />
        )
      ) : (
        <Queues
          filter={section}
          choose={change}
          people={people}
          person={selected}
        />
      )}
    </>
  );
}
