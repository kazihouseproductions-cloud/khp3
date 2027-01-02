import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { ArrowRight, KeyRound, LogOut, ShieldCheck } from "lucide-react";
import { Btn, Field, PasswordField } from "./form-controls";
import "./session-ui.css";

// The backend-owned client supplies safe view models and keeps cookies and CSRF
// outside React. This entry never imports the reference account or workspace store.
const Session = createContext(null);
export const usePortalSession = () => useContext(Session);

export function passwordProblem(value, repeated) {
  const length = Array.from(value).length;
  if (length < 8 || length > 200) return "Use 8 to 200 characters.";
  if (value !== repeated) return "The passwords don’t match.";
  return "";
}

export function accessProblem(error) {
  switch (error?.status) {
    case 401:
      return "Your session ended. Sign in again.";
    case 403:
    case 404:
      return "This action is unavailable. Check your access.";
    case 409:
      return "The details have changed. Review the latest information before continuing.";
    case 410:
      return "This review has expired. Review the change again.";
    case 422:
      return "Check the details you entered and try again.";
    case 429:
      return "Too many attempts. Wait before trying again.";
    default:
      return "We couldn’t confirm the result. Check your connection before trying again.";
  }
}

export function PasswordPair({ value, set, repeat, confirm }) {
  return (
    <>
      <PasswordField label="New password" value={value} set={set} />
      <small>Use 8 to 200 characters. Spaces are welcome.</small>
      <PasswordField label="Confirm password" value={repeat} set={confirm} />
    </>
  );
}

function GateCard({ children }) {
  return (
    <main className="accountGate sessionGate">
      <section className="panel box stack">
        <div className="sessionBrand">
          <span aria-hidden="true">K</span>KHP Portal
        </div>
        {children}
      </section>
    </main>
  );
}

