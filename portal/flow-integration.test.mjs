import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as projection from "./studio/flow-project.mjs";
import { feedbackDue } from "./module-threads.mjs";
import { feedbackReplies, replyDestination } from "./studio/delivery.mjs";
import {
  flowSummary,
  focusFlowSource,
} from "./studio/source/modules/flow/flow-summary.ts";

const clip = {
  id: "shot",
  layerId: "parent",
  name: "01_03",
  start: 20,
  offset: 1,
  speed: 2,
  length: 10,
  active: "v2",
  versions: [
    { id: "v1", mediaId: "old", filename: "old.mov" },
    { id: "v2", mediaId: "new", filename: "new.mov" },
  ],
};
const feedback = {
  id: "f",
  clipId: clip.id,
  versionId: "v1",
  difficulty: 1,
  sourceTime: 7,
  timelineTime: 15,
  created: Date.now() - 3600000,
  authorId: "A",
  author: "A",
  assigneeId: "B",
  text: "Check cut",
  status: "done",
};
function project(f = [feedback], c = [clip]) {
  return { layers: [], clips: c, feedback: f, shots: {}, activity: [] };
}

// The host concatenates these source files. Run the actual dispatch, queue
// and reconciliation functions with in-memory substitutes for UI and storage.
function host() {
  const read = (file) =>
    readFileSync(
      new URL("./studio/source/src/" + file + ".js", import.meta.url),
      "utf8",
    );
  const suite = read("suite");
  const connected = read("connected");
  const slice = (s, start, end) => {
    const i = s.indexOf(start),
      j = s.indexOf(end, i);
    assert.ok(i >= 0 && j > i, start);
    return s.slice(i, j);
  };
  const db = { tasks: [], people: ["A", "B", "C"], messages: [] };
  const prefs = new Map();
  const qStudio = { data: flowSummary(project()) };
  const ctx = {
    ...projection,
    db,
    actor: "A",
    lead: false,
    board: "board1",
    saves: 0,
    notes: [],
    qScope: "p/main",
    qRoute: "flow",
    qKinds: { flow: "SceneFlow" },
    qLead: () => ctx.lead,
    portalMood: null,
    portalTarget: () => ctx.board,
    qParams: new URLSearchParams(),
    window: { qStudio },
    localStorage: {
      getItem: (key) => prefs.get(key),
      setItem: (key, val) => prefs.set(key, val),
      removeItem: (key) => prefs.delete(key),
    },
    deskOpened: 0,
    qPicked: new Set(),
    qPanel: "",
    deskFilter: "Immediate",
    deskDetail: "",
    qFocus: "",
    clearTimeout,
    setTimeout,
    feedbackDue,
    feedbackReplies,
    replyDestination,
    deskProject: () => ({ id: "main", supervisor: "C" }),
    deskEnrich(t, i) {
      if (i.stage) t.stage = i.stage;
      if (i.length) t.seconds = i.length;
    },
    portalMessageReference: (i) => ({ ...i, portalBoard: ctx.board }),
    newQuickTask(title, opts) {
      const t = {
        id: "job" + db.tasks.length,
        title,
        parent: opts.parent,
        owner: opts.owner,
        status: "In progress",
      };
      db.tasks.push(t);
      return t;
    },
    msg: (task, text) => ({ task, text }),
    async save(fn) {
      ctx.saves++;
      if (ctx.fail) return false;
      fn();
      return true;
    },
    note: (text) => ctx.notes.push(text),
    officeForm(title, html, submit) {
      ctx.submit = submit;
      return {
        querySelector: () => ({ remove() {} }),
        querySelectorAll: () => [],
        pick0: { checked: true },
        pick1: { checked: true },
      };
    },
    E: (s) => s,
    option: () => "",
    opts: () => "",
    btn: () => "",
    close() {},
    qSide() {},
    departments: () => ["Art"],
    tget: () => ({ team: "Art" }),
  };
  const code = [
    slice(suite, "const qTime=", "function qRenderModule"),
    slice(suite, "const qFlowKey=", "function qMake("),
    slice(
      connected,
      "async function deskSyncMedia(",
      "function deskStandalone",
    ),
    "Object.assign(globalThis,{qStatus,qSaveMode,qMode,qFlowRows})",
  ].join("\n");
  runInNewContext(code, ctx);
  ctx.sync = async (data = qStudio.data) => {
    qStudio.data = data;
    await ctx.qSync(data);
  };
  return ctx;
}

