// @ts-check
import {
  accessSource,
  allowed,
  ancestry,
  directRule,
  personKeys,
  teamGrant,
  teamUsers,
} from "./organization.mjs";
const pick = (rows, key) => rows.find((x) => x.id === key);
export const canEditProjectAccess = (d, p) =>
  Boolean(p && (d.admin || (p.parent && d.rights.includes("share"))));

// Admin's full-page editor and the project dialog must preview the same effective
// grants. Resolve drafts on copies so changing the UI never mutates a projection.
export function accessRows(d, kind, target, draft) {
  const org = d.admin;
  const projectMode = kind === "project",
    subject = kind + ":" + target;
  const nameOf = (who) =>
    who.startsWith("team:")
      ? pick(org.teams, who.slice(5))?.name
      : org.people[who.slice(5)]?.name;
  const modify = (p, who, mode) => {
    const copy = { ...p, rules: { ...p.rules }, members: [...p.members] };
    if (mode === "inherit") delete copy.rules[who];
    else copy.rules[who] = mode;
    if (who.startsWith("user:"))
      copy.members = copy.members.filter((k) => k !== who.slice(5));
    return copy;
  };
  const projects = d.projects.map((p) =>
    projectMode
      ? p.id !== target
        ? p
        : Object.entries(draft).reduce(
            (result, [who, mode]) => modify(result, who, mode),
            p,
          )
      : draft[p.id]
        ? modify(p, subject, draft[p.id])
        : p,
  );
  const byTeam = (p, who) => {
    const branch = ancestry(projects, p);
    const source = teamGrant(branch, who);
    const members = teamUsers(org, pick(org.teams, who.slice(5)));
    const count = members.filter(
      (k) => accessSource(org, projects, p, k).ok,
    ).length;
    return {
      ...source,
      why: source.from ? "From " + source.from + " · " : "",
      count,
      total: members.length,
    };
  };
  return (
    projectMode
      ? [
          ...personKeys(org).map((k) => "user:" + k),
          ...org.teams.map((t) => "team:" + t.id),
        ]
      : projects.map((p) => p.id)
  ).map((key) => {
    const p = pick(projects, projectMode ? target : key),
      who = projectMode ? key : subject,
      team = who.startsWith("team:");
    const effective = team
      ? byTeam(p, who)
      : accessSource(org, projects, p, who.slice(5));
    const locked = !team && allowed(org, who.slice(5), "admin");
    const base = directRule(pick(d.projects, p.id), who);
    return {
      key,
      p,
      who,
      team,
      effective,
      locked,
      base,
      mode: draft[key] || base,
      detail: team
        ? pick(org.teams, who.slice(5)).type
        : [
            org.people[who.slice(5)]?.title,
            org.people[who.slice(5)]?.department,
          ]
            .filter(Boolean)
            .join(" · "),
      email: team ? "" : org.people[who.slice(5)]?.email,
      label: projectMode ? nameOf(who) : p.name,
    };
  });
}

// Other roles receive only their directory projection. A visible team alone
// is not evidence that the project has a team grant.
export function memberRows(d, p, list) {
  const edit = canEditProjectAccess(d, p);
  const visible = new Set(p.participants);
  const users = Object.entries(d.people)
    .filter(
      ([key, user]) =>
        user.active && (visible.has(key) || (edit && d.contacts.includes(key))),
    )
    .map(([key, user]) => {
      const reason = p.fixed?.[key];
      const locked = !edit || !!reason || !d.contacts.includes(key);
      const ok = locked ? visible.has(key) : list.includes(key);
      if (ok) visible.add(key);
      else visible.delete(key);
      return {
        key: "user:" + key,
        team: false,
        label: user.name,
        detail: [user.role, user.team].filter(Boolean).join(" · "),
        locked,
        removed: !ok && p.members.includes(key),
        effective: { ok, why: reason || (ok ? "Member" : "No access") },
      };
    });
  const teams = d.teams
    .filter((t) => edit || t.participants.some((key) => visible.has(key)))
    .map((t) => ({
      key: "team:" + t.id,
      team: true,
      label: t.name,
      detail: t.type,
      locked: true,
      effective: {
        ok: false,
        why: "",
        count: t.participants.filter((key) => visible.has(key)).length,
        total: t.participants.length,
      },
    }));
  return [...users, ...teams];
}

export function searchAccess(rows, query, group = "All") {
  const value = query.trim().toLowerCase();
  return rows.filter(
    (row) =>
      (group === "All" || group === (row.team ? "Teams" : "Users")) &&
      [row.label, row.detail, row.email]
        .join(" ")
        .toLowerCase()
        .includes(value),
  );
}

// Keep an individual exclusion visible even when a team supplies a grant.
// A projected team's participant count is not a team permission.
export function sharingSections(rows, browsing) {
  const sections = {
    "Add to project": [],
    "People with access": [],
    Exceptions: [],
    "Pending removal": [],
    "Visible teams": [],
  };
  for (const row of rows) {
    if (row.effective.ok) sections["People with access"].push(row);
    else if (row.team && row.locked) {
      if (browsing || row.effective.count) sections["Visible teams"].push(row);
    } else if (
      ["exclude", "deny"].includes(row.mode) ||
      row.effective.excluded ||
      row.effective.why?.startsWith("Excluded")
    )
      sections.Exceptions.push(row);
    else if ((row.base && row.base !== row.mode) || row.removed)
      sections["Pending removal"].push(row);
    else if (browsing && !row.locked) sections["Add to project"].push(row);
  }
  return sections;
}
