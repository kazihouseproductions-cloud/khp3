import { people as initialPeople } from "./seed.mjs";
export const capabilities = {
  all: [
    "All projects",
    "See every project unless a personal folder rule excludes it.",
  ],
  manage: [
    "Manage production",
    "Create subprojects, assign tasks, configure phases, request revisions and decide extensions.",
  ],
  share: [
    "Share subprojects",
    "Change direct membership of accessible subprojects. Admin controls top-level projects, team grants and exceptions.",
  ],
  approve: [
    "Final approval",
    "Sign off deliveries on accessible projects. Includes production management.",
  ],
  supervise: [
    "Review staff requests",
    "Be a supervisor, department lead, or designated reviewer. Only assigned requests are visible.",
  ],
  attendance: [
    "Studio attendance",
    "See studio shifts and device activity. Personal requests stay private.",
  ],
};
export const modes = ["Studio", "WFH", "Remote"];
export const defaults = [
  {
    id: "admin",
    name: "Admin",
    permissions: ["admin", ...Object.keys(capabilities)],
  },
  {
    id: "executive",
    name: "Executive",
    permissions: ["all", "manage", "share", "supervise", "attendance"],
  },
  {
    id: "supervisor",
    name: "Supervisor",
    permissions: ["manage", "supervise"],
  },
  { id: "staff", name: "Contributor", permissions: [] },
  { id: "freelancer", name: "Freelancer", permissions: [], restricted: true },
];
const sampleTeams = [
  {
    id: "Production",
    name: "Production",
    type: "Department",
    members: ["aa", "th"],
    leads: [],
    projects: ["alif", "may", "stage", "web", "audio", "head"],
  },
  {
    id: "Animation",
    name: "Animation",
    type: "Department",
    members: ["nt", "si"],
    leads: ["aa", "th"],
    projects: ["alif", "head", "may", "web", "stage"],
  },
  {
    id: "Paint",
    name: "Paint",
    type: "Department",
    members: ["lk"],
    leads: ["aa", "th"],
    projects: ["paint"],
  },
  {
    id: "Fabrication",
    name: "Fabrication",
    type: "Department",
    members: ["rm"],
    leads: ["aa", "th"],
    projects: ["prop", "head", "eye", "test", "stage"],
  },
  {
    id: "character",
    name: "Character review",
    type: "Group",
    members: ["nt", "rm", "aa"],
    leads: ["th"],
    projects: ["head", "eye", "paint"],
  },
];

export function initialOrganization(teams = sampleTeams) {
  const people = Object.fromEntries(
    Object.entries(initialPeople).map(([k, p]) => [
      k,
      {
        name: p.name,
        mode: p.mode,
        department: p.team,
        title: p.role,
        roleId:
          { th: "admin", aa: "executive", lk: "freelancer" }[k] || "staff",
        supervisor: k === "th" ? "" : k === "aa" ? "th" : "aa",
        active: true,
        email: "",
      },
    ]),
  );
  return {
    version: 1,
    people,
    roles: structuredClone(defaults),
    teams: structuredClone(teams),
    operations: "th",
    delegate: "aa",
    history: [],
  };
}
const baseline = process.env.KHP_AUTH ? undefined : initialOrganization();
export const getOrg = (d) =>
  d?.organization || (!process.env.KHP_AUTH && d?.teams ? initialOrganization(d.teams) : baseline);
export const active = (org, key) =>
  Object.hasOwn(org.people, key) && !!org.people[key]?.active;
export const roleOf = (org, key) =>
  org.roles.find((r) => r.id === org.people[key]?.roleId);
export const allowed = (org, u, ability) =>
  active(org, u) && !!roleOf(org, u)?.permissions.includes(ability);
export const eligible = (org, u) => allowed(org, u, "supervise");
export function profile(org, key) {
  const a = org.people[key],
    role = roleOf(org, key);
  if (!a || !role) return;
  return {
    name: a.name,
    bio: a.bio || "",
    role: a.title || role.name,
    accessRole: role.name,
    team: org.teams.find((t) => t.id === a.department)?.name || "No department",
    mode: a.mode,
    active: a.active,
    restricted: !!role.restricted,
  };
}
export const teamUsers = (org, t) =>
  [...new Set([...t.members, ...t.leads])].filter((k) => active(org, k));
