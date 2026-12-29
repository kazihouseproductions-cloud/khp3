import { notificationHistory } from "./updates.mjs";
import { view } from "./model.mjs";
import { personKeys } from "./organization.mjs";

// Preserve earlier task and report notifications alongside their source write.
// Store pointers. Rebuild labels and re-check current source access on every read.
export function retainHistory(before, next) {
  if (!next.deployed) return;
  const changed = (old, items) => {
    const prior = new Map(old.map((x) => [x.id, x]));
    return new Set(
      items
        .filter((x) => JSON.stringify(prior.get(x.id)) !== JSON.stringify(x))
        .map((x) => x.id),
    );
  };
  const tasks = changed(before.tasks, next.tasks),
    reports = changed(before.reports, next.reports);
  if (!tasks.size && !reports.size) return;
  for (const k of personKeys(next.organization)) {
    const v = view(next, k);
    v.tasks = v.tasks.filter((t) => tasks.has(t.id));
    v.reports = v.reports.filter((r) => reports.has(r.id));
    if (!v.tasks.length && !v.reports.length) continue;
    const rows = notificationHistory({
      ...v,
      posts: [],
      files: [],
      earlierUpdates: [],
    });
    for (const x of rows) {
      if (!x.at || ["Due today", "Overdue"].includes(x.kind)) continue;
      const entries = ((next.notices ??= {})[k] ??= {});
      entries[x.id] ??= {
        id: x.id,
        at: x.at,
        by: x.by,
        task: x.task,
        request: x.request,
        kind: x.kind,
        anchor: x.anchor,
      };
    }
  }
}
