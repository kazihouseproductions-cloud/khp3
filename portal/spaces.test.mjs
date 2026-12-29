import { test } from "node:test";
import assert from "node:assert/strict";
import { seed, full } from "./seed.mjs";
import { apply, view } from "./model.mjs";
import { searchPortal } from "./search.mjs";
import {
  studioContext,
  studioDesk,
  readModule,
  writeModule,
} from "./studio/records.mjs";
import { addExamples } from "./examples.mjs";
import { addCreativeExamples } from "./creative-links.mjs";
import { addPictureExamples } from "./picture.mjs";
import { addProductionExamples } from "./production-examples.mjs";
import { studioParams } from "./studio/routes.mjs";
import { productionRows } from "./spaces.mjs";
test("A mixed batch keeps storyboard selection and picture versions when opening the task", () => {
  const d = seed();
  addExamples(d);
  addCreativeExamples(d);
  addProductionExamples(d);
  addPictureExamples(d);
  const v = view(d, "th"),
    items = productionRows(v, ["head"]);
  const panel = items.find((r) => r.category === "Storyboard"),
    area = items.find((r) => r.file && !r.task);
  assert.ok(panel && area);
  apply(d, "th", {
    op: "planWork",
    work: [{ key: panel.key }, { key: area.key }],
  });
  const [mark, task] = d.tasks;
  assert.equal(mark.file, area.file);
  assert.equal(mark.version, area.version);
  const [page, project, board, sub] = task.studioSource.route;
  assert.equal(page, "Storyboard");
  const params = studioParams({
    page,
    board: { id: board, project },
    sub,
    as: "th",
  });
  assert.equal(params.get("panel"), panel.id);
  assert.equal(params.get("shot"), panel.shot);
  assert.ok(
    !productionRows(view(d, "lk"), ["paint"]).some((r) => r.key === panel.key),
  );
});
test("Attaching a directory source never survives loss of access to its underlying module", () => {
  const d = seed();
  change(d, "entry", {
    kind: "Module",
    name: "Motion study",
    ref: "b2",
    tool: "Storyboard",
  });
  assert.ok(space(d, "nt").entries.some((r) => r.name === "Motion study"));
  change(d, "group", {
    name: "Editors",
    members: ["nt"],
    roles: { nt: { preset: "Editor" } },
  });
  const v = view(d, "nt");
  assert.ok(v.boards.some((b) => b.id === "b2"));
  assert.equal(space(d, "nt").entries.length, 0);
  assert.equal(searchPortal(v, "Motion study").length, 0);
  assert.throws(() =>
    readModule(studioContext(d, "nt", { project: "head" }), "story"),
  );
});
const change = (d, action, value, u = "th", space = "p:head") =>
  apply(d, u, { op: "space", space, action, value });
