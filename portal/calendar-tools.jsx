// @ts-check
import { useState } from "react";
import { CalendarPlus } from "lucide-react";
import {
  use,
  id,
  manager,
  pick,
  unique,
  Field,
  Select,
  Btn,
  dates,
  Empty,
  useViewSetting,
} from "./shared";
import { day } from "./seed.mjs";
import { addDays, begins } from "./calendar.mjs";
import { pendingExtension } from "./task-work.mjs";
import { datePlan, moveRange, taskAction } from "./desk-data.mjs";
import { DeskUndo, PersonFilter } from "./desk-local";
import { isDone } from "./space-shared";

export function useCalendarTools(
  tasks,
  date,
  { project, mine, scope, context, defaultProject, resetScope },
) {
  const {
    d,
    desk: { local },
    open,
  } = use();
  const [options, set] = useViewSetting("calendarOptions" + (context || ""), {
    person: "",
    phase: "",
    department: "",
    color: "Project",
    calendar: "",
  });
  const { person, phase, department, color, calendar } = options;
  const patch = (x) => set({ ...options, ...x });
  const matches = (t) =>
    (!person ||
      t.owner === person ||
      local.plans?.[t.id]?.helpers?.includes(person) ||
      local.plans?.[t.id]?.stageOwner === person) &&
    (!phase || t.phase === phase) &&
    (!department || department === t.department);
  const keys = unique(
    tasks.map((t) =>
      color === "Owner" ? t.owner : color === "Phase" ? t.phase : t.department,
    ),
  );
  function accent(t, tones, defaultColor) {
    if (color === "Project") return defaultColor;
    if (color === "Stage") return local.plans?.[t.id]?.color || defaultColor;
    const key =
      color === "Owner" ? t.owner : color === "Phase" ? t.phase : t.department;
    const team = d.teams.find((team) => team.name === key || team.id === key);
    return (
      (color === "Department" && local.teamColors?.[team?.id]) ||
      tones[Math.max(0, keys.indexOf(key)) % tones.length]
    );
  }
  function canMove(t) {
    return (
      !t.id.startsWith("shoot/") &&
      (manager || t.owner === id) &&
      !isDone(d, t) &&
      t.review !== "Approved"
    );
  }
  const draggable = (t) =>
    canMove(t)
      ? {
          draggable: true,
          onDragStart: (e) =>
            e.dataTransfer.setData("application/x-khp-task", t.id),
          onKeyDown: (e) => {
            if (e.key.toLowerCase() === "r" && !e.metaKey && !e.ctrlKey) {
              e.preventDefault();
              open("Reschedule", { task: t.id });
            }
          },
          "aria-keyshortcuts": "R",
        }
      : {};
  function drop(date) {
    return {
      onDragOver: (e) => {
        if (e.dataTransfer.types.includes("application/x-khp-task"))
          e.preventDefault();
      },
      onDrop: (e) => {
        const t = pick(tasks, e.dataTransfer.getData("application/x-khp-task"));
        if (t && canMove(t)) {
          e.preventDefault();
          open("Reschedule", { task: t.id, date });
        }
      },
    };
  }
  const all = Object.values(local.markers || {}).filter(
    (m) =>
      (!m.project || pick(d.projects, m.project)) &&
      (!scope || scope.includes(m.project)),
  );
  const markers = all.filter((m) => !calendar || calendar === m.calendar);
  const n = [
    project,
    mine,
    person,
    phase,
    department,
    calendar,
    color !== "Project",
  ].filter(Boolean).length;
  const controls = (
    <details className="deskCalendar" open={!!n || innerWidth > 720}>
      <summary>Filters and markers{n ? " · " + n + " active" : ""}</summary>
      <div className="deskBar calendarDesk">
        <PersonFilter
          values={tasks.map((t) => t.owner)}
          value={person}
          set={(person) => patch({ person })}
        />
        <Select
          label="Calendar department"
          first="All departments"
          options={unique(tasks.map((t) => t.department).filter(Boolean))}
          value={department}
          onChange={(department) => patch({ department })}
        />
        <Select
          label="Calendar phase"
          first="All phases"
          options={unique(tasks.map((t) => t.phase))}
          value={phase}
          onChange={(phase) => patch({ phase })}
        />
        <Select
          label="Color by"
          options={["Project", "Owner", "Department", "Phase", "Stage"].map(
            (k) => [k, "Color by " + k.toLowerCase()],
          )}
          value={color}
          onChange={(color) => patch({ color })}
        />
        <Btn
          onClick={() => {
            resetScope();
            patch({
              person: "",
              phase: "",
              department: "",
              calendar: "",
              color: "Project",
            });
          }}
        >
          Reset filters
        </Btn>
        <DeskUndo />
      </div>
      <div className="deskBar calendarDesk">
        <Select
          label="Marker calendar"
          first="All marker calendars"
          value={calendar}
          options={unique(all.map((m) => m.calendar))}
          onChange={(calendar) => patch({ calendar })}
        />
        <Btn
          icon={CalendarPlus}
          onClick={() =>
            open("Calendar marker", {
              date,
              project: project || defaultProject || "",
              calendar,
            })
          }
        >
          Add marker
        </Btn>
        {markers
          .filter((m) => m.date === date)
          .map((m) => (
            <Btn
              key={m.id}
              onClick={() => open("Calendar marker", { marker: m.id })}
            >
              {m.title}
            </Btn>
          ))}
        <small>Drag to a date or press R on a task to reschedule</small>
      </div>
    </details>
  );
  return {
    controls,
    draggable,
    drop,
    accent,
    matches,
    markers,
    plans: local.plans,
  };
}