test("initial delivery maps review state and keeps the note's take and current frame", async () => {
  const h = host();
  await h.sync();
  const [group, child] = h.db.tasks;
  assert.equal(h.db.tasks.length, 2);
  assert.equal(group.origin.link, "shot");
  assert.equal(group.origin.version, "v2");
  assert.equal(group.status, "In progress");
  assert.equal(child.parent, group.id);
  assert.equal(child.status, "Submitted");
  assert.equal(child.origin.capturedTime, 15);
  assert.equal(child.origin.sourceTime, 7);
  assert.equal(child.origin.time, 23);
  assert.equal(child.origin.url, "old");
  assert.equal(h.qStatus("f").status, "done");
  assert.ok(!("replies" in child.origin));
  assert.equal(h.db.messages.length, 0);
  await h.sync();
  assert.equal(h.saves, 1);
});

test("a recut updates take, timing, scene and difficulty while preserving manual edits", async () => {
  const h = host();
  await h.sync();
  const [group, child] = h.db.tasks;
  h.qSaveMode("Manually");
  group.seconds = 9;
  child.title = "Customized";
  const recut = { ...clip, name: "02_04", start: 0, length: 12 };
  const updated = { ...feedback, text: "Changed", difficulty: 4 };
  await h.sync(flowSummary(project([updated], [recut])));
  assert.equal(group.title, "02_04");
  assert.equal(group.seconds, 9);
  assert.equal(child.title, "Customized");
  assert.equal(child.shot, "4");
  assert.equal(child.level, "4");
  assert.equal(child.scene, "2");
  assert.match(child.caption, /02_04 · 0:03.00/);
  child.caption = "Do not replace";
  await h.sync(
    flowSummary(project([{ ...updated, versionId: "v2" }], [recut])),
  );
  assert.equal(child.origin.version, "v2");
  assert.equal(child.caption, "Do not replace");
  await h.sync(
    flowSummary(project([{ ...updated, versionId: "gone" }], [recut])),
  );
  assert.equal(child.origin.unavailable, true);
  assert.ok(!h.qStatus("f"));
  await h.sync(flowSummary(project([], [])));
  assert.equal(group.origin.unavailable, true);
  await h.sync(flowSummary(project()));
  assert.equal(h.db.tasks.length, 2);
  assert.ok(!group.origin.unavailable && !child.origin.unavailable);
});

test("manual delivery revalidates publication, actor and current review at send time", async () => {
  const h = host(),
    data = h.window.qStudio.data;
  h.qSaveMode("Manually");
  await h.sync();
  assert.equal(h.db.tasks.length, 0);
  const input = {
    pick0: true,
    delivery: "Manually",
    who0: "C",
    group: "Individual",
  };
  h.qBatch(data.items, true);
  data.items[0].status = "draft";
  await h.submit(input);
  assert.equal(h.db.tasks.length, 0);
  data.items[0].status = "done";
  data.items[0].authorId = "B";
  h.qBatch(data.items, true);
  await h.submit(input);
  assert.equal(h.db.tasks.length, 0);
  h.lead = true;
  h.qBatch(data.items, true);
  await h.submit(input);
  const [task] = h.db.tasks;
  assert.equal(h.deskFilter, "All tasks");
  assert.equal(task.status, "Submitted");
  assert.equal(h.qStatus("f").assigneeId, "C");
  data.items[0].status = "complete";
  await h.sync();
  assert.equal(task.status, "Submitted");
  assert.equal(task.origin.requestedStatus, "Complete");
  task.status = "Complete";
  await h.sync();
  assert.ok(!task.origin.requestedStatus);
  data.items[0].status = "pending";
  await h.sync();
  assert.equal(task.status, "Complete");
  assert.equal(task.origin.requestedStatus, "In progress");
});

