import { day } from "./business-date.mjs";
import { deliveries } from "./task-work.mjs";
import { active, getOrg, reportsOf } from "./organization.mjs";

// Delivery timing only. No attendance, finance or personnel decisions affect it.
export function results(d, tasks) {
  const done = new Map(d.projects.map((p) => [p.id, p.done]));
  const scored = tasks
    .filter((t) => done.has(t.project) && done.get(t.project) === t.phase)
    .flatMap((t) => {
      const attempts = deliveries(t).filter((r) => r.at && (r.due || t.due));
      if (!attempts.length) return [];
      const values = attempts.map((r) => {
        const diff =
          (Date.parse(day(r.at)) - Date.parse(r.due || t.due)) / 86400000;
        return Math.max(0, diff < 0 ? 110 : 100 - 10 * diff);
      });
      return [
        {
          id: t.id,
          title: t.title,
          date: day(attempts.at(-1).at),
          score: Math.round(values.reduce((s, x) => s + x, 0) / values.length),
        },
      ];
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  return {
    scored,
    average: scored.length
      ? Math.round(scored.reduce((s, x) => s + x.score, 0) / scored.length) +
        "%"
      : "—",
  };
}

export function attendanceSummary(events, now) {
  const list = events.filter((e) => !e.issue).sort((a, b) => a.at - b.at);
  let open = null;
  const byDate = new Map();
  const today = day(now);
  const start = day(now - 29 * 86400000);
  for (const e of list) {
    if (e.dir === "IN") open = e;
    else if (open && open.source === e.source && e.at >= open.at) {
      const date = day(open.at);
      if (date >= start && date <= today)
        byDate.set(date, (byDate.get(date) || 0) + e.at - open.at);
      open = null;
    }
  }
  const last = list.at(-1);
  return {
    last: last?.at,
    mode: last?.source === "WFH" ? "WFH" : last ? "Studio" : null,
    state: open
      ? now - open.at > 16 * 3600000
        ? "Missing check-out"
        : "On shift"
      : last && day(last.at) === today
        ? "Checked out"
        : "Off shift",
    days: byDate.size,
    minutes: Math.floor(
      [...byDate.values()].reduce((n, m) => n + m, 0) / 60000,
    ),
  };
}

export function staffView(d, u, teams, projects, tasks, now = Date.now()) {
  const org = getOrg(d),
    admin = org.people[u].roleId === "admin";
  const allowed = new Set([u, ...reportsOf(org, u)]);
  for (const t of teams)
    if (t.leads.includes(u)) t.members.forEach((k) => allowed.add(k));
  if (admin) for (const k of Object.keys(org.people)) allowed.add(k);
  const summaries = {};
  const shifts = new Map();
  for (const e of d.events)
    if (allowed.has(e.user)) {
      if (!shifts.has(e.user)) shifts.set(e.user, []);
      shifts.get(e.user).push(e);
    }
  for (const k of allowed) {
    if (!active(org, k)) continue;
    const { average, scored } = results(
      { projects },
      tasks.filter((t) => t.owner === k),
    );
    const shift =
      org.people[k].mode === "Remote"
        ? null
        : attendanceSummary(shifts.get(k) || [], now);
    summaries[k] = { shift, average, count: scored.length };
  }
  return {
    summaries,
    personal: {
      email: org.people[u].email || "",
      bio: org.people[u].bio || "",
    },
  };
}

export function editSelf(d, u, a, now) {
  const org = (d.organization ??= structuredClone(getOrg(d)));
  const p = org.people[u];
  if (!active(org, u) || a.version !== org.version)
    throw Error("Your profile changed. Reload and try again.");
  const name =
    typeof a.name === "string" ? a.name.trim().replace(/\s+/g, " ") : "";
  const bio = typeof a.bio === "string" ? a.bio.trim() : "";
  if (
    !name ||
    name.length > 80 ||
    /[\x00-\x1F@]/.test(name) ||
    bio.length > 220
  )
    throw Error(
      "Use a display name up to 80 characters without @ and a short introduction.",
    );
  if (
    Object.entries(org.people).some(
      ([key, x]) => key !== u && x.name.toLowerCase() === name.toLowerCase(),
    )
  )
    throw Error("That name is already in use. Choose a distinct display name.");
  if (name === p.name && bio === (p.bio || ""))
    throw Error("There are no changes to save.");
  const before = p.name;
  Object.assign(p, { name, bio });
  org.history.unshift({
    by: u,
    at: now,
    version: ++org.version,
    title: "Profile · " + name,
    kind: "profile",
    details: [
      before !== name
        ? "Name · " + before + " → " + name
        : "Introduction updated",
    ],
  });
}

export function financeView(d, u) {
  if (!d.financeOwner || d.financeOwner !== u || !active(getOrg(d), u))
    return {};
  return { finance: { entries: d.journal || [] } };
}
export function journalChange(d, u, a, now) {
  if (!financeView(d, u).finance) throw Error("Accounts unavailable.");
  const ledger = (d.journal ??= []);
  const clean = (v, max = 160) =>
    typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "";
  if (a.void) {
    const entry = ledger.find((e) => e.id === a.void);
    const reason = clean(a.reason);
    if (!entry || entry.voided || !reason)
      throw Error("Select an active entry and give a reason.");
    entry.voided = { at: now, by: u, reason };
    return;
  }
  const note = clean(a.note),
    category = clean(a.category, 52);
  if (
    !note ||
    !category ||
    !["Income", "Expense"].includes(a.kind) ||
    !Number.isSafeInteger(a.cents) ||
    a.cents < 1 ||
    a.cents > 1e12 ||
    typeof a.date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(a.date) ||
    !Number.isFinite(Date.parse(a.date)) ||
    day(Date.parse(a.date)) !== a.date ||
    a.date > day(now)
  )
    throw Error(
      "Enter a valid date, category, description and positive amount.",
    );
  ledger.unshift({
    id: crypto.randomUUID(),
    at: now,
    by: u,
    date: a.date,
    kind: a.kind,
    category,
    note,
    cents: a.cents,
  });
}

export function addStaffExamples(d) {
  if (d.deployed || d.examples?.staff) return;
  const org = d.organization;
  if (!org.people.tw) {
    org.people.tw = {
      name: "Towsif",
      title: "Accounts",
      roleId: "staff",
      department: "",
      mode: "Studio",
      supervisor: "aa",
      active: true,
      email: "",
    };
    d.financeOwner = "tw";
  }
  (d.examples ??= {}).staff = true;
}
