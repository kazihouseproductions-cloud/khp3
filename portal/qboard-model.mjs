// @ts-check
import { assignedTo, validSupervisor } from "./task-views.mjs";
import { sourceMessage } from "./message-task.mjs";
import { parentAllowed, routedPosts } from "./desk-data.mjs";

const personal = new Set([
  "boards",
  "markers",
  "rules",
  "saved",
  "messageSources",
  "favorites",
  "columns",
  "visibility",
  "imports",
  "filters",
  "dismissed",
]);
const perMember = new Set(["votes", "reactions"]);
export const simpleSettings = [
  "company",
  "teamColors",
  "columns",
  "visibility",
  "filters",
  "policy",
];
const idOf = (kind, key, actor) =>
  JSON.stringify([
    kind,
    key,
    personal.has(kind) || perMember.has(kind) ? actor : "",
  ]);
const find = (rows, id) => rows?.find((r) => r.id === id);
const matches = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const validKey = (k) =>
  typeof k === "string" &&
  k.length > 0 &&
  k.length <= 2048 &&
  !["__proto__", "prototype", "constructor"].includes(k);
const isLead = (d) => d.rights.includes("manage");
export const responsible = (t, p, user) =>
  assignedTo(t, user) || p?.helpers?.includes(user) || p?.stageOwner === user;
export function planningLead(d, t) {
  return isLead(d) || find(d.projects, t.project)?.managers?.includes(d.user);
}
export const projectOf = (d, kind, key, v) => {
  if (["plans", "scores", "ranges", "delegations"].includes(kind))
    return find(d.tasks, key)?.project;
  if (["tickets", "drafts", "markers", "costs", "credits"].includes(kind))
    return v?.project;
  if (kind === "routes") return v?.source;
  if (kind === "rates" || kind === "prices") return key.split("/")[0];
  if (["accessDraft", "limits"].includes(kind)) return key;
  if (kind === "reactions") return find(d.posts, key)?.project;
  if (kind === "votes")
    return find(d.files, key.slice(0, key.lastIndexOf("/")))?.project;
};
function allowed(d, row, write = false, old = undefined, db = {}) {
  const { kind, key, value: v, actor } = row;
  const own = actor === d.user;
  const lead = isLead(d);
  if (personal.has(kind))
    return (
      own && (kind !== "markers" || !v.project || find(d.projects, v.project))
    );
  if (kind === "company" || kind === "teamColors" || kind === "policy")
    return !write || lead;
  if (kind === "ratings")
    return (
      !!d.summaries[key] &&
      (lead || (d.directReports || []).includes(key)) &&
      (!write || key !== d.user)
    );
  if (kind === "reactions") return !!find(d.posts, key);
  const project = projectOf(d, kind, key, v);
  const p = find(d.projects, project);
  if (kind === "drafts" && !project)
    return (old?.creator || v.creator) === d.user;
  if (
    !p ||
    !p.participants.includes(d.user) ||
    (row.project && project !== row.project)
  )
    return false;
  const manages = lead || p.managers?.includes(d.user);
  const t = find(d.tasks, v?.task || key);
  switch (kind) {
    case "votes":
      return !!find(d.files, key.slice(0, key.lastIndexOf("/")))?.versions[
        Number(key.slice(key.lastIndexOf("/") + 1)) - 1
      ];
    case "drafts":
      return manages || (old?.creator || v.creator) === d.user;
    case "plans":
      return (
        !!t &&
        (!write ||
          manages ||
          t.owner === d.user ||
          old?.stageOwner === d.user ||
          old?.handoff === d.user)
      );
    case "tickets":
      return (
        t?.project === project &&
        (!write || manages || v.by === d.user || v.to === d.user)
      );
    case "delegations":
      return !!t && (!write || manages);
    case "ranges":
      return !!t && (!write || manages || t.owner === d.user);
    case "routes":
      return !!find(d.projects, v.destination) && (!write || manages);
    case "scores":
      return (
        !!t &&
        !!d.summaries[t.owner] &&
        (lead || d.directReports?.includes(t.owner))
      );
    case "rates":
    case "prices":
    case "accessDraft":
      return lead;
    case "limits":
    case "costs":
      return (
        lead ||
        (!write &&
          db?.["rows"]?.[idOf("accessDraft", project, "")]?.value?.includes(
            d.user,
          ))
      );
    case "credits":
      return (
        t?.project === project && (!write || manages || t.owner === d.user)
      );
    default:
      return false;
  }
}

