// Local supplements for standard clients that only receive one owner and
// the project supervisor. Never post an item-only message to a legacy room.
import { projectAccess } from "./frontend-rules.mjs";
import { stageFeedback } from "./feedback-release.mjs";
import { studioRoute } from "./studio/routes.mjs";

const key = (user, project) =>
  "khp/studio-view/1/" + JSON.stringify([user, project]);
export function localProject(user, project) {
  try {
    return JSON.parse(localStorage.getItem(key(user, project))) || {};
  } catch {
    return {};
  }
}
function put(user, project, patch) {
  localStorage.setItem(
    key(user, project),
    JSON.stringify({ ...localProject(user, project), ...patch }),
  );
}
export function switchModule(d, id, flags) {
  const p = d.projects.find((p) => p.id === id);
  if (!p || !d.spaces?.["p:" + id]?.manage)
    throw Error("Ask a project lead to manage modules.");
  put(d.user, id, { flags: { ...p.moduleFlags, ...flags } });
}
function planFor(view, project, person, record) {
  const lookup = (name) => {
    const ids = project.participants.filter(
      (id) => view.people[id]?.name === name,
    );
    return ids.length === 1 ? ids[0] : "";
  };
  const names = record.assignees || [];
  if (record.primary !== person && record.fallback !== person) return;
  if (record.primary && !lookup(record.primary)) return;
  return {
    owner: lookup(record.primary),
    studioAssignees: names.map(lookup).filter(Boolean),
    studioSupervisor: lookup(record.supervisor),
  };
}
export function frontendView(view) {
  if (!view || view.browserDemo) return view;
  const items = [],
    plans = new Map();
  const projects = view.projects.map((p) => {
    const local = localProject(view.user, p.id);
    const moduleFlags = { writer: true, flow: true, ...local.flags };
    const rights = projectAccess(view, p, view.user, moduleFlags);
    // A client-side decision can only restrict a service grant.
    for (const kind of ["flow", "writer", "story"]) {
      if (
        p.moduleRights[kind] === "Off" ||
        (p.moduleRights[kind] === "View" && rights[kind] === "Edit")
      )
        rights[kind] = p.moduleRights[kind];
    }
    if (rights.writer !== "Off") items.push(...(local.items || []));
    plans.set(p.id, { p, local });
    return { ...p, moduleFlags, moduleRights: rights };
  });
  const tasks = view.tasks.map((t) => {
    const config = plans.get(t.project);
    const id = t.studioId || t.id,
      record = config?.local.plans?.[id];
    if (!record || Object.hasOwn(t, "studioAssignees")) return t;
    const fields = planFor(
      view,
      config.p,
      view.people[t.owner]?.name || "",
      record,
    );
    return fields ? { ...t, ...fields } : t;
  });
  return {
    ...view,
    projects,
    tasks,
    itemMessages: items.map((m) => ({
      ...m,
      taskId: tasks.find(
        (t) => t.project === m.project && (t.studioId || t.id) === m.task,
      )?.id,
    })),
  };
}
export function supplementDesk(data, snapshot) {
  const { project } = data.portal;
  const p = snapshot.projects.find((x) => x.id === project);
  if (!p) throw Error("Project unavailable.");
  const local = localProject(snapshot.user, project);
  const suite = data.suite["p/" + project];
  Object.assign(suite, p.moduleFlags);
  for (const u of p.participants) {
    const { writer, flow } = projectAccess(snapshot, p, u, {});
    const name = snapshot.people[u]?.name;
    if (name && suite.roles[name]) suite.roles[name] = { writer, flow };
  }
  for (const row of data.tasks) {
    const record = local.plans?.[row.id];
    if (record && planFor(snapshot, p, row.owner, record)) {
      row.assignees = record.assignees.filter((n) => data.people.includes(n));
      row.owner = record.primary;
      if (data.people.includes(record.supervisor))
        row.supervisor = record.supervisor;
    }
    const t = snapshot.tasks.find(
      (t) => t.project === project && (t.studioId || t.id) === row.id,
    );
    if (t?.review === "Changes requested" && row.status !== "Complete")
      row.status = "Returned";
  }
  if (p.moduleRights.writer !== "Off")
    data.messages.push(
      ...(local.items || []).filter(
        (m) => !data.messages.some((x) => x.id === m.id),
      ),
    );
  return data;
}
export function rememberPlans(data, user, view) {
  const { actor, project } = data.portal;
  const prior = localProject(user, project).plans || {};
  const plans = {};
  for (const row of data.tasks) {
    if (!row.parent) continue;
    const primary = row.owner || "";
    const previous = view?.tasks.find(
      (t) => t.project === project && (t.studioId || t.id) === row.id,
    );
    const fallback =
      primary ||
      view?.people[previous?.owner]?.name ||
      prior[row.id]?.fallback ||
      actor;
    plans[row.id] = {
      primary,
      fallback,
      supervisor: row.supervisor,
      assignees: [
        ...new Set([primary, ...(row.assignees || [])].filter(Boolean)),
      ],
    };
  }
  const pending = (data.feedbackQueue || []).filter(
    (r) => r.by === actor && r.scope === "p/" + project && r.board,
  );
  const due = pending.length
    ? Math.min(...pending.map((r) => Number(r.item.created) + 3600000))
    : null;
  put(user, project, { plans, due });
}
export function rememberItem(data, user, message) {
  const { project, actor } = data.portal;
  const local = localProject(user, project),
    items = local.items || [],
    ref = message.reference;
  if (
    !ref?.assetKey ||
    !ref.portalBoard ||
    ref.scope !== "p/" + project ||
    message.postChannels?.length ||
    message.direct
  )
    throw Error("Choose a linked asset.");
  if (!items.some((m) => m.id === message.id)) {
    const route = studioRoute({
      project,
      module: "writer",
      script: ref.portalBoard,
      item: ref.assetKey,
      source: ref.id,
    });
    items.push({
      ...message,
      project,
      task: message.task || project,
      by: actor,
      author: user,
      at: Date.now(),
      studioSource: { route },
    });
    put(user, project, { items });
  }
  return items.find((m) => m.id === message.id);
}
const running = new Set();
// The browser may release only the signed-in author's saved project work.
// The service already validates membership and document revisions.
export async function releaseOwnFeedback(view, endpoint, request) {
  if (!view || view.browserDemo) return;
  for (const p of view.projects) {
    const id = key(view.user, p.id);
    const due = localProject(view.user, p.id).due;
    if (
      !due ||
      Date.now() < due ||
      running.has(id) ||
      p.moduleRights.flow !== "Edit"
    )
      continue;
    running.add(id);
    try {
      const query = new URLSearchParams(endpoint.split("?")[1]);
      query.set("project", p.id);
      const get = async (kind) => {
        const res = await request("/studio-api/" + kind + "?" + query, {
          headers: { "x-portal-studio": "1" },
          cache: "no-store",
        });
        if (!res.ok) throw Error("Workspace unavailable.");
        return res.json();
      };
      const snapshot = await get("state");
      if (!snapshot.data?.portal || snapshot.data.portal.browserDemo) continue;
      const data = supplementDesk(snapshot.data, view);
      const sources = new Map();
      let changed = false;
      for (const row of data.feedbackQueue || []) {
        if (
          row.by !== data.portal.actor ||
          row.scope !== "p/" + p.id ||
          !row.board ||
          Date.now() - row.item?.created < 3600000
        )
          continue;
        query.set("scope", row.scope);
        query.set("kind", "flow");
        query.set("flow", row.board);
        if (!sources.has(row.board))
          sources.set(row.board, (await get("module")).data);
        if (
          stageFeedback(
            snapshot,
            sources.get(row.board),
            data.portal.boards,
            p.id,
            row,
          )
        )
          changed = true;
      }
      if (changed) {
        data.messages = data.messages.filter((m) => m.channel !== "Item only");
        query.delete("scope");
        query.delete("kind");
        query.delete("flow");
        const res = await request("/studio-api/state?" + query, {
          method: "PUT",
          headers: {
            "x-portal-studio": "1",
            "content-type": "application/json",
          },
          body: JSON.stringify(snapshot),
        });
        if (!res.ok) continue;
      }
      rememberPlans(data, view.user, view);
    } catch {
      // Keep the wake-up time for the next workspace read after a conflict.
    } finally {
      running.delete(id);
    }
  }
}
