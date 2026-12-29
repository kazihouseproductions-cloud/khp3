// @ts-check
import { use, pick } from "./shared";
import { day } from "./seed.mjs";
import { taskStatus, taskMarks } from "./task-status.mjs";

export function TaskSymbol({ task, small = false, decorative = false }) {
  const { d, now } = use();
  const label = taskStatus(
    task,
    pick(d.projects, task.project)?.done,
    day(now),
  );
  const { symbol, path } = taskMarks[label];
  return (
    <svg
      viewBox="0 0 24 24"
      className={small ? "taskSymbol taskSymbolSmall" : "taskSymbol"}
      data-status={label}
      data-symbol={symbol}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative || undefined}
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <title>{label}</title>
      <path d={path} />
      {label === "Assigned" && (
        <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
      )}
    </svg>
  );
}
