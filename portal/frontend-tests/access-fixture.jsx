// Interactive test fixture only. No network, credential persistence or production fallback.
import { createRoot } from "react-dom/client";
import { useState } from "react";
import {
  AccountRecovery,
  AccountSecurity,
  CreateProject,
  GenerateSeries,
  NewAccount,
  PortalEntry,
  usePortalSession,
} from "../khp3";
import { Btn } from "../form-controls";

const at = (minutes) => new Date(Date.now() + minutes * 60000).toISOString();
const day = at(0).slice(0, 10);
const scenario = new URLSearchParams(location.search).get("case");
const calls = [];
const track = (event) => calls.push(event);
const fail = (status, code) => {
  throw Object.assign(new Error("Fixture"), { status, code });
};
let session = { state: "anonymous" };
let notify;
let reviewed;
let version = 1;
let devices = [
  {
    id: "a",
    label: "Chrome · Windows",
    current: true,
    last_used_at: at(0),
    expires_at: at(60),
    version: "1",
  },
  {
    id: "b",
    label: "Safari · iPhone",
    current: false,
    last_used_at: at(-15),
    expires_at: at(30),
    version: "1",
  },
  {
    id: "c",
    label: "Firefox · Mac",
    current: false,
    last_used_at: at(-30),
    expires_at: at(90),
    version: "1",
  },
];
const account = {
  id: "sample",
  username: "art.sample",
  active: true,
  version: "1",
  recovery: "admin",
};
const organization = {
  business_date: day,
  version: "1",
  roles: [
    ["artist", "Contributor"],
    ["lead", "Supervisor"],
  ],
  work_modes: ["Studio", "Remote"],
  departments: [
    ["art", "Art"],
    ["sound", "Sound"],
  ],
  supervisors: [["supervisor", "Sample supervisor"]],
};
function active() {
  return {
    state: "active",
    username: "studio",
    person_id: "viewer",
    expires_at: at(60),
  };
}
const issued = (username) => ({
  username,
  expires_at: at(24 * 60),
  temporary_password: "sample-only-credential",
});
function review(title, effects, requiresPassword = true) {
  return {
    title,
    effects,
    requires_password: requiresPassword,
    expires_at: at(5),
    review_id: "preview",
    base_version: String(version),
  };
}
const client = {
  subscribeSession(listener) {
    notify = listener;
    return () => {
      notify = null;
    };
  },
  async getSession() {
    track("session");
    if (scenario === "offline" && calls.length === 1) fail(0);
    return session;
  },
  async signIn({ username, password }) {
    track("login");
    if (username !== "studio" || password !== "sample") fail(401);
    session =
      scenario === "active"
        ? active()
        : {
            state: "password_required",
            person_id: "viewer",
            expires_at: at(10),
          };
    if (scenario === "lost") fail(0);
    return session;
  },
  async replaceInitialPassword({ new_password }) {
    track("replace");
    if (new_password === "temporary-sample") fail(422);
    session = active();
    if (scenario === "lost") fail(0);
    return session;
  },
  async signOut() {
    track("logout");
    if (
      scenario === "lost-logout" &&
      calls.filter((s) => s === "logout").length === 1
    )
      fail(0);
    session = { state: "anonymous" };
    return session;
  },
  async bootstrap() {
    track("bootstrap");
    if (session.state !== "active") fail(403);
    return {
      viewer: { id: scenario === "mismatch" ? "somebody" : session.person_id },
    };
  },
  async listSessions() {
    track("devices");
    return devices;
  },
  async closeSession(id) {
    devices = devices.filter((row) => row.id !== id);
  },
  async closeOtherSessions() {
    devices = devices.filter((row) => row.current);
  },
  async changePassword({ current_password }) {
    if (!current_password) fail(422);
    await this.closeOtherSessions();
    return session;
  },
  async changeUsername({ username }) {
    session = { ...session, username };
    return session;
  },
  async previewAccess(draft) {
    if (draft.username === "studio") fail(409, "username_unavailable");
    reviewed = draft;
    return review("Create " + draft.username, [
      draft.display_name + " · " + draft.work_mode,
      "Access role · " + new Map(organization.roles).get(draft.role_id),
      "Issue a temporary password. The user must replace it before opening Portal.",
    ]);
  },
  async confirmAccess(id, fields) {
    track("account");
    if (!fields.current_password) fail(422);
    if (scenario === "receipt") fail(0);
    return issued(reviewed.username);
  },
  async issueTemporaryPassword(id, fields) {
    if (
      !fields.identity_verified ||
      !fields.current_password ||
      id !== account.id
    )
      fail(403);
    return issued(account.username);
  },
  async getReceipt() {
    track("receipt");
    return { outcome: "committed" };
  },
  async listProjects({ cursor }) {
    const flags = { can_assign_people: true, base_version: String(version) };
    if (cursor)
      return {
        rows: [
          {
            ...flags,
            id: "child",
            path: "Short film",
            can_assign_departments: false,
          },
        ],
      };
    return {
      rows: [{ ...flags, id: null, can_assign_departments: true }],
      next_cursor: "next",
    };
  },
  async listMembers() {
    track("members");
    if (scenario === "directory-offline") fail(503);
    return {
      rows: [{ id: "editor", display_name: "Casey Lee", title: "Editor" }],
    };
  },
  async listDivisions() {
    return { rows: [{ id: "sound", name: "Sound" }] };
  },
  async previewProject(draft) {
    reviewed = draft;
    if (draft.kind === "generate_series")
      return review(
        "Review series",
        [
          draft.seasons +
            " seasons · " +
            draft.episodes_per_season +
            " episodes each",
          "Existing projects stay unchanged.",
        ],
        false,
      );
    const effects = [
      "Inside · " + (draft.parent_id ? "Short film" : "Projects root"),
      "To do, In progress and Completed",
    ];
    if (draft.department_ids.length)
      effects.push("Sound department gains access to this project.");
    if (draft.person_ids.length)
      effects.push("Casey Lee gains access to this project.");
    return review("Create " + draft.name, effects, effects.length > 2);
  },
  async confirmProject(id, body) {
    track("project");
    if (scenario === "stale" && version++ === 1) fail(409);
    if (
      (reviewed.person_ids?.length || reviewed.department_ids?.length) &&
      !body.current_password
    )
      fail(422);
    return { project_id: "example" };
  },
};
if (scenario) {
  // Tests inspect operation names only. Never retain password arguments.
  window.accessFixture = {
    calls,
    expire() {
      session = { state: "anonymous" };
      notify();
    },
  };
}

