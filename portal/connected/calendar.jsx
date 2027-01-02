import { useState, useEffect } from "react";
import { Btn, Field } from "../form-controls";
import { usePortalSession, accessProblem } from "../session-ui";
import { weeksFor, schedule, addDays, shiftDate } from "../calendar.mjs";
import { useCommand } from "./tasks";
import { allPages } from "./client.mjs";

function periods(day, mode) {
  if (mode === "Day") return [[day]];
  if (mode !== "Year") return weeksFor(day, mode);
  const year = day.slice(0, 4);
  const first = weeksFor(year + "-01-01", "Week")[0][0];
  const weeks = [];
  for (let date = first; date <= year + "-12-31"; date = addDays(date, 7))
    weeks.push(weeksFor(date, "Week")[0]);
  return weeks;
}

export function CalendarManager({calendars,general,refresh}){
  const {client}=usePortalSession();
  const [open,set]=useState(false),[selected,edit]=useState(""),[spaces,show]=useState([]),[error,warn]=useState("");
  useEffect(()=>{
    if(!open)return;
    const ctl=new AbortController();
    allPages(client.listSpaces,{},ctl.signal).then(rows=>{if(!ctl.signal.aborted){show(rows);warn("");}})
      .catch(e=>{if(!ctl.signal.aborted)warn(accessProblem(e));});
    return ()=>ctl.abort();
  },[open,client]);
  return <details onToggle={e=>set(e.currentTarget.open)}>
    <summary>Manage calendars</summary>
    {error && <p role="alert">{error}</p>}
    {open && spaces.length>0 && <div className="stack section">
      <Field label="Choose calendar"><select value={selected} onChange={e=>edit(e.target.value)}>
        <option value="">Create a calendar</option>
        {calendars.filter(c=>c.can_edit).map(c=><option value={c.id} key={c.id}>{c.label} · {spaces.find(s=>s.id===c.space_id)?.name || c.scope}{c.archived?" · Archived":""}</option>)}
      </select></Field>
      <CalendarForm key={selected} calendar={calendars.find(c=>c.id===selected)} spaces={spaces} general={general}
        saved={()=>{edit("");refresh();}}/>
    </div>}
  </details>;
}

function CalendarForm({ calendar, spaces, general, saved }) {
  const { client } = usePortalSession();
  const { submit, notice, blocked } = useCommand(saved);
  function save(e) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const data = { label: fields.get("label"), color: fields.get("color") };
    if (calendar)
      submit((o) =>
        client.editCalendar(
          calendar.id,
          {
            ...data,
            base_version: calendar.version,
            archived: fields.has("archived"),
          },
          o,
        ),
      );
    else submit((o) => client.createCalendar(fields.get("space"), data, o));
  }
  return (
    <form onSubmit={save} className="stack">
      {!calendar && (
        <Field label="Calendar location">
          <select name="space" defaultValue={general}>
            {spaces
              .filter((s) => s.kind === "general" || s.can_order)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.kind === "general" ? "Private" : s.name + " · " + s.kind}
                </option>
              ))}
          </select>
        </Field>
      )}
      <Field label="Calendar name">
        <input
          name="label"
          defaultValue={calendar?.label}
          maxLength={120}
          required
        />
      </Field>
      <Field label="Calendar color">
        <input
          name="color"
          type="color"
          defaultValue={calendar?.color || "#36749c"}
        />
      </Field>
      {calendar && (
        <label className="connectedFlag">
          <input
            type="checkbox"
            name="archived"
            defaultChecked={calendar.archived}
          />
          Archive calendar
        </label>
      )}
      {notice}
      <Btn type="submit" disabled={blocked}>
        Save calendar
      </Btn>
    </form>
  );
}

