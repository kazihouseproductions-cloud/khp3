import { useState } from "react";
import {
  Users,
  UserPlus,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  Plus,
  ChevronRight,
  Check,
  Search,
  Building2,
  Folder,
  Pencil,
  UserMinus,
  RotateCcw,
  LockKeyhole,
  AlertCircle,
  FolderTree,
  ArrowUpRight,
} from "lucide-react";
import {
  use,
  id,
  name,
  Btn,
  Heading,
  Avatar,
  Select,
  Field,
  Empty,
  Faces,
  matches,
  plural,
  pick,
  dates,
  time,
  useViewSetting,
  MemberLink,
  MemberNames,
} from "./shared";
import {
  capabilities,
  active,
  roleOf,
  eligible,
  personKeys,
  allowed,
  teamUsers,
  reportsOf,
  accessModes,
  requestRoute,
} from "./organization.mjs";
import { accessRows, projectRules } from "./project-access.mjs";
import { canSupervise } from "./workspace-navigation.mjs";
import { Supervisor, WorkspaceActions } from "./dashboard";
import "./admin.css";
const sections = {
  Users: "Users",
  Departments: "Departments",
  Roles: "Roles",
  Reporting: "Reporting lines",
  Access: "Project access",
  Activity: "Activity",
};
const rightsText = (r) =>
  !r
    ? "Choose a role"
    : r.id === "admin" || r.key === "admin"
      ? "Full administration"
      : r.permissions.length
        ? r.permissions.map((k) => capabilities[k]?.[0]).join(" · ")
        : "Project collaboration";
const options = (org, filter = () => true) =>
  personKeys(org)
    .filter(filter)
    .map((k) => [k, org.people[k].name]);
const departments = (org) =>
  org.teams.filter((t) => t.type === "Department").map((t) => [t.id, t.name]);
const department = (org, k) =>
  pick(org.teams, org.people[k]?.department)?.name || "Unassigned";
