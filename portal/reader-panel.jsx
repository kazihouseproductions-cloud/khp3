import { useState, useEffect } from "react";
import { RefreshCw, Plus, TriangleAlert } from "lucide-react";
import {
  Btn,
  Select,
  Field,
  Empty,
  Avatar,
  use,
  dates,
  time,
  name,
  matches,
  id,
  MemberLink,
} from "./shared";
import { day } from "./business-date.mjs";
import { locations, staleAfter } from "./attendance.mjs";
const when = (at) =>
  at
    ? dates(at, { day: "numeric", month: "short", year: "numeric" }) +
      " · " +
      time(at)
    : "Never";
const stale = (s, now) =>
  !(!process.env.KHP_AUTH && s.sample) && s.enabled && (!s.last || now - s.last >= staleAfter);
function state(s, now) {
  if ((!process.env.KHP_AUTH && s.sample)) return "Demo";
  if (!s.enabled) return "Disabled";
  if (s.failed) return "Offline";
  if (!s.last) return "Awaiting first sync";
  return stale(s, now) ? "Delayed" : "Online";
}
function ReaderRuns({reader,range}) {
  const {remote}=use();
  const [runs,set]=useState(null),[busy,wait]=useState(false),[error,warn]=useState("");
  async function load() {
    if(busy) return;
    wait(true);
    warn("");
    try {
      const result=await remote.readerRuns(reader,range,runs?.next_cursor);
      set({...result,rows:[...(runs?.rows || []),...result.rows]});
    } catch(e) { warn(remote.problem(e)); }
    finally { wait(false); }
  }
  return <details onToggle={e=>{if(e.currentTarget.open && !runs)load();}}>
    <summary>Sync history</summary>
    {runs?.rows.map(row=><div className="spLine" key={row.id}><div>
      <strong>{when(Date.parse(row.read_at))} · {row.state}</strong>
      <small>Before {row.before_count} · scanned {row.scanned} · after {row.after_count}</small>
      <small>{row.accepted} new · {row.duplicates} repeated · {row.total} expected</small>
      {row.failure && <small>{row.failure.replaceAll("_"," ")}</small>}
    </div></div>)}
    {!runs?.rows.length && !busy && !error && <small>No syncs in this period.</small>}
    {error && <p role="alert">{error}</p>}
    {(busy || error || runs?.next_cursor) && <Btn disabled={busy} onClick={load}>{busy ? "Loading…" : error ? "Retry" : "Show more"}</Btn>}
  </details>;
}
const readerOptions = m => process.env.KHP_AUTH ? m.stations.map(s=>[s.id,s.name]) : Object.entries(locations);
export function SyncPanel({ monitor,range,setRange,reload }) {
  const { d, open:launch, now, remote } = use();
  const [tab, change] = useState("Review"),
    [office, limit] = useState(""),
    [q, find] = useState(""),
    [count, more] = useState(20);
  const m = process.env.KHP_AUTH ? monitor : d.monitor;
  const [page, turn] = useState(0),
    [legacyRecords, load] = useState(),
    [retry, refresh] = useState(0);
  const paging = !!d.admin && (tab === "Review" || tab === "Resolved");
  const query = JSON.stringify({ state: tab, office, term: q, page });
  useEffect(() => {
    if (process.env.KHP_AUTH || !paging) return;
    const ctl = new AbortController();
    const timer = setTimeout(
      async () => {
        try {
          const response = await fetch(
            "/reader-review?as=" + encodeURIComponent(id),
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "X-Portal-Review": "1",
              },
              body: query,
              signal: ctl.signal,
            },
          );
          if (!response.ok) throw Error();
          const data = await response.json();
          if (ctl.signal.aborted) return;
          if (page && !data.rows.length) return turn(0);
          load({ ...data, query });
        } catch {
          if (!ctl.signal.aborted) load({ query, error: true });
        }
      },
      q ? 180 : 0,
    );
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [query, paging, d.rev, retry]);
  if (!m) return <Empty>No reader connected.</Empty>;
  const details = !!d.admin;
  const open=(type,props)=>launch(type,process.env.KHP_AUTH ? {...props,monitor:m,reload} : props);
  const locationLabel=key=>locations[key] || m.stations.find(s=>s.id===key)?.name;
  const filtered = (rows = []) =>
    rows.filter(
      (row) =>
        (!office || row.reader === office) &&
        matches(
          [
            row.pin,
            locationLabel(row.reader),
            row.user ? name(row.user) : "",
            row.issue,
            row.action,
            row.reason,
          ].join(" "),
          q,
        ),
    );
  const matchesTab = process.env.KHP_AUTH && paging ? filtered(m.evidence).filter(x => x.resolved === (tab==="Resolved")) : [];
  const records = process.env.KHP_AUTH ? {query,total:matchesTab.length,rows:matchesTab.slice(page*50,(page+1)*50)} : legacyRecords;
  const rows = paging
    ? (records?.query === query && records.rows) || []
    : filtered(tab === "History" ? m.history : m.assignments);
  const sample = !process.env.KHP_AUTH && m.stations.some((s) => (!process.env.KHP_AUTH && s.sample));
  return (
    <div className="stack section">
      <div className="between wrap">
        <div>
          <h2>Attendance readers</h2>
          <small>
            {!process.env.KHP_AUTH && sample
              ? "Sample data · No live connection"
              : (process.env.KHP_AUTH ? m.stations.some(s => s.enabled) : d.syncEnabled)
                ? "Every 5 minutes · Warning after 15 minutes without a successful read"
                : process.env.KHP_AUTH ? "Reader collection is disabled."
                  : "The NAS collector is disabled. You can prepare PIN assignments before connecting the readers."}
          </small>
        </div>
      </div>
      {process.env.KHP_AUTH && details && <form className="row wrap" onSubmit={e=>{
        e.preventDefault();
        const data=new FormData(e.currentTarget);
        const start=data.get("start"), end=data.get("end");
        if(start>end || Date.parse(end)-Date.parse(start)>365*86400000) {
          e.currentTarget.elements.end.setCustomValidity("Select up to one year in date order.");
          e.currentTarget.reportValidity();
          return;
        }
        turn(0);
        if (start===range.start && end===range.end) reload(); else setRange({start,end});
      }} onChange={e=>e.currentTarget.elements.end.setCustomValidity("")}>
        <Field label="From"><input required type="date" min="2000-01-01" name="start" defaultValue={range.start}/></Field>
        <Field label="Through"><input required type="date" max="9998-12-31" name="end" defaultValue={range.end}/></Field>
        <Btn type="submit">Load records</Btn>
      </form>}
      {process.env.KHP_AUTH && !m.stations.length && <Empty>No reader connected.</Empty>}
      <div className="readerGrid">
        {m.stations.map((s) => (
          <section className="panel box stack" key={s.id}>
            <div className="between wrap">
              <h2>{s.name}</h2>
              <span
                className={
                  "readerState " +
                  (s.failed || stale(s, now)
                    ? "late"
                    : s.enabled && !(!process.env.KHP_AUTH && s.sample)
                      ? "ok"
                      : "")
                }
              >
                {state(s, now)}
              </span>
            </div>
            <div>
              <small>{(!process.env.KHP_AUTH && s.sample) ? "Sample read" : "Last successful sync"}</small>
              <b className="readerTime">{when(s.last)}</b>
              {s.enabled && !s.verified && (
                <small className="readerWarn">
                  <TriangleAlert size={14} />
                  IN and OUT need verification. Punches stay in review.
                </small>
              )}
              {s.queued && (
                <small>
                  Requested {when(s.requestedAt)} · waiting for collector
                </small>
              )}
            </div>
            <div className="between wrap">
              <b>{s.pending} pending{process.env.KHP_AUTH && <> · {s.unresolved} unresolved{s.partial ? " · Incomplete read" : ""}</>}</b>
              {details && s.enabled && (
                <Btn
                  icon={RefreshCw}
                  disabled={s.queued && now - s.requestedAt < staleAfter}
                  onClick={() => open("Request sync", { reader: s.id, station:s })}
                >
                  {(!process.env.KHP_AUTH && s.sample) ? "Test sync" : "Sync now"}
                </Btn>
              )}
            </div>
            {process.env.KHP_AUTH && details && <ReaderRuns reader={s.id} range={range}/>}
            {process.env.KHP_AUTH && details && s.enabled && <remote.ReaderSetup directionOnly
              reader={s} events={m.evidence.filter(v=>v.reader===s.id).map(v=>v.record)} complete={reload}/>}
          </section>
        ))}
      </div>
      {details && (!process.env.KHP_AUTH || m.stations.length>0) && (
        <section className="panel box stack">
          <div className="between wrap">
            <h2>Reader management</h2>
            <Btn
              icon={Plus}
              onClick={() =>
                open("Assign PIN", { reader: office || m.stations[0].id })
              }
            >
              Assign PIN
            </Btn>
          </div>
          <div className="tabs">
            {["Review", "PIN assignments", "Resolved", "History"].map((x) => (
              <button
                key={x}
                className={tab === x ? "active" : ""}
                onClick={() => {
                  change(x);
                  turn(0);
                  more(20);
                  find("");
                }}
              >
                {x}
                {x === "Review"
                  ? " (" + (process.env.KHP_AUTH ? m.evidence.filter(r=>!r.resolved).length : m.stations.reduce((n, s) => n + s.pending, 0)) + ")"
                  : ""}
              </button>
            ))}
          </div>
          <div className="staffSplit staffTools">
            <input
              type="search"
              aria-label="Search reader records"
              placeholder="Find a person, PIN or issue"
              maxLength={180}
              value={q}
              onChange={(e) => {
                turn(0);
                find(e.target.value);
              }}
            />
            <Select
              value={office}
              label="Reader"
              options={readerOptions(m)}
              first="Both offices"
              onChange={(v) => {
                turn(0);
                limit(v);
              }}
            />
          </div>
          {tab === "Review" && (
            <small>
              Unresolved punches don’t count toward attendance. Check the
              office, PIN and date before assigning a person.
            </small>
          )}
          {tab === "Resolved" && (
            <small>
              Confirmed and excluded punches. Choose Review to correct a
              direction or exclude a punch.
            </small>
          )}
          {tab === "History" && (
            <small>Showing the latest 300 administrative changes.</small>
          )}
          {paging && records?.query !== query ? (
            <small>Loading punches…</small>
          ) : paging && records?.error ? (
            <Btn onClick={() => refresh(retry + 1)}>Retry loading punches</Btn>
          ) : (
            !rows.length && (
              <Empty>
                {q || office
                  ? "No matching records."
                  : tab === "Review"
                    ? "No punches need review."
                    : "No records yet."}
              </Empty>
            )
          )}
          <div>
            {rows.slice(0, paging ? 50 : count).map((x, i) => (
              <div key={x.id || i} className="spLine readerItem">
                <div className="spFill">
                  <b>
                    {locationLabel(x.reader)}
                    {x.pin ? " · PIN " + x.pin : ""}
                  </b>
                  {tab === "History" ? (
                    <>
                      <small>
                        {x.action} · {when(x.at)} · <MemberLink u={x.by} />
                      </small>
                      {x.after && (
                        <small>
                          {x.after.hold ? "On hold" : <MemberLink u={x.after.user} />} ·{" "}
                          {x.after.start} – {x.after.end || "open"}
                        </small>
                      )}
                      {x.punchAt && (
                        <small>Original punch · {when(x.punchAt)}</small>
                      )}
                      <small>{x.reason}</small>
                    </>
                  ) : tab === "PIN assignments" ? (
                    <small>
                      {x.hold ? "On hold" : <MemberLink u={x.user} />} · {x.start} –{" "}
                      {x.end || "open"}
                    </small>
                  ) : (
                    <>
                      <small>
                        {x.user && <><MemberLink u={x.user} /> · </>}
                        {when(x.at)} · Code {x.code}
                      </small>
                      <small>
                        {x.issue ||
                          x.override ||
                          (x.code === 0 ? "IN" : "OUT") + " · Automatic"}
                      </small>
                    </>
                  )}
                </div>
                {tab === "PIN assignments" ? (
                  <Btn
                    onClick={() =>
                      open("Edit assignment", {
                        reader: x.reader,
                        assignment: x.id,
                      })
                    }
                  >
                    Edit
                  </Btn>
                ) : (
                  tab !== "History" && (
                    <div className="row wrap">
                      {!x.user && x.override !== "Ignore" && (
                        <Btn
                          onClick={() => {
                            const exists = m.assignments.find(
                              (a) =>
                                a.reader === x.reader &&
                                a.pin === x.pin &&
                                a.start <= day(x.at) &&
                                (!a.end || a.end >= day(x.at)),
                            );
                            open(exists ? "Edit assignment" : "Assign PIN", {
                              reader: x.reader,
                              assignment: exists?.id,
                              pin: x.pin,
                              date: day(x.at),
                            });
                          }}
                        >
                          Assign
                        </Btn>
                      )}
                      <Btn
                        onClick={() =>
                          open("Review punch", {
                            reader: x.reader,
                            punch: x.id,
                            row: x,
                          })
                        }
                      >
                        Review
                      </Btn>
                    </div>
                  )
                )}
              </div>
            ))}
          </div>
          {paging && rows.length > 0 ? (
            <div className="between wrap">
              <Btn disabled={!page} onClick={() => turn(page - 1)}>
                Previous
              </Btn>
              <small>
                {page * 50 + 1}–{page * 50 + rows.length} of {records.total}
              </small>
              <Btn
                disabled={(page + 1) * 50 >= records.total}
                onClick={() => turn(page + 1)}
              >
                Next
              </Btn>
            </div>
          ) : null}
          {!paging && rows.length > count && (
            <Btn onClick={() => more(count + 40)}>
              Show more · {rows.length - count} remaining
            </Btn>
          )}
        </section>
      )}
      <details className="panel box">
        <summary>Confirmed activity and exceptions</summary>
        {(process.env.KHP_AUTH ? m.events : d.events)
          .slice()
          .sort((a, b) => b.at - a.at)
          .slice(0, process.env.KHP_AUTH ? undefined : 100)
          .map((ev) => (
            <div className="spLine" key={ev.id}>
              <span className="spFill">
                <MemberLink u={ev.user} /> · {locations[ev.reader] || ev.source} · {ev.dir}
                <small>
                  {when(ev.at)} {ev.issue}
                </small>
              </span>
              {process.env.KHP_AUTH && details && ev.dir==="OUT" && ev.user!==id &&
                <remote.ShiftCorrection shift={ev.shift} complete={reload}/>}
            </div>
          ))}
      </details>
    </div>
  );
}