const space = (d, u = "th", key = "p:head") => view(d, u).spaces[key];
const entry = (d, name, kind = "Folder", parent = "", by = "th") => {
  change(d, "entry", { name, kind, parent }, by);
  return space(d).entries.at(-1).id;
};
test("Series creation preserves the workflow, branch rules, names and episode numbering", () => {
  const d = seed(),
    before = d.projects.length;
  apply(d, "th", {
    op: "project",
    name: "New film",
    project: "",
    phases: full,
    setup: {
      structure: "Series",
      type: "Film",
      runtime: 12,
      seasons: 2,
      episodes: 3,
    },
  });
  const [root, s1, e1, e2, e3, s2] = d.projects.slice(before);
  assert.equal(d.projects.length - before, 9);
  assert.equal(e3.parent, s1.id);
  assert.deepEqual(e2.phases, full);
  assert.equal(s2.parent, root.id);
  assert.equal(space(d, "th", "p:" + e1.id).settings.runtime, 12);
  assert.equal(space(d, "th", "p:" + e3.id).settings.episode, 3);
  assert.equal(space(d, "th", "p:" + s2.id).settings.season, 2);
  assert.ok(
    space(d, "th", "p:" + root.id).settings.departments.includes("Camera"),
  );
  assert.equal(space(d, "nt", "p:" + e1.id), undefined);
  assert.throws(() =>
    change(d, "settings", {
      name: "Bad",
      start: "2026-10-02",
      due: "2026-09-01",
    }),
  );
  assert.throws(() => change(d, "settings", { name: "Not a lead" }, "nt"));
});
test("Archive is reversible and admin trash hides the whole branch until restored", () => {
  const d = seed(),
    base = view(d, "nt");
  change(d, "archive", { archived: true });
  assert.ok(space(d, "nt").settings.archived);
  change(d, "archive", { archived: false });
  assert.throws(() =>
    apply(d, "th", { op: "recycle", project: "alif", confirm: "A" }),
  );
  assert.throws(() =>
    apply(d, "nt", { op: "recycle", project: "alif", confirm: "Alif" }),
  );
  apply(d, "th", { op: "recycle", project: "alif", confirm: "Alif" });
  const hidden = view(d, "nt");
  assert.ok(
    !hidden.spaces["p:head"] && !hidden.boards.some((b) => b.id === "b1"),
  );
  assert.equal(hidden.recycle, undefined);
  assert.equal(view(d, "th").recycle[0].name, "Alif");
  apply(d, "th", { op: "recycle", project: "alif", restore: true });
  assert.deepEqual(view(d, "nt").tasks, base.tasks);
});
test("Folder permissions inherit through nested notes and keep uploads and module creation separate", () => {
  const d = seed(),
    dir = entry(d, "Direction"),
    child = entry(d, "Reference", "Folder", dir),
    note = entry(d, "Notes", "Note", child, "nt");
  change(d, "share", { id: dir, person: "nt", level: "Viewer", upload: true });
  const row = space(d, "nt").entries.at(-1);
  assert.equal(row.perm.edit, false);
  assert.equal(row.perm.upload, true);
  assert.equal(row.perm.create, false);
  assert.throws(() => change(d, "entry", { id: note, name: "Override" }, "nt"));
  assert.throws(() => change(d, "comment", { id: note, text: "Test" }, "nt"));
  assert.throws(() =>
    change(
      d,
      "entry",
      { name: "Bad", kind: "Module", ref: "b1", parent: child },
      "nt",
    ),
  );
  assert.throws(() =>
    change(d, "share", { id: dir, person: "lk", level: "Viewer" }),
  );
  change(d, "share", { id: child, person: "nt", level: "Commenter" });
  change(d, "comment", { id: note, text: "Clear the angle" }, "nt");
  assert.equal(space(d).entries.at(-1).comments[0].by, "nt");
  assert.equal(space(d, "lk"), undefined);
  assert.equal(
    searchPortal(view(d, "lk"), "Direction").some(
      (r) => r.kind === "Directory",
    ),
    false,
  );
});
test("Directory cycles, untrusted links and foreign file references are rejected. Removing folders lifts children", () => {
  const d = seed(),
    a = entry(d, "Film"),
    b = entry(d, "Production", "Folder", a);
  assert.throws(() => change(d, "entry", { id: a, parent: b }));
  assert.throws(() =>
    change(d, "entry", {
      name: "Shortcut",
      kind: "Link",
      url: "javascript:alert(1)",
    }),
  );
  assert.throws(() =>
    change(d, "entry", { name: "Board", kind: "Module", ref: "b3" }),
  );
  apply(d, "th", {
    op: "upload",
    project: "head",
    name: "Take.jpg",
    blob: "test",
    size: 20,
    destination: { space: "p:head", parent: a },
  });
  const file = d.files[0].id;
  change(d, "remove", { id: a });
  assert.equal(space(d).entries.find((x) => x.id === b).parent, "");
  const pin = space(d).entries.find((x) => x.ref === file);
  assert.equal(pin.parent, "");
  change(d, "remove", { id: pin.id });
  assert.ok(view(d, "th").files.some((f) => f.id === file));
});
test("Project team presets combine across groups, enforce read/write access and never add a member", () => {
  const d = seed(),
    team = {
      name: "Pitch",
      members: ["nt"],
      roles: { nt: { preset: "Writer", writer: "View" } },
    };
  assert.throws(() => change(d, "group", { ...team, members: ["lk"] }));
  change(d, "group", team);
  const c = studioContext(d, "nt", { project: "head" });
  assert.equal(c.p.moduleRights.flow, "Off");
  assert.ok(!c.v.boards.some((b) => b.id === "b2"));
  assert.throws(() => readModule(c, "flow"));
  assert.throws(() => writeModule(c, "writer", { data: {}, revision: 0 }));
  assert.throws(() =>
    apply(d, "nt", {
      op: "board",
      project: "head",
      name: "Copy",
      type: "SceneFlow",
    }),
  );
  change(d, "group", {
    name: "Boards",
    members: ["nt"],
    roles: { nt: { preset: "Storyboard artist" } },
  });
  const next = studioContext(d, "nt", { project: "head" });
  assert.deepEqual(next.p.moduleRights.tabs, [
    "writer/write",
    "writer/outline",
    "writer/coverage",
    "flow/story",
  ]);
  assert.equal(studioDesk(next).data.tasks[0].projectTeams.length, 2);
  assert.equal(next.p.moduleRights.story, "Edit");
  assert.equal(
    view(d, "th").projects.find((x) => x.id === "head").moduleRights.tabs,
    null,
  );
});
test("Division schedules never record punches. Audit history and notes are lead-only", () => {
  const d = seed(),
    key = "d:Animation",
    before = structuredClone(d.events),
    x = { person: "nt", date: "2026-12-22", start: "09:00", end: "18:00" };
  change(d, "shift", x, "th", key);
  change(d, "staffNote", { person: "nt", text: "Internal" }, "aa", key);
  assert.throws(() => change(d, "shift", x, "nt", key));
  assert.throws(() => change(d, "shift", { ...x, person: "lk" }, "th", key));
  assert.equal(space(d, "nt", key).shifts["nt/2026-12-22"].start, x.start);
  assert.equal(space(d, "nt", key).staffNotes, undefined);
  assert.equal(space(d, "nt", key).shiftChanges, undefined);
  assert.equal(space(d, "aa", key).staffNotes[0].text, "Internal");
  assert.equal(space(d, "lk", key), undefined);
  change(d, "shift", { ...x, clear: true }, "th", key);
  assert.deepEqual(space(d, "nt", key).shifts, {});
  assert.deepEqual(d.events, before);
});
test("Linked division layouts are personal and source access is checked", () => {
  const d = seed(),
    panels = [{ id: "breakdown", source: "p:head", wide: true }];
  apply(d, "nt", { op: "layout", division: "Animation", panels });
  assert.deepEqual(view(d, "nt").prefs.layouts["d:Animation"], panels);
  assert.equal(view(d, "th").prefs.layouts, undefined);
  assert.throws(() =>
    apply(d, "lk", { op: "layout", project: "paint", panels }),
  );
  assert.throws(() =>
    apply(d, "lk", { op: "layout", division: "Animation", panels: null }),
  );
});
test("The planner keeps board, scene and shot identity and links existing work without recreating it", () => {
  const d = seed();
  apply(d, "th", {
    op: "board",
    project: "head",
    name: "Script",
    type: "Cutroom",
  });
  const b = d.boards.at(-1);
  b.scenes.push({ id: "s", heading: "Kitchen", body: "Morning" });
  d.studio = {
    scripts: {
      [b.id]: {
        items: [
          { category: "Scene", anchor: "s", id: "scene/s" },
          { category: "Locations", anchor: "s", id: "place", name: "Door" },
        ],
      },
    },
  };
  const items = productionRows(view(d, "th"), ["head"]);
  assert.deepEqual(
    items.map((i) => i.category),
    ["Shots", "Scenes", "Locations"],
  );
  const [shot, scene, location] = items,
    n = d.tasks.length;
  apply(d, "th", {
    op: "planWork",
    work: [
      { key: shot.key, owner: "nt" },
      { key: scene.key, task: "t0" },
      { key: location.key, task: "t0" },
    ],
  });
  assert.equal(d.tasks.length, n + 1);
  assert.equal(d.tasks[0].owner, "nt");
  assert.equal(d.taskReferences[d.tasks[0].id][0].clip, shot.anchor);
  assert.ok(d.taskReferences.t0.some((r) => r.scene === "s"));
  assert.deepEqual(d.tasks.find((t) => t.id === "t0").workKeys, [
    scene.key,
    location.key,
  ]);
  assert.throws(() =>
    apply(d, "lk", { op: "planWork", work: [{ key: shot.key }] }),
  );
});
