// @ts-check
import { useState, useRef, useEffect, useMemo } from "react";
import { Undo2, Redo2, X } from "lucide-react";
import {
  use,
  id,
  manager,
  Btn,
  Field,
  Select,
  name,
  pick,
  unique,
} from "./shared";
import {
  recordChanges,
  workspaceView,
  historyFor,
  reverseChange,
  simpleSettings,
} from "./qboard-model.mjs";
import { assignmentChanges } from "./qboard-exchange.mjs";
import { openWorkspace } from "./qboard-store.mjs";

export function useDesk(say, d) {
  const [database, display] = useState(null),
    [problem, warn] = useState("");
  const [native, remember] = useState(null),
    [pending, waiting] = useState(false);
  const current = useRef({}),
    store = useRef(null),
    tail = useRef(Promise.resolve()),
    latest = useRef(d);
  latest.current = d;
  const ns = d
    ? "khp/qboard/v2/" + (d.deployed ? "protected/" + id : "preview")
    : "";
  function publish(db) {
    current.current = db;
    display(db);
  }
  useEffect(() => {
    if (!ns) return;
    let live = true,
      connection,
      loaded = false;
    const refresh = async () => {
      if (!live || !connection) return;
      const last = tail.current;
      await last;
      try {
        const fresh = await connection.transact();
        if (live && last === tail.current) {
          publish(fresh);
          loaded = true;
        }
      } catch {
        if (live) {
          if (!loaded) {
            connection.close();
            connection = store.current = null;
            publish({});
            warn("Workspace unavailable. Changes will only last until reload.");
          } else
            warn("Could not refresh the workspace. Reload before editing.");
        }
      }
    };
    openWorkspace(ns, refresh)
      .then((c) => {
        if (!live) return c.close();
        store.current = connection = c;
        refresh();
      })
      .catch(() => {
        if (live) {
          warn(
            "Browser storage unavailable. Workspace edits will only last until reload.",
          );
          publish({});
        }
      });
    window.addEventListener("focus", refresh);
    return () => {
      live = false;
      window.removeEventListener("focus", refresh);
      tail.current.finally(() => connection?.close());
      store.current = null;
    };
  }, [ns]);
  useEffect(() => {
    if (!pending) return;
    const prevent = (e) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [pending]);
  const local = useMemo(() => workspaceView(database || {}, d), [database, d]);
  function commit(build) {
    let proposed;
    try {
      proposed = build(current.current);
    } catch (err) {
      say(err.message);
      return Promise.resolve(false);
    }
    publish(proposed);
    remember(null);
    const storage = store.current;
    if (!storage) return Promise.resolve(true);
    waiting(true);
    const job = tail.current.then(async () => {
      try {
        const result = await storage.transact(build);
        if (tail.current === job && storage === store.current) {
          publish(result);
          warn("");
        }
        return true;
      } catch (err) {
        warn("Workspace change was not saved. " + err.message);
        say(err.message);
        try {
          const fresh = await storage.transact();
          if (storage === store.current && tail.current === job) publish(fresh);
        } catch {
          warn("Workspace unavailable. Reload before editing.");
        }
        return false;
      } finally {
        if (tail.current === job) waiting(false);
      }
    });
    tail.current = job;
    return job;
  }
  function batch(changes, label = "workspace change", permanent = false) {
    const expected = current.current,
      actor = latest.current,
      opts = { at: Date.now(), token: crypto.randomUUID(), permanent };
    return commit((db) =>
      recordChanges(db, actor, changes, label, expected, opts),
    );
  }
  function put(
    kind,
    key,
    value,
    label = "workspace change",
    permanent = false,
  ) {
    return batch([[kind, key, value]], label, permanent);
  }
  function save(patch, label = "display preferences") {
    return batch(
      Object.entries(patch).flatMap(([kind, value]) =>
        simpleSettings.includes(kind)
          ? [[kind, "setting", value]]
          : Object.entries(value).map(([key, v]) => [kind, key, v]),
      ),
      label,
    );
  }
  const history = useMemo(() => historyFor(database || {}, d), [database, d]),
    forward = useMemo(() => historyFor(database || {}, d, true), [database, d]);
  function reverse(token, redo = false) {
    const actor = latest.current;
    return commit((db) => reverseChange(db, actor, redo, token));
  }
  const undo =
    native ||
    (history.length
      ? { label: history[0].label, revert: () => reverse(history[0].token) }
      : null);
  const redo = forward.length
    ? { label: forward[0].label, revert: () => reverse(forward[0].token, true) }
    : null;
  useEffect(() => {
    function keys(e) {
      if (
        e.defaultPrevented ||
        e.altKey ||
        (!e.ctrlKey && !e.metaKey) ||
        e.repeat ||
        e.key.toLowerCase() !== "z"
      )
        return;
      const item = e.shiftKey ? redo : undo;
      if (
        !item ||
        e.target.closest?.("input,textarea,select,[contenteditable]") ||
        document.querySelector("dialog[open],.khEditor,main[aria-busy=true]")
      )
        return;
      e.preventDefault();
      item.revert();
    }
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, [undo, redo]);
  return {
    local,
    save,
    put,
    batch,
    undo,
    redo,
    remember,
    history,
    reverse,
    acceptProjection: (next) => {
      if (next?.user === id && next.rev >= latest.current.rev)
        latest.current = next;
    },
    ready: database !== null,
    problem,
    pending,
    consumeDraft: (key, task, patch = {}) => {
      const draft = local.drafts?.[key];
      if (!draft) return;
      try {
        const changes = assignmentChanges(latest.current, draft, task);
        if (Object.keys(patch).length) {
          const plan = changes.find(([kind]) => kind === "plans");
          if (plan) Object.assign(plan[2], patch);
          else changes.push(["plans", task.id, patch]);
        }
        return batch(changes, "assigned", true);
      } catch (err) {
        say(err.message);
      }
    },
  };
}
export function DeskUndo() {
  const {
    desk: { undo, redo },
    busy,
  } = use();
  return (
    <>
      {undo && (
        <Btn
          icon={Undo2}
          label={"Undo " + undo.label}
          disabled={busy}
          onClick={undo.revert}
        >
          Undo
        </Btn>
      )}
      {redo && (
        <Btn
          icon={Redo2}
          label={"Redo " + redo.label}
          disabled={busy}
          onClick={redo.revert}
        />
      )}
    </>
  );
}

export function Find({ label, value, set }) {
  return (
    <div className="deskFind">
      <input
        type="search"
        placeholder={label}
        aria-label={label}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
      {value && (
        <Btn
          icon={X}
          label={"Clear " + label.toLowerCase()}
          className="ghost"
          onClick={(e) => {
            e.currentTarget.previousElementSibling.focus();
            set("");
          }}
        />
      )}
    </div>
  );
}

export function PersonFilter({
  values,
  value,
  set,
  label = "Filter by person",
  first = "All people",
}) {
  return (
    <Select
      label={label}
      first={first}
      options={unique(values.filter(Boolean))
        .map((k) => [k, name(k)])
        .sort((a, b) => a[1].localeCompare(b[1]))}
      value={value}
      onChange={set}
    />
  );
}

export function DeskPreferences() {
  const {
    d,
    desk: { local, save },
    show,
  } = use();
  const [label, set] = useState(local.company || ""),
    [colors, change] = useState(local.teamColors || {}),
    [visibility, visible] = useState(
      (manager ? local.policy : local.visibility) || {},
    );
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        save(
          manager
            ? { company: label.trim(), teamColors: colors, policy: visibility }
            : { visibility },
          "workspace preferences",
        );
        show(null);
      }}
    >
      <p>
        Managers set the studio name and department colors for this browser.
      </p>
      <fieldset disabled={!manager} className="stack">
        <Field label="Studio name">
          <input
            value={label}
            onChange={(e) => set(e.target.value)}
            maxLength={60}
            placeholder="KHP PORTAL"
          />
        </Field>
        {d.teams.map((t) => (
          <label className="between" key={t.id}>
            {t.name}
            <input
              type="color"
              value={colors[t.id] || "#675978"}
              onChange={(e) => change({ ...colors, [t.id]: e.target.value })}
            />
          </label>
        ))}
      </fieldset>
      {Object.keys(d.summaries).length > 1 && (
        <fieldset className="stack">
          <legend>{manager ? "Workspace views" : "My views"}</legend>
          {[
            ["team", "Team comparisons"],
            ["people", "Team schedules and performance"],
            ["projects", "Project output"],
          ].map(([k, title]) => (
            <label key={k} className="deskCheck">
              <input
                type="checkbox"
                disabled={!manager && local.policy?.[k] === false}
                checked={
                  visibility[k] !== false &&
                  (manager || local.policy?.[k] !== false)
                }
                onChange={(e) =>
                  visible({ ...visibility, [k]: e.target.checked })
                }
              />
              {title}
            </label>
          ))}
        </fieldset>
      )}
      <div className="row">
        <button className="btn primary">Apply</button>
        <Btn
          onClick={() => {
            set("");
            change({});
            visible({});
          }}
        >
          Reset
        </Btn>
      </div>
    </form>
  );
}

export function phaseChange({ d, send, desk, say }, t, phase) {
  const p = pick(d.projects, t.project);
  if (!p?.phases.includes(phase) || t.phase === phase) return;
  return send(
    { op: "move", project: t.project, task: t.id, phase },
    "Phase updated",
  ).then((result) => {
    if (!result) return;
    if (phase === p.done || (process.env.KHP_AUTH && t.phase===p.done)) {
      desk.remember(null);
      return;
    }
    if (process.env.KHP_AUTH) {
      const saved=pick(result.tasks,t.id);
      if (saved?.phase===phase) desk.remember({
        label:"phase change", version:saved.record.version,
        before:{op:"move",task:t.id,phase:t.phase},
        after:{op:"move",task:t.id,phase},
      });
      return;
    }
    desk.remember({
      label: "phase change",
      revert: async () => {
        const restored = await send(
          { op: "move", project: t.project, task: t.id, phase: t.phase },
          "Phase restored",
          null,
          crypto.randomUUID(),
          undefined,
          result.contentRev,
        );
        if (restored) desk.remember(null);
        else say("Could not undo. Reopen the task to check the latest phase.");
      },
    });
  });
}
