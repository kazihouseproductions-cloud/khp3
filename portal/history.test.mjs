import test from "node:test";
import assert from "node:assert/strict";
import { view } from "./model.mjs";
import { initialOrganization } from "./organization.mjs";
import { seed } from "./seed.mjs";
import { notificationHistory, updates } from "./updates.mjs";
import { retainHistory } from "./history.mjs";

test("Superseded notices remain navigable in All without an unread badge and disappear with access", () => {
  const d = seed();
  d.deployed = true;
  d.organization = initialOrganization();
  const next = structuredClone(d),
    task = next.tasks[0];
  task.owner = "nt";
  task.due = "2099-01-01";
  task.review = "";
  task.history.unshift({ by: "th", at: 1, text: "Created task" });
  retainHistory(d, next);
  const first = notificationHistory(view(next, "nt")).find(
    (x) => x.task === task.id && x.at === 1,
  );
  assert.ok(first);
  const last = structuredClone(next);
  last.tasks[0].history.unshift({ by: "aa", at: 2, text: "Updated" });
  retainHistory(next, last);
  const v = view(last, "nt");
  assert.ok(notificationHistory(v).find((x) => x.id === first.id)?.earlier);
  assert.equal(
    updates(v).some((x) => x.id === first.id),
    false,
  );
  assert.ok(!view(last, "lk").earlierUpdates.some((x) => x.id === first.id));
  const project = last.projects.find((p) => p.id === task.project);
  (project.rules ??= {})["user:nt"] = "exclude";
  assert.ok(!view(last, "nt").earlierUpdates.some((x) => x.id === first.id));
});
test("Production file events retain the exact version, with no stale work alert", () => {
  const d = seed();
  d.deployed = true;
  d.organization = initialOrganization();
  d.files.push({
    id: "old-file",
    project: "head",
    name: "reel.mov",
    versions: [
      { src: "prior", at: 1, owner: "th" },
      { src: "latest", at: 2, owner: "aa" },
    ],
  });
  const v = view(d, "nt"),
    rows = notificationHistory(v).filter((x) => x.file === "old-file");
  assert.deepEqual(
    rows.map((x) => x.version),
    [2, 1],
  );
  assert.deepEqual(
    updates(v)
      .filter((x) => x.file === "old-file")
      .map((x) => x.id),
    ["latest"],
  );
});
