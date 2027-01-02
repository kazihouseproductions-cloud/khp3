import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Btn, Field, PasswordField, Select } from "./form-controls";
import { accessProblem, usePortalSession } from "./session-ui";

// Destructive or access-changing commands never persist a password or retry it.
// A receipt check recovers only the outcome, never the one-time credential.
export function ConfirmChange({
  review,
  back,
  confirm,
  complete,
  action = "Confirm changes",
}) {
  const { client, session, recheck } = usePortalSession();
  const [password, enter] = useState("");
  const [busy, working] = useState(false);
  const [error, warn] = useState("");
  const [stale, invalidate] = useState(false);
  const [uncertain, pending] = useState(null);
  const sensitive = review.requires_password !== false;
  const remaining = Date.parse(review.expires_at) - Date.now();
  useEffect(() => {
    const deadline = setTimeout(() => invalidate(true), Math.max(0, remaining));
    return () => clearTimeout(deadline);
  }, [review.expires_at]);
  async function save(event) {
    event.preventDefault();
    if (
      busy ||
      stale ||
      uncertain ||
      !(Date.parse(review.expires_at) > Date.now())
    )
      return;
    const requestId = crypto.randomUUID();
    working(true);
    warn("");
    const body = { base_version: review.base_version };
    if (sensitive) body.current_password = password;
    enter("");
    try {
      const result = await confirm(body, { requestId });
      complete(result);
    } catch (problem) {
      if (problem.status === 401) return recheck();
      if (!problem.status || problem.status >= 500) pending(requestId);
      else if ([403, 404, 409, 410].includes(problem.status)) {
        warn(accessProblem(problem));
        invalidate(true);
      } else warn(accessProblem(problem));
    } finally {
      working(false);
    }
  }
  async function check() {
    working(true);
    warn("");
    try {
      const receipt = await client.getReceipt(uncertain);
      if (receipt.outcome === "committed") complete(receipt);
      else if (receipt.outcome === "rejected") {
        pending(null);
        invalidate(true);
      } else warn("The result is still pending.");
    } catch (problem) {
      if (problem.status === 401) return recheck();
      warn(
        "The result is still unknown. Check again before taking further action.",
      );
    } finally {
      working(false);
    }
  }
  return (
    <form className="stack securityView" onSubmit={save}>
      <h2>{review.title}</h2>
      <p>
        Acting as <strong>{session.username}</strong>
      </p>
      <ul>
        {review.effects.map((line, index) => (
          <li key={index}>{line}</li>
        ))}
      </ul>
      {error && <p role="alert">{error}</p>}
      {uncertain ? (
        <>
          <p role="status">
            We lost the confirmation. Check the result without submitting again.
          </p>
          <Btn onClick={check} disabled={busy}>
            Check result
          </Btn>
        </>
      ) : (
        <fieldset disabled={busy} className="stack">
          {stale ? (
            <p role="status">A new review is required.</p>
          ) : (
            sensitive && (
              <PasswordField
                label="Your current password"
                current
                value={password}
                set={enter}
              />
            )
          )}
          <div className="row wrap end">
            <Btn onClick={back}>Back to editing</Btn>
            <button className="btn primary" disabled={stale}>
              <ShieldCheck size={16} aria-hidden="true" />
              {busy ? "Checking…" : action}
            </button>
          </div>
        </fieldset>
      )}
    </form>
  );
}

