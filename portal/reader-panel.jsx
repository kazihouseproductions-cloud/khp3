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
import { day } from "./seed.mjs";
import { locations, staleAfter } from "./attendance.mjs";
const when = (at) =>
  at
    ? dates(at, { day: "numeric", month: "short", year: "numeric" }) +
      " · " +
      time(at)
    : "Never";
const stale = (s, now) =>
  !s.sample && s.enabled && (!s.last || now - s.last >= staleAfter);
function state(s, now) {
  if (s.sample) return "Demo";
  if (!s.enabled) return "Disabled";
  if (s.failed) return "Offline";
  if (!s.last) return "Awaiting first sync";
  return stale(s, now) ? "Delayed" : "Online";
}
export function SyncPanel() {
  const { d, open, now } = use();
  const [tab, change] = useState("Review"),
    [office, limit] = useState(""),
    [q, find] = useState(""),
    [count, more] = useState(20);
  const m = d.monitor;
  const [page, turn] = useState(0),
    [records, load] = useState(),
    [retry, refresh] = useState(0);
  const paging = !!d.admin && (tab === "Review" || tab === "Resolved");
  const query = JSON.stringify({ state: tab, office, term: q, page });
  useEffect(() => {
    if (!paging) return;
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
  const filtered = (rows = []) =>
    rows.filter(
      (row) =>
        (!office || row.reader === office) &&
        matches(
          [
            row.pin,
            locations[row.reader],
            row.user ? name(row.user) : "",
            row.issue,
            row.action,
            row.reason,
          ].join(" "),
          q,
        ),
    );
  const rows = paging
    ? (records?.query === query && records.rows) || []
    : filtered(tab === "History" ? m.history : m.assignments);
  const sample = m.stations.some((s) => s.sample);
  return (
    <div className="stack section">
      <div className="between wrap">
        <div>
          <h2>Attendance readers</h2>
          <small>
            {sample
              ? "Sample data · No live connection"
              : d.syncEnabled
                ? "Every 5 minutes · Warning after 15 minutes without a successful read"
                : "The NAS collector is disabled. You can prepare PIN assignments before connecting the readers."}
          </small>
        </div>
      </div>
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
                    : s.enabled && !s.sample
                      ? "ok"
                      : "")
                }
              >
                {state(s, now)}
              </span>
            </div>
            <div>
              <small>{s.sample ? "Sample read" : "Last successful sync"}</small>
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
              <b>{s.pending} pending</b>
              {details && s.enabled && (
                <Btn
                  icon={RefreshCw}
                  disabled={s.queued && now - s.requestedAt < staleAfter}
                  onClick={() => open("Request sync", { reader: s.id })}
                >
                  {s.sample ? "Test sync" : "Sync now"}
                </Btn>
              )}
            </div>
          </section>
        ))}
      </div>
      {details && (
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
                  ? " (" + m.stations.reduce((n, s) => n + s.pending, 0) + ")"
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
              options={Object.entries(locations)}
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
                    {locations[x.reader]}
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
        {d.events
          .slice()
          .sort((a, b) => b.at - a.at)
          .slice(0, 100)
          .map((ev) => (
            <div className="spLine" key={ev.id}>
              <span className="spFill">
                <MemberLink u={ev.user} /> · {locations[ev.reader] || ev.source} · {ev.dir}
                <small>
                  {when(ev.at)} {ev.issue}
                </small>
              </span>
            </div>
          ))}
      </details>
    </div>
  );
}

export function ReaderForm() {
  const { modal, d, send, show, busy } = use(),
    m = d.monitor;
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
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        warn("");
        const fields = Object.fromEntries(new FormData(e.currentTarget));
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
              ? s.sample
                ? "Sample sync complete"
                : "Sync queued for " + s.name
              : "Attendance records updated",
            null,
            undefined,
            warn,
          )
        )
          show(null);
      }}
    >
      {sync ? (
        <p>
          {s.sample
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
              options={[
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
                  options={Object.entries(locations)}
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
                ...m.eligible.map((k) => [k, name(k)]),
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
              <input name="end" type="date" defaultValue={prior?.end || ""} />
            </Field>
          </div>
          <small>
            Dates include both endpoints in Dhaka. To transfer a PIN, end the
            earlier assignment first. Changing dates rechecks punches in that
            period.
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
          disabled={busy || (!sync && !(row ? dir : user))}
        >
          {sync
            ? s.sample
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
