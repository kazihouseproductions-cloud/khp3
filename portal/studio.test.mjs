import test from "node:test";
import assert from "node:assert/strict";
import { seed } from "./seed.mjs";
import { view, apply } from "./model.mjs";
import { addExamples } from "./examples.mjs";
import { addCreativeExamples } from "./creative-links.mjs";
import { addProductionExamples } from "./production-examples.mjs";
import {
  studioContext,
  readModule,
  writeModule,
  studioDesk,
  saveDesk,
  mediaTable,
  postMessage,
} from "./studio/records.mjs";
function demo() {
  const d = seed();
  addExamples(d);
  addCreativeExamples(d);
  addProductionExamples(d);
  const user = (u = "th", extra = {}) =>
    studioContext(d, u, {
      project: "head",
      script: "head-script",
      flow: "b2",
      ...extra,
    });
  return { d, user };
}
test("Studio translates the existing project script, active take, panel links and exact media versions", () => {
  const { user, d } = demo();
  const c = user(),
    before = structuredClone(d);
  const writer = readModule(c, "writer"),
    flow = readModule(c, "flow"),
    story = readModule(c, "story");
  assert.equal(writer.data.rows[0].id, "scene-1");
  assert.equal(writer.data.rows[2].id, "scene-2");
  assert.ok(writer.data.update);
  assert.equal(flow.data.saved.project.clips[0].versions.length, 2);
  assert.match(
    flow.data.saved.project.clips[0].versions.at(-1).mediaId,
    /^\/media\/[a-f0-9-]{36}$/,
  );
  assert.equal(story.data.shots.flatMap((s) => s.panels).length, 2);
  assert.equal(
    story.data.shots[0].panels[1].description,
    "Hold for two frames before settling.",
  );
  assert.deepEqual(before, d);
});
test("Independent saves retain linked script references and the Portal's canonical take IDs", () => {
  const { d, user } = demo(),
    c = user(),
    writer = readModule(c, "writer"),
    flow = readModule(c, "flow"),
    story = readModule(c, "story");
  const prev = structuredClone(
    d.boards.find((x) => x.id === "head-script").scenes[0].refs,
  );
  writeModule(c, "writer", writer);
  const clip = flow.data.saved.project.clips[0];
  clip.length = 2.5;
  writeModule(user(), "flow", flow);
  story.data.shots[0].panels[0].duration = 3;
  writeModule(user(), "story", story);
  assert.deepEqual(
    prev,
    d.boards.find((x) => x.id === "head-script").scenes[0].refs,
  );
  assert.equal(
    d.documents.b2.project.clips[0].versions.at(-1).mediaId,
    "spin:1",
  );
  assert.equal(
    view(d, "th").boards.find((x) => x.id === "b2").shots[0].takes.length,
    2,
  );
  assert.equal(readModule(user(), "story").data.shots[0].panels[0].duration, 3);
  assert.throws(() => writeModule(user(), "story", story), /newer|changed/i);
  assert.throws(() => writeModule(user(), "writer", writer), /newer|changed/i);
  assert.throws(() => writeModule(user(), "flow", flow), /newer|changed/i);
});
test("Access and cross-project media are enforced for the original editors", () => {
  const { d, user } = demo();
  assert.throws(() => user("lk"));
  assert.throws(() => user("th", { flow: "b1" }));
  const sheet = mediaTable(
    view(d, "th").files.filter((f) => f.project !== "head"),
  );
  const c = user(),
    flow = readModule(c, "flow");
  flow.data.saved.project.clips[0].versions[0].mediaId = [...sheet.keys()][0];
  assert.throws(() => writeModule(c, "flow", flow), /media|file/i);
  assert.equal(
    studioDesk(c).data.tasks.every((t) => t.id === "head" || t.parent),
    true,
  );
});
test("Editor tasks and messages round trip with Portal permissions and references", () => {
  const { user, d } = demo(),
    c = user(),
    desk = studioDesk(c);
  const x = {
    id: crypto.randomUUID(),
    title: "Paint the side wall",
    parent: "head",
    team: "Animation",
    status: "In progress",
    owner: "Nadia Tariq",
    origin: {
      kind: "writer",
      scope: "p/head",
      id: "scene/scene-1",
      anchor: "scene-1",
      category: "Scenes",
    },
  };
  desk.data.tasks.push(x);
  saveDesk(c, desk);
  const t = d.tasks.find((t) => t.title === x.title);
  assert.equal(t.owner, "nt");
  assert.equal(view(d, "nt").taskReferences[t.id][0].scene, "scene-1");
  const next = studioDesk(user("nt"));
  assert.ok(next.data.tasks.some((t) => t.id === x.id));
  postMessage(user("nt"), {
    id: crypto.randomUUID(),
    text: "Ready to check",
    task: x.id,
    by: "Tariq Hasan",
  });
  assert.equal(d.posts.at(-1).author, "nt");
  assert.equal(d.posts.at(-1).taskId, t.id);
  next.data.tasks.find((t) => t.id === "head").title = "Spoofed";
  assert.throws(() => saveDesk(user("nt"), next));
  assert.notEqual(d.projects.find((p) => p.id === "head").name, "Spoofed");
});
test("Edited tasks cannot be overwritten from a stale planning dock", () => {
  const { d, user } = demo(),
    desk = studioDesk(user());
  apply(d, "th", {
    op: "move",
    project: "head",
    task: "t0",
    phase: "Blocking",
  });
  assert.throws(() => saveDesk(user(), desk), /changed|newer/i);
  assert.equal(d.tasks.find((t) => t.id === "t0").phase, "Blocking");
});
import { studioParams, studioRoute } from "./studio/routes.mjs";
test("Deep links retain a scene, selection and board but never change the reader's account", () => {
  const params = {
    as: "th",
    module: "flow",
    mode: "storyboard",
    project: "head",
    flow: "b2",
    shot: "A B",
    panel: "hold/2 & turn",
    script: "head-script",
    source: "scene/scene-2",
  };
  const [page, project, id, sub] = studioRoute(params);
  assert.equal(page, "Storyboard");
  const out = studioParams({
    page,
    board: { project, id },
    sub: decodeURI(sub),
    as: "nt",
  });
  for (const k of Object.keys(params))
    assert.equal(out.get(k), k === "as" ? "nt" : params[k]);
  assert.deepEqual(studioRoute({ project: "../unsafe" }), ["Projects"]);
});
test("Project overview follows saved storyboard order while respecting deleted panels and new linked artwork", () => {
  const { d, user } = demo(),
    story = readModule(user(), "story");
  const shot = story.data.shots[0],
    keep = shot.panels.pop();
  shot.panels = [{ ...keep, id: "myPanel", duration: 3 }];
  const link = d.connections.find((e) => e.id === keep.id);
  writeModule(user(), "story", story);
  const entry = view(d, "nt").storyboards.find((s) => s.project === "head");
  assert.equal(entry.panels.length, 1);
  assert.equal(entry.panels[0].id, "myPanel");
  assert.equal(entry.panels[0].duration, 3);
  assert.ok(entry.panels[0].file);
  assert.ok(!view(d, "lk").storyboards.some((s) => s.project === "head"));
  d.connections.push({ ...link, id: "artwork-next" });
  const next = readModule(user(), "story");
  assert.deepEqual(
    next.data.shots.flatMap((s) => s.panels.map((p) => p.id)),
    ["myPanel", "artwork-next"],
  );
  writeModule(user(), "story", next);
  assert.equal(
    readModule(user(), "story").data.shots.flatMap((s) => s.panels).length,
    2,
  );
});
test("Direct editor messages use Portal conversations and stay private to the pair", () => {
  const { d, user } = demo(),
    c = user();
  const msg = {
    id: crypto.randomUUID(),
    text: "Please review just this line",
    direct: [studioDesk(c).data.portal.actor, "Nadia Tariq"],
    reference: { kind: "writer", id: "scene/scene-2", anchor: "scene-2" },
  };
  postMessage(c, msg);
  assert.equal(d.posts.at(-1).project, "dm:nt:th");
  assert.equal(d.posts.at(-1).links[0].scene, "scene-2");
  assert.ok(
    studioDesk(user("nt")).data.messages.some(
      (m) => m.id === msg.id && m.direct.includes("Nadia Tariq"),
    ),
  );
  assert.ok(!studioDesk(user("aa")).data.messages.some((m) => m.id === msg.id));
  assert.ok(!view(d, "aa").posts.some((m) => m.text === msg.text));
  assert.throws(() =>
    postMessage(user("aa"), { ...msg, id: crypto.randomUUID() }),
  );
});
test("A shared animatic takes Portal readers to the exact selected panels and range", () => {
  const { d, user } = demo(),
    c = user();
  postMessage(c, {
    id: crypto.randomUUID(),
    text: "Please review this beat",
    reference: {
      scope: c.scope,
      kind: "flow",
      id: "shot-2",
      shared36: true,
      mode: "animatic",
      shot: "shot-2",
      panel: "panel-2",
      at: 2,
      rangeStart: 1,
      rangeEnd: 4,
      name: "The blink",
    },
  });
  const post = view(d, "nt").posts.at(-1),
    [page, project, id, sub] = post.studioSource.route;
  const q = studioParams({ page, board: { project, id }, sub, as: "nt" });
  assert.equal(page, "Storyboard");
  assert.equal(id, "b2");
  assert.equal(q.get("mode"), "animatic");
  assert.equal(q.get("panel"), "panel-2");
  assert.equal(q.get("from"), "1");
  assert.equal(q.get("to"), "4");
  assert.equal(q.get("as"), "nt");
});
import { projectCosts } from "./studio/costs.mjs";
test("The Cutroom expense shortcut stays inside its Portal project and manager review", () => {
  const { d, user } = demo();
  const expense = {
    op: "submit",
    kind: "Item",
    item: "Drawing paper",
    qty: 2,
    price: 10,
    by: "Other",
    date: "2026-12-22",
    scope: "p/head",
    token: crypto.randomUUID(),
  };
  assert.throws(() =>
    projectCosts(user("nt"), { ...expense, scope: "p/other" }),
  );
  projectCosts(user("nt"), expense);
  assert.throws(() => projectCosts(user("nt"), { op: "read" }));
  const { rows, revision } = projectCosts(user(), { op: "read" });
  assert.equal(rows[0].by, view(d, "nt").people.nt.name);
  const approve = {
    op: "approve",
    revision,
    id: rows[0].id,
    scope: expense.scope,
    token: crypto.randomUUID(),
  };
  const result = projectCosts(user(), approve);
  assert.throws(() => projectCosts(user(), approve));
  assert.equal(projectCosts(user(), { op: "read" }).rows[0].pending, false);
  projectCosts(user(), {
    op: "undo",
    token: approve.token,
    revision: result.revision,
  });
  assert.equal(projectCosts(user(), { op: "read" }).rows[0].pending, true);
  assert.ok(!JSON.stringify(view(d, "nt")).includes("Drawing paper"));
});
test("Scheduled panels appear once, stay scoped and open the chosen storyboard", () => {
  const { user, d } = demo(),
    story = readModule(user(), "story");
  const shot = story.data.shots[0],
    panel = shot.panels[0];
  panel.call45 = { shootDay: "2026-12-24", shootStart: 570, shootMinutes: 45 };
  story.data.calendar42 = "@";
  writeModule(user(), "story", story);
  const entries = view(d, "nt").shoots;
  assert.equal(entries.length, 1);
  assert.equal(entries[0].due, "2026-12-24");
  assert.equal(entries[0].panel, panel.id);
  assert.equal(view(d, "lk").shoots.length, 0);
  const next = readModule(user(), "story");
  next.data.calendar42 = "";
  writeModule(user(), "story", next);
  assert.equal(view(d, "nt").shoots.length, 0);
});
