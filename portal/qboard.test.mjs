import test from "node:test";
import assert from "node:assert/strict";
import * as model from "./qboard-model.mjs";
import * as exchange from "./qboard-exchange.mjs";
const q = { ...model, ...exchange };
const project = {
  id: "p",
  participants: ["a", "b", "lead"],
  managers: ["lead"],
  phases: ["Open", "Done"],
  done: "Done",
};
const tasks = [
  { id: "t", title: "Shot", project: "p", owner: "a", phase: "Open" },
  { id: "s", title: "Frame", project: "p", owner: "a", phase: "Open" },
];
const view = (user, visible = true) => ({
  user,
  rights: user === "lead" ? ["manage"] : [],
  projects: visible ? [project] : [],
  people: { a: {}, b: {}, lead: {} },
  summaries: user === "lead" ? { a: {}, b: {}, lead: {} } : { [user]: {} },
  tasks: visible ? tasks : [],
  posts: visible
    ? [{ id: "m", project: "p", text: "Review", author: "a" }]
    : [],
  files: visible ? [{ id: "f", project: "p", versions: [{}] }] : [],
  teams: [],
});
const a = view("a"),
  b = view("b"),
  boss = view("lead");
function apply(db, d, k, id, v, expected = db) {
  assert.equal(
    typeof q.recordChanges,
    "function",
    "No durable project record layer",
  );
  return q.recordChanges(db, d, [[k, id, v]], k, expected);
}
test("Production plans follow project access while personal boards and bookmarks stay private", () => {
  let db = apply({}, a, "plans", "t", { helpers: ["b"], stage: "Layout" });
  db = apply(db, a, "boards", "x", {
    id: "x",
    cards: [],
    edges: [],
    title: "Notes",
  });
  db = apply(db, a, "saved", "m", true);
  assert.equal(q.workspaceView(db, b).plans.t.stage, "Layout");
  assert.equal(q.workspaceView(db, b).boards, undefined);
  assert.equal(q.workspaceView(db, b).saved, undefined);
  assert.equal(q.workspaceView(db, a).boards.x.title, "Notes");
  assert.equal(q.workspaceView(db, view("a", false)).plans, undefined);
  assert.throws(
    () => apply(db, b, "plans", "s", { helpers: ["a"] }),
    /allowed|owner/i,
  );
});
test("Supervisor preferences follow project eligibility on write, reload and transfer", () => {
  const db = apply({}, a, "plans", "t", {
    supervisor: "lead",
    stage: "Layout",
  });
  assert.equal(q.workspaceView(db, a).plans.t.supervisor, "lead");
  assert.throws(
    () => apply({}, a, "plans", "t", { supervisor: "b" }),
    /supervisor/i,
  );
  assert.throws(
    () => apply({}, a, "plans", "t", { supervisor: "a" }),
    /supervisor/i,
  );
  const reassigned = { ...a, projects: [{ ...project, managers: ["b"] }] };
  assert.equal(q.workspaceView(db, reassigned).plans.t.supervisor, undefined);
  assert.equal(q.workspaceView(db, reassigned).plans.t.stage, "Layout");
  const plan = q.projectPackage(boss, q.workspaceView(db, boss), "p").tasks[0]
    .plan;
  assert.equal(plan.supervisor, "lead");
  const draft = { id: "abc", project: "p", plan };
  const assigned = { ...tasks[0], requestKey: draft.id };
  assert.equal(
    q.assignmentChanges(
      { ...boss, projects: reassigned.projects },
      draft,
      assigned,
    )[1][2].supervisor,
    undefined,
  );
});
test("Different records merge and concurrent changes to the same record are refused", () => {
  const db = apply({}, a, "plans", "t", { level: "L1" });
  const next = apply(db, b, "reactions", "m", "Like", {});
  assert.equal(q.workspaceView(next, b).plans.t.level, "L1");
  assert.throws(
    () => apply(next, boss, "plans", "t", { level: "L3" }, {}),
    /changed/i,
  );
  assert.throws(() => apply(next, a, "plans", "s", { parent: "s" }), /parent/i);
});
test("Votes and reactions aggregate once per person, support removal and respect visibility", () => {
  let db = {};
  for (const u of [a, b]) {
    db = apply(db, u, "reactions", "m", "Like");
    db = apply(db, u, "votes", "f/1", true);
  }
  assert.equal(q.workspaceView(db, boss).reactionCounts.m.Like, 2);
  assert.equal(q.workspaceView(db, boss).voteCounts["f/1"], 2);
  db = apply(db, a, "votes", "f/1", false);
  assert.equal(q.workspaceView(db, a).voteCounts["f/1"], 1);
  assert.equal(q.workspaceView(db, view("b", false)).reactionCounts, undefined);
});
test("An unassigned project item can be triaged by a lead and a consumed item cannot be restored", () => {
  const db = apply({}, a, "drafts", "x", {
    id: "x",
    title: "Layout",
    project: "p",
  });
  assert.equal(q.workspaceView(db, boss).drafts.x.title, "Layout");
  assert.equal(q.workspaceView(db, b).drafts, undefined);
  const next = q.recordChanges(
    db,
    boss,
    [["drafts", "x", null]],
    "assigned",
    db,
    { permanent: true },
  );
  assert.equal(q.workspaceView(next, a).drafts, undefined);
  assert.equal(q.historyFor(next, a).length, 0);
});
test("Multi-step undo and redo leave other actors' work intact", () => {
  let db = apply({}, a, "plans", "t", { stage: "Color" });
  db = apply(db, a, "plans", "t", { stage: "Final" });
  db = apply(db, b, "votes", "f/1", true);
  db = q.reverseChange(db, a);
  assert.equal(q.workspaceView(db, a).plans.t.stage, "Color");
  db = q.reverseChange(db, a);
  assert.equal(q.workspaceView(db, a).plans, undefined);
  db = q.reverseChange(db, a, true);
  db = q.reverseChange(db, a, true);
  assert.equal(q.workspaceView(db, a).plans.t.stage, "Final");
  assert.equal(q.workspaceView(db, a).voteCounts["f/1"], 1);
  db = apply(db, boss, "plans", "t", { stage: "Blocked" });
  assert.equal(q.historyFor(db, a).length, 0);
});
test("A personal draft cannot become someone else's project assignment, rates are manager only", () => {
  let db = apply({}, a, "drafts", "idea", { id: "idea", title: "Private" });
  db = apply(db, boss, "rates", "p/a/Hours", "500");
  assert.equal(q.workspaceView(db, boss).drafts, undefined);
  assert.equal(q.workspaceView(db, b).rates, undefined);
  assert.throws(
    () => apply(db, a, "rates", "p/a/Hours", "600"),
    /allowed|manager|unavailable|no longer available/i,
  );
});

