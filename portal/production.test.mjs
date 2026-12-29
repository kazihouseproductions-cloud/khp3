import test from "node:test";
import assert from "node:assert/strict";
import { seed } from "./seed.mjs";
import { addProductionExamples } from "./production-examples.mjs";
import { addExamples } from "./examples.mjs";
import { view, apply } from "./model.mjs";
import {
  addCreativeExamples,
  boardRef,
  moment,
  sourceRoute,
  resolveReference,
} from "./creative-links.mjs";
import {
  locateFrame,
  related,
  projectPanels,
  referenceTitle,
  sceneItems,
  scriptItems,
  shotTasks,
  taskSources,
  linkedCards,
  deliveryTakes,
  projectCards,
  filePlaces,
} from "./production.mjs";
function demo() {
  const d = seed();
  addExamples(d);
  addCreativeExamples(d);
  const read = () => view(d, "th");
  const board = (id) => read().boards.find((b) => b.id === id);
  const run = (a) => apply(d, "th", { project: "head", ...a });
  const flow = board("b2"),
    frame = moment(flow, flow.shots[0], 1);
  const image = { ...boardRef(board("b1")), ...board("b1").images[0] };
  const scene = { kind: "Cutroom", id: "head-script", scene: "scene-1" };
  return { d, read, board, run, frame, image, scene };
}
test("A newly linked review note takes priority over a scene's earlier shot without losing either reference", () => {
  const { d, board, read } = demo();
  addProductionExamples(d);
  const flow = board("b2"),
    note = { ...boardRef(flow), ...flow.notes[0] };
  const task = read().tasks.find((t) => t.id === "t0");
  d.taskReferences.t0.push(note);
  let sources = taskSources(read(), task);
  assert.equal(sources[0].feedback, note.feedback);
  assert.equal(sources.filter((x) => x.clip).length, 1);
  d.taskReferences.t0.push({ ...note, feedback: "new", at: 0, sourceTime: 0 });
  sources = taskSources(read(), task);
  assert.equal(sources[0].feedback, "new");
  assert.equal(sources.filter((x) => x.clip).length, 2);
  assert.equal(
    sources.some((x) => x.scene === "scene-2"),
    true,
  );
});
test("Demo review has two playable take references and panels, leaves prior edits alone and is idempotent", () => {
  const { d, board, read } = demo();
  addProductionExamples(d);
  addProductionExamples(d);
  assert.equal(board("b2").shots[0].takes.length, 2);
  assert.equal(board("b2").notes[0].sourceTime, 52 / 24);
  assert.equal(projectPanels(read(), "head").length, 2);
  const edited = demo().d;
  const before = { revision: 2, project: { clips: [], feedback: [] } };
  edited.documents = { b2: before };
  addProductionExamples(edited);
  assert.equal(edited.documents.b2, before);
  assert.equal(edited.files.filter((f) => f.id === "blink-block").length, 0);
});
test("Saved shot moments follow the source after a re-cut and flag replaced or trimmed media", () => {
  const { board, frame, run, read } = demo();
  const b = board("b2");
  assert.equal(locateFrame(b, frame).at, 1);
  const clip = {
    id: frame.clip,
    name: "01_010",
    start: 4,
    offset: 0.5,
    length: 2,
    versions: [{ id: "v1", mediaId: "spin:1", stage: "Block" }],
    active: "v1",
  };
  function save(i) {
    run({
      op: "creative",
      id: b.id,
      expected: i,
      doc: {
        revision: i + 1,
        project: { title: b.name, clips: [clip], feedback: [] },
      },
    });
  }
  save(0);
  assert.equal(locateFrame(board("b2"), frame).at, 4.5);
  assert.equal(sourceRoute(read(), frame)[3], "4.5");
  clip.offset = 1.25;
  save(1);
  assert.equal(locateFrame(board("b2"), frame).archived, true);
  clip.offset = 0;
  clip.versions.push({ id: "v2", mediaId: "blink-motion:1" });
  clip.active = "v2";
  save(2);
  assert.equal(locateFrame(board("b2"), frame).archived, true);
  assert.equal(board("b2").shots[0].takes.length, 2);
});
test("Review titles identify a shot, version and frame, even for a drawing without text", () => {
  const { board, run, read } = demo();
  run({
    op: "creative",
    id: "b2",
    expected: 0,
    doc: {
      revision: 1,
      project: {
        title: "Edit",
        clips: [
          {
            id: "clip",
            name: "01_009",
            start: 1,
            offset: 0,
            length: 2,
            versions: [{ id: "a", mediaId: "spin:1" }],
            active: "a",
          },
        ],
        feedback: [
          {
            id: "x",
            clipId: "clip",
            versionId: "a",
            sourceTime: 0.5,
            text: "",
            kind: "drawing",
            status: "pending",
            frameTags: [{ label: "Composition" }],
          },
        ],
      },
    },
  });
  const note = resolveReference(read(), "head", {
    kind: "SceneFlow",
    id: "b2",
    feedback: "x",
  });
  assert.match(
    referenceTitle(read(), note),
    /01_009.*V1.*00:01:12.*Composition/,
  );
  assert.equal(board("b2").notes[0].status, "pending");
});
test("Panel links are reciprocal, ordered, scoped and deduplicated. Unlink leaves originals intact", () => {
  const { d, read, frame, image, run, board } = demo();
  const pair = { op: "connectWork", from: image, to: frame };
  run(pair);
  run({ ...pair, from: frame, to: image });
  assert.equal(projectPanels(read(), "head").length, 1);
  assert.ok(related(read(), frame).some((x) => x.image === image.image));
  assert.ok(related(read(), image).some((x) => x.at === 1));
  assert.throws(() => run({ ...pair, to: { kind: "Moodboard", id: "b3" } }));
  assert.throws(() => run({ ...pair, to: { ...frame, at: 50 } }));
  assert.throws(() => run({ ...pair, to: image }));
  const later = moment(board("b2"), board("b2").shots[0], 2);
  run({ ...pair, to: later });
  const second = projectPanels(read(), "head")[1];
  run({ op: "captionPanel", id: second.id, caption: "Hold this frame" });
  assert.equal(projectPanels(read(), "head")[1].caption, "Hold this frame");
  assert.throws(
    () =>
      apply(d, "nt", {
        op: "captionPanel",
        project: "head",
        id: second.id,
        caption: "Changed",
      }),
    /Only the link owner or project manager/,
  );
  assert.equal(projectPanels(read(), "head")[1].caption, "Hold this frame");
  run({ op: "movePanel", id: second.id, step: -1 });
  assert.equal(projectPanels(read(), "head")[0].shot.at, 2);
  run({ op: "disconnectWork", id: second.id });
  assert.equal(projectPanels(read(), "head").length, 1);
  assert.ok(board("b1").images.length);
});
test("An indexed source links once to the project and can appear in two script scenes without duplicating bytes", () => {
  const { read, scene, run, d } = demo();
  const before = d.files.length;
  run({ op: "useAsset", asset: "lib0" });
  run({ op: "useAsset", asset: "lib0" });
  const f = read().files.find(
    (x) => x.project === "head" && x.asset === "lib0",
  );
  assert.equal(d.files.length, before + 1);
  assert.equal(f.versions[0].src, "portrait.jpg");
  const to = { kind: "File", id: f.id, version: 1 };
  run({ op: "connectWork", from: scene, to, category: "Cast" });
  run({
    op: "connectWork",
    from: { ...scene, scene: "scene-2" },
    to,
    category: "Cast",
  });
  assert.equal(
    sceneItems(read(), scene).find((x) => x.id === f.id).category,
    "Cast",
  );
  assert.equal(related(read(), to).filter((x) => x.scene).length, 2);
  assert.throws(() =>
    run({
      op: "connectWork",
      from: scene,
      to: { kind: "File", id: "river", version: 1 },
    }),
  );
  assert.throws(() =>
    run({ op: "connectWork", from: scene, to: { ...to, version: 55 } }),
  );
  assert.equal(view(d, "lk").connections.length, 0);
  assert.throws(() =>
    apply(d, "lk", { op: "useAsset", project: "paint", asset: "lib1" }),
  );
});
test("An invited artist cannot redistribute an authorized Library asset to another project", () => {
  const { d } = demo();
  const artist = view(d, "lk");
  assert.ok(artist.projects.some((p) => p.id === "finishes"));
  assert.ok(artist.library.some((a) => a.id === "lib0"));
  apply(d, "lk", { op: "useAsset", project: "paint", asset: "lib0" });
  for (const op of ["useAsset", "ref"])
    assert.throws(() =>
      apply(d, "lk", { op, project: "finishes", asset: "lib0" }),
    );
  assert.equal(
    d.files.filter((f) => f.project === "finishes" && f.asset === "lib0")
      .length,
    0,
  );
});
test("Review context follows only the exact source frame and file uses lead back to the canvas", () => {
  const { d, read, board } = demo();
  addProductionExamples(d);
  const b = board("b2"),
    r = { ...boardRef(b), ...b.notes[0] };
  const refs = related(read(), r);
  assert.ok(refs.some((x) => x.scene === "scene-2"));
  assert.ok(refs.some((x) => x.file === "sheet"));
  assert.ok(!refs.some((x) => x.file === "photo"));
  assert.equal(
    filePlaces(
      read(),
      d.files.find((f) => f.id === "sheet"),
      1,
    )[0].image,
    "ref-sheet",
  );
  assert.equal(
    shotTasks(read(), b, r.clip).some((t) => t.id === "t0"),
    true,
  );
});
test("A Moodboard card opens the project record and exposes a reciprocal link only in that project", () => {
  const { read, board, run } = demo();
  const cards = projectCards(read(), "head");
  const task = cards.find((x) => x.target.id === "t0").target;
  const shot = cards.find((x) => x.target.id === "b2").target;
  const refs = [
    task,
    shot,
    { kind: "Task", id: "t17" },
    { kind: "Cutroom", id: "river-script", scene: "scene-2" },
  ];
  run({
    op: "creative",
    id: "b1",
    expected: 0,
    doc: {
      revision: 1,
      title: "Test",
      present: {
        items: refs.map((projectRef, i) => ({
          id: "p" + i,
          kind: "link",
          projectRef,
        })),
      },
    },
  });
  assert.equal(board("b1").pins.length, 2);
  assert.deepEqual(sourceRoute(read(), linkedCards(read(), task)[0]), [
    "Moodboard",
    "head",
    "b1",
    "p0",
  ]);
  assert.equal(
    related(read(), shot).some((x) => x.card === "p1"),
    true,
  );
});
test("The assigned artist can submit a linked take for approval, with a version pin and no second upload", () => {
  const { d, read, board } = demo();
  addProductionExamples(d);
  const v = view(d, "nt"),
    t = v.tasks.find((t) => t.id === "t0"),
    take = deliveryTakes(v, t)[0],
    count = d.files.length;
  const submit = {
    op: "review",
    task: t.id,
    status: "Submitted",
    file: take.file,
    version: take.version,
    take,
    note: "Ready for review",
  };
  assert.throws(() => apply(d, "si", submit));
  assert.throws(() => apply(d, "nt", { ...submit, file: "model" }));
  assert.throws(() =>
    apply(d, "nt", { ...submit, take: { ...take, take: 99 } }),
  );
  apply(d, "nt", submit);
  const submitted = read()
    .tasks.find((t) => t.id === "t0")
    .deliveries.at(-1);
  assert.deepEqual(submitted.source, take);
  assert.equal(d.files.length, count);
  apply(d, "aa", {
    op: "review",
    task: "t0",
    round: submitted.id,
    status: "Changes requested",
    note: "Try the earlier pose.",
  });
  d.documents.b2.project.clips[0].active = "block";
  assert.throws(() => apply(d, "nt", submit));
  assert.equal(locateFrame(board("b2"), submitted.source).archived, true);
  const revision = deliveryTakes(read(), t)[0];
  apply(d, "nt", { ...submit, file: revision.file, take: revision });
  const rounds = read().tasks.find((t) => t.id === "t0").deliveries;
  assert.equal(rounds.at(-2).source.take, 2);
  assert.equal(rounds.at(-1).source.take, 1);
  apply(d, "th", {
    op: "review",
    task: "t0",
    round: rounds.at(-1).id,
    status: "Approved",
  });
  assert.equal(read().tasks.find((t) => t.id === "t0").review, "Approved");
});
test("A single item lists all its scene appearances, and unlinking one keeps the other", () => {
  const { read, board, scene, run } = demo();
  const to = { kind: "File", id: "model", version: 1 };
  for (const id of ["scene-1", "scene-2"])
    run({
      op: "connectWork",
      from: { ...scene, scene: id },
      to,
      category: "Props",
    });
  const list = () =>
    scriptItems(read(), board(scene.id)).find((x) => x.category === "Props");
  assert.equal(list().scenes.length, 2);
  run({ op: "disconnectWork", id: list().ref.connection });
  assert.equal(list().scenes[0].id, "scene-2");
});
