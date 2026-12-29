import assert from "node:assert/strict";
import { test } from "node:test";
import { seed } from "./seed.mjs";
import { addExamples } from "./examples.mjs";
import { apply, view } from "./model.mjs";
import {
  notificationHistory,
  notificationGroup,
  filterNotifications,
  updates,
} from "./updates.mjs";

const fixture = () => {
  const d = seed();
  addExamples(d);
  return d;
};
const rows = (d, u, tab = "All", group = "") => {
  const v = view(d, u);
  return filterNotifications(
    notificationHistory(v),
    new Set(v.read),
    tab,
    group,
  );
};
const mark = (d, u, items) =>
  apply(d, u, { op: "read", ids: items.map((x) => x.id) });
const ids = (items) => items.map((x) => x.id);

test("All notifications includes read threads, keeps newest first and leaves project badges clear", () => {
  const d = fixture();
  const before = rows(d, "th");
  const item = rows(d, "th", "Unread", "Messages").find(
    (x) => x.post && !x.action,
  );
  assert.ok(item);
  assert.equal(new Set(ids(before)).size, before.length);
  assert.ok(before.every((r, i) => i === 0 || r.at <= before[i - 1].at));
  const other = ids(rows(d, "aa", "Unread"));
  mark(d, "th", [item, item]);
  assert.deepEqual(ids(rows(d, "th")), ids(before));
  assert.ok(!ids(rows(d, "th", "Unread")).includes(item.id));
  assert.ok(!ids(updates(view(d, "th"))).includes(item.id));
  assert.deepEqual(ids(rows(d, "aa", "Unread")), other);
});

test("filtering and acknowledging an inbox never resolves a pending action or consumes another source", () => {
  const d = fixture();
  const previous = ids(rows(d, "th", "Unread", "Tasks"));
  const waiting = rows(d, "th", "Needs action", "Reports");
  assert.ok(waiting.length > 0 && previous.length > 0);
  mark(d, "th", rows(d, "th", "Unread", "Reports"));
  assert.equal(rows(d, "th", "Unread", "Reports").length, 0);
  assert.deepEqual(ids(rows(d, "th", "Needs action", "Reports")), ids(waiting));
  assert.deepEqual(ids(rows(d, "th", "Unread", "Tasks")), previous);
  const inbox = rows(d, "th");
  const categories = ["Files", "Tasks", "Messages", "Reports"];
  assert.deepEqual(
    categories.flatMap((group) => ids(rows(d, "th", "All", group))).sort(),
    ids(inbox).sort(),
  );
  mark(d, "th", inbox);
  assert.equal(rows(d, "th", "Unread").length, 0);
  assert.deepEqual(
    ids(updates(view(d, "th"))),
    ids(rows(d, "th", "Needs action")),
  );
});

test("a read receipt cannot restore a revoked file or private request", () => {
  const d = fixture();
  const item = rows(d, "th").find((x) => x.request);
  assert.ok(item);
  assert.ok(!ids(rows(d, "lk")).includes(item.id));
  apply(d, "aa", {
    op: "upload",
    project: "paint",
    blob: "sample-blob",
    name: "sample.png",
    size: 12,
  });
  const file = rows(d, "lk", "All", "Files").find(
    (x) => x.text === "sample.png",
  );
  assert.ok(file);
  mark(d, "lk", [file, item]);
  apply(d, "th", {
    op: "organization",
    version: view(d, "th").orgVersion,
    kind: "access",
    id: "user:lk",
    value: { rules: { paint: "deny" } },
  });
  assert.ok(!ids(rows(d, "lk")).includes(file.id));
  assert.ok(!ids(rows(d, "lk")).includes(item.id));
});

test("muting routine posts still allows mentions and direct messages in both views", () => {
  const d = seed();
  apply(d, "nt", { op: "prefs", value: { directOnly: true } });
  apply(d, "aa", { op: "post", project: "head", text: "Routine note" });
  apply(d, "aa", {
    op: "post",
    project: "head",
    text: "@Nadia Tariq please check",
  });
  apply(d, "aa", { op: "post", project: "dm:aa:nt", text: "Private question" });
  for (const list of [rows(d, "nt"), updates(view(d, "nt"))]) {
    assert.ok(!list.some((x) => x.text === "Routine note"));
    assert.ok(
      list.some((x) => x.kind === "Mention" && x.text.includes("please check")),
    );
    assert.ok(
      list.some(
        (x) => x.kind === "Direct message" && x.text === "Private question",
      ),
    );
    assert.ok(
      list.every((x) =>
        ["Reports", "Messages", "Tasks", "Files"].includes(
          notificationGroup(x),
        ),
      ),
    );
  }
});
