import { test } from "node:test";
import assert from "node:assert/strict";
import { seed, day, offset, simple } from "./seed.mjs";
import { view, apply } from "./model.mjs";
import { getOrg, accessSource, personKeys } from "./organization.mjs";
import { pendingExtension } from "./task-work.mjs";
import { updates } from "./updates.mjs";
import { searchPortal } from "./search.mjs";

const admin = (d, kind, id, value, opts = {}, actor = "th") =>
  apply(d, actor, {
    op: "organization",
    kind,
    id,
    value,
    version: getOrg(d).version,
    ...opts,
  });
const edit = (d, k, changes) =>
  admin(d, "user", k, { ...getOrg(d).people[k], ...changes });
const create = (d, values = {}) =>
  admin(d, "user", "", {
    name: "Zara Sample",
    mode: "Studio",
    title: "Lighting artist",
    roleId: "supervisor",
    department: "Animation",
    supervisor: "aa",
    ...values,
  }).key;
const grant = (d, subject, rules, opts) =>
  admin(d, "access", subject, { rules }, opts);
const has = (d, u, p) => view(d, u).projects.some((x) => x.id === p);
function request(d, user = "nt", type = "Leave") {
  apply(d, user, {
    op: "report",
    type,
    date: day(),
    end: day(),
    leaveType: "Casual",
    equipment: "Tablet",
    reason: "Test approval routing",
  });
  return d.reports[0];
}

test("only admins can inspect and edit organization data, including in a preview", () => {
  const d = seed();
  for (const user of ["aa", "nt", "lk"]) {
    const snapshot = view(d, user);
    assert.equal(snapshot.admin, undefined);
    assert.equal(snapshot.people.aa.email, undefined);
    assert.ok(snapshot.projects.every((x) => !x.rules));
    assert.throws(
      () =>
        admin(d, "status", "si", { active: false }, { preview: true }, user),
      /Only admins/,
    );
  }
  assert.throws(() => admin(d, "role", "admin", { remove: true }), /protected/);
  assert.throws(() => admin(d, "status", "th", { active: false }), /your own/);
  assert.throws(() => edit(d, "th", { roleId: "staff" }), /own admin/);
  assert.throws(
    () => admin(d, "role", "", { name: "Extra", permissions: ["admin"] }),
    /unavailable/,
  );
  assert.throws(() => grant(d, "user:th", { head: "exclude" }), /protected/);
  assert.throws(
    () => edit(d, "aa", { roleId: "staff" }),
    /two active reviewers/,
  );
  assert.throws(() => edit(d, "th", { supervisor: "aa" }), /reporting loop/);
  assert.throws(() => edit(d, "nt", { supervisor: "si" }), /active supervisor/);
  assert.equal(getOrg(d).version, 1);
});

test("previews and stale changes are isolated. IDs survive renames and history keeps the actor", () => {
  const d = seed(),
    before = structuredClone(d);
  const plan = grant(d, "user:lk", { paint: "exclude" }, { preview: true });
  assert.equal(plan.handoffs.length, 2);
  assert.deepEqual(d, before);
  const k = create(d, { email: "TEST@example.org" });
  assert.equal(view(d, "th").admin.people[k].email, "test@example.org");
  assert.ok(view(d, "aa").directReports.includes(k));
  assert.equal(view(d, k).projects.length, 0);
  assert.throws(
    () => create(d, { name: "Another", email: "test@example.org" }),
    /already assigned/,
  );
  assert.throws(() => edit(d, k, { name: "arif ahmed" }), /already in use/);
  assert.throws(
    () => admin(d, "status", k, { active: false }, { version: 1 }),
    /organization has changed/,
  );
  edit(d, k, { name: "Zara Demo" });
  assert.equal(view(d, k).people[k].name, "Zara Demo");
  assert.equal(getOrg(d).history[0].by, "th");
  assert.equal(getOrg(d).history.length, 2);
});

