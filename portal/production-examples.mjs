import { boardRef, boardSummary, moment, sceneRef } from "./creative-links.mjs";
import { people } from "./seed.mjs";

// The second take is the original demo turntable. Never change an edited timeline.
export function addProductionExamples(d) {
  d.examples ??= {};
  if (d.examples.productionLinks) return;
  d.examples.productionLinks = true;
  const project = "head";
  const board = (id) =>
    d.boards.find((x) => x.id === id && x.project === project);
  const file = (id) =>
    d.files.find((f) => f.id === id && f.project === project);
  const b = board("b2"),
    art = board("b1"),
    script = board("head-script");
  if (
    !b ||
    !art ||
    d.documents?.b2 ||
    file("spin")?.versions[0].src !== "spin.mp4" ||
    !b.items.includes("spin") ||
    d.files.some((f) => f.id === "blink-block")
  )
    return;
  const at = b.updated || file("spin").versions[0].at || Date.now();
  const earlier = at - 3600000;
  const block = {
    id: "blink-block",
    project,
    name: "Turnaround_block.mp4",
    versions: [{ owner: "si", at: earlier, src: "blink-block.mp4" }],
  };
  d.files.push(block);
  const version = (id, f, stage, created) => ({
    id,
    mediaId: f.id + ":1",
    filename: f.name,
    width: 720,
    height: 480,
    duration: 3,
    stage,
    thumbnail: "/cover.jpg",
    author: people.si.name,
    authorId: "si",
    created,
  });
  const clip = {
    id: "clip1",
    name: "01_010",
    layerId: "parent",
    parentId: null,
    start: 0,
    length: 3,
    offset: 0,
    versions: [
      version("block", block, "Block", earlier),
      version("v1", file("spin"), "Animatics", at),
    ],
    active: "v1",
    edited: at,
    editor: people.si.name,
    editorId: "si",
  };
  const note = {
    id: "review-hold",
    clipId: clip.id,
    versionId: clip.active,
    sourceTime: 52 / 24,
    author: people.aa.name,
    authorId: "aa",
    text: "Hold the gaze for two frames before the turn.",
    kind: "text",
    status: "pending",
    created: at,
  };
  d.documents ??= {};
  d.documents.b2 = {
    revision: 1,
    project: {
      title: b.name,
      layers: [
        { id: "parent", name: "Storyboard", visible: true, locked: false },
      ],
      clips: [clip],
      shots: { "01_010": {} },
      feedback: [note],
      activity: [],
    },
    checkpoints: [],
    aliasSeed: b.id,
  };
  const shot = boardSummary(b, d.documents.b2, d.files).shots[0];
  const images = boardSummary(art, d.documents.b1, d.files).images;
  const card = (id) => {
    const img = images.find((i) => i.image === "ref-" + id && i.file === id);
    return img && { ...boardRef(art), ...img };
  };
  const connect = (id, from, to, category, caption = "") => {
    if (from && to)
      (d.connections ??= []).push({
        id: "example-" + id,
        project,
        at,
        by: "aa",
        from,
        to,
        category,
        caption,
      });
  };
  connect(
    "look",
    card("photo"),
    moment(b, shot, 12 / 24),
    "Artwork",
    "Establish the direction of the gaze.",
  );
  connect(
    "hold",
    card("sheet"),
    moment(b, shot, note.sourceTime),
    "Artwork",
    "Hold for two frames before settling.",
  );
  if (script?.revision === 1) {
    const [first, second] = script.scenes;
    if (file("model"))
      connect(
        "cast",
        sceneRef(script, first),
        { kind: "File", id: "model", version: 1 },
        "Cast",
      );
    connect("sheet", sceneRef(script, second), card("sheet"), "Artwork");
  }
}