test("Stage handoff gives the recipient responsibility and retains the original output split", () => {
  assert.equal(typeof q.planUpdate, "function");
  const before = q.planUpdate(
    a,
    tasks[0],
    {},
    {
      stage: "Layout",
      helpers: ["b"],
      seconds: 16,
      level: "L1",
      hours: 8,
      handoff: "b",
    },
    100,
  );
  assert.equal(before.handoff, "b");
  assert.throws(
    () => q.handoffDecision(a, tasks[0], before, true, "Color", 200),
    /recipient/,
  );
  const next = q.handoffDecision(b, tasks[0], before, true, "Color", 200);
  assert.equal(next.stageOwner, "b");
  assert.equal(next.stage, "Color");
  assert.equal(next.handoff, "");
  assert.equal(next.credits.length, 1);
  assert.deepEqual(next.credits[0].people, ["a", "b"]);
  assert.equal(next.credits[0].seconds, 16);
  assert.equal(next.credits[0].stage, "Layout");
  assert.equal(q.productionOutput(next, "b")[0].seconds, 8);
  assert.equal(q.productionOutput(next, "a")[0].hours, 4);
  assert.equal(
    q.handoffDecision(b, tasks[0], before, false, "", 200).stage,
    "Layout",
  );
  assert.throws(
    () => q.handoffDecision(b, tasks[0], next, true, "Again", 300),
    /recipient/,
  );
});
test("Only a nominated reviewer can decide a pending ticket and final approval requires a current delegation", () => {
  assert.equal(typeof q.reviewDecision, "function");
  const pending = {
    id: "x",
    task: "t",
    project: "p",
    type: "Final approval",
    by: "a",
    to: "b",
    status: "Pending",
    at: 45,
    reason: "Check",
  };
  assert.throws(
    () => q.reviewDecision(a, pending, true, "", null, 90),
    /reviewer/,
  );
  assert.throws(
    () => q.reviewDecision(b, pending, true, "", null, 90),
    /delegate/,
  );
  const closed = q.reviewDecision(
    b,
    pending,
    true,
    "Looks good",
    { to: "b" },
    90,
  );
  assert.equal(closed.status, "Approved");
  assert.equal(closed.decision.by, "b");
  assert.throws(
    () => q.reviewDecision(b, closed, false, "", null, 100),
    /pending/,
  );
  assert.throws(
    () =>
      q.reviewDecision(b, { ...pending, type: "Review" }, false, "", null, 110),
    /reason/,
  );
});
test("Completed work is credited only once per recorded stage, including a manual zero", () => {
  assert.equal(typeof q.planUpdate, "function");
  const plan = q.planUpdate(
    boss,
    tasks[0],
    { stage: "Clean", seconds: 0, hours: 2 },
    { stage: "Final", seconds: 2 },
    20,
  );
  assert.equal(plan.credits[0].seconds, 0);
  assert.equal(plan.credits[0].hours, 2);
  assert.equal(q.productionOutput(plan, "b").length, 0);
  const final = q.planUpdate(
    boss,
    tasks[0],
    plan,
    { stage: "Final", credit: true },
    30,
  );
  assert.equal(final.credits.length, 2);
  assert.throws(
    () => q.planUpdate(boss, tasks[0], final, { credit: true }, 40),
    /already/,
  );
});
test("A live review decision and a stale form must not overwrite each other", () => {
  const pending = {
    id: "x",
    task: "t",
    project: "p",
    type: "Review",
    by: "a",
    to: "b",
    status: "Pending",
    at: 45,
    reason: "Check",
  };
  let db = apply({}, a, "tickets", "x", pending);
  assert.throws(
    () => apply(db, a, "tickets", "x", { ...pending, status: "Approved" }),
    /reviewer/,
  );
  assert.throws(
    () => apply(db, b, "tickets", "x", { ...pending, to: "lead" }),
    /reviewer|change/,
  );
});

