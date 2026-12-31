// The synthetic workspace is the only frontend with a complete roster and task set.
// Never use a different account's service projection to fill gaps.
import {
  accessSource,
  ancestry,
  personKeys,
  profile,
} from "./organization.mjs";
import { supervisorGrants } from "./member-directory.mjs";

export const directChannel = (a, b) => "dm:" + [a, b].sort().join(":");

// Scope the synthetic model for reads and ordinary project operations. Keep
// reporting access separate from editable rules so it disappears automatically.
export function withReportingAccess(state, operation) {
  const org = state.organization;
  const original = new Map();
  const overrides = new Set();
  const scoped = state.projects.map((project) => {
    const grants = supervisorGrants(org, state.projects, project);
    if (!grants.size) return project;
    original.set(project.id, project.rules);
    const rules = { ...project.rules };
    for (const key of grants.keys()) {
      if (rules["user:" + key] === "exclude") overrides.add(key);
      rules["user:" + key] = "allow";
    }
    return { ...project, rules };
  });
  if (!original.size) return operation(state);
  // An exception on a parent must not cancel a branch exclusion on its children.
  for (const key of overrides) {
    const who = "user:" + key;
    state.projects.forEach((project, i) => {
      const p = scoped[i];
      if (
        p.rules?.[who] === "allow" ||
        accessSource(org, state.projects, project, key).ok
      )
        return;
      if (!accessSource(org, scoped, p, key).ok) return;
      original.set(project.id, project.rules);
      scoped[i] = { ...p, rules: { ...p.rules, [who]: "deny" } };
    });
  }
  const draft = { ...state, projects: scoped };
  const result = operation(draft);
  for (const p of draft.projects) {
    if (!original.has(p.id)) continue;
    if (original.get(p.id)) p.rules = original.get(p.id);
    else delete p.rules;
  }
  Object.assign(state, draft);
  return result;
}

export function demoDirectory(state, out) {
  const org = state.organization;
  const activeIds = personKeys(org);
  const counts = Object.fromEntries(activeIds.map((k) => [k, 0]));
  const liveProjects = new Map(
    state.projects
      .filter(
        (p) => !ancestry(state.projects, p).some((a) => state.recycle?.[a.id]),
      )
      .map((p) => [p.id, p]),
  );
  for (const t of state.tasks) {
    const p = liveProjects.get(t.project);
    if (!p || t.phase === p.done) continue;
    for (const key of new Set([t.owner, ...(t.studioAssignees || [])])) {
      if (Object.hasOwn(counts, key)) counts[key]++;
    }
  }
  out.assignedCounts = counts;
  const extra = new Set();
  for (const key of activeIds) {
    out.people[key] ??= profile(org, key);
    if (!out.contacts.includes(key)) extra.add(directChannel(key, out.user));
  }
  out.contacts = activeIds;
  // New directory-only pairs can exchange plain text. Keep references from
  // projects which the viewer no longer shares out of those conversations.
  for (const post of state.posts) {
    if (
      extra.has(post.project) &&
      !post.folder &&
      !post.taskId &&
      !post.links?.length &&
      !post.file &&
      !post.task
    )
      out.posts.push(post);
  }
  if (extra.size) out.posts.sort((a, b) => a.at - b.at);
  for (const p of out.projects) {
    const source = liveProjects.get(p.id);
    if (out.admin) p.rules = source.rules;
    if (!p.fixed) continue;
    for (const key of supervisorGrants(org, state.projects, source).keys())
      p.fixed[key] = "Supervisor access";
  }
  return out;
}

// Only for two different active demo users who have no existing shared channel.
export function directoryPost(state, viewer, action) {
  const other = personKeys(state.organization).find(
    (k) =>
      k !== viewer.user && directChannel(k, viewer.user) === action.project,
  );
  if (!other || viewer.contacts.includes(other)) return false;
  const text = typeof action.text === "string" ? action.text.trim() : "";
  const rows = demoDirectory(state, viewer).posts.filter(
    (m) => m.project === action.project,
  );
  if (
    !text ||
    action.taskId ||
    action.links?.length ||
    action.folder ||
    action.task ||
    action.file ||
    action.studioCard ||
    action.studioReference ||
    action.studioDiscussion ||
    action.studioTopics
  )
    throw Error("Only text is available without a shared project.");
  if (
    (action.parent && !rows.some((m) => m.id === action.parent && !m.parent)) ||
    (action.replyTo &&
      (!action.parent ||
        !rows.some(
          (m) =>
            m.id === action.replyTo &&
            (m.id === action.parent || m.parent === action.parent),
        )))
  )
    throw Error("Message unavailable.");
  state.posts.push({
    id: crypto.randomUUID(),
    project: action.project,
    author: viewer.user,
    text,
    at: Date.now(),
    links: [],
    mentions: [],
    parent: action.parent,
    replyTo: action.replyTo,
  });
  state.rev++;
  return true;
}

// Organization previews include changes caused by reporting lines, departments
// and team grants. Run only against the caller's disposable demo transaction.
export function reportingImpact(before, after, impact) {
  const index = (state) => {
    const grants = new Map();
    for (const p of state.projects) {
      for (const key of supervisorGrants(
        state.organization,
        state.projects,
        p,
      ).keys()) {
        const label =
          state.organization.people[key].name +
          " · " +
          ancestry(state.projects, p)
            .reverse()
            .map((x) => x.name)
            .join(" / ");
        grants.set(key + "/" + p.id, label);
      }
    }
    return grants;
  };
  const old = index(before),
    next = index(after);
  for (const [from, to, add, remove] of [
    [old, next, impact.lost, impact.added],
    [next, old, impact.added, impact.lost],
  ]) {
    for (const [key, label] of from) {
      if (to.has(key)) continue;
      const i = remove.indexOf(label);
      if (i >= 0) remove.splice(i, 1);
      else if (!add.includes(label)) add.push(label);
    }
  }
  return impact;
}