test("delayed rows and preferences isolate documents, including unanchored notes", async () => {
  const h = host();
  const now = Date.now();
  const notes = [
    {
      ...feedback,
      clipId: "",
      versionId: "",
      created: now,
      replies: [{ text: "private" }],
    },
    { ...feedback, id: "draft", clipId: "", versionId: "", status: "draft" },
    { ...feedback, id: "other", authorId: "B" },
    { ...feedback, id: "removed", clipId: "gone" },
  ];
  const data = flowSummary(project(notes));
  await h.sync(data);
  h.board = "board2";
  await h.sync();
  assert.equal(h.db.tasks.length, 0);
  assert.equal(h.db.feedbackQueue.length, 2);
  assert.ok(h.db.feedbackQueue.every((r) => !("replies" in r.item)));
  h.qSaveMode("Manually");
  await h.sync();
  assert.equal(h.db.feedbackQueue.length, 1);
  assert.equal(h.db.feedbackQueue[0].board, "board1");
  h.board = "board1";
  assert.equal(h.qMode(), "After 1 hour");
  h.qSaveMode("Immediately");
  await h.sync();
  assert.equal(h.db.tasks.length, 1);
  assert.equal(h.db.tasks[0].parent, "main");
  assert.equal(h.db.tasks[0].origin.id, "f");
  assert.equal(h.db.feedbackQueue.length, 0);
  h.board = "board2";
  assert.equal(h.qMode(), "Manually");
  await h.sync(flowSummary(project([], [])));
  assert.ok(!h.db.tasks[0].origin.unavailable);
});

test("retries never redirect a private reply to a new recipient or a public channel", async () => {
  const h = host();
  const data = h.window.qStudio.data;
  const item = data.items[0];
  h.lead = true;
  const r = { text: "check", authorId: "A", createdAt: 2 };
  item.replies = [r, { ...r, text: "another" }, { ...r, draft: true }];
  h.fail = true;
  await assert.rejects(h.deskSyncMedia(data, {}));
  h.fail = false;
  item.owner = "C";
  await assert.rejects(h.deskSyncMedia(data, {}), /destination changed/);
  assert.ok(h.window.qStudio.replyIssue);
  assert.equal(h.db.messages.length, 0);
  item.owner = "B";
  await h.deskSyncMedia(data, {});
  await h.deskSyncMedia(data, {});
  assert.equal(h.db.messages.length, 2);
  assert.equal(new Set(h.db.messages.map((m) => m.id)).size, 2);
  assert.ok(
    h.db.messages.every((m) => m.direct[1] === "B" && !m.reference.replies),
  );
  const prior = structuredClone(data);
  await h.sync();
  item.replies.push({ ...r, id: "uuid" });
  await h.deskSyncMedia(data, prior);
  assert.equal(h.db.messages.at(-1).task, h.db.tasks[1].id);
  assert.equal(h.db.messages.length, 3);
});

test("sequence jumps follow the requested feedback, ranges do not move the playhead", () => {
  const p = {
    ...project([], []),
    activeSequenceId: "a",
    sequences: [
      { ...project([], []), id: "a", name: "A" },
      { ...project(), id: "b", name: "B" },
    ],
  };
  focusFlowSource(p, "f");
  assert.equal(p.activeSequenceId, "b");
  const parse = (s) =>
    projection.parseFlowMoment(new URLSearchParams(s), clip, 30);
  assert.deepEqual(parse("at=22&from=0&to=30"), {
    at: 22,
    sourceTime: 5,
    rangeStart: 0,
    rangeEnd: 30,
  });
  assert.deepEqual(parse("at=22&from=0&to=31"), { at: 22, sourceTime: 5 });
  assert.equal(parse("at=30"), null);
  assert.equal(parse("at=bad"), null);
});

