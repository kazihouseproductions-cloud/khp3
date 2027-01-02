import { useState } from "react";
import { Btn, Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { allPages } from "./client.mjs";
import { useCommand } from "./tasks";
import { Readers } from "./readers";
import { ShiftCorrection } from "./attendance-review";

const dhaka = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dhaka",
  dateStyle: "medium",
  timeStyle: "short",
});
const stamp = (instant) => dhaka.format(new Date(instant));

export function ShiftSummary({ person, name }) {
  const { client } = usePortalSession();
  const [summary, show] = useState(null);
  const [error, warn] = useState("");
  async function open() {
    warn("");
    try {
      show(await client.getAttendanceSummary(person));
    } catch (e) {
      show(null);
      warn(accessProblem(e));
    }
  }
  return (
    <div>
      <Btn onClick={open} label={"Attendance for " + name}>
        Attendance
      </Btn>
      {summary && (
        <p role="status">
          {summary.exempt ? (
            "Remote · exempt"
          ) : summary.finished === null ? (
            "No work mode configured"
          ) : (
            <>
              {summary.current_mode && (
                <strong>{summary.current_mode} now · </strong>
              )}
              <span>{summary.finished} completed in 30 days</span>
            </>
          )}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

function History({ initial, team = false, admin = false }) {
  const { client, session } = usePortalSession();
  const [data, show] = useState(initial);
  const [filter, change] = useState({});
  const [members, roster] = useState([]);
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  async function load(query, more = false) {
    if (busy) return;
    wait(true);
    warn("");
    try {
      const args = more ? { ...query, cursor: data.next_cursor } : query;
      const next = team
        ? await client.monitorAttendance(args)
        : await client.getMyAttendance(args);
      if (team && !members.length)
        roster(await allPages(client.listMembers, {}));
      const rows = next.history || next.rows;
      show({
        rows: more ? [...data.rows, ...rows] : rows,
        next_cursor: next.next_cursor,
      });
      change(query);
    } catch (e) {
      show(null);
      warn(accessProblem(e));
    } finally {
      wait(false);
    }
  }
  return (
    <section>
      <h2>{team ? "Staff shifts" : "My shifts"}</h2>
      <form
        className="row wrap"
        onSubmit={(event) => {
          event.preventDefault();
          load(
            Object.fromEntries(
              [...new FormData(event.currentTarget)].filter(([, v]) => v),
            ),
          );
        }}
      >
        <Field label="From">
          <input type="date" name="start" />
        </Field>
        <Field label="Through">
          <input type="date" name="end" />
        </Field>
        {team && (
          <Field label="Check-in office">
            <select name="office">
              <option value="">All sources</option>
              <option>Ogopogo</option>
              <option>Mayapur</option>
            </select>
          </Field>
        )}
        {team && (
          <Field label="Mode">
            <select name="mode">
              <option value="">All</option>
              <option>WFH</option>
              <option>Studio</option>
            </select>
          </Field>
        )}
        {team && members.length > 0 && (
          <Field label="Member">
            <select name="person_id">
              <option value="">Everyone</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.display_name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Btn type="submit" disabled={busy}>
          {team ? "View staff shifts" : "View my shifts"}
        </Btn>
      </form>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          {!data.rows.length && <p>No recorded shifts in this period.</p>}
          <div className="connectedList">
            {data.rows.map((s) => (
              <div key={s.id}>
                {team && (
                  <strong>
                    {members.find((m) => m.id === s.person_id)?.display_name ||
                      "Former member"}
                  </strong>
                )}
                <strong>
                  {s.mode}
                  {s.office && " · " + s.office}
                </strong>
                <span>
                  {stamp(s.started_at)} –{" "}
                  {s.ended_at ? stamp(s.ended_at) : "Open"}
                </span>
                {team && admin && s.person_id !== session.person_id && (
                  <ShiftCorrection
                    key={s.version}
                    shift={s}
                    complete={() => load(filter)}
                  />
                )}
              </div>
            ))}
          </div>
          {data.next_cursor && (
            <Btn disabled={busy} onClick={() => load(filter, true)}>
              More shifts
            </Btn>
          )}
        </>
      )}
    </section>
  );
}

export function Attendance({ state, monitor, admin, refresh }) {
  const { client } = usePortalSession();
  const { submit, notice, blocked } = useCommand(refresh);
  const { action, current, contract, work_date, version } = state;
  const clock = () =>
    submit((options) =>
      client.recordWfh(
        {
          action,
          base_version: version,
          current_id: current?.id || null,
          work_date,
        },
        options,
      ),
    );
  return (
    <>
      <h1>Attendance</h1>
      <p>
        {work_date} · Dhaka time ·{" "}
        {
          {
            not_connected: "Studio readers disconnected",
            unverified: "Studio punches awaiting verification",
            delayed: "Studio reader data delayed. Shifts may be missing.",
            current: "Studio reader data up to date",
          }[state.reader_status]
        }
      </p>
      <div className="connectedPhaseRow">
        <strong>
          {current
            ? current.mode + " since " + stamp(current.started_at)
            : contract === "Remote"
              ? "Remote · exempt"
              : !contract
                ? "No work mode configured"
                : "No open shift recorded"}
        </strong>
        {action && (
          <Btn className="primary" disabled={blocked} onClick={clock}>
            {action === "IN" ? "Check in WFH" : "Check out WFH"}
          </Btn>
        )}
      </div>
      {current?.mode === "Studio" && <p>Use the Studio reader to check out.</p>}
      {notice}
      <p>
        By default, history covers the last 30 days. Missing reader records do
        not establish absence.
      </p>
      <History
        initial={{ rows: state.history, next_cursor: state.next_cursor }}
      />
      {monitor && <History team initial={null} admin={admin} />}
      {monitor && <Readers admin={admin} />}
    </>
  );
}
