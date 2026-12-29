import test from "node:test";
import assert from "node:assert/strict";
import { seed } from "./seed.mjs";
import { addExamples } from "./examples.mjs";
import { view, apply } from "./model.mjs";
import {
  addCreativeExamples,
  boardRef,
  resolveReference,
  sourceRoute,
  moment,
} from "./creative-links.mjs";

function sample() {
  const d = seed();
  addExamples(d);
  addCreativeExamples(d);
  return d;
}
const link = (task, project, reference) => ({
  op: "linkTask",
  task,
  project,
  reference,
});
test("Cutroom keeps project content in place and changes a linked scene without replacing its identity", () => {
  const d = sample(),
    copy = structuredClone(d);
  addCreativeExamples(d);
  assert.deepEqual(d, copy);
  const v = view(d, "nt");
  const b = v.boards.find((b) => b.id === "head-script");
  const action = {
    op: "scriptScene",
    project: "head",
    id: b.id,
    scene: "scene-2",
    expected: b.revision,
    heading: "Timing",
    body: "Two frames",
    refs: b.scenes[1].refs,
  };
  apply(d, "aa", action);
  const updated = view(d, "nt");
  assert.deepEqual(sourceRoute(updated, updated.taskReferences.t0[0]), [
    "Cutroom",
    "head",
    "head-script",
    "scene-2",
  ]);
  const scene = updated.boards.find((x) => x.id === b.id).scenes[1];
  assert.equal(scene.body, "Two frames");
  assert.equal(scene.refs[1].file, "spin");
  assert.throws(() => apply(d, "aa", action), /changed/);
  assert.throws(() => apply(d, "lk", { ...action, expected: 2 }));
  assert.throws(() =>
    apply(d, "aa", {
      ...action,
      expected: 2,
      refs: [{ kind: "Moodboard", id: "b3" }],
    }),
  );
  assert.throws(() =>
    apply(d, "aa", {
      ...action,
      expected: 2,
      refs: [{ kind: "Cutroom", id: "head-script" }],
    }),
  );
  assert.equal(
    view(d, "lk").boards.some((b) => b.id === "head-script"),
    false,
  );
  assert.equal(view(d, "lk").taskReferences.t0, undefined);
  assert.equal(d.files.length, copy.files.length);
  assert.deepEqual(d.events, copy.events);
});

test("Task references retain the permitted file revision and never grant parent folder access", () => {
  const d = sample(),
    ref = { kind: "File", id: "sheet", version: 1 };
  apply(d, "th", link("t5", "paint", ref));
  assert.deepEqual(view(d, "th").taskReferences.t5, [ref]);
  assert.equal(view(d, "lk").taskReferences.t5, undefined);
  const t = view(d, "lk").tasks.find((t) => t.id === "t5");
  apply(d, "lk", {
    ...t,
    op: "task",
    task: t.id,
    references: [],
    title: "New title",
  });
  assert.deepEqual(view(d, "th").taskReferences.t5, [ref]);
  assert.throws(() => apply(d, "lk", link("t5", "paint", ref)));
  assert.throws(() =>
    apply(d, "th", link("t5", "paint", { kind: "File", id: "river" })),
  );
  assert.throws(() =>
    apply(d, "th", link("t5", "paint", { kind: "Moodboard", id: "b1" })),
  );
  assert.throws(() =>
    apply(d, "nt", link("t1", "head", { kind: "Moodboard", id: "b1" })),
  );
});