function Workspace() {
  const { signOut } = usePortalSession();
  const [page, select] = useState("Security");
  const done = () => select("Security");
  return (
    <main className="sampleWorkspace stack">
      <div className="between">
        <h1>KHP Portal</h1>
        {page !== "Security" && <Btn onClick={signOut}>Sign out</Btn>}
      </div>
      <div className="row wrap" role="group" aria-label="Preview screens">
        {["Security", "New project", "Episodes", "Add user", "Recovery"].map(
          (label) => (
            <Btn
              key={label}
              className={page === label ? "primary" : ""}
              aria-pressed={page === label}
              onClick={() => select(label)}
            >
              {label}
            </Btn>
          ),
        )}
      </div>
      {page === "Security" ? (
        <AccountSecurity />
      ) : (
        <section className="panel box stack">
          {page === "New project" && (
            <>
              <h2>New project</h2>
              <CreateProject onCreated={() => select("Created")} />
            </>
          )}
          {page === "Created" && <p role="status">Project created.</p>}
          {page === "Episodes" && (
            <GenerateSeries
              project={{
                id: "series",
                name: "Shorts",
                structure: "Series",
                version: "1",
                can_generate_series: true,
              }}
              onCreated={() => select("Generated")}
            />
          )}
          {page === "Generated" && <p role="status">Series structure saved.</p>}
          {page === "Add user" && (
            <NewAccount organization={organization} done={done} />
          )}
          {page === "Recovery" && (
            <AccountRecovery
              account={{
                ...account,
                recovery: scenario === "protected" ? "operator" : "admin",
                active: scenario !== "suspended",
              }}
              done={done}
            />
          )}
        </section>
      )}
    </main>
  );
}
createRoot(document.querySelector("#root")).render(
  <PortalEntry client={client} workspace={Workspace} />,
);