export function Marker() {
  const {
    d,
    modal,
    desk: { local, put },
    show,
  } = use();
  const marker = local.markers?.[modal.marker];
  const [item, set] = useState(
    marker || {
      id: crypto.randomUUID(),
      date: modal.date,
      project: modal.project || "",
      title: "",
      calendar: modal.calendar || "Personal",
      remind: false,
    },
  );
  if (item.project && !pick(d.projects, item.project))
    return <Empty>Project unavailable</Empty>;
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        put("markers", item.id, item, "calendar marker");
        show(null);
      }}
    >
      <Field label="Marker">
        <input
          maxLength={100}
          required
          value={item.title}
          onChange={(e) => set({ ...item, title: e.target.value })}
        />
      </Field>
      <Field label="Date">
        <input
          type="date"
          required
          value={item.date}
          onChange={(e) => set({ ...item, date: e.target.value })}
        />
      </Field>
      <Field label="Personal calendar">
        <input
          list="calendarNames"
          maxLength={60}
          required
          value={item.calendar}
          onChange={(e) => set({ ...item, calendar: e.target.value })}
        />
      </Field>
      <datalist id="calendarNames">
        {unique(Object.values(local.markers || {}).map((m) => m.calendar)).map(
          (k) => (
            <option key={k}>{k}</option>
          ),
        )}
      </datalist>
      <Field label="Project">
        <Select
          first="Personal"
          value={item.project}
          options={d.projects.map((p) => [p.id, p.path])}
          onChange={(project) => set({ ...item, project })}
        />
      </Field>
      <label className="deskCheck">
        <input
          type="checkbox"
          checked={item.remind}
          onChange={(e) => set({ ...item, remind: e.target.checked })}
        />
        Remind me on the dashboard that day
      </label>
      {item.remind && (
        <Field label="Notify at (Dhaka)">
          <input
            type="time"
            value={item.time || ""}
            onChange={(e) => set({ ...item, time: e.target.value })}
          />
        </Field>
      )}
      <div className="row">
        <button
          className="btn primary"
          disabled={!item.title.trim() || !item.calendar.trim()}
        >
          Save marker
        </button>
        {marker && (
          <Btn
            onClick={() => {
              put("markers", item.id, null);
              show(null);
            }}
          >
            Remove
          </Btn>
        )}
      </div>
    </form>
  );
}

