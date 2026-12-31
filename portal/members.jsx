import {
  ArrowLeft,
  ChevronRight,
  FolderOpen,
  MessageSquare,
  Search,
} from "lucide-react";
import {
  use,
  id,
  name,
  people,
  Avatar,
  MemberLink,
  Btn,
  Badge,
  Empty,
  Tabs,
  Heading,
  dates,
  plural,
  useViewSetting,
} from "./shared";
import {
  directoryIds,
  directoryGroups,
  memberWork,
} from "./member-directory.mjs";
import { ProjectLocation } from "./project-navigation";
import { TaskSymbol } from "./task-symbol";
import { StaffMetrics } from "./staff";
import { MemberContext } from "./space-office";
import "./members.css";

export function Members() {
  const { pid } = use();
  return pid ? <Profile person={pid} /> : <Directory />;
}

function Directory() {
  const { d } = use();
  const [department, choose] = useViewSetting("memberDepartment", ""),
    [query, search] = useViewSetting("memberQuery", "");
  const departments = [
    ...new Set(
      directoryIds(d)
        .map((k) => people[k].team)
        .filter(Boolean),
    ),
  ].sort();
  const active = departments.includes(department) ? department : "";
  const groups = directoryGroups(d, active, query);
  const all = "All departments";
  return (
    <section className="memberDirectory">
      <Heading
        actions={
          <label className="memberSearch">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search members"
              aria-label="Search members"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
        }
      >
        Members
      </Heading>
      <Tabs
        values={[all, ...departments]}
        active={active || all}
        set={(value) => choose(value === all ? "" : value)}
      />
      {!groups.length && (
        <Empty>
          No members match these filters.{" "}
          <Btn
            className="ghost"
            onClick={() => {
              choose("");
              search("");
            }}
          >
            Clear filters
          </Btn>
        </Empty>
      )}
      {groups.map(([title, keys]) => (
        <section className="memberGroup" key={title}>
          <h2>
            {title} <small>{keys.length}</small>
          </h2>
          {keys.map((k) => {
            const count = d.assignedCounts?.[k];
            return (
              <MemberLink u={k} key={k} className="memberRow">
                <span aria-hidden="true" className="memberPortrait">
                  <Avatar u={k} s={34} />
                </span>
                <strong>{name(k)}</strong>
                <span>{people[k].team}</span>
                <span>
                  {Number.isInteger(count) && plural(count, "ongoing task")}
                </span>
                <ChevronRight size={16} aria-hidden="true" />
              </MemberLink>
            );
          })}
        </section>
      ))}
    </section>
  );
}

function Profile({ person: k }) {
  const { d, go, tab, open } = use();
  const work = memberWork(d, k);
  const back = (
    <Btn className="ghost" icon={ArrowLeft} onClick={() => go("Members")}>
      All members
    </Btn>
  );
  if (!work)
    return (
      <>
        {back}
        <Empty>This profile is unavailable.</Empty>
      </>
    );
  const { tasks, total, complete } = work;
  const p = people[k];
  const projects = new Map(d.projects.map((project) => [project.id, project]));
  const message = d.contacts.includes(k);
  const position = [p.role, p.team, p.mode].filter(Boolean).join(" · ");
  return (
    <article className="memberProfile">
      {back}
      <div className="memberIntro">
        <Avatar u={k} s={72} />
        <div>
          <h1>{p.name}</h1>
          <p>{position}</p>
          {p.bio && <p className="memberBio">{p.bio}</p>}
        </div>
        <div className="row wrap">
          {d.admin && (
            <Btn onClick={() => go("Admin", "Users", k)}>
              Edit user &amp; access
            </Btn>
          )}
          {k === id ? (
            <Btn className="primary" onClick={() => go("Profile")}>
              My account
            </Btn>
          ) : (
            <Btn
              icon={MessageSquare}
              className="primary"
              disabled={!message}
              title={
                message
                  ? undefined
                  : "Direct messaging is unavailable for this account"
              }
              onClick={() => go("Messages", "dm:" + [id, k].sort().join(":"))}
            >
              Message
            </Btn>
          )}
        </div>
      </div>
      <section className="memberWork">
        <div className="memberWorkHeading">
          <h2>
            {plural(total, complete ? "ongoing task" : "visible ongoing task")}
          </h2>
          {tasks.length > 0 && total > tasks.length && (
            <small>Showing {tasks.length} you can access</small>
          )}
        </div>
        {!tasks.length && (
          <Empty>
            {!complete || total
              ? "You don’t have access to any ongoing tasks."
              : "No ongoing tasks."}
          </Empty>
        )}
        {tasks.map((t) => {
          const project = projects.get(t.project);
          return (
            <div key={t.id} className="memberWorkRow">
              <TaskSymbol task={t} small />
              <div>
                <button
                  className="recordLink"
                  onClick={() => open("Task details", { task: t.id })}
                >
                  {t.title}
                </button>
                <ProjectLocation project={project.id} />
              </div>
              <Badge value={t.review || t.phase} />
              <small>{dates(t.due)}</small>
              <Btn
                icon={FolderOpen}
                className="ghost"
                label={"Open " + project.name + " directory"}
                onClick={() => go("Projects", project.id, "Directory")}
              />
            </div>
          );
        })}
      </section>
      {/^[pd]:/.test(tab) && <MemberContext person={k} space={tab} />}
      <StaffMetrics person={k} />
    </article>
  );
}
