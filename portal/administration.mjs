import {
  capabilities,
  active,
  allowed,
  eligible,
  getOrg,
  requestRoute,
  accessSource,
  personKeys,
  ancestry,
  modes,
  accessModes,
  directRule,
} from "./organization.mjs";
import { openRequest, requestView } from "./requests.mjs";
import { closeExtension } from "./task-work.mjs";

function need(value, message = "Only admins can change the organization.") {
  if (!value) throw Error(message);
}
const clean = (v, n = 80) =>
  typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, n) : "";
const label = (v) => {
  const text = clean(v);
  need(text, "A name is required.");
  return text;
};
const unique = (list, name, id) =>
  need(
    !list.some(
      (x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase(),
    ),
    "That name is already in use. Choose a distinct display name.",
  );
const ids = (list, check) => {
  need(
    Array.isArray(list) && list.every((k) => typeof k === "string" && check(k)),
    "The selection contains an unavailable entry.",
  );
  return [...new Set(list)];
};
const nextId = () => crypto.randomUUID();

function applyDefinition(org, projects, actor, a, impact) {
  const { id, kind, value: v = {} } = a;
  const { people, roles, teams } = org;
  const who = (k) => people[k]?.name || "None";
  const dept = (k) => teams.find((x) => x.id === k)?.name || "No department";
  const role = (k) => roles.find((x) => x.id === k)?.name;
  const record = (field, from, to) => {
    if (from !== to)
      impact.details.push(
        field + " · " + (from || "None") + " → " + (to || "None"),
      );
  };
  const lead = (k) => eligible(org, k);
  const project = (k) => projects.find((p) => p.id === k);
  if (kind === "user") {
    need(!id || Object.hasOwn(people, id), "User unavailable.");
    const key = id || nextId(),
      before = people[key];
    const p = {
      name: label(v.name),
      ...(before?.bio ? { bio: before.bio } : {}),
      title: clean(v.title),
      email: clean(v.email, 180).toLowerCase(),
      roleId: v.roleId,
      mode: v.mode,
      department: v.department || "",
      supervisor: v.supervisor || "",
      active: before?.active ?? true,
    };
    unique(
      Object.entries(people).map(([id, x]) => ({ id, name: x.name })),
      p.name,
      key,
    );
    if (p.email) {
      need(
        /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email),
        "Enter a valid email address.",
      );
      need(
        !Object.entries(people).some(
          ([u, x]) => u !== key && x.email === p.email,
        ),
        "This email is already assigned.",
      );
    }
    need(
      roles.some((x) => x.id === p.roleId) && modes.includes(p.mode),
      "Choose a role and work mode.",
    );
    need(
      !p.department ||
        teams.some((x) => x.type === "Department" && x.id === p.department),
      "Choose an available department.",
    );
    need(
      key !== actor || p.roleId === "admin",
      "You cannot remove your own admin access.",
    );
    need(!p.supervisor || lead(p.supervisor), "Choose an active supervisor.");
    impact.title = (before ? "Update " : "Create ") + p.name;
    impact.key = key;
    if (before) {
      record("Name", before.name, p.name);
      record("Title", before.title, p.title);
      if (before.email !== p.email)
        impact.details.push("Contact email updated");
      record("Role", role(before.roleId), role(p.roleId));
      record("Work mode", before.mode, p.mode);
      record("Department", dept(before.department), dept(p.department));
      record("Reports to", who(before.supervisor), who(p.supervisor));
    } else
      impact.details.push(
        [role(p.roleId), dept(p.department), p.mode].join(" · "),
        "Reports to " + who(p.supervisor),
      );
    people[key] = p;
  } else if (kind === "status") {
    need(
      Object.hasOwn(people, id) && id !== actor,
      "You cannot suspend your own account.",
    );
    need(
      typeof v.active === "boolean" && people[id].active !== v.active,
      "The account status changed. Refresh and try again.",
    );
    people[id].active = v.active;
    impact.title = (v.active ? "Reactivate " : "Suspend ") + who(id);
    impact.details.push(
      v.active
        ? "Restore the saved role and current folder rules."
        : "End sessions and block access. Keep history and saved memberships.",
    );
  } else if (kind === "team") {
    const t = teams.find((x) => x.id === id);
    need(!id || !!t, "Department unavailable.");
    if (v.remove) {
      need(
        t && !t.members.length && !t.leads.length,
        "Reassign the members and leads first.",
      );
      need(
        !projects.some((p) => p.rules?.["team:" + id]),
        "Clear this team’s access rules first.",
      );
      org.teams = teams.filter((x) => x !== t);
      impact.title = "Archive " + t.name;
      impact.details.push(
        "Remove the empty team from Teams. Preserve its message history.",
      );
      return;
    }
    const key = t?.id || nextId(),
      type = t?.type || v.type;
    need(["Department", "Group"].includes(type), "Choose a team type.");
    const name = label(v.name);
    unique(teams, name, key);
    const members = ids(v.members, (k) => Object.hasOwn(people, k));
    const leads = ids(v.leads, lead);
    const links = ids(v.projects, (k) => !!project(k));
    if (type === "Department") {
      for (const [u, p] of Object.entries(people)) {
        if (members.includes(u) && p.department !== key) {
          impact.details.push(
            p.name + " · " + dept(p.department) + " → " + name,
          );
          p.department = key;
        } else if (!members.includes(u) && p.department === key) {
          impact.details.push(p.name + " · Removed from " + name);
          p.department = "";
        }
      }
    }
    impact.title = (t ? "Update " : "Create ") + name;
    impact.key = key;
    if (t) {
      record("Name", t.name, name);
      record("Leads", t.leads.map(who).join(", "), leads.map(who).join(", "));
      if (type === "Group")
        record(
          "Members",
          t.members.map(who).join(", "),
          members.map(who).join(", "),
        );
      record(
        "Listed projects",
        t.projects.map((i) => project(i)?.name).join(", "),
        links.map((i) => project(i)?.name).join(", "),
      );
    } else
      impact.details.push(
        type + " · " + members.length + " members · " + leads.length + " leads",
      );
    const updated = { id: key, type, name, members, leads, projects: links };
    if (t) Object.assign(t, updated);
    else teams.push(updated);
  } else if (kind === "role") {
    const found = roles.find((r) => r.id === id);
    need((!id || !!found) && id !== "admin", "The Admin role is protected.");
    if (v.remove) {
      need(
        found && !Object.values(people).some((p) => p.roleId === id),
        "Reassign all users before removing a role.",
      );
      org.roles = roles.filter((r) => r !== found);
      impact.title = "Remove " + found.name;
      impact.details.push("Remove unused role.");
      return;
    }
    const key = id || nextId(),
      name = label(v.name);
    unique(roles, name, key);
    const permissions = ids(v.permissions, (k) =>
      Object.hasOwn(capabilities, k),
    );
    if (permissions.includes("approve") && !permissions.includes("manage"))
      permissions.push("manage");
    const updated = { id: key, name, restricted: !!v.restricted, permissions };
    impact.key = key;
    impact.title = (found ? "Update " : "Create ") + name + " role";
    if (found) {
      record("Role name", found.name, name);
      record(
        "Contacts",
        found.restricted ? "Shared projects" : "Studio",
        updated.restricted ? "Shared projects" : "Studio",
      );
      for (const k of Object.keys(capabilities)) {
        if (found.permissions.includes(k) !== permissions.includes(k))
          impact.details.push(
            (permissions.includes(k) ? "Allow " : "Remove ") +
              capabilities[k][0],
          );
      }
      if (impact.details.length)
        impact.details.push(
          "Applies to " +
            Object.values(people).filter((p) => p.roleId === key).length +
            " users",
        );
      Object.assign(found, updated);
    } else {
      roles.push(updated);
      impact.details.push(
        permissions.map((k) => capabilities[k][0]).join(", ") ||
          "Project collaboration only",
      );
    }
  } else if (kind === "routing") {
    need(
      lead(v.operations) && lead(v.delegate) && v.operations !== v.delegate,
      "Choose two distinct, active reviewers.",
    );
    impact.title = "Update request routing";
    record("Operations", who(org.operations), who(v.operations));
    record("Independent reviewer", who(org.delegate), who(v.delegate));
    org.operations = v.operations;
    org.delegate = v.delegate;
  } else if (kind === "projectAccess") {
    need(
      !!project(id) && v.rules && typeof v.rules === "object",
      "Select a project.",
    );
    for (const [subject, mode] of Object.entries(v.rules)) {
      const tmp = { details: [] };
      applyDefinition(
        org,
        projects,
        actor,
        { kind: "access", id: subject, value: { rules: { [id]: mode } } },
        tmp,
      );
      if (tmp.details.length)
        impact.details.push(
          tmp.title.replace("Update access · ", "") + " · " + accessModes[mode],
        );
    }
    impact.title = "Update project access · " + project(id).name;
  } else if (kind === "access") {
    const team = teams.find((t) => "team:" + t.id === id);
    const user = id?.startsWith("user:") ? id.slice(5) : null;
    need(team || active(org, user), "Choose an active person or team.");
    need(!user || !allowed(org, user, "admin"), "Admin access is protected.");
    impact.title = "Update access · " + (team?.name || who(user));
    need(v.rules && typeof v.rules === "object", "Specify the project rules.");
    for (const [k, mode] of Object.entries(v.rules)) {
      const p = project(k);
      need(
        p && typeof mode === "string" && Object.hasOwn(accessModes, mode),
        "Invalid project rule.",
      );
      const old = directRule(p, id);
      if (old === mode) continue;
      const path = ancestry(projects, p)
        .reverse()
        .map((x) => x.name)
        .join(" / ");
      record(path, accessModes[old], accessModes[mode]);
      p.rules = { ...p.rules };
      delete p.rules[id];
      if (user) p.members = p.members.filter((u) => u !== user);
      if (mode === "allow" && user) p.members.push(user);
      else if (mode !== "inherit") p.rules[id] = mode;
    }
  } else throw Error("Unknown organization action.");
}
function reconcile(org, old, actor, impact) {
  need(allowed(org, actor, "admin"), "Keep your admin account active.");
  const supervisors = personKeys(org).filter((k) => eligible(org, k));
  need(
    supervisors.length >= 2,
    "Keep at least two active reviewers so nobody has to approve their own request.",
  );
  const backup = (exclude) =>
    [actor, ...supervisors].find((k) => k !== exclude && eligible(org, k));
  for (const [x, y] of [
    ["operations", "delegate"],
    ["delegate", "operations"],
  ]) {
    if (!eligible(org, org[x])) {
      org[x] = backup(org[y]);
      impact.details.push(
        (x === "operations" ? "Operations" : "Independent reviewer") +
          " reassigned to " +
          org.people[org[x]].name,
      );
    }
  }
  for (const t of org.teams) {
    if (t.type === "Department")
      t.members = Object.keys(org.people).filter(
        (k) => org.people[k].department === t.id,
      );
    for (const u of t.leads.filter((k) => !eligible(org, k)))
      impact.details.push(
        "Remove " + org.people[u].name + " as lead of " + t.name,
      );
    t.leads = t.leads.filter((k) => eligible(org, k));
  }
  for (const [key, p] of Object.entries(org.people)) {
    if (p.supervisor && !eligible(org, p.supervisor)) {
      // Follow the previous reporting line first. A task handoff never confers authority to review staff requests.
      let previous = old.people[p.supervisor]?.supervisor;
      while (previous && !eligible(org, previous))
        previous = old.people[previous]?.supervisor;
      const above = new Set();
      for (let k = actor; k && !above.has(k); k = old.people[k]?.supervisor)
        above.add(k);
      const next = previous || (above.has(key) ? "" : actor);
      p.supervisor = next;
      impact.details.push(
        p.name +
          " now reports to " +
          (org.people[next]?.name || "no supervisor"),
      );
    }
  }
  for (const key of Object.keys(org.people)) {
    const visited = new Set();
    for (let k = key; k; k = org.people[k].supervisor) {
      need(
        !visited.has(k),
        "This creates a reporting loop at " +
          org.people[k].name +
          ". Choose another supervisor.",
      );
      visited.add(k);
    }
  }
}
export function changeOrganization(d, actor, a, now = Date.now()) {
  const old = getOrg(d);
  need(allowed(old, actor, "admin"));
  need(
    a.version === old.version,
    "The organization has changed. Reload the editor to review the latest version.",
  );
  const org = structuredClone(old),
    projects = structuredClone(d.projects);
  const impact = {
    title: "",
    details: [],
    added: [],
    lost: [],
    handoffs: [],
    rerouted: 0,
  };
  const transfer = a.transfer || actor;
  applyDefinition(org, projects, actor, a, impact);
  need(impact.details.length, "There are no changes to save.");
  reconcile(org, old, actor, impact);
  const changed = new Map();
  for (const p of projects) {
    const before = d.projects.find((x) => x.id === p.id);
    for (const u of Object.keys(org.people)) {
      const had = accessSource(old, d.projects, before, u).ok;
      const has = accessSource(org, projects, p, u).ok;
      if (had === has) continue;
      const path = ancestry(projects, p)
        .reverse()
        .map((x) => x.name)
        .join(" / ");
      (has ? impact.added : impact.lost).push(
        org.people[u].name + " · " + path,
      );
      if (had) changed.set(p.id + "/" + u, p);
    }
  }
  const work = d.tasks.filter((t) => {
    const p = changed.get(t.project + "/" + t.owner);
    return p && t.phase !== p.done;
  });
  if (work.length) {
    const affected = new Set(work.map((t) => t.project));
    const folders = projects.filter((p) => affected.has(p.id));
    impact.eligibleOwners = personKeys(org).filter((u) =>
      folders.every((p) => accessSource(org, projects, p, u).ok),
    );
    need(
      impact.eligibleOwners.includes(transfer),
      "Choose a handoff owner who can access all affected projects.",
    );
    for (const t of work)
      impact.handoffs.push(
        t.title +
          " · " +
          org.people[t.owner].name +
          " → " +
          org.people[transfer].name,
      );
  }
  const handovers = [];
  for (const original of d.reports) {
    const r = requestView(original, old);
    if (!openRequest(r)) continue;
    const route = requestRoute(org, r.type, r.user);
    const escalated =
      r.events.findLast((e) => ["Reopened", "Escalated"].includes(e.status))
        ?.status === "Escalated";
    const next =
      escalated && org.operations !== r.user ? org.operations : route.owner;
    const returnToReviewer =
      !active(org, r.user) && r.status === "Needs information";
    if (next === r.assigned && !returnToReviewer) continue;
    need(
      eligible(org, next) && next !== r.user,
      "A request needs an independent reviewer.",
    );
    handovers.push({ original, r, next, returnToReviewer });
  }
  impact.rerouted = handovers.length;
  if (a.preview) return impact;
  for (const t of work) {
    closeExtension(t, actor, now, "Ownership transferred");
    t.owner = transfer;
    t.history.unshift({
      kind: "Assigned work",
      by: actor,
      at: now,
      text:
        "Reassigned to " + org.people[transfer].name + " after access changed",
    });
  }
  for (const { original, r, next, returnToReviewer } of handovers) {
    const note = returnToReviewer
      ? "Requester suspended. Returned to " + org.people[next].name + "."
      : "Reporting line updated. Assigned to " + org.people[next].name + ".";
    Object.assign(original, r, {
      assigned: next,
      status: returnToReviewer ? r.resume || "Pending" : r.status,
      events: [
        ...r.events,
        { by: actor, at: now, status: "Reassigned", assigned: next, note },
      ],
    });
  }
  org.version++;
  const { eligibleOwners, ...entry } = impact;
  org.history.unshift({
    ...entry,
    at: now,
    by: actor,
    kind: a.kind,
    version: org.version,
  });
  d.projects = projects;
  d.organization = org;
  return impact;
}