const listOptions = (rows) => rows.map((x) => [x.id, x.name]);
const status = (k) => (
  <span className={"orgStatus" + (k ? "" : " inactive")}>
    {k ? "Active" : "Suspended"}
  </span>
);
function Find({ value, set, placeholder }) {
  return (
    <label className="orgFind">
      <Search size={15} />
      <input
        type="search"
        placeholder={placeholder}
        aria-label={placeholder}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
}
function Person({ u, small = "" }) {
  const { d } = use(),
    p = d.admin.people[u];
  return (
    <span className="row orgPerson">
      <Avatar u={u} s={28} link />
      <span>
        <strong><MemberLink u={u} /></strong>
        <small>{small || p.title || roleOf(d.admin, u).name}</small>
      </span>
    </span>
  );
}
export function useChanges() {
  const { d, open, send } = use();
  const [error, setError] = useState("");
  async function review(kind, key, value, returnDialog = null, created = null) {
    // A newly created project belongs to the save response, not the old dialog.
    const current = created || d;
    const action = {
      op: "organization",
      kind,
      id: key || "",
      value: !process.env.KHP_AUTH && kind === "projectAccess"
        ? { ...value, rules: projectRules(current, key, value.rules) }
        : value,
      version: current.admin.version,
    };
    setError("");
    const plan = await send(
      { ...action, preview: true },
      null,
      null,
      undefined,
      setError,
      created?.contentRev,
    );
    if (plan)
      open("Review changes", {
        action,
        plan,
        revision: plan.revision,
        returnDialog,
      });
    return !!plan;
  }
  const warning = error && (
    <p className="orgWarning" role="alert">
      <AlertCircle size={16} />
      {error}
    </p>
  );
  return { review, warning };
}
function Impact({ plan }) {
  const rows = [
    ["Gains access", plan.added],
    ["Loses access", plan.lost],
    ["Open tasks reassigned", plan.handoffs],
  ];
  return (
    <div className="orgImpact">
      <ul>
        {plan.details.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
      {rows.map(([label, items]) =>
        items?.length ? (
          <details key={label} open={items.length <= 4}>
            <summary>
              {label} · {items.length}
            </summary>
            <ul>
              {items.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          </details>
        ) : null,
      )}
      {!!plan.rerouted && (
        <p>
          Routing changes for {plan.rerouted} open{" "}
          {plan.rerouted === 1 ? "request" : "requests"}. Closed cases keep
          their history.
        </p>
      )}
    </div>
  );
}
export function ConfirmAdmin() {
  const { d, modal, send, show, say, go, busy, remote } = use();
  if (process.env.KHP_AUTH) return <remote.AccessReview />;
  const { action } = modal;
  const [plan, setPlan] = useState(modal.plan),
    [transfer, change] = useState(id),
    [error, warn] = useState("");
  if (!d.admin) return <Empty>Admin access is required.</Empty>;
  async function handover(next) {
    change(next);
    warn("");
    const result = await send(
      { ...action, transfer: next, preview: true },
      null,
      null,
      undefined,
      warn,
      plan.revision,
    );
    if (result) setPlan(result);
    else
      warn(
        "Choose an active owner who can access all affected projects or go back to review the change.",
      );
  }
  async function save() {
    const saved = await send(
      { ...action, transfer, reviewed: plan.reviewed },
      null,
      null,
      undefined,
      warn,
      plan.revision,
    );
    if (saved) {
      show(null);
      const latest = saved.admin.history[0];
      const section = {
        user: "Users",
        status: "Users",
        team: "Departments",
        role: "Roles",
      }[action.kind];
      if (d.deployed && action.kind === "user" && !action.id) {
        go(
          "Admin",
          "Users",
          Object.keys(saved.admin.people).find((k) => !d.admin.people[k]),
        );
      } else if (modal.returnDialog?.created)
        go("Projects", modal.returnDialog.project);
      else if (section) go("Admin", section);
      say(latest.title + " · Saved");
    }
  }
  return (
    <div className="stack">
      <h3>{plan.impact.title}</h3>
      {modal.returnDialog?.created && (
        <p>Project created. Confirm to give the selected people or departments access.</p>
      )}
      <Impact plan={plan.impact} />
      {!!plan.impact.handoffs.length && (
        <Field label="Hand off open tasks to">
          <Select
            label="Hand off open tasks to"
            value={transfer}
            onChange={handover}
            options={options(d.admin, (k) =>
              plan.impact.eligibleOwners.includes(k),
            )}
          />
        </Field>
      )}
      {!!plan.impact.handoffs.length && (
        <small>
          Only people who will keep access to every affected project are listed.
          Any pending extension for reassigned work closes.
        </small>
      )}
      {action.kind === "user" && !action.id && (
        <small>
          {d.deployed
            ? "After saving, issue a private invitation from the user’s record."
            : "The person can set a local password in Profile. No email will be sent."}
        </small>
      )}
      {error && (
        <p className="orgWarning" role="alert">
          {error}
        </p>
      )}
      <div className="row end">
        <Btn disabled={busy} onClick={() => show(modal.returnDialog || null)}>
          Back to editing
        </Btn>
        <Btn
          disabled={busy || !!error}
          className="primary"
          icon={Check}
          onClick={save}
        >
          Confirm changes
        </Btn>
      </div>
    </div>
  );
}
export function Admin() {
  const { d, pid, tab, go } = use();
  const supervise = canSupervise(d);
  const queues = supervise && (pid === "Supervisor" || (!pid && !d.admin));
  if (!queues && !d.admin) return <Empty>Admin access is required.</Empty>;
  const available = {
    ...(supervise ? { Supervisor: "Supervision" } : {}),
    ...(d.admin ? sections : {}),
  };
  const section = queues
      ? "Supervisor"
      : Object.hasOwn(sections, pid)
        ? pid
        : "Users",
    key = tab === "Overview" ? "" : tab;
  const Page = {
    Users: key ? UserEdit : Directory,
    Departments: key ? TeamEdit : Departments,
    Roles: key ? RoleEdit : Roles,
    Reporting,
    Access: Access,
    Activity,
  }[section];
  const create = {
    Users: ["Add user", UserPlus],
    Departments: ["New team", Plus],
    Roles: ["New role", Plus],
  }[section];
  return (
    <div className="org">
      <Heading
        actions={
          queues ? (
            <WorkspaceActions />
          ) : !key && create ? (
            <Btn
              className="primary"
              icon={create[1]}
              onClick={() => go("Admin", section, "new")}
            >
              {create[0]}
            </Btn>
          ) : null
        }
      >
        Admin
      </Heading>
      <div className="tabs orgTabs">
        {Object.entries(available).map(([k, v]) => (
          <button
            aria-pressed={section === k}
            className={section === k ? "active" : ""}
            key={k}
            onClick={() => go("Admin", k)}
          >
            {v}
          </button>
        ))}
      </div>
      {queues ? (
        <Supervisor />
      ) : (
        <Page
          key={d.admin.version + "/" + section + "/" + key}
          org={d.admin}
          uid={key}
        />
      )}
    </div>
  );
}
function Directory({ org }) {
  const { go, d } = use();
  const [q, find] = useViewSetting("userQ", ""),
    [dept, setDept] = useViewSetting("userDept", ""),
    [role, setRole] = useViewSetting("userRole", ""),
    [state, setState] = useViewSetting("userStatus", "");
  const all = Object.keys(org.people);
  const hasDept = dept === "none" || org.teams.some((t) => t.id === dept);
  const hasRole = org.roles.some((r) => r.id === role);
  const shown = all
    .filter((k) => {
      const p = org.people[k];
      return (
        (!state || (state === "Active") === p.active) &&
        (!hasRole || p.roleId === role) &&
        (!hasDept || dept === (p.department || "none")) &&
        matches(
          [
            p.name,
            p.email,
            p.title,
            roleOf(org, k).name,
            department(org, k),
            org.people[p.supervisor]?.name,
          ].join(" "),
          q,
        )
      );
    })
    .sort(
      (a, b) =>
        Number(org.people[b].active) - Number(org.people[a].active) ||
        name(a).localeCompare(name(b)),
    );
  return (
    <>
      <div className="orgFilter">
        <Find value={q} set={find} placeholder="Find a person or title" />
        <Select
          label="Department filter"
          first="All departments"
          options={[...departments(org), ["none", "Unassigned"]]}
          value={hasDept ? dept : ""}
          onChange={setDept}
        />
        <Select
          label="Role filter"
          first="All roles"
          options={listOptions(org.roles)}
          value={hasRole ? role : ""}
          onChange={setRole}
        />
        <Select
          label="Status filter"
          first="All statuses"
          options={["Active", "Suspended"]}
          value={state}
          onChange={setState}
        />
      </div>
      <section className="panel orgRows">
        <div className="orgGrid orgHeader">
          <span>People · {shown.length}</span>
          <span>Role</span>
          <span>Department</span>
          <span>Reports to</span>
          <span>Projects</span>
          <span>Status</span>
          <span />
        </div>
        {shown.map((k) => {
          const p = org.people[k],
            count = d.projects.filter((x) => x.participants.includes(k)).length;
          return (
            <div key={k} className="orgGrid orgUser memberActionRow">
              <Person u={k}
                small={[
                  p.title || roleOf(org, k).name,
                  p.mode === "Remote" ? "Off-site" : p.mode,
                ].join(" · ")}
              />
              <span data-label="Role">{roleOf(org, k).name}</span>
              <span data-label="Department">{department(org, k)}</span>
              <span data-label="Reports to">
                {org.people[p.supervisor] ? <MemberLink u={p.supervisor}/> : "—"}
              </span>
              <span data-label="Projects">{count}</span>
              {status(p.active)}
              <button className="memberEdit" aria-label={"Edit " + name(k)} onClick={() => go("Admin", "Users", k)}>
                <Pencil size={15} />
              </button>
            </div>
          );
        })}
        {!shown.length && <Empty>No users match those filters.</Empty>}
      </section>
      <p className="orgHelp">
        Use the pencil to edit a role, reporting line or project access.{" "}
        {d.deployed
          ? "Open a new account to issue its invitation."
          : "All accounts in this preview are local."}
      </p>
    </>
  );
}
function Editor({
  children,
  title,
  section,
  aside,
  onSubmit,
  warning,
  extra,
  viewOnly = false,
}) {
  const { go, busy } = use();
  return (
    <>
      <div className="between orgSubhead">
        <button className="inlineAction" onClick={() => go("Admin", section)}>
          <ArrowLeft size={15} />
          All {sections[section].toLowerCase()}
        </button>
        {extra}
      </div>
      <div className="orgSplit">
        <form
          className="panel box stack"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit?.();
          }}
        >
          <h2>{title}</h2>
          {children}
          {warning}
          {!viewOnly && (
            <div className="row end">
              <Btn className="ghost" onClick={() => go("Admin", section)}>
                Cancel
              </Btn>
              <button disabled={busy} className="btn primary">
                Review changes
                <ArrowRight size={15} />
              </button>
            </div>
          )}
        </form>
        <div className="stack orgInfo">{aside}</div>
      </div>
    </>
  );
}
function Invite({ uid, person }) {
  const { d } = use(),
    [invite, show] = useState(null),
    [warning, warn] = useState(""),
    [busy, wait] = useState(false);
  const login = d.logins?.[uid];
  return (
    <section className="panel box stack">
      <h3>Sign-in</h3>
      <p>
        {login?.email ||
          person.email ||
          "Save a contact email to enable sign-in."}
      </p>
      {login?.ready ? (
        <small>
          Active · Edits to contact details leave the sign-in email unchanged.
        </small>
      ) : invite ? (
        <>
          <small>
            Send this one-time code privately. It expires in 24 hours.
          </small>
          <code style={{ overflowWrap: "anywhere", userSelect: "all" }}>
            {invite.code}
          </code>
          <Btn onClick={() => show(null)}>Hide code</Btn>
        </>
      ) : person.email ? (
        <>
          <small>
            Share the code privately. Generating a new code invalidates the
            previous one.
          </small>
          <Btn
            disabled={busy}
            onClick={async () => {
              wait(true);
              warn("");
              try {
                const response = await fetch(
                  "/account?as=" + encodeURIComponent(id),
                  {
                    method: "POST",
                    headers: {
                      "Content-Type": "application/json",
                      "X-KHP-Account": "1",
                    },
                    body: JSON.stringify({ action: "invite", person: uid }),
                  },
                );
                const result = await response.json();
                if (!response.ok) throw Error(result.error);
                show(result);
              } catch (e) {
                warn(e.message);
              } finally {
                wait(false);
              }
            }}
          >
            {busy ? "Issuing…" : "Issue invitation"}
          </Btn>
        </>
      ) : null}
      {warning && <small role="alert">{warning}</small>}
    </section>
  );
}
function UserEdit({ org, uid }) {
  const { remote } = use();
  if (process.env.KHP_AUTH && uid === "new") return <remote.NewAccount />;
  const { go, d, busy } = use(),
    editing = uid !== "new",
    original = Object.hasOwn(org.people, uid) ? org.people[uid] : undefined;
  const [p, set] = useState(
    original || {
      name: "",
      email: "",
      mode: "Studio",
      title: "",
      roleId:
        org.roles.find((r) => r.id === "staff")?.id ||
        org.roles.find((r) => r.id !== "admin")?.id ||
        "admin",
      department: "",
      supervisor: "",
    },
  );
  const { review, warning } = useChanges();
  if (editing && !original) return <Empty>Account unavailable.</Empty>;
  const [reason, explain] = useState("");
  const put = (k, v) => set({ ...p, [k]: v });
  const field = (k, caption, placeholder) => (
    <Field label={caption}>
      <input
        readOnly={process.env.KHP_AUTH && (k === "email" || k === "name")}
        required={k === "name"}
        type={k === "email" ? "email" : "text"}
        maxLength={k === "email" ? 180 : 80}
        placeholder={placeholder}
        value={p[k]}
        onChange={(e) => put(k, e.target.value)}
      />
    </Field>
  );
  const role = pick(org.roles, p.roleId),
    route = requestRoute(
      { ...org, people: { ...org.people, [uid]: p } },
      "Leave",
      uid,
    );
  const reports = reportsOf(org, uid);
  const effective = d.projects.filter((x) => x.participants.includes(uid));
  const heading = editing ? original.name : "Add user";
  return (
    <Editor
      title={heading}
      section="Users"
      warning={warning}
      onSubmit={() => review("user", editing ? uid : "", p)}
      extra={editing && status(original.active)}
      aside={
        <>
          <section className="panel box stack">
            <h3>{role?.name || "Role"}</h3>
            <p>{rightsText(role)}</p>
            <small>
              {route.owner ? <>Leave and equipment requests go to <MemberLink u={route.owner} />.</>
                : "No independent reviewer is available for leave or equipment requests."}
            </small>
            {editing && original.active && (
              <Btn
                icon={FolderTree}
                onClick={() => go("Admin", "Access", "user:" + uid)}
              >
                Project access · {effective.length}
              </Btn>
            )}
            {!editing && (
              <small>
                Set project rules after creating this account. Department and
                role grants apply immediately.
              </small>
            )}
          </section>
          {editing && d.deployed && original.active && (
            process.env.KHP_AUTH ? <remote.Recovery id={uid} /> : <Invite uid={uid} person={original} />
          )}
          {reports.length > 0 && (
            <section className="panel box">
              <h3>Direct reports · {reports.length}</h3>
              {reports.map((k) => (
                <div key={k} className="item memberActionRow">
                  <Person u={k} />
                  <button type="button" aria-label={"Edit " + name(k)} onClick={() => go("Admin", "Users", k)}><Pencil size={14} /></button>
                </div>
              ))}
            </section>
          )}
          {editing && uid !== id && (
            <section className="panel box stack">
              <h3>Account status</h3>
              <p>
                {original.active
                  ? "End access and hand off open work. Past activity keeps its author."
                  : "Restore the saved role and current grants. Handed-off tasks stay with their new owner."}
              </p>
              {process.env.KHP_AUTH && <Field label="Reason for access change">
                <input value={reason} onChange={e => explain(e.target.value)} maxLength={120} />
              </Field>}
              <Btn
                disabled={busy || (process.env.KHP_AUTH && !reason.trim())}
                icon={original.active ? UserMinus : RotateCcw}
                onClick={() =>
                  review("status", uid, { active: !original.active, ...(process.env.KHP_AUTH ? { reason } : {}) })
                }
              >
                {original.active ? "Suspend user" : "Reactivate user"}
              </Btn>
            </section>
          )}
        </>
      }
    >
      <div className="fields">
        {field("name", "Display name", "Full name")}
        {field("title", "Job title", "e.g. Senior animator")}
      </div>
      {field("email", "Contact email · optional", "Studio email")}
      <div className="fields">
        <Field label="Access role">
          {uid === id ? (
            <strong>Admin · Your account</strong>
          ) : (
            <Select
              options={listOptions(org.roles)}
              value={p.roleId}
              onChange={(v) => put("roleId", v)}
            />
          )}
        </Field>
        <Field label="Work mode">
          <Select
            options={[
              ["Studio", "Studio"],
              ["WFH", "WFH"],
              ["Remote", "Remote · No attendance"],
            ]}
            value={p.mode}
            onChange={(v) => put("mode", v)}
          />
        </Field>
        <Field label="Department">
          <Select
            first="Unassigned"
            options={departments(org)}
            value={p.department}
            onChange={(v) => put("department", v)}
          />
        </Field>
        <Field label="Reports to">
          <Select
            first="No supervisor"
            options={options(org, (k) => eligible(org, k) && k !== uid)}
            value={p.supervisor}
            onChange={(v) => put("supervisor", v)}
          />
        </Field>
      </div>
      <small>
        Role controls permissions. Job title appears beside the person’s name.
        App check-in always records work from home.
      </small>
    </Editor>
  );
}
function Departments({ org }) {
  const { go } = use();
  return (
    <>
      <p>
        Each person has one home department and can join several groups. Leads
        see the team channel. Set project grants separately in Project access.
      </p>
      {["Department", "Group"].map((type) => (
        <section className="orgList" key={type}>
          <h2>{type === "Group" ? "Groups" : "Departments"}</h2>
          <div className="panel box">
            {org.teams
              .filter((t) => t.type === type)
              .map((t) => (
                <div key={t.id} className="item memberActionRow">
                  {type === "Group" ? (
                    <Users size={18} />
                  ) : (
                    <Building2 size={18} />
                  )}
                  <span>
                    <button className="recordLink" onClick={() => go("Admin", "Departments", t.id)}><strong>{t.name}</strong></button>
                    <small>
                      {t.leads.length
                        ? <>Led by <MemberNames ids={t.leads} /></>
                        : "No designated lead"}
                    </small>
                  </span>
                  <small>{plural(t.members.length, "member")}</small>
                  <Faces links ids={teamUsers(org, t)} />
                  <ChevronRight size={15} />
                </div>
              ))}
            {!org.teams.some((t) => t.type === type) && (
              <Empty>No {type.toLowerCase()}s yet.</Empty>
            )}
          </div>
        </section>
      ))}
    </>
  );
}
function Multi({ label, options, selected, onChange }) {
  const [q, find] = useState("");
  return (
    <section className="orgMulti">
      <div className="between">
        <h3>
          {label} <em>{selected.length}</em>
        </h3>
        {options.length > 7 && (
          <Find
            value={q}
            set={find}
            placeholder={"Find " + label.toLowerCase()}
          />
        )}
      </div>
      <div className="orgChecks">
        {options
          .filter(([, n]) => matches(n, q))
          .map(([k, n]) => (
            <label className="row" key={k}>
              <input
                type="checkbox"
                checked={selected.includes(k)}
                onChange={() =>
                  onChange(
                    selected.includes(k)
                      ? selected.filter((x) => x !== k)
                      : [...selected, k],
                  )
                }
              />
              {n}
            </label>
          ))}
      </div>
    </section>
  );
}
function TeamEdit({ org, uid }) {
  const { d, go } = use();
  const old = pick(org.teams, uid);
  const [t, set] = useState(
    old || {
      name: "",
      type: "Department",
      members: [],
      leads: [],
      projects: [],
    },
  );
  const { review, warning } = useChanges();
  const put = (k, v) => set({ ...t, [k]: v });
  return (
    <Editor
      warning={warning}
      title={old?.name || "New team"}
      section="Departments"
      onSubmit={() => review("team", old?.id, t)}
      aside={
        <>
          <section className="panel box stack">
            <h3>What changes</h3>
            <p>
              {t.type === "Department"
                ? "Selecting members transfers them from their current department. Reporting lines stay separate."
                : "Members keep their home department and can participate in this group’s channel."}
            </p>
            <p>
              Leads and members receive this team’s explicit folder grants.
              Listing a project in Divisions alone gives no access.
            </p>
            {old && (
              <Btn
                icon={Folder}
                onClick={() => go("Admin", "Access", "team:" + uid)}
              >
                Project access
              </Btn>
            )}
          </section>
          {old && (
            <section className="panel box stack">
              <h3>Archive team</h3>
              <small>
                Remove all members, leads and access rules first. History is
                retained.
              </small>
              <Btn onClick={() => review("team", uid, { remove: true })}>
                Archive {t.type.toLowerCase()}
              </Btn>
            </section>
          )}
        </>
      }
    >
      <div className="fields">
        <Field label="Name">
          <input
            required
            value={t.name}
            onChange={(e) => put("name", e.target.value)}
          />
        </Field>
        <Field label="Type">
          {old ? (
            <strong>{t.type}</strong>
          ) : (
            <Select
              value={t.type}
              options={["Department", "Group"]}
              onChange={(v) => put("type", v)}
            />
          )}
        </Field>
      </div>
      <Multi
        label="Leads"
        options={options(org, (k) => eligible(org, k))}
        selected={t.leads}
        onChange={(v) => put("leads", v)}
      />
      <Multi
        label="Members"
        options={Object.keys(org.people)
          .filter((k) => active(org, k) || t.members.includes(k))
          .map((k) => [
            k,
            name(k) +
              (t.type === "Department" &&
              org.people[k].department &&
              org.people[k].department !== uid
                ? " · " + department(org, k)
                : "") +
              (active(org, k) ? "" : " · Suspended"),
          ])}
        selected={t.members}
        onChange={(v) => put("members", v)}
      />
      <Multi
        label="Listed projects"
        options={d.projects.map((p) => [p.id, p.path])}
        selected={t.projects}
        onChange={(v) => put("projects", v)}
      />
    </Editor>
  );
}
function Roles({ org }) {
  const { go } = use();
  return (
    <>
      <p>
        Every active member can collaborate in the projects they can open. Roles
        add responsibilities across those projects.
      </p>
      <div className="panel box orgList">
        {org.roles.map((r) => (
          <button
            className="item"
            key={r.id}
            onClick={() => go("Admin", "Roles", r.id)}
          >
            <ShieldCheck size={18} />
            <span>
              <strong>{r.name}</strong>
              <small>{rightsText(r)}</small>
            </span>
            <small>
              {plural(
                Object.values(org.people).filter((p) => p.roleId === r.id)
                  .length,
                "user",
              )}
            </small>
            {r.id === "admin" || r.key === "admin" ? (
              <LockKeyhole size={15} />
            ) : (
              <ChevronRight size={15} />
            )}
          </button>
        ))}
      </div>
    </>
  );
}
function RoleEdit({ uid, org }) {
  const { go } = use(),
    old = pick(org.roles, uid),
    locked = process.env.KHP_AUTH ? old?.key === "admin" : uid === "admin";
  const [r, set] = useState(
    old || { name: "", permissions: [], restricted: false },
  );
  const { review, warning } = useChanges();
  const assigned = Object.keys(org.people).filter(
    (k) => org.people[k].roleId === uid,
  );
  const toggle = (k) => {
    const flags = new Set(r.permissions);
    if (flags.has(k)) flags.delete(k);
    else flags.add(k);
    if (k === "approve" && flags.has(k)) flags.add("manage");
    if (!flags.has("manage")) flags.delete("approve");
    set({ ...r, permissions: [...flags] });
  };
  return (
    <Editor
      section="Roles"
      title={old?.name || "New role"}
      viewOnly={locked}
      warning={warning}
      onSubmit={() => review("role", old?.id, r)}
      aside={
        <>
          <section className="panel box">
            <h3>Assigned users · {assigned.length}</h3>
            {assigned.map((k) => (
              <div key={k} className="item memberActionRow">
                <Person u={k} />
                <button type="button" aria-label={"Edit " + name(k)} onClick={() => go("Admin", "Users", k)}><Pencil size={14} /></button>
              </div>
            ))}
            {!assigned.length && (
              <p>Assign this role from a user’s profile in Admin.</p>
            )}
          </section>
          {old && !locked && !assigned.length && (
            <Btn onClick={() => review("role", uid, { remove: true })}>
              Remove unused role
            </Btn>
          )}
        </>
      }
    >
      {locked ? (
        <p>
          Admins manage people, role permissions, departments and access. This
          role always has access to every project. Staff requests remain
          private.
        </p>
      ) : (
        <Field label="Role name">
          <input
            required
            value={r.name}
            onChange={(e) => set({ ...r, name: e.target.value })}
          />
        </Field>
      )}
      <div>
        {Object.entries(capabilities).map(([k, [title, desc]]) => (
          <label className="item" key={k}>
            <input
              type="checkbox"
              disabled={locked}
              checked={r.permissions.includes(k)}
              onChange={() => toggle(k)}
            />
            <span>
              <strong>{title}</strong>
              <small>{desc}</small>
            </span>
          </label>
        ))}
      </div>
      <label className="item">
        <input
          type="checkbox"
          disabled={process.env.KHP_AUTH || locked}
          checked={!!r.restricted}
          onChange={() => set({ ...r, restricted: !r.restricted })}
        />
        <span>
          <strong>Limit contacts to collaborators</strong>
          <small>
            {process.env.KHP_AUTH
              ? "All active colleagues can message each other. Project and library permissions still apply."
              : "Only people with a shared project, team or reporting relationship appear in direct messages."}
          </small>
        </span>
      </label>
    </Editor>
  );
}
function Reporting({ org }) {
  const { go, busy } = use();
  const [routes, set] = useState({
    operations: org.operations,
    delegate: org.delegate,
  });
  const { review, warning } = useChanges();
  const reviewers = options(org, (k) => eligible(org, k));
  const branch = (k) => {
    const children = reportsOf(org, k);
    return (
      <li key={k}>
        <div className="item memberActionRow">
          <Person u={k} small={department(org, k) + " · " + roleOf(org, k).name} />
          {!!children.length && <em>{children.length}</em>}
          <button aria-label={"Edit " + name(k)} onClick={() => go("Admin", "Users", k)}><Pencil size={14} /></button>
        </div>
        {children.length > 0 && <ul>{children.map(branch)}</ul>}
      </li>
    );
  };
  return (
    <div className="orgSplit">
      <section className="panel box">
        <h2>Who reports to whom</h2>
        <p>
          Choose a person to change their supervisor. Only active accounts
          appear here.
        </p>
        <ul className="orgChart">
          {personKeys(org)
            .filter((k) => !org.people[k].supervisor)
            .map(branch)}
        </ul>
      </section>
      <section className="panel box stack">
        <h2>Request routing</h2>
        <p>
          Leave, early leave and equipment issues go to the direct supervisor.
          Operations receives bugs, attendance corrections, escalations and
          requests without a supervisor.
        </p>
        <Field label="Operations reviewer">
          <Select
            value={routes.operations}
            options={reviewers}
            onChange={(v) => set({ ...routes, operations: v })}
          />
        </Field>
        <Field label="Independent reviewer">
          <Select
            first={process.env.KHP_AUTH ? "No independent reviewer" : undefined}
            value={routes.delegate}
            options={reviewers}
            onChange={(v) => set({ ...routes, delegate: v })}
          />
        </Field>
        <small>
          When a request would go to its sender, the independent reviewer takes
          it. Changes transfer open cases and keep closed history.
        </small>
        {warning}
        <Btn
          className="primary"
          disabled={busy}
          onClick={() => review("routing", "", routes)}
        >
          Review changes
        </Btn>
        <h3>Project decisions</h3>
        <p>
          Production managers review work and extensions within accessible
          folders. Final approval follows the approval permission.
        </p>
        <Btn icon={ShieldCheck} onClick={() => go("Admin", "Roles")}>
          Manage roles
        </Btn>
      </section>
    </div>
  );
}
function Access({ org, uid }) {
  const { d, go } = use();
  const buckets = {
    user: options(org),
    team: listOptions(org.teams),
    project: d.projects.map((p) => [p.id, p.path]),
  };
  const [wanted, key] = uid.split(":");
  const kind = Object.hasOwn(buckets, wanted) ? wanted : "user";
  const selected =
    buckets[kind].find(([k]) => k === key)?.[0] ||
    (kind === "user"
      ? buckets.user.find(([k]) => !allowed(org, k, "admin"))?.[0]
      : null) ||
    buckets[kind][0]?.[0];
  function navigate(k, next) {
    go("Admin", "Access", k + ":" + (next || ""));
  }
  return (
    <div>
      <div className="orgScope">
        <div className="switch">
          {Object.entries({
            user: "By person",
            team: "By team",
            project: "By project",
          }).map(([k, label]) => (
            <Btn
              key={k}
              className={k === kind ? "active" : ""}
              onClick={() => navigate(k)}
            >
              {label}
            </Btn>
          ))}
        </div>
        {selected && (
          <Select
            label={"Select " + kind}
            options={buckets[kind]}
            value={selected}
            onChange={(k) => navigate(kind, k)}
          />
        )}
      </div>
      {selected ? (
        <RuleEditor
          key={kind + selected}
          org={org}
          kind={kind}
          target={selected}
        />
      ) : (
        <Empty>No available entries.</Empty>
      )}
    </div>
  );
}
function RuleEditor({ org, kind, target }) {
  const { d, go, busy } = use(),
    { review, warning } = useChanges();
  const [draft, change] = useState({}),
    [q, find] = useState(""),
    [grant, filter] = useState("All");
  const projectMode = kind === "project",
    subject = kind + ":" + target;
  const current = projectMode && pick(d.projects, target);
  const nameOf = (who) =>
    who.startsWith("team:")
      ? pick(org.teams, who.slice(5))?.name
      : name(who.slice(5));
  const rows = accessRows(d, kind, target, draft);
  const filtered = rows.filter(
    (x) =>
      matches((projectMode ? x.label : x.p.path) + " " + x.effective.why, q) &&
      (grant === "All" ||
        (grant === "Changed"
          ? draft[x.key]
          : grant === "Allowed"
            ? x.effective.ok
            : !x.effective.ok)),
  );
  const changed = Object.keys(draft).length;
  const title = projectMode ? current.name : nameOf(subject);
  const save = () =>
    review(
      projectMode ? "projectAccess" : "access",
      projectMode ? target : subject,
      { rules: draft },
    );
  const allowCount = projectMode
    ? rows.filter((r) => !r.team && r.effective.ok).length
    : rows.filter((r) => r.effective.ok).length;
  return (
    <>
      <div className="orgAccessHead between wrap">
        <div>
          <h2>{title}</h2>
          <small>
            {projectMode
              ? plural(allowCount, "person").replace("persons", "people") +
                " with access"
              : kind === "team"
                ? plural(allowCount, "project") + " shared with this team"
                : plural(allowCount, "accessible project") +
                  " · " +
                  roleOf(org, target).name}
          </small>
        </div>
        <Btn
          icon={ArrowUpRight}
          onClick={() =>
            projectMode
              ? go("Projects", target)
              : go("Admin", kind === "user" ? "Users" : "Departments", target)
          }
        >
          {projectMode
            ? "Open project"
            : kind === "user"
              ? "Edit user"
              : "Edit team"}
        </Btn>
      </div>
      <p>
        “This project” applies to one folder. “This branch” includes current and
        future subprojects. The closest personal rule takes priority over
        parent, team and role grants. Check subprojects for exceptions.{" "}
        {kind === "user"
          ? "Admins can always open every project."
          : "A team exclusion only cancels that team’s grant. Counts include people with other access."}
      </p>
      <div className="orgFilter">
        <Find
          value={q}
          set={find}
          placeholder={
            projectMode ? "Find a person or team" : "Find a project or path"
          }
        />
        <Select
          label="Filter access"
          options={
            kind === "team"
              ? [
                  "All",
                  ["Allowed", "Shared"],
                  ["Excluded", "No team grant"],
                  "Changed",
                ]
              : ["All", "Allowed", "No access", "Changed"]
          }
          value={grant}
          onChange={filter}
        />
      </div>
      <div className="panel orgRows">
        <div className="accessGrid orgHeader">
          <span>{projectMode ? "Person or team" : "Project"}</span>
          <span>{kind === "team" ? "Team access" : "Effective access"}</span>
          <span>Rule</span>
        </div>
        {filtered.map(
          ({ key, p, who, team, effective, locked, mode, base, label }) => {
            const src = projectMode
              ? team
                ? pick(org.teams, who.slice(5))?.type
                : roleOf(org, who.slice(5)).name
              : p.path.split(" / ").slice(0, -1).join(" / ");
            const opts = Object.entries(accessModes);
            return (
              <div
                className={"accessGrid" + (draft[key] ? " hasEdit" : "")}
                key={key}
              >
                <div className="row">
                  {projectMode ? (
                    team ? (
                      <Users size={17} />
                    ) : (
                      <Avatar link u={who.slice(5)} s={23} />
                    )
                  ) : (
                    <Folder size={16} />
                  )}
                  <span>
                    <strong>{projectMode && !team ? <MemberLink u={who.slice(5)} /> : label}</strong>
                    {src && <small>{src}</small>}
                  </span>
                </div>
                <div>
                  <span
                    className={"orgStatus" + (effective.ok ? "" : " inactive")}
                  >
                    {team
                      ? effective.ok
                        ? "Shared with team"
                        : effective.excluded
                          ? "Team excluded"
                          : "No team grant"
                      : effective.ok
                        ? "Allowed"
                        : "No access"}
                  </span>
                  <small>
                    {effective.why}
                    {team
                      ? effective.count +
                        " of " +
                        effective.total +
                        " with access"
                      : ""}
                  </small>
                  {process.env.KHP_AUTH && projectMode && !team && !locked && d.effective?.[who.slice(5)] &&
                    <label className="row">
                      <input type="checkbox" disabled={busy || !!changed}
                        checked={d.effective[who.slice(5)].upload}
                        onChange={e => review("upload", target, { person:who.slice(5), upload:e.target.checked })} />
                      Upload files
                    </label>}
                </div>
                {locked ? (
                  <small className="row">
                    <LockKeyhole size={13} />
                    Protected
                  </small>
                ) : (
                  <Select
                    label={"Rule for " + (projectMode ? label : p.path)}
                    value={mode}
                    options={opts}
                    onChange={(v) => {
                      const next = { ...draft };
                      if (v === base) delete next[key];
                      else next[key] = v;
                      change(next);
                    }}
                  />
                )}
              </div>
            );
          },
        )}
        {!filtered.length && <Empty>No results for these filters.</Empty>}
      </div>
      {changed > 0 && (
        <div className="orgSave panel">
          {warning}
          <span>{plural(changed, "rule")} changed</span>
          <div className="row">
            <Btn onClick={() => change({})}>Discard</Btn>
            <Btn className="primary" disabled={busy} onClick={save}>
              Review changes
            </Btn>
          </div>
        </div>
      )}
    </>
  );
}
function Activity({ org }) {
  const {remote}=use();
  const [q, find] = useState("");
  const rows = org.history.filter((x) =>
    matches(
      [
        x.title,
        name(x.by),
        ...x.details,
        ...(x.lost || []),
        ...(x.added || []),
      ].join(" "),
      q,
    ),
  );
  return (
    <>
      <div className="orgFilter">
        <Find value={q} set={find} placeholder="Find a change or admin" />
      </div>
      {process.env.KHP_AUTH && <remote.ServiceDetails />}
      <section className="panel box orgLog">
        {rows.map((x) => (
          <details key={x.version}>
            <summary>
              <Avatar link u={x.by} s={24} />
              <span>
                <strong>{x.title}</strong>
                <small>
                  <MemberLink u={x.by} /> · {dates(x.at)} · {time(x.at)}
                </small>
              </span>
              <ChevronRight size={16} />
            </summary>
            <Impact plan={x} />
          </details>
        ))}
        {!rows.length && (
          <Empty>
            {q
              ? "No matching changes."
              : "Changes to people, access, teams and reporting lines will appear here."}
          </Empty>
        )}
      </section>
    </>
  );
}
