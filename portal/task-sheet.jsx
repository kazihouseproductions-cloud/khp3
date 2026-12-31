// @ts-check
import { useState, useEffect, useRef } from "react";
import { Mic, ArrowLeft, ArrowRight, Settings2, Download } from "lucide-react";
import {
  use,
  id,
  manager,
  Btn,
  Empty,
  Field,
  Select,
  name,
  pathOf,
  pick,
  dates,
  matches,
  unique,
  useViewSetting,
  MemberLink,
  MemberNames,
} from "./shared";
import { ProjectLocation } from "./project-navigation";
import { TaskSymbol } from "./task-symbol";
import { MessageSource } from "./message-tools";
import { draftTaskFields } from "./message-task.mjs";
import { taskStatus } from "./task-status.mjs";
import { studioAssignments } from "./task-views.mjs";

import { immediate, isDone, unplanned } from "./space-shared";
import { taskRoute, deliveries } from "./task-work.mjs";
import { scoreRow } from "./dashboard";
import { day } from "./seed.mjs";
import {
  csv,
  download,
  stages,
  seconds,
  parentAllowed,
  taskTree,
  taskAction,
} from "./desk-data.mjs";
import { DeskUndo, Find, PersonFilter, phaseChange } from "./desk-local";

export function Dictate({ append }) {
  const { say } = use(),
    active = useRef(null),
    [listening, set] = useState(false);
  const Speech =
    window["SpeechRecognition"] || window["webkitSpeechRecognition"];
  useEffect(
    () => () => {
      const rec = active.current;
      if (rec) {
        rec.onresult = rec.onerror = rec.onend = null;
        rec.abort();
      }
    },
    [],
  );
  if (!Speech) return null;
  function start() {
    if (active.current) {
      active.current.stop();
      return;
    }
    const rec = new Speech();
    rec.onresult = (e) => append(e.results[0][0].transcript);
    rec.onerror = () =>
      say("Dictation unavailable. Check microphone access or type the task.");
    rec.onend = () => {
      set(false);
      active.current = null;
    };
    try {
      rec.start();
      active.current = rec;
      set(true);
    } catch {
      rec.onerror();
    }
  }
  return (
    <Btn icon={Mic} onClick={start} aria-pressed={listening}>
      {listening ? "Stop dictation" : "Dictate"}
    </Btn>
  );
}

export function UnassignedDrafts() {
  const {
    d,
    desk: { local, put, undo, batch },
    open,
    busy,
  } = use();
  /** @type {import("./desk-types").UnassignedDraft[]} */
  const drafts = Object.values(local.drafts || {}).filter(
    (draft) =>
      (!draft.project || pick(d.projects, draft.project)) &&
      !d.tasks.some((t) => t.requestKey === draft.id),
  );
  if (!drafts.length && undo?.label !== "discard draft") return null;
  return (
    <section aria-label="Unassigned drafts" className="stack">
      <div className="deskBar">
        <h2>Unassigned work</h2>
        {undo?.label === "discard draft" && <DeskUndo />}
      </div>
      {drafts.map((draft) => (
        <div key={draft.id} className="deskLine">
          <span className="draftLink locationRow">
            <button
              type="button"
              className="recordLink"
              aria-label={"Assign " + draft.title}
              disabled={busy || !d.projects.length}
              onClick={() =>
                open("New task", draftTaskFields(d, local, draft))
              }
            >
              <strong>{draft.title}</strong>
            </button>
            <small>
              {draft.project ? (
                <ProjectLocation project={draft.project} />
              ) : (
                "Choose a project"
              )}{" "}
              · {dates(draft.due)}
            </small>
          </span>
          <MessageSource requestKey={draft.id} project={draft.project} />
          <Btn
            label={"Discard " + draft.title}
            disabled={busy}
            onClick={() => local.messageSources?.[draft.id]
              ? batch([
                  ["drafts", draft.id, null],
                  ["messageSources", draft.id, null],
                ], "discard draft")
              : put("drafts", draft.id, null, "discard draft")}
          >
            Discard
          </Btn>
        </div>
      ))}
      {drafts.length > 0 && (
        <small>
          {d.projects.length
            ? "Select a title to assign it. Project drafts are visible to leads in this browser."
            : "You need access to a project to assign work."}
        </small>
      )}
    </section>
  );
}