test("Adjusted averages include manual zero, skip forgiven work and leave the official attempts alone", () => {
  assert.equal(typeof q.averageScore, "function");
  const facts = [{ final: 0 }, { final: null }, { final: 80 }];
  assert.equal(q.averageScore(facts), "40%");
  assert.equal(q.averageScore([{ final: null }]), "—");
});
test("QBoard budget access grants the summary only and disappears immediately after revocation", () => {
  let db = apply({}, boss, "limits", "p", 2000);
  db = apply(db, boss, "rates", "p/a/Hours", "500");
  db = apply(db, boss, "costs", "entry", { project: "p", amount: 1500 });
  assert.equal(q.workspaceView(db, a).costs, undefined);
  db = apply(db, boss, "accessDraft", "p", ["a"]);
  assert.equal(q.workspaceView(db, a).limits.p, 2000);
  assert.equal(q.workspaceView(db, a).rates, undefined);
  assert.equal(q.workspaceView(db, b).costs, undefined);
  assert.equal(q.workspaceView(db, a).costs.entry.amount, 1500);
  assert.throws(() => apply(db, a, "limits", "p", 4000));
  db = apply(db, boss, "accessDraft", "p", []);
  assert.equal(q.workspaceView(db, a).limits, undefined);
  assert.equal(q.workspaceView(db, a).costs, undefined);
});
test("Reports keep labor prices at booking time and exclude pending and rejected costs", () => {
  assert.equal(typeof q.budgetSnapshot, "function");
  const rows = [
    { id: "r1", kind: "Hours", item: "A", qty: 3 },
    { id: "r2", price: 820, qty: 1, pending: true },
    { id: "r3", price: 90, qty: 2, declined: true },
    { id: "r4", price: 110, qty: 2 },
  ];
  const initial = q.budgetSnapshot(rows, {}, { "p/a/Hours": 30 }, "p", {
    a: { name: "A" },
  });
  assert.equal(initial.amount, 310);
  const later = q.budgetSnapshot(
    rows,
    initial.prices,
    { "p/a/Hours": 55 },
    "p",
    { a: { name: "A" } },
  );
  assert.equal(later.amount, 310);
  assert.equal(later.pending, 820);
  assert.equal(
    q.budgetSnapshot(rows, {}, {}, "p", { a: { name: "A" } }).unpriced,
    1,
  );
});
test("A shared watch rule only routes visible messages when both projects and audiences qualify", () => {
  assert.equal(typeof q.routeMatches, "function");
  const d = {
    ...boss,
    projects: [project, { id: "to", participants: ["a", "lead"] }],
  };
  const rule = { source: "p", destination: "to", contains: "review" };
  assert.deepEqual(
    q.routeMatches(d, [rule], "to").map((m) => m.id),
    ["m"],
  );
  assert.equal(q.routeMatches({ ...d, posts: [] }, [rule], "to").length, 0);
  assert.equal(
    q.routeMatches({ ...d, projects: [project] }, [rule], "to").length,
    0,
  );
  assert.equal(
    q.routeMatches(d, [{ ...rule, source: "dm:a:b" }], "to").length,
    0,
  );
});

