// @ts-check
import { taskStatus } from "./task-status.mjs";
import { day } from "./business-date.mjs";
import { scopes } from "./module-model.mjs";

// Both editors can use the existing board service. Only the original
// present/connections format is writable in Canvas. Uninitialized project
// Mood boards and Writer snapshots keep their original editor.
export function isCanvas(doc) {
  return (
    !!doc &&
    !doc.writer &&
    Array.isArray(doc.present?.items) &&
    Array.isArray(doc.present?.connections)
  );
}
export function canvasAccess(project) {
  const rights = project?.moduleRights;
  if (
    !rights ||
    !["View", "Edit"].includes(rights.writer) ||
    (rights.tabs && !rights.tabs.includes("writer/mood"))
  )
    return "Off";
  return rights.writer;
}
export function canvasProjects(d) {
  const visible = new Set(
    scopes(d)
      .filter((s) => s.id.startsWith("p:"))
      .map((s) => s.id.slice(2)),
  );
  return d.projects.filter(
    (p) => visible.has(p.id) && canvasAccess(p) !== "Off",
  );
}
export function initialCanvas(board) {
  return {
    op: "creative",
    project: board.project,
    id: board.id,
    expected: 0,
    doc: {
      title: board.name,
      revision: 1,
      present: { items: [], connections: [] },
    },
  };
}
export function canvasSnapshot(record, revision) {
  const present = structuredClone(record.history.present);
  for (const item of present.items) {
    if (item.image?.assetVersionId) item.image.src = "";
    // Labels and status always come from the visitor's current task projection.
    if (item.projectRef?.kind === "Task") item.title = "Project task";
  }
  return { title: record.title, revision: revision + 1, present };
}
export function canvasTasks(d, board) {
  const done = d.projects?.find((p) => p.id === board.project)?.done;
  const jobs = new Map(
    d.tasks
      .filter((t) => t.project === board.project && !t.restricted)
      .map((t) => [t.id, t]),
  );
  const result = Object.create(null);
  for (const { card, target } of board.pins || []) {
    const task = target.kind === "Task" && jobs.get(target.id);
    if (task)
      result[card] = {
        title: task.title,
        status: taskStatus(task, done, day()),
      };
  }
  return result;
}
