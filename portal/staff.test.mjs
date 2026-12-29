import test from "node:test";
import assert from "node:assert/strict";
import { seed, day } from "./seed.mjs";
import { apply, view } from "./model.mjs";
import { initialOrganization } from "./organization.mjs";
import { addStaffExamples, attendanceSummary, results } from "./staff.mjs";
function demo() {
  const d = seed();
  d.organization = initialOrganization();
  addStaffExamples(d);
  return d;
}
test("Self profile is versioned and cannot grant permissions or redirect identity", () => {
  const d = demo(),
    p = d.organization.people.nt;
  apply(d, "nt", {
    op: "profile",
    name: "  Nadia   T. ",
    bio: "Look development",
    version: 1,
    roleId: "admin",
    email: "change@example.org",
    department: "Production",
    user: "aa",
  });
  assert.equal(p.name, "Nadia T.");
  assert.equal(p.roleId, "staff");
  assert.equal(p.email, "");
  assert.equal(p.department, "Animation");
  assert.equal(view(d, "aa").people.nt.bio, "Look development");
  assert.equal(d.organization.history[0].by, "nt");
  assert.throws(
    () => apply(d, "nt", { op: "profile", name: "N", version: 1 }),
    /changed/,
  );
  assert.throws(
    () => apply(d, "nt", { op: "profile", name: "TOWSIF", version: 2 }),
    /already/,
  );
  assert.equal(view(d, "nt").admin, undefined);
});
test("A review of a new account and a rename preserve position, team, job history and module permissions", () => {
  const d = demo(),
    p = {
      name: "Test artist",
      email: "artist@example.org",
      title: "Junior",
      roleId: "staff",
      mode: "Studio",
      supervisor: "aa",
      department: "Animation",
    };
  const a = { op: "organization", kind: "user", version: 1, value: p };
  apply(d, "th", { ...a, preview: true });
  assert.equal(d.organization.version, 1);
  const { key } = apply(d, "th", a);
  assert.ok(
    d.organization.teams
      .find((x) => x.id === "Animation")
      .members.includes(key),
  );
  apply(d, "th", {
    op: "members",
    project: "head",
    members: [...d.projects.find((t) => t.id === "head").members, key],
  });
  apply(d, "th", {
    op: "space",
    space: "p:head",
    action: "group",
    value: {
      name: "Look dev",
      members: [key],
      roles: {
        [key]: {
          title: "Colour",
          writer: "Off",
          flow: "View",
          preset: "Editor",
        },
      },
    },
  });
  const g = view(d, "th").spaces["p:head"].groups[0];
  apply(d, "th", {
    op: "space",
    space: "p:head",
    action: "group",
    value: { ...g, name: "Editorial", members: [key, "nt"] },
  });
  apply(d, "th", {
    ...a,
    id: key,
    version: d.organization.version,
    value: { ...p, name: "Editor", title: "Edit assistant" },
  });
  const v = view(d, key);
  assert.equal(v.people[key].name, "Editor");
  assert.equal(v.people[key].role, "Edit assistant");
  const group = v.spaces["p:head"].groups[0];
  assert.equal(group.name, "Editorial");
  assert.equal(group.roles[key].title, "Colour");
  assert.ok(group.members.includes("nt"));
  const r = v.projects.find((x) => x.id === "head").moduleRights;
  assert.equal(r.writer, "Off");
  assert.equal(r.flow, "View");
  assert.equal(r.story, "Off");
  assert.throws(() =>
    apply(d, key, {
      op: "space",
      space: "p:head",
      action: "group",
      value: { ...g, name: "No" },
    }),
  );
});
test("Only the worker, direct manager, division leads and admin receive personal attendance and scores", () => {
  const d = demo();
  assert.deepEqual(Object.keys(view(d, "nt").summaries), ["nt"]);
  assert.ok(view(d, "aa").summaries.nt);
  assert.ok(view(d, "th").summaries.nt);
  assert.equal(view(d, "nt").summaries.si, undefined);
  assert.equal(view(d, "lk").summaries.lk.shift, null);
  d.organization.people.aa.roleId = "supervisor";
  d.organization.people.nt.supervisor = "th";
  assert.ok(view(d, "aa").summaries.nt);
  d.organization.teams.forEach(
    (t) => (t.leads = t.leads.filter((u) => u !== "aa")),
  );
  assert.equal(view(d, "aa").summaries.nt, undefined);
  assert.equal(
    view(d, "aa").events.some((e) => e.user === "nt"),
    false,
  );
});
test("Timing ratings average attempts per completed task and omit undated work", () => {
  const now = Date.now(),
    d = { projects: [{ id: "p", done: "Complete" }] },
    t = {
      project: "p",
      phase: "Complete",
      deliveries: [
        { at: now, due: day(now) },
        { at: now, due: day(now - 2 * 86400000) },
      ],
    };
  assert.equal(
    results(d, [t, { ...t, phase: "Todo" }, { ...t, deliveries: [] }]).average,
    "90%",
  );
  assert.equal(results(d, []).average, "—");
  const events = [
    { dir: "IN", at: now - 3600000, source: "Device" },
    { dir: "OUT", at: now - 1, source: "Device", issue: "Hold" },
    { dir: "OUT", at: now, source: "Device" },
  ];
  assert.deepEqual(attendanceSummary(events, now), {
    state: "Checked out",
    last: now,
    mode: "Studio",
    days: 1,
    minutes: 60,
  });
});
test("Cashbook entitlement is bound to a single account ID, independent of claims, name or admin role", () => {
  const d = demo(),
    a = {
      op: "journal",
      date: day(),
      kind: "Expense",
      category: "Camera",
      cents: 123456,
      note: "Private entry",
    };
  for (const u of ["nt", "th", "aa"])
    assert.throws(() => apply(d, u, { ...a, user: "tw" }));
  for (const cents of [-5, 0, 2.4, 1e13])
    assert.throws(() => apply(d, "tw", { ...a, cents }));
  apply(d, "tw", a);
  const key = d.journal[0].id;
  assert.equal(JSON.stringify(view(d, "th")).includes("Private entry"), false);
  d.organization.people.tw.name = "Renamed";
  d.organization.people.si.name = "Towsif";
  assert.equal(view(d, "si").finance, undefined);
  assert.equal(view(d, "tw").finance.entries.length, 1);
  assert.throws(() => apply(d, "tw", { op: "journal", void: key, reason: "" }));
  apply(d, "tw", { op: "journal", void: key, reason: "Duplicate" });
  assert.equal(d.journal[0].voided.by, "tw");
  assert.equal(d.journal[0].cents, 123456);
  assert.throws(() =>
    apply(d, "tw", { op: "journal", void: key, reason: "Again" }),
  );
});