import * as files from "./cutroom-file.mjs";
test("Renaming a Cutroom copy or using a new browser keeps project links without matching on task title", () => {
  assert.equal(typeof files.cutroomKey, "function");
  const one = files.cutroomKey("p", { key: "A", title: "Shot" }, "doc");
  const two = files.cutroomKey("p", { key: "A", title: "Edited shot" }, "doc");
  assert.equal(one, two);
  assert.notEqual(
    one,
    files.cutroomKey("p", { key: "B", title: "Shot" }, "doc"),
  );
  assert.notEqual(one, files.cutroomKey("p", { key: "A" }, "otherDoc"));
  assert.notEqual(one, files.cutroomKey("other", { key: "A" }, "doc"));
});
test("A requested schedule range only applies to the matching approved deadline and unchanged start", () => {
  assert.equal(typeof q.startAfterApproval, "function");
  const saved = {
    request: "x",
    to: "2028-02-19",
    start: "2028-02-17",
    fromStart: "2028-02-10",
  };
  const fresh = { start: "2028-02-10", due: "2028-02-19" };
  assert.deepEqual(q.startAfterApproval(fresh, saved, "x"), {
    start: "2028-02-17",
  });
  assert.equal(q.startAfterApproval(fresh, saved, "y"), null);
  assert.equal(
    q.startAfterApproval({ ...fresh, due: "2028-02-18" }, saved, "x"),
    null,
  );
  assert.equal(
    q.startAfterApproval({ ...fresh, start: "2028-02-09" }, saved, "x"),
    null,
  );
});

