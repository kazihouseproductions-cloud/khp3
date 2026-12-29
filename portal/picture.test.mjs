import test from "node:test";
import assert from "node:assert/strict";
import { seed } from "./seed.mjs";
import { apply, view } from "./model.mjs";
import { addExamples } from "./examples.mjs";
import { addCreativeExamples } from "./creative-links.mjs";
import { updates } from "./updates.mjs";
import { searchPortal } from "./search.mjs";
import * as pic from "./picture.mjs";

const mark = {
  id: "ear",
  title: "Shape ear",
  x: 0.11,
  y: 0.23,
  w: 0.12,
  h: 0.28,
  note: "Keep the notch",
  cost: 400,
  hours: 2,
  department: "Fabrication",
};
const eye = {
  id: "eye",
  title: "Check lid",
  x: 0.4,
  y: 0.53,
  w: 0.12,
  h: 0.2,
  note: "Compare the sketch",
};
const create = { owner: "nt", phase: "Blocking", due: "2027-01-23" };
const command = (items, other = {}) => ({
  op: "picture",
  project: "head",
  file: "sheet",
  version: 1,
  revision: 0,
  items,
  ...other,
});
function demo() {
  const d = seed();
  addExamples(d);
  addCreativeExamples(d);
  return d;
}
test("A saved area follows the exact file revision and project, with costs visible to leads only", () => {
  const d = demo();
  apply(d, "th", command([mark]));
  const f = d.files.find((x) => x.id === "sheet");
  f.versions.push({ ...f.versions[0], at: Date.now() });
  const [first] = view(d, "nt").pictures;
  assert.equal(first.file, "sheet");
  assert.equal(first.version, 1);
  assert.equal(first.items[0].note, "Keep the notch");
  assert.equal(first.items[0].cost, undefined);
  assert.equal(view(d, "th").pictures[0].items[0].cost, 400);
  assert.equal(view(d, "lk").pictures.length, 0);
  assert.throws(() => apply(d, "th", command([eye])), /newer|changed/i);
  apply(d, "th", command([eye], { version: 2 }));
  assert.deepEqual(
    view(d, "nt")
      .pictures.map((x) => x.version)
      .sort(),
    [1, 2],
  );
});
test("Moodboard badges count only visible marked revisions in that project", () => {
  const d = demo();
  apply(d, "th", command([mark, eye]));
  const f = d.files.find((x) => x.id === "sheet");
  f.versions.push({ ...f.versions[0], at: Date.now() });
  apply(d, "th", command([eye], { version: 2 }));
  assert.deepEqual(pic.areaCounts(view(d, "nt"), "head"), {
    "sheet:1": 2,
    "sheet:2": 1,
  });
  assert.deepEqual(pic.areaCounts(view(d, "lk"), "head"), {});
  assert.deepEqual(pic.areaCounts(view(d, "nt"), "alif"), {});
  apply(d, "th", command([], { revision: 1 }));
  assert.deepEqual(pic.areaCounts(view(d, "nt"), "head"), { "sheet:2": 1 });
});
test("Assignments create standard project work, notify the artist and survive edits without duplicate tasks", () => {
  const d = demo(),
    count = d.tasks.length;
  apply(
    d,
    "th",
    command([
      { ...mark, create },
      { ...eye, create: { ...create, owner: "si" } },
    ]),
  );
  const v = view(d, "nt"),
    row = v.pictures[0];
  const t = d.tasks.find((t) => t.id === row.items[0].task);
  assert.equal(t.project, "head");
  assert.equal(t.title, "Shape ear");
  assert.equal(t.owner, "nt");
  assert.equal(t.due, "2027-01-23");
  assert.equal(t.phase, "Blocking");
  assert.equal(t.file, undefined);
  assert.ok(updates(v).some((x) => x.task === t.id));
  apply(d, "th", command(view(d, "th").pictures[0].items, { revision: 1 }));
  assert.equal(d.tasks.length, count + 2);
});
test("One grouped task has a checklist and distinct areas, existing work keeps its delivery and owner", () => {
  const d = demo();
  const task = d.tasks.find((t) => t.id === "t2");
  const before = structuredClone(task);
  apply(
    d,
    "th",
    command(
      [
        { ...eye, group: true },
        { ...mark, group: true },
        { ...eye, id: "side", task: "t2" },
      ],
      { group: { ...create, title: "Model corrections" } },
    ),
  );
  const [a, b, c] = view(d, "th").pictures[0].items;
  assert.equal(a.task, b.task);
  const batch = d.tasks.find((t) => t.id === a.task);
  assert.deepEqual(batch.checks, [
    ["Check lid", false],
    ["Shape ear", false],
  ]);
  assert.equal(c.task, "t2");
  assert.equal(task.file, before.file);
  assert.equal(task.owner, before.owner);
  assert.ok(task.history.length > before.history.length);
  apply(d, "th", command([a, b], { revision: 1 }));
  assert.ok(d.tasks.some((t) => t.id === "t2"));
});
test("Bad regions, stale board sources, foreign tasks and unauthorized actions reject the entire batch", () => {
  const d = demo();
  const foreign = d.tasks.find((t) => t.project !== "head");
  for (const bad of [
    command([
      { ...mark, create },
      { ...eye, task: foreign.id },
    ]),
    command([{ ...mark, create: { ...create, owner: "lk" } }]),
    command([{ ...mark, create: { ...create, phase: "Unknown" } }]),
    command([{ ...mark, create: { ...create, due: "2026-02-30" } }]),
    command([mark], { project: "alif" }),
    command([mark], { version: 8 }),
    command([mark], { file: "spin" }),
    command([mark, mark]),
    command([{ ...mark, x: 0.96 }]),
    command([{ ...mark, h: -0.01 }]),
    command([
      {
        ...mark,
        points: [
          [1, 3],
          [0, 0],
          [1, 1],
        ],
      },
    ]),
    command([mark], { source: { board: "b1", image: "ref-photo" } }),
    command([{ ...mark, scene: { board: "river-script", scene: "scene-1" } }]),
  ]) {
    const before = structuredClone(d);
    assert.throws(() => apply(d, "th", bad));
    assert.deepEqual(d, before);
  }
  assert.throws(() => apply(d, "nt", command([mark])));
  assert.throws(() => apply(d, "lk", command([mark])));
});
test("A board mark is available from Files after removal of the source card and a saved task stays linked", () => {
  const d = demo();
  apply(
    d,
    "th",
    command(
      [
        {
          ...eye,
          task: "t0",
          scene: { board: "head-script", scene: "scene-1" },
        },
      ],
      { source: { board: "b1", image: "ref-sheet" } },
    ),
  );
  d.boards = d.boards.filter((b) => b.id !== "b1");
  const area = view(d, "nt").pictures[0].items[0];
  assert.equal(area.task, "t0");
  assert.equal(area.scene.scene, "scene-1");
});
test("Project layout order, widths, hidden panels and reset are private to one user and one project", () => {
  const d = demo();
  const layout = [
    { id: "thread", wide: true },
    { id: "files", wide: false },
  ];
  const save = (panels, project = "head", u = "nt") =>
    apply(d, u, { op: "layout", project, panels });
  save(layout);
  save([{ id: "schedule", wide: false }], "alif");
  assert.deepEqual(view(d, "nt").prefs.layouts.head, layout);
  assert.equal(view(d, "th").prefs.layouts?.head, undefined);
  assert.throws(() => save(layout, "head", "lk"));
  assert.throws(() => save([{ id: "unknown", wide: true }]));
  assert.throws(() => save([layout[1], layout[1]]));
  assert.throws(() => save([]));
  save(null);
  assert.equal(view(d, "nt").prefs.layouts.head, undefined);
  assert.equal(view(d, "nt").prefs.layouts.alif[0].id, "schedule");
});
test("Starter marks use real artwork, preserve tasks and find the exact area from search, Moodboard and Cutroom", () => {
  const d = demo(),
    tasks = structuredClone(d.tasks),
    docs = structuredClone(d.documents);
  pic.addPictureExamples(d);
  pic.addPictureExamples(d);
  assert.deepEqual(d.tasks, tasks);
  assert.deepEqual(d.documents, docs);
  const v = view(d, "nt");
  const [sheet] = pic.forTask(v, "t0");
  assert.equal(sheet.file, "sheet");
  const eye = sheet.items.find((i) => i.task === "t0");
  assert.ok(
    pic
      .pictureTasks(v, {
        kind: "Moodboard",
        id: "b1",
        file: "sheet",
        version: 1,
      })
      .includes("t0"),
  );
  assert.ok(
    pic
      .pictureTasks(v, { kind: "Cutroom", id: "head-script", scene: "scene-1" })
      .includes("t0"),
  );
  assert.equal(
    pic.pictureTasks(v, { kind: "File", id: "sheet", version: 2 }).length,
    0,
  );
  assert.ok(
    searchPortal(v, eye.title).some(
      (x) => x.route.join("/") === "Projects/head/File/sheet/1~" + eye.id,
    ),
  );
  assert.ok(
    !searchPortal(view(d, "lk"), eye.title).some((x) => x.route[3] === "sheet"),
  );
});
test("Box or lasso coordinates remain on the image after moving, resizing and reversed drags", () => {
  const box = pic.bounds([
    [0.75, 0.875],
    [0.25, 0.125],
  ]);
  assert.deepEqual(box, { x: 0.25, y: 0.125, w: 0.5, h: 0.75 });
  const shifted = pic.reshape(
    {
      ...box,
      points: [
        [0.25, 0.125],
        [0.75, 0.875],
        [0.25, 0.875],
      ],
    },
    { ...box, x: -1, y: 2, w: 0.25 },
  );
  assert.deepEqual(shifted.points, [
    [0, 0.25],
    [0.25, 1],
    [0, 1],
  ]);
});
test("Breakdown exports include live assignments and properly quote spreadsheet text", () => {
  const d = demo();
  apply(d, "th", command([{ ...mark, title: '=Test, "ear"', create }]));
  const v = view(d, "th");
  const csv = pic.pictureCsv(v, v.pictures[0].items);
  assert.ok(csv.includes(`"'=Test, ""ear"""`));
  assert.ok(csv.includes("2027-01-23"));
  assert.ok(csv.includes(v.people.nt.name));
});

