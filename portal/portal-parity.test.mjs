import test from "node:test";
import assert from "node:assert/strict";
import { createDemo, demoRequest } from "./browser-demo.mjs";
import { studioContext, readModule, writeModule } from "./studio/records.mjs";
import { browserStudio, browserAction } from "./browser-integration.mjs";
import { view } from "./model.mjs";
import {
  episodePercent,
  deliveryCredit,
  workError,
} from "./frontend-rules.mjs";
import { retryJournal } from "./studio/browser-retry.mjs";
import { feedbackReplies } from "./studio/delivery.mjs";
import {
  rememberPlans,
  supplementDesk,
  frontendView,
} from "./frontend-projection.mjs";
import { studioDesk, saveDesk } from "./studio/records.mjs";
const query = { project: "head", flow: "b2", script: "head-script" };
const ctx = (d, u = "th") => studioContext(d, u, query);
const read = (d) => browserStudio(ctx(d), "state", query, false);
const save = (d, p) => browserStudio(ctx(d), "state", query, true, p);
const opened = (d, u = "th") => demoRequest(d, "/api?as=" + u).json();

function queueNote(d) {
  const rec = readModule(ctx(d), "flow");
  const actor = read(d).data.portal.actor,
    created = Date.now() - 59 * 60000;
  const item = {
    ...rec.data.items[0],
    created,
    author: actor,
    authorId: actor,
  };
  rec.data.items[0] = item;
  Object.assign(
    rec.data.saved.project.feedback.find((n) => n.id === item.id),
    { created, authorId: actor, author: actor },
  );
  writeModule(ctx(d), "flow", rec);
  const ws = read(d);
  ws.data.feedbackQueue = [
    {
      scope: "p/head",
      board: "b2",
      by: actor,
      item: { ...item, name: "Stale title" },
    },
  ];
  save(d, ws);
  return item;
}
test("AT-03 workspace reads release the latest saved eligible note only once", async () => {
  const d = createDemo(),
    item = queueNote(d),
    tasks = () => read(d).data.tasks.filter((t) => t.origin?.id === item.id);
  await opened(d);
  assert.equal(tasks().length, 0);
  const clock = Date.now;
  try {
    Date.now = () => item.created + 72 * 60000;
    await opened(d, "nt");
    await opened(d);
    assert.equal(tasks().length, 1);
    assert.equal(tasks()[0].title, item.name);
    assert.equal(read(d).data.feedbackQueue.length, 0);
    assert.equal(
      read(d).data.tasks.find((t) => t.id === tasks()[0].parent).origin.id,
      "group/Shot/" + item.clipId,
    );
  } finally {
    Date.now = clock;
  }
});
test("AT-09 item-only messages survive reload outside project posts", async () => {
  const d = createDemo(),
    n = d.posts.length;
  const row = {
    id: "desk-local-only",
    kind: "Message",
    channel: "Item only",
    postChannels: [],
    task: "t0",
    sourceDiscussion: "a1",
    itemKey: "lamp",
    text: "Item context",
    reference: {
      kind: "writer",
      scope: "p/head",
      assetKey: "lamp",
      portalBoard: "head-script",
    },
  };
  for (let i = 0; i < 2; i++)
    browserStudio(ctx(d), "message", query, true, structuredClone(row));
  const entries = read(d).data.messages.filter((m) => m.id === row.id);
  assert.equal(entries.length, 1);
  assert.deepEqual(entries[0].postChannels, []);
  assert.equal(
    (await opened(d)).itemMessages.filter(
      (m) => m.taskId === "t0" && m.id === row.id,
    ).length,
    1,
  );
  save(d, read(d));
  assert.equal(d.posts.length, n);
});
test("AT-12 parent completion checks both Portal and editor actions", () => {
  const d = createDemo(),
    ws = read(d);
  ws.data.tasks.find((t) => t.id === "t1").parent = "t0";
  save(d, ws);
  d.tasks.find((t) => t.id === "t0").review = "Approved";
  assert.throws(
    () =>
      browserAction(d, "th", {
        op: "move",
        project: "head",
        task: "t0",
        phase: "Completed",
      }),
    /child/i,
  );
  const next = read(d);
  next.data.tasks.find((t) => t.id === "t0").status = "Complete";
  assert.throws(() => save(d, next), /child/i);
});
test("AT-14 Off survives reload and restoring preserves the project", async () => {
  const d = createDemo(),
    first = read(d),
    input = readModule(ctx(d), "flow");
  first.data.suite["p/head"].flow = false;
  save(d, first);
  const off = read(d);
  assert.equal(off.data.suite["p/head"].flow, false);
  assert.equal(
    (await opened(d)).projects.find((x) => x.id === "head").moduleRights.flow,
    "Off",
  );
  assert.throws(
    () =>
      browserStudio(
        ctx(d),
        "module",
        { ...query, kind: "flow", scope: "p/head" },
        false,
      ),
    /inactive/i,
  );
  off.data.suite["p/head"].flow = true;
  save(d, off);
  assert.deepEqual(readModule(ctx(d), "flow").data, input.data);
  assert.equal(read(d).data.tasks.length, first.data.tasks.length);
});
test("non-leads without grants start with View", async () => {
  const d = createDemo();
  assert.equal(read(d).data.suite["p/head"].roles["Nadia Tariq"].flow, "View");
  assert.equal(
    (await opened(d, "nt")).projects.find((x) => x.id === "head").moduleRights
      .flow,
    "View",
  );
});