test("Portable project files never include personal notes, permission grants, rates or reviews", () => {
  assert.equal(typeof q.projectPackage, "function");
  let db = apply({}, boss, "plans", "t", { stage: "Art", helpers: ["b"] });
  db = apply(db, boss, "accessDraft", "p", ["a"]);
  db = apply(db, boss, "rates", "p/a/Hours", "325");
  db = apply(db, boss, "boards", "notes", {
    id: "notes",
    title: "Salary",
    cards: [],
    edges: [],
  });
  const pack = q.projectPackage(boss, q.workspaceView(db, boss), "p");
  assert.equal(pack.tasks.length, 1);
  assert.ok(!/Salary|325|rates|accessDraft/.test(JSON.stringify(pack)));
  const loaded = q.reviewPackage(boss, {}, pack, "p");
  assert.equal(loaded.changes[0][0], "plans");
  assert.equal(loaded.changes[0][2].stage, "Art");
  assert.throws(() => q.reviewPackage(boss, {}, pack, "other"), /project/i);
  assert.throws(() => q.reviewPackage(b, {}, pack, "p"), /manager|lead/i);
  assert.equal(
    q.reviewPackage(boss, q.workspaceView(db, boss), pack, "p").changes.length,
    0,
  );
});
test("QBoard import stages unmatched titles for triage and skips cycles, ambiguous titles and overwrites", () => {
  assert.equal(typeof q.reviewPackage, "function");
  const data = {
    tasks: [
      { id: "x", title: "Shot", stage: "Layout", hours: 3 },
      { id: "y", title: "Frame", parent: "x", seconds: 8 },
      { id: "z", title: "New shot", start: "bad date" },
    ],
  };
  const review = q.reviewPackage(boss, {}, data, "p");
  assert.equal(review.changes.find((c) => c[1] === "s")[2].parent, "t");
  assert.equal(review.changes.filter((c) => c[0] === "drafts").length, 1);
  const old = q.reviewPackage(
    boss,
    { plans: { t: { level: "L3" } } },
    data,
    "p",
  );
  assert.ok(!old.changes.some((c) => c[1] === "t"));
  assert.ok(old.skipped.length);
  const loop = q.reviewPackage(
    boss,
    {},
    {
      tasks: [
        { id: "x", title: "Shot", parent: "y" },
        { id: "y", title: "Frame", parent: "x" },
      ],
    },
    "p",
  );
  assert.ok(loop.skipped.length);
  assert.throws(
    () =>
      q.reviewPackage(
        boss,
        {},
        {
          tasks: [
            { id: "x", title: "First" },
            { id: "x", title: "Second" },
          ],
        },
        "p",
      ),
    /duplicate/i,
  );
});
test("Personal backups are account-specific and refuse invalid board edges and circular folders", () => {
  assert.equal(typeof q.personalPackage, "function");
  const board = {
    id: "X",
    title: "Layout",
    cards: [
      {
        id: "F",
        kind: "Folder",
        parent: "",
        title: "Art",
        x: 0,
        y: 10,
        source: "",
        date: "",
      },
    ],
    edges: [],
  };
  const pack = q.personalPackage(a, {
    boards: { X: board },
    markers: {
      m: {
        id: "m",
        date: "2027-01-01",
        title: "Pickup",
        calendar: "Work",
        remind: true,
      },
    },
    rates: { x: "5000" },
  });
  assert.equal(q.reviewPackage(a, {}, pack, "").changes.length, 2);
  assert.throws(() => q.reviewPackage(b, {}, pack, ""), /account/i);
  pack.boards[0].cards[0].parent = "F";
  assert.throws(() => q.reviewPackage(a, {}, pack, ""), /folder|cycle/i);
  pack.boards[0].cards[0].parent = "";
  pack.boards[0].edges = [["F", "missing"]];
  assert.throws(() => q.reviewPackage(a, {}, pack, ""), /edge|connection/i);
});

test("Reminders follow the Dhaka date, dismiss per user and exclude inaccessible projects and completed approvals", () => {
  assert.equal(typeof q.alertsFor, "function");
  const local = {
    markers: {
      M: {
        id: "M",
        date: "2027-01-01",
        title: "Call",
        remind: true,
        time: "08:00",
      },
      X: {
        id: "X",
        date: "2027-01-01",
        title: "Private",
        remind: true,
        project: "missing",
      },
    },
    plans: { t: { handoff: "a" } },
    tickets: {
      r: {
        id: "r",
        task: "t",
        by: "a",
        to: "b",
        status: "Approved",
        type: "Review",
      },
    },
  };
  assert.equal(
    q.alertsFor(a, local, Date.parse("2027-01-01T01:59Z")).length,
    1,
  );
  const rows = q.alertsFor(a, local, Date.parse("2027-01-01T02:00Z"));
  assert.equal(rows.length, 2);
  const reminder = rows.find((r) => r.marker);
  assert.equal(reminder.title, "Call");
  assert.equal(
    q.alertsFor(
      a,
      { ...local, dismissed: { [reminder.id]: true } },
      Date.parse("2027-01-01T02:05Z"),
    ).length,
    1,
  );
});
test("Calendar scopes include co-assignees and the current stage owner without granting edit privileges", () => {
  assert.equal(q.responsible(tasks[0], { helpers: ["b"] }, "b"), true);
  assert.equal(q.responsible(tasks[0], { stageOwner: "b" }, "b"), true);
  assert.equal(q.planningLead(b, tasks[0]), false);
});
test("A former member cannot decide a handoff or read old production plans", () => {
  const db = apply({}, a, "plans", "t", { handoff: "b" });
  assert.equal(q.workspaceView(db, view("b", false)).plans, undefined);
  assert.throws(
    () =>
      q.handoffDecision(
        view("b", false),
        tasks[0],
        db.rows[Object.keys(db.rows)[0]].value,
        true,
        "Done",
      ),
    /project/i,
  );
});