test("a team listing is separate from access. New subprojects inherit branch grants and honor narrower personal rules", () => {
  const d = seed(),
    u = create(d);
  assert.ok(
    view(d, u).teams.some((t) => t.id === "Animation" && !t.projects.length),
  );
  grant(d, "team:Animation", { alif: "tree" });
  assert.ok(has(d, u, "paint"));
  apply(d, u, {
    op: "project",
    project: "head",
    name: "Lighting",
    phases: simple,
  });
  const child = d.projects.at(-1);
  assert.ok(has(d, u, child.id));
  assert.deepEqual(child.members, []);
  grant(d, "user:" + u, { head: "exclude", eye: "allow" });
  const v = view(d, u);
  assert.ok(has(d, u, "eye"));
  for (const p of ["head", child.id, "paint", "test"]) {
    assert.ok(!has(d, u, p));
    for (const items of [
      v.tasks,
      v.boards,
      v.files,
      v.posts,
      v.refs,
      updates(v),
    ])
      assert.ok(!items.some((x) => x.project === p));
  }
  assert.equal(searchPortal(v, "Refine eyelid").length, 0);
  assert.throws(() =>
    apply(d, u, { op: "move", task: "t0", phase: "Blocking" }),
  );
  assert.throws(() =>
    apply(d, u, { op: "post", project: "head", text: "No access" }),
  );
  grant(d, "user:" + u, { head: "inherit", eye: "inherit" });
  assert.ok(has(d, u, child.id));
  edit(d, u, { department: "Fabrication" });
  assert.ok(!has(d, u, child.id));
  assert.ok(!view(d, u).teams.some((x) => x.id === "Animation"));
});

test("project view applies team grants and individual exceptions together. Exceptions beat broad roles", () => {
  const d = seed();
  admin(d, "projectAccess", "head", {
    rules: { "team:Paint": "tree", "user:lk": "deny", "user:aa": "exclude" },
  });
  assert.ok(!has(d, "lk", "head"));
  assert.ok(has(d, "lk", "eye"));
  assert.ok(!has(d, "aa", "paint"));
  assert.equal(
    accessSource(
      getOrg(d),
      d.projects,
      d.projects.find((p) => p.id === "eye"),
      "lk",
    ).ok,
    true,
  );
  assert.throws(() =>
    apply(d, "aa", { op: "members", project: "head", members: ["lk"] }),
  );
  grant(d, "user:aa", { head: "inherit" });
  assert.ok(has(d, "aa", "head"));
  assert.throws(
    () =>
      apply(d, "aa", {
        op: "members",
        project: "head",
        members: ["nt", "si", "rm", "lk"],
      }),
    /controlled in Admin/,
  );
  assert.throws(
    () => grant(d, "team:Paint", { head: "invalid" }),
    /Invalid project rule/,
  );
});

