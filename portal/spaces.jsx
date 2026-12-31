import { ProjectLocation, OpenBoard } from "./project-navigation";
import { useState, useEffect } from "react";
import {
  Plus,
  ArrowUpRight,
  Layers,
  SlidersHorizontal,
  Folder,
  Boxes,
  Settings2,
  MessageSquare,
  Eye,
} from "lucide-react";
import {
  use,
  name,
  people,
  manager,
  Avatar,
  Faces,
  Btn,
  Empty,
  Heading,
  Tabs,
  plural,
  matches,
  useViewSetting,
  MemberLink,
} from "./shared";

import {
  scopeData,
  archived,
  TaskPane,
  Meter,
  SmallSearch,
  immediate,
  isDone,
} from "./space-shared";
import { moduleLabel, savedTool } from "./module-model.mjs";
import { DirectoryPane, boardRoute } from "./space-directory";
import { PeoplePane, ChartPane } from "./space-people";
import {
  ProductionPane,
  ProgressPane,
  EpisodePane,
  GalleryPane,
  SheetPane,
} from "./space-production";
import { SpaceIdentity, WorkWeek, results } from "./space-office";
import { ProjectPanels } from "./project-panels";
import "./spaces.css";
export function SpacePage({ ctx, TaskList, Calendar, Thread }) {
  const { tab } = use();
  if (!ctx) return null;
  if (ctx.division && tab === "Work calendar") return <WorkWeek ctx={ctx} />;
  if (tab === "Directory") return <DirectoryPane ctx={ctx} />;
  if (tab === "People") return <PeoplePane ctx={ctx} />;
  if (tab === "Tasks") return <TaskPane ctx={ctx} TaskList={TaskList} />;
  if (tab === "Production")
    return <ProductionPane ctx={ctx} Calendar={Calendar} />;
  if (tab === "Projects") return <ProjectList ctx={ctx} />;
  if (tab === "Thread" && ctx.division)
    return (
      <Thread
        ids={["team:" + ctx.target.id]}
        target={"team:" + ctx.target.id}
      />
    );
  return null;
}
function ProjectList({ ctx }) {
  const { d, open } = use();
  const list = ctx.division
    ? ctx.projects
    : d.projects.filter(
        (p) =>
          p.parent === ctx.target.id &&
          (archived(d, ctx.target) || !archived(d, p)),
      );
  return (
    <div className="panel box spStack">
      <div className="between">
        <h2>
          {ctx.division ? "Projects" : "Subprojects"} <em>{list.length}</em>
        </h2>
        {manager && !ctx.division && (
          <Btn
            icon={Plus}
            onClick={() => open("New subproject", { project: ctx.target.id })}
          >
            Subproject
          </Btn>
        )}
      </div>
      <div>
        {list.map((p) => (
          <div className="spLine" key={p.id}>
            <Folder size={16} />
            <span className="spFill">
              <ProjectLocation project={p.id} />
            </span>
            <Meter tasks={ctx.tasks.filter((t) => t.project === p.id)} />
            <OpenBoard project={p.id} />
          </div>
        ))}
        {!list.length && <Empty>No projects in this view.</Empty>}
      </div>
    </div>
  );
}
export function Slot({ ctx, kind, TaskList, Thread, Calendar }) {
  const { d, go } = use();
  if (!ctx)
    return (
      <Empty>Source unavailable. Choose another workspace in Customize.</Empty>
    );
  const { target, division, ids } = ctx;
  if (kind === "directory" || kind === "files")
    return <DirectoryPane compact ctx={ctx} />;
  if (kind === "people") return <PeoplePane compact ctx={ctx} />;
  if (kind === "teamProgress" || kind === "progress")
    return <ProgressPane ctx={ctx} />;
  if (kind === "tasks")
    return <TaskPane ctx={ctx} TaskList={TaskList} compact />;
  if (kind === "episodes") return <EpisodePane ctx={ctx} />;
  if (kind === "breakdown" || kind === "shotList")
    return <SheetPane ctx={ctx} compact shots={kind === "shotList"} />;
  if (kind === "chart") return <ChartPane ctx={ctx} />;
  if (kind === "gallery" || kind === "player")
    return <GalleryPane ctx={ctx} player={kind === "player"} />;
  if (kind === "shifts" && ctx.division) return <WorkWeek ctx={ctx} />;
  if (kind === "calendar") return <Calendar ctx={ctx} />;
  if (kind === "projects" || kind === "creative")
    return <ProjectList ctx={ctx} />;
  if (kind === "thread") {
    const room = division ? "team:" + target.id : target.id;
    return <Thread ids={division ? [room] : ids} target={room} />;
  }
  const type = {
    script: "Cutroom",
    shots: "SceneFlow",
    mood: "Moodboard",
    storyboard: "SceneFlow",
  }[kind];
  const boards = d.boards.filter(
    (b) => ids.includes(b.project) && b.type === type,
  );
  return (
    <div className="panel box spStack">
      <h2>{kind === "storyboard" ? "Storyboard" : moduleLabel(type)}</h2>
      {boards.map((b) => (
        <div className="spLine locationRow" key={b.id}>
          <Layers size={16} />
          <span className="spFill">
            <button
              className="recordLink"
              onClick={() =>
                go(
                  ...boardRoute(b, kind === "storyboard" ? "Storyboard" : savedTool(d, b)),
                )
              }
            >
              {b.name}
            </button>
            <small>
              <ProjectLocation project={b.project} />
            </small>
          </span>
          <ArrowUpRight size={15} />
        </div>
      ))}
      {!boards.length && <Empty>No linked work.</Empty>}
    </div>
  );
}
export const linkedPanels = [
  "directory",
  "projects",
  "tasks",
  "people",
  "teamProgress",
  "breakdown",
  "shotList",
  "episodes",
  "gallery",
  "player",
  "chart",
  "calendar",
  "thread",
  "mood",
  "script",
  "shots",
  "storyboard",
];
const divisionLayout = [
  { id: "tasks", wide: false },
  { id: "projects", wide: false },
  { id: "thread", wide: false },
  { id: "people", wide: false },
];
export function DivisionsPage(props) {
  const { d, pid, go, open, tab, send, unread } = use();
  const [q, find] = useState(""),
    [filter, set] = useViewSetting("divisionList", "All"),
    [edit, arrange] = useState(false);
  useEffect(() => arrange(false), [tab, pid]);
  const key = "d:" + pid,
    ctx = scopeData(d, key),
    hidden = d.prefs.hiddenDivisions || [];
  const list = d.teams.filter(
    (t) =>
      matches(t.name + " " + t.participants.map(name).join(" "), q) &&
      (filter === "Hidden"
        ? hidden.includes(t.id)
        : !hidden.includes(t.id) &&
          (filter === "All" || t.type === filter.slice(0, -1))),
  );
  function card(t) {
    const c = scopeData(d, "d:" + t.id),
      { tasks, projects, space, members, lead } = c,
      urgent = tasks.filter((x) => immediate(d, x));
    const muted = hidden.includes(t.id),
      ping = unread.filter((m) => m.project === "team:" + t.id);
    return (
      <article className="panel box spDivision spStack" key={t.id}>
        <div className="between">
          <div className="row spFill memberActionRow">
            <span className="spIcon" style={{ color: space.settings.color }}>
              {space.settings.symbol || space.settings.code || (
                <Boxes size={18} />
              )}
            </span>
            <span className="spFill">
              <button className="recordLink" onClick={() => go(...c.route)}><b>{t.name}</b></button>
              <small>
                {t.type === "Group" ? "Group" : "Division"}
                {lead && <> · <MemberLink u={lead} space={c.key}/></>}
              </small>
            </span>
            {!!ping.length && <em>{ping.length} unread</em>}
          </div>
          <Btn
            className="ghost"
            icon={Eye}
            label={(muted ? "Show " : "Hide ") + t.name}
            onClick={() =>
              send(
                {
                  op: "prefs",
                  value: {
                    hiddenDivisions: muted
                      ? hidden.filter((k) => k !== t.id)
                      : [...hidden, t.id],
                  },
                },
                muted ? "Shown in Divisions" : "Moved to Hidden",
              )
            }
          />
          {space.manage && (
            <Btn
              icon={Settings2}
              className="ghost"
              label={"Settings for " + t.name}
              onClick={() => open("Division settings", { space: c.key })}
            />
          )}
        </div>
        {space.settings.description && <p>{space.settings.description}</p>}
        <button
          className="between"
          onClick={() => go(...c.route, "Production")}
        >
          <span>
            {plural(tasks.length, "task")} · {urgent.length} immediate
          </span>
          <Meter tasks={tasks} />
        </button>
        {(space.manage || space.settings.showScore !== false) &&
          results(d, tasks).scored.length > 0 && (
            <button onClick={() => go(...c.route, "Work calendar")}>
              Team delivery · {results(d, tasks).average}
            </button>
          )}
        <div className="between">
          <button onClick={() => go(...c.route, "Projects")}>
            {plural(projects.length, "project")}
          </button>
          <button onClick={() => go(...c.route, "People")}>
            {plural(space.groups.length, "team")}
          </button>
          <Btn
            icon={MessageSquare}
            className="ghost green"
            onClick={() => go(...c.route, "Thread")}
          >
            Thread
          </Btn>
        </div>
        <details className="spDetail">
          <summary>
            <Faces links ids={members} /> {plural(members.length, "member")}
          </summary>
          {members.map((k) => (
            <div className="spLine" key={k}>
              <Avatar link u={k} space={c.key} s={21} />
              <span className="spFill">
                <MemberLink u={k} space={c.key}/>
                <small>{people[k].role}</small>
              </span>
              <small>
                {plural(
                  tasks.filter((t) => t.owner === k && !isDone(d, t)).length,
                  "open task",
                )}
              </small>
            </div>
          ))}
          <Btn className="ghost green" onClick={() => go(...c.route, "People")}>
            View members & teams
          </Btn>
        </details>
      </article>
    );
  }
  if (!pid)
    return (
      <>
        <Heading
          sub="Your departments and working groups"
          actions={
            d.admin && (
              <>
                <Btn
                  icon={Settings2}
                  onClick={() => go("Admin", "Departments")}
                >
                  Manage divisions
                </Btn>
                <Btn
                  className="primary"
                  icon={Plus}
                  onClick={() => go("Admin", "Departments", "new")}
                >
                  New division
                </Btn>
              </>
            )
          }
        >
          Divisions
        </Heading>
        <div className="dirbar">
          <Tabs
            values={["All", "Departments", "Groups", "Hidden"]}
            active={filter}
            set={set}
          />
          <SmallSearch
            placeholder="Find divisions or people"
            value={q}
            set={find}
          />
        </div>
        <div className="spDivisions">{list.map(card)}</div>
        {!list.length && (
          <Empty>
            {filter === "Hidden"
              ? "No hidden divisions."
              : "No divisions match this view."}
          </Empty>
        )}
      </>
    );
  if (!ctx)
    return (
      <Empty>
        Division unavailable.{" "}
        <Btn onClick={() => go("Divisions")}>My divisions</Btn>
      </Empty>
    );
  const { space, target, tasks, ids, route, members, lead } = ctx;
  const render = (kind, source) => (
    <Slot {...props} ctx={source ? scopeData(d, source) : ctx} kind={kind} />
  );
  return (
    <>
      {tab === "Overview" && <SpaceIdentity ctx={ctx} />}
      <Heading
        sub={[
          space.settings.description,
          lead && <>Lead · <MemberLink u={lead} space={ctx.key}/></>,
          plural(tasks.filter((t) => immediate(d, t)).length, "immediate task"),
        ]
          .filter(Boolean)
          .map((item, i) => <span key={i}>{i>0 && " · "}{item}</span>)}
        actions={
          <>
            <Faces links ids={members} />
            {!!ctx.projects.length && (
              <Btn onClick={() => open("Project expenses", { space: ctx.key })}>
                Expenses
              </Btn>
            )}
            <Btn
              icon={MessageSquare}
              onClick={() => go("Messages", "team:" + target.id)}
            >
              Message
            </Btn>
            {space.manage && (
              <Btn
                icon={Settings2}
                label="Division settings"
                onClick={() => open("Division settings", { space: key })}
              />
            )}
          </>
        }
      >
        {space.settings.symbol} {target.name}
      </Heading>
      <div className="dirbar spNav">
        <Tabs
          values={[
            "Overview",
            "Projects",
            "Tasks",
            "Thread",
            "Directory",
            "Production",
            "People",
            "Work calendar",
          ]}
          active={tab}
          set={(k) => go(...route, k)}
        />
        {tab === "Overview" && (
          <Btn
            icon={SlidersHorizontal}
            className="ghost green"
            disabled={edit}
            onClick={() => arrange(true)}
          >
            Customize
          </Btn>
        )}
      </div>
      {tab === "Overview" ? (
        <ProjectPanels
          key={key}
          scope={ctx}
          defaults={divisionLayout}
          available={[...linkedPanels, "shifts"]}
          canConnect={linkedPanels}
          connect={render}
          slots={{}}
          editing={edit}
          onExit={() => arrange(false)}
          tasks={tasks}
          ids={ids}
          boards={[]}
        />
      ) : (
        <SpacePage {...props} ctx={ctx} />
      )}
    </>
  );
}