export function ReaderForm() {
  const { modal, d, send, show, busy, remote, say } = use(),
    m = process.env.KHP_AUTH ? modal.monitor : d.monitor;
  const [review, preview] = useState(null), [checking,wait]=useState(false);
  const prior = m?.assignments?.find((x) => x.id === modal.assignment);
  const row = modal.row;
  const [reader, choose] = useState(modal.reader),
    [user, set] = useState(prior?.hold ? "hold" : prior?.user || ""),
    [dir, select] = useState(""),
    [error, warn] = useState("");
  const s = m?.stations.find((x) => x.id === reader);
  if (!s || !d.admin || (modal.punch && !row) || (modal.assignment && !prior))
    return <Empty>Record unavailable. Check the latest reader status.</Empty>;
  const sync = modal.type === "Request sync";
  if (process.env.KHP_AUTH && review) return <remote.AttendanceReview review={review}
    back={()=>preview(null)} complete={()=>{show(null); modal.reload(); say("Attendance records updated");}}/>;
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        warn("");
        const fields = Object.fromEntries(new FormData(e.currentTarget));
        if (process.env.KHP_AUTH && !sync) {
          if (checking) return;
          wait(true);
          try { preview(await remote.previewReader({reader:s,fields,prior,user,row,dir})); }
          catch(e) { warn(remote.problem(e)); }
          finally {wait(false);}
          return;
        }
        const action = sync
          ? { action: "sync" }
          : row
            ? { action: "resolve", key: row.id, dir }
            : {
                action: "assign",
                hold: user === "hold",
                user,
                assignment: prior?.id,
                pin: prior?.pin || fields.pin,
              };
        if (
          await send(
            { op: "reader", reader, ...fields, ...action },
            sync
              ? (!process.env.KHP_AUTH && s.sample)
                ? "Sample sync complete"
                : "Sync queued for " + s.name
              : "Attendance records updated",
            null,
            undefined,
            warn,
          )
        ) {
          show(null);
          if (process.env.KHP_AUTH) modal.reload();
        }
      }}
    >
      {sync ? (
        <p>
          {(!process.env.KHP_AUTH && s.sample)
            ? "Run a local sample check for " +
              s.name +
              "? No reader will be contacted."
            : "Request a fresh read from " +
              s.name +
              "? This queues a read on the NAS. It will never clear the device."}
        </p>
      ) : row ? (
        <>
          <div className="staffInset">
            <strong>
              {s.name} · PIN {row.pin}
            </strong>
            <small>
              {when(row.at)} · Code {row.code}
            </small>
            <small>
              {row.user ? <MemberLink u={row.user} /> : "No employee assigned"} ·{" "}
              {row.issue || row.override}
            </small>
          </div>
          <Field label="Decision">
            <Select
              value={dir}
              onChange={select}
              first="Choose an action"
              options={process.env.KHP_AUTH ? (row.resolved ? [["reverse","Reverse decision"]] : [
                ...(row.user && row.user!==id && row.record.direction ? [["confirm","Confirm Studio "+(row.record.direction==="IN"?"check-in":"check-out")]] : []),
                ["exclude","Exclude punch"]
              ]) : [
                ...(row.user
                  ? [
                      ["IN", "Confirm Studio check-in"],
                      ["OUT", "Confirm Studio check-out"],
                    ]
                  : []),
                ["Ignore", "Exclude punch"],
                ...(row.override ? [["Reset", "Undo manual decision"]] : []),
              ]}
            />
          </Field>
          <small>
            Confirm the direction with the employee or shift record. A conflict
            will stay in review. The original time and code are kept.
          </small>
        </>
      ) : (
        <>
          {prior ? (
            <h3>
              {s.name} · PIN {prior.pin}
            </h3>
          ) : (
            <div className="staffSplit">
              <Field label="Reader">
                <Select
                  value={reader}
                  onChange={choose}
                  options={readerOptions(m)}
                />
              </Field>
              <Field label="Device PIN">
                <input
                  name="pin"
                  required
                  defaultValue={modal.pin || ""}
                  pattern="[0-9]{1,16}"
                  maxLength={16}
                  inputMode="numeric"
                />
              </Field>
            </div>
          )}
          <Field label="Employee">
            <Select
              value={user}
              onChange={set}
              first="Choose an employee"
              options={[
                ["hold", "Hold for verification"],
                ...(process.env.KHP_AUTH ? Object.keys(d.people).filter(key=>d.people[key].active) : m.eligible).map((k) => [k, name(k)]),
              ]}
            />
          </Field>
          <div className="staffSplit">
            <Field label="Effective from">
              <input
                name="start"
                type="date"
                required
                defaultValue={prior?.start || modal.date || day()}
              />
            </Field>
            <Field label="Last day · optional">
              <input name="end" type="date" max={process.env.KHP_AUTH ? "9999-12-30" : undefined} defaultValue={prior?.end || ""} />
            </Field>
          </div>
          <small>
            Dates include both endpoints in Dhaka. To transfer a PIN, end the
            earlier assignment first. {process.env.KHP_AUTH ? "Previously confirmed shifts stay unchanged." : "Changing dates rechecks punches in that period."}
          </small>
        </>
      )}
      {!sync && (
        <Field label="Reason for change">
          <textarea required name="reason" maxLength={300} rows={3} />
        </Field>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="between">
        <Btn onClick={() => show(null)}>Cancel</Btn>
        <Btn
          type="submit"
          className="primary"
          disabled={busy || checking || (!sync && !(row ? dir : user))}
        >
          {sync
            ? (!process.env.KHP_AUTH && s.sample)
              ? "Run test"
              : "Request sync"
            : row
              ? "Save decision"
              : "Save assignment"}
        </Btn>
      </div>
    </form>
  );
}