test("Moodboard images and SceneFlow moments can link to an assignment or discussion without clock or file spoofing", () => {
  const d = sample();
  const v = view(d, "nt"),
    flow = v.boards.find((x) => x.id === "b2"),
    mood = v.boards.find((x) => x.id === "b1");
  const image = { ...boardRef(mood), image: "ref-sheet" };
  const cue = moment(flow, flow.shots[0], 1.7);
  const action = {
    op: "task",
    project: "head",
    owner: "nt",
    title: "Changes",
    phase: v.projects.find((p) => p.id === "head").phases[0],
    references: [cue, cue, image],
  };
  apply(d, "aa", action);
  const t = d.tasks[0];
  const saved = view(d, "nt").taskReferences[t.id];
  assert.equal(saved.length, 2);
  assert.deepEqual(saved[0], cue);
  assert.equal(saved[1].file, "sheet");
  assert.deepEqual(sourceRoute(v, saved[1]), [
    "Moodboard",
    "head",
    "b1",
    "ref-sheet",
  ]);
  apply(d, "nt", {
    op: "post",
    project: "head",
    text: "Check this",
    links: [{ ...cue, sourceTime: 200 }, image],
  });
  assert.deepEqual(d.posts.at(-1).links, saved);
  assert.equal(
    resolveReference(v, "head", { ...cue, sourceTime: 320 }).sourceTime,
    1.7,
  );
  for (const forged of [
    { ...cue, file: "river" },
    { ...cue, at: 55 },
    { ...cue, at: -2 },
    { ...cue, version: 2 },
    { ...image, image: "bad" },
    { ...image, file: "river" },
    { kind: "Cutroom", id: "head-script", scene: "bad" },
  ])
    assert.throws(() => apply(d, "nt", link(t.id, "head", forged)));
});

test("Frame feedback carries the clip offset, source version and timestamp and stays pinned when the timeline changes", () => {
  const d = sample();
  const clip = {
    id: "shot",
    start: 2,
    length: 1,
    offset: 1,
    name: "01_001",
    active: "v1",
    versions: [{ id: "v1", mediaId: "spin:1" }],
  };
  const note = {
    id: "note",
    text: "Fix the pose",
    clipId: "shot",
    sourceTime: 1.5,
    versionId: "v1",
    status: "pending",
  };
  const save = (expected, clips, feedback) =>
    apply(d, "nt", {
      op: "creative",
      project: "head",
      id: "b2",
      expected,
      doc: {
        revision: expected + 1,
        project: { title: "Review", clips, feedback },
      },
    });
  save(0, [clip], [note, { ...note, id: "draft", status: "draft" }]);
  const v = view(d, "nt"),
    b = v.boards.find((x) => x.id === "b2");
  assert.equal(b.notes.length, 1);
  const cue = resolveReference(v, "head", {
    ...boardRef(b),
    feedback: note.id,
  });
  assert.deepEqual(sourceRoute(v, cue), [
    "SceneFlow",
    "head",
    "b2",
    "2.5",
    "note",
  ]);
  assert.equal(cue.note, note.text);
  apply(d, "nt", link("t0", "head", cue));
  save(1, [], []);
  const edited = view(d, "nt");
  const t = edited.tasks.find((t) => t.id === "t0");
  apply(d, "nt", {
    ...t,
    op: "task",
    task: t.id,
    references: edited.taskReferences.t0,
  });
  assert.deepEqual(view(d, "nt").taskReferences.t0.at(-1), cue);
});

test("A newly created script accepts scenes only via the scoped script editor", () => {
  const d = sample();
  apply(d, "nt", {
    op: "board",
    project: "head",
    type: "Cutroom",
    name: "Next shot",
  });
  const b = d.boards.at(-1);
  apply(d, "nt", {
    op: "scriptScene",
    id: b.id,
    project: "head",
    expected: 0,
    heading: "First",
    body: "Move",
    refs: [],
  });
  assert.equal(b.scenes.length, 1);
  assert.throws(() =>
    apply(d, "nt", {
      op: "creative",
      id: b.id,
      project: "head",
      expected: 0,
      doc: { revision: 1, project: { title: "Bad", clips: [] } },
    }),
  );
  assert.throws(() => apply(d, "nt", { op: "pin", id: b.id, file: "sheet" }));
  assert.equal(b.name, "Next shot");
});
