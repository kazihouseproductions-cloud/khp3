// @ts-check
import { useMemo, useState } from "react";
import {
  BookOpen,
  Clapperboard,
  Columns3,
  FolderOpen,
  FolderPlus,
  LockKeyhole,
  Palette,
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
} from "./shared";
import { tools } from "./creative-links.mjs";
import { ProjectLocation } from "./project-navigation";
import { accessModes } from "./organization.mjs";
import { useChanges } from "./admin";
import {
  accessRows,
  canEditProjectAccess,
  memberRows,
  searchAccess,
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
  Moodboard: Palette,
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
    ...tools,
  ];
  function run(action) {
    if (action === "Open project") return go("Projects", project);
    if (action === "Open board") return go("Taskboard", project);
    if (tools.includes(action)) return go(action, project);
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
  if (why === "Admin" || why === "Member") return detail || why;
  if (why?.endsWith(" · All projects")) return "All projects";
  if (why === "No grant" || why === "No access") return "No access";
  if (why === "Direct") return "Direct access";
  if (effective.ok && !why?.startsWith("Direct") && why !== "Managed in Admin")
    return "Via " + why;
  return why;
}
export function ProjectAccess() {
  const { d, modal, send, show, open, busy } = use();
  const p = pick(d.projects, modal.project);
  const editable = canEditProjectAccess(d, p);
  const [group, filter] = useState(modal.group || "All"),
    [query, find] = useState(modal.query || "");
  const [rules, setRules] = useState(modal.rules || {}),
    [members, setMembers] = useState(p.members);
  const [error, warn] = useState("");
  const { review, warning } = useChanges();
  const rows = useMemo(
    () =>
      d.admin
        ? accessRows(d, "project", p.id, rules)
        : memberRows(d, p, members),
    [d, p, rules, members],
  );
  const visible = searchAccess(rows, query, group);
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
        { ...modal, rules, query, group },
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
      show(null);
  }
  const cancel = () =>
    modal.fromOptions ? open("Project options", { project: p.id }) : show(null);
  return (
    <div className="projectAccess">
      <div className="accessProject">
        <ProjectLocation project={p.id} />
        <small>
          {count === 1 ? "1 person" : count + " people"} with access
        </small>
      </div>
      <label className="accessSearch">
        <Search size={16} aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => find(e.target.value)}
          aria-label="Search users and teams"
          placeholder="Search users and teams"
        />
      </label>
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
      <div
        className="accessList"
        key={group + ":" + query}
        role="list"
        aria-label="Project access"
      >
        {visible.map((row) => {
          const { label, key, team, effective, locked } = row;
          const k = key.slice(5);
          return (
            <div
              className={"accessRow" + (rules[key] ? " edited" : "")}
              key={key}
              role="listitem"
            >
              {team ? (
                <span className="accessTeam">
                  <Users size={17} aria-hidden="true" />
                </span>
              ) : (
                <Avatar u={k} s={30} />
              )}
              <span className="accessName">
                <strong>{label}</strong>
                <small>{accessDescription(row)}</small>
              </span>
              {locked ? (
                d.admin || editable ? (
                  <small className="accessLock">
                    <LockKeyhole size={13} aria-hidden="true" />
                    {d.admin ? "Protected" : "Managed"}
                  </small>
                ) : null
              ) : d.admin ? (
                <Select
                  label={"Rule for " + label}
                  value={row.mode}
                  options={Object.entries(accessModes)}
                  onChange={(value) => modify(row, value)}
                />
              ) : (
                <input
                  type="checkbox"
                  aria-label={"Access for " + label}
                  checked={effective.ok}
                  onChange={(e) =>
                    setMembers(
                      e.target.checked
                        ? [...members, k]
                        : members.filter((user) => user !== k),
                    )
                  }
                />
              )}
            </div>
          );
        })}
        {!visible.length && <Empty>No matching users or teams.</Empty>}
      </div>
      {editable && (
        <small className="accessHint">
          {d.admin
            ? "This branch includes subprojects. Individual rules take priority over team rules."
            : "You can change direct membership. An admin manages team access and inherited rules."}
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
