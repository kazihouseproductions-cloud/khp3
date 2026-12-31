// Shared by the React UI and its in-browser demo. No service imports this file.
export function projectAccess(
  d,
  p,
  user = d.user,
  flags = p.moduleFlags || {},
) {
  const space = d.spaces?.["p:" + p.id];
  const groups = space?.groups?.filter((g) => g.members.includes(user)) || [];
  const lead =
    p.managers.includes(user) ||
    space?.settings?.supervisor === user ||
    groups.some((g) => g.lead === user);
  const grants = groups.map((g) => g.roles?.[user]).filter(Boolean);
  const limited = grants.filter((r) => r.tabs);
  const tabs =
    lead || !limited.length
      ? null
      : [...new Set(limited.flatMap((g) => g.tabs))];
  const level = (kind) => {
    if (flags[kind] === false) return "Off";
    if (lead) return "Edit";
    if (!grants.length) return "View";
    const eligible = limited.length
      ? limited.filter((g) => g.tabs.some((t) => t.startsWith(kind + "/")))
      : grants;
    return eligible.some((g) => g[kind] === "Edit")
      ? "Edit"
      : eligible.some((g) => g[kind] === "View")
        ? "View"
        : "Off";
  };
  const writer = level("writer"),
    flow = level("flow");
  return {
    writer,
    flow,
    story: tabs && !tabs.includes("flow/story") ? "Off" : flow,
    tabs,
  };
}

export function taskParent(d, t, plans = {}) {
  return (
    plans[t.id]?.parent ??
    d.production?.[t.project]?.jobs?.[t.id]?.parent ??
    t.parent
  );
}
export function episodePercent(d, tasks, plans = {}) {
  if (!tasks.length) return 0;
  const done = new Map(d.projects.map((p) => [p.id, p.done]));
  return Math.round(
    tasks.reduce((total, t) => {
      if (t.phase === done.get(t.project)) return total + 100;
      const raw =
        plans[t.id]?.progress ??
        d.production?.[t.project]?.jobs?.[t.id]?.progress ??
        t.progress;
      const checks = t.checks || [];
      const value =
        raw != null && raw !== ""
          ? Number(raw)
          : checks.length
            ? (100 * checks.filter((c) => c[1]).length) / checks.length
            : 0;
      return total + Math.max(0, Math.min(100, value || 0));
    }, 0) / tasks.length,
  );
}

// Stage snapshots remain part of planning history. Only the last delivery of
// completed work can earn footage, with one allocation across its owners.
export function deliveryCredit(task, project, plan = {}, person) {
  const seconds = Number(plan.seconds ?? task.seconds);
  if (
    !project ||
    task.phase !== project.done ||
    !(seconds > 0) ||
    !Number.isFinite(seconds)
  )
    return null;
  const history = task.history || [];
  const at =
    task.deliveries?.at(-1)?.at ||
    task.submitted ||
    history.find((h) => h.kind === "Submitted")?.at ||
    task.completed ||
    task.completedAt ||
    history.find(
      (h) =>
        h.kind === "Task completed" || h.text?.endsWith(" → " + project.done),
    )?.at;
  if (!at) return null;
  const valid = (ids) => [
    ...new Set(ids.filter((id) => project.participants.includes(id))),
  ];
  let who = valid([task.finalStageOwner || plan.stageOwner]);
  if (!who.length)
    who = valid(task.finalAssignees || plan.finalAssignees || []);
  if (!who.length)
    who = valid([
      task.owner,
      ...(task.studioAssignees || []),
      ...(plan.helpers || []),
    ]);
  if (!who.includes(person)) return null;
  return {
    t: task,
    at,
    stage: plan.stage || task.stage || "Unspecified",
    level: plan.level || task.level || "Unspecified",
    seconds: seconds / who.length,
    hours: (+plan.hours || 0) / who.length,
  };
}

export function assignedReviewer(d, t) {
  const p = d.projects.find((p) => p.id === t.project);
  return (
    !!p &&
    (t.studioSupervisor
      ? t.studioSupervisor === d.user
      : p.approvers.includes(d.user))
  );
}

export const childrenOpen =
  "Complete every child task before finalizing its parent.";
export function workError(
  d,
  a,
  plans = {},
  task = d.tasks?.find((t) => t.id === (a.task || a.delivery?.task)),
) {
  if (!task) return "";
  const p = d.projects.find((x) => x.id === task.project);
  if (!p) return "";
  if (
    ((a.op === "review" && a.status === "Submitted") || a.delivery?.task) &&
    (!task.owner || !task.due)
  )
    return "Assign an owner and a due date before submitting for review.";
  if (
    !["move", "task"].includes(a.op) ||
    a.phase !== p.done ||
    task.phase === p.done
  )
    return "";
  if (
    d.tasks.some(
      (t) =>
        t.project === task.project &&
        taskParent(d, t, plans) === task.id &&
        t.phase !== p.done,
    )
  )
    return childrenOpen;
  if (
    task.review !== "Approved" &&
    !(task.review === "Submitted" && canFinalize(d, task, p, plans))
  )
    return "Submit and approve the work before finalizing.";
  if (!d.admin && !canFinalize(d, task, p, plans))
    return "Only the studio owner or an authorized supervisor can finalize this task.";
  return "";
}
function canFinalize(d, t, p, plans) {
  const lead = t.studioSupervisor || plans[t.id]?.supervisor || p.approvers[0];
  return lead === d.user && d.rights.includes("approve");
}