function SignIn({ restricted, submit, signOut, busy, error, expiring }) {
  const [username, identify] = useState("");
  const [password, enter] = useState("");
  const [repeat, confirm] = useState("");
  const [problem, warn] = useState("");
  const heading = useRef(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  function save(event) {
    event.preventDefault();
    if (busy) return;
    const issue = restricted
      ? passwordProblem(password, repeat)
      : !username.trim()
        ? "Enter your username."
        : "";
    warn(issue);
    if (issue) return;
    submit(
      restricted
        ? { new_password: password }
        : { username: username.trim(), password },
    );
    enter("");
    confirm("");
  }
  return (
    <GateCard>
      <div className="sessionIntro">
        <h1 ref={heading} tabIndex={-1}>
          {restricted ? "Set your password" : "Sign in"}
        </h1>
        <p>
          {restricted
            ? "Your temporary password has been used. Choose a new one to open your workspace."
            : "Use your Kazi House Productions account."}
        </p>
      </div>
      <form onSubmit={save} className="stack" aria-busy={busy}>
        <fieldset disabled={busy} className="stack">
          {restricted ? (
            <PasswordPair
              value={password}
              set={enter}
              repeat={repeat}
              confirm={confirm}
            />
          ) : (
            <>
              <Field label="Username">
                <input
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={username}
                  onChange={(event) => identify(event.target.value)}
                  required
                />
              </Field>
              <PasswordField
                label="Password"
                current
                value={password}
                set={enter}
              />
            </>
          )}
          {(problem || error) && <p role="alert">{problem || error}</p>}
          <button className="btn primary" type="submit">
            {busy
              ? "Please wait…"
              : restricted
                ? "Save and continue"
                : "Sign in"}
            <ArrowRight size={16} aria-hidden="true" />
          </button>
          {restricted && (
            <Btn className="ghost" icon={LogOut} onClick={signOut}>
              Sign out
            </Btn>
          )}
        </fieldset>
      </form>
      {expiring && restricted && (
        <p role="alert">Your password-change session expires soon.</p>
      )}
      {restricted ? (
        <small>
          If you sign out or this step expires, ask for a new temporary
          password.
        </small>
      ) : (
        <details>
          <summary>Forgot your password?</summary>
          <p>
            Ask a Portal admin to verify your identity and issue a one-use
            temporary password. Admins and the Accounts owner must contact the
            NAS operator.
          </p>
        </details>
      )}
    </GateCard>
  );
}

// The client reports changes to this session, including rotations in other tabs.
// Obsolete requests cannot restore an earlier viewer or a consumed challenge.
export function PortalSessionGate({ client, children }) {
  const [session, setSession] = useState(null);
  const [error, warn] = useState("");
  const [busy, working] = useState(false);
  const [expiring, showWarning] = useState(false);
  const [logoutPending, setLogoutPending] = useState(false);
  const [confirmation, confirmChange] = useState(null);
  useEffect(() => {
    if (!confirmation) return;
    const timer = setTimeout(() => confirmChange(null), 15000);
    return () => clearTimeout(timer);
  }, [confirmation]);
  const request = useRef(null);
  const load = useCallback(
    async (operation = "getSession", body) => {
      const reading = operation === "getSession";
      if (!reading) confirmChange(null);
      if (!reading && request.current) return;
      request.current?.abort();
      const controller = new AbortController();
      const { signal } = controller;
      request.current = controller;
      warn("");
      working(true);
      showWarning(false);
      if (operation === "signOut") setLogoutPending(true);
      if (reading || operation === "signOut") setSession(null);
      try {
        const next = reading
          ? await client.getSession({ signal })
          : await client[operation](body, { signal });
        if (signal.aborted) return;
        if (
          !["anonymous", "password_required", "active"].includes(next?.state) ||
          (next.state !== "anonymous" &&
            (!next.person_id || !Number.isFinite(Date.parse(next.expires_at))))
        )
          throw new Error("Invalid session");
        if (
          next.state !== "anonymous" &&
          Date.parse(next.expires_at) <= Date.now()
        ) {
          setSession(null);
          warn("This session has expired. Check your sign-in again.");
          return;
        }
        if (next.state === "anonymous") setLogoutPending(false);
        setSession(next);
      } catch (problem) {
        if (signal.aborted) return;
        if (
          !reading &&
          (!problem.status ||
            problem.status >= 500 ||
            (problem.status === 401 && operation !== "signIn"))
        ) {
          // A lost response can mean the server already consumed a password.
          // Check session state once. Never repeat the submit.
          await load("getSession");
          return;
        }
        if (
          operation === "signIn" &&
          [400, 401, 403, 404, 422].includes(problem.status)
        )
          warn("We couldn’t sign you in. Check your username and password.");
        else if (
          operation === "replaceInitialPassword" &&
          problem.status === 422
        )
          warn(
            "Choose a different password. Avoid common or temporary passwords.",
          );
        else warn(accessProblem(problem));
      } finally {
        if (request.current === controller) {
          request.current = null;
          working(false);
        }
      }
    },
    [client],
  );
  useEffect(() => {
    const url = new URL(location.href);
    if (url.searchParams.has("as")) {
      url.searchParams.delete("as");
      history.replaceState(history.state, "", url);
    }
    load();
    const recheck = () => load();
    const unsubscribe = client.subscribeSession((event) => {
      if (event?.kind === "credentialChange") {
        confirmChange(event);
        return;
      }
      if (
        event?.kind !== "activity" ||
        !Number.isFinite(Date.parse(event.expires_at))
      ) {
        recheck();
        return;
      }
      setSession((old) =>
        old?.state === "active" && old.person_id === event.person_id
          ? { ...old, expires_at: event.expires_at }
          : old,
      );
    });
    const restore = (event) => {
      if (event.persisted) recheck();
    };
    window.addEventListener("pageshow", restore);
    return () => {
      unsubscribe();
      request.current?.abort();
      request.current = null;
      window.removeEventListener("pageshow", restore);
    };
  }, [client, load]);
  useEffect(() => {
    if (!session?.expires_at || session.state === "anonymous") return;
    const remaining = Date.parse(session.expires_at) - Date.now();
    showWarning(false);
    const reminder = setTimeout(
      () => showWarning(true),
      Math.max(0, remaining - 120000),
    );
    const expiry = setTimeout(() => load(), Math.max(0, remaining));
    return () => {
      clearTimeout(reminder);
      clearTimeout(expiry);
    };
  }, [session, load]);

  const signOut = () => load("signOut");
  if (logoutPending && !busy)
    return (
      <GateCard>
        <p role="alert">
          Sign-out isn’t confirmed. Check your connection and try again.
        </p>
        <Btn className="primary" onClick={signOut}>
          Retry sign out
        </Btn>
      </GateCard>
    );
  if (!session)
    return (
      <GateCard>
        {error ? (
          <>
            <p role="alert">{error}</p>
            <Btn className="primary" onClick={() => load()}>
              Check sign-in again
            </Btn>
          </>
        ) : (
          <p role="status">Checking your session…</p>
        )}
      </GateCard>
    );
  if (session.state !== "active") {
    const restricted = session.state === "password_required";
    return (
      <SignIn
        key={session.state}
        restricted={restricted}
        submit={(values) =>
          load(restricted ? "replaceInitialPassword" : "signIn", values)
        }
        signOut={signOut}
        error={error}
        busy={busy}
        expiring={expiring}
      />
    );
  }
  return (
    <Session.Provider
      key={session.person_id}
      value={{
        client,
        session,
        signOut,
        recheck: () => load(),
        rotated: (next) => setSession((old) => (old === session ? next : old)),
        recentChange: confirmation?.person_id === session.person_id ? confirmation.operation : null,
      }}
    >
      {expiring && (
        <div className="sessionWarning" role="alert">
          <ShieldCheck size={17} aria-hidden="true" />
          Your session expires soon. Save your work before it ends.
          <Btn onClick={signOut}>Sign out</Btn>
        </div>
      )}
      {children}
    </Session.Provider>
  );
}

function Credentials({ kind, cancel, onSave }) {
  const { client, recheck, session } = usePortalSession();
  const [current, verify] = useState("");
  const [next, change] = useState("");
  const [repeat, confirm] = useState("");
  const [error, warn] = useState("");
  const [busy, working] = useState(false);
  const password = kind === "password";
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const issue = password
      ? passwordProblem(next, repeat)
      : !next.trim()
        ? "Enter a new username."
        : "";
    if (issue) return warn(issue);
    working(true);
    warn("");
    try {
      const updated = password
        ? await client.changePassword({
            current_password: current,
            new_password: next,
          })
        : await client.changeUsername({
            current_password: current,
            username: next.trim(),
          });
      if (
        updated.person_id !== session.person_id ||
        updated.state !== "active" ||
        !(Date.parse(updated.expires_at) > Date.now())
      )
        return recheck();
      onSave(
        updated,
        password
          ? "Password changed. Other devices signed out."
          : "Username changed.",
      );
    } catch (err) {
      if (!err.status || err.status === 401 || err.status >= 500)
        return recheck();
      warn(
        err.status === 409 && !password
          ? "That username is unavailable."
          : accessProblem(err),
      );
    } finally {
      verify("");
      working(false);
    }
  }
  return (
    <form className="stack" onSubmit={save}>
      <fieldset className="stack" disabled={busy}>
        <h3>Change {kind}</h3>
        <PasswordField
          label="Current password"
          current
          value={current}
          set={verify}
        />
        {password ? (
          <>
            <PasswordPair
              value={next}
              set={change}
              repeat={repeat}
              confirm={confirm}
            />
            <small>Saving signs you out on other devices.</small>
          </>
        ) : (
          <Field label="New username">
            <input
              autoComplete="username"
              value={next}
              onChange={(e) => change(e.target.value)}
              autoCapitalize="none"
              required
              spellCheck={false}
            />
          </Field>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="row wrap end">
          <Btn onClick={cancel}>Cancel</Btn>
          <button className="btn primary">
            {busy ? "Saving…" : "Save " + kind}
          </button>
        </div>
      </fieldset>
    </form>
  );
}

export function AccountSecurity() {
  const { client, session, signOut, recheck, rotated, recentChange } = usePortalSession();
  const [edit, editing] = useState("");
  const [notice, tell] = useState(() =>
    recentChange === "changePassword" ? "Password changed. Other devices signed out." :
      recentChange === "changeUsername" ? "Username changed." : "",
  );
  const [devices, setDevices] = useState(null);
  const [error, warn] = useState("");
  const [busy, working] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setDevices(null);
    warn("");
    client
      .listSessions({ signal })
      .then((list) => {
        if (!signal.aborted) setDevices(list);
      })
      .catch((err) => {
        if (signal.aborted) return;
        if (err.status === 401) recheck();
        else warn("Couldn’t load signed-in devices.");
      });
    return () => controller.abort();
  }, [client, revision]);
  async function close(device) {
    if (busy) return;
    working(true);
    warn("");
    tell("");
    try {
      if (device)
        await client.closeSession(device.id, { base_version: device.version });
      else await client.closeOtherSessions();
      tell(device ? "Device signed out." : "Other devices signed out.");
      refresh((n) => n + 1);
    } catch (err) {
      if (err.status === 401) return recheck();
      warn(accessProblem(err));
    } finally {
      working(false);
    }
  }
  return (
    <div className="stack securityView">
      <section className="panel box stack">
        <div className="between">
          <h2>Account security</h2>
          <Btn icon={LogOut} onClick={signOut}>
            Sign out
          </Btn>
        </div>
        <div>
          Signed in as <strong>{session.username}</strong>
        </div>
        {edit ? (
          <Credentials
            kind={edit}
            cancel={() => editing("")}
            onSave={(updated, message) => {
              rotated(updated);
              editing("");
              tell(message);
              refresh((n) => n + 1);
            }}
          />
        ) : (
          <div className="row wrap">
            <Btn
              onClick={() => {
                editing("username");
                tell("");
              }}
            >
              Change username
            </Btn>
            <Btn
              icon={KeyRound}
              onClick={() => {
                editing("password");
                tell("");
              }}
            >
              Change password
            </Btn>
          </div>
        )}
        {notice && <p role="status">{notice}</p>}
      </section>
      <section className="panel box stack" aria-busy={busy}>
        <div className="between">
          <h2>Signed-in devices</h2>
          <Btn onClick={() => refresh((n) => n + 1)} disabled={busy}>
            Refresh
          </Btn>
        </div>
        {error && <p role="alert">{error}</p>}
        {!devices && !error && <p role="status">Loading devices…</p>}
        {devices?.length === 0 && <p>No sessions to show.</p>}
        {devices?.map((device) => (
          <div key={device.id} className="between sessionDevice">
            <div>
              <strong>{device.label}</strong>
              <small>
                Last used {new Date(device.last_used_at).toLocaleString()}
              </small>
              <small>
                Expires {new Date(device.expires_at).toLocaleString()}
              </small>
            </div>
            {device.current ? (
              <small>This device</small>
            ) : (
              <Btn
                disabled={busy}
                label={"Sign out " + device.label}
                onClick={() => close(device)}
              >
                Sign out
              </Btn>
            )}
          </div>
        ))}
        {devices?.some((device) => !device.current) && (
          <Btn disabled={busy} onClick={() => close()}>
            Sign out other devices
          </Btn>
        )}
      </section>
    </div>
  );
}