export function Reschedule() {
  const { d, modal, send, busy, show, desk, open, say } = use();
  const t = pick(d.tasks, modal.task);
  const [range, set] = useState(
    modal.date && begins(t)
      ? moveRange(t, modal.date)
      : { start: t.start || "", due: t.due || "" },
  );
  const [reason, write] = useState("");
  if ((!manager && t.owner !== id) || isDone(d, t) || t.review === "Approved")
    return <Empty>This assignment cannot be rescheduled.</Empty>;
  const action = datePlan(t, range, manager, day());
  const extension = action === "extend" || action === "request";
  const warning = {
    pending: "Resolve the pending extension before changing this date.",
    past: "The new deadline must be today or later.",
    restricted: "A manager can bring this deadline forward.",
  }[action];
  const invalid =
    warning ||
    (!range.due && !!t.due) ||
    (range.start && range.due && range.start > range.due);
  async function submit(e) {
    e.preventDefault();
    if (invalid || busy) return;
    let data = await send(
      extension
        ? {
            op: "extension",
            task: t.id,
            status: manager ? "Extended" : "Requested",
            to: range.due,
            reason,
          }
        : taskAction(t, range),
      action === "request" ? "Extension requested" : "Schedule updated",
    );
    if (!data) return;
    let changed = pick(data.tasks, t.id);
    if (extension && changed && range.start !== (t.start || "")) {
      if (action === "request") {
        const request = pendingExtension(changed);
        if (request)
          await desk.put(
            "ranges",
            t.id,
            {
              request: request.id,
              to: range.due,
              start: range.start,
              fromStart: t.start || "",
            },
            "schedule request",
            true,
          );
      } else {
        const scheduled = await send(
          taskAction(changed, { start: range.start }),
          "Schedule updated",
          null,
          crypto.randomUUID(),
          undefined,
          data.contentRev,
        );
        if (!scheduled) {
          show(null);
          say("Deadline saved. Reopen the task to reschedule the start.");
          return;
        }
        data = scheduled;
        changed = pick(data.tasks, t.id);
      }
    }
    if (
      action !== "request" &&
      changed &&
      datePlan(changed, t, manager, day()) === "save" &&
      (!changed.due || t.due)
    ) {
      desk.remember({
        label: "date change",
        revert: async () => {
          const result = await send(
            taskAction(changed, { start: t.start || "", due: t.due || "" }),
            "Dates restored",
            null,
            crypto.randomUUID(),
            undefined,
            data.contentRev,
          );
          if (result) desk.remember(null);
        },
      });
    } else desk.remember(null);
    show(null);
  }
  return (
    <form className="stack" onSubmit={submit}>
      <h3>{t.title}</h3>
      <p>
        Current dates · {dates(t.start)} – {dates(t.due)}
      </p>
      <div className="fields">
        <Field label="Start">
          <input
            type="date"
            value={range.start}
            onChange={(e) => set({ ...range, start: e.target.value })}
          />
        </Field>
        <Field label="Deadline">
          <input
            type="date"
            required={!!t.due}
            value={range.due}
            onChange={(e) => set({ ...range, due: e.target.value })}
          />
        </Field>
      </div>
      <div className="row">
        {[-1, 1].map((delta) => (
          <Btn
            key={delta}
            onClick={() =>
              set(
                begins(range)
                  ? moveRange(range, addDays(begins(range), delta))
                  : { ...range, due: addDays(day(), delta) },
              )
            }
          >
            {delta === 1 ? "1 day later" : "1 day earlier"}
          </Btn>
        ))}
      </div>
      {action === "save" && t.due && range.due < t.due && (
        <p>Moving the deadline back later will require an extension.</p>
      )}
      {extension && (
        <>
          <p>
            {action === "request"
              ? "The current dates stay in place until approval. A proposed start is visible in this browser workspace."
              : "The deadline is recorded first. Any new start date is saved next."}
          </p>
          <Field label="Reason">
            <textarea
              required
              value={reason}
              onChange={(e) => write(e.target.value)}
            />
          </Field>
        </>
      )}
      {invalid && (
        <p role="alert">{warning || "Check the start and deadline."}</p>
      )}
      <div className="row">
        <button
          className="btn primary"
          disabled={
            busy ||
            !!invalid ||
            (extension && !reason.trim()) ||
            (range.start === (t.start || "") && range.due === (t.due || ""))
          }
        >
          {action === "request"
            ? "Request extension"
            : action === "extend"
              ? "Extend deadline"
              : "Save dates"}
        </button>
        <Btn onClick={() => open("Task details", { task: t.id })}>
          Open task
        </Btn>
      </div>
    </form>
  );
}
