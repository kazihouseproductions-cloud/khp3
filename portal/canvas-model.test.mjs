import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canvasAccess,
  canvasSnapshot,
  canvasTasks,
  initialCanvas,
  isCanvas,
  canvasProjects,
} from "./canvas-model.mjs";
import { cardPost, cardThreads } from "./module-threads.mjs";
import { createDemo, demoRequest } from "./browser-demo.mjs";
const project = { id: "p", moduleRights: { writer: "Edit", tabs: null } };
const board = { id: "b", type: "Moodboard", name: "Research", project: "p" };
test("Canvas uses the original document shape and never treats a Writer document as a canvas", () => {
  const action = initialCanvas(board);
  assert.equal(action.expected, 0);
  assert.equal(isCanvas(action.doc), true);
  assert.deepEqual(action.doc.present, { items: [], connections: [] });
  assert.equal(isCanvas(null), false);
  assert.equal(isCanvas({ ...action.doc, writer: { update: "abc" } }), false);
  assert.equal(isCanvas({ project: { clips: [] } }), false);
  const history = {
    present: {
      items: [{ id: "pin", image: { src: "private", assetVersionId: "i:3" } }],
      connections: [],
    },
  };
  const next = canvasSnapshot({ title: "Updated", history }, 2);
  assert.equal(next.revision, 3);
  assert.equal(next.present.items[0].image.src, "");
  assert.equal(next.present.items[0].image.assetVersionId, "i:3");
  assert.equal(history.present.items[0].image.src, "private");
  const pin = {
    title: "Project title",
    projectRef: { kind: "Task", id: "task" },
  };
  assert.equal(
    canvasSnapshot({ history: { present: { items: [pin] } } }, 0).present
      .items[0].title,
    "Project task",
  );
});
test("Canvas respects project, archive, tab and viewer boundaries", () => {
  assert.equal(canvasAccess(project), "Edit");
  assert.equal(canvasAccess({ moduleRights: { writer: "View" } }), "View");
  assert.equal(
    canvasAccess({ moduleRights: { writer: "Edit", tabs: ["writer/write"] } }),
    "Off",
  );
  assert.equal(canvasAccess(undefined), "Off");
  const d = {
    projects: [
      project,
      { ...project, id: "archived" },
      { id: "private", moduleRights: { writer: "Off" } },
    ],
    teams: [],
    spaces: {
      "p:p": {},
      "p:archived": { settings: { archived: true } },
      "p:private": {},
    },
  };
  assert.deepEqual(
    canvasProjects(d).map((p) => p.id),
    ["p"],
  );
});
test("only authorized same-project task pins render their current title and phase", () => {
  const pins = ["a", "b", "c", "missing"].map((id) => ({
    card: "pin" + id,
    target: { kind: "Task", id },
  }));
  const d = {
    tasks: [
      { id: "a", title: "Review", phase: "In progress", project: "p" },
      { id: "b", project: "q", title: "Another" },
      { id: "c", project: "p", restricted: true, title: "Hidden" },
    ],
  };
  assert.deepEqual(
    { ...canvasTasks(d, { ...board, pins }) },
    { pina: { title: "Review", status: "In progress" } },
  );
});
test("the existing project actions save an independent Canvas and keep the Portal comment root", async () => {
  const s = createDemo();
  let d = await demoRequest(s, "/api?as=th").json();
  const send = async (action) => {
    const r = demoRequest(s, "/api?as=th", {
      method: "POST",
      headers: {
        "X-Portal-Action": encodeURIComponent(
          JSON.stringify({ rev: d.contentRev, request: crypto.randomUUID() }),
        ),
      },
      body: JSON.stringify(action),
    });
    const result = await r.json();
    assert.equal(r.ok, true, result.error);
    d = result;
  };
  await send({
    op: "board",
    project: "head",
    name: "Canvas test",
    type: "Moodboard",
    destination: { space: "p:head", parent: "", tool: "Moodboard" },
  });
  const b = d.boards.find((x) => x.name === "Canvas test");
  await send(initialCanvas(b));
  assert.equal(d.boards.find((x) => x.id === b.id).count, 0);
  const record = await demoRequest(s, "/canvas?as=th&board=" + b.id).json();
  assert.equal(isCanvas(record.doc), true);
  await send(cardPost(b, "card-1", "Please check this", undefined));
  const first = cardThreads(d, b)["card-1"][0];
  await send(cardPost(b, "card-1", "Done", first.id));
  assert.deepEqual(
    cardThreads(d, b)["card-1"].map((x) => x.text),
    ["Please check this", "Done"],
  );
  assert.equal(cardThreads(d, { ...b, id: "b1" })["card-1"], undefined);
  assert.equal(
    (await demoRequest(s, "/canvas?as=th&board=b1").json()).doc,
    null,
  );
});
