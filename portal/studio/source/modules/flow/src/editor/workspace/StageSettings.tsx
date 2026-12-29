import { toolKeys } from "../project/toolKeys";
import { feedbackDepartmentDefinitions } from "../review/feedbackDepartments";
import { Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Edit, Project } from "../project/types";
import { stageDefinitions } from "../project/workflow";

export default function StageSettings({
  project,
  admin,
  directory,
  edit,
  close,
}: {
  project: Project;
  admin?: boolean;
  directory: readonly { id: string; name: string; role?: string }[];
  edit: Edit;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [stages, setStages] = useState(() =>
    stageDefinitions(project).map((s) => ({ ...s })),
  );
  const [levels, setLevels] = useState(
    (project.workspaceSettings?.levelColors as string[]) ?? [
      "#238448",
      "#8e8809",
      "#c36d0a",
      "#bf2a32",
    ],
  );
  const [rate, setRate] = useState(
      Number(project.workspaceSettings?.fps) || 24,
    ),
    [resolution, setResolution] = useState(
      String(project.workspaceSettings?.resolution || "source"),
    );
  const [roles, setRoles] = useState<Record<string, string>>(
    (project.workspaceSettings?.previewRoles as Record<string, string>) ?? {},
  );
  const [shortcuts, setShortcuts] = useState(() => toolKeys(project));
  const [departments, setDepartments] = useState(() =>
    feedbackDepartmentDefinitions(project),
  );
  const [names, setNames] = useState<Record<string, string>>(
    (project.workspaceSettings?.displayNames as Record<string, string>) || {},
  );
  const [policy, setPolicy] = useState(
    String(project.workspaceSettings?.communication || "open"),
  );
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="sf-studio-dialog" onCancel={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (
            admin &&
            (Object.values(shortcuts).some((k) => !/^[A-Z]$/.test(k)) ||
              Object.values(shortcuts).includes("V") ||
              new Set(Object.values(shortcuts)).size !== Object.keys(shortcuts).length)
          ) {
            setError(
              "Use a different letter for each edit tool. V toggles visibility.",
            );
            return;
          }
          const keys = departments
            .map((d) => d.shortcut.toUpperCase())
            .filter(Boolean);
          if (
            admin &&
            (keys.some(
              (k) => !k.match(/^[A-Z]$/) || ["J", "K", "L", "V"].includes(k),
            ) ||
              new Set(keys).size !== keys.length)
          ) {
            setError(
              "Choose distinct shortcut letters. J, K, L and V are reserved.",
            );
            return;
          }
          if (stages.some((s) => !s.label.trim())) {
            setError("Give every stage a name.");
            return;
          }
          if (
            edit("Stages updated", "Updated stage names and colors", (p) => {
              if (admin) {
                p.workspaceSettings ??= {};
                p.workspaceSettings.levelColors = levels;
                p.workspaceSettings.fps = rate;
                p.workspaceSettings.resolution = resolution;
                p.workspaceSettings.previewRoles = roles;
                p.workspaceSettings.editKeys = shortcuts;
                p.workspaceSettings.communication = policy;
                p.workspaceSettings.displayNames = names;
                p.workspaceSettings.feedbackDepartments = departments.map(
                  (d) => ({ ...d }),
                );
              }
              p.stageDefinitions = stages.map((s) => ({
                ...s,
                label: s.label.trim(),
              }));
            })
          )
            close();
        }}
      >
        <div className="sf-dialog-heading">
          <div>
            <h2>Project settings</h2>
            <p>
              Stage colors appear on clips, versions, and the master timeline.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close stage settings"
            onClick={close}
          >
            <X size={18} />
          </button>
        </div>
        {admin && (
          <details>
            <summary>Feedback level colors</summary>
            <div style={{ display: "flex", gap: 8 }}>
              {levels.map((color, i) => (
                <label key={i}>
                  L{i + 1}
                  <input
                    type="color"
                    value={color}
                    onChange={(e) =>
                      setLevels(
                        levels.map((c, n) => (n === i ? e.target.value : c)),
                      )
                    }
                  />
                </label>
              ))}
            </div>
          </details>
        )}
        {admin && (
          <details>
            <summary>Timeline format</summary>
            <label>
              Frame rate{" "}
              <select value={rate} onChange={(e) => setRate(+e.target.value)}>
                {[12, 15, 24, 25, 30, 48, 50, 60].map((n) => (
                  <option key={n} value={n}>
                    {n} fps
                  </option>
                ))}
              </select>
            </label>
            <label>
              Resolution{" "}
              <select
                value={resolution}
                onChange={(e) => setResolution(e.target.value)}
              >
                {[
                  "source",
                  "1280x720",
                  "1920x1080",
                  "3840x2160",
                  "1080x1920",
                  "1080x1080",
                  "2048x858",
                ].map((s) => (
                  <option key={s} value={s}>
                    {s === "source" ? "Match source" : s.replace("x", " × ")}
                  </option>
                ))}
              </select>
            </label>
            <p>
              Applies across this project. Existing shots retain their duration
              in seconds.
            </p>
          </details>
        )}
        {admin && (
          <details>
            <summary>Edit shortcuts</summary>
            {Object.entries(shortcuts).map(([tool, key]) => (
              <label
                key={tool}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  textTransform: "capitalize",
                }}
              >
                {tool}
                <input
                  maxLength={1}
                  value={key}
                  aria-label={tool + " shortcut"}
                  style={{ width: 38 }}
                  onChange={(e) =>
                    setShortcuts({
                      ...shortcuts,
                      [tool]: e.target.value.toUpperCase(),
                    })
                  }
                />
              </label>
            ))}
          </details>
        )}
        {admin && (
          <details>
            <summary>Member access in this browser</summary>
            <p>
              These preview settings change the interface for local accounts.
              They do not secure shared files.
            </p>
            {directory
              .filter((p) => p.role === "Member")
              .map((person) => (
                <label
                  key={person.id}
                  style={{ display: "flex", justifyContent: "space-between" }}
                >
                  <input
                    aria-label={"Project display name for " + person.name}
                    value={names[person.id] ?? person.name}
                    onChange={(e) =>
                      setNames({ ...names, [person.id]: e.target.value })
                    }
                  />
                  <select
                    value={roles[person.id] || "member"}
                    onChange={(e) =>
                      setRoles({ ...roles, [person.id]: e.target.value })
                    }
                  >
                    <option value="member">Member</option>
                    <option value="view">View only</option>
                    <option value="read">Read feedback</option>
                    <option value="comment">View and comment</option>
                  </select>
                </label>
              ))}
          </details>
        )}
        {admin && (
          <details>
            <summary>Departments and feedback visibility</summary>
            <label>
              Member feedback view{" "}
              <select
                value={policy}
                onChange={(e) => setPolicy(e.target.value)}
              >
                <option value="open">Open team</option>
                <option value="direct">Only my conversations</option>
                <option value="supervisors">Also show supervisor notes</option>
              </select>
            </label>
            <p>
              Local display filters only. Restricted views hide other members’
              replies.
            </p>
            {departments.map((d, i) => (
              <div key={i} style={{ display: "flex", gap: 5, marginBlock: 5 }}>
                {(["name", "code", "color", "shortcut"] as const).map(
                  (field) => (
                    <input
                      key={field}
                      type={field === "color" ? "color" : "text"}
                      maxLength={
                        field === "shortcut" ? 1 : field === "code" ? 4 : 36
                      }
                      style={{
                        minWidth: 0,
                        width:
                          field === "name"
                            ? "45%"
                            : field === "color"
                              ? 42
                              : 55,
                      }}
                      value={d[field]}
                      title={field}
                      aria-label={d.name + " " + field}
                      onChange={(e) =>
                        setDepartments((old) =>
                          old.map((x, j) =>
                            j === i ? { ...x, [field]: e.target.value } : x,
                          ),
                        )
                      }
                    />
                  ),
                )}
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setDepartments([
                  ...departments,
                  { name: "", code: "", color: "#458997", shortcut: "" },
                ])
              }
            >
              + Department
            </button>
          </details>
        )}
        <div className="sf-stage-settings">
          {stages.map((s, index) => (
            <label key={s.id}>
              <input
                type="color"
                aria-label={`${s.label} color`}
                value={s.color}
                onChange={(e) =>
                  setStages((old) =>
                    old.map((x, i) =>
                      i === index ? { ...x, color: e.target.value } : x,
                    ),
                  )
                }
              />
              <input
                aria-label={`Stage ${index + 1} name`}
                value={s.label}
                maxLength={40}
                onChange={(e) =>
                  setStages((old) =>
                    old.map((x, i) =>
                      i === index ? { ...x, label: e.target.value } : x,
                    ),
                  )
                }
              />
            </label>
          ))}
        </div>
        <button
          className="sf-subtle-button"
          type="button"
          onClick={() =>
            setStages((old) => [
              ...old,
              {
                id: `stage-${crypto.randomUUID().slice(0, 8)}`,
                label: "New stage",
                color: "#64748b",
              },
            ])
          }
        >
          <Plus size={15} /> Add stage
        </button>
        {error && <p role="alert">{error}</p>}
        <footer>
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button className="sf-primary" type="submit">
            Save stages
          </button>
        </footer>
      </form>
    </dialog>
  );
}
