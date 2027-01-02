import { ProjectLocation } from "./project-navigation";
import { useState } from "react";
import {
  Plus,
  ChevronRight,
  ChevronDown,
  ArrowUpRight,
  Folder,
  Settings2,
  Columns3,
  Film,
  Upload,
  Play,
  Camera,
  Video,
} from "lucide-react";
import {
  use,
  id,
  name,
  people,
  manager,
  dates,
  Avatar,
  Faces,
  Btn,
  Empty,
  Select,
  Field,
  Tabs,
  pick,
  plural,
  matches,
  unique,
  pathOf,
  descendants,
  fileUrl,
  imgFile,
  MemberLink,
  MemberNames,
} from "./shared";
import { TaskSymbol } from "./task-symbol";
import { productionRows, itemRoute } from "./spaces.mjs";

import {
  SmallSearch,
  leafTasks,
  isDone,
  Meter,
  scopeData,
} from "./space-shared";
import { boardRoute } from "./space-directory";
import { ChartPane } from "./space-people";
export function ProgressPane({ ctx }) {
  const { d, open } = use();
  const [filter, set] = useState("All"),
    [show, change] = useState("Percentage"),
    [expand, toggle] = useState({}),
    [mode, group] = useState("Department");
  const all = leafTasks(d, ctx.tasks),
    counts = show === "Tasks";
  const filterTask = (t) =>
    filter === "All" ||
    (filter === "Completed"
      ? isDone(d, t)
      : !isDone(d, t) &&
        (filter === "Ongoing" ||
          t.phase !== pick(d.projects, t.project).phases[0]));
  const dept = (t) =>
    d.production[t.project].jobs[t.id]?.team ||
    people[t.owner]?.team ||
    "Unassigned";
  const team = (t) =>
    (
      pick(ctx.space.groups, t.group) ||
      ctx.space.groups.find((x) => x.members.includes(t.owner))
    )?.name || "Other members";
  const groups =
    mode === "Department"
      ? [dept, team, (t) => t.owner]
      : mode === "Project"
        ? [(t) => pathOf(d, t.project), dept, (t) => t.owner]
        : [(t) => t.phase, (t) => t.owner];
  const level = (items, depth = 0, root = "") => {
    if (depth === groups.length)
      return items.filter(filterTask).map((t) => (
        <div className="spLine locationRow" key={t.id}>
          <TaskSymbol task={t} small />
          <span className="spFill">
            <button
              className="recordLink"
              onClick={() => open("Task details", { task: t.id })}
            >
              {t.title}
            </button>
            <small>
              <ProjectLocation project={t.project} />
            </small>
          </span>
          <small>
            {t.phase} · {dates(t.due)}
          </small>
        </div>
      ));
    const by = groups[depth],
      names = unique(items.map(by));
    return names.map((n) => {
      const rows = items.filter((t) => by(t) === n),
        k = root + "/" + n,
        person = depth === groups.length - 1;
      const on = expand[k] ?? expand.all ?? false;
      if (!rows.some(filterTask)) return null;
      return (
        <div key={k}>
          <div className="spLine memberActionRow">
            <button aria-label={"Toggle " + (person ? name(n) : n)}
              onClick={() => toggle({ ...expand, [k]: !on })} aria-expanded={on}>
              {on ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            </button>
            {person && <Avatar link u={n} s={21} />}
            <span className="spFill">{person ? <MemberLink u={n}/> : n}</span>
            <small>{plural(rows.length, "task")}</small>
            <Meter tasks={rows} counts={counts} />
          </div>
          {on && <div className="spBranch">{level(rows, depth + 1, k)}</div>}
        </div>
      );
    });
  };
  return (
    <div className="panel box spStack">
      <div className="between">
        <h2>
          Progress <em>{plural(all.length, "task")}</em>
        </h2>
        <Meter tasks={all} counts={counts} />
      </div>
      <div className="spBar">
        <Tabs
          values={["All", "Ongoing", "In progress", "Completed"]}
          active={filter}
          set={set}
        />
        <Select
          label="Group by"
          value={mode}
          options={["Department", "Project", "Stage"]}
          onChange={group}
        />
        <Select
          label="Display"
          value={show}
          options={["Percentage", "Tasks"]}
          onChange={change}
        />
        <Btn className="ghost" onClick={() => toggle({ all: !expand.all })}>
          {expand.all ? "Collapse all" : "Expand all"}
        </Btn>
      </div>
      <div>
        {level(all)}
        {!all.some(filterTask) && <Empty>No matching tasks.</Empty>}
      </div>
    </div>
  );
}
export function EpisodePane({ ctx }) {
  const { go, open, d, desk, remote, refresh } = use();
  const [detail, set] = useState("Medium"),
    [by, group] = useState("Stage"),
    [fold, collapse] = useState({});
  const projects = ctx.division ? ctx.projects : scopeData(d, ctx.key).projects;
  const roots = projects.filter((p) => !pick(projects, p.parent));
  const children = (p) => projects.filter((t) => t.parent === p.id);
  const settings = (p) => d.spaces["p:" + p.id].settings;
  const episode = (p) => settings(p).structure === "Episode";
  const hasEpisodes = projects.some(episode);
  const total = projects.reduce(
    (n, p) =>
      n +
      ((hasEpisodes ? episode(p) : !children(p).length)
        ? +settings(p).runtime || 0
        : 0),
    0,
  );
  function row(p, depth = 0) {
    const x = settings(p),
      ids = [p.id, ...descendants(d, p.id)].filter((k) => pick(projects, k)),
      items = leafTasks(d, ctx.division ? ctx.tasks : d.tasks,desk.local.plans).filter((t) =>
        ids.includes(t.project),
      ),
      kids = children(p);
    const active = items.filter((t) => !isDone(d, t));
    const stage =
      x.stage || active[0]?.phase || (items.length ? "Completed" : "To plan");
    const credits = unique(items.map((t) => t.owner));
    const field = (t) =>
      by === "Stage"
        ? t.phase
        : d.production[t.project].jobs[t.id]?.team ||
          people[t.owner]?.team ||
          "Other";
    const next =
      x.structure === "Series"
        ? "Season"
        : x.structure === "Season"
          ? "Episode"
          : episode(p)
            ? "Shot"
            : "Project";
    return (
      <div key={p.id} className={depth ? "spBranch" : ""}>
        <div className="spLine">
          <button
            disabled={!kids.length}
            aria-label={"Toggle " + p.name}
            onClick={() => collapse({ ...fold, [p.id]: !fold[p.id] })}
          >
            {fold[p.id] ? (
              <ChevronRight size={16} />
            ) : (
              <ChevronDown size={16} />
            )}
          </button>
          <button className="spFill" onClick={() => go("Projects", p.id)}>
            {x.symbol} {p.name}
            <small>
              {x.structure || "Project"}
              {x.runtime ? " · " + x.runtime + " min" : ""}
              {x.due ? " · " + dates(x.due) : ""}
            </small>
          </button>
          {detail !== "Simple" && <small>{stage}</small>}
          <Meter tasks={items} />
          {detail === "Full" && <Faces links ids={credits} />}
          <Btn
            icon={Folder}
            label={"Directory of " + p.name}
            className="ghost"
            onClick={() => go("Projects", p.id, "Directory")}
          />
          {manager && (
            <>
              <Btn
                icon={Settings2}
                className="ghost"
                label={"Edit " + p.name}
                onClick={() => open("Project settings", { project: p.id })}
              />
              <Btn
                icon={Plus}
                className="ghost"
                label={"Add " + next + " to " + p.name}
                onClick={() =>
                  open("New subproject", { project: p.id, structure: next })
                }
              />
            </>
          )}
        </div>
        {detail === "Full" && !fold[p.id] && (
          <div className="spBar spStage">
            {unique(items.map(field)).map((n) => (
              <span key={n}>
                {n}
                <Meter tasks={items.filter((t) => field(t) === n)} counts />
              </span>
            ))}
            {episode(p) && (
              <Btn
                onClick={() => go("Projects", p.id, "Production", "Shot list")}
              >
                Shot list
              </Btn>
            )}
            <small>
              Credits · {credits.length ? <MemberNames ids={credits} /> : "Unassigned"}
            </small>
          </div>
        )}
        {!fold[p.id] && kids.map((k) => row(k, depth + 1))}
      </div>
    );
  }
  return (
    <div className="panel box spStack">
      <div className="between">
        <h2>
          Episode tracker{" "}
          <em>
            {plural(projects.filter(episode).length, "episode")} · {total} min
          </em>
        </h2>
        <div className="spBar">
          <Tabs
            values={["Simple", "Medium", "Full"]}
            active={detail}
            set={set}
          />
          <Select
            label="Progress by"
            options={["Stage", "Department"]}
            value={by}
            onChange={(v) => {
              group(v);
              set("Full");
            }}
          />
        </div>
      </div>
      {process.env.KHP_AUTH && !ctx.division && ctx.target.record?.can_generate_series && (
        <remote.GenerateSeries project={ctx.target.record} onCreated={refresh} />
      )}
      <div>{roots.map((p) => row(p))}</div>
    </div>
  );
}
export function Planner() {
  const { modal, send, show, d, busy } = use();
  const [review, confirmPlan] = useState(null);
  const scheduled = process.env.KHP_AUTH ? d.viewer.manage : manager;
  const [work, set] = useState(() =>
    modal.items.map((x) => ({
      key: x.key,
      title: x.name,
      description: x.description,
      project: x.project,
      owner: id,
      department: x.category,
      phase: pick(d.projects, x.project).phases[0] || "",
      start: "",
      due: "",
      task: "",
    })),
  );
  const patch = (i, p) =>
    set(work.map((x, n) => (n === i ? { ...x, ...p } : x)));
  const submit = async (e) => {
    e.preventDefault();
    if (process.env.KHP_AUTH) {
      const draft=await send({op:"planWork",work});
      if (draft) confirmPlan({...draft.productionReview,request:crypto.randomUUID()});
    } else if (await send({ op: "planWork", work }, "Tasks connected")) show(null);
  };
  if (process.env.KHP_AUTH && review) return <div className="stack spForm">
    <ul>{review.effects.map((text,i)=><li key={i}>{text}</li>)}</ul>
    <div className="row wrap">
      <Btn disabled={busy} onClick={()=>confirmPlan(null)}>Back to plan</Btn>
      <Btn className="primary" disabled={busy} onClick={async()=>{
        if (await send({op:"planWork",review},"Tasks connected",null,review.request)) show(null);
      }}>Confirm work links</Btn>
    </div>
  </div>;
  return (
    <form className="stack spForm" onSubmit={submit}>
      {work.length > 1 && (
        <small>
          Plan {work.length} production items. Use the first row to set shared
          dates and assignments.
        </small>
      )}
      {work.map((x, i) => {
        const p = pick(d.projects, x.project);
        return (
          <div className="spStack spRole" key={x.key}>
            <b>{modal.items[i].name}</b>
            <small>
              <ProjectLocation project={p.id} /> · {x.department}
            </small>
            <Select
              label="Link task"
              first="Create new task"
              value={x.task}
              options={d.tasks
                .filter(
                  (t) => t.project === p.id && (process.env.KHP_AUTH ? t.record.can_edit : manager || t.owner === id),
                )
                .map((t) => [t.id, t.title])}
              onChange={(task) => patch(i, { task })}
            />
            {!x.task && (
              <>
                <Field label="Task title">
                  <input
                    value={x.title}
                    required
                    onChange={(e) => patch(i, { title: e.target.value })}
                  />
                </Field>
                <div className="spFields">
                  <Field label="Assigned to">
                    <Select
                      value={x.owner}
                      options={(scheduled ? p.participants : [id]).map((k) => [
                        k,
                        name(k),
                      ])}
                      onChange={(owner) => patch(i, { owner })}
                    />
                  </Field>
                  <Field label="Stage">
                    <Select
                      value={x.phase}
                      first={!p.phases.length ? "Set phases first" : undefined}
                      options={process.env.KHP_AUTH ? p.columns.filter(col=>!col.finish).map(col=>col.label).slice(0,scheduled?undefined:1) : p.phases}
                      onChange={(phase) => patch(i, { phase })}
                    />
                  </Field>
                </div>
                <div className="spFields">
                  {["start", "due"].map((k) => (
                    <Field key={k} label={k === "start" ? "Start" : "Due"}>
                      <input
                        type="date"
                        disabled={process.env.KHP_AUTH && !scheduled}
                        value={x[k]}
                        onChange={(e) => patch(i, { [k]: e.target.value })}
                      />
                    </Field>
                  ))}
                </div>
                {i === 0 && work.length > 1 && (
                  <Btn
                    onClick={() =>
                      set(
                        work.map((r) => {
                          const proj = pick(d.projects, r.project);
                          return {
                            ...r,
                            owner: proj.participants.includes(x.owner)
                              ? x.owner
                              : r.owner,
                            phase: proj.phases.includes(x.phase)
                              ? x.phase
                              : r.phase,
                            start: x.start,
                            due: x.due,
                          };
                        }),
                      )
                    }
                  >
                    Apply to all compatible rows
                  </Btn>
                )}
              </>
            )}
          </div>
        );
      })}
      <button
        className="btn primary"
        disabled={busy || work.some((x) => !x.task && !x.phase)}
      >
        Save & connect
      </button>
    </form>
  );
}
const allColumns = [
  "Item",
  "Stage",
  "Progress",
  "Department",
  "Assigned",
  "Due",
  "Description",
];
export function SheetPane({ ctx, shots = false, compact = false }) {
  const { d, go, open, anchor, send } = use();
  const pref = shots ? "shotColumns" : "breakdownColumns";
  const [q, find] = useState(""),
    [dept, group] = useState(
      !compact && anchor.startsWith("dept-") ? anchor.slice(5) : "",
    ),
    [order, sort] = useState("Item"),
    [selected, check] = useState([]),
    [columns, set] = useState(d.prefs[pref] || allColumns),
    [edit, custom] = useState(false),
    [desc, direction] = useState(false),
    [view, change] = useState("Sheet");
  const src = productionRows(d, ctx.ids).filter((x) =>
    shots ? ["Shots", "Storyboard"].includes(x.category) : true,
  );
  const items = src.map((x) => {
    const jobs = ctx.tasks.filter(
      (t) =>
        t.id === x.task ||
        t.workKeys?.includes(x.key) ||
        d.taskReferences[t.id]?.some(
          (r) =>
            r.id === x.board &&
            ((x.category === "Shots" && r.clip === x.anchor) ||
              (x.category === "Scenes" && r.scene === x.anchor)),
        ),
    );
    return {
      ...x,
      jobs,
      Item: x.name,
      Stage: jobs[0]?.phase || x.stage || "To plan",
      Progress: jobs.filter((t) => isDone(d, t)).length / (jobs.length || 1),
      Department: x.category,
      Assigned: unique(jobs.map((t) => name(t.owner))).join(", "),
      Due: jobs
        .map((t) => t.due)
        .filter(Boolean)
        .sort()[0],
      Description: x.description,
    };
  });
  const rows = items
    .filter(
      (x) =>
        (!dept || dept === x.category) &&
        matches(
          [x.name, x.category, x.Stage, x.Assigned, x.description].join(" "),
          q,
        ),
    )
    .sort(
      (a, b) =>
        (desc ? -1 : 1) *
        String(a[order] ?? "").localeCompare(
          String(b[order] ?? ""),
          undefined,
          { numeric: true },
        ),
    );
  const plan = (items) => open("Plan production tasks", { items });
  const todo = rows.filter((x) => !x.jobs.length && x.canPlan !== false);
  const chosen = todo.filter((x) => selected.includes(x.key));
  function visit(x) {
    if (process.env.KHP_AUTH && x.route) return go(...x.route);
    if (x.file)
      return open("Picture breakdown", {
        file: x.file,
        project: x.project,
        v: x.version,
        area: x.id,
      });
    const b = pick(d.boards, x.board);
    if (!b) return go("Projects", x.project, "Directory");
    go(...itemRoute(b, x));
  }
  const swap = (i, j) => {
    const a = [...columns];
    [a[i], a[j]] = [a[j], a[i]];
    set(a);
  };
  const visible = view === "List" ? ["Item", "Stage"] : columns;
  return (
    <div className="panel box spStack">
      <div className="between">
        <h2>
          {shots ? "Shot list" : "Breakdown"} <em>{rows.length}</em>
        </h2>
        <div className="spBar">
          <Tabs values={["List", "Sheet"]} active={view} set={change} />
          <Btn icon={Columns3} onClick={() => custom(!edit)}>
            Columns
          </Btn>
          <Btn
            icon={Plus}
            className="primary"
            disabled={!chosen.length || chosen.length > 100}
            onClick={() => plan(chosen)}
          >
            Plan selected ({chosen.length})
          </Btn>
        </div>
      </div>
      {edit && (
        <div className="spBar spRole">
          {unique([...columns, ...allColumns]).map((col, i) => (
            <div className="row" key={col}>
              <label className="spCheck">
                <input
                  disabled={col === "Item"}
                  type="checkbox"
                  checked={columns.includes(col)}
                  onChange={() =>
                    set(
                      columns.includes(col)
                        ? columns.filter((n) => n !== col)
                        : [...columns, col],
                    )
                  }
                />
                {col}
              </label>
              {columns.includes(col) && (
                <>
                  <button
                    disabled={!i}
                    aria-label={"Move " + col + " left"}
                    onClick={() => swap(i, i - 1)}
                  >
                    ←
                  </button>
                  <button
                    disabled={i === columns.length - 1}
                    aria-label={"Move " + col + " right"}
                    onClick={() => swap(i, i + 1)}
                  >
                    →
                  </button>
                </>
              )}
            </div>
          ))}
          <Btn
            onClick={async () => {
              if (
                await send(
                  { op: "prefs", value: { [pref]: columns } },
                  "Columns saved",
                )
              )
                custom(false);
            }}
          >
            Save columns
          </Btn>
        </div>
      )}
      <div className="spBar">
        <SmallSearch value={q} set={find} placeholder="Filter items" />
        <Select
          label="Department"
          first="All departments"
          options={unique([
            ...items.map((x) => x.category),
            ...(ctx.space.settings.departments || []),
          ])}
          value={dept}
          onChange={group}
        />
        <small>{plural(todo.length, "item")} to plan</small>
      </div>
      {rows.length ? (
        <div className="spScroll">
          <table className="spTable">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="Select unplanned items"
                    checked={!!todo.length && chosen.length === todo.length}
                    onChange={() =>
                      check(
                        chosen.length === todo.length
                          ? []
                          : todo.map((x) => x.key),
                      )
                    }
                  />
                </th>
                {visible.map((k) => (
                  <th key={k}>
                    <button
                      onClick={() => {
                        direction(order === k ? !desc : false);
                        sort(k);
                      }}
                    >
                      {k} {k === order ? (desc ? "↓" : "↑") : ""}
                    </button>
                  </th>
                ))}
                <th>Tasks</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.key}>
                  <td>
                    <input
                      type="checkbox"
                      disabled={!!x.jobs.length || x.canPlan === false}
                      checked={chosen.includes(x)}
                      aria-label={"Select " + x.name}
                      onChange={() =>
                        check(
                          selected.includes(x.key)
                            ? selected.filter((k) => k !== x.key)
                            : [...selected, x.key],
                        )
                      }
                    />
                  </td>
                  {visible.map((k) => (
                    <td key={k}>
                      {k === "Item" ? (
                        <button className="spSource" onClick={() => visit(x)}>
                          {x.name}
                          <small>
                            {pick(d.boards, x.board)?.name ||
                              pick(d.files, x.file)?.name ||
                              pick(d.projects, x.project)?.name}{" "}
                            · {x.category}
                          </small>
                        </button>
                      ) : k === "Progress" ? (
                        <Meter tasks={x.jobs} />
                      ) : k === "Due" && x.Due ? (
                        dates(x.Due)
                      ) : k === "Description" && x.Description ? (
                        <details className="spDescription">
                          <summary>
                            {x.Description.slice(0, 44)}
                            {x.Description.length > 44 ? "…" : ""}
                          </summary>
                          {x.Description}
                        </details>
                      ) : (
                        x[k] || "—"
                      )}
                    </td>
                  ))}
                  <td>
                    {x.jobs.map((t) => (
                      <button
                        className="spSource"
                        key={t.id}
                        onClick={() => open("Task details", { task: t.id })}
                      >
                        <TaskSymbol task={t} small />{t.title}
                      </button>
                    ))}
                    {!x.jobs.length && x.canPlan !== false && (
                      <Btn icon={Plus} onClick={() => plan([x])}>
                        Plan
                      </Btn>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>
          {q || dept
            ? "No matching items."
            : "Scenes, shots and script inventory appear here as you build them."}
          {!ctx.division && (
            ["Cutroom", "SceneFlow"].map((family) => (
              <Btn key={family} onClick={() => go(family, "p:" + ctx.target.id)}>
                Open {family}
              </Btn>
            ))
          )}
        </Empty>
      )}
    </div>
  );
}
export function GalleryPane({ ctx, player = false }) {
  const { d, go, open, send, busy } = use();
  const [project, choose] = useState(ctx.projects[0]?.id || ""),
    [selected, select] = useState(""),
    [filter, set] = useState("");
  const videos = (f) => /\.(webm|mov|mp4|m4v)$/i.test(f.name);
  const files = d.files
    .filter(
      (f) =>
        ctx.ids.includes(f.project) &&
        (player ? videos(f) : imgFile(f) || videos(f)),
    )
    .filter((f) => !filter || f.project === filter);
  const active = pick(files, selected) || files[0];
  const flows = d.boards.filter(
    (b) => ctx.ids.includes(b.project) && b.type === "SceneFlow",
  );
  const capture = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = "";
    const result = await send(
      { op: "upload", project, name: "BTS-" + Date.now() + "-" + file.name },
      "Saved in Project Files",
      file,
    );
    if (result) {
      set("");
      select(process.env.KHP_AUTH ? result.transfer.file_id : result.files[0].id);
    }
  };
  return (
    <div className="panel box spStack">
      <div className="between">
        <h2>
          {player ? "Player" : "Gallery"} <em>{files.length}</em>
        </h2>
        <div className="spBar">
          {ctx.projects.length > 1 && (
            <Select
              label="Filter gallery"
              first="All projects"
              value={filter}
              options={ctx.projects.map((p) => [p.id, p.name])}
              onChange={(k) => {
                set(k);
                choose(k || ctx.projects[0].id);
              }}
            />
          )}
          {project && (
            <Btn icon={Upload} onClick={() => open("Upload", { project })}>
              Upload
            </Btn>
          )}
        </div>
      </div>
      {player && !!flows.length && (
        <div className="spBar">
          {flows.map((b) => (
            <Btn
              key={b.id}
              icon={Play}
              onClick={() => go(...boardRoute(b, "Player"))}
            >
              {b.name}
            </Btn>
          ))}
        </div>
      )}
      {project && !player && (
        <div className="spBar">
          <small>
            Behind the scenes · <ProjectLocation project={project} />
          </small>
          {["image", "video"].map((kind, i) => (
            <label key={kind} className="btn">
              {i ? <Video size={15} /> : <Camera size={15} />}
              {i ? "Video" : "Photo"}
              <input
                hidden
                disabled={busy}
                type="file"
                accept={kind + "/*"}
                capture="environment"
                onChange={capture}
              />
            </label>
          ))}
        </div>
      )}
      {active && (player || selected) && (
        <div className="spViewer">
          {videos(active) ? (
            <video controls preload="metadata" src={fileUrl(active)} />
          ) : (
            <img src={fileUrl(active)} alt={active.name} />
          )}
          <Btn
            className="ghost"
            onClick={() => open("File details", { file: active.id })}
          >
            {active.name} <ArrowUpRight size={14} />
          </Btn>
        </div>
      )}
      <div className="spGallery">
        {files.map((f) => (
          <button key={f.id} onClick={() => select(f.id)}>
            {imgFile(f) ? (
              <img loading="lazy" src={fileUrl(f)} alt="" />
            ) : (
              <span>
                <Film size={22} />
              </span>
            )}
            <small>{f.name}</small>
          </button>
        ))}
      </div>
      {!files.length && (
        <Empty>
          {player
            ? "No project videos yet."
            : "Project photos and videos will appear here."}
        </Empty>
      )}
    </div>
  );
}
export function ProductionPane({ ctx, Calendar }) {
  const { sub, go } = use();
  const panels = {
    Progress: ProgressPane,
    Breakdown: SheetPane,
    "Shot list": SheetPane,
    Episodes: EpisodePane,
    "Org chart": ChartPane,
    Gallery: GalleryPane,
    Player: GalleryPane,
    Calendar,
  };
  const key = Object.hasOwn(panels, sub) ? sub : "Progress",
    Panel = panels[key];
  return (
    <div className="spStack">
      <div className="spBar">
        <Tabs
          values={Object.keys(panels)}
          active={key}
          set={(k) => go(...ctx.route, "Production", k)}
        />
      </div>
      <Panel
        key={key}
        ctx={ctx}
        shots={key === "Shot list"}
        player={key === "Player"}
      />
    </div>
  );
}