export const personKeys = (org) =>
  Object.keys(org.people).filter((k) => active(org, k));
export const supervisorOf = (org, k) => org.people[k]?.supervisor || "";
export const reportsOf = (org, k) =>
  personKeys(org).filter((u) => supervisorOf(org, u) === k);
export function requestRoute(org, type, user) {
  const department = ["Leave", "Early leave", "Equipment"].includes(type);
  const sup = supervisorOf(org, user);
  const preferred = department && sup ? sup : org.operations;
  const owner = [preferred, org.operations, org.delegate].find(
    (k) => k !== user && eligible(org, k),
  );
  const label =
    owner === sup && department
      ? "Direct supervisor"
      : owner === org.operations
        ? "Studio operations"
        : "Independent reviewer";
  return {
    owner,
    label,
    escalation:
      owner !== org.operations && user !== org.operations
        ? org.operations
        : null,
  };
}
export const accessModes = {
  inherit: "No direct rule",
  allow: "This project",
  tree: "This branch",
  deny: "Exclude this project",
  exclude: "Exclude this branch",
};
export function ancestry(projects, p) {
  const chain = [];
  while (p && !chain.includes(p)) {
    chain.push(p);
    p = projects.find((x) => x.id === p.parent);
  }
  return chain;
}
export const directRule = (p, subject) =>
  p.rules?.[subject] ||
  (subject.startsWith("user:") && p.members.includes(subject.slice(5))
    ? "allow"
    : "inherit");
function nearest(chain, subject) {
  for (const [i, p] of chain.entries()) {
    const mode = directRule(p, subject);
    if (mode === "inherit" || (i && mode !== "tree" && mode !== "exclude"))
      continue;
    return { mode, p, inherited: i > 0 };
  }
}
// Team exclusions cut that team's inheritance only. Other teams may still grant access.
export function teamGrant(chain, subject) {
  const rule = nearest(chain, subject);
  return {
    ok: !!rule && ["allow", "tree"].includes(rule.mode),
    excluded: !!rule && ["deny", "exclude"].includes(rule.mode),
    from: rule?.inherited ? rule.p.name : "",
  };
}
export function accessSource(org, projects, p, u) {
  if (!active(org, u)) return { ok: false, why: "Suspended" };
  if (allowed(org, u, "admin")) return { ok: true, why: "Admin" };
  const chain = ancestry(projects, p),
    personal = nearest(chain, "user:" + u);
  if (personal) {
    const ok = !["deny", "exclude"].includes(personal.mode);
    return {
      ok,
      why:
        (ok ? "Direct" : "Excluded") +
        (personal.inherited ? " · " + personal.p.name : ""),
    };
  }
  if (allowed(org, u, "all"))
    return { ok: true, why: roleOf(org, u).name + " · All projects" };
  const via = org.teams
    .filter((t) => teamUsers(org, t).includes(u))
    .flatMap((t) => {
      const r = teamGrant(chain, "team:" + t.id);
      return r.ok ? [t.name + (r.from ? " · " + r.from : "")] : [];
    });
  return { ok: !!via.length, why: via.join(", ") || "No grant" };
}
export function projectAccess(org, projects, p) {
  const participants = [],
    managers = [],
    approvers = [],
    fixed = {};
  for (const k of personKeys(org)) {
    const info = accessSource(org, projects, p, k);
    if (info.ok) {
      participants.push(k);
      if (allowed(org, k, "manage")) managers.push(k);
      if (allowed(org, k, "approve")) approvers.push(k);
    }
    // A simple roster checkbox can only toggle a standalone, direct grant.
    if (p.members.includes(k) && !p.rules?.["user:" + k]) {
      const underlying = accessSource(org, projects, { ...p, members: [] }, k);
      if (underlying.why !== "No grant")
        fixed[k] = "Direct · " + underlying.why;
    } else if (info.why !== "No grant") fixed[k] = info.why;
  }
  return { participants, managers, approvers, fixed };
}
