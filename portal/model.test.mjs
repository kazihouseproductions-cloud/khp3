import { searchPortal } from "./search.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { seed, day, simple } from "./seed.mjs";
import { view, apply, current } from "./model.mjs";
import { updates, suggestions } from "./updates.mjs";
test("linked uploads generate one message notification while standalone uploads still notify", () => {
  const d = seed(),
    now = Date.now();
  apply(
    d,
    "si",
    { op: "upload", project: "head", name: "proof.jpg", blob: "abc", size: 20 },
    now,
  );
  const file = d.files[0];
  assert.ok(updates(view(d, "nt")).some((x) => x.file === file.id));
  apply(
    d,
    "si",
    {
      op: "post",
      project: "head",
      text: "@Nadia Tariq",
      links: [{ kind: "File", id: file.id, version: 1 }],
    },
    now + 50,
  );
  const feed = updates(view(d, "nt"));
  assert.equal(
    feed.filter((x) => x.file === file.id || x.id === d.posts.at(-1).id).length,
    1,
  );
  assert.equal(feed.find((x) => x.id === d.posts.at(-1).id).kind, "Mention");
});
const event = (d, u, t) => updates(view(d, u)).find((r) => r.task === t);
test("department and group membership narrows work, channel access and attachments", () => {
  const d = seed(),
    artist = view(d, "nt"),
    contractor = view(d, "lk");
  assert.deepEqual(
    artist.teams.map((t) => t.id),
    ["Animation", "character"],
  );
  assert.deepEqual(
    contractor.teams.map((t) => t.id),
    ["Paint"],
  );
  for (const user of ["th", "aa", "si", "lk", "rm", "nt"]) {
    const v = view(d, user);
    for (const t of v.teams) {
      assert.ok(t.participants.includes(user));
      assert.ok(t.projects.every((id) => v.projects.some((p) => id === p.id)));
    }
  }
  const msg = {
    op: "post",
    project: "team:character",
    text: "The eye test is ready",
  };
  assert.throws(() => apply(d, "lk", msg));
  apply(d, "nt", msg);
  assert.ok(view(d, "rm").posts.some((x) => x.text === msg.text));
  assert.ok(!view(d, "lk").posts.some((x) => x.text === msg.text));
  assert.throws(() =>
    apply(d, "nt", {
      ...msg,
      folder: "paint",
      links: [{ kind: "Moodboard", id: "b3" }],
    }),
  );
});
test("creative saves require project access and the last saved editor revision", () => {
  const d = seed();
  const a = {
    op: "creative",
    project: "head",
    id: "b1",
    expected: 0,
    doc: {
      revision: 1,
      title: "Expressions",
      present: { items: [{}], connections: [] },
    },
  };
  assert.throws(() => apply(d, "lk", a));
  apply(d, "th", a);
  assert.equal(
    view(d, "nt").boards.find((b) => b.id === "b1").name,
    "Expressions",
  );
  assert.ok(!view(d, "lk").boards.some((b) => b.id === "b1"));
  assert.throws(() => apply(d, "th", a), /newer edit/);
  assert.throws(() => apply(d, "th", { ...a, id: "b2" }));
  apply(d, "aa", {
    ...a,
    id: "b2",
    doc: { revision: 1, project: { title: "Eye test", clips: [{}, {}] } },
  });
  assert.equal(view(d, "si").boards.find((b) => b.id === "b2").count, 2);
  assert.equal(view(d, "nt").documents, undefined);
});
test("a Paint contractor has the path but only Paint content and collaborators", () => {
  const d = seed(),
    v = view(d, "lk");
  assert.deepEqual(
    v.projects.map((x) => x.path),
    ["Alif / Prop / Head / Paint"],
  );
  for (const k of ["files", "posts", "tasks", "boards", "refs"])
    assert.ok(v[k].length && v[k].every((x) => x.project === "paint"));
  assert.deepEqual(v.contacts, ["aa", "lk", "th"]);
  assert.deepEqual(
    v.library.map((x) => x.id),
    ["lib0"],
  );
  assert.equal(v.events.length, 0);
  for (const project of ["head", "dm:lk:nt", "team:Animation"])
    assert.throws(() => apply(d, "lk", { op: "post", project, text: "test" }));
  assert.throws(() =>
    apply(d, "nt", { op: "post", project: "dm:lk:nt", text: "test" }),
  );
  assert.throws(() =>
    apply(d, "lk", {
      op: "post",
      project: "paint",
      file: "model",
      text: "test",
    }),
  );
  apply(d, "lk", { op: "post", project: "dm:aa:lk", text: "proof" });
  assert.ok(view(d, "aa").posts.some((x) => x.text === "proof"));
  assert.ok(!view(d, "th").posts.some((x) => x.text === "proof"));
});
test("root creation is restricted, and a child grant is independent of parent access", () => {
  const d = seed(),
    newProject = { op: "project", name: "Proof", project: "", phases: simple };
  assert.throws(() => apply(d, "aa", newProject));
  apply(d, "th", newProject);
  const root = d.projects.at(-1).id;
  apply(d, "aa", { ...newProject, project: root, name: "Review" });
  const child = d.projects.at(-1).id;
  apply(d, "aa", { op: "members", project: child, members: ["nt"] });
  assert.ok(!view(d, "nt").projects.some((x) => x.id === root));
  assert.equal(view(d, "nt").projects.at(-1).path, "Proof / Review");
  assert.throws(() =>
    apply(d, "aa", { op: "members", project: root, members: ["nt"] }),
  );
  assert.throws(
    () => apply(d, "aa", { op: "members", project: "paint", members: [] }),
    /Reassign/,
  );
});
test("an occupied phase needs a valid destination and never changes the parent", () => {
  const d = seed(),
    before = structuredClone(d.projects.find((p) => p.id === "head"));
  const rows = [
    { old: "To do", name: "Queued" },
    { name: "Color proof" },
    { old: "Completed", name: "Done" },
  ];
  const change = {
    op: "phases",
    project: "paint",
    rows,
    done: "Done",
    move: {},
  };
  assert.throws(() => apply(structuredClone(d), "aa", change), /destination/);
  assert.throws(() => apply(d, "lk", change));
  apply(d, "aa", { ...change, move: { "In progress": "Color proof" } });
  assert.deepEqual(
    d.tasks.filter((t) => t.project === "paint").map((t) => t.phase),
    ["Color proof", "Queued"],
  );
  assert.deepEqual(
    d.projects.find((p) => p.id === "head"),
    before,
  );
  assert.throws(() =>
    apply(d, "nt", { op: "move", project: "paint", task: "t5", phase: "Done" }),
  );
});
test("submitting a revision and moving phases are separate from final approval", () => {
  const d = seed(),
    a = { op: "review", task: "t3", status: "Approved" };
  assert.throws(() => apply(d, "aa", a));
  assert.throws(() => apply(d, "si", a));
  assert.throws(() => apply(d, "aa", { ...a, status: "Changes requested" }));
  assert.equal(event(d, "si", "t3"), undefined);
  apply(d, "aa", {
    ...a,
    status: "Changes requested",
    note: "Please fix the outline",
  });
  assert.equal(event(d, "si", "t3").kind, "Revision");
  apply(d, "si", { ...a, status: "Submitted" });
  assert.equal(event(d, "aa", "t3").kind, "Review");
  apply(d, "th", a);
  assert.equal(event(d, "si", "t3").kind, "Approved");
  assert.throws(() => apply(d, "si", { ...a, status: "Submitted" }));
  assert.equal(d.tasks.find((t) => t.id === "t3").phase, "Submitted");
  apply(d, "si", {
    op: "upload",
    project: "head",
    file: "sheet",
    name: "new.jpg",
    blob: "new",
    size: 99,
  });
  const t = d.tasks.find((t) => t.id === "t3");
  assert.equal(t.version, 1);
  assert.equal(t.review, "Approved");
  apply(d, "si", { ...t, op: "task", task: t.id, version: 2 });
  assert.equal(t.review, "");
});
test("discussion keeps the selected file revision and read state belongs to one user", () => {
  const d = seed();
  apply(d, "lk", {
    op: "upload",
    project: "paint",
    file: "swatch",
    name: "v2.jpg",
    blob: "x",
    size: 2,
  });
  apply(d, "lk", {
    op: "post",
    project: "paint",
    file: "swatch",
    version: 1,
    parent: "m4",
    text: "original",
  });
  const post = d.posts.at(-1);
  assert.equal(post.links[0].version, 1);
  assert.equal(updates(view(d, "aa")).find((x) => x.id === post.id).post, "m4");
  apply(d, "aa", { op: "read", ids: [post.id] });
  assert.ok(!updates(view(d, "aa")).some((x) => x.id === post.id));
  assert.ok(updates(view(d, "th")).some((x) => x.id === post.id));
  assert.throws(() =>
    apply(d, "lk", {
      op: "post",
      project: "paint",
      file: "swatch",
      version: 3,
      text: "wrong version",
    }),
  );
});
test("an assignment outranks unrelated recent projects and sticks to the correct owner", () => {
  const d = seed();
  apply(d, "si", {
    op: "prefs",
    value: { recent: ["may", "stage", "web"], quiet: ["head"] },
  });
  apply(d, "aa", {
    op: "task",
    project: "head",
    title: "New work",
    phase: "Backlog",
    owner: "si",
    checks: [],
  });
  const t = d.tasks[0],
    v = view(d, "si");
  assert.equal(suggestions(v, updates(v))[0].id, "head");
  assert.equal(event(d, "si", t.id).kind, "Assigned work");
  apply(d, "aa", { ...t, op: "task", task: t.id, owner: "nt" });
  assert.equal(event(d, "si", t.id), undefined);
  assert.equal(event(d, "nt", t.id).kind, "Assigned work");
});
test("reading a deadline does not resolve the task or make edits issue duplicate alerts", () => {
  const d = seed(),
    r = event(d, "nt", "t0");
  assert.equal(r.kind, "Due today");
  apply(d, "nt", { op: "read", ids: [r.id] });
  apply(d, "nt", { op: "move", project: "head", task: "t0", phase: "Review" });
  assert.equal(event(d, "nt", "t0").id, r.id);
  assert.ok(view(d, "nt").read.includes(r.id));
  apply(d, "nt", {
    op: "move",
    project: "head",
    task: "t0",
    phase: "Completed",
  });
  assert.equal(event(d, "nt", "t0"), undefined);
});
test("a studio artist checks in from the app as WFH, with matched checkout and replay protection", () => {
  const d = seed(),
    now = Date.now() + 1000;
  const start = {
    op: "wfh",
    key: "in",
    dir: "IN",
    mode: "Studio",
    source: "Device",
    user: "aa",
    at: 1,
  };
  assert.throws(() => apply(d, "nt", start, now));
  assert.throws(() => apply(d, "nt", { ...start, dir: "OUT" }, now));
  apply(d, "th", { op: "device", dir: "OUT", user: "nt", key: "out" }, now);
  apply(d, "nt", start, now + 1);
  apply(d, "nt", start, now + 2);
  const e = current(d, "nt");
  assert.equal(e.mode, "WFH");
  assert.equal(e.source, "WFH");
  assert.equal(e.at, now + 1);
  assert.equal(d.events.filter((x) => x.id === "in").length, 1);
  apply(
    d,
    "th",
    { op: "device", dir: "IN", user: "nt", key: "extra" },
    now + 3,
  );
  assert.match(d.events.at(-1).issue, /Conflicting/);
  assert.equal(current(d, "nt"), e);
  apply(d, "nt", { op: "wfh", dir: "OUT", key: "end" }, now + 4);
  assert.equal(current(d, "nt").source, "WFH");
  assert.throws(() => apply(d, "lk", start));
});
test("a late or replayed device event cannot rewrite an overnight shift", () => {
  const d = seed(),
    at = Date.parse("2026-12-12T17:59:00Z");
  d.events = [];
  const a = { op: "device", user: "si", key: "p1", dir: "IN", at };
  assert.throws(() => apply(d, "si", a, at));
  apply(d, "th", a, at);
  apply(d, "th", a, at + 1);
  assert.equal(d.events.length, 1);
  apply(d, "th", { ...a, key: "late", at: at - 100 }, at + 2);
  assert.equal(d.events.at(-1).issue, "Out of order");
  apply(d, "th", { ...a, key: "p2", dir: "OUT", at: at + 120000 }, at + 120000);
  assert.equal(current(d, "si").workDate, day(at));
  assert.equal(current(d, "si").mode, "Studio");
});
test("requests exclude self-approval and decisions never edit attendance", () => {
  const d = seed(),
    before = structuredClone(d.events);
  apply(d, "aa", {
    op: "report",
    date: day(),
    reason: "Review",
    type: "Correction",
  });
  const a = { op: "decision", id: d.reports[0].id, status: "Approved" };
  assert.throws(() => apply(d, "aa", a));
  assert.equal(view(d, "lk").reports.length, 0);
  apply(d, "th", a);
  assert.throws(() => apply(d, "th", a));
  assert.deepEqual(d.events, before);
});