test("Managers can hide dashboard sections without overwriting a member's preferences", () => {
  const mine = apply({}, a, "visibility", "setting", {
    projects: false,
    team: true,
  });
  const db = apply(mine, boss, "policy", "setting", {
    team: false,
    people: true,
  });
  assert.equal(q.workspaceView(db, a).visibility.team, false);
  assert.equal(q.workspaceView(db, a).visibility.projects, false);
  assert.equal(q.workspaceView(db, boss).visibility.team, false);
  assert.throws(
    () => apply(db, a, "policy", "setting", { team: true }),
    /allowed/i,
  );
  assert.equal(
    q.workspaceView(apply(db, boss, "policy", "setting", {}), a).visibility
      .team,
    true,
  );
});
test("Watch alerts only show unread posts from accessible routes and do not duplicate a thread", () => {
  const local = {
    rules: {
      r: { source: "p", contains: "Review" },
      s: { source: "p", contains: "", thread: "m" },
    },
  };
  assert.equal(q.alertsFor(b, local).length, 1);
  assert.equal(q.alertsFor(a, local).length, 0);
  assert.equal(q.alertsFor({ ...b, read: ["m"] }, local).length, 0);
  assert.equal(q.alertsFor(view("b", false), local).length, 0);
});

test("A project lead can apply a requested change with its decision as one operation", () => {
  const ticket = {
    id: "t1",
    type: "Add a teammate",
    task: "t",
    project: "p",
    status: "Pending",
    by: "a",
    to: "lead",
    value: "b",
    reason: "Add b",
  };
  const db = apply({}, a, "tickets", "t1", ticket);
  const changes = q.reviewChanges(boss, {}, ticket, true, "", 75);
  const saved = q.recordChanges(db, boss, changes, "accept", db, {
    permanent: true,
  });
  assert.deepEqual(q.workspaceView(saved, b).plans.t.helpers, ["b"]);
  assert.equal(q.workspaceView(saved, a).tickets.t1.status, "Approved");
  assert.equal(q.alertsFor(a, q.workspaceView(saved, a)).length, 1);
  assert.throws(
    () => q.reviewChanges(b, {}, { ...ticket, to: "b" }, true, "", 75),
    /lead/i,
  );
  assert.equal(
    q.reviewChanges(boss, {}, ticket, false, "Not required", 75).length,
    1,
  );
  const edit = {
    ...ticket,
    type: "Edit description",
    value: "New brief",
    previous: "",
  };
  assert.equal(
    q
      .reviewChanges(boss, {}, edit, true, "", 75)
      .find((c) => c[0] === "plans")[2].description,
    "New brief",
  );
  assert.equal(tasks[0].description, undefined);
  assert.throws(
    () =>
      q.reviewChanges(
        boss,
        { plans: { t: { description: "Updated" } } },
        edit,
        true,
        "",
        75,
      ),
    /changed/i,
  );
});
test("Stage requests reject a stale target and credit the departing stage exactly once", () => {
  const ticket = {
    id: "r",
    type: "Change stage",
    task: "t",
    project: "p",
    status: "Pending",
    by: "a",
    to: "lead",
    value: "Color",
    previous: "Art",
    reason: "Color",
  };
  const before = { stage: "Art", seconds: 12 };
  const plan = q
    .reviewChanges(boss, { plans: { t: before } }, ticket, true, "", 75)
    .find((c) => c[0] === "plans")[2];
  assert.equal(plan.stage, "Color");
  assert.equal(plan.credits[0].seconds, 12);
  assert.throws(
    () => q.reviewChanges(boss, { plans: { t: plan } }, ticket, true, "", 80),
    /changed/i,
  );
  assert.throws(
    () =>
      q.reviewChanges(
        { ...boss, tasks: [{ ...tasks[0], phase: "Done" }] },
        { plans: { t: before } },
        ticket,
        true,
        "",
        80,
      ),
    /complete/i,
  );
});

