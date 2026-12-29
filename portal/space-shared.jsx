import { useState } from "react";
import { Plus, Archive, Trash2, Columns3, Search, X } from "lucide-react";
import {
  use,
  id,
  name,
  manager,
  Btn,
  Select,
  Field,
  Toggle,
  Tabs,
  pick,
  matches,
  unique,
  descendants,
  imgFile,
  useViewSetting,
} from "./shared";
import { day, offset, simple, full } from "./seed.mjs";
import { templates, structures } from "./spaces.mjs";

export function archived(d, p) {
  for (let x = p; x; x = pick(d.projects, x.parent))
    if (d.spaces["p:" + x.id]?.settings.archived) return true;
  return false;
}
export function isDone(d, t) {
  return pick(d.projects, t.project)?.done === t.phase;
}
export function unplanned(d, t) {
  return !isDone(d, t) && (!t.owner || !t.start || !t.due);
}
export function immediate(d, t) {
  return (
    !isDone(d, t) &&
    (t.review === "Changes requested" ||
      t.review === "Submitted" ||
      t.blocked ||
      (t.start && t.start <= day()) ||
      (t.due && t.due <= offset(3)))
  );
}
export function scopeData(d, key, subtree = true) {
  const division = key.startsWith("d:"),
    space = d.spaces[key];
  const target = pick(division ? d.teams : d.projects, key.slice(2));
  if (!space || !target) return null;
  const ids = division
    ? target.projects.filter((k) => !archived(d, pick(d.projects, k)))
    : [
        target.id,
        ...(subtree
          ? descendants(d, target.id).filter(
              (k) => archived(d, target) || !archived(d, pick(d.projects, k)),
            )
          : []),
      ];
  const projects = d.projects.filter((x) => ids.includes(x.id));
  const members = unique([...space.order, ...target.participants]);
  const tasks = d.tasks.filter(
    (t) =>
      ids.includes(t.project) &&
      (!division || target.members.includes(t.owner)),
  );
  const lead =
    space.settings.supervisor ||
    (division ? target.leads[0] : target.approvers[0] || target.managers[0]);
  const route = [division ? "Divisions" : "Projects", target.id];
  return {
    key,
    space,
    target,
    division,
    ids,
    projects,
    tasks,
    members,
    lead,
    route,
  };
}
export function Meter({ tasks, counts = false }) {
  const { d } = use();
  const leaves = leafTasks(d, tasks);
  const done = leaves.filter((t) => isDone(d, t)).length,
    percent = Math.round((100 * done) / (leaves.length || 1));
  return (
    <span
      className="spMeter"
      title={done + " of " + leaves.length + " complete"}
    >
      <span>
        <i style={{ width: percent + "%" }} />
      </span>
      <b>
        {counts
          ? done + " / " + leaves.length
          : leaves.length
            ? percent + "%"
            : "—"}
      </b>
    </span>
  );
}
export function leafTasks(d, tasks) {
  const parents = new Set(
    tasks
      .map((t) => d.production[t.project]?.jobs[t.id]?.parent)
      .filter(Boolean),
  );
  return tasks.filter((t) => !parents.has(t.id));
}
export function SmallSearch({ value, set, placeholder = "Search" }) {
  return (
    <div className="spSearch">
      <Search size={15} />
      <input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </div>
  );
}
export function TaskPane({ ctx, TaskList, compact = false }) {
  const { d, go, open, sub } = use();
  const [filter, choose] = useViewSetting(
      "tasks-" + ctx.key,
      !compact && sub === "To plan" ? "To plan" : "All tasks",
    ),
    [q, find] = useState(""),
    [person, select] = useState(""),
    [team, filterTeam] = useState("");
  const tasks = ctx.tasks.filter(
    (t) =>
      (!team ||
        (t.group
          ? t.group === team
          : pick(ctx.space.groups, team)?.members.includes(t.owner))) &&
      matches(t.title + " " + name(t.owner), q) &&
      (!person || t.owner === person) &&
      (filter === "All tasks" ||
        (filter === "Completed"
          ? isDone
          : filter === "To plan"
            ? unplanned
            : immediate)(d, t)),
  );
  return (
    <div className="panel box spStack">
      <div className="between">
        {" "}
        <h2>
          Tasks <em>{tasks.length}</em>
        </h2>
        <div className="row">
          {!ctx.division && (
            <Btn
              className="ghost green"
              icon={Columns3}
              onClick={() => go("Taskboard", ctx.target.id)}
            >
              Open board
            </Btn>
          )}
          {ctx.division &&
            ctx.projects.some((p) =>
              p.participants.some(
                (k) => ctx.target.members.includes(k) && (manager || k === id),
              ),
            ) && (
              <Btn
                className="ghost green"
                icon={Plus}
                onClick={() => open("New task", { division: ctx.target.id })}
              >
                New task
              </Btn>
            )}
        </div>
      </div>
      <div className="spBar">
        <Tabs
          values={["All tasks", "Immediate", "To plan", "Completed"]}
          active={filter}
          set={choose}
        />
        {!compact && (
          <div className="spBar">
            <SmallSearch value={q} set={find} placeholder="Find tasks" />
            {ctx.space.groups.some((g) => g.visible) && (
              <Select
                label="Team"
                value={team}
                first="All teams"
                options={ctx.space.groups
                  .filter((g) => g.visible)
                  .map((g) => [g.id, g.name])}
                onChange={filterTeam}
              />
            )}
            <Select
              label="Assignee"
              value={person}
              first="All assignees"
              options={unique(ctx.tasks.map((t) => t.owner)).map((k) => [
                k,
                name(k),
              ])}
              onChange={select}
            />
          </div>
        )}
      </div>
      <TaskList items={tasks} showPath={ctx.ids.length > 1 || ctx.division} />
    </div>
  );
}
export function ProjectSetup() {
  const { d, modal: m, go, send, show, busy } = use();
  const edit = m.type === "Project settings" || m.type === "Division settings",
    division = m.type === "Division settings";
  const base = m.space || "p:" + m.project,
    ctx = scopeData(d, base);
  const source = ctx?.space.settings || {};
  const [state, set] = useState(() =>
    edit
      ? {
          ...source,
          name: ctx.target.name,
          type: source.type || "Custom",
          structure: source.structure || "Project",
        }
      : {
          name: "",
          parent: m.project || "",
          workflow: "simple",
          type: source.type || "Custom",
          departments: source.departments || [],
          structure:
            m.structure ||
            (source.structure === "Series"
              ? "Season"
              : source.structure === "Season"
                ? "Episode"
                : "Project"),
          season: source.season || "",
          runtime: source.runtime || "",
          seasons: 1,
          episodes: 1,
        },
  );
  const [dept, add] = useState("");
  const [pending, confirmName] = useState("");
  const patch = (x) => set({ ...state, ...x });
  const input = (key, title, type = "text", props = {}) => (
    <Field label={title}>
      <input
        type={type}
        value={state[key] || ""}
        onChange={(e) => patch({ [key]: e.target.value })}
        {...props}
      />
    </Field>
  );
  const select = (key, title, options, first) => (
    <Field label={title}>
      <Select
        label={title}
        first={first}
        value={state[key]}
        options={options}
        onChange={(x) =>
          patch(
            key === "type"
              ? { type: x, departments: templates[x] }
              : { [key]: x },
          )
        }
      />
    </Field>
  );
  async function save(e) {
    e.preventDefault();
    const value = {
      ...state,
      departments: unique(
        [...(state.departments || []), dept.trim()].filter(Boolean),
      ),
    };
    const data = await send(
      edit
        ? { op: "space", action: "settings", space: base, value }
        : {
            op: "project",
            name: state.name,
            project: state.parent,
            phases:
              state.workflow === "simple"
                ? simple
                : state.workflow === "full"
                  ? full
                  : [],
            setup: value,
          },
      edit ? "Settings updated" : "Project created",
    );
    if (data) {
      if (edit) show(null);
      else
        go("Projects", data.projects.find((p) => !pick(d.projects, p.id)).id);
    }
  }
  const season = state.structure === "Season",
    episode = state.structure === "Episode";
  return (
    <form className="stack spForm" onSubmit={save}>
      {!edit &&
        select(
          "parent",
          "Inside",
          d.projects.map((p) => [p.id, p.path]),
          d.admin ? "Projects root" : undefined,
        )}
      <div className="spFields symbol">
        {input("symbol", "Icon", "text", { maxLength: 8, placeholder: "◇" })}
        {input("name", "Name", "text", {
          required: true,
          disabled: division,
          autoFocus: !division,
          maxLength: 120,
        })}
      </div>
      {!division && (
        <>
          <div className="spFields">
            {select("type", "Project type", Object.keys(templates))}
            {select("structure", "Structure", structures)}
          </div>
          {state.structure === "Series" && !edit && (
            <div className="spFields">
              {input("seasons", "Generate seasons", "number", {
                min: 0,
                max: 50,
              })}
              {input("episodes", "Episodes per season", "number", {
                min: 0,
                max: 100,
              })}
            </div>
          )}
          {(season || episode) && (
            <div className="spFields">
              {input("season", "Season number", "number", { min: 1 })}
              {episode &&
                input("episode", "Episode number", "number", { min: 1 })}
            </div>
          )}
          {!edit &&
            select("workflow", "Starting workflow", [
              ["simple", "Simple · 3 phases"],
              ["full", "Animation · 6 phases"],
              ["empty", "Configure later"],
            ])}
          <div>
            <h3>Departments</h3>
            <div className="spBar">
              {(state.departments || []).map((n) => (
                <Btn
                  key={n}
                  label={"Remove " + n}
                  onClick={() =>
                    patch({
                      departments: state.departments.filter((x) => x !== n),
                    })
                  }
                >
                  {n}
                  <X size={13} />
                </Btn>
              ))}
            </div>
            <div className="row">
              <input
                value={dept}
                placeholder="Add a department"
                onChange={(e) => add(e.target.value)}
              />
              <Btn
                icon={Plus}
                label="Add department"
                disabled={!dept.trim()}
                onClick={() => {
                  patch({
                    departments: unique([
                      ...(state.departments || []),
                      dept.trim(),
                    ]),
                  });
                  add("");
                }}
              />
            </div>
          </div>
          <div className="spFields">
            {input("start", "Start", "date")}
            {input("due", "Due", "date")}
          </div>
          <div className="spFields">
            {input("runtime", "Runtime (minutes)", "number", { min: 0 })}
            {input("stage", "Production stage", "text", {
              placeholder: "e.g. Blocking",
            })}
          </div>
        </>
      )}
      {edit &&
        select(
          "supervisor",
          division ? "Head" : "Supervisor",
          ctx.members.map((k) => [k, name(k)]),
          "Use workspace lead",
        )}
      {edit && (
        <details className="spDetail">
          <summary>Appearance {division ? "& delivery" : ""}</summary>
          <div className="spStack">
            <div className="spFields">
              <Field label="Accent color">
                <input
                  type="color"
                  value={state.color || "#6b627d"}
                  onChange={(e) => patch({ color: e.target.value })}
                />
              </Field>
              {division &&
                input("code", "Division code", "text", { maxLength: 8 })}
            </div>
            {select(
              "cover",
              "Cover image",
              d.files
                .filter((f) => ctx.ids.includes(f.project) && imgFile(f))
                .map((f) => [f.id, f.name]),
              "No cover",
            )}
            <small>
              Choose an image from Project Files. Covers only appear inside the
              workspace.
            </small>
            {division && (
              <Toggle
                label="Show delivery score to members"
                on={state.showScore !== false}
                toggle={() => patch({ showScore: state.showScore === false })}
              />
            )}
          </div>
        </details>
      )}
      <Field label="Description">
        <textarea
          value={state.description || ""}
          onChange={(e) => patch({ description: e.target.value })}
        />
      </Field>
      <div className="spBar">
        {edit && !division && (
          <Btn
            icon={Archive}
            onClick={async () => {
              if (
                await send(
                  {
                    op: "space",
                    action: "archive",
                    space: base,
                    value: { archived: !source.archived },
                  },
                  source.archived ? "Project restored" : "Project archived",
                )
              )
                go("Projects");
            }}
          >
            {source.archived ? "Restore project" : "Archive project"}
          </Btn>
        )}
        {division && d.admin && (
          <Btn onClick={() => go("Admin", "Departments", ctx.target.id)}>
            Edit membership
          </Btn>
        )}
        <button className="btn primary" disabled={busy}>
          {edit ? "Save settings" : "Create"}
        </button>
      </div>
      {edit && !division && d.admin && !ctx.target.parent && (
        <details className="spDetail">
          <summary>Delete project</summary>
          <div className="spStack">
            <small>
              Move this project and its entire branch to Trash. An admin can
              restore the records. Type {ctx.target.name} to confirm.
            </small>
            <input
              value={pending}
              aria-label="Confirm project name"
              onChange={(e) => confirmName(e.target.value)}
            />
            <Btn
              icon={Trash2}
              disabled={pending !== ctx.target.name}
              onClick={async () => {
                if (
                  await send(
                    { op: "recycle", project: ctx.target.id, confirm: pending },
                    "Moved to Trash",
                  )
                )
                  go("Projects");
              }}
            >
              Move to Trash
            </Btn>
          </div>
        </details>
      )}
    </form>
  );
}