test("a message can combine several project links and mention a recipient without copying files", () => {
  const d = seed(),
    links = [
      { kind: "File", id: "sheet", version: 1 },
      { kind: "File", id: "spin", version: 1 },
      { kind: "Task", id: "t0" },
      { kind: "Moodboard", id: "b1" },
      { kind: "SceneFlow", id: "b2" },
    ];
  const a = {
    op: "post",
    project: "head",
    links,
    text: "@Nadia Tariq please review",
  };
  const n = d.files.length;
  apply(d, "si", a);
  const m = d.posts.at(-1);
  assert.deepEqual(m.links, links);
  assert.equal(d.files.length, n);
  assert.equal(
    updates(view(d, "nt")).find((x) => x.id === m.id).kind,
    "Mention",
  );
  apply(d, "si", { ...a, text: "", parent: m.id });
  assert.ok(updates(view(d, "nt")).some((x) => x.text.includes("SceneFlow")));
  for (const link of [
    { kind: "Task", id: "t5" },
    { kind: "Moodboard", id: "b3" },
    { kind: "Moodboard", id: "b2" },
    { kind: "File", id: "swatch", version: 1 },
  ])
    assert.throws(() => apply(d, "si", { ...a, links: [link] }));
});
test("private messages only accept references accessible to both people", () => {
  const d = seed(),
    a = {
      op: "post",
      project: "dm:aa:lk",
      folder: "head",
      links: [{ kind: "Task", id: "t1" }],
      text: "test",
    };
  assert.throws(() => apply(d, "aa", a));
  apply(d, "aa", {
    ...a,
    folder: "paint",
    links: [{ kind: "Moodboard", id: "b3" }],
  });
  assert.equal(view(d, "lk").posts.at(-1).links[0].id, "b3");
  assert.ok(!view(d, "th").posts.some((m) => m.project === a.project));
});
test("inline search respects membership and ranks a project before path matches", () => {
  const d = seed(),
    lead = view(d, "aa"),
    contractor = view(d, "lk");
  assert.equal(searchPortal(lead, " head ")[0].name, "Head");
  assert.equal(searchPortal(lead, "Nadia")[0].kind, "Member");
  assert.equal(searchPortal(lead, "Blink & turn")[0].kind, "SceneFlow");
  assert.equal(searchPortal(lead, "Head studies")[0].kind, "Moodboard");
  assert.deepEqual(searchPortal(lead, "Head board")[0].route, ["Taskboard", "head"]);
  assert.deepEqual(searchPortal(lead, "Character review")[0].route, ["Teams", "character"]);
  assert.ok(!searchPortal(contractor, "Head board").some((r) => r.route[1] === "head"));
  assert.ok(!searchPortal(contractor, "Character review").some((r) => r.kind === "Team"));
  assert.deepEqual(searchPortal(contractor, "Nadia"), []);
  assert.deepEqual(searchPortal(contractor, "Turnaround"), []);
  assert.deepEqual(searchPortal(contractor, "   "), []);
});