test("Imported unassigned tasks keep stages, credits and the approved project link on assignment", () => {
  const data = {
    tasks: [
      {
        id: "new",
        title: "New shot",
        stage: "Art",
        assignees: ["b"],
        stageMode: "Art",
        caption: "Sketch characters",
        cost59: 800,
        hours: 2,
        seconds: 10,
        parent: "t",
        stageHistory: [
          {
            from: "Layout",
            to: "Art",
            time: "2026-12-01T00:00:00Z",
            seconds: 10,
            people: ["b"],
            by: "b",
          },
        ],
      },
    ],
  };
  const draft = q.reviewPackage(boss, {}, data, "p").changes[0][2];
  assert.equal(draft.description, "Sketch characters");
  assert.equal(draft.plan.type, "Art");
  assert.equal(draft.plan.cost, 800);
  assert.equal(draft.plan.parent, "t");
  assert.equal(draft.plan.credits[0].people[0], "b");
  const task = {
    id: "newest",
    project: "p",
    owner: "a",
    title: "New shot",
    requestKey: draft.id,
  };
  const updates = q.assignmentChanges(
    { ...boss, tasks: [...tasks, task] },
    draft,
    task,
  );
  assert.equal(updates.find((c) => c[0] === "plans")[2].stage, "Art");
  assert.ok(updates.find((c) => c[0] === "drafts" && c[2] === null));
  assert.throws(
    () => q.assignmentChanges(boss, draft, { ...task, project: "other" }),
    /project/i,
  );
});
test("Old tab data needs explicit selection and only transfers the active account's personal records or the chosen project", () => {
  const stored = {
    boards: { n: { id: "n", title: "Notes", cards: [], edges: [] } },
    plans: { t: { stage: "Color" } },
    accessDraft: { p: ["b"] },
    ratings: { b: [{}] },
  };
  const personal = q.previousPackage(a, stored, "");
  assert.equal(personal.user, "a");
  assert.equal(personal.boards.length, 1);
  assert.equal(personal.tasks, undefined);
  assert.equal(personal.ratings, undefined);
  const shared = q.previousPackage(boss, stored, "p");
  assert.equal(shared.tasks.length, 1);
  assert.equal(shared.accessDraft, undefined);
  assert.throws(() => q.previousPackage(a, stored, "p"), /manager|lead/i);
});

test("Batch edits validate against earlier rows and cannot create circular parents", () => {
  assert.throws(
    () =>
      q.recordChanges(
        {},
        boss,
        [
          ["plans", "s", { parent: "t" }],
          ["plans", "t", { parent: "s" }],
        ],
        "link",
      ),
    /parent/i,
  );
});
test("Personal restore detects a repeated ID before confirming a batch", () => {
  const board = { id: "test", title: "Notes", cards: [], edges: [] };
  const file = {
    format: "qboard-personal-1",
    user: "a",
    boards: [board, board],
  };
  assert.throws(() => q.reviewPackage(a, {}, file, ""), /duplicate/i);
});
test("A removed contributor cannot block a new handoff after a roster change", () => {
  const plan = q.planUpdate(
    a,
    tasks[0],
    { stageOwner: "former", helpers: ["former"] },
    { handoff: "b" },
  );
  assert.equal(plan.stageOwner || "", "");
  assert.equal(plan.handoff, "b");
  assert.deepEqual(plan.helpers, []);
});

import { taskStatus } from "./task-status.mjs";

