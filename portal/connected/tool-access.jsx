import { useEffect, useState } from "react";
import { Btn, Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { useReview } from "./roles";

const presets = {
  Writer: ["writer/write", "writer/outline"],
  "Storyboard artist": [
    "writer/write",
    "writer/outline",
    "writer/coverage",
    "flow/story",
  ],
  Editor: ["flow/edit", "flow/upload", "flow/review", "flow/view"],
  Reviewer: ["writer/review", "flow/review", "flow/view"],
  Custom: [],
};
const tools = { writer: "Cutroom", flow: "SceneFlow" };
const flags = {
  create_module: "Create module",
  comment: "Comment",
  upload: "Upload",
  share: "Share",
  export: "Export",
};
const labels = {
  write: "Script",
  outline: "Scene cards",
  documents: "Resources",
  mood: "Moodboard",
  production: "Departments",
  departments: "Breakdown",
  story: "Storyboard and animatic",
  pictures: "Picture breakdown",
  coverage: "Script coverage",
};
function label(tab) {
  const [tool, name] = tab.split("/");
  return (
    tools[tool] +
    " · " +
    (tab === "flow/review"
      ? "Feedback"
      : labels[name] || name[0].toUpperCase() + name.slice(1))
  );
}
function Editor({ position, people, settings, submit, close, busy }) {
  const [preset, set] = useState(position?.preset || "Custom");
  const [grants, change] = useState(
    position ? position.grants : settings.direct,
  );
  const [tab, choose] = useState("");
  const edit = (g) => change(grants.map((r) => (r.tab === g.tab ? g : r)));
  function save(e) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    submit(
      position
        ? {
            kind: "position.save",
            name: fields.get("name"),
            position_id: position.id || null,
            preset,
            person_ids: fields.getAll("members"),
            grants,
          }
        : {
            kind: "tools.configure",
            setting: {
              target: "participant",
              person_id: settings.person_id,
              grants,
            },
          },
    );
  }
  return (
    <form className="stack" onSubmit={save}>
      <fieldset className="stack" disabled={busy}>
        <legend>{position ? "Position settings" : "Direct tab access"}</legend>
        {position && (
          <>
            <Field label="Position name">
              <input
                required
                maxLength={120}
                name="name"
                defaultValue={position.name}
              />
            </Field>
            <Field label="Position preset">
              <select
                value={preset}
                onChange={(e) => {
                  const k = e.target.value;
                  set(k);
                  if (k !== "Custom")
                    change(presets[k].map((tab) => ({ tab, level: "view" })));
                }}
              >
                {Object.keys(presets).map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </Field>
            <fieldset>
              <legend>Assigned people</legend>
              {people.map((p) => (
                <label className="connectedCheck" key={p.id}>
                  <input
                    type="checkbox"
                    name="members"
                    value={p.id}
                    defaultChecked={position.person_ids.includes(p.id)}
                  />
                  {p.display_name}
                </label>
              ))}
            </fieldset>
          </>
        )}
        <p>
          Unlisted tabs are off when a participant has explicit assignments.
          Removing all assignments restores default View.
        </p>
        {preset === "Custom" && (
          <div className="row wrap">
            <Field label="Add tab">
              <select
                aria-label="Add tab"
                value={tab}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">Select a tab</option>
                {settings.tabs
                  .filter((t) => !grants.some((g) => g.tab === t.tab))
                  .map((t) => (
                    <option key={t.tab} value={t.tab}>
                      {label(t.tab)}
                    </option>
                  ))}
              </select>
            </Field>
            <Btn
              disabled={!tab}
              onClick={() => {
                change([...grants, { tab, level: "view" }]);
                choose("");
              }}
            >
              Add tab setting
            </Btn>
          </div>
        )}
        {grants.map((g) => (
          <fieldset key={g.tab} className="stack">
            <legend>{label(g.tab)}</legend>
            <Field label={label(g.tab) + " level"}>
              <select
                aria-label={label(g.tab) + " level"}
                value={g.level}
                onChange={(e) => {
                  const level = e.target.value;
                  edit(
                    level === "off"
                      ? { tab: g.tab, level }
                      : level === "view"
                        ? { ...g, level, upload: false, create_module: false }
                        : { ...g, level },
                  );
                }}
              >
                <option value="off">Off</option>
                <option value="view">View</option>
                <option value="edit">Edit</option>
              </select>
            </Field>
            {Object.entries(flags).map(([flag, text]) => (
              <label key={flag} className="connectedCheck">
                <input
                  type="checkbox"
                  checked={!!g[flag]}
                  disabled={
                    g.level === "off" ||
                    (g.level !== "edit" &&
                      ["upload", "create_module"].includes(flag))
                  }
                  onChange={(e) => edit({ ...g, [flag]: e.target.checked })}
                />
                {text}
              </label>
            ))}
            {preset === "Custom" && (
              <Btn onClick={() => change(grants.filter((r) => r !== g))}>
                Remove tab setting
              </Btn>
            )}
          </fieldset>
        ))}
        <div className="row wrap">
          <button type="submit" disabled={!!position && !grants.length}>
            Review tab settings
          </button>
          <Btn onClick={close}>Cancel</Btn>
        </div>
      </fieldset>
    </form>
  );
}

function Settings({ settings, people, refresh, select, embedded }) {
  const [editing, edit] = useState(null);
  const { confirmation, propose, error, busy } = useReview(
    refresh,
    settings.policy_version,
  );
  const submit = (fields) =>
    propose({ ...fields, project_id: settings.project_id });
  if (confirmation) return confirmation;
  return (
    <div className="stack">
      {error && <p role="alert">{error}</p>}
      {editing ? (
        <Editor
          settings={settings}
          people={people}
          position={editing.position}
          submit={submit}
          close={() => edit(null)}
          busy={busy}
        />
      ) : (
        <>
          {settings.can_manage && (
            <>
              <Field label="Tool access for">
                <select
                  value={settings.person_id}
                  onChange={(e) => select(e.target.value)}
                >
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.display_name}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="row wrap">
                {!embedded && Object.entries(settings.switches).map(([tool, enabled]) => (
                  <Btn
                    key={tool}
                    disabled={busy}
                    onClick={() =>
                      submit({
                        kind: "tools.configure",
                        setting: { target: "switch", tool, enabled: !enabled },
                      })
                    }
                  >
                    {(enabled ? "Disable " : "Enable ") + tools[tool]}
                  </Btn>
                ))}
                <Btn onClick={() => edit({})}>Edit direct access</Btn>
                <Btn
                  onClick={() =>
                    edit({
                      position: {
                        name: "",
                        preset: "Custom",
                        person_ids: [],
                        grants: [],
                      },
                    })
                  }
                >
                  New position
                </Btn>
              </div>
              {settings.positions.map((p) => (
                <div key={p.id} className="row wrap">
                  <strong>{p.name}</strong>
                  <span>{p.person_ids.length} assigned</span>
                  <Btn onClick={() => edit({ position: p })}>Edit position</Btn>
                  <Btn
                    disabled={busy}
                    onClick={() =>
                      submit({ kind: "position.retire", position_id: p.id })
                    }
                  >
                    Retire position
                  </Btn>
                </div>
              ))}
            </>
          )}
          <h3>Effective tab access</h3>
          <div className="connectedList">
            {settings.tabs.map((t) => (
              <div key={t.tab}>
                <strong>{label(t.tab)}</strong>
                <span>
                  {[
                    t.level,
                    t.reason,
                    ...Object.keys(flags)
                      .filter((k) => t[k])
                      .map((k) => flags[k]),
                  ].join(" · ")}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function ToolAccess({ project, people, refresh, embedded }) {
  const { client } = usePortalSession();
  const [open, toggle] = useState(false),
    [person, select] = useState(""),
    [data, show] = useState(null),
    [error, warn] = useState("");
  useEffect(() => {
    const ac = new AbortController();
    if (!open) return;
    warn("");
    show(null);
    client
      .getTools(project.id, person ? { person_id: person } : {}, {
        signal: ac.signal,
      })
      .then((d) => {
        if (!ac.signal.aborted) show(d);
      })
      .catch((e) => {
        if (!ac.signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client, project.id, person, open]);
  return (
    <details onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>Creative tool access</summary>
      {error && <p role="alert">{error}</p>}
      {open && data && (
        <Settings
          key={data.person_id}
          embedded={embedded}
          settings={data}
          people={people}
          select={select}
          refresh={refresh}
        />
      )}
    </details>
  );
}