test("a team exception can stop branch sharing without blocking a different group or a narrower personal grant", () => {
  const d = seed(),
    u = create(d);
  grant(d, "team:Animation", { alif: "tree", head: "exclude" });
  assert.ok(has(d, u, "prop"));
  assert.ok(!has(d, u, "head"));
  assert.ok(!has(d, u, "paint"));
  const group = admin(d, "team", "", {
    type: "Group",
    name: "Editorial",
    leads: [],
    members: [u],
    projects: [],
  }).key;
  grant(d, "team:" + group, { paint: "allow" });
  assert.ok(has(d, u, "paint"));
  assert.ok(
    !view(d, u)
      .teams.find((t) => t.id === "Animation")
      .projects.includes("paint"),
  );
  assert.ok(
    view(d, u)
      .teams.find((t) => t.id === group)
      .projects.includes("paint"),
  );
  grant(d, "user:" + u, { eye: "tree", paint: "deny" });
  assert.ok(has(d, u, "test"));
  assert.ok(!has(d, u, "paint"));
  grant(d, "team:Animation", { head: "deny" });
  assert.ok(!has(d, u, "head"));
  grant(d, "user:" + u, { eye: "inherit" });
  assert.ok(has(d, u, "eye"));
});
test("suspended members are hidden and retain their previous grant after another roster edit", () => {
  const d = seed();
  admin(d, "status", "nt", { active: false });
  const p = view(d, "aa").projects.find((p) => p.id === "head");
  assert.ok(!p.members.includes("nt"));
  assert.ok(!p.participants.includes("nt"));
  apply(d, "aa", {
    op: "members",
    project: "head",
    members: [...p.members, "lk"],
  });
  admin(d, "status", "nt", { active: true });
  assert.ok(has(d, "nt", "head"));
  assert.ok(has(d, "lk", "head"));
});
test("custom roles govern delivery, sharing, assignments, contacts and studio shifts separately", () => {
  const d = seed(),
    u = create(d);
  const sign = { op: "review", task: "t3", status: "Approved" };
  grant(d, "user:" + u, { head: "allow" });
  assert.throws(() => apply(d, u, sign));
  assert.throws(() =>
    apply(d, u, { op: "members", project: "head", members: [] }),
  );
  const r = admin(d, "role", "", {
    name: "Lighting lead",
    permissions: ["approve", "attendance", "supervise"],
  }).key;
  edit(d, u, { roleId: r });
  const lead = view(d, u);
  assert.ok(lead.rights.includes("manage"));
  assert.ok(lead.events.some((e) => e.user !== "nt"));
  assert.equal(lead.admin, undefined);
  assert.equal(lead.projects.length, 1);
  apply(d, u, sign);
  assert.equal(d.tasks.find((t) => t.id === "t3").review, "Approved");
  assert.throws(() => admin(d, "role", r, { remove: true }), /Reassign/);
  admin(d, "role", r, { name: "External", restricted: true, permissions: [] });
  const limited = view(d, u);
  assert.ok(!limited.contacts.includes("lk"));
  assert.equal(limited.events.length, 0);
  assert.ok(!limited.projects[0].managers.includes(u));
  assert.throws(() =>
    apply(d, u, {
      op: "project",
      project: "head",
      name: "Test",
      phases: simple,
    }),
  );
});

test("departments transfer members. Groups can span departments and limit channel history to current members", () => {
  const d = seed(),
    u = create(d);
  const group = admin(d, "team", "", {
    name: "Editorial",
    type: "Group",
    members: [u, "nt"],
    leads: ["aa"],
    projects: ["web"],
  }).key;
  const team = "team:" + group;
  apply(d, "nt", { op: "post", project: team, text: "Review the cut" });
  assert.ok(view(d, u).posts.some((x) => x.project === team));
  assert.ok(!has(d, u, "web"));
  grant(d, team, { web: "allow" });
  assert.ok(has(d, u, "web"));
  const dep = admin(d, "team", "", {
    name: "Lighting",
    type: "Department",
    members: [u],
    leads: ["aa"],
    projects: [],
  }).key;
  assert.equal(getOrg(d).people[u].department, dep);
  assert.equal(view(d, u).supervisor, "aa");
  assert.ok(view(d, u).teams.some((t) => t.id === group));
  assert.ok(
    !getOrg(d)
      .teams.find((x) => x.id === "Animation")
      .members.includes(u),
  );
  admin(d, "team", group, {
    ...getOrg(d).teams.find((x) => x.id === group),
    members: ["nt"],
  });
  assert.ok(!has(d, u, "web"));
  assert.ok(!view(d, u).posts.some((x) => x.project === team));
  assert.throws(() =>
    apply(d, u, { op: "post", project: team, text: "No longer a member" }),
  );
});

