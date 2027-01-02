// @ts-check
import { useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  X,
  BookOpen, PencilRuler,
  Clapperboard,
  Columns3,
  FolderOpen,
  FolderPlus,
  LockKeyhole,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
  Users,
  Wallet,
} from "lucide-react";
import {
  use,
  Btn,
  Toggle,
  Empty,
  Avatar,
  Select,
  pick,
  plural,
  manager,
  MemberLink,
} from "./shared";
import { ProjectLocation } from "./project-navigation";
import { useChanges } from "./admin";
import {
  accessRows,
  canEditProjectAccess,
  memberRows,
  searchAccess,
  sharingSections,
} from "./project-access.mjs";
import "./project-access.css";

const actionIcons = {
  "Open board": Columns3,
  "Open project": FolderOpen,
  "New task": Plus,
  Upload,
  "Project settings": Settings,
  "New subproject": FolderPlus,
  "Manage phases": SlidersHorizontal,
  "Project expenses": Wallet,
  Canvas:PencilRuler,
  Cutroom: BookOpen,
  SceneFlow: Clapperboard,
};
export function ProjectOptions() {
  const { modal, open, go, d, send, busy } = use();
  const project = modal.project,
    p = pick(d.projects, project);
  const quiet = d.prefs.quiet || [],
    muted = quiet.includes(project);
  const actions = [
    "Open board",
    "Open project",
    "New task",
    "Upload",
    ...(manager ? ["Project settings", "New subproject", "Manage phases"] : []),
    "Project expenses",
    "Cutroom",
    "SceneFlow",
    "Canvas",
  ];
  function run(action) {
    if (action === "Open project") return go("Projects", project);
    if (action === "Open board") return go("Taskboard", project);
    if (["Cutroom","SceneFlow","Canvas"].includes(action)) return go(action, "p:" + project);
    open(action, { project, space: "p:" + project });
  }
  return (
    <div className="projectMenu">
      <div className="projectMenuTop">
        <ProjectLocation project={project} />
        <Btn
          icon={ShieldCheck}
          className="primary"
          onClick={() => open("Members", { project, fromOptions: true })}
        >
          {canEditProjectAccess(d, p) ? "Edit access" : "View access"}
        </Btn>
      </div>
      <div className="projectActions" role="group" aria-label="Project actions">
        {actions.map((action) => {
          const Icon = actionIcons[action];
          return (
            <button type="button" key={action} onClick={() => run(action)}>
              <Icon size={17} aria-hidden="true" />
              {action}
            </button>
          );
        })}
      </div>
      <div className="projectQuiet">
        <Toggle
          label="Direct alerts only"
          on={muted}
          toggle={() =>
            !busy &&
            send(
              {
                op: "prefs",
                value: {
                  quiet: muted
                    ? quiet.filter((k) => k !== project)
                    : [...quiet, project],
                },
              },
              "Notification preference saved",
            )
          }
        />
        <p>
          Keep mentions, replies, assignments, deadlines and reviews for this
          project.
        </p>
      </div>
    </div>
  );
}

