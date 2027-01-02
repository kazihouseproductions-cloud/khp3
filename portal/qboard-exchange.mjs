// @ts-check
import { validSupervisor } from "./task-views.mjs";
import { validDay } from "./task-work.mjs";
import { parentAllowed } from "./desk-data.mjs";
// Only copy fields the receiving view understands. No credentials, payroll or authority.
const label = (s, limit = 200) =>
  typeof s === "string" ? s.trim().slice(0, limit) : "";
const keyOf = (s) => {
  const key = label(s, 400);
  if (
    !key ||
    key !== s ||
    ["__proto__", "constructor", "prototype"].includes(key)
  )
    throw Error("Invalid record ID.");
  return key;
};
const textNumber = (value, limit = 1e9) => {
  if (value == null || value === "") return "";
  if (
    !["number", "string"].includes(typeof value) ||
    !Number.isFinite(+value) ||
    +value < 0 ||
    +value > limit
  )
    throw Error("Invalid estimate.");
  return +value;
};
function projectFor(d, project) {
  const p = d.projects.find((p) => p.id === project);
  if (!p) throw Error("Select an accessible project.");
  if (!d.rights.includes("manage") && !p.managers?.includes(d.user))
    throw Error("A manager or project lead must transfer project plans.");
  return p;
}
function cleanPlan(d, plan, p, owner) {
  const allowed = (people) => [
    ...new Set(
      (Array.isArray(people) ? people : []).filter((k) =>
        p.participants.includes(k),
      ),
    ),
  ];
  const result = {
    ...(plan.description ? { description: label(plan.description, 2000) } : {}),
    ...(validSupervisor(d, p, owner, plan.supervisor)
      ? { supervisor: plan.supervisor }
      : {}),
    parent: label(plan.parent, 400),
    type: label(plan.type, 50),
    stage: label(plan.stage, 50),
    level: label(plan.level, 32),
    color: /^#[0-9a-f]{6}$/i.test(plan.color) ? plan.color : "#675978",
    helpers: allowed(plan.helpers).filter((k) => k !== owner),
    progress: textNumber(plan.progress, 100),
    hours: textNumber(plan.hours),
    cost: textNumber(plan.cost),
    seconds: textNumber(plan.seconds),
    history: [],
    credits: [],
  };
  if (Array.isArray(plan.history))
    result.history = plan.history
      .slice(0, 500)
      .map((r) => ({
        at: textNumber(r.at, 8640000000000000),
        by: allowed([r.by])[0] || "",
        from: label(r.from, 50),
        to: label(r.to, 50),
        seconds: textNumber(r.seconds) || 0,
        people: allowed(r.people),
      }))
      .filter((r) => r.at);
  if (Array.isArray(plan.credits))
    result.credits = plan.credits
      .slice(0, 501)
      .map((r) => ({
        at: textNumber(r.at, 8640000000000000),
        by: allowed([r.by])[0] || "",
        stage: label(r.stage, 50),
        level: label(r.level, 32),
        index: textNumber(r.index, 500),
        seconds: textNumber(r.seconds) || 0,
        hours: textNumber(r.hours) || 0,
        cost: textNumber(r.cost) || 0,
        people: allowed(r.people),
      }))
      .filter((r) => r.at && r.people.length);
  return result;
}
export function projectPackage(d, local, project) {
  const p = projectFor(d, project);
  const tasks = d.tasks
    .filter((t) => t.project === project && local.plans?.[t.id])
    .map((t) => ({
      id: t.id,
      title: t.title,
      plan: cleanPlan(d, local.plans[t.id], p, t.owner),
    }));
  return { format: "qboard-plans-1", project, tasks };
}
export function personalPackage(d, local) {
  return {
    format: "qboard-personal-1",
    user: d.user,
    boards: structuredClone(Object.values(local.boards || {})),
    markers: Object.values(local.markers || {}).filter(
      (m) => !m.project || d.projects.some((p) => p.id === m.project),
    ),
    saved: d.posts.filter((m) => local.saved?.[m.id]).map((m) => m.id),
    rules: Object.values(local.rules || {}).filter(
      (r) => !r.source.startsWith("dm:"),
    ),
    favorites: Object.keys(local.favorites || {}).filter(
      (k) => local.favorites[k],
    ),
  };
}
function boardCopy(board) {
  const id = keyOf(board.id);
  if (
    !Array.isArray(board.cards) ||
    !Array.isArray(board.edges) ||
    board.cards.length > 2000 ||
    board.edges.length > 10000
  )
    throw Error("Invalid board size.");
  const kinds = [
    "Task",
    "Project",
    "Artwork",
    "Module",
    "Division",
    "Person",
    "Note",
    "Date",
    "Folder",
  ];
  const cards = board.cards.map((c) => {
    if (!kinds.includes(c.kind)) throw Error("Unknown card type.");
    return {
      id: keyOf(c.id),
      title: label(c.title, 1000),
      source: label(c.source, 400),
      kind: c.kind,
      parent: label(c.parent, 400),
      date: validDay(c.date) ? c.date : "",
      x: textNumber(c.x, 1000) || 0,
      y: textNumber(c.y, 1800) || 0,
    };
  });
  const byId = new Map(cards.map((c) => [c.id, c]));
  if (byId.size !== cards.length) throw Error("Duplicate card.");
  for (const card of cards) {
    const seen = new Set([card.id]);
    let parent = card.parent;
    while (parent) {
      const folder = byId.get(parent);
      if (seen.has(parent) || folder?.kind !== "Folder")
        throw Error("Invalid board folder or cycle.");
      seen.add(parent);
      parent = folder.parent;
    }
  }
  const edges = board.edges.map((e) => {
    if (
      !Array.isArray(e) ||
      e.length !== 2 ||
      !e.every((k) => byId.has(k)) ||
      e[0] === e[1]
    )
      throw Error("Invalid board connection.");
    return [...e];
  });
  return {
    id,
    title: label(board.title, 80) || "Personal board",
    ...(board.folder ? {folder:label(board.folder,120)} : {}),
    cards,
    edges,
  };
}
export function reviewPackage(d, local, file, project) {
  const changes = [],
    skipped = [],
    labels = [];
  const received = new Set();
  function add(kind, key, value, title) {
    const index = JSON.stringify([kind, key]);
    if (received.has(index))
      throw Error("Duplicate record identifier in the import.");
    received.add(index);
    if (Object.hasOwn(local[kind] || {}, key)) {
      skipped.push(title + " · already saved");
      return;
    }
    changes.push([kind, key, value]);
    labels.push(title);
  }
  if (file?.format === "qboard-personal-1") {
    if (file.user !== d.user)
      throw Error("This backup belongs to another account.");
    for (const row of file.boards || []) {
      const board = boardCopy(row);
      add("boards", board.id, board, board.title);
    }
    for (const m of file.markers || []) {
      if (
        !validDay(m.date) ||
        !label(m.title) ||
        (m.project && !d.projects.some((p) => p.id === m.project))
      ) {
        skipped.push("Unavailable marker");
        continue;
      }
      add(
        "markers",
        keyOf(m.id),
        {
          id: m.id,
          title: label(m.title, 100),
          date: m.date,
          calendar: label(m.calendar, 60) || "Personal",
          project: label(m.project),
          remind: m.remind === true,
          ...(m.zone ? {zone:label(m.zone,80)}:{}),
          ...(Number.isInteger(m.minutes)?{minutes:m.minutes}:{}),
          time: /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(m.time) ? m.time : "",
        },
        m.title,
      );
    }
    const channels = new Set([
      ...d.projects.map((p) => p.id),
      ...(d.teams || []).map((t) => "team:" + t.id),
      ...d.posts.map((m) => m.project),
    ]);
    for (const k of file.saved || [])
      if (d.posts.some((m) => m.id === k))
        add("saved", keyOf(k), true, "Saved message");
    for (const k of file.favorites || [])
      if (channels.has(k))
        add("favorites", keyOf(k), true, "Favorite conversation");
    for (const r of file.rules || [])
      if (channels.has(r.source) && !r.source.startsWith("dm:"))
        add(
          "rules",
          keyOf(r.id),
          {
            id: r.id,
            source: r.source,
            thread: label(r.thread),
            contains: label(r.contains, 80),
            destination: channels.has(r.destination) ? r.destination : "",
          },
          "Alert",
        );
    return { changes, labels, skipped };
  }
  const p = projectFor(d, project);
  if (file?.format && file.format !== "qboard-plans-1")
    throw Error("Choose a project plan or personal export.");
  if (file?.format && file.project !== project)
    throw Error("The export belongs to a different project.");
  if (!Array.isArray(file?.tasks) || file.tasks.length > 3000)
    throw Error("Expected a JSON object with up to 3,000 tasks.");
  const scope = d.tasks.filter((t) => t.project === project),
    byId = new Map(),
    seen = new Set(),
    duplicates = new Set();
  const hits = new Set();
  for (const row of file.tasks) {
    const key = keyOf(row.id);
    if (seen.has(key)) throw Error("Duplicate source task ID.");
    seen.add(key);
    const exact = scope.find((t) => t.id === key);
    const matches = exact
      ? [exact]
      : scope.filter(
          (t) =>
            t.title.trim().toLowerCase() ===
            label(row.title, 500).toLowerCase(),
        );
    if (matches.length === 1) {
      byId.set(key, matches[0]);
      if (hits.has(matches[0].id)) duplicates.add(matches[0].id);
      hits.add(matches[0].id);
    } else if (matches.length > 1) duplicates.add(key);
  }
  const temp = { ...local.plans };
  const person = (name) => {
    if (p.participants.includes(name)) return name;
    const matches = p.participants.filter(
      (k) => name && d.people[k]?.name === name,
    );
    return matches.length === 1 ? matches[0] : undefined;
  };
  for (const row of file.tasks) {
    const title = label(row.title, 500),
      t = byId.get(row.id);
    if (!title || duplicates.has(t?.id || row.id)) {
      skipped.push((title || "Untitled") + " · ambiguous");
      continue;
    }
    const history = (Array.isArray(row.stageHistory) ? row.stageHistory : [])
      .map((r) => ({
        from: r.from,
        to: r.to,
        seconds: r.seconds,
        by: person(r.by),
        at: Date.parse(r.time) || 0,
        people: (Array.isArray(r.people) ? r.people : []).map(person),
      }))
      .filter((r) => r.at);
    const plan = file.format
      ? row.plan
      : {
          ...row,
          type: row.type || row.stageMode,
          cost: row.cost ?? row.cost59,
          helpers: [
            row.owner,
            ...(Array.isArray(row.assignees) ? row.assignees : []),
          ]
            .map(person)
            .filter(Boolean),
          history,
          credits: history
            .map((h, index) => ({
              ...h,
              index,
              stage: h.from,
              level: row.level,
            }))
            .filter((c) => c.stage && c.people.length),
        };
    if (!t) {
      const key = "qboard-import/" + JSON.stringify([project, row.id]);
      if (d.tasks.some((x) => x.requestKey === key)) {
        skipped.push(title + " · previously assigned");
        continue;
      }
      const next = cleanPlan(d, plan, p, "");
      if (next.parent) {
        const parent =
          byId.get(next.parent)?.id ||
          scope.find((t) => t.id === next.parent)?.id;
        if (!parent) {
          skipped.push(title + " · import its parent first");
          continue;
        }
        next.parent = parent;
      }
      add(
        "drafts",
        key,
        {
          id: key,
          project,
          title,
          description: label(row.description || row.caption, 2000),
          start: validDay(row.start) ? row.start : "",
          due: validDay(row.due) ? row.due : "",
          plan: next,
        },
        title + " · unassigned",
      );
      continue;
    }
    if (temp[t.id]) {
      skipped.push(title + " · existing plan kept");
      continue;
    }
    const next = cleanPlan(d, plan, p, t.owner);
    if (next.parent) {
      const parent =
        byId.get(next.parent)?.id ||
        (scope.some((t) => t.id === next.parent) ? next.parent : "");
      if (!parent || !parentAllowed(scope, temp, t, parent)) {
        skipped.push(title + " · invalid parent");
        continue;
      }
      next.parent = parent;
    }
    temp[t.id] = next;
    add("plans", t.id, next, t.title + " · plan");
  }
  return { changes, labels, skipped };
}

export function previousPackage(d, stored, project) {
  return project
    ? projectPackage(d, stored, project)
    : personalPackage(d, stored);
}

export function assignmentChanges(d, draft, task) {
  const changes = [["drafts", draft.id, null]];
  if (!draft.plan) return changes;
  if (draft.project !== task.project || task.requestKey !== draft.id)
    throw Error("Check the assigned project before using this plan.");
  const p = projectFor(d, task.project);
  const plan = cleanPlan(d, draft.plan, p, task.owner);
  if (
    plan.parent &&
    !d.tasks.some((t) => t.project === p.id && t.id === plan.parent)
  )
    plan.parent = "";
  changes.push(["plans", task.id, plan]);
  return changes;
}