export function workspaceView(db, d) {
  /** @type {Record<string,any>} */
  const visible = {};
  if (!d) return visible;
  for (const row of Object.values(db.rows || {})) {
    if (!allowed(d, row, false, undefined, db)) continue;
    const { kind, key, value, actor } = row;
    if (kind === "plans" && value.supervisor) {
      const task = find(d.tasks, key);
      if (
        !validSupervisor(
          d,
          find(d.projects, task.project),
          task.owner,
          value.supervisor,
        )
      ) {
        (visible.plans ??= {})[key] = { ...value, supervisor: undefined };
        continue;
      }
    }
    if (kind === "reactions") {
      const bucket = ((visible.reactionCounts ??= {})[key] ??= {});
      bucket[value] = (bucket[value] || 0) + 1;
    }
    if (kind === "votes") {
      const votes = (visible.voteCounts ??= {});
      votes[key] = (votes[key] || 0) + 1;
    }
    if (perMember.has(kind) && actor !== d.user) continue;
    if (simpleSettings.includes(kind)) visible[kind] = value;
    else (visible[kind] ??= {})[key] = value;
  }
  // A private draft can contain message text. Do not project it after the
  // viewer loses access to that conversation, even on their own device.
  for (const key of Object.keys(visible.messageSources || {})) {
    if (sourceMessage(d, visible, key, undefined)) continue;
    delete visible.messageSources[key];
    if (visible.drafts?.[key]?.privateMessage) delete visible.drafts[key];
  }
  if (visible.policy) {
    const visibility = isLead(d) ? {} : { ...visible.visibility };
    for (const [key, value] of Object.entries(visible.policy))
      if (value === false) visibility[key] = false;
    visible.visibility = visibility;
  }
  return visible;
}

function checkValue(kind, key, value, d, db, old) {
  if (kind === "plans") {
    const t = find(d.tasks, key),
      p = find(d.projects, t.project);
    if (value.supervisor && !validSupervisor(d, p, t.owner, value.supervisor))
      throw Error("Choose an eligible supervisor for this project.");
    if (
      !parentAllowed(
        d.tasks,
        (parent) => db.rows?.[idOf("plans", parent, "")]?.value,
        t,
        value.parent,
      )
    )
      throw Error("Choose a valid parent in this project.");
    if (
      ![...(value.helpers || []), value.handoff, value.stageOwner]
        .filter(Boolean)
        .every((k) => p.participants.includes(k))
    )
      throw Error("Choose current project participants.");
    if (
      !planningLead(d, t) &&
      t.owner !== d.user &&
      old?.stageOwner !== d.user &&
      (old?.handoff !== d.user ||
        !["Accepted", "Declined"].includes(value.decision) ||
        value.handoff)
    )
      throw Error("Only the recipient can decide this handoff.");
  }
  if (
    kind === "reactions" &&
    !["Like", "Love", "Celebrate", "Seen", "Done"].includes(value)
  )
    throw Error("Choose an available reaction.");
  if (
    kind === "accessDraft" &&
    !value.every((k) => find(d.projects, key)?.participants.includes(k))
  )
    throw Error("Choose a participant.");
  if (
    ["rates", "limits"].includes(kind) &&
    (!Number.isFinite(+value) || +value < 0)
  )
    throw Error("Use a nonnegative amount.");
  if (kind === "drafts" && !value.title?.trim())
    throw Error("A draft needs a title.");
  if (
    kind === "delegations" &&
    !find(d.projects, find(d.tasks, key).project)?.participants.includes(
      value.to,
    )
  )
    throw Error("Choose a reviewer on this project.");
  if (kind === "tickets") {
    if (old) {
      if (value.to !== old.to || old.to !== d.user || !value.decision)
        throw Error("Only the assigned reviewer may decide.");
      const expected = reviewDecision(
        d,
        old,
        value.status === "Approved",
        value.decision.note,
        db.rows?.[idOf("delegations", value.task, "")]?.value,
        value.decision.at,
      );
      if (!matches(expected, value))
        throw Error("Request changed. Review the latest decision.");
    } else if (
      value.by !== d.user ||
      value.status !== "Pending" ||
      value.to === d.user ||
      !value.reason.trim()
    )
      throw Error("Choose another reviewer and describe the request.");
  }
  if (
    kind === "tickets" &&
    !find(d.projects, value.project)?.participants.includes(value.to)
  )
    throw Error("Choose a current project member.");
}
const conflict = () =>
  Error(
    "This record changed in another view. Reopen it to review the latest version.",
  );