export function Capture() {
  const { d, open, send, busy, show, say, desk } = use();
  const [project, choose] = useState(
      d.projects.find((p) => p.phases.length)?.id || "",
    ),
    [lines, write] = useState(""),
    [owner, assign] = useState(id),
    [grouped, group] = useState(false),
    [parent, setParent] = useState(null),
    [start, begin] = useState(""),
    [description, describe] = useState(""),
    [due, date] = useState("");
  const [saving, setSaving] = useState(false);
  const p = pick(d.projects, project);
  const rows = lines
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  const requests = useRef([]);
  const invalid = !!(start && due && start > due);
  const ready =
    rows.length &&
    !invalid &&
    p?.phases.length &&
    p.participants.includes(owner);
  async function saveDrafts() {
    const drafts = {};
    for (const title of rows) {
      const draftId = crypto.randomUUID();
      drafts[draftId] = {
        id: draftId,
        title,
        start,
        due,
        description,
        project,
      };
    }
    if (!(await desk.save({ drafts }, "unassigned drafts"))) return;
    show(null);
    say("Saved to unassigned work");
  }
  async function submit(e) {
    e.preventDefault();
    if (!ready || saving) return;
    setSaving(true);
    let revision = d.contentRev;
    let groupParent = parent;
    try {
      for (let i = 0; i < rows.length; i++) {
        const key = requests.current[0] || crypto.randomUUID();
        requests.current[0] = key;
        const data = await send(
          {
            op: "task",
            project,
            owner,
            title: rows[i],
            due,
            start,
            priority: "Normal",
            phase: p.phases[0],
            description,
            blocked: "",
            checks: [],
            requestKey: key,
          },
          null,
          null,
          key,
          undefined,
          revision,
        );
        if (!data) return;
        revision = data.contentRev;
        if (grouped && (rows.length > 1 || groupParent)) {
          const created = data.tasks.find((t) => t.requestKey === key);
          if (!created) {
            say("Check the saved task before continuing.");
            return;
          }
          if (!groupParent) {
            groupParent = created;
            setParent(created);
          } else {
            desk.put(
              "plans",
              created.id,
              { parent: groupParent.id },
              "parent link",
            );
          }
        }
        requests.current.shift();
        write(rows.slice(i + 1).join("\n"));
      }
      say(rows.length === 1 ? "Task created" : rows.length + " tasks created");
      show(null);
    } finally {
      setSaving(false);
    }
  }
  return (
    <form className="stack" onSubmit={submit}>
      <fieldset disabled={saving || busy} className="stack">
        {parent ? (
          <p>
            Adding tasks under {parent.title} in{" "}
            <ProjectLocation project={p?.id} />
          </p>
        ) : (
          <Field label="Project">
            <Select
              first="No project yet"
              options={d.projects.map((p) => [p.id, p.path])}
              value={project}
              onChange={(k) => {
                choose(k);
                assign(id);
              }}
            />
          </Field>
        )}
        <Field label="Task titles · one per line">
          <textarea
            required
            rows={6}
            value={lines}
            onChange={(e) => write(e.target.value)}
          />
        </Field>
        <div className="row">
          <Dictate
            append={(s) =>
              write((prev) => [prev, s].filter(Boolean).join("\n"))
            }
          />
          <small>Browser dictation may use an online speech service.</small>
        </div>
        {rows.length > 1 && !parent && !!p?.phases.length && (
          <label className="deskCheck">
            <input
              type="checkbox"
              checked={grouped}
              onChange={(e) => group(e.target.checked)}
            />
            Group under the first task
          </label>
        )}
        {manager && p && (
          <Field label="Assign to">
            <Select
              options={p.participants.map((u) => [u, name(u)])}
              value={owner}
              onChange={assign}
            />
          </Field>
        )}
        <div className="fields">
          <Field label="Start (optional)">
            <input
              type="date"
              value={start}
              onChange={(e) => begin(e.target.value)}
            />
          </Field>
          <Field label="Deadline (optional)">
            <input
              type="date"
              min={start || undefined}
              value={due}
              onChange={(e) => date(e.target.value)}
            />
          </Field>
        </div>
        <Field label="Description (optional)">
          <textarea
            rows={2}
            value={description}
            onChange={(e) => describe(e.target.value)}
          />
        </Field>
        {invalid && (
          <p role="alert">Start must be on or before the deadline.</p>
        )}
        {!p?.phases.length && (
          <p>
            Choose a project with a workflow to create shared tasks, or keep
            unassigned drafts in this browser.
          </p>
        )}
        <div className="row wrap">
          <button className="btn primary" disabled={!ready}>
            {saving
              ? "Creating…"
              : "Create " +
                rows.length +
                (rows.length === 1 ? " task" : " tasks")}
          </button>
          {!parent && (!grouped || rows.length < 2 || !p?.phases.length) && (
            <Btn disabled={!rows.length || invalid} onClick={saveDrafts}>
              Save unassigned
            </Btn>
          )}
          {rows.length === 1 && !parent && (
            <Btn
              disabled={!ready}
              onClick={() =>
                open("New task", {
                  title: rows[0],
                  owner,
                  project,
                  start,
                  date: due,
                  description,
                })
              }
            >
              Add details
            </Btn>
          )}
        </div>
      </fieldset>
    </form>
  );
}