test("AT-12 episode progress uses recorded percentages and only leaves", () => {
  const v = view(createDemo(), "th");
  const leaves = [
    { id: "a", phase: "Completed", project: "head" },
    { id: "b", project: "head", phase: "Animation", progress: 50 },
  ];
  assert.equal(episodePercent(v, leaves), 75);
  assert.equal(episodePercent(v, leaves, { b: { progress: 115 } }), 100);
  assert.equal(episodePercent(v, leaves, { b: { progress: -20 } }), 50);
  assert.match(
    workError(
      v,
      { op: "review", task: "t0", status: "Submitted" },
      {},
      { ...leaves[1], owner: "th" },
    ),
    /due/i,
  );
  assert.match(
    workError(
      v,
      { op: "upload", delivery: { task: "t0" } },
      {},
      { ...leaves[1], owner: "th" },
    ),
    /due/i,
  );
});
test("monthly seconds count completion once, fall back to completion and prioritize stage owner", () => {
  const p = { done: "Done", participants: ["a", "b", "c"] };
  const t = {
    phase: "Open",
    owner: "a",
    history: [{ kind: "Task completed", at: 200 }],
    studioAssignees: ["a", "b"],
  };
  const plan = {
    seconds: 12,
    credits: [{ seconds: 12, at: 50, people: ["a"] }],
  };
  assert.equal(deliveryCredit(t, p, plan, "a"), null);
  t.phase = "Done";
  assert.equal(deliveryCredit(t, p, plan, "a").seconds, 6);
  assert.equal(deliveryCredit(t, p, plan, "b").at, 200);
  t.deliveries = [{ at: 100 }];
  assert.equal(
    deliveryCredit(t, p, { ...plan, stageOwner: "c" }, "c").seconds,
    12,
  );
  assert.equal(deliveryCredit(t, p, plan, "a").at, 100);
  assert.equal(deliveryCredit(t, p, { ...plan, seconds: 0 }, "a"), null);
  t.finalAssignees = ["b"];
  assert.equal(deliveryCredit(t, p, plan, "b").seconds, 12);
  assert.equal(deliveryCredit(t, p, plan, "a"), null);
});
test("AT-03 inactive module waits, manual link cancels release and stale drafts stay private", async () => {
  const clock = Date.now;
  for (const mode of ["inactive", "manual", "draft"]) {
    const d = createDemo(),
      item = queueNote(d);
    const s = read(d);
    if (mode === "inactive") s.data.suite["p/head"].flow = false;
    if (mode === "manual")
      s.data.tasks.find((t) => t.id === "t0").origin = {
        ...item,
        scope: "p/head",
        kind: "flow",
        portalBoard: "b2",
      };
    save(d, s);
    if (mode === "draft") {
      const rec = readModule(ctx(d), "flow");
      rec.data.items[0].status = "draft";
      rec.data.saved.project.feedback.find((n) => n.id === item.id).status =
        "draft";
      writeModule(ctx(d), "flow", rec);
    }
    const before = d.tasks.length;
    try {
      Date.now = () => item.created + 72 * 60000;
      await opened(d);
      assert.equal(d.tasks.length, before, mode);
      assert.equal(
        read(d).data.feedbackQueue.length,
        mode === "inactive" ? 1 : 0,
      );
      if (mode === "inactive") {
        const state = read(d);
        state.data.suite["p/head"].flow = true;
        save(d, state);
        await opened(d);
        assert.equal(d.tasks.length, before + 2);
      }
    } finally {
      Date.now = clock;
    }
  }
});
test("AT-15 reopen retains earliest reply baseline and routes without resending a source edit", async () => {
  const db = new Map(),
    storage = {
      getItem: (k) => db.get(k),
      setItem: (k, v) => db.set(k, v),
      removeItem: (k) => db.delete(k),
    };
  const journal = () => retryJournal(["a", "p/main", "flow", "b"], storage);
  const first = journal();
  const old = {
    id: "1",
    authorId: "a",
    createdAt: 1,
    text: "Old private body",
  };
  first.start({ items: [{ id: "item", replies: [old] }] }, 1, true);
  first.pin(new Map([["r", { direct: ["a", "b"] }]]));
  first.calendar(true);
  first.share("w", ["asset", "Review", "w", [], ["Art"]]);
  const reopened = journal(),
    pending = reopened.read();
  assert.ok(!JSON.stringify(pending).includes(old.text));
  assert.equal(pending.calendar, true);
  assert.equal(pending.shares.length, 1);
  assert.deepEqual(pending.tasks.routes[0][1].direct, ["a", "b"]);
  const rows = await feedbackReplies(
    [
      {
        id: "item",
        replies: [old, { ...old, id: "2", createdAt: 2, text: "New" }],
      },
    ],
    pending.tasks.items,
    "a",
    pending.tasks.opened,
    "p/main",
    "b",
  );
  assert.equal(rows.length, 1);
  assert.deepEqual(
    retryJournal(["x", "p/main", "flow", "b"], storage).read(),
    {},
  );
  reopened.start({}, 5, true);
  first.done();
  assert.equal(reopened.read().tasks.opened, 1);
  reopened.done();
  reopened.calendar(false);
  reopened.share("w");
  assert.deepEqual(reopened.read(), {});
});
test("standard browser rehydrates the saved supervisor, co-assignees and blank assignment", () => {
  const memory = new Map();
  globalThis.localStorage = {
    getItem: (k) => memory.get(k),
    setItem: (k, v) => memory.set(k, v),
  };
  try {
    const d = createDemo(),
      state = studioDesk(ctx(d));
    Object.assign(
      state.data.tasks.find((x) => x.id === "t0"),
      {
        owner: "Nadia Tariq",
        assignees: ["Nadia Tariq", "Samiul Islam"],
        supervisor: "Arif Ahmed",
      },
    );
    state.data.tasks.push({
      id: "blank",
      parent: "head",
      title: "Unassigned",
      owner: "",
      assignees: [],
      status: "In progress",
    });
    saveDesk(ctx(d), state);
    rememberPlans(state.data, "th");
    const v = frontendView(view(d, "th")),
      next = supplementDesk(studioDesk(ctx(d)).data, v);
    const job = next.tasks.find((x) => x.id === "t0");
    assert.equal(job.supervisor, "Arif Ahmed");
    assert.equal(job.assignees.length, 2);
    assert.equal(next.tasks.find((x) => x.id === "blank").owner, "");
    assert.equal(v.tasks.find((t) => t.id === "t0").studioSupervisor, "aa");
    assert.equal(v.tasks.find((t) => t.studioId === "blank").owner, "");
  } finally {
    delete globalThis.localStorage;
  }
});