test("supervisor changes redirect open private requests, preserve closed decisions and keep reviewers independent", () => {
  const d = seed(),
    u = create(d);
  const closed = request(d);
  apply(d, "aa", { op: "decision", id: closed.id, status: "Approved" });
  const pending = request(d),
    before = structuredClone(closed);
  const result = edit(d, "nt", { supervisor: u });
  assert.ok(result.rerouted > 0);
  assert.equal(pending.assigned, u);
  assert.deepEqual(closed, before);
  assert.ok(view(d, u).directReports.includes("nt"));
  assert.equal(view(d, "nt").reportRoutes.Leave.owner, u);
  assert.equal(view(d, "nt").reportRoutes["Attendance correction"].owner, "th");
  assert.ok(view(d, u).reports.some((r) => r.id === pending.id));
  for (const k of ["th", "aa", "si"])
    assert.ok(!view(d, k).reports.some((r) => r.id === pending.id));
  assert.throws(() =>
    apply(d, "aa", { op: "decision", id: pending.id, status: "Approved" }),
  );
  admin(d, "routing", "", { operations: u, delegate: "aa" });
  assert.equal(view(d, u).reportRoutes["Bug report"].owner, "aa");
  for (const k of personKeys(getOrg(d)))
    for (const route of Object.values(view(d, k).reportRoutes))
      assert.notEqual(route.owner, k);
  assert.throws(() => edit(d, "aa", { supervisor: u }), /reporting loop/);
});

test("suspending a supervisor hands off the reporting line, reviewer responsibilities and active work", () => {
  const d = seed(),
    backup = create(d),
    pending = request(d);
  const done = d.tasks.find((x) => x.id === "t4");
  const result = admin(d, "status", "aa", { active: false });
  assert.ok(result.handoffs.length);
  assert.equal(done.owner, "aa");
  assert.equal(view(d, "nt").supervisor, "th");
  assert.equal(getOrg(d).delegate, backup);
  assert.equal(pending.assigned, "th");
  assert.ok(!getOrg(d).teams.some((t) => t.leads.includes("aa")));
  assert.throws(() => view(d, "aa"), /unavailable/);
  assert.throws(
    () => apply(d, "aa", { op: "prefs", value: {} }),
    /unavailable/,
  );
  assert.ok(!view(d, "nt").contacts.includes("aa"));
  admin(d, "status", "aa", { active: true });
  assert.ok(has(d, "aa", "head"));
  assert.equal(d.tasks.find((x) => x.id === "t1").owner, "th");
  assert.equal(done.owner, "aa");
});

test("losing access requires a valid handoff, closes pending extensions and preserves authorship", () => {
  const d = seed(),
    t = d.tasks.find((x) => x.id === "t0");
  apply(d, "nt", {
    op: "extension",
    task: t.id,
    status: "Requested",
    to: offset(4),
    reason: "Waiting on reference",
  });
  assert.ok(pendingExtension(t));
  const before = structuredClone(d);
  assert.throws(
    () => grant(d, "user:nt", { head: "deny" }, { transfer: "lk" }),
    /handoff owner/,
  );
  assert.deepEqual(d, before);
  const result = grant(d, "user:nt", { head: "deny" }, { transfer: "si" });
  assert.ok(result.handoffs.some((x) => x.includes(t.title)));
  assert.ok(!pendingExtension(t));
  assert.equal(t.owner, "si");
  assert.equal(t.history[0].by, "th");
  assert.ok(!has(d, "nt", "head"));
  assert.ok(!view(d, "nt").tasks.some((x) => x.id === t.id));
  assert.ok(view(d, "si").tasks.some((x) => x.id === t.id));
});

test("reopened issues use today's supervisor and do not inherit an old escalation", () => {
  const d = seed(),
    u = create(d);
  const issue = request(d, "nt", "Equipment");
  const act = (k, status) =>
    apply(d, k, { op: "decision", id: issue.id, status, note: "Test review" });
  act("aa", "Escalated");
  act("th", "In review");
  act("th", "Resolved");
  edit(d, "nt", { supervisor: u });
  assert.equal(issue.assigned, "th");
  act("nt", "Reopened");
  assert.equal(issue.assigned, u);
  edit(d, "si", { title: "Animator" });
  assert.equal(issue.assigned, u);
});
