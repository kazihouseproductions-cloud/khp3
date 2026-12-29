import { test } from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import { readTasks, writeTasks } from "./cutroom-file.mjs";
import {
  safeLink,
  seconds,
  taskAction,
  moveRange,
  datePlan,
  parentAllowed,
  taskTree,
  scoreAttempts,
  scoreWorkbook,
  csv,
  routedPosts,
} from "./desk-data.mjs";

const a = {
  id: "a",
  project: "p",
  owner: "n",
  title: "Layout",
  phase: "Open",
  start: "2026-12-31",
  due: "2027-01-02",
  checks: [
    ["Draw", true],
    ["Block", false],
  ],
};
const b = { ...a, id: "b", title: "Color", phase: "Done" };
const c = { ...a, id: "c", title: "Scene", checks: [] };
const projects = [{ id: "p", done: "Done" }];

test("Task edits preserve linked versions without sending local metadata, delivery history or permissions", () => {
  const payload = taskAction(
    {
      ...a,
      version: 2,
      file: "sheet",
      deliveries: [{}],
      helpers: ["b"],
      review: "Submitted",
      manage: true,
    },
    { owner: "s" },
  );
  assert.equal(payload.op, "task");
  assert.equal(payload.task, "a");
  assert.equal(payload.owner, "s");
  assert.equal(payload.version, 2);
  assert.equal(payload.file, "sheet");
  assert.deepEqual(payload.checks, a.checks);
  for (const key of ["deliveries", "helpers", "review", "manage", "id"])
    assert.ok(!(key in payload));
});
test("Date moves retain span across year changes and support one-ended work", () => {
  assert.deepEqual(moveRange(a, "2027-01-04"), {
    start: "2027-01-04",
    due: "2027-01-06",
  });
  assert.deepEqual(moveRange({ due: "2028-02-28" }, "2028-02-29"), {
    start: "",
    due: "2028-02-29",
  });
  assert.deepEqual(moveRange({ start: "2026-07-01" }, "2026-06-30"), {
    start: "2026-06-30",
    due: "",
  });
});
test("Managers record extensions and owners request them. Pending and past extensions stay blocked", () => {
  const range = { due: "2027-01-03" },
    today = "2027-01-01";
  assert.equal(datePlan(a, range, true, today), "extend");
  assert.equal(datePlan(a, range, false, today), "request");
  assert.equal(datePlan(a, range, false, "2027-01-04"), "past");
  assert.equal(datePlan(a, { due: today }, false, today), "restricted");
  assert.equal(datePlan(a, { due: today }, true, today), "save");
  assert.equal(
    datePlan({ ...a, extensions: [{ status: "Pending" }] }, range, true, today),
    "pending",
  );
});
test("A parent must resolve in the same visible project and cannot complete a cycle", () => {
  const plans = { a: { parent: "b" }, b: { parent: "c" } };
  assert.equal(parentAllowed([a, b, c], plans, c, "a"), false);
  assert.equal(parentAllowed([a, b, c], plans, a, "a"), false);
  assert.equal(parentAllowed([a, b, c], plans, a, "b"), true);
  assert.equal(parentAllowed([a, b, c], plans, a, "gone"), false);
  assert.equal(
    parentAllowed([a, b, { ...c, project: "other" }], plans, b, "c"),
    false,
  );
});
test("Progress, footage and costs roll up independently. An explicit zero overrides a total", () => {
  const plans = {
    a: { parent: "c", hours: 2, cost: 10, seconds: 5 },
    b: { parent: "c", hours: 3, cost: 5, seconds: 7 },
    c: { hours: "0" },
  };
  const tree = taskTree([a, b, c], plans, projects);
  assert.deepEqual(tree.totals.get("c"), {
    hours: 0,
    cost: 15,
    progress: 75,
    seconds: 12,
  });
  assert.equal(tree.children.get("c").length, 2);
  assert.equal(
    taskTree([a, b, c], { ...plans, c: { progress: 30 } }, projects).totals.get(
      "c",
    ).progress,
    30,
  );
});
test("Footage parses seconds and clock format and rejects non-finite or malformed input", () => {
  assert.equal(seconds("1:02.5"), 62.5);
  assert.equal(seconds("30"), 30);
  assert.equal(seconds(""), 0);
  for (const bad of ["1:65", "-2", "bad", "0:60", "Infinity"])
    assert.throws(() => seconds(bad));
});
test("Score preview handles early, late, forgiven, manual zero and no attempts without mutating history", () => {
  const rows = [
    { id: "one", date: "2026-09-02", due: "2026-09-04" },
    { id: "two", date: "2026-09-07", due: "2026-09-04" },
  ];
  assert.equal(scoreAttempts(rows).final, 90);
  assert.equal(scoreAttempts(rows, { exclude: ["two"] }).final, 110);
  assert.equal(scoreAttempts(rows, { override: 0 }).final, 0);
  assert.equal(scoreAttempts(rows, { due: "2026-09-07" }).final, 105);
  assert.equal(scoreAttempts([]).final, null);
  assert.equal(rows[1].due, "2026-09-04");
});
test("Equation workbook escapes names, uses date cells, and excludes forgiven attempts from averages", () => {
  const items = [
    { id: "a", date: "2026-09-05", due: "2026-09-04" },
    { id: "b", date: "2026-09-05", due: "2026-09-05" },
  ];
  const xml = scoreWorkbook([
    {
      title: "<task> & field",
      owner: "=A1",
      ...scoreAttempts(items, { exclude: ["a"] }),
    },
  ]);
  assert.match(xml, /&lt;task&gt; &amp; field/);
  assert.match(xml, /String">=A1/);
  assert.match(xml, /ss:Type="DateTime"/);
  assert.match(xml, /AVERAGE\(R\[-1\]C\[-2\]:RC\[-2\]\)/);
  assert.match(xml, /90<\/Data><\/Cell><Cell\/>/);
});
test("Spreadsheet text is quoted, formula prefixes neutralized and foreign resource schemes rejected", () => {
  assert.equal(
    csv([["=2+2", '"a,b"', " @ref"]]),
    '\ufeff"\'=2+2","""a,b""","\' @ref"',
  );
  assert.equal(safeLink("https://example.org"), "https://example.org/");
  for (const x of [
    "javascript:alert(1)",
    "data:x",
    "//example.org",
    "https://u:p@example.org",
  ])
    assert.equal(safeLink(x), "");
});
test("Rules only match messages from their selected conversation or thread", () => {
  const messages = [
    { id: "m", project: "p", text: "FRAME", author: "x" },
    { id: "other", project: "dm:x:y", text: "frame", author: "x" },
    { id: "reply", parent: "m", project: "p", text: "done", author: "y" },
  ];
  const rule = { id: "r", source: "p", contains: "frame" };
  assert.deepEqual(routedPosts(messages, [rule, rule]), [messages[0]]);
  assert.deepEqual(
    routedPosts(messages, [{ ...rule, contains: "", thread: "m" }]),
    [messages[0], messages[2]],
  );
});
test("Cutroom exchange updates selected existing tasks only, with completion and unrelated content preserved", () => {
  const doc = new Y.Doc();
  doc.getMap("meta").set("title", "Example");
  doc
    .getMap("conversationTasks")
    .set("r", { id: "r", title: "Draft", dueDate: "invalid", other: 17 });
  doc.getMap("conversationTasks").set("s", { id: "s", title: "Keep" });
  doc.getText("script").insert(0, "Scene 42");
  const original = JSON.stringify({
    format: "cutroom-project",
    unknown: 1,
    update: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"),
  });
  const read = readTasks(original);
  assert.equal(read.title, "Example");
  assert.equal(read.tasks[0].due, "");
  const changed = writeTasks(original, [
    {
      ...read.tasks[0],
      title: "Final",
      owner: "Nadia",
      due: "2027-01-03",
      done: true,
    },
  ]);
  const next = readTasks(changed);
  assert.equal(next.tasks[0].title, "Final");
  assert.equal(next.tasks[0].owner, "Nadia");
  assert.equal(next.tasks[0].done, true);
  assert.equal(next.tasks[1].title, "Keep");
  assert.equal(JSON.parse(changed).unknown, 1);
  const copy = new Y.Doc();
  Y.applyUpdate(copy, Buffer.from(JSON.parse(changed).update, "base64"));
  assert.equal(copy.getText("script").toString(), "Scene 42");
  assert.equal(copy.getMap("conversationTasks").get("r").other, 17);
  assert.equal(readTasks(original).tasks[0].title, "Draft");
  assert.throws(() => readTasks('{"format":"wrong"}'));
  assert.throws(() => readTasks("invalid"));
});
