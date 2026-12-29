import { ProjectLocation } from "./project-navigation";
import { createContext, useContext, useState, useEffect } from "react";
import {
  ShieldCheck,
  LogOut,
  KeyRound,
  ArrowRight,
  ChevronRight,
  UserRound,
  Folder,
  Clock,
  ClipboardList,
  Eye,
  EyeOff,
  Users,
} from "lucide-react";
import { people } from "./shared";
import { capabilities } from "./organization.mjs";
import { nextActor } from "./requests.mjs";
import {
  Btn,
  Avatar,
  Heading,
  id,
  me,
  name,
  status,
  Field,
  Toggle,
  Select,
  Tabs,
  use,
  plural,
} from "./shared";

import { StaffMetrics, TeamReview } from "./staff";
const Session = createContext(null);
export const accountExpired = () =>
  window.dispatchEvent(new Event("khp-expired"));
async function call(user, input) {
  const res = await fetch(
    "/account?as=" + encodeURIComponent(user),
    input
      ? {
          method: "POST",
          headers: { "X-KHP-Account": "1", "Content-Type": "application/json" },
          body: JSON.stringify(input),
        }
      : {},
  );
  const data = await res.json();
  if (!res.ok) {
    if (res.status === 401 && !["login", "activate"].includes(input?.action))
      accountExpired();
    throw Error(data.error || "Try again.");
  }
  return data;
}
function PasswordField({ label, value, set, current = false }) {
  const [visible, toggle] = useState(false);
  return (
    <label className="field">
      <span>{label}</span>
      <div className="secret">
        <input
          type={visible ? "text" : "password"}
          required
          autoComplete={current ? "current-password" : "new-password"}
          maxLength={200}
          value={value}
          onChange={(e) => set(e.target.value)}
        />
        <Btn
          className="ghost"
          icon={visible ? EyeOff : Eye}
          label={(visible ? "Hide " : "Show ") + label.toLowerCase()}
          onClick={() => toggle(!visible)}
        />
      </div>
    </label>
  );
}
function ServiceSignIn() {
  const [email, identify] = useState(""),
    [pass, setPass] = useState(""),
    [code, setCode] = useState(""),
    [activate, toggle] = useState(false),
    [error, warn] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <main className="accountGate">
      <form
        className="panel box stack"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          warn("");
          try {
            await call("", {
              action: activate ? "activate" : "login",
              email,
              password: pass,
              code: code.trim(),
            });
            history.replaceState(null, "", "/" + location.hash);
            location.reload();
          } catch (e) {
            warn(e.message);
            setBusy(false);
          }
        }}
      >
        <div className="row">
          <strong>KHP PORTAL</strong>
          <small>v0.1alpha</small>
        </div>
        <h1>{activate ? "Activate account" : "Sign in"}</h1>
        <Field label="Sign-in email">
          <input
            required
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => identify(e.target.value)}
          />
        </Field>
        {activate && (
          <>
            <Field label="Invitation code">
              <input
                required
                type="password"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </Field>
            <small>
              Use the private code from your admin within 24 hours. Choose at
              least 15 characters for your password.
            </small>
          </>
        )}
        <PasswordField
          current={!activate}
          label={activate ? "Create password" : "Password"}
          value={pass}
          set={setPass}
        />
        {error && (
          <p className="red" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn primary" disabled={busy}>
          {busy
            ? "Please wait…"
            : activate
              ? "Activate and sign in"
              : "Sign in"}
          <ArrowRight size={15} />
        </button>
        <button
          type="button"
          className="btn ghost"
          onClick={() => {
            toggle(!activate);
            warn("");
            setPass("");
            setCode("");
          }}
        >
          {activate ? "Back to sign in" : "Use an invitation code"}
        </button>
        {!activate && (
          <small>
            Forgot your password? Ask the server administrator for a recovery
            code.
          </small>
        )}
      </form>
    </main>
  );
}
function SignIn({ info }) {
  const [user, choose] = useState(
      info.choices?.[id] ? id : Object.keys(info.choices || {})[0],
    ),
    [password, set] = useState(""),
    [error, warn] = useState(""),
    [busy, start] = useState(false);
  async function submit(e) {
    e.preventDefault();
    start(true);
    warn("");
    try {
      await call(user, { action: "login", password });
      localStorage.setItem("khp-last-account", user);
      history.replaceState(
        null,
        "",
        "/?as=" + user + (user === id ? location.hash : ""),
      );
      location.reload();
    } catch (e) {
      warn(e.message);
      start(false);
    }
  }
  return (
    <main className="accountGate">
      <form onSubmit={submit} className="panel box stack">
        <div className="row">
          <strong>KHP PORTAL</strong>
          <small>v0.1alpha</small>
        </div>
        <h1>Sign in</h1>
        {info.unavailable && (
          <p role="alert">
            This account is unavailable. Contact a portal admin.
          </p>
        )}
        <Field label="Preview account">
          <Select
            value={user}
            onChange={(v) => {
              choose(v);
              set("");
              warn("");
            }}
            options={Object.entries(info.choices || {}).map(([k, p]) => [
              k,
              p.name + " · " + p.role,
            ])}
          />
        </Field>
        <label className="field">
          <span>Local password</span>
          <input
            type="password"
            value={password}
            onChange={(e) => set(e.target.value)}
            placeholder={
              user === id && info.protected
                ? "Required"
                : "Leave blank if none is set"
            }
            required={user === id && info.protected}
            autoComplete="current-password"
          />
        </label>
        <small>
          This preview uses local accounts. Keep your studio password private.
        </small>
        {error && (
          <p className="red" role="alert">
            {error}
          </p>
        )}
        <button className="btn primary" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
          <ArrowRight size={15} />
        </button>
      </form>
    </main>
  );
}
export function PortalEntry({ children }) {
  const [info, set] = useState(),
    [error, warn] = useState(false);
  const start = () => {
    warn(false);
    call(id)
      .then((x) => {
        if (x.deployed && x.signedIn && x.user !== id) location.reload();
        else set(x);
      })
      .catch(() => warn(true));
  };
  useEffect(() => {
    start();
    const expire = () => {
      try {
        sessionStorage.removeItem("khp/desk/1/" + id);
      } catch {
        /* storage disabled */
      }
      set((prev) => ({ ...prev, signedIn: false }));
      history.replaceState(
        null,
        "",
        document.querySelector("meta[name='portal-user']") ? "/" : "/?as=" + id,
      );
    };
    const reset = (e) => {
      if (e.key === "khp-signout/" + id) expire();
      else if (e.key === "khp-auth/" + id) start();
    };
    const restore = (e) => {
      if (e.persisted) start();
    };
    window.addEventListener("pageshow", restore);
    window.addEventListener("khp-expired", expire);
    window.addEventListener("storage", reset);
    return () => {
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("khp-expired", expire);
      window.removeEventListener("storage", reset);
    };
  }, []);
  if (error)
    return (
      <div className="loading">
        <Btn onClick={start}>Reconnect to KHP Portal</Btn>
      </div>
    );
  if (!info) return <div className="loading">Opening KHP Portal…</div>;
  if (info.browserDemo && !info.signedIn)
    return (
      <main className="accountGate">
        <section className="panel box stack">
          <h1>Choose a demo profile</h1>
          {Object.entries(info.choices).map(([key, person]) => (
            <a className="item" key={key} href={"/?as=" + encodeURIComponent(key)}>
              {person.name} · {person.role}
            </a>
          ))}
        </section>
      </main>
    );
  if (!info.signedIn)
    return info.deployed ? <ServiceSignIn /> : <SignIn info={info} />;
  return (
    <Session.Provider
      value={{
        info,
        change: async (input) => {
          const result = await call(id, input);
          if (input.action === "logout") {
            try {
              sessionStorage.removeItem("khp/desk/1/" + id);
            } catch {
              /* storage disabled */
            }
            for (const key of Object.keys(localStorage))
              if (key.startsWith("draft/" + id + "/"))
                localStorage.removeItem(key);
            localStorage.setItem("khp-last-account", id);
            localStorage.setItem("khp-signout/" + id, crypto.randomUUID());
            history.replaceState(
              null,
              "",
              document.querySelector("meta[name='portal-user']")
                ? "/"
                : "/?as=" + id,
            );
            location.reload();
          } else {
            set(result);
            if (input.action === "password")
              localStorage.setItem("khp-auth/" + id, crypto.randomUUID());
          }
        },
      }}
    >
      {children}
    </Session.Provider>
  );
}
export function SecurityForm() {
  const { info, change } = useContext(Session),
    { show, say } = use();
  const [current, c] = useState(""),
    [next, n] = useState(""),
    [repeat, r] = useState(""),
    [err, warn] = useState(""),
    [busy, start] = useState(false);
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        if (next !== repeat) return warn("The passwords don’t match.");
        if (info.deployed && next.trim().length < 15)
          return warn("Use at least 15 characters.");
        if (next.trim().length < 10) return warn("Use at least 10 characters.");
        start(true);
        try {
          await change({ action: "password", current, password: next });
          show(null);
          say("Password saved. Other sessions signed out.");
        } catch (e) {
          warn(e.message);
          start(false);
        }
      }}
    >
      {info.deployed ? (
        <p>
          Use a unique password of at least 15 characters. Saving signs out
          other sessions.
        </p>
      ) : (
        <p>
          Only for {me.name} on this computer. Use a unique test password of at
          least 10 characters. Saving signs out other sessions.
        </p>
      )}
      <input
        type="text"
        hidden
        autoComplete="username"
        readOnly
        value={me.name}
      />
      {info.protected && (
        <PasswordField
          current
          label="Current password"
          value={current}
          set={c}
        />
      )}
      <PasswordField label="New password" value={next} set={n} />
      <PasswordField label="Confirm password" value={repeat} set={r} />
      {err && (
        <p className="red" role="alert">
          {err}
        </p>
      )}
      <button className="btn primary" disabled={busy}>
        Save password
      </button>
    </form>
  );
}
export function Logout() {
  const { change } = useContext(Session),
    { show, say } = use();
  const [pending, set] = useState(false);
  return (
    <div className="stack">
      <p>
        Sign out of {me.name} in this browser? Unsent message drafts will be
        cleared. Your attendance and active shift will stay unchanged.
      </p>
      <div className="row end">
        <Btn disabled={pending} onClick={() => show(null)}>
          Cancel
        </Btn>
        <Btn
          className="primary"
          icon={LogOut}
          disabled={pending}
          onClick={async () => {
            set(true);
            try {
              await change({ action: "logout" });
            } catch (e) {
              say(e.message);
              set(false);
            }
          }}
        >
          Sign out
        </Btn>
      </div>
    </div>
  );
}
export function AccountPage({ TaskList }) {
  const { info, change } = useContext(Session);
  const { d, go, open, send, page, pid, say, busy } = use();
  const tab = pid || (page === "Settings" ? "Preferences" : "Overview");
  const line = d.supervisor,
    reports = d.directReports,
    work = d.tasks.filter(
      (t) =>
        t.owner === id &&
        d.projects.some((p) => p.id === t.project && p.done !== t.phase),
    );
  const myRequests = d.reports.filter((r) => nextActor(r) === id).length;
  const jumpUser = (u) => (
    <button
      className="row item"
      key={u}
      onClick={() =>
        d.summaries?.[u]
          ? open("Staff profile", { person: u })
          : go("Messages", "dm:" + [id, u].sort().join(":"))
      }
    >
      <Avatar u={u} />
      <span>
        {name(u)}
        <small>
          {people[u].role} · {people[u].team}
        </small>
      </span>
      <ChevronRight size={15} />
    </button>
  );
  const label = info.protected ? "Change password" : "Set password";
  return (
    <div className="profileHome">
      <Heading
        actions={
          info.browserDemo ? (
            <Btn icon={UserRound} onClick={() => go("Preview")}>Switch demo profile</Btn>
          ) : (
            <Btn icon={LogOut} onClick={() => open("Sign out")}>
              Sign out
            </Btn>
          )
        }
      >
        {page}
      </Heading>
      <div className="profileLayout">
        <div className="stack">
          <section className="panel box">
            <div className="row userTitle">
              <Avatar u={id} s={45} />
              <div>
                <h2>{me.name}</h2>
                <small>
                  {me.role} · {me.team}
                </small>
              </div>
            </div>
            {me.bio && <p>{me.bio}</p>}
            <Btn icon={UserRound} onClick={() => open("Edit profile")}>
              Edit profile
            </Btn>
            {me.mode !== "Remote" && (
              <button className="item" onClick={() => go("Attendance")}>
                <Clock size={16} />
                <span>
                  {status(d, id)}
                  <small>Attendance · {me.mode}</small>
                </span>
                <ChevronRight size={15} />
              </button>
            )}
            <button className="item" onClick={() => go("Reports")}>
              <ClipboardList size={16} />
              <span>Reports & requests</span>
              {myRequests > 0 && <em>{myRequests}</em>}
              <ChevronRight size={15} />
            </button>
            {info.browserDemo ? (
              <p>This demo uses sample data. Changes stay in this browser.</p>
            ) : (
              <button className="item" onClick={() => open(label)}>
                <KeyRound size={16} />
                <span>{label}</span>
                <ChevronRight size={15} />
              </button>
            )}
          </section>
          <section className="panel box">
            {line && (
              <>
                <h3>Reports to</h3>
                {jumpUser(line)}
              </>
            )}
            {!!reports.length && (
              <>
                <h3>Direct reports</h3>
                {reports.map(jumpUser)}
              </>
            )}
            <h3>Divisions</h3>
            {d.teams.map((t) => (
              <button
                key={t.id}
                className="item"
                onClick={() => go("Divisions", t.id)}
              >
                <Users size={15} />
                <span>{t.name}</span>
                <small>{t.type}</small>
                <ChevronRight size={14} />
              </button>
            ))}
          </section>
        </div>
        <div className="stack accountSettings">
          <Tabs
            values={[
              "Overview",
              ...(Object.keys(d.summaries || {}).length > 1 ? ["My team"] : []),
              "Preferences",
              ...(info.browserDemo ? [] : ["Security"]),
            ]}
            active={tab}
            set={(v) => go(page, v)}
          />
          {tab === "My team" ? (
            <TeamReview />
          ) : tab === "Overview" ? (
            <>
              <section className="panel box">
                <div className="between wrap">
                  <h2>My work summary</h2>
                  {Object.keys(d.summaries || {}).length > 1 && (
                    <Btn icon={Users} onClick={() => go(page, "My team")}>
                      View my team
                    </Btn>
                  )}
                </div>
                <StaffMetrics person={id} />
              </section>
              <section className="panel box">
                <div className="between">
                  <h2>
                    Assigned work <em>{work.length}</em>
                  </h2>
                  <Btn className="ghost" onClick={() => go("My tasks")}>
                    My tasks <ArrowRight size={14} />
                  </Btn>
                </div>
                <TaskList items={work} />
              </section>
              <section className="panel box">
                <h2>My access</h2>
                <p>
                  <strong>{me.accessRole}</strong> · Collaborate within assigned
                  projects. Private requests are visible only to the sender and
                  assigned reviewer.
                </p>
                <ul className="accessSummary">
                  {d.rights
                    .filter((k) => capabilities[k])
                    .map((k) => (
                      <li key={k}>{capabilities[k][0]}</li>
                    ))}
                </ul>
                {d.admin && (
                  <Btn icon={Users} onClick={() => go("Admin")}>
                    Manage people & access
                  </Btn>
                )}
                <Btn icon={Folder} onClick={() => go("Projects")}>
                  {plural(d.projects.length, "accessible project")}
                </Btn>
              </section>
            </>
          ) : tab === "Security" && !info.browserDemo ? (
            <>
              <section className="panel box stack">
                <h2>Account security</h2>
                <div className="row">
                  <ShieldCheck size={19} />
                  <strong>
                    {info.deployed
                      ? "Password protected"
                      : info.protected
                        ? "Local password set"
                        : "No local password set"}
                  </strong>
                </div>
                {info.deployed ? (
                  <p>
                    Use a unique password. Sign out of other devices when you no
                    longer need them.
                  </p>
                ) : (
                  <p>
                    Local preview only. Without a password, this sample profile
                    can be opened from the account switcher. Your studio login
                    is separate.
                  </p>
                )}
                <div className="row wrap">
                  <Btn
                    className="primary"
                    icon={KeyRound}
                    onClick={() => open(label)}
                  >
                    {label}
                  </Btn>
                  <Btn
                    onClick={async () => {
                      try {
                        await change({ action: "others" });
                        say("Other sessions signed out");
                      } catch (e) {
                        say(e.message);
                      }
                    }}
                  >
                    Sign out other sessions
                  </Btn>
                </div>
              </section>
            </>
          ) : (
            <>
              <section className="panel box">
                <h2>Workspace preferences</h2>
                {[
                  ["compact", "Compact directory rows"],
                  ["scope", "Include subprojects by default"],
                  ["directOnly", "Only direct project notifications"],
                ].map(([k, v]) => (
                  <div className="item" key={k}>
                    <Toggle
                      label={v}
                      on={!!d.prefs[k]}
                      toggle={() =>
                        !busy &&
                        send(
                          { op: "prefs", value: { [k]: !d.prefs[k] } },
                          "Preference saved",
                        )
                      }
                    />
                  </div>
                ))}
                <small>
                  Direct alerts include your assignments, comments, mentions,
                  replies, deadlines, reviews and requests. Other messages
                  remain in their threads.
                </small>
                {!!d.prefs.quiet?.length && (
                  <>
                    <h3>Projects with direct alerts only</h3>
                    {d.projects
                      .filter((p) => d.prefs.quiet.includes(p.id))
                      .map((p) => (
                        <div key={p.id} className="item">
                          <ProjectLocation project={p.id} />
                          <Btn
                            disabled={busy || d.prefs.directOnly}
                            onClick={() =>
                              send(
                                {
                                  op: "prefs",
                                  value: {
                                    quiet: d.prefs.quiet.filter(
                                      (k) => k !== p.id,
                                    ),
                                  },
                                },
                                "All project alerts restored",
                              )
                            }
                          >
                            Restore all alerts
                          </Btn>
                        </div>
                      ))}
                    {d.prefs.directOnly && (
                      <small>
                        Switch off the workspace preference above to restore
                        alerts for individual projects.
                      </small>
                    )}
                  </>
                )}
                <div className="item">
                  Studio time zone <small>Asia/Dhaka (UTC+6)</small>
                </div>
              </section>
              {!info.deployed && (
                <section className="panel box stack">
                  <h2>Local preview</h2>
                  <p>
                    Switch sample accounts or simulate device events. No live
                    attendance reader is connected.
                  </p>
                  <div>
                    <Btn icon={UserRound} onClick={() => go("Preview")}>
                      Open preview controls
                    </Btn>
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