export function recordChanges(
  db,
  d,
  changes,
  label,
  expected = db,
  { permanent = false, token = crypto.randomUUID(), at = Date.now() } = {},
) {
  const rows = { ...db.rows },
    edits = [];
  for (const [kind, key, raw] of changes) {
    if (!validKey(key)) throw Error("Invalid record identifier.");
    const id = idOf(kind, key, d.user);
    const before = rows[id];
    if (!matches(before, expected.rows?.[id])) throw conflict();
    if (before && !allowed(d, before, false, undefined, db))
      throw Error("This record is no longer available.");
    let value = raw;
    if (kind === "drafts" && value)
      value = { ...value, creator: before?.value.creator || d.user };
    const remove = value == null || (perMember.has(kind) && !value);
    if (remove && !before) continue;
    const after = remove
      ? undefined
      : {
          kind,
          key,
          actor: d.user,
          at,
          value,
          token,
          project: projectOf(d, kind, key, value),
        };
    if (!allowed(d, after || before, true, before?.value, db))
      throw Error(
        "Only an allowed project member or manager can make this change.",
      );
    if (after) checkValue(kind, key, value, d, { ...db, rows }, before?.value);
    if (matches(before?.value, after?.value)) continue;
    edits.push({ id, before, after });
    if (after) rows[id] = after;
    else delete rows[id];
  }
  if (!edits.length) return db;
  const entry = { actor: d.user, at, label, token, edits };
  const keep = (h) =>
    !permanent ||
    !h.edits.some((e) => edits.some((change) => change.id === e.id));
  return {
    rows,
    history: [
      ...(db.history || []).filter(keep),
      ...(permanent ? [] : [entry]),
    ].slice(-80),
    redo: (db.redo || []).filter((h) => h.actor !== d.user && keep(h)),
  };
}

export function historyFor(db, d, redo = false) {
  if (!d) return [];
  return (db[redo ? "redo" : "history"] || [])
    .filter(
      (h) =>
        h.actor === d.user &&
        h.edits.every(
          (e) =>
            matches(db.rows?.[e.id], redo ? e.before : e.after) &&
            allowed(
              d,
              e.after || e.before,
              true,
              (e.after || e.before).value,
              db,
            ) &&
            (!e.before || allowed(d, e.before, false, undefined, db)),
        ),
    )
    .reverse();
}
export function reverseChange(db, d, redo = false, token = undefined) {
  const entry = historyFor(db, d, redo).find(
    (h) => !token || h.token === token,
  );
  if (!entry) throw conflict();
  const rows = { ...db.rows };
  for (const e of entry.edits) {
    const row = redo ? e.after : e.before;
    if (row) {
      checkValue(
        row.kind,
        row.key,
        row.value,
        d,
        { ...db, rows },
        rows[e.id]?.value,
      );
      rows[e.id] = row;
    } else delete rows[e.id];
  }
  const from = redo ? "redo" : "history",
    to = redo ? "history" : "redo";
  return {
    ...db,
    rows,
    [from]: db[from].filter((h) => h !== entry),
    [to]: [...(db[to] || []), entry].slice(-80),
  };
}