test("Moving half-width panels preserves their neighbor order and cancels drops outside the grid", () => {
  const panels = [
    { id: "files", wide: true },
    { id: "thread", wide: false },
    { id: "tasks", wide: false },
  ];
  assert.deepEqual(
    pic.movePanel(panels, 2, 0).map((x) => x.id),
    ["tasks", "files", "thread"],
  );
  assert.deepEqual(
    pic.movePanel(panels, 0, 2).map((x) => x.id),
    ["thread", "tasks", "files"],
  );
  assert.equal(pic.movePanel(panels, 2, null), panels);
  assert.equal(panels[0].id, "files");
});
test("A straight swipe cannot save an invisible polygon and a traced triangle can be saved", () => {
  const d = demo();
  const i = { ...mark, x: 0.1, y: 0.1, w: 0.5, h: 0.5 };
  assert.throws(() =>
    apply(
      d,
      "th",
      command([
        {
          ...i,
          points: [
            [0.1, 0.1],
            [0.3, 0.3],
            [0.6, 0.6],
          ],
        },
      ]),
    ),
  );
  apply(
    d,
    "th",
    command([
      {
        ...i,
        points: [
          [0.1, 0.1],
          [0.6, 0.1],
          [0.6, 0.6],
        ],
      },
    ]),
  );
  assert.equal(view(d, "nt").pictures[0].items[0].points.length, 3);
});
test("Saving a new area alongside existing marks does not send unrelated task updates", () => {
  const d = demo();
  pic.addPictureExamples(d);
  const before = structuredClone(d.tasks);
  const record = pic.pictureFor(d, "sheet", 1);
  apply(
    d,
    "th",
    command([...record.items, eye], { revision: record.revision }),
  );
  assert.deepEqual(d.tasks, before);
});