test("AT-12 assigned supervisor can return approved work and the owner can finish after resubmission", () => {
  const d = createDemo(),
    job = d.tasks.find((t) => t.id === "t0");
  job.studioSupervisor = "aa";
  const review = (actor, status, note = "Round") =>
    browserAction(d, actor, {
      op: "review",
      task: "t0",
      project: "head",
      status,
      note,
    });
  review("nt", "Submitted");
  assert.throws(() => review("si", "Approved"), /supervisor/);
  review("aa", "Approved");
  assert.throws(() => review("aa", "Changes requested", ""), /Explain/);
  assert.equal(job.review, "Approved");
  review("aa", "Changes requested", "Check the range");
  assert.equal(job.review, "Changes requested");
  assert.ok(job.deliveries[0].priorApproval);
  review("nt", "Submitted");
  review("aa", "Approved");
  assert.throws(
    () =>
      browserAction(d, "aa", {
        op: "move",
        task: "t0",
        project: "head",
        phase: "Completed",
      }),
    /supervisor/,
  );
  browserAction(d, "th", {
    op: "move",
    task: "t0",
    project: "head",
    phase: "Completed",
  });
  assert.equal(job.phase, "Completed");
  assert.deepEqual(job.finalAssignees, ["nt"]);
});
test("project switches prevent editing or creating a replacement board until restored", () => {
  const d = createDemo(),
    flags = { writer: false, flow: false };
  browserAction(d, "th", { op: "moduleSwitch", project: "head", flags });
  assert.throws(
    () =>
      browserStudio(ctx(d), "copy", { kind: "flow" }, true, {
        title: "New reel",
      }),
    /inactive/,
  );
  assert.throws(
    () =>
      browserAction(d, "th", {
        op: "board",
        type: "SceneFlow",
        project: "head",
        name: "Another board",
      }),
    /access/,
  );
  assert.throws(
    () =>
      browserAction(d, "nt", {
        op: "moduleSwitch",
        project: "head",
        flags: { writer: true },
      }),
    /lead/,
  );
});