export function planUpdate(d, t, old, patch, at = Date.now()) {
  const data = { ...old, ...patch };
  const participants = find(d.projects, t?.project)?.participants;
  if (!participants?.includes(d.user))
    throw Error("You no longer have access to this project.");
  if (data.stageOwner && !participants.includes(data.stageOwner))
    delete data.stageOwner;
  if (data.handoff === old.handoff && !participants.includes(data.handoff))
    delete data.handoff;
  const people = [
    ...new Set(
      old.stageOwner ? [old.stageOwner] : [t.owner, ...(old.helpers || [])],
    ),
  ].filter((k) => participants.includes(k));
  data.helpers = [...new Set(data.helpers || [])].filter(
    (k) => k !== t.owner && participants.includes(k),
  );
  data.stage = String(data.stage || "").trim();
  const changed = data.stage !== (old.stage || "");
  const history = [...(old.history || [])];
  const credits = [...(old.credits || [])];
  const stamp = (record, who) => {
    const index = history.length;
    if (credits.some((c) => c.index === index)) return false;
    credits.push({
      index,
      stage: record.stage || "Unspecified",
      level: record.level || "Unspecified",
      people: who,
      seconds: Number(record.seconds || 0),
      hours: Number(record.hours || 0),
      cost: Number(record.cost || 0),
      at,
      by: d.user,
    });
    return true;
  };
  if (changed && old.stage) stamp(old, people);
  if (changed)
    history.push({
      at,
      from: old.stage || "",
      to: data.stage,
      by: d.user,
      people,
      seconds: +old.seconds || 0,
    });
  if (
    patch.credit &&
    !stamp(
      data,
      data.stageOwner ? [data.stageOwner] : [t.owner, ...data.helpers],
    )
  )
    throw Error("This stage already has an output record.");
  if (data.handoff && data.handoff !== old.handoff) {
    if (data.handoff === d.user)
      throw Error("Choose another member for this handoff.");
    data.requestedBy = d.user;
    data.requestedAt = at;
    data.decision = "";
  }
  delete data.credit;
  return { ...data, history, credits };
}
export function handoffDecision(d, t, old, accept, stage, at = Date.now()) {
  if (old.handoff !== d.user)
    throw Error("Only the handoff recipient can decide.");
  const decision = accept ? "Accepted" : "Declined";
  const outcome = {
    by: d.user,
    at,
    from: old.requestedBy,
    decision,
    stage: old.stage,
    next: stage,
  };
  const next = planUpdate(
    d,
    t,
    old,
    {
      ...(accept
        ? { stage: stage.trim() || old.stage, stageOwner: d.user }
        : {}),
      decision,
      handoff: "",
    },
    at,
  );
  return { ...next, handoffs: [...(old.handoffs || []), outcome] };
}
export function productionOutput(plan, person) {
  return (plan?.credits || [])
    .filter((c) => c.people.includes(person))
    .map((c) => ({
      ...c,
      seconds: c.seconds / c.people.length,
      hours: c.hours / c.people.length,
      cost: c.cost / c.people.length,
    }));
}
export function reviewDecision(
  d,
  ticket,
  accept,
  reason,
  delegation,
  at = Date.now(),
) {
  if (ticket.status !== "Pending")
    throw Error("This request is no longer pending.");
  if (ticket.to !== d.user || ticket.by === d.user)
    throw Error("Only the assigned reviewer may decide.");
  const task = find(d.tasks, ticket.task);
  if (!task || task.project !== ticket.project)
    throw Error("Task unavailable.");
  if (
    accept &&
    ticket.type === "Final approval" &&
    !planningLead(d, task) &&
    delegation?.to !== d.user
  )
    throw Error("A project lead must delegate final approval first.");
  if (!accept && !reason.trim())
    throw Error("Give a reason to return this work.");
  return {
    ...ticket,
    status: accept ? "Approved" : "Returned",
    decision: { by: d.user, at, note: reason.trim() },
  };
}

export function averageScore(rows) {
  const included = rows.map((r) => r.final).filter((x) => x != null);
  return included.length
    ? Math.round(included.reduce((n, v) => n + v, 0) / included.length) + "%"
    : "—";
}
export function budgetSnapshot(rows, before, rates, project, people) {
  const prices = { ...before };
  let amount = 0,
    pending = 0,
    unpriced = 0,
    labor = 0;
  for (const r of rows) {
    if (r.declined) continue;
    const work = ["Hours", "Days"].includes(r.kind);
    if (work && prices[r.id] == null) {
      const who = Object.keys(people).filter((k) => people[k].name === r.item);
      const rate =
        who.length === 1 && rates[project + "/" + who[0] + "/" + r.kind];
      if (
        rate == null ||
        rate === "" ||
        rate === false ||
        !Number.isFinite(+rate)
      ) {
        unpriced++;
        continue;
      }
      prices[r.id] = Number(rate);
    }
    const value = Math.round(r.qty * (work ? prices[r.id] : r.price) * 100);
    if (r.pending) pending += value;
    else {
      amount += value;
      if (work) labor += value;
    }
  }
  return {
    amount: amount / 100,
    pending: pending / 100,
    labor: labor / 100,
    unpriced,
    prices,
  };
}
export function routeMatches(d, rules, target) {
  if (!d.projects.some((p) => p.id === target)) return [];
  const allowed = rules.filter(
    (r) =>
      r.destination === target &&
      r.source !== target &&
      d.projects.some((p) => p.id === r.source),
  );
  return d.posts.filter((m) =>
    allowed.some(
      (r) =>
        m.project === r.source &&
        (!r.thread || r.thread === (m.parent || m.id)) &&
        (m.text || "").toLowerCase().includes(r.contains.trim().toLowerCase()),
    ),
  );
}

