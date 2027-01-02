import { useState } from "react";
import { Btn, Field } from "../form-controls";
import { ConfirmChange, usePortalSession } from "../khp3";
import { accessProblem } from "../session-ui";

const capabilities = {
  all_projects: "All projects",
  manage: "Manage production",
  share: "Share subprojects",
  approve: "Final approval",
  supervise: "Review staff requests",
  attendance: "Studio attendance",
};

export function useReview(refresh, policyVersion) {
  const { client } = usePortalSession();
  const [review, show] = useState(null);
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  async function propose(change) {
    wait(true);
    warn("");
    try {
      show(
        await client.previewAccess({ ...change, base_version: policyVersion }),
      );
    } catch (e) {
      warn(
        {
          role_name_taken: "That role name is in use.",
          team_name_taken: "A division already has this name.",
          home_department:
            "Change the home department before removing this membership.",
          membership_changed:
            "Membership has changed. Refresh and review the roster.",
          transfer_reports_first: "Reassign direct reports first.",
          transfer_assignments_first:
            "Reassign open work before removing project access.",
          unchanged: "Choose at least one change.",
        }[e.code] || accessProblem(e),
      );
    } finally {
      wait(false);
    }
  }
  const confirmation = review && (
    <ConfirmChange
      review={review}
      complete={refresh}
      back={() => show(null)}
      confirm={(body, options) =>
        client.confirmAccess(review.review_id, body, options)
      }
    />
  );
  return { propose, confirmation, busy, error };
}

export function Roles({ roles, refresh }) {
  const [role, select] = useState(null);
  const { propose, confirmation, busy, error } = useReview(
    refresh,
    roles[0].policy_version,
  );
  const [values, change] = useState({});
  function open(value) {
    select(value);
    change(
      Object.fromEntries(
        Object.keys(capabilities).map((key) => [key, !!value[key]]),
      ),
    );
  }
  if (confirmation) return confirmation;
  return (
    <>
      <a href="#/Admin">Users</a>
      <div className="connectedHead">
        <h1>Roles</h1>
        <Btn disabled={busy} onClick={() => open({})}>
          New role
        </Btn>
      </div>
      <div className="connectedList">
        {roles.map((r) => (
          <div key={r.id} className="stack">
            <strong>
              {r.label} · {r.members} assigned
            </strong>
            <span>
              {Object.keys(capabilities)
                .filter((k) => r[k])
                .map((k) => capabilities[k])
                .join(" · ") || "No additional capabilities"}
            </span>
            {r.key === "admin" ? (
              <span>Protected role</span>
            ) : (
              <Btn disabled={busy} onClick={() => open(r)}>
                Edit {r.label}
              </Btn>
            )}
          </div>
        ))}
      </div>
      {role && (
        <form
          key={role.id || "new"}
          onSubmit={(event) => {
            event.preventDefault();
            propose({
              kind: "role.save",
              role_id: role.id,
              label: event.currentTarget.elements.label.value,
              ...values,
            });
          }}
        >
          <fieldset disabled={busy} className="stack">
            <Field label="Role name">
              <input
                name="label"
                required
                maxLength={64}
                defaultValue={role.label || ""}
              />
            </Field>
            {Object.entries(capabilities).map(([key, label]) => (
              <label key={key} className="connectedFlag">
                <input
                  type="checkbox"
                  checked={values[key]}
                  disabled={key === "manage" && values.approve}
                  onChange={(e) =>
                    change({
                      ...values,
                      [key]: e.target.checked,
                      ...(key === "approve" && e.target.checked
                        ? { manage: true }
                        : {}),
                    })
                  }
                />
                {label}
              </label>
            ))}
            <p>
              Final approval includes Manage production. A role change signs out
              affected members.
            </p>
            <div className="row wrap">
              <Btn type="submit" className="primary">
                Review role changes
              </Btn>
              {role.id && (
                <Btn
                  disabled={role.members > 0}
                  onClick={() =>
                    propose({ kind: "role.retire", role_id: role.id })
                  }
                >
                  Review retirement
                </Btn>
              )}
              <Btn onClick={() => select(null)}>Cancel</Btn>
            </div>
          </fieldset>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}

export function ProjectAccess({ project, refresh }) {
  const { client } = usePortalSession();
  const [rows, show] = useState(null);
  const [person, choose] = useState("");
  const [problem, warn] = useState("");
  const { propose, confirmation, error, busy } = useReview(
    refresh,
    rows?.[0]?.policy_version,
  );
  async function load() {
    try {
      show(await client.getProjectAccess(project.id, {}));
    } catch (e) {
      warn(accessProblem(e));
    }
  }
  const member = rows?.find((r) => r.person_id === person);
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open && !rows) load();
      }}
    >
      <summary>Project access</summary>
      {confirmation ||
        (rows && (
          <form
            className="stack"
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              propose({
                kind: "project.rules",
                project_id: project.id,
                person_id: person,
                scope: fields.get("scope"),
                effect: fields.get("effect"),
              });
            }}
          >
            <fieldset className="stack" disabled={busy}>
              <Field label="Check access for">
                <select value={person} onChange={(e) => choose(e.target.value)}>
                  <option value="">Choose a member</option>
                  {rows.map((r) => (
                    <option key={r.person_id} value={r.person_id}>
                      {r.display_name}
                    </option>
                  ))}
                </select>
              </Field>
              {member && (
                <>
                  <strong>
                    {member.visible ? "Project visible" : "Project hidden"} ·{" "}
                    {member.upload ? "Upload allowed" : "Upload denied"}
                  </strong>
                  <p>{member.reasons.join(" · ")}</p>
                  {!member.locked && (
                    <div key={person} className="stack">
                      <div className="fields">
                        <Field label="Personal rule">
                          <select name="effect">
                            <option value="allow">Allow</option>
                            <option value="exclude">Exclude</option>
                            <option value="inherit">
                              Remove personal rule
                            </option>
                          </select>
                        </Field>
                        <Field label="Scope">
                          <select name="scope">
                            <option value="node">This project</option>
                            <option value="branch">
                              Project and descendants
                            </option>
                          </select>
                        </Field>
                      </div>
                      <Btn type="submit">Review project access</Btn>
                    </div>
                  )}
                </>
              )}
            </fieldset>
          </form>
        ))}
      {(error || problem) && <p role="alert">{error || problem}</p>}
    </details>
  );
}