function IssuedPassword({ result, clear, done }) {
  const password =
    !document.hidden && Date.parse(result.expires_at) > Date.now()
      ? result.temporary_password
      : null;
  useEffect(() => {
    if (!password) {
      if (result.temporary_password) clear();
      return;
    }
    const hide = () => {
      if (document.hidden) clear();
    };
    const deadline = setTimeout(
      clear,
      Math.max(0, Date.parse(result.expires_at) - Date.now()),
    );
    window.addEventListener("pagehide", clear);
    document.addEventListener("visibilitychange", hide);
    return () => {
      clearTimeout(deadline);
      window.removeEventListener("pagehide", clear);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [password, result.expires_at, clear]);
  return (
    <section className="stack securityView">
      <h2>Temporary password issued</h2>
      {password ? (
        <>
          <p>
            Give this to <strong>{result.username}</strong> privately. It works
            once, until {new Date(result.expires_at).toLocaleString()}.
          </p>
          <output aria-label="Temporary password">{password}</output>
          <small>
            It disappears when you leave this screen or switch tabs.
          </small>
        </>
      ) : (
        <p role="status">
          This password cannot be shown again. If it wasn’t delivered, verify
          the account and issue a new one.
        </p>
      )}
      <Btn className="primary" onClick={done}>
        Done
      </Btn>
    </section>
  );
}

// Supply the current authorized getAccount projection. The server retains final authority.
export function AccountRecovery({ account, done }) {
  return (
    <RecoveryForm
      key={account.id + ":" + account.version}
      account={account}
      done={done}
    />
  );
}

function RecoveryForm({ account, done }) {
  const { client, session } = usePortalSession();
  const [reason, explain] = useState("");
  const [verified, verify] = useState(false);
  const [review, preview] = useState(null);
  const [result, finish] = useState(null);
  if (!account.active)
    return (
      <p role="status">
        Suspended accounts require reactivation before recovery.
      </p>
    );
  if (account.recovery === "operator")
    return (
      <p role="status">
        Only the NAS operator can recover this account after verifying the
        owner.
      </p>
    );
  if (account.recovery !== "admin")
    return <p role="status">Account recovery is unavailable.</p>;
  if (result)
    return (
      <IssuedPassword result={result} clear={() => finish({})} done={done} />
    );
  if (review)
    return (
      <ConfirmChange
        review={review}
        action="Issue temporary password"
        back={() => preview(null)}
        complete={finish}
        confirm={(body, options) =>
          client.issueTemporaryPassword(
            account.id,
            {
              ...body,
              reason: reason.trim(),
              identity_verified: true,
            },
            options,
          )
        }
      />
    );
  return (
    <form
      className="stack securityView"
      onSubmit={(event) => {
        event.preventDefault();
        if (!verified || !reason.trim()) return;
        preview({
          title: "Reset password for " + account.username,
          effects: [
            reason.trim(),
            "Revoke existing sessions and replace the current credential.",
          ],
          requires_password: true,
          base_version: account.version,
          expires_at: session.expires_at,
        });
      }}
    >
      <h2>Recover {account.username}</h2>
      <Field label="Reason for reset">
        <textarea
          value={reason}
          maxLength={500}
          required
          onChange={(e) => explain(e.target.value)}
        />
      </Field>
      <label className="row">
        <input
          type="checkbox"
          required
          checked={verified}
          onChange={(e) => verify(e.target.checked)}
        />
        I verified this person independently.
      </label>
      <button className="btn primary" disabled={!verified || !reason.trim()}>
        Review reset
      </button>
    </form>
  );
}

export function NewAccount({ organization, done }) {
  const { client, recheck } = usePortalSession();
  const [draft, set] = useState({
    username: "",
    display_name: "",
    email: "",
    role_id: "",
    work_mode: "",
    department_id: "",
    supervisor_id: "",
    effective_date: organization.business_date,
  });
  const [review, preview] = useState(null);
  const [result, finish] = useState(null);
  const [error, warn] = useState("");
  const [busy, working] = useState(false);
  if (result)
    return (
      <IssuedPassword result={result} clear={() => finish({})} done={done} />
    );
  if (review)
    return (
      <ConfirmChange
        review={review}
        complete={finish}
        back={() => preview(null)}
        action="Create account"
        confirm={(body, options) =>
          client.confirmAccess(review.review_id, body, options)
        }
      />
    );
  const patch = (key, value) => set((old) => ({ ...old, [key]: value }));
  function select(key, label, rows, first) {
    return (
      <Field label={label}>
        <Select
          value={draft[key]}
          options={rows}
          label={label}
          first={first}
          onChange={(value) => patch(key, value)}
        />
      </Field>
    );
  }
  function input(key, label, type = "text") {
    return (
      <Field label={label}>
        <input
          type={type}
          autoComplete="off"
          required={type !== "email"}
          value={draft[key]}
          onChange={(event) => patch(key, event.target.value)}
        />
      </Field>
    );
  }
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    if (
      !draft.username.trim() ||
      !draft.display_name.trim() ||
      !draft.role_id ||
      !draft.work_mode
    )
      return warn("Enter a username, display name, role and work mode.");
    working(true);
    warn("");
    try {
      const plan = await client.previewAccess({
        kind: "account.create",
        base_version: organization.version,
        ...draft,
        username: draft.username.trim(),
        display_name: draft.display_name.trim(),
        email: draft.email.trim() || null,
        department_id: draft.department_id || null,
        supervisor_id: draft.supervisor_id || null,
      });
      preview({ ...plan, requires_password: true });
    } catch (problem) {
      if (problem.status === 401) return recheck();
      warn(
        problem.code === "username_unavailable"
          ? "That username is unavailable."
          : accessProblem(problem),
      );
    } finally {
      working(false);
    }
  }
  return (
    <form className="stack securityView" onSubmit={save}>
      <h2>Add user</h2>
      <fieldset className="stack" disabled={busy}>
        <div className="fields">
          {input("username", "Username")}
          {input("display_name", "Display name")}
        </div>
        {input("email", "Contact email (optional)", "email")}
        <div className="fields">
          {select(
            "role_id",
            "Access role",
            organization.roles,
            "Choose a role",
          )}
          {select(
            "work_mode",
            "Work mode",
            organization.work_modes,
            "Choose work mode",
          )}
        </div>
        {input("effective_date", "Effective from", "date")}
        <div className="fields">
          {select(
            "department_id",
            "Department",
            organization.departments,
            "No department",
          )}
          {select(
            "supervisor_id",
            "Reports to",
            organization.supervisors,
            "No supervisor",
          )}
        </div>
        <small>
          After confirmation, give the one-use temporary password to this person
          privately.
        </small>
        {error && <p role="alert">{error}</p>}
        <button className="btn primary">
          {busy ? "Checking…" : "Review changes"}
        </button>
      </fieldset>
    </form>
  );
}
