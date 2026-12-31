import test from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import { createDemo } from "./browser-demo.mjs";
import { view, apply } from "./model.mjs";
import {
  teamInbox,
  visibleJobs,
  connectThreads,
  projectPosts,
  cardPost,
  cardSource,
} from "./module-threads.mjs";
import { deskRedirect } from "./workspace-navigation.mjs";
import { catalogItems, placements } from "./module-model.mjs";
import { studioContext, studioDesk, postMessage } from "./studio/records.mjs";
import { moodParams, readMood, moodAction } from "./studio/mood-file.mjs";
import {
  feedbackReplies,
  replyDestination,
  discussionQueue,
} from "./studio/delivery.mjs";

test("separate Cutroom and SceneFlow lists preserve scope, old links and board targets", () => {
  for (const tool of ["Moodboard", "Cutroom", "SceneFlow", "Storyboard"]) {
    assert.equal(deskRedirect(tool, "head", "b1"), null);
  }
  for (const family of ["Cutroom", "SceneFlow"]) {
    assert.equal(deskRedirect(family, undefined), null);
    assert.equal(deskRedirect(family, "p:head"), null);
    assert.equal(deskRedirect(family, "d:art", "Files"), null);
    assert.deepEqual(deskRedirect(family, "head"), [family, "p:head"]);
    assert.deepEqual(deskRedirect("Modules", "p:head", family), [
      family,
      "p:head",
    ]);
  }
  assert.deepEqual(deskRedirect("Modules"), ["Cutroom", "General"]);
  assert.deepEqual(deskRedirect("Modules", "p:head", "Edit"), [
    "SceneFlow",
    "p:head",
    "Edit",
  ]);
  assert.deepEqual(deskRedirect("Storyboard", "head"), [
    "SceneFlow",
    "p:head",
    "Storyboard",
  ]);
  assert.deepEqual(deskRedirect("Moodboard", "head"), [
    "Cutroom",
    "p:head",
    "Mood board",
  ]);
  assert.deepEqual(deskRedirect("Projects", "head", "Creative"), [
    "Cutroom",
    "p:head",
  ]);
  assert.deepEqual(deskRedirect("Resources", "Modules"), [
    "Resources",
    "Creative files",
  ]);
  const params = moodParams({ id: "b1", project: "head" }, "nt", "ref-sheet");
  assert.equal(params.get("module"), "writer");
  assert.equal(params.get("board"), "main");
  assert.equal(params.get("card"), "ref-sheet");
  assert.equal(params.get("portalMood"), "b1");
  assert(!params.has("script"));
});