test("Custom production phases respect the configured finish, review decisions and schedule", () => {
  const current = {
    owner: "a",
    phase: "Animation",
    start: "2026-12-29",
    due: "2027-01-05",
  };
  const state = (patch) =>
    taskStatus({ ...current, ...patch }, "Released", "2026-12-29");
  assert.equal(state({ phase: "Released", review: "Approved" }), "Complete");
  assert.equal(state({ review: "Approved" }), "Approved");
  assert.equal(state({ review: "Submitted", due: "" }), "In review");
  assert.equal(
    state({ review: "Changes requested", phase: "Submitted" }),
    "Needs revision",
  );
  assert.equal(state({ phase: "Review" }), "In review");
  assert.equal(state({ owner: "" }), "To plan");
  assert.equal(state({ due: "" }), "To plan");
  assert.equal(state({ start: "2026-12-30" }), "Assigned");
  assert.equal(state({}), "In progress");
  assert.equal(state({ phase: "To do" }), "Assigned");
  assert.equal(state({ phase: "Blocking" }), "In progress");
  assert.equal(
    state({ phase: "Completed" }),
    "In progress",
    "A custom project controls its own finished phase",
  );
});

test("Moving a future assignment from To do to In progress changes its symbol immediately", () => {
  const task = {
    owner: "si",
    phase: "To do",
    start: "2026-12-31",
    due: "2027-01-02",
  };
  const status = (patch) =>
    taskStatus({ ...task, ...patch }, "Completed", "2026-12-29");
  assert.equal(status({}), "Assigned");
  assert.equal(status({ phase: "In progress" }), "In progress");
  assert.equal(status({ phase: "In progress", due: "" }), "In progress");
  assert.equal(status({ phase: "Completed" }), "Complete");
  assert.equal(
    status({ phase: "In progress", start: "", due: "", review: "Approved" }),
    "In progress",
  );
  assert.equal(status({ phase: "To do", review: "Submitted" }), "Assigned");
  assert.equal(status({ phase: "To do", due: "" }), "To plan");
});

import {
  deskRedirect,
  canSupervise,
  projectTrail,
} from "./workspace-navigation.mjs";

test("Previous dashboard routes split work by person without exposing another account through My tasks", () => {
  assert.deepEqual(deskRedirect("Dashboard", "", "Overview", "a"), [
    "My tasks",
    "Week",
  ]);
  assert.deepEqual(deskRedirect("Dashboard", "Week", "b", "a"), [
    "Admin",
    "Supervisor",
    "Week",
    "b",
  ]);
  assert.deepEqual(deskRedirect("Dashboard", "Delivery", "a", "a"), [
    "My tasks",
    "Performance",
  ]);
  assert.deepEqual(deskRedirect("Dashboard", "Delivery", "b", "a"), [
    "Admin",
    "Supervisor",
    "Performance",
    "b",
  ]);
  assert.equal(deskRedirect("My tasks", "Review", "Overview", "a"), null);
  assert.deepEqual(deskRedirect("Supervisor", "Performance", "b", "a"), [
    "Admin",
    "Supervisor",
    "Performance",
    "b",
  ]);
  assert.deepEqual(deskRedirect("Dashboard", "Supervisor", "Overview", "a"), [
    "Admin",
    "Supervisor",
  ]);
  assert.equal(deskRedirect("Projects", "p", "Task", "a"), null);
  assert.equal(canSupervise(a), false);
  assert.equal(canSupervise(boss), true);
  assert.equal(canSupervise({ ...b, reviewer: true }), true);
});
test("Breadcrumbs follow accessible parents by ID even when two projects have the same name", () => {
  const projects = [
    { id: "a", name: "Home" },
    { id: "b", name: "Home" },
    { id: "c", name: "Head", parent: "b" },
  ];
  assert.deepEqual(
    projectTrail(projects, "c").map((t) => t.id),
    ["b", "c"],
  );
  assert.deepEqual(
    projectTrail(projects.slice(2), "c").map((t) => t.id),
    ["c"],
  );
  assert.deepEqual(projectTrail(projects, "missing"), []);
});