test("settling waits for the projected edits and retains the oldest reply baseline on retry", async () => {
  const h = host();
  let fail = true;
  const calls = [];
  const queue = h.flowSyncQueue67(
    async () => {
      if (fail) throw Error("busy");
    },
    async (next, old) => calls.push([next, old]),
    () => false,
    () => {},
  );
  queue("a", "before", true);
  await assert.rejects(queue.settle(), /pending/);
  assert.ok(queue.pending());
  queue("b", "a");
  fail = false;
  await queue.settle();
  assert.deepEqual(calls, [["b", "before"]]);
  assert.ok(!queue.pending());
});

test("two notes reuse one group, and review requests preserve custom plans and related work", async () => {
  const h = host();
  const second = { ...feedback, id: "second", status: "approved" };
  await h.sync(flowSummary(project([feedback, second])));
  assert.equal(h.db.tasks.length, 3);
  const [group, first, other] = h.db.tasks;
  assert.equal(first.parent, group.id);
  assert.equal(other.parent, group.id);
  assert.equal(other.status, "In progress");
  assert.equal(other.origin.requestedStatus, "Approved");
  const relation = {
    id: "related",
    title: "Keep this task",
    portalSource: { ...first.origin },
  };
  h.db.tasks.push(relation);
  first.owner = "C";
  first.assignees = ["C"];
  first.level = "7";
  first.caption = "SceneFlow · Feedback · 01_03 · 0:00.00 · A";
  const clear = { ...feedback, assigneeId: undefined, difficulty: 8 };
  await h.sync(
    flowSummary(project([clear, { ...second, assigneeId: undefined }])),
  );
  assert.equal(other.owner, "");
  assert.equal(first.owner, "C");
  assert.equal(first.level, "7");
  assert.match(first.caption, /0:23.00/);
  await h.sync(
    flowSummary(project([{ ...feedback, status: "draft" }, second])),
  );
  assert.ok(first.origin.unavailable);
  assert.ok(relation.portalSource.unavailable);
  assert.equal(relation.title, "Keep this task");
  assert.equal(h.db.tasks.length, 4);
});

test("AT-06 an unlinked non-lead reply uses the department then Studio, never a second post", async () => {
  for (const department of ["Lighting", ""]) {
    const h = host();
    h.lead = false;
    h.qSaveMode("Manually");
    const data = h.window.qStudio.data,
      item = data.items[0];
    item.department = department;
    item.replies = [
      { text: "Use the original take", authorId: "A", createdAt: 2 },
    ];
    await h.deskSyncMedia(data, {});
    await h.deskSyncMedia(data, {});
    assert.equal(h.db.messages.length, 1);
    assert.equal(h.db.messages[0].channel, department || "Studio");
    assert.ok(!h.db.messages[0].direct && !h.db.messages[0].task);
    assert.equal(h.db.tasks.length, 0);
  }
});
test("AT-02 Scene grouping falls back to a linked clip before creating a new parent", async () => {
  const h = host();
  h.qSaveMode("Manually");
  const data = h.window.qStudio.data;
  data.items[0].scene = "03";
  h.db.tasks.push({
    id: "bound",
    title: "Linked shot",
    origin: {
      id: clip.id,
      kind: "flow",
      scope: h.qScope,
      portalBoard: h.board,
      category: "Shots",
      link: clip.id,
    },
    status: "In progress",
    owner: "B",
  });
  h.qBatch(data.items, true);
  await h.submit({
    pick0: true,
    delivery: "Manually",
    group: "Scene",
    who0: "B",
    team0: "Art",
    supervisor: "C",
  });
  assert.equal(h.db.tasks.length, 2);
  assert.equal(h.db.tasks[1].parent, "bound");
});
