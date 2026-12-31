// @ts-check
import { taskStatus } from "./task-status.mjs";
// Assignment filters are broader than edit rights. Only the primary owner
// and existing managers can change the task or move its phase.
export function assignedTo(task, person) {
  return !!person && (task.owner === person || !!task.studioAssignees?.includes(person));
}

export function studioAssignments(project, owner, others, supervisor) {
  const assignees = owner
    ? [...new Set([owner, ...others.filter((k) => project.participants.includes(k))])]
    : [];
  return {
    studioAssignees: assignees,
    studioSupervisor: project.participants.includes(supervisor) ? supervisor : "",
  };
}
export function taskView(task, project) {
  if (task.phase === project.done) return "Complete";
  if (task.review === "Changes requested") return "Active";
  const status = taskStatus(task, project.done, "");
  return ["Submitted", "Approved"].includes(task.review) ||
    ["In review", "Approved"].includes(status)
    ? "Review"
    : "Active";
}

// Lead and reviewer eligibility comes from the visible project projection.
export function supervisorKeys(project, owner, lead) {
  const eligible = new Set([
    lead,
    ...(project.managers || []),
    ...(project.approvers || []),
  ]);
  return project.participants
    .filter((k) => k !== owner && eligible.has(k))
    .sort((a, b) => Number(b === lead) - Number(a === lead));
}

export function validSupervisor(d, project, owner, candidate) {
  return (
    !!candidate &&
    !!project &&
    supervisorKeys(
      project,
      owner,
      d.spaces?.["p:" + project.id]?.settings?.supervisor,
    ).includes(candidate)
  );
}

export function filterChoices(choices, query) {
  const tokens = query.trim().toLowerCase().split(/\s+/);
  return choices.filter(([, label, detail]) => {
    const text = [label, detail].join(" ").toLowerCase();
    return tokens.every((word) => text.includes(word));
  });
}
