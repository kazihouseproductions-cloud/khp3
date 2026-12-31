// @ts-check
import {
  accessSource,
  eligible,
  personKeys,
  supervisorOf,
} from "./organization.mjs";
import { assignedTo } from "./task-views.mjs";

// One hop only. A supervisor's derived membership is never a new source.
export function supervisorGrants(org, projects, project) {
  const grants = new Map();
  for (const key of personKeys(org)) {
    const lead = supervisorOf(org, key);
    if (!lead || lead === key || !eligible(org, lead)) continue;
    if (
      accessSource(org, projects, project, lead).ok ||
      !accessSource(org, projects, project, key).ok
    )
      continue;
    if (!grants.has(lead)) grants.set(lead, []);
    grants.get(lead).push(key);
  }
  return grants;
}

export function directoryIds(d) {
  // Historical records can name people outside the current directory.
  return [...new Set([d.user, ...d.contacts])].filter(
    (k) => Object.hasOwn(d.people, k) && d.people[k].active !== false,
  );
}

export function memberWork(d, key) {
  if (!directoryIds(d).includes(key)) return null;
  const projects = new Map(d.projects.map((p) => [p.id, p]));
  const tasks = d.tasks
    .filter(
      (t) =>
        assignedTo(t, key) &&
        projects.has(t.project) &&
        projects.get(t.project).done !== t.phase,
    )
    .sort(
      (a, b) =>
        (a.due || "9999").localeCompare(b.due || "9999") ||
        a.title.localeCompare(b.title),
    );
  const provided = d.assignedCounts?.[key];
  const exact = Number.isInteger(provided) && provided >= tasks.length;
  return {
    tasks,
    total: exact ? provided : tasks.length,
    complete: exact || key === d.user || !!d.admin,
  };
}

export function directoryGroups(d, department, query) {
  const groups = new Map();
  const words = query.trim().toLowerCase().split(/\s+/);
  const rank = ["Admin", "Executive", "Supervisor"];
  const order = (label) =>
    rank.includes(label) ? rank.indexOf(label) : rank.length;
  for (const key of directoryIds(d)) {
    const p = d.people[key];
    const role = p.role || p.accessRole || "Member";
    if (department && p.team !== department) continue;
    const haystack = [p.name, role, p.team].join(" ").toLowerCase();
    if (!words.every((term) => haystack.includes(term))) continue;
    if (!groups.has(role)) groups.set(role, []);
    groups.get(role).push(key);
  }
  for (const keys of groups.values())
    keys.sort((a, b) => d.people[a].name.localeCompare(d.people[b].name));
  return [...groups].sort(
    ([a], [b]) => order(a) - order(b) || a.localeCompare(b),
  );
}
