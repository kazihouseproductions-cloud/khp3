// @ts-check
import { use, pick } from "./shared";
import { day } from "./business-date.mjs";
import { TaskMark } from "./task-mark";
import { taskStatus } from "./task-status.mjs";

export function TaskSymbol({ task, small = false, decorative = false }) {
  const { d, now } = use();
  const label = taskStatus(
    task,
    pick(d.projects, task.project)?.done,
    day(now),
  );
  return <TaskMark label={label} small={small} decorative={decorative} />;
}