function accessDescription({ team, detail, effective }) {
  if (team) {
    const scope = effective.from
      ? (effective.ok ? "Shared from " : "Excluded by ") + effective.from
      : detail;
    return (
      scope +
      " · " +
      effective.count +
      " of " +
      effective.total +
      " with access"
    );
  }
  const why = effective.why;
  if (why === "Supervisor access" || why?.startsWith("Supervises ")) return why;
  if (why === "Admin" || why === "Member") return detail || why;
  if (why?.endsWith(" · All projects")) return "All projects";
  if (why === "No grant" || why === "No access") return "No access";
  if (why === "Direct") return "Direct access";
  if (effective.ok && !why?.startsWith("Direct") && why !== "Managed in Admin")
    return "Via " + why;
  return why;
}
export function ProjectAccess() {
  const { d, modal, send, show, open, go, busy } = use();
  const p = pick(d.projects, modal.project);
  const editable = canEditProjectAccess(d, p);
  const [group, filter] = useState(modal.group || "All"),
    [query, find] = useState(modal.query || "");
  const [rules, setRules] = useState(modal.rules || {}),
    [members, setMembers] = useState(modal.members || p.members);
  const [error, warn] = useState("");
  const { review, warning } = useChanges();
  const rows = useMemo(
    () =>
      d.admin
        ? accessRows(d, "project", p.id, rules)
        : memberRows(d, p, members),
    [d, p, rules, members],
  );
  const [browsing, browse] = useState(!!(modal.browsing || modal.query));
  const search = useRef(null);
  const visible = searchAccess(rows, query, group);
  const sections = sharingSections(visible, browsing);
  function reset() {
    find("");
    filter("All");
    browse(false);
    search.current?.focus();
  }
  function add(row) {
    if (!editable || row.locked || busy) return;
    if (d.admin) modify(row, "allow");
    else setMembers([...members, row.key.slice(5)]);
    reset();
  }
  const count = rows.filter((x) => !x.team && x.effective.ok).length;
  const changed = d.admin
    ? Object.keys(rules).length
    : rows.filter(
        (x) =>
          !x.team &&
          !x.locked &&
          x.effective.ok !== p.members.includes(x.key.slice(5)),
      ).length;
  function modify(row, value) {
    const next = { ...rules };
    if (row.base === value) delete next[row.key];
    else next[row.key] = value;
    setRules(next);
  }
  async function save() {
    if (!editable || !changed || busy) return;
    if (d.admin)
      return review(
        "projectAccess",
        p.id,
        { rules },
        { ...modal, rules, query, group, browsing },
      );
    warn("");
    if (
      await send(
        { op: "members", project: p.id, members },
        "Access updated",
        undefined,
        undefined,
        warn,
      )
    )
      modal.created ? goToProject() : show(null);
  }
  const goToProject = () => go("Projects", p.id);
  const cancel = () =>
    modal.created ? goToProject() :
    modal.fromOptions ? open("Project options", { project: p.id }) : show(null);
  return (
    <div className="projectAccess">
      {modal.created && <p role="status">Project created. Access changes still need to be saved.</p>}
      <div className="accessProject">
        <ProjectLocation project={p.id} />
        <small>
          {count === 1 ? "1 person" : count + " people"} with access
        </small>
      </div>
      {editable && (d.browserDemo ? <small>Direct supervisors get access while their reports have access.</small> : d.admin && <small>Review the supervisor grants included with new members.</small>)}
      <div className="accessSearch">
        <Search size={16} aria-hidden="true" />
        <input
          type="search"
          ref={search}
          value={query}
          onChange={(e) => {
            find(e.target.value);
            browse(!!e.target.value.trim());
            if (!e.target.value.trim()) filter("All");
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape" && browsing) {
              event.preventDefault();
              event.stopPropagation();
              reset();
            }
            if (
              event.key === "Enter" &&
              query.trim() &&
              sections["Add to project"].length === 1 &&
              visible.length === 1 &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              add(sections["Add to project"][0]);
            }
          }}
          aria-label="Search users and teams"
          placeholder={
            d.admin
              ? "Add people or teams"
              : editable
                ? "Add people or find teams"
                : "Search people and teams"
          }
        />
        <Btn
          icon={browsing ? X : ChevronDown}
          className="ghost"
          label={browsing ? "Close directory" : "Browse people and teams"}
          aria-expanded={browsing}
          onClick={() => {
            if (browsing) reset();
            else {
              browse(true);
              search.current?.focus();
            }
          }}
        />
      </div>
      {browsing && (
        <div role="group" className="accessGroups" aria-label="Filter by type">
          {["All", "Users", "Teams"].map((label) => (
            <button
              type="button"
              key={label}
              aria-pressed={group === label}
              onClick={() => filter(label)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="accessList" key={group + ":" + query + browsing}>
        {Object.entries(sections).map(
          ([section, items]) =>
            !!items.length && (
              <section key={section}>
                <h3>{section}</h3>
                <div role="list" aria-label={section}>
                  {items.map((row) => {
                    const { label, key, team, effective, locked } = row;
                    const k = key.slice(5);
                    const adding = section === "Add to project";
                    const modified = d.admin
                      ? !!rules[key]
                      : !locked && effective.ok !== p.members.includes(k);
                    const direct = row.mode !== "inherit";
                    return (
                      <div
                        className={"accessRow" + (modified ? " edited" : "")}
                        key={key}
                        role="listitem"
                      >
                        {team ? (
                          <span className="accessTeam">
                            <Users size={17} aria-hidden="true" />
                          </span>
                        ) : (
                          <Avatar link u={k} s={32} />
                        )}
                        <span className="accessName">
                          <strong>
                            {team ? label : <MemberLink u={k}>{label}</MemberLink>}
                            {!team && k === d.user && " (you)"}
                          </strong>
                          <small>
                            {adding
                              ? team
                                ? "Team · " + plural(effective.total, "member")
                                : row.email || row.detail || "Member"
                              : accessDescription(row)}
                          </small>
                        </span>
                        {locked ? (
                          d.admin || editable ? (
                            <small className="accessLock">
                              <LockKeyhole size={13} aria-hidden="true" />
                              {d.admin ? "Admin" : "Managed"}
                            </small>
                          ) : null
                        ) : adding ? (
                          <Btn
                            label={"Add " + label}
                            icon={Plus}
                            disabled={busy}
                            onClick={() => add(row)}
                          >
                            Add
                          </Btn>
                        ) : d.admin ? (
                          <Select
                            label={"Rule for " + label}
                            value={row.mode}
                            options={Object.entries({
                              inherit: direct
                                ? "Remove direct rule"
                                : effective.ok
                                  ? "Inherited"
                                  : "No direct rule",
                              allow: "This project",
                              tree: "Include subprojects",
                              deny: "Exclude here",
                              exclude: "Exclude branch",
                            })}
                            onChange={(value) => modify(row, value)}
                          />
                        ) : (
                          <Btn
                            className="ghost"
                            label={
                              (effective.ok ? "Remove " : "Restore ") + label
                            }
                            disabled={busy}
                            onClick={() =>
                              effective.ok
                                ? setMembers(
                                    members.filter((user) => user !== k),
                                  )
                                : add(row)
                            }
                          >
                            {effective.ok ? "Remove" : "Restore"}
                          </Btn>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ),
        )}
        {!Object.values(sections).some((items) => items.length) && (
          <Empty>No matching users or teams.</Empty>
        )}
      </div>
      {editable && (
        <small className="accessHint">
          {d.admin
            ? "Individual rules override team access. Removing a rule can restore inherited access."
            : "You can share with individual members. An admin manages teams and inherited access."}
        </small>
      )}
      {warning}
      {error && <p role="alert">{error}</p>}
      <div className="accessFooter">
        <span role="status">{changed ? plural(changed, "change") : null}</span>
        <Btn onClick={cancel} disabled={busy}>
          {editable ? "Cancel" : modal.fromOptions ? "Back" : "Done"}
        </Btn>
        {editable && (
          <Btn className="primary" disabled={!changed || busy} onClick={save}>
            {busy
              ? d.admin
                ? "Checking…"
                : "Saving…"
              : d.admin
                ? "Review changes"
                : "Save access"}
          </Btn>
        )}
      </div>
    </div>
  );
}