test("project board import retains versioned images, notes, original fields, project pins and revision checks", () => {
  const state = createDemo();
  const snapshot = view(state, "th");
  const board = snapshot.boards.find((b) => b.id === "b1");
  const resources = studioDesk(studioContext(state, "th", { project: "head" }))
    .data.resources42["p/head"];
  const item = {
    id: "old",
    kind: "comment",
    x: 35,
    y: 43,
    messages: [{ text: "Adjust", author: "A" }],
  };
  const image = {
    id: "ref-photo",
    kind: "image",
    image: { assetVersionId: "photo:1" },
  };
  const task = snapshot.tasks.find((t) => t.project === "head");
  const linked = {
    id: "link",
    kind: "link",
    projectRef: { kind: "Task", id: task.id },
    title: task.title,
  };
  const doc = {
    revision: 0,
    present: {
      items: [image, item, linked],
      connections: [{ from: "old", to: "link" }],
    },
    unknown: true,
  };
  const data = readMood({ board, doc }, resources);
  const y = new Y.Doc();
  Y.applyUpdate(
    y,
    Uint8Array.from(atob(data.update), (c) => c.charCodeAt(0)),
  );
  const placements = y.getMap("projectMoodPlacements").toJSON();
  assert.equal(placements.old.text, "A · Adjust");
  assert.equal(placements.old.x, 35);
  assert.equal(placements["ref-photo"].imageId, "ref-photo");
  assert.equal(
    y.getMap("referenceGallery").toJSON()["ref-photo"].src,
    resources.find((r) => r.id === "photo:1").url,
  );
  y.destroy();
  const action = moodAction({ board, doc }, { data, revision: 0 }, resources);
  assert.equal(action.doc.unknown, true);
  assert.deepEqual(action.doc.present.connections, doc.present.connections);
  assert.deepEqual(action.doc.present.items[1].messages, item.messages);
  apply(state, "th", action);
  const saved = view(state, "th").boards.find((b) => b.id === board.id);
  assert(
    saved.images.some(
      (i) => i.image === image.id && i.file === "photo" && i.version === 1,
    ),
  );
  assert(saved.pins.some((p) => p.card === "link" && p.target.id === task.id));
  assert.equal(
    readMood({ board, doc: action.doc }, resources).update,
    data.update,
  );
  assert.throws(
    () =>
      moodAction({ board, doc: action.doc }, { data, revision: 0 }, resources),
    /newer edit/,
  );
  assert.throws(() => apply(state, "th", action), /newer edit/);
});
test("view permissions exclude creation, hidden editors are omitted from the catalog", () => {
  const d = view(createDemo(), "th"),
    project = d.projects.find((p) => p.id === "head");
  project.moduleRights.writer = "View";
  assert(!placements(d, "Mood board").some((s) => s.scope === "p:head"));
  assert(catalogItems(d, null, "p:head", "Mood board").length);
  project.moduleRights.writer = "Off";
  assert.equal(catalogItems(d, null, "p:head", "Mood board").length, 0);
});
test("team feeds and live lists respect the active projection and exclude direct and restricted posts", () => {
  const d = view(createDemo(), "th");
  d.posts.push({ project: "team:Animation", id: "hidden", restricted: true });
  const posts = teamInbox(d).flatMap((t) => t.posts);
  assert(posts.length);
  assert(
    posts.every((row) =>
      d.posts.some(
        (p) =>
          p.id === row.id && !p.restricted && p.project.startsWith("team:"),
      ),
    ),
  );
  const jobs = visibleJobs(d, "2026-12-29");
  assert(jobs.length && new Set(jobs.map((t) => t.project)).size > 1);
  assert(
    jobs.every(
      (j) => j.mine === (d.tasks.find((t) => t.id === j.id).owner === d.user),
    ),
  );
});
test("card links stay scoped when Studio and Portal messages arrive out of order", () => {
  const state = createDemo(),
    ctx = () => studioContext(state, "th", { project: "head" });
  const board = view(state, "th").boards.find((b) => b.id === "b1");
  const post = cardPost(board, "ref-photo", "Check this", undefined, "art:123");
  apply(state, "th", post);
  assert.equal(cardSource(state.posts.at(-1)).discussion, "art:123");
  postMessage(ctx(), {
    id: "studioAuthor",
    channel: "Animation",
    text: "Review",
  });
  const original = state.posts.at(-1).id;
  apply(state, "nt", {
    op: "post",
    project: "head",
    text: "Answer",
    parent: original,
  });
  const { data } = studioDesk(ctx());
  const map = connectThreads(
    data,
    projectPosts(view(state, "th"), "head").slice(1),
  );
  assert.equal(map.get(original).id, "studioAuthor");
  assert.equal(map.get(state.posts.at(-1).id).reply, "studioAuthor");
  assert.equal(
    data.messages.find((m) => m.portalCard).reference.portalBoard,
    "b1",
  );
});
test("feedback retries retain one ID, ignore drafts and cannot switch from private to project", async () => {
  const reply = { id: "reply-1", createdAt: 200, text: "Check", authorId: "A" };
  const item = {
    id: "feedback",
    owner: "B",
    replies: [reply, { ...reply, draft: true }, { ...reply, authorId: "B" }],
  };
  const get = (prior = [], board = "b2") =>
    feedbackReplies(
      [item, { ...item, status: "draft" }],
      prior,
      "A",
      100,
      "p/head",
      board,
    );
  const first = await get();
  assert.equal(first.length, 1);
  assert.equal((await get())[0].id, first[0].id);
  assert.notEqual((await get([], "b3"))[0].id, first[0].id);
  assert.equal((await get([item])).length, 0);
  assert.deepEqual(replyDestination(item, null, "A", false, ["B"]), {channel: item.department || "Studio"});
  assert.deepEqual(replyDestination({department:"Lighting"}, null, "A", false, []), {channel:"Lighting"});
  assert.deepEqual(replyDestination({}, null, "A", false, []), {channel:"Studio"});
  assert.equal(replyDestination(item, null, "A", true, []), null);
  assert.deepEqual(replyDestination(item, null, "A", true, ["B"]), {
    direct: ["A", "B"],
  });
  assert.equal(
    replyDestination(item, { id: "task" }, "A", false, []).task,
    "task",
  );
});
test("two simultaneous shares run once and failed sends retry without resending the rest", async () => {
  const events = [];
  const queue = discussionQueue(() => {});
  let fail = true;
  const one = async () => {
    events.push("a");
    if (fail) throw Error("Offline");
  };
  await Promise.all([
    queue.send("a", one),
    queue.send("a", one),
    queue.send("b", async () => events.push("b")),
  ]);
  assert.equal(queue.pending(), 1);
  fail = false;
  await queue.retry();
  assert.deepEqual(events, ["a", "b", "a"]);
  assert.equal(queue.pending(), 0);
});