import {
  planningLead,
  planUpdate,
  responsible,
  planRequests,
} from "./qboard-model.mjs";
import { StageDecision, Delegation } from "./qboard-flow";
export function PlanTask() {
  const {
    d,
    modal,
    desk: { local, batch, pending },
    show,
    open,
  } = use();
  const t = pick(d.tasks, modal.task),
    p = pick(d.projects, t.project);
  const plans = local.plans || {},
    old = plans[t.id] || {};
  const [draft, set] = useState(old),
    [error, fail] = useState("");
  const patch = (fields) => set({ ...draft, ...fields });
  const allowed = planningLead(d, t) || t.owner === id || old.stageOwner === id;
  const delegate = local.delegations?.[t.id]?.to || "";
  const [reviewer, selectReviewer] = useState(delegate);
  const [initial] = useState(() => JSON.stringify([old, delegate]));
  const stale = initial !== JSON.stringify([old, delegate]);
  const tree = taskTree(d.tasks, plans, d.projects);
  const children = tree.children.get(t.id) || [];
  const fields = {
    hours: "Hours",
    cost: "Cost (BDT)",
    seconds: "Footage (seconds or m:ss)",
    progress: "Progress (%)",
  };
  async function save(e) {
    e.preventDefault();
    if (stale) return fail("This plan changed. Reopen it before saving.");
    if (!allowed || !parentAllowed(d.tasks, plans, t, draft.parent))
      return fail("Choose another parent in this project.");
    try {
      const record = {
        ...draft,
        seconds:
          draft.seconds !== "" && draft.seconds != null
            ? seconds(draft.seconds)
            : "",
        helpers: (draft.helpers || []).filter(
          (k) => p.participants.includes(k) && k !== t.owner,
        ),
      };
      const updated = planUpdate(d, t, old, record);
      const changes = [["plans", t.id, updated]];
      if (delegate !== reviewer && planningLead(d, t))
        changes.push([
          "delegations",
          t.id,
          reviewer ? { to: reviewer, by: id, at: Date.now() } : null,
        ]);
      if (await batch(changes, "production plan")) show(null);
    } catch (err) {
      fail(err.message);
    }
  }
  return (
    <form className="stack qbPlan" onSubmit={save}>
      <h3>
        <TaskSymbol task={t} small />
        {t.title}
      </h3>
      <p>Task owner · <MemberLink u={t.owner} /></p>
      <StageDecision task={t} plan={old} />
      {stale && (
        <p role="alert">Plan changed. Reopen to see the new version.</p>
      )}
      <fieldset disabled={!allowed || pending || stale} className="stack">
        <Field label="Parent task">
          <Select
            first="No parent"
            options={d.tasks
              .filter(
                (x) =>
                  x.project === t.project &&
                  parentAllowed(d.tasks, plans, t, x.id),
              )
              .map((x) => [x.id, x.title])}
            value={draft.parent}
            onChange={(parent) => patch({ parent })}
          />
        </Field>
        <details>
          <summary>
            Additional contributors · {draft.helpers?.length || 0}
          </summary>
          {p.participants
            .filter((k) => k !== t.owner)
            .map((k) => (
              <label className="deskCheck" key={k}>
                <input
                  type="checkbox"
                  checked={!!draft.helpers?.includes(k)}
                  onChange={(e) =>
                    patch({
                      helpers: e.target.checked
                        ? [...(draft.helpers || []), k]
                        : draft.helpers.filter((u) => u !== k),
                    })
                  }
                />
                {name(k)}
              </label>
            ))}
        </details>
        <div className="fields">
          <Field label="Production type">
            <Select
              first="General"
              options={[...Object.keys(stages), "Custom"]}
              value={draft.type}
              onChange={(type) => patch({ type, stage: "" })}
            />
          </Field>
          <Field label="Stage">
            <input
              list="stageNames"
              maxLength={50}
              value={draft.stage || ""}
              onChange={(e) => patch({ stage: e.target.value })}
            />
            <datalist id="stageNames">
              {unique([
                ...(stages[draft.type] || Object.values(stages).flat()),
                ...d.tasks
                  .filter((task) => task.project === t.project)
                  .map((task) => plans[task.id]?.stage)
                  .filter(Boolean),
              ]).map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </Field>
          <Field label="Stage color">
            <input
              type="color"
              value={draft.color || "#675978"}
              onChange={(e) => patch({ color: e.target.value })}
            />
          </Field>
          <Field label="Level">
            <Select
              first="Unspecified"
              options={["L1", "L2", "L3", "L4"]}
              value={draft.level}
              onChange={(level) => patch({ level })}
            />
          </Field>
          {Object.entries(fields).map(([key, label]) => (
            <label key={key} className="field">
              <span>{label}</span>
              <input
                type={key === "seconds" ? "text" : "number"}
                min="0"
                max={key === "progress" ? 100 : undefined}
                step="any"
                placeholder="Automatic"
                value={draft[key] ?? ""}
                onChange={(e) => patch({ [key]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <small>
          Leave totals blank to use child tasks or checklist progress.
        </small>
        <label className="deskCheck">
          <input
            type="checkbox"
            checked={!!draft.credit}
            onChange={(e) => patch({ credit: e.target.checked })}
          />
          Record output for this stage
        </label>
        <div className="fields">
          <Delegation task={t} selected={reviewer} set={selectReviewer} />
          <Field label="Hand off to">
            <Select
              label="Hand off to"
              first="No handoff"
              value={draft.handoff}
              options={p.participants
                .filter((k) => k !== id)
                .map((k) => [k, name(k)])}
              onChange={(handoff) => patch({ handoff })}
            />
          </Field>
        </div>
        {old.decision && !old.handoff && (
          <small>Last handoff · {old.decision}</small>
        )}
        {old.stageOwner && <small>Stage owner · <MemberLink u={old.stageOwner} /></small>}
      </fieldset>
      {(old.history?.length || old.handoffs?.length || old.credits?.length) >
        0 && (
        <details>
          <summary>Stage history and credits</summary>
          {(old.history || []).map((r, i) => (
            <p key={i}>
              {dates(r.at)} · <MemberLink u={r.by} /> · {r.from || "Start"} →{" "}
              {r.to || "No stage"}
            </p>
          ))}
          {(old.handoffs || []).map((r, i) => (
            <p key={i}>
              {dates(r.at)} · <MemberLink u={r.by} /> · {r.decision}
            </p>
          ))}
          {(old.credits || []).map((c) => (
            <p key={c.index}>
              {dates(c.at)} · {c.stage} · <MemberNames ids={c.people} /> ·{" "}
              {c.seconds} s · {c.hours} h
            </p>
          ))}
        </details>
      )}
      {allowed && (
        <Btn
          onClick={() =>
            open("New task", {
              project: t.project,
              parentTask: t.id,
              owner: manager ? t.owner : id,
            })
          }
        >
          Create subtask
        </Btn>
      )}
      {children.map((child) => (
        <Btn
          key={child.id}
          onClick={() => open("Task details", { task: child.id })}
        >
          {child.title}
        </Btn>
      ))}
      <Btn
        onClick={() =>
          open("Request a change", {
            task: t.id,
            recipient: draft.handoff,
            stage: draft.stage,
          })
        }
      >
        Request a change or review
      </Btn>
      {allowed && (
        <div className="qbSave">
          {error && <p role="alert">{error}</p>}
          <button className="btn primary" disabled={pending || stale}>
            Save plan
          </button>
        </div>
      )}
    </form>
  );
}

export function ChangeRequest() {
  const { d, modal, desk, show, say } = use();
  const t = pick(d.tasks, modal.task),
    p = pick(d.projects, t.project);
  const delegate = desk.local.delegations?.[t.id]?.to;
  const [kind, type] = useState("Review"),
    [reason, write] = useState(""),
    [recipient, choose] = useState(
      modal.recipient ||
        (t.studioSupervisor ?? desk.local.plans?.[t.id]?.supervisor) ||
        delegate ||
        d.spaces["p:" + p.id]?.settings.supervisor ||
        "",
    );
  const plan = desk.local.plans?.[t.id] || {};
  const [teammate, select] = useState("");
  const structured = planRequests.includes(kind);
  const previous =
    kind === "Change stage"
      ? plan.stage || ""
      : kind === "Edit description"
        ? (plan.description ?? t.description ?? "")
        : "";
  const members = p.participants.filter(
    (k) =>
      k !== id &&
      (!structured || p.managers?.includes(k)) &&
      (kind !== "Final approval" || k === delegate || p.managers?.includes(k)),
  );
  const people = p.participants.filter(
    (k) => k !== t.owner && !plan.helpers?.includes(k),
  );
  const value = kind === "Add a teammate" ? teammate : reason.trim();
  const blocked =
    !value ||
    (structured && value === previous) ||
    (kind === "Add a teammate" && !people.includes(value));
  const review = members.includes(recipient) ? recipient : members[0];
  async function submit(e) {
    e.preventDefault();
    if (!review || blocked) return;
    const request = {
      id: crypto.randomUUID(),
      task: t.id,
      project: t.project,
      type: kind,
      by: id,
      to: review,
      at: Date.now(),
      status: "Pending",
      reason: kind === "Add a teammate" ? name(teammate) : reason.trim(),
      ...(structured ? { value, previous } : {}),
    };
    if (
      await desk.put("tickets", request.id, request, "review request", true)
    ) {
      show(null);
      say(
        d.deployed
          ? "Saved locally. Contact the reviewer through the task discussion."
          : "Request added to " + name(review) + "’s QBoard queue",
      );
    }
  }
  return (
    <form className="stack" onSubmit={submit}>
      <h3>
        <TaskSymbol task={t} small />
        {t.title}
      </h3>
      <Field label="Request">
        <Select
          label="Request"
          options={[...planRequests, "Task change", "Review", "Final approval"]}
          value={kind}
          onChange={(key) => {
            type(key);
            write(
              key === "Edit description"
                ? (plan.description ?? t.description ?? "")
                : "",
            );
            select("");
          }}
        />
      </Field>
      <Field label="Reviewer">
        <Select
          label="Reviewer"
          options={members.map((k) => [k, name(k)])}
          value={review}
          onChange={choose}
        />
      </Field>
      {!review && (
        <p role="alert">
          {structured
            ? "No other project lead is available."
            : "Choose an eligible reviewer or delegate."}
        </p>
      )}
      {kind === "Add a teammate" ? (
        <Field label="Teammate">
          <Select
            label="Teammate"
            options={people.map((k) => [k, name(k)])}
            value={teammate}
            first="Choose a participant"
            onChange={select}
          />
        </Field>
      ) : kind === "Change stage" ? (
        <Field label="Proposed stage">
          <input
            required
            maxLength={50}
            value={reason}
            onChange={(e) => write(e.target.value)}
          />
        </Field>
      ) : (
        <Field
          label={
            kind === "Edit description" ? "Proposed description" : "Details"
          }
        >
          <textarea
            required
            maxLength={2000}
            value={reason}
            onChange={(e) => write(e.target.value)}
          />
        </Field>
      )}
      <small>
        {d.deployed
          ? "This account stores requests locally. Use the task discussion to notify the reviewer."
          : "Visible to project members in this browser. Use the task discussion for a Portal message."}
      </small>
      <button
        className="btn primary"
        disabled={!review || desk.pending || blocked}
      >
        Send request
      </button>
    </form>
  );
}

const columns = [
  "Owner",
  "Project",
  "Phase",
  "Deadline",
  "Priority",
  "Department",
  "Team",
  "Start",
  "Hours",
  "Stage",
  "Level",
  "Seconds",
  "Cost",
  "Progress",
  "Type",
  "Parent",
  "Notes",
  "Messages",
  "Review",
  "Contributors",
  "Supervisor",
  "Delivered",
  "Score",
  "Created by",
];
const defaults = columns.slice(0, 5).concat(["Stage", "Progress"]);
export function TaskSheet() {
  const ctx = use(),
    {
      d,
      tab,
      go,
      desk: { local, save },
      open,
      busy,
    } = ctx;
  const plans = local.plans || {},
    cols = local.columns || defaults;
  const saved = local.filters || {};
  const savedProject = pick(d.projects, saved.project)?.id || "";
  const [{ query, project, person, phase, scope, sort, reverse }, set] =
    useViewSetting("deskSheet", {
      query: "",
      project: savedProject,
      person:
        tab === "Overview"
          ? saved.person === ""
            ? ""
            : d.projects.some((p) => p.participants.includes(saved.person))
              ? saved.person
              : id
          : tab,
      phase: d.projects.some(
        (p) =>
          (!savedProject || p.id === savedProject) &&
          p.phases.includes(saved.phase),
      )
        ? saved.phase
        : "",
      scope: saved.scope || "All",
      sort: saved.sort || "Deadline",
      reverse: !!saved.reverse,
    });
  const patch = (fields) => set((prev) => ({ ...prev, ...fields }));
  const [config, configure] = useState(false);
  const comments = new Map();
  const scores = new Map(
    d.tasks
      .filter((t) => d.summaries[t.owner] && isDone(d, t))
      .map((t) => [t.id, scoreRow(t, local.scores?.[t.id]).final]),
  );
  for (const m of d.posts)
    if (m.taskId) comments.set(m.taskId, (comments.get(m.taskId) || 0) + 1);
  const { totals } = taskTree(d.tasks, plans, d.projects);
  function assignedPeople(t) {
    const plan = plans[t.id] || {};
    const participants = pick(d.projects, t.project).participants;
    return {
      supervisor: (t.studioSupervisor ?? plan.supervisor) || d.spaces["p:" + t.project]?.settings.supervisor,
      contributors: unique([...(plan.helpers || []), ...(t.studioAssignees || [])])
        .filter((k) => participants.includes(k) && k !== t.owner),
    };
  }
  function values(t) {
    const plan = plans[t.id] || {},
      sum = totals.get(t.id);
    const submitted = deliveries(t).at(-1)?.at;
    const {supervisor,contributors} = assignedPeople(t);
    return {
      Task: t.title,
      Owner: name(t.owner),
      Project: pathOf(d, t.project),
      Phase: t.phase,
      Deadline: t.due,
      Priority: t.priority,
      Department: t.department,
      Team: pick(d.spaces["p:" + t.project]?.groups || [], t.group)?.name,
      Start: t.start,
      Hours: sum.hours,
      Stage: plan.stage,
      Level: plan.level,
      Seconds: sum.seconds,
      Cost: sum.cost,
      Progress: sum.progress,
      Type: plan.type,
      Parent: pick(d.tasks, plan.parent)?.title,
      Notes: plan.description ?? t.description,
      Messages: comments.get(t.id) || 0,
      Review: t.review,
      Contributors: contributors.map(name).join(", "),
      Supervisor: supervisor ? name(supervisor) : "",
      Delivered: submitted ? day(submitted) : "",
      Score: scores.get(t.id),
      "Created by":
        t.history?.at(-1)?.text === "Created task"
          ? name(t.history.at(-1).by)
          : "",
    };
  }
  const visible = d.tasks
    .filter(
      (t) =>
        (!project || t.project === project) &&
        (!person || responsible(t, plans[t.id], person)) &&
        (!phase || t.phase === phase) &&
        (scope === "All" ||
          (scope === "To plan"
            ? unplanned(d, t)
            : scope === "Immediate"
              ? immediate(d, t)
              : scope === "Open"
                ? !isDone(d, t)
                : isDone(d, t))),
    )
    .map((t) => ({ t, v: values(t) }))
    .filter(({ v }) => matches(Object.values(v).join(" "), query));
  const priority = ["Urgent", "High", "Normal", "Low"];
  visible.sort((a, b) => {
    const x = a.v[sort],
      y = b.v[sort];
    const order =
      sort === "Priority"
        ? priority.indexOf(x) - priority.indexOf(y)
        : String(x ?? "").localeCompare(String(y ?? ""), "en", {
            numeric: true,
          });
    return (reverse ? -1 : 1) * order;
  });
  const changeCols = (next) => save({ columns: next }, "sheet columns");
  function move(k, delta) {
    const copy = [...cols],
      from = copy.indexOf(k);
    copy.splice(from, 1);
    copy.splice(from + delta, 0, k);
    changeCols(copy);
  }
  const fields = ["Task", ...cols];
  return (
    <>
      <div className="deskBar">
        <Find
          label="Find tasks"
          value={query}
          set={(query) => patch({ query })}
        />
        <Select
          label="Sheet project"
          first="All projects"
          value={project}
          options={d.projects.map((p) => [p.id, p.path])}
          onChange={(project) => patch({ project, phase: "" })}
        />
        <PersonFilter
          value={person}
          values={d.projects.flatMap((p) => p.participants)}
          set={(person) => patch({ person })}
        />
        <Select
          label="Sheet scope"
          value={scope}
          options={["All", "Immediate", "Open", "To plan", "Completed"]}
          onChange={(scope) => patch({ scope })}
        />
        <Select
          label="Sheet phase"
          value={phase}
          first="All phases"
          options={unique(
            d.projects
              .filter((p) => !project || p.id === project)
              .flatMap((p) => p.phases),
          )}
          onChange={(phase) => patch({ phase })}
        />
        <Btn
          onClick={() =>
            patch({
              query: "",
              person: "",
              scope: "All",
              phase: "",
              project: "",
            })
          }
        >
          Reset
        </Btn>
      </div>
      <div className="deskBar">
        <span role="status">
          {visible.length} of {d.tasks.length} tasks
        </span>
        <Btn
          aria-pressed={person === id}
          onClick={() => patch({ person: person === id ? "" : id })}
        >
          Mine
        </Btn>
        <DeskUndo />
        <Btn
          icon={Settings2}
          aria-expanded={config}
          onClick={() => configure(!config)}
        >
          Columns
        </Btn>
        <Btn
          icon={Download}
          disabled={!visible.length}
          onClick={() =>
            download(
              csv([fields, ...visible.map(({ v }) => fields.map((k) => v[k]))]),
              "task-sheet.csv",
            )
          }
        >
          Export
        </Btn>
      </div>
      {config && (
        <section className="deskOptions">
          {[...cols, ...columns.filter((k) => !cols.includes(k))].map((k) => (
            <div className="row" key={k}>
              <label className="deskCheck">
                <input
                  type="checkbox"
                  checked={cols.includes(k)}
                  onChange={(e) =>
                    changeCols(
                      e.target.checked
                        ? [...cols, k]
                        : cols.filter((c) => c !== k),
                    )
                  }
                />
                {k}
              </label>
              {cols.includes(k) && (
                <>
                  <Btn
                    className="ghost"
                    label={"Move " + k + " left"}
                    icon={ArrowLeft}
                    disabled={!cols.indexOf(k)}
                    onClick={() => move(k, -1)}
                  />
                  <Btn
                    className="ghost"
                    label={"Move " + k + " right"}
                    icon={ArrowRight}
                    disabled={cols.indexOf(k) === cols.length - 1}
                    onClick={() => move(k, 1)}
                  />
                </>
              )}
            </div>
          ))}
          <Btn onClick={() => changeCols(defaults)}>Default columns</Btn>
          <Btn
            onClick={() =>
              save(
                { filters: { project, person, phase, scope, sort, reverse } },
                "sheet filters",
              )
            }
          >
            Save filters and sort
          </Btn>
          {local.filters && (
            <Btn onClick={() => save({ filters: null }, "clear saved filters")}>
              Forget filters
            </Btn>
          )}
        </section>
      )}
      {visible.length ? (
        <div
          className="deskScroll"
          tabIndex={0}
          aria-label="Scrollable task sheet"
        >
          <table className="deskTable">
            <thead>
              <tr>
                {fields.map((k) => (
                  <th
                    key={k}
                    aria-sort={
                      sort === k
                        ? reverse
                          ? "descending"
                          : "ascending"
                        : "none"
                    }
                  >
                    <button
                      onClick={() =>
                        patch({ sort: k, reverse: sort === k && !reverse })
                      }
                    >
                      {k}
                      {sort === k ? (reverse ? " ↓" : " ↑") : ""}
                    </button>
                  </th>
                ))}
                <th>Planning</th>
              </tr>
            </thead>
            <tbody>
              {visible.map(({ t, v }) => {
                const edit = manager || t.owner === id;
                return (
                  <tr key={t.id}>
                    {fields.map((k) => (
                      <td key={k}>
                        {k === "Task" ? (
                          <>
                            <button
                              className="sheetTask"
                              aria-label={t.title}
                              onClick={() => go(...taskRoute(t))}
                              aria-description={
                                v.Parent
                                  ? "Subtask of " + v.Parent
                                  : taskStatus(
                                      t,
                                      pick(d.projects, t.project)?.done,
                                      day(),
                                    )
                              }
                              title={
                                v.Parent ? "Subtask of " + v.Parent : undefined
                              }
                            >
                              <TaskSymbol task={t} small />
                              <span>
                                {v.Parent && <span aria-hidden="true">↳ </span>}
                                {t.title}
                              </span>
                            </button>
                            {plans[t.id]?.handoff && <small>Handoff · <MemberLink u={plans[t.id].handoff} /></small>}
                          </>
                        ) : k === "Project" ? (
                          <ProjectLocation project={t.project} />
                        ) : k === "Phase" && edit ? (
                          <select
                            aria-label={"Phase for " + t.title}
                            value={t.phase}
                            disabled={busy}
                            onChange={(e) =>
                              phaseChange(ctx, t, e.target.value)
                            }
                          >
                            {pick(d.projects, t.project).phases.map((s) => (
                              <option key={s}>{s}</option>
                            ))}
                          </select>
                        ) : k === "Owner" && manager ? (
                          <select
                            aria-label={"Owner of " + t.title}
                            value={t.owner}
                            disabled={busy}
                            onChange={(e) => {
                              const owner = e.target.value,
                                group = pick(
                                  d.spaces["p:" + t.project]?.groups || [],
                                  t.group,
                                );
                              if (group && !group.members.includes(owner))
                                return open("Edit task", { task: t.id });
                              const studio = Array.isArray(t.studioAssignees) || t.studioSupervisor !== undefined;
                              ctx.send(
                                taskAction(t, {
                                  owner,
                                  ...(studio && studioAssignments(
                                    pick(d.projects, t.project),
                                    owner,
                                    (t.studioAssignees || []).filter((k) => k !== t.owner),
                                    t.studioSupervisor,
                                  )),
                                }),
                                "Owner updated",
                              );
                            }}
                          >
                            {!t.owner && <option value="">Unassigned</option>}
                            {pick(d.projects, t.project).participants.map(
                              (u) => (
                                <option key={u} value={u}>
                                  {name(u)}
                                </option>
                              ),
                            )}
                          </select>
                        ) : k === "Deadline" &&
                          edit &&
                          !isDone(d, t) &&
                          t.review !== "Approved" ? (
                          <button
                            onClick={() => open("Reschedule", { task: t.id })}
                          >
                            {dates(t.due)}
                          </button>
                        ) : k === "Stage" ? (
                          <span
                            className="deskStage"
                            style={{ borderColor: plans[t.id]?.color }}
                          >
                            {v.Stage || "—"}
                          </span>
                        ) : k === "Progress" ? (
                          v.Progress + "%"
                        ) : k === "Owner" ? (
                          <MemberLink u={t.owner} />
                        ) : k === "Contributors" && v[k] ? (
                          <MemberNames ids={assignedPeople(t).contributors} />
                        ) : k === "Supervisor" && v[k] ? (
                          <MemberLink u={assignedPeople(t).supervisor} />
                        ) : k === "Created by" && v[k] ? (
                          <MemberLink u={t.history.at(-1).by} />
                        ) : v[k] || v[k] === 0 ? (
                          String(v[k])
                        ) : (
                          "—"
                        )}
                      </td>
                    ))}
                    <td>
                      <Btn
                        onClick={() => open("Production plan", { task: t.id })}
                      >
                        Plan
                      </Btn>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>No tasks match these filters</Empty>
      )}
    </>
  );
}
