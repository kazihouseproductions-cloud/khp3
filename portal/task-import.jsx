// @ts-check
import { useState, useRef } from "react";
import {
  use,
  id,
  manager,
  Btn,
  Empty,
  Field,
  Select,
  name,
  pick,
} from "./shared";
import { readTasks, writeTasks, cutroomKey } from "./cutroom-file.mjs";
import { taskAction, download } from "./desk-data.mjs";

export function TaskImport() {
  const {
    d,
    send,
    busy,
    desk: { local, put },
    say,
  } = use();
  const [project, select] = useState(d.projects[0]?.id),
    [source, set] = useState(null),
    [error, fail] = useState(""),
    [working, wait] = useState(false);
  const [selected, choose] = useState([]),
    [updates, enable] = useState(false);
  const requests = useRef(new Map());
  const p = pick(d.projects, project);
  const scope = JSON.stringify([
    project,
    source?.documentId || "conversationTasks",
  ]);
  const mapping = local.imports?.[scope] || {};
  const linked = (row) =>
    d.tasks.find(
      (t) =>
        t.project === project &&
        (t.requestKey === cutroomKey(project, row, source?.documentId) ||
          (Object.hasOwn(mapping, row.key) && t.id === mapping[row.key])),
    );
  const owner = (row) =>
    manager ? p.participants.find((k) => name(k) === row.owner) || id : id;
  async function load(file) {
    set(null);
    fail("");
    choose([]);
    requests.current.clear();
    enable(false);
    if (!file) return;
    if (file.size > 96 * 1024 * 1024)
      return fail("Choose a project smaller than 96 MB.");
    wait(true);
    try {
      const text = await file.text(),
        read = readTasks(text);
      set({ ...read, text, filename: file.name });
    } catch {
      fail(
        "Could not read this Cutroom project. Choose an exported .cutroom file.",
      );
    } finally {
      wait(false);
    }
  }
  async function apply() {
    wait(true);
    fail("");
    let rev = d.contentRev,
      links = { ...mapping },
      count = 0;
    try {
      for (const r of source.tasks.filter((r) => selected.includes(r.key))) {
        const old = linked(r);
        if (old && (!updates || (!manager && old.owner !== id))) continue;
        const patch = {
          title: r.title,
          due:
            old?.due && (!r.due || r.due > old.due || !manager)
              ? old.due
              : r.due,
          owner: owner(r),
          phase: r.done
            ? p.done
            : old && old.phase !== p.done
              ? old.phase
              : p.phases.find((x) => x !== p.done) || p.phases[0],
        };
        const key =
          requests.current.get(r.key) ||
          (old
            ? crypto.randomUUID()
            : cutroomKey(project, r, source.documentId));
        requests.current.set(r.key, key);
        const action = old
          ? taskAction(old, {
              ...patch,
              group: patch.owner === old.owner ? old.group : "",
            })
          : {
              op: "task",
              project,
              requestKey: key,
              priority: "Normal",
              start: "",
              description: "",
              blocked: "",
              checks: [],
              ...patch,
            };
        const data = await send(action, null, null, key, undefined, rev);
        if (!data)
          return fail(
            "Import stopped at " +
              r.title +
              ". Completed rows are linked. Check Portal before retrying.",
          );
        rev = data.contentRev;
        const target = old || data.tasks.find((x) => x.requestKey === key);
        if (!target) return fail("Reload and check the new assignment.");
        requests.current.delete(r.key);
        links[r.key] = target.id;
        await put("imports", scope, { ...links }, "Cutroom links", true);
        choose((prev) => prev.filter((k) => k !== r.key));
        count++;
      }
      say(count + " assignments saved");
    } finally {
      wait(false);
    }
  }
  function exportCopy() {
    const rows = source.tasks.flatMap((row) => {
      const t = linked(row);
      return t
        ? [
            {
              key: row.key,
              title: t.title,
              owner: name(t.owner),
              due: t.due,
              done: t.phase === p.done,
            },
          ]
        : [];
    });
    try {
      download(
        writeTasks(source.text, rows),
        source.filename.replace(/\.cutroom$/i, "") + "-updated.cutroom",
        "application/octet-stream",
      );
    } catch {
      fail("Could not write the updated project copy.");
    }
  }
  const canSelect = (r) =>
    !linked(r) || (updates && (manager || linked(r).owner === id));
  if (!p) return <Empty>Choose an accessible project first</Empty>;
  return (
    <fieldset className="stack" disabled={busy || working}>
      <Field label="Destination">
        <Select
          options={d.projects.map((x) => [x.id, x.path])}
          value={project}
          onChange={(k) => {
            select(k);
            choose([]);
            requests.current.clear();
          }}
        />
      </Field>
      <Field label="Cutroom project">
        <input
          type="file"
          accept=".cutroom"
          onChange={(e) => load(e.target.files[0])}
        />
      </Field>
      {working && <progress aria-label="Processing file" />}
      {error && <p role="alert">{error}</p>}
      {source && (
        <>
          <h3>{source.title}</h3>
          <p>
            Selected rows save to Portal. Unmatched assignees default to you.
            Matching uses the conversation task ID within this project. Check
            linked rows before applying updates. Later deadlines use the task
            extension workflow.
          </p>
          {source.tasks.some(linked) && (
            <label className="deskCheck">
              <input
                type="checkbox"
                checked={updates}
                onChange={(e) => {
                  enable(e.target.checked);
                  choose([]);
                }}
              />
              Allow updates to linked titles, owners, phases and deadlines
            </label>
          )}
          <div className="row">
            <Btn
              onClick={() =>
                choose(source.tasks.filter(canSelect).map((r) => r.key))
              }
            >
              Select eligible
            </Btn>
            <Btn onClick={() => choose([])}>Clear</Btn>
          </div>
          {!source.tasks.length && <Empty>No conversation tasks found</Empty>}
          {source.tasks.map((r) => (
            <label key={r.key} className="deskCheck">
              <input
                type="checkbox"
                disabled={!canSelect(r)}
                checked={selected.includes(r.key)}
                onChange={(e) =>
                  choose(
                    e.target.checked
                      ? [...selected, r.key]
                      : selected.filter((k) => k !== r.key),
                  )
                }
              />
              <span>
                {r.title}
                <small>
                  {name(owner(r))} · {r.due || "Unscheduled"} ·{" "}
                  {r.done ? "Complete" : "Open"}
                  {linked(r) ? " · Linked to " + linked(r).title : ""}
                  {linked(r)?.due &&
                  r.due !== linked(r).due &&
                  (!r.due || r.due > linked(r).due || !manager)
                    ? " · Keeps existing deadline"
                    : ""}
                </small>
              </span>
            </label>
          ))}
          <div className="row wrap">
            <Btn
              className="primary"
              disabled={!selected.length || !p.phases.length}
              onClick={apply}
            >
              Import selected ({selected.length})
            </Btn>
            <Btn disabled={!source.tasks.some(linked)} onClick={exportCopy}>
              Download updated copy
            </Btn>
          </div>
        </>
      )}
    </fieldset>
  );
}