function MarkerForm({ calendars, marker, day, saved, selected }) {
  const { client } = usePortalSession();
  const { submit, notice, blocked } = useCommand(saved);
  const [confirm, ask] = useState(false);
  function save(e) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const data = {
      title: fields.get("title"),
      day: fields.get("day"),
      zone: fields.get("zone"),
      wall_time: fields.get("time") || null,
      reminder_minutes:
        fields.get("reminder") === "" ? null : Number(fields.get("reminder")),
    };
    if (marker)
      submit((o) =>
        client.editMarker(
          marker.id,
          { ...data, base_version: marker.version },
          o,
        ),
      );
    else submit((o) => client.createMarker(fields.get("calendar"), data, o));
  }
  return (
    <form onSubmit={save} className="stack">
      {!marker && (
        <Field label="Save on">
          <select
            required
            name="calendar"
            defaultValue={selected || calendars[0].id}
          >
            {calendars.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label} · {c.location}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Marker title">
        <input
          name="title"
          required
          defaultValue={marker?.title}
          maxLength={240}
        />
      </Field>
      <div className="fields">
        <Field label="Marker date">
          <input
            type="date"
            name="day"
            required
            defaultValue={marker?.day || day}
          />
        </Field>
        <Field label="Time (optional)">
          <input
            type="time"
            name="time"
            defaultValue={marker?.wall_time || ""}
          />
        </Field>
        <Field label="Time zone">
          <input
            name="zone"
            required
            maxLength={80}
            defaultValue={marker?.zone || "Asia/Dhaka"}
          />
        </Field>
        <Field label="Remind me this many minutes before">
          <input
            type="number"
            name="reminder"
            min="0"
            max="40320"
            defaultValue={marker?.reminder_minutes ?? ""}
          />
        </Field>
      </div>
      {notice}
      <div className="row wrap">
        <Btn type="submit" disabled={blocked}>
          Save marker
        </Btn>
        {marker && (
          <Btn
            disabled={blocked}
            onClick={() =>
              confirm
                ? submit((o) =>
                    client.removeMarker(
                      marker.id,
                      { base_version: marker.version },
                      o,
                    ),
                  )
                : ask(true)
            }
          >
            {confirm ? "Confirm removal" : "Remove marker"}
          </Btn>
        )}
      </div>
    </form>
  );
}

function Reminder({ marker, saved }) {
  const { client } = usePortalSession();
  const { submit, notice, blocked } = useCommand(saved);
  if (!marker.due_at || marker.dismissed) return null;
  const update = (action, minutes) =>
    submit((o) =>
      client.setReminderState(
        marker.id,
        { occurrence_id: marker.occurrence_id, action, minutes },
        o,
      ),
    );
  return (
    <div className="row wrap">
      Reminder · {new Date(marker.due_at).toLocaleString()}
      <Btn disabled={blocked} onClick={() => update("dismiss")}>
        Dismiss
      </Btn>
      {Date.parse(marker.due_at) <= Date.now() && (
        <Btn disabled={blocked} onClick={() => update("snooze", 10)}>
          Snooze 10 minutes
        </Btn>
      )}
      {notice}
    </div>
  );
}

function Bars({ events, weeks, today, select }) {
  const rows = schedule(
    events.map((e) => ({ ...e, due: e.end })),
    weeks,
  );
  return (
    <div className="calendarGrid">
      {rows.map(({ days, bars }) => (
        <section
          key={days[0]}
          className={"calendarWeek" + (days.length === 1 ? " singleDay" : "")}
        >
          {days.map((d) => (
            <time
              key={d}
              dateTime={d}
              aria-current={d === today ? "date" : undefined}
            >
              {new Date(d + "T12:00:00Z").toLocaleDateString(undefined, {
                weekday: "short",
                month: "short",
                day: "numeric",
                timeZone: "UTC",
              })}
            </time>
          ))}
          {bars.map(({ task: e, lane, left, right, label, first, last }) => {
            const name = (e.time ? e.time + " " : "") + e.title;
            const props = {
              className: "calendarSpan",
              style: {
                gridColumn: left + 1 + " / " + (right + 2),
                gridRow: lane + 2,
                borderColor: e.color,
              },
              title: name + " · " + e.start + " – " + e.end,
              "aria-label": name,
            };
            const content = (
              <>
                {!first ? "← " : ""}
                {label ? name : ""}
                {!last ? " →" : ""}
              </>
            );
            return e.kind === "task" ? (
              <a key={e.id} {...props} href={"#/Tasks/" + e.id}>
                {content}
              </a>
            ) : (
              <button
                key={e.id}
                {...props}
                type="button"
                onClick={() => select(e)}
              >
                {content}
              </button>
            );
          })}
        </section>
      ))}
    </div>
  );
}

export function Calendar({ spaces, today, general }) {
  const { client } = usePortalSession();
  const [day, move] = useState(today),
    [mode, view] = useState("Month"),
    [scope, choose] = useState("mine"),
    [space, locate] = useState("");
  const [selected, filter] = useState(""),
    [active, select] = useState(null),
    [data, show] = useState(null),
    [error, warn] = useState("");
  const [revision, refresh] = useState(0),
    [zone, setZone] = useState(
      Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Dhaka",
    );
  const weeks = periods(day, mode);
  const start = mode === "Year" ? day.slice(0, 4) + "-01-01" : weeks[0][0];
  const end =
    mode === "Year"
      ? shiftDate(start, "Year", 1)
      : addDays(weeks.at(-1).at(-1), 1);
  useEffect(() => {
    const ac = new AbortController();
    const options = { signal: ac.signal };
    warn("");
    show(null);
    select(null);
    Promise.all([
      client.listCalendars({ space_id: space || null }, options),
      client.getCalendar(
        {
          start,
          end,
          timezone: zone,
          scope,
          calendar_id: selected || null,
          space_id: space || null,
        },
        options,
      ),
    ])
      .then(([calendars, events]) => {
        if (!ac.signal.aborted) show({ calendars, events });
      })
      .catch((e) => {
        if (!ac.signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client, revision, scope, start, end, zone, selected, space]);
  const calendars = (data?.calendars || []).map((c) => ({
    ...c,
    location: spaces.find((s) => s.id === c.space_id)?.name,
  }));
  const editable = calendars.filter((c) => c.can_edit && !c.archived);
  function saved(result) {
    if (result?.scope) filter(result.archived ? "" : result.id);
    if (result?.calendar_id && result?.day) {
      filter(result.calendar_id);
      move(result.day);
    }
    refresh((r) => r + 1);
  }
  return (
    <div className="stack">
      <div className="connectedHead">
        <h1>Calendar</h1>
        <Btn onClick={() => saved()}>Refresh calendar</Btn>
      </div>
      <div className="row wrap">
        {["Day", "Week", "Month", "Year"].map((m) => (
          <Btn
            key={m}
            aria-pressed={m === mode}
            className={mode === m ? "primary" : ""}
            onClick={() => view(m)}
          >
            {m}
          </Btn>
        ))}
      </div>
      <div className="row wrap">
        <Btn onClick={() => move(shiftDate(day, mode, -1))}>Previous</Btn>
        <input
          aria-label="Current date"
          type="date"
          value={day}
          min="1901-01-01"
          max="9997-12-31"
          onChange={(e) => {
            if (e.target.value && e.target.validity.valid) move(e.target.value);
          }}
        />
        <Btn onClick={() => move(today)}>Today</Btn>
        <Btn onClick={() => move(shiftDate(day, mode, 1))}>Next</Btn>
      </div>
      <div className="fields">
        <Field label="Show work">
          <select value={scope} onChange={(e) => choose(e.target.value)}>
            <option value="mine">My work</option>
            <option value="visible">All visible work</option>
          </select>
        </Field>
        <Field label="Location">
          <select
            value={space}
            onChange={(e) => {
              locate(e.target.value);
              filter("");
            }}
          >
            <option value="">All locations</option>
            {spaces.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Marker calendar">
          <select value={selected} onChange={(e) => filter(e.target.value)}>
            <option value="">All marker calendars</option>
            {calendars
              .filter((c) => !c.archived)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label} · {c.location}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Display time zone">
          <select value={zone} onChange={(e) => setZone(e.target.value)}>
            {[
              ...new Set([
                "Asia/Dhaka",
                Intl.DateTimeFormat().resolvedOptions().timeZone,
                "UTC",
              ]),
            ]
              .filter(Boolean)
              .map((z) => (
                <option key={z}>{z}</option>
              ))}
          </select>
        </Field>
      </div>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <details>
            <summary>Create calendar</summary>
            <CalendarForm spaces={spaces} general={general} saved={saved} />
          </details>
          {calendars.some((c) => c.can_edit) && (
            <details>
              <summary>Manage calendars</summary>
              {calendars
                .filter((c) => c.can_edit)
                .map((c) => (
                  <details key={c.id}>
                    <summary>
                      {c.label} · {c.location}
                      {c.archived ? " · archived" : ""}
                    </summary>
                    <CalendarForm calendar={c} saved={saved} />
                  </details>
                ))}
            </details>
          )}
          {editable.length > 0 && !active && (
            <details>
              <summary>New marker</summary>
              <MarkerForm
                day={day}
                selected={selected}
                calendars={editable}
                saved={saved}
              />
            </details>
          )}
          {active && (
            <section className="stack" key={active.id}>
              <div className="connectedHead">
                <h2>{active.title}</h2>
                <Btn onClick={() => select(null)}>Close details</Btn>
              </div>
              <span>
                {active.start} {active.time}{" "}
                {active.until ? " – " + active.until : ""} {zone}
              </span>
              {active.kind === "shoot" ? (
                <a href={"#/Stories/" + active.document_id}>
                  Open shooting calls
                </a>
              ) : active.marker ? (
                <>
                  <Reminder marker={active.marker} saved={saved} />
                  {active.marker.can_edit && (
                    <MarkerForm marker={active.marker} saved={saved} />
                  )}
                </>
              ) : (
                <a href="#/Profile">Open my shift plan</a>
              )}
            </section>
          )}
          <Bars
            events={data.events}
            weeks={weeks}
            today={today}
            select={select}
          />
        </>
      )}
    </div>
  );
}