export function startAfterApproval(task, range, request) {
  return task &&
    range &&
    request &&
    request === range.request &&
    task.due === range.to &&
    (task.start || "") === range.fromStart &&
    range.start !== range.fromStart &&
    (!range.start || range.start <= task.due)
    ? { start: range.start }
    : null;
}

export function alertsFor(d, local, now = Date.now()) {
  const dhaka = new Date(now + 6 * 3600000).toISOString();
  const today = dhaka.slice(0, 10),
    time = dhaka.slice(11, 16);
  const tasks = new Map(
    d.tasks.filter((t) => find(d.projects, t.project)).map((t) => [t.id, t]),
  );
  const alerts = [];
  for (const m of Object.values(local.markers || {})) {
    if (
      !m.remind ||
      m.record?.dismissed ||
      (m.record?.due_at && Date.parse(m.record.due_at) > now) ||
      m.date !== today ||
      (m.time && m.time > time) ||
      (m.project && !find(d.projects, m.project))
    )
      continue;
    alerts.push({
      kind: "Reminder",
      id: JSON.stringify(["marker", m.id, m.date, m.time]),
      title: m.title,
      project: m.project,
      marker: m.id,
    });
  }
  for (const [key, plan] of Object.entries(local.plans || {})) {
    const t = tasks.get(key);
    if (plan.handoff === d.user && t)
      alerts.push({
        kind: "Handoff",
        id: plan.handoffTicket ? "handoff/"+plan.handoffTicket : JSON.stringify(["handoff", key, plan.requestedAt]),
        title: t.title,
        task: key,
        project: t.project,
      });
  }
  for (const r of Object.values(local.tickets || {})) {
    const t = tasks.get(r.task);
    if (
      t &&
      r.status !== "Pending" &&
      r.by === d.user &&
      r.project === t.project
    )
      alerts.push({
        kind: r.type + " · " + r.status,
        id: "decision/" + r.id,
        title: t.title,
        task: r.task,
        project: t.project,
        decision: true,
      });
    if (
      t &&
      r.status === "Pending" &&
      r.to === d.user &&
      r.project === t.project
    )
      alerts.push({
        kind: r.type,
        id: "request/" + r.id,
        title: t.title,
        project: t.project,
        task: r.task,
        ticket: r.id,
      });
  }
  const watches = Object.values(local.rules || {});
  if (watches.length) {
    const read = new Set(d.read);
    for (const m of routedPosts(d.posts, watches)) {
      if (m.author === d.user || read.has(m.id)) continue;
      alerts.push({
        kind: "Watching",
        id: "watch/" + m.id,
        post: m.parent || m.id,
        title: m.text || "Open message",
        project: m.project,
      });
    }
  }
  return alerts.filter((r) => !local.dismissed?.[r.id]);
}

export const planRequests = [
  "Edit description",
  "Add a teammate",
  "Change stage",
];
export function reviewChanges(d, local, ticket, accept, note, at = Date.now()) {
  const task = find(d.tasks, ticket.task);
  const project = find(d.projects, ticket.project);
  const result = reviewDecision(
    d,
    ticket,
    accept,
    note,
    local.delegations?.[ticket.task],
    at,
  );
  const changes = [["tickets", ticket.id, result]];
  if (!accept || !planRequests.includes(ticket.type)) return changes;
  if (!planningLead(d, task))
    throw Error("Only a project lead can apply this change.");
  const plan = local.plans?.[task.id] || {};
  const value = ticket.value?.trim();
  if (!value) throw Error("Missing proposed change.");
  let patch;
  if (ticket.type === "Change stage") {
    if (task.phase === project?.done) throw Error("This task is complete.");
    if ((plan.stage || "") !== ticket.previous || value === plan.stage)
      throw Error("The stage changed. Return this request for revision.");
    patch = { stage: value };
  } else if (ticket.type === "Edit description") {
    if ((plan.description ?? task.description ?? "") !== ticket.previous)
      throw Error("The description changed. Return this request for revision.");
    patch = { description: value };
  } else {
    if (
      !project?.participants.includes(value) ||
      task.owner === value ||
      plan.helpers?.includes(value)
    )
      throw Error("The team changed. Return this request for revision.");
    patch = { helpers: [...(plan.helpers || []), value] };
  }
  changes.push(["plans", task.id, planUpdate(d, task, plan, patch, at)]);
  return changes;
}
