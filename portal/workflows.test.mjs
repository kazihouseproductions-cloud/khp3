import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import { apply, view, can, current } from "./model.mjs";
import { day, offset, people, seed } from "./seed.mjs";
import { updates, alertSection } from "./updates.mjs";
import { searchPortal } from "./search.mjs";
import {
  pendingExtension,
  mentionedUsers,
  validDay,
  deliveries,
} from "./task-work.mjs";
import { nextActor, requestTypes, routing } from "./requests.mjs";
import { addExamples } from "./examples.mjs";
import { localAccounts } from "./accounts.mjs";

const task = (d, k = "t0") => d.tasks.find((t) => t.id === k);
const feed = (d, u) => updates(view(d, u));
const action = (d, u, op, changes = {}) =>
  apply(d, u, { op, task: "t0", ...changes });
const ask = {
  status: "Requested",
  to: offset(4),
  reason: "A late camera handoff",
};
test("comments link to one project record, preserve file pins and support direct-only mentions and replies", () => {
  const d = seed();
  apply(d, "si", { op: "prefs", value: { directOnly: true } });
  const a = {
    op: "post",
    project: "head",
    taskId: "t0",
    text: "@Samiul Islam, look at frame 52.",
    links: [
      { kind: "SceneFlow", id: "b2" },
      { kind: "File", id: "sheet", version: 1 },
    ],
  };
  const n = d.posts.length;
  apply(d, "nt", a);
  const m = d.posts.at(-1);
  assert.equal(d.posts.length, n + 1);
  assert.deepEqual(m.mentions, ["si"]);
  assert.equal(m.links[1].version, 1);
  assert.equal(
    feed(d, "rm").find((r) => r.id === m.id),
    undefined,
  );
  assert.equal(feed(d, "si").filter((r) => r.id === m.id).length, 1);
  const mention = feed(d, "si").find((r) => r.id === m.id);
  assert.equal(mention.kind, "Mention");
  assert.equal(alertSection(mention), "Tasks");
  assert.equal(mention.comment, m.id);
  assert.equal(mention.task, "t0");
  assert.deepEqual(searchPortal(view(d, "si"), "look at frame")[0].route, [
    "Projects",
    "head",
    "Task",
    "t0",
    m.id,
  ]);
  assert.equal(searchPortal(view(d, "lk"), "look at frame").length, 0);
  assert.throws(() => apply(d, "lk", a));
  assert.throws(() => apply(d, "nt", { ...a, project: "alif" }));
  assert.throws(() =>
    apply(d, "nt", { ...a, project: "dm:nt:si", folder: "head" }),
  );
  assert.throws(() => apply(d, "nt", { ...a, taskId: "t1", parent: m.id }));
  apply(d, "si", {
    op: "post",
    project: "head",
    text: "Checked.",
    parent: m.id,
    replyTo: m.id,
  });
  const reply = d.posts.at(-1);
  assert.equal(reply.taskId, "t0");
  assert.equal(feed(d, "nt").find((r) => r.id === reply.id).kind, "Reply");
  apply(d, "nt", { op: "read", ids: [reply.id] });
  assert.equal(
    feed(d, "nt").some((r) => r.id === reply.id),
    false,
  );
  assert.ok(feed(d, "si").some((r) => r.id === m.id));
  assert.deepEqual(
    mentionedUsers(
      "test@Samiul Islam, @Nadia Tariqx @Lina Karim @samiul islam. @Samiul Islam!",
      ["nt", "si"],
    ),
    ["si"],
  );
});
test("date extensions keep the old deadline until a separate reviewer decides, then update all views", () => {
  const d = seed(),
    t = task(d);
  const original = t.due;
  assert.ok(!validDay("2025-02-29") && validDay("2024-02-29"));
  assert.throws(() => action(d, "si", "extension", ask));
  assert.throws(() => action(d, "nt", "extension", { ...ask, to: original }));
  assert.throws(() => action(d, "nt", "extension", { ...ask, reason: "  " }));
  assert.throws(() => action(d, "nt", "task", { ...t, due: offset(3) }));
  assert.throws(() =>
    action(d, "nt", "task", { ...t, task: undefined, owner: "th" }),
  );
  action(d, "nt", "extension", ask);
  assert.equal(t.due, original);
  const x = pendingExtension(t);
  const yes = { status: "Approved", requestId: x.id };
  assert.throws(() => action(d, "nt", "extension", ask));
  assert.throws(() => action(d, "nt", "extension", yes));
  assert.throws(() =>
    action(d, "aa", "extension", { ...yes, status: "Declined" }),
  );
  assert.throws(() =>
    action(d, "aa", "extension", { ...yes, requestId: "stale" }),
  );
  assert.throws(() => action(d, "th", "task", { ...t, due: offset(4) }));
  const alert = feed(d, "aa").find((r) => r.kind === "Extension");
  apply(d, "aa", { op: "read", ids: [alert.id] });
  assert.equal(feed(d, "aa").find((r) => r.id === alert.id).anchor, "deadline");
  action(d, "aa", "extension", yes);
  assert.equal(task(view(d, "nt")).due, ask.to);
  assert.equal(task(view(d, "th")).due, ask.to);
  assert.equal(x.decision.by, "aa");
  assert.ok(!pendingExtension(t));
  assert.throws(() => action(d, "th", "extension", yes));
  assert.ok(!feed(d, "aa").some((r) => r.id === alert.id));
  assert.ok(feed(d, "nt").some((r) => r.kind === "Extension approved"));
});
test("a withdrawn, declined or superseded request cannot be decided again", () => {
  for (const outcome of ["Withdrawn", "Declined", "Reassigned", "Completed"]) {
    const d = seed(),
      t = task(d);
    action(d, "nt", "extension", ask);
    const requestId = pendingExtension(t).id;
    if (outcome === "Completed")
      action(d, "nt", "move", { project: "head", phase: outcome });
    else if (outcome === "Reassigned")
      action(d, "aa", "task", { ...t, owner: "si" });
    else
      action(d, outcome === "Withdrawn" ? "nt" : "aa", "extension", {
        status: outcome,
        requestId,
        reason: "Fixed date",
      });
    assert.ok(!pendingExtension(t));
    assert.throws(() =>
      action(d, "aa", "extension", { status: "Approved", requestId }),
    );
    assert.equal(t.due, day());
  }
});
test("a revision has separate feedback, deadline, version and final approval without moving a board phase", () => {
  const d = seed(),
    t = task(d),
    phase = t.phase;
  action(d, "nt", "review", { status: "Submitted", note: "Initial pass" });
  const first = deliveries(t)[0];
  assert.equal(first.version, 1);
  assert.throws(() =>
    action(d, "aa", "task", { ...t, file: "model", version: 1 }),
  );
  assert.throws(() => action(d, "aa", "review", { status: "Approved" }));
  assert.throws(() =>
    action(d, "aa", "review", { status: "Changes requested" }),
  );
  action(d, "aa", "review", {
    status: "Changes requested",
    note: "Tighten turn",
    due: offset(5),
  });
  assert.equal(first.decision.note, "Tighten turn");
  assert.equal(t.due, offset(5));
  assert.deepEqual(
    feed(d, "nt")
      .filter((r) => r.task === t.id)
      .map((r) => r.kind),
    ["Revision"],
  );
  apply(d, "nt", {
    op: "upload",
    file: "sheet",
    project: "head",
    blob: "version2",
    name: "revised.jpg",
    size: 100,
    delivery: { task: "t0", note: "Tighter turn" },
  });
  assert.deepEqual(
    deliveries(t).map((r) => r.version),
    [1, 2],
  );
  assert.equal(feed(d, "th").find((r) => r.task === "t0").kind, "Review");
  assert.equal(
    feed(d, "th").some((r) => r.id === "version2"),
    false,
  );
  assert.throws(() =>
    action(d, "th", "review", { status: "Approved", round: first.id }),
  );
  action(d, "th", "review", { status: "Approved", round: deliveries(t)[1].id });
  assert.equal(deliveries(t)[0].status, "Changes requested");
  assert.equal(deliveries(t)[1].decision.by, "th");
  assert.equal(t.phase, phase);
  action(d, "nt", "task", { ...t, file: "model", version: 1 });
  assert.equal(t.review, "");
  assert.deepEqual(
    deliveries(t).map((r) => r.file),
    ["sheet", "sheet"],
  );
});
test("private leave follows the reporting line, can be returned and escalated, and never edits punches", () => {
  const d = seed(),
    events = structuredClone(d.events);
  for (const u of Object.keys(people))
    for (const type of requestTypes) {
      const { owner } = routing(type, u);
      assert.notEqual(owner, u);
      assert.ok(people[owner]);
    }
  const create = {
    op: "report",
    type: "Leave",
    leaveType: "Casual",
    date: offset(1),
    end: offset(2),
    reason: "Travel",
  };
  assert.throws(() => apply(d, "nt", { ...create, end: day() }));
  apply(d, "nt", create);
  const r = d.reports[0],
    id = r.id;
  const act = (u, status, note, expected) =>
    apply(d, u, { op: "decision", id, status, note, expected });
  assert.equal(nextActor(r), "aa");
  assert.equal(view(d, "th").reports.length, 0);
  assert.equal(view(d, "lk").reports.length, 0);
  assert.ok(!JSON.stringify(feed(d, "aa")).includes("Travel"));
  assert.throws(() => act("nt", "Approved"));
  assert.throws(() => act("th", "Approved"));
  act("aa", "Needs information", "Handoff?");
  assert.equal(nextActor(r), "nt");
  assert.throws(() => act("aa", "Approved"));
  act("nt", "Resubmitted", "Confirmed.");
  assert.throws(() => act("aa", "Approved", "", 1));
  act("aa", "Escalated", "Check coverage");
  assert.equal(view(d, "aa").reports.length, 0);
  assert.equal(searchPortal(view(d, "aa"), id).length, 0);
  assert.equal(searchPortal(view(d, "th"), id)[0].route[1], id);
  assert.throws(() => act("aa", "Approved"));
  act("th", "Approved");
  assert.equal(nextActor(r), null);
  assert.equal(r.events.length, 5);
  assert.deepEqual(d.events, events);
  assert.ok(!feed(d, "th").some((r) => r.request === id));
  assert.equal(feed(d, "nt").find((r) => r.request === id).kind, "Approved");
});
test("issues require resolution notes and can be reopened by the sender only", () => {
  const d = seed();
  const a = {
    op: "report",
    type: "Bug report",
    summary: "No image",
    system: "Browser",
    date: day(),
    reason: "Preview missing",
    task: "t0",
  };
  assert.throws(() => apply(d, "lk", a));
  apply(d, "nt", a);
  const r = d.reports[0];
  const act = (u, status, note) =>
    apply(d, u, { op: "decision", id: r.id, status, note });
  assert.equal(r.assigned, "th");
  assert.throws(() => act("aa", "In review"));
  assert.throws(() => act("th", "Approved"));
  act("th", "In review");
  assert.throws(() => act("th", "Resolved"));
  act("th", "Resolved", "Refreshed");
  assert.throws(() => act("th", "Reopened", "Still missing"));
  act("nt", "Reopened", "Still missing");
  assert.equal(nextActor(r), "th");
  assert.equal(r.status, "Submitted");
  act("nt", "Withdrawn");
  assert.equal(nextActor(r), null);
});
test("preview examples populate once, preserve edits and work across all six sample accounts", () => {
  const d = seed();
  d.tasks[0].title = "An existing change";
  const events = Object.keys(people)
    .map((u) => current(d, u))
    .filter(Boolean);
  const old = structuredClone(d.tasks);
  assert.ok(addExamples(d));
  assert.deepEqual(d.tasks.slice(0, old.length), old);
  const after = structuredClone(d);
  assert.equal(addExamples(d), false);
  assert.deepEqual(d, after);
  for (const event of events) assert.deepEqual(current(d, event.user), event);
  assert.equal(current(d, "si").dir, "OUT");
  assert.equal(current(d, "lk"), undefined);
  assert.ok(
    d.reports.length >= 8 && d.boards.length >= 10 && d.tasks.length >= 45,
  );
  for (const f of d.files)
    for (const v of f.versions)
      assert.ok(
        existsSync(new URL("./media/" + v.src, import.meta.url)),
        v.src,
      );
  for (const t of d.tasks) {
    const p = d.projects.find((p) => p.id === t.project);
    assert.ok(can(p, t.owner));
    assert.ok(p.phases.includes(t.phase));
    if (t.file)
      assert.ok(
        d.files.find((f) => f.id === t.file && f.project === p.id)?.versions[
          t.version - 1
        ],
      );
  }
  for (const b of d.boards)
    for (const item of b.items)
      assert.ok(d.files.some((f) => f.id === item && f.project === b.project));
  for (const u of Object.keys(people)) {
    const v = view(d, u);
    assert.ok(
      v.tasks.length &&
        v.files.length &&
        v.boards.length &&
        v.posts.length &&
        v.reports.length,
    );
    for (const r of updates(v)) {
      if (r.request) assert.ok(v.reports.some((t) => t.id === r.request));
      if (r.task) assert.ok(task(v, r.task));
      if (r.file) assert.ok(v.files.some((f) => f.id === r.file));
      if (r.post) assert.ok(v.posts.some((m) => m.id === r.post));
    }
  }
  const restricted = view(d, "lk");
  assert.deepEqual(
    restricted.projects.map((p) => p.id),
    ["paint", "finishes"],
  );
  assert.equal(restricted.reports.length, 1);
  const alerts = updates(view(d, "th"));
  assert.deepEqual(
    new Set(
      alerts
        .filter((r) => d.projects.some((p) => p.id === r.project))
        .map(alertSection),
    ),
    new Set(["Files", "Thread", "Tasks"]),
  );
});
test("a preview password protects its own role, rotates sessions, and logout is remembered", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "khp-account-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let store = localAccounts(dir, 4318);
  async function call(cookie = "", body, user = "si") {
    const req = Readable.from(body ? [JSON.stringify(body)] : []);
    req.method = body ? "POST" : "GET";
    req.headers = { cookie, "x-khp-account": "1" };
    let updated = cookie,
      code = 200,
      data,
      rawCookie = "";
    const res = {
      setHeader(name, value) {
        if (name === "Set-Cookie") {
          rawCookie = value;
          updated = value.split(";")[0];
        }
      },
      end(val) {
        data = JSON.parse(val);
      },
    };
    await store.account(req, res, user, (msg, status = 400) => {
      code = status;
    });
    return { cookie: updated, code, data, rawCookie };
  }
  const valid = (cookie, user = "si") =>
    store.signedIn({ headers: { cookie } }, user);
  const password = randomBytes(18).toString("hex"),
    second = randomBytes(18).toString("hex");
  const first = await call(),
    other = await call();
  assert.ok(first.data.signedIn && valid(other.cookie));
  assert.equal(valid(first.cookie, "nt"), false);
  assert.match(first.rawCookie, /HttpOnly; SameSite=Strict/);
  assert.equal(
    (await call(first.cookie, { action: "password", password: "short" })).code,
    400,
  );
  const saved = await call(first.cookie, { action: "password", password });
  assert.ok(saved.data.protected && valid(saved.cookie));
  assert.ok(!valid(other.cookie) && !valid(first.cookie));
  assert.equal((await call()).data.signedIn, false);
  assert.equal(
    (await call("", { action: "login", password: second })).code,
    401,
  );
  const rival = await call("", { action: "login", password });
  assert.ok(valid(rival.cookie));
  await call(saved.cookie, { action: "others" });
  assert.ok(valid(saved.cookie) && !valid(rival.cookie));
  assert.equal(
    (
      await call(saved.cookie, {
        action: "password",
        current: second,
        password: second,
      })
    ).code,
    400,
  );
  const changed = await call(saved.cookie, {
    action: "password",
    current: password,
    password: second,
  });
  assert.ok(valid(changed.cookie) && !valid(saved.cookie));
  assert.ok(!readFileSync(join(dir, "accounts.json"), "utf8").includes(second));
  const out = await call(changed.cookie, { action: "logout" });
  assert.equal((await call(out.cookie)).data.signedIn, false);
  assert.ok(!valid(changed.cookie));
  store = localAccounts(dir, 4318);
  assert.equal((await call("", { action: "login", password })).code, 401);
  assert.ok(
    (await call("", { action: "login", password: second })).data.signedIn,
  );
  const guest = await call("", undefined, "aa");
  const loggedOut = await call(guest.cookie, { action: "logout" }, "aa");
  assert.equal(
    (await call(loggedOut.cookie, undefined, "aa")).data.signedIn,
    false,
  );
});
