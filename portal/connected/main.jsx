import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ListChecks,
  Clock3,
  CalendarDays,
  BookOpen,
  ClipboardList,
  Folder,
  Users,
  UserRound,
  Shield,
  LogOut,
  Plus,
  RefreshCw,
  MessagesSquare,
  Bell,
  House,
  Sheet,
} from "lucide-react";
import {
  PortalEntry,
  usePortalSession,
  NewAccount,
  AccountRecovery,
  AccountSecurity,
  CreateProject,
  GenerateSeries,
  ConfirmChange,
} from "../khp3";
import { Btn, Field } from "../form-controls";
import { PlanSheet, ProjectPlans } from "./plans";
import { Production } from "./production";
import { accessProblem } from "../session-ui";
import { allPages, portalClient } from "./client.mjs";
import { TaskSheet, Tasks } from "./tasks";
import { Assistant } from "./assistant";
import { Reviews } from "./task-detail";
import { FileAccess, Files } from "./files";
import { Directory } from "./entries";
import { SpaceViews } from "./space-views";
import { BranchActions, Recovery } from "./branches";
import { ToolAccess } from "./tool-access";
import { GroupList, CreativeGroup, loadGroup } from "./groups";
import { Inbox } from "./messages";
import { Roles, ProjectAccess } from "./roles";
import { Divisions, WorkspacePeople } from "./locations";
import { SchedulePanel } from "./planning";
import { Expenses, Claim, loadExpenses } from "./expenses";
import { PublishedBrief, ProjectBoard } from "./workflow";
import { Home, Audit, ProfileText } from "./home";
import { Status } from "./status";
import { Attendance } from "./attendance";
import { Calendar } from "./calendar";
import { MyWeek, Supervision } from "./desks";
import { PersonalBoard, BoardList } from "./boards";
import { People, MemberProfile } from "./people";
import { Cashbook } from "./cashbook";
import { Reports, Routing } from "./reports";
import { Sheets, SheetEditor } from "./sheets";
import { StoryEditor, SelectionViewer } from "./stories";
import { CutEditor } from "./cuts";
import { MoodEditor } from "./mood";
import { PinnedSource } from "./connections";
import "./portal.css";

const client = portalClient();
const destinations = {
  Home: ["Home", House],
  Attendance: ["Attendance", Clock3],
  Calendar: ["Calendar", CalendarDays],
  Accounts: ["Accounts", BookOpen],
  Reports: ["Reports", ClipboardList],
  Sheets: ["Sheets", Sheet],
  "My tasks": ["MyTasks", ListChecks],
  Projects: ["Projects", Folder],
  Divisions: ["Divisions", Users],
  Members: ["Members", Users],
  Files: ["Files", Folder],
  Messages: ["Messages", MessagesSquare],
  Notifications: ["Notifications", Bell],
  Profile: ["Profile", UserRound],
  Admin: ["Admin", Shield],
};
const go = (path) => {
  location.hash = "#/" + path;
};
const openProject = (id) => go("Projects/" + id);

