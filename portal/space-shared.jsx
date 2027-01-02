import { useState } from "react";
import { episodePercent, taskParent } from "./frontend-rules.mjs";
import { assignedTo } from "./task-views.mjs";
import { Plus, Archive, Trash2, Search, X } from "lucide-react";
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
import { day, offset } from "./business-date.mjs";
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
  const { d, desk } = use();
  const plans=desk?.local?.plans||{};
  const leaves = leafTasks(d, tasks,plans);
  const done = leaves.filter((t) => isDone(d, t)).length,
    percent = episodePercent(d,leaves,plans);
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
export function leafTasks(d, tasks, plans={}) {
  const parents = new Set(
    tasks
      .map((t) => taskParent(d,t,plans))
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
  const { d, open, sub } = use();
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
      (!person || assignedTo(t, person)) &&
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
  const { d, modal: m, go, send, show, busy, remote, say } = use();
  const division = m.type === "Division settings";
  const base = m.space || "p:" + m.project,
    ctx = scopeData(d, base);
  const source = ctx?.space.settings || {};
  const [state, set] = useState(() => ({
    ...source,
    name: ctx.target.name,
    type: source.type || "Custom",
    structure: source.structure || "Project",
  }));
  const [dept, add] = useState("");
  const [pending, confirmName] = useState("");
  const [proposal, review] = useState(null);
  const prepare = (kind, fields = {}) => review({kind,project_id:ctx.target.id,
    base_version:ctx.target.record.version,...fields});
  if (process.env.KHP_AUTH && proposal) return <remote.ProjectReview proposal={proposal} back={() => review(null)} />;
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
    if (process.env.KHP_AUTH && !division) {
      const metadata = {description:value.description || "",production:value.type,
        labels:value.departments,runtime:value.runtime === "" || value.runtime == null ? null : Number(value.runtime)};
      const changed = metadata.description !== source.description || metadata.production !== source.type ||
        metadata.runtime !== source.runtime || JSON.stringify(metadata.labels) !== JSON.stringify(source.departments);
      const number = raw => raw == null || raw === "" ? null : Number(raw);
      const details = v => ({
        symbol:v.symbol || "",color:v.color || null,stage:v.stage || "",
        start_date:v.start || null,due_date:v.due || null,
        supervisor_id:v.supervisor || null,cover_id:v.cover || null,
        season:number(v.season),episode:number(v.episode),
      });
      const revised = JSON.stringify(details(source)) !== JSON.stringify(details(value));
      const rename = value.name.trim() !== ctx.target.name;
      if (!value.name.trim()) return say("Enter a project name.");
      if (value.start && value.due && value.due < value.start)
        return say("Choose a due date on or after the start date.");
      if (value.structure === source.structure && !changed && !revised) {
        if (rename) return prepare("move",{parent_id:ctx.target.record.parent_id, name:value.name.trim()});
        return say("No changes to save.");
      }
      if (value.structure !== source.structure && ["Season","Episode"].includes(value.structure))
        return say("Generate seasons and episodes from a series.");
      return prepare("edit",{structure:value.structure,...(changed ? {metadata} : {}),
        ...(revised ? {details:details(value)} : {}),...(rename ? {name:value.name.trim()} : {})});
    }
    if (await send({ op: "space", action: "settings", space: base, value }, "Settings updated"))
      show(null);
  }
  const season = state.structure === "Season",
    episode = state.structure === "Episode";
  return (
    <form className="stack spForm" onSubmit={save}>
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
          {(season || episode) && (
            <div className="spFields">
              {input("season", "Season number", "number", { min: 1 })}
              {episode &&
                input("episode", "Episode number", "number", { min: 1 })}
            </div>
          )}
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
      {select(
        "supervisor",
        division ? "Head" : "Supervisor",
        ctx.members.map((k) => [k, name(k)]),
        "Use workspace lead",
      )}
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
      <Field label="Description">
        <textarea
          value={state.description || ""}
          onChange={(e) => patch({ description: e.target.value })}
        />
      </Field>
      <div className="spBar">
        {!division && (
          <Btn
            icon={Archive}
            onClick={async () => {
              if (process.env.KHP_AUTH) return prepare(source.archived ? "unarchive" : "archive");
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
          Save settings
        </button>
      </div>
      {!division && d.admin && !ctx.target.parent && (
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
                if (process.env.KHP_AUTH) return prepare("recycle", {confirm_name:pending});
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