function ProjectSettings({ project, refresh }) {
  const [review, setReview] = useState(null);
  const [error, warn] = useState("");
  if (review)
    return (
      <ConfirmChange
        review={review}
        back={() => setReview(null)}
        confirm={(body, options) =>
          client.confirmProject(review.review_id, body, options)
        }
        complete={refresh}
      />
    );
  if (!project.can_create_child) return null;
  async function configure() {
    try {
      setReview(
        await client.previewProject({
          kind: "edit",
          project_id: project.id,
          base_version: project.version,
          structure: "Series",
        }),
      );
    } catch (e) {
      warn(accessProblem(e));
    }
  }
  return (
    <>
      {project.can_generate_series ? (
        <details>
          <summary>Production · Episodes</summary>
          <GenerateSeries project={project} onCreated={refresh} />
        </details>
      ) : (
        project.structure === "Project" && (
          <Btn onClick={configure}>Configure as series</Btn>
        )
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}

function ProjectPage({
  project,
  tasks,
  people,
  refresh,
  admin,
  manage,
  brief,
  board,
}) {
  return (
    <>
      <div className="row wrap">
        <a href="#/Projects">Projects</a>
        <a href={"#/Spaces/" + project.space_id}>Project people</a>
        <a href={"#/Expenses/" + project.id}>Project expenses</a>
        <a href={"#/Production/" + project.id}>Progress, gallery and credits</a>
        <span>{project.path}</span>
      </div>
      <div className="connectedHead">
        <h1>{project.name}</h1>
        {project.can_create_child && (
          <Btn
            icon={Plus}
            onClick={() => go("Projects/" + project.id + "/New")}
          >
            New subproject
          </Btn>
        )}
      </div>
      {project.description && <p>{project.description}</p>}
      <ToolAccess project={project} people={people} refresh={refresh} />
      <GroupList project={project} />
      <BranchActions
        project={project}
        manage={manage}
        admin={admin}
        refresh={refresh}
      />
      <PublishedBrief project={project} brief={brief} refresh={refresh} />
      <ProjectPlans project={project} />
      <ProjectBoard
        project={project}
        board={board}
        tasks={tasks}
        refresh={refresh}
      />
      <div className="row wrap">
        {project.phases.map((phase) => (
          <span key={phase.id} className="connectedPhase">
            {phase.label}
          </span>
        ))}
        <ProjectSettings project={project} refresh={refresh} />
      </div>
      <Tasks
        refresh={refresh}
        tasks={tasks}
        people={people}
        space={project.space_id}
        manage={project.can_create_child}
      />
      {admin && (
        <FileAccess project={project} people={people} refresh={refresh} />
      )}
      {admin && <ProjectAccess project={project} refresh={refresh} />}
      <SpaceViews space={project.space_id} />
      <Directory space={project.space_id} />
      <Files space={project.space_id} canUpload={project.can_upload} />
    </>
  );
}

function ChangeAccess({ account, org, refresh }) {
  const [role, setRole] = useState(account.role_id);
  const [review, preview] = useState(null);
  const [error, warn] = useState("");
  const { session } = usePortalSession();
  if (session.person_id === account.id) return null;
  if (review)
    return (
      <ConfirmChange
        review={review}
        back={() => preview(null)}
        confirm={(body, options) =>
          client.confirmAccess(review.review_id, body, options)
        }
        complete={refresh}
      />
    );
  async function propose(change) {
    try {
      preview(
        await client.previewAccess({
          ...change,
          person_id: account.id,
          base_version: org.version,
        }),
      );
    } catch (e) {
      warn(
        e.code === "transfer_assignments_first"
          ? "Transfer open assignments first."
          : e.code === "reporting_cycle"
            ? "Choose someone outside this reporting line."
            : e.code === "active_shift"
              ? "Finish the current shift before changing work mode."
              : e.code === "join_department_first"
                ? "Add the person to that department first."
                : e.code === "unchanged"
                  ? "Change a field before reviewing."
                  : accessProblem(e),
      );
    }
  }
  return (
    <div className="stack">
      {account.active && (
        <details>
          <summary>Employment and reporting</summary>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              propose({
                kind: "account.edit",
                title: f.get("title").trim(),
                supervisor_id: f.get("supervisor_id") || null,
                department_id: f.get("department_id") || null,
                work_mode: f.get("work_mode"),
                effective_date: org.business_date,
              });
            }}
          >
            <Field label="Job title">
              <input
                name="title"
                defaultValue={account.title}
                maxLength={120}
              />
            </Field>
            <Field label="Reports to">
              <select
                name="supervisor_id"
                defaultValue={account.supervisor_id || ""}
              >
                <option value="">No supervisor</option>
                {org.supervisors
                  .filter(([id]) => id !== account.id)
                  .map(([id, name]) => (
                    <option value={id} key={id}>
                      {name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Primary department">
              <select
                name="department_id"
                defaultValue={account.department_id || ""}
              >
                <option value="">None</option>
                {org.departments.map(([id, name]) => (
                  <option value={id} key={id}>
                    {name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Work mode">
              <select
                name="work_mode"
                defaultValue={account.work_mode || ""}
                required
              >
                <option value="" disabled>
                  Not yet active
                </option>
                {org.work_modes.map((mode) => (
                  <option key={mode}>{mode}</option>
                ))}
              </select>
            </Field>
            <small>
              Effective {org.business_date} in Dhaka. Add department membership
              first. A change signs this person out.
            </small>
            <Btn type="submit">Review employment changes</Btn>
          </form>
        </details>
      )}
      {account.active && (
        <div className="row wrap">
          <Field label="Access role">
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              {org.roles.map(([id, label]) => (
                <option value={id} key={id}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Btn
            disabled={role === account.role_id}
            onClick={() => propose({ kind: "role.assign", role_id: role })}
          >
            Review role
          </Btn>
        </div>
      )}
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          propose({
            kind: "account.status",
            active: !account.active,
            reason: e.currentTarget.elements.reason.value,
          });
        }}
      >
        <Field label="Reason for status change">
          <input required name="reason" maxLength={120} />
        </Field>
        <Btn type="submit">
          {account.active ? "Review suspension" : "Review reactivation"}
        </Btn>
      </form>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

function Admin({ view, data, refresh }) {
  const back = () => go("Admin");
  if (view === "New") return <NewAccount organization={data} done={back} />;
  if (view === "Roles") return <Roles roles={data} refresh={refresh} />;
  if (view === "Routing") return <Routing org={data} refresh={refresh} />;
  if (view === "Audit") return <Audit initial={data} />;
  if (view === "Status") return <Status data={data} />;
  if (view)
    return (
      <>
        <a href="#/Admin">Users</a>
        <h1>{data.account.display_name}</h1>
        <ChangeAccess account={data.account} org={data.org} refresh={refresh} />
        <AccountRecovery account={data.account} done={back} />
      </>
    );
  return (
    <>
      <div className="connectedHead">
        <h1>Users</h1>
        <a href="#/Admin/Roles">Roles</a>
        <a href="#/Admin/Routing">Report routing</a>
        <a href="#/Admin/Audit">Access history</a>
        <a href="#/Admin/Status">Service status</a>
        <a href="#/Admin/Supervision">Supervision</a>
        <Btn className="primary" icon={Plus} onClick={() => go("Admin/New")}>
          Add user
        </Btn>
      </div>
      <div className="connectedList">
        {data.map((a) => (
          <a key={a.id} href={"#/Admin/" + a.id}>
            <strong>{a.display_name}</strong>
            <span>
              {a.username} · {a.active ? a.role : "Suspended"}
            </span>
          </a>
        ))}
      </div>
    </>
  );
}

async function load([page, id, tab], bootstrap, signal) {
  const options = { signal };
  if (page === "Home") return client.getHome(options);
  if (page === "Expenses") return loadExpenses(client, id, signal);
  if (page === "Claims") return client.getClaim(id, options);
  if (page === "Production") {
    const project = await client.getProject(id, options);
    const [tasks, people, files, gallery] = await Promise.all([
      allPages(client.listTasks, { project_id: id }, signal),
      allPages((q, o) => client.getProjectPeople(id, q, o), {}, signal),
      project.can_create_child
        ? allPages(client.listResources, { space_id: project.space_id }, signal)
        : [],
      allPages((q, o) => client.getGallery(id, q, o), {}, signal),
    ]);
    return { project, tasks, people, files, gallery };
  }
  if (page === "Plans") {
    const plan = await client.getPlan(id, options);
    const [people, choices, tasks] = await Promise.all([
      allPages(
        (q, o) => client.getProjectPeople(plan.project_id, q, o),
        {},
        signal,
      ),
      client.getTaskOptions(plan.space_id, {}, options),
      allPages(
        client.listTasks,
        { space_id: plan.space_id, status: "open" },
        signal,
      ),
    ]);
    return { plan, people, choices, tasks };
  }
  if (page === "Divisions" && !id) {
    const rows = await allPages(
      client.listSpaces,
      { kind: "division" },
      signal,
    );
    const version = bootstrap.viewer.admin
      ? (await client.getOrganization(options)).version
      : null;
    return { rows, version };
  }
  if (page === "Divisions" || page === "Spaces") {
    const space =
      page === "Divisions"
        ? await client.getDivision(id, options)
        : await client.getSpace(id, options);
    if (space.kind === "general") return { space };
    const [projects, choices] = await Promise.all([
      space.can_list_projects ? allPages(client.listProjects, {}, signal) : [],
      space.division_id && bootstrap.viewer.admin
        ? allPages(client.listMembers, {}, signal)
        : null,
    ]);
    return { space, choices, projects };
  }
  if (page === "Attendance") return client.getMyAttendance({}, options);
  if (page === "Calendar") return allPages(client.listSpaces, {}, signal);
  if (page === "Reports") {
    if (id === "New") return {};
    if (id && id !== "List") return client.getCase(id, options);
    return allPages(client.listCases, { view: tab || "mine" }, signal);
  }
  if (page === "Accounts" && bootstrap.navigation.includes("Accounts"))
    return client.getCashbook({}, options);
  if (page === "Groups" && id) return loadGroup(client, id, signal);
  if (page === "Selections" && id) return client.getSelection(id, options);
  if (page === "Sources" && id && tab) {
    const [revision_id, source] = tab.split(".");
    return client.getSource(id, source, { revision_id }, options);
  }
  if (
    page === "Sheets" ||
    ((page === "Stories" || page === "Cuts" || page === "Documents") && id)
  ) {
    if (!id) return allPages(client.listDocuments, { kind: "sheet" }, signal);
    const doc = await client.getDocument(id, options);
    const checkpoint = await client.getCheckpoint(
      id,
      doc.checkpoint_id,
      options,
    );
    return { doc, checkpoint };
  }
  if (page === "Projects") {
    if (id === "New" || tab === "New") return {};
    if (!id) return allPages(client.listProjects, {}, signal);
    const [project, tasks, people, brief, board] = await Promise.all([
      client.getProject(id, options),
      allPages(client.listTasks, { project_id: id }, signal),
      allPages((q, o) => client.getProjectPeople(id, q, o), {}, signal),
      client.getBrief(id, {}, options),
      client.getWorkflow(id, options),
    ]);
    return { project, tasks, people, brief, board };
  }
  if (page === "Admin" && id === "Supervision" && bootstrap.viewer.manage) {
    const [members, teams] = await Promise.all([
      allPages(client.listMembers, {}, signal),
      allPages(client.listDivisions, {}, signal),
    ]);
    return { members, teams };
  }
  if (page === "Admin" && bootstrap.viewer.admin) {
    if (id === "Roles") return client.listRoles(options);
    if (id === "Routing") return client.getOrganization(options);
    if (id === "Audit") return client.listAudit({}, options);
    if (id === "Status") return client.getServiceStatus(options);
    if (!id) return allPages(client.listAccounts, {}, signal);
    const [org, roles] = await Promise.all([
      client.getOrganization(options),
      client.listRoles(options),
    ]);
    org.roles = roles.map((r) => [r.id, r.label]);
    if (id === "New") return org;
    return { org, account: await client.getAccount(id, options) };
  }
  if (page === "Profile") return client.getProfile(options);
  if (page === "Files") return {};
  if (page === "Boards")
    return id
      ? client.getBoard(id, options)
      : allPages(client.listBoards, {}, signal);
  if (page === "Messages" || page === "Notifications") return {};
  if (page === "Members") {
    if (!id || id === "Team") return allPages(client.listMembers, {}, signal);
    const member = await client.getMember(id, options);
    const [work, performance] = await Promise.all([
      allPages(
        (q, o) => client.getMemberWork(id, q, o),
        { status: "open" },
        signal,
      ),
      member.can_view_attendance
        ? client.getPerformance(id, {}, options)
        : null,
    ]);
    return { member, work, performance };
  }
  if (page === "Tasks" && id) return client.getTask(id, options);
  if (page === "MyTasks" && id === "Review")
    return allPages(
      client.getReviewQueue,
      { view: bootstrap.viewer.manage ? "supervision" : "personal" },
      signal,
    );
  if (page === "MyTasks")
    return allPages(
      client.listTasks,
      { contributor_id: bootstrap.viewer.id },
      signal,
    );
  throw Object.assign(new Error(), { status: 404 });
}

function Screen({ route, bootstrap, refresh, screenKey, allowOffline }) {
  const [data, show] = useState(null);
  const [error, warn] = useState("");
  const [page, id, tab] = route.split("/");
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    load([page, id, tab], bootstrap, signal)
      .then((data) => {
        if (!signal.aborted) show(data);
        if (
          !signal.aborted &&
          (data?.project?.id || (page === "Tasks" && data?.id))
        ) {
          const target = data.project?.id
            ? { kind: "project", id: data.project.id }
            : { kind: "task", id: data.id };
          client.recordRecent(target, { signal }).catch(() => {
            /* Recents are optional. */
          });
        }
      })
      .catch((e) => {
        if (!signal.aborted) warn(accessProblem(e));
      });
    return () => controller.abort();
  }, [page, id, tab, bootstrap]);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading…</p>;
  switch (page) {
    case "Production":
      return <Production {...data} refresh={refresh} />;
    case "Plans":
      return (
        <PlanSheet {...data} refresh={refresh} viewer={bootstrap.viewer} />
      );
    case "Expenses":
      return (
        <Expenses
          {...data}
          viewer={bootstrap.viewer}
          day={bootstrap.business_date}
          refresh={refresh}
        />
      );
    case "Claims":
      return <Claim claim={data} refresh={refresh} />;
    case "Divisions":
    case "Spaces":
      if (!id && page === "Divisions")
        return <Divisions {...data} refresh={refresh} />;
      if (data.space.kind === "general")
        return (
          <>
            <h1>General</h1>
            <a href="#/Files">Open files</a>
            <a href="#/Sheets">Open sheets</a>
            <SpaceViews space={data.space.id} personal />
            <Directory space={data.space.id} />
          </>
        );
      return (
        <>
          <SpaceViews space={data.space.id} />
          <Directory space={data.space.id} />
          <WorkspacePeople
            {...data}
            day={bootstrap.business_date}
            refresh={refresh}
          />
        </>
      );
    case "Groups":
      return <CreativeGroup {...data} refresh={refresh} />;
    case "Selections":
      return <SelectionViewer item={data} />;
    case "Sources":
      return <PinnedSource source={data} />;
    case "Cuts":
    case "Stories":
    case "Documents":
    case "Sheets":
      if (data.doc?.kind === "mood")
        return (
          <MoodEditor
            key={data.doc.id}
            {...data}
            refresh={refresh}
            screenKey={screenKey}
            allowOffline={allowOffline}
          />
        );
      if (data.doc?.kind === "cut")
        return (
          <CutEditor
            {...data}
            refresh={refresh}
            screenKey={screenKey}
            allowOffline={allowOffline}
          />
        );
      if (data.doc?.kind === "story")
        return (
          <StoryEditor
            {...data}
            refresh={refresh}
            screenKey={screenKey}
            allowOffline={allowOffline}
          />
        );
      return id ? (
        <SheetEditor
          {...data}
          refresh={refresh}
          screenKey={screenKey}
          allowOffline={allowOffline}
        />
      ) : (
        <Sheets items={data} space={bootstrap.general_space_id} />
      );
    case "Home":
      return <Home home={data} refresh={refresh} />;
    case "Calendar":
      return (
        <Calendar
          spaces={data}
          today={bootstrap.business_date}
          general={bootstrap.general_space_id}
        />
      );
    case "Accounts":
      return <Cashbook initial={data} refresh={refresh} />;
    case "Reports":
      return (
        <Reports
          general={bootstrap.general_space_id}
          data={data}
          id={id}
          tab={tab}
          viewer={bootstrap.viewer}
          day={bootstrap.business_date}
          refresh={refresh}
        />
      );
    case "Attendance":
      return (
        <Attendance
          state={data}
          monitor={bootstrap.viewer.attendance}
          admin={bootstrap.viewer.admin}
          refresh={refresh}
        />
      );
    case "Messages":
    case "Notifications":
      return <Inbox mode={page} id={id} anchor={tab} />;
    case "Projects":
      if (id === "New" || tab === "New")
        return (
          <>
            <h1>{tab === "New" ? "New subproject" : "New project"}</h1>
            <CreateProject
              initialParent={tab === "New" ? id : ""}
              onCreated={openProject}
            />
          </>
        );
      if (id)
        return (
          <ProjectPage
            {...data}
            admin={bootstrap.viewer.admin}
            manage={bootstrap.viewer.manage}
            refresh={refresh}
          />
        );
      return (
        <>
          <div className="connectedHead">
            <h1>Projects</h1>
            {bootstrap.viewer.admin && (
              <Btn
                className="primary"
                icon={Plus}
                onClick={() => go("Projects/New")}
              >
                New project
              </Btn>
            )}
          </div>
          <Recovery admin={bootstrap.viewer.admin} refresh={refresh} />
          {!data.length && <p>No projects available.</p>}
          <div className="connectedList">
            {data.map((p) => (
              <a key={p.id} href={"#/Projects/" + p.id}>
                <strong>{p.path}</strong>
                <span>{p.structure}</span>
              </a>
            ))}
          </div>
        </>
      );
    case "Profile":
      return (
        <>
          <h1>{data.display_name}</h1>
          <ProfileText profile={data} />
          <SchedulePanel day={bootstrap.business_date} />
          <div className="row wrap">
            <a href="#/Members/Team">My team</a>
            <a href={"#/Members/" + data.id}>My performance</a>
          </div>
          <AccountSecurity />
        </>
      );
    case "Files":
      return (
        <>
          <h1>General</h1>
          <a href="#/Boards">Personal boards</a>
          <SpaceViews space={bootstrap.general_space_id} personal />
          <Directory space={bootstrap.general_space_id} />
          <Files space={bootstrap.general_space_id} />
        </>
      );
    case "Boards":
      return id ? (
        <PersonalBoard
          initial={data}
          refresh={refresh}
          general={bootstrap.general_space_id}
        />
      ) : (
        <BoardList boards={data} />
      );
    case "Admin":
      if (id === "Supervision")
        return <Supervision {...data} day={bootstrap.business_date} />;
      return <Admin view={id} data={data} refresh={refresh} />;
    case "Members":
      if (id && id !== "Team")
        return (
          <MemberProfile
            {...data}
            day={bootstrap.business_date}
            refresh={refresh}
          />
        );
      return (
        <People
          rows={data}
          team={id === "Team"}
          self={bootstrap.viewer.id}
          policyVersion={bootstrap.policy_version}
        />
      );
    case "Tasks":
      return <TaskSheet task={data} refresh={refresh} />;
    case "MyTasks":
      if (id === "Review") return <Reviews tasks={data} />;
      return (
        <>
          <h1>My tasks</h1>
          {bootstrap.viewer.manage && (
            <a href="#/Admin/Supervision">Supervision</a>
          )}
          <Assistant />
          <a href="#/MyTasks/Review">Review queue</a>
          <Tasks
            refresh={refresh}
            tasks={data}
            space={bootstrap.general_space_id}
          />
          <MyWeek day={bootstrap.business_date} />
        </>
      );
  }
}

function routeName() {
  return location.hash.replace(/^#\/?/, "").split("?")[0] || "MyTasks";
}
function Workspace({ bootstrap }) {
  const { signOut, session } = usePortalSession();
  const [verified, connection] = useState(true);
  const [offlineSheet, allowOffline] = useState(null);
  const [suspended, suspend] = useState(false);
  useEffect(() => {
    if (verified) {
      suspend(false);
      return;
    }
    const check = () => {
      if (document.hidden) suspend(true);
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [verified]);
  useEffect(() => client.watch(bootstrap, connection), [bootstrap]);
  const [unread, count] = useState("");
  useEffect(() => {
    let active;
    function check(kind) {
      if (kind === "conversation.read") return;
      active?.abort();
      active = new AbortController();
      const signal = active.signal;
      return client
        .listNotifications({ unread: true, limit: 100 }, { signal })
        .then((page) => {
          if (!signal.aborted)
            count(
              page.next_cursor
                ? "100+"
                : page.rows.length
                  ? String(page.rows.length)
                  : "",
            );
        })
        .catch((error) => {
          if (!signal.aborted) {
            count("");
            if (kind) throw error;
          }
        });
    }
    check();
    const close = client.subscribeChat(check);
    return () => {
      active?.abort();
      close();
    };
  }, [bootstrap]);
  const [route, navigate] = useState(routeName);
  const [revision, update] = useState(0);
  const screenKey = route + ":" + revision;
  const localOnly =
    !verified &&
    !suspended &&
    offlineSheet === screenKey &&
    Date.parse(session.expires_at) > Date.now();
  const refresh = () => update((n) => n + 1);
  useEffect(() => {
    const change = () => {
      const target = routeName();
      if (target === route) return;
      if (
        client.canNavigate(() => {
          location.hash = "#/" + target;
        })
      )
        navigate(target);
      else history.replaceState(history.state, "", "#/" + route);
    };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, [route]);
  return (
    <>
      {!verified && (
        <div className="row wrap">
          <p role="status">Reconnecting to verify access…</p>
          <Btn onClick={signOut}>Sign out</Btn>
        </div>
      )}
      <div
        className="connectedPortal"
        style={verified ? undefined : { display: localOnly ? "block" : "none" }}
      >
        <nav
          aria-label="Workspace"
          style={verified ? undefined : { display: "none" }}
        >
          <a className="connectedBrand" href="#/MyTasks">
            KHP Portal
          </a>
          {bootstrap.navigation.map((label) => {
            const [path, Icon] = destinations[label];
            return (
              <a
                key={path}
                href={"#/" + path}
                aria-current={route.split("/")[0] === path ? "page" : undefined}
              >
                <Icon size={17} />
                {label}
                {label === "Notifications" && unread && (
                  <span className="connectedCount" aria-hidden="true">
                    {unread}
                  </span>
                )}
              </a>
            );
          })}
          <Btn icon={LogOut} onClick={signOut}>
            Sign out
          </Btn>
        </nav>
        <main>
          <header
            className="connectedHead"
            style={verified ? undefined : { display: "none" }}
          >
            <span>
              {bootstrap.workspace} / {bootstrap.viewer.display_name}
            </span>
            <Btn
              icon={RefreshCw}
              onClick={() => {
                if (client.canNavigate(refresh)) refresh();
              }}
            >
              Refresh
            </Btn>
          </header>
          <section className="stack connectedSurface" key={screenKey}>
            <Screen
              route={route}
              bootstrap={bootstrap}
              refresh={refresh}
              screenKey={screenKey}
              allowOffline={allowOffline}
            />
          </section>
        </main>
      </div>
    </>
  );
}

createRoot(document.getElementById("root")).render(
  <PortalEntry client={client} workspace={Workspace} />,
);
