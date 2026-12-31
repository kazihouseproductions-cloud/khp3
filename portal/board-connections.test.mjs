import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createDemo } from "./browser-demo.mjs";
import { browserAction, browserStudio } from "./browser-integration.mjs";
import { view } from "./model.mjs";
import { studioContext } from "./studio/records.mjs";
import {
  canShareDiscussion,
  cardPost,
  cardSelection,
  cardSource,
  cardThreads,
  connectThreads,
  projectPosts,
} from "./module-threads.mjs";
import { discussionQueue } from "./studio/delivery.mjs";
import { isTeamRoute } from "./studio/team-routes.mjs";
import * as writer from "./studio/writer-project.mjs";

// Run the same host functions as the bundled editor with the UI and storage
// replaced. These tests use ephemeral state and never open a network socket.
function editor(board = "script-a", moodboard = false) {
  const read = (name) =>
    readFileSync(
      new URL("./studio/source/src/" + name + ".js", import.meta.url),
      "utf8",
    );
  const part = (s, start, end) => {
    const i = s.indexOf(start),
      j = end ? s.indexOf(end, i) : s.length;
    assert(i >= 0 && j > i, start);
    return s.slice(i, j);
  };
  const connected = read("connected"),
    suite = read("suite");
  const db = {
    tasks: [],
    messages: [],
    people: ["A", "B", "C"],
    itemIndex: {},
  };
  const q = { inventory: [] };
  const h = {
    ...writer,
    db,
    q,
    actor: "A",
    window: { qStudio: q },
    saves: 0,
    canShareDiscussion,
    isTeamRoute,
    qParams: new URLSearchParams(),
    qPicked: new Set(),
    qNow() {},
    deskSendMoment() {},
    deskDates() {},
    deskThreadSetup() {},
    deskRef() {},
    portalTeamRoot() {},
    portalShares: discussionQueue(() => {}),
    deliveryId: (...args) => args.join("/"),
    qRoute: "writer",
    qScope: "p/head",
    qKinds: { writer: "Cutroom" },
    qTasks: () => db.tasks,
    qSide() {},
    desc: () => false,
    canPlan: (t) => !t.locked,
    portalMood: moodboard ? board : "",
    portalTarget: () => board,
    portalMessageReference: (r) => ({ ...r, portalBoard: board }),
    taskIdsFor: (m) => (m.task ? [m.task] : []),
    humanMessage: () => true,
    stages: () => ["Concept", "Final"].map((key) => ({ key, name: key })),
    taskMessages: (id) => db.messages.filter((m) => m.task === id),
    msg: (task, text, kind, media) => ({ task, text, kind, media }),
    tget: () => ({ id: "head" }),
    newQuickTask(title, { owner, due, parent }) {
      const t = { id: "task" + db.tasks.length, title, owner, due, parent };
      db.tasks.push(t);
      return t;
    },
    async save(fn) {
      if (h.fail) return false;
      h.saves++;
      fn();
      return true;
    },
  };
  runInNewContext(
    [
      part(suite, "const qDocument=", "function qCreate("),
      part(connected, "const deskLegacyKey=", "function deskRows("),
      part(connected, "function deskItemLog(", "function deskMessages("),
      part(connected, "function deskPictures(", "function deskThreadSetup("),
      part(connected, "async function deskSyncItems(", "const deskOpened="),
      part(connected, "function tasks59("),
      part(
        connected,
        "async function discussionPhotos(",
        "function deskPictures(",
      ),
      "deskBridge(q)",
    ].join("\n"),
    h,
  );
  return h;
}

const image = (n) => ({
  url: "/media/11111111-1111-1111-1111-11111111111" + n,
  type: "image/png",
  name: "Palette",
});

test("a fast reply waits for its selected card root and retries under the same parent", async () => {
  const h = editor("b1", true);
  let offline = true;
  h.shareProjectCard = async (card, thread, text, photos, selection, names) => {
    if (offline) throw Error("Offline");
    h.db.messages.push({
      id: "posted",
      sourceDiscussion: thread,
      channel: names[0],
      reference: { portalBoard: "b1", card, imageId: selection.imageId },
      text,
    });
  };
  h.deliver = async (m) => h.db.messages.push(m);
  const args = ["boardCard/image/img", "Comment", "art:root", []];
  await h.q.discuss(...args, [], { card: "place" });
  assert.equal(h.q.sharedDiscussion("art:root"), false);
  const root = h.q.discuss(...args, ["Project Messages"], {
    card: "place",
    imageId: "img",
  });
  assert.equal(h.q.sharedDiscussion("art:root"), true);
  await Promise.all([
    root,
    h.q.discussReply("art:root", "answer", "Reply", []),
  ]);
  assert.equal(h.portalShares.pending(), 2);
  assert.equal(h.db.messages.length, 0);
  offline = false;
  await h.portalShares.retry();
  assert.equal(h.portalShares.pending(), 0);
  assert.equal(h.db.messages[0].reference.card, "place");
  assert.equal(h.db.messages[0].reference.imageId, "img");
  assert.equal(h.db.messages[1].reply, "posted");
  assert.equal(h.db.messages[1].sourceDiscussion, "art:root");
});

test("Writer reads a completed primary and restores prior progress when it reopens", () => {
  const src = readFileSync(
    new URL("./studio/source/modules/writer/main.tsx", import.meta.url),
    "utf8",
  );
  const maps = {},
    pictures = [],
    fields = { "Assigned to": "A", "Due date": "2027-03-05" };
  const d = {
    transact: (fn) => fn(),
    getMap: (name) => (maps[name] ??= new Map()),
  };
  const task = {
    id: "job",
    owner: "B",
    status: "Complete",
    pictures: [image(1)],
  };
  const item = {
    assetKey: "hero",
    stage: "Concept",
    owner: "A",
    due: "2027-03-02",
  };
  const q = { task: () => task, data: { items: [item] }, view: true };
  let stage = item.stage;
  runInNewContext(
    src.slice(src.indexOf("q.refresh="), src.indexOf("let dirty=false")),
    {
      d,
      q,
      visualInventory: () => ({ items: [{ key: "hero" }] }),
      gallery: () => pictures,
      storeImage: (d, key, url) => pictures.push({ url }),
      cellValue: (d, key, col) => fields[col],
      setCell: (d, key, col, v) => {
        fields[col] = v;
      },
      assetStage: () => stage,
      setAssetStage: (d, key, value) => {
        stage = value;
      },
    },
  );
  q.refresh();
  assert.equal(fields["Assigned to"], "A");
  assert.equal(pictures.length, 0);
  q.view = false;
  q.refresh();
  assert.equal(fields["Assigned to"], "B");
  assert.equal(fields["Due date"], "2027-03-05");
  assert.equal(stage, "Complete");
  assert.equal(maps.itemCompletion.get("hero"), true);
  assert.equal(pictures.length, 1);
  pictures.pop();
  item.stage = stage;
  task.status = "In progress";
  q.refresh();
  assert.equal(stage, "Concept");
  assert.equal(maps.itemCompletion.has("hero"), false);
  assert.equal(pictures.length, 0);
});

test("Writer batch keeps one primary, all relations, independent plans and unique art", async () => {
  const h = editor();
  const item = {
    id: "Cast/LEE",
    assetKey: "asset",
    name: "Lee",
    stage: "Concept",
    category: "Cast",
    description: "Palette",
    owner: "A",
    pictures: [image(1), image(1)],
  };
  h.q.inventory = [item];
  await h.q.make59(
    [
      { key: "asset", name: "Lee" },
      { key: "asset", name: "Render" },
    ],
    "A",
  );
  const [first, second] = h.db.tasks;
  assert.equal(h.deskRole(first, item), "Primary");
  assert.equal(h.deskRole(second, item), "Related");
  assert.equal(second.portalSource.writerDocument, "script-a");
  assert.equal(h.db.messages.length, 1);
  assert.equal(h.db.messages[0].photos.length, 1);
  const other = { id: "third", title: "Attached", owner: "C" };
  h.db.tasks.push(other);
  h.deskConnect(other, item, false);
  h.deskConnect(other, item, false);
  assert.equal(other.relatedItems.length, 1);
  first.assignees = ["A", "C"];
  first.caption = "Custom";
  first.status = "Approved";
  const updated = {
    ...item,
    name: "Renamed",
    id: "Cast/RENAMED",
    owner: "B",
    stage: "Final",
    description: "Changed",
    due: "2027-01-08",
    pictures: [image(1), image(2), image(2), { url: "https://invalid.test/a" }],
  };
  await h.deskSyncItems({ items: [updated] });
  const writes = h.saves;
  await h.deskSyncItems({ items: [updated] });
  assert.equal(h.saves, writes);
  assert.equal(first.title, updated.name);
  assert.equal(first.owner, "B");
  assert.deepEqual([...first.assignees], ["B"]);
  assert.equal(first.stage, "Final");
  assert.equal(first.status, "Approved");
  assert.equal(first.caption, "Custom");
  assert.equal(first.due, updated.due);
  assert.equal(second.title, "Render");
  assert.equal(second.owner, "A");
  assert.equal(other.owner, "C");
  assert.equal(h.db.messages.length, 2);
  assert.equal(h.db.messages[1].photos.length, 1);
  assert.equal(h.db.messages[1].photos[0].url, image(2).url);
});

test("Moodboard and script preserve separate items, tasks, messages and source removal", async () => {
  const h = editor("b1", true);
  const item = {
    id: "boardCard/card",
    card: "card",
    imageId: "img",
    name: "Blue",
  };
  const old = { ...item, writerDocument: "script-a" };
  h.db.itemIndex[h.qScope] = [old];
  h.db.tasks.push({
    id: "script",
    origin: { ...old, kind: "writer", scope: h.qScope },
  });
  const job = { id: "job", title: "Blue" };
  h.db.tasks.push(job);
  h.deskConnect(job, item, true);
  assert.equal(h.qFind(item), job);
  assert.notEqual(h.deskKey(h.qScope, old), h.deskKey(h.qScope, item));
  h.fail = true;
  await assert.rejects(h.deskSyncItems({ items: [item] }), /pending/);
  h.fail = false;
  await h.deskSyncItems({ items: [item] });
  assert.equal(h.db.itemIndex[h.qScope].length, 2);
  h.db.messages = [
    { id: "child", reply: "root" },
    { id: "wrong", reference: { ...old, kind: "writer", scope: h.qScope } },
    { id: "private", direct: ["B", "C"], reply: "root" },
    { id: "root", portalCard: { board: "b1", card: "card" } },
  ];
  const messages = h.deskItemLog({ id: "boardCard/image/img" }, "card");
  assert.deepEqual(
    messages.map((m) => m.id),
    ["child", "root"],
  );
  await h.deskSyncItems({ items: [] }, { items: [item] });
  assert.equal(job.origin.unavailable, true);
  assert.equal(h.db.itemIndex[h.qScope][0].writerDocument, "script-a");
  assert.equal(h.db.tasks[0].origin.unavailable, undefined);
  job.locked = true;
  await h.deskSyncItems({ items: [item] });
  assert.equal(job.origin.unavailable, true);
});

test("structured card identity survives edited text and a reply preceding its root", () => {
  const state = createDemo();
  const board = view(state, "th").boards.find((b) => b.id === "b1");
  const action = cardPost(
    board,
    "placement",
    "Old text",
    undefined,
    "art:note",
    {
      board: "main",
      folder: "desk/colors",
      boardMode: "Freeform",
      imageId: "image-2",
    },
  );
  browserAction(state, "th", action, "share-card");
  const root = state.posts.at(-1);
  root.text = "Revised text";
  const source = cardSource(root);
  assert.equal(source.imageId, "image-2");
  assert.equal(source.text, root.text);
  assert.equal(
    cardSelection(source),
    "placement?board=main&folder=desk%2Fcolors&boardMode=Freeform",
  );
  assert.equal(cardSource({ ...root, links: [] }), null);
  assert.equal(cardSource({ ...root, restricted: true }), null);
  assert.equal(cardSource({ ...root, project: "elsewhere" }), null);
  browserAction(
    state,
    "nt",
    { op: "post", project: board.project, text: "Answered", parent: root.id },
    "reply",
  );
  const data = view(state, "th");
  const posts = projectPosts(data, board.project).slice(-2).reverse();
  const rows = posts.map((p, i) => ({
    id: "editor-" + i,
    text: "Local copy",
    portalPostId: p.id,
  }));
  connectThreads({ tasks: [{ id: board.project }], messages: rows }, posts);
  assert.equal(rows[0].reply, rows[1].id);
  assert.equal(rows[1].sourceDiscussion, "art:note");
  assert.equal(rows[1].reference.card, "placement");
  assert.equal(cardThreads({ ...data, posts }, board).placement.length, 2);
});

test("the browser adapter returns a board task to its placement and preserves an empty owner", () => {
  const state = createDemo();
  const options = { project: "head", script: "head-script", flow: "b2" };
  const context = () => studioContext(state, "th", options);
  const read = () => browserStudio(context(), "state", options);
  const payload = read();
  const origin = {
    kind: "writer",
    scope: "p/head",
    writerDocument: "b1",
    portalBoard: "b1",
    moodboard: true,
    id: "boardCard/card",
    board: "main",
    folder: "desk/colors",
    card: "card",
    imageId: "img",
    name: "Lighting",
  };
  payload.data.tasks.push({
    id: "boardJob",
    parent: "head",
    title: "Lighting",
    team: "Production",
    status: "In progress",
    owner: "",
    assignees: [],
    origin,
  });
  browserStudio(context(), "state", options, true, payload);
  const job = read().data.tasks.find((t) => t.id === "boardJob");
  assert.equal(job.origin.portalBoard, "b1");
  assert.equal(job.owner, "");
  const task = view(state, "th").tasks.find((t) => t.studioId === job.id);
  assert.deepEqual(task.studioSource.route, [
    "Moodboard",
    "head",
    "b1",
    "card?board=main&folder=desk%2Fcolors",
  ]);
});

test("a tab share returns to the selected folder without creating a card discussion", () => {
  const source = {
    board: "b1",
    title: "Colors",
    route: ["Moodboard", "head", "b1", "?board=planning&folder=desk%2Fcolors"],
  };
  const post = {
    project: "head",
    id: "folderShare",
    studioSource: source,
    text: "Colors",
    links: [{ kind: "Moodboard", id: "b1" }],
  };
  const rows = projectPosts({ posts: [post], people: {} }, "head");
  const m = { id: post.id, text: post.text };
  connectThreads({ messages: [m], tasks: [{ id: "head" }] }, rows);
  assert.equal(m.reference.folder, "desk/colors");
  assert.equal(m.reference.board, "planning");
  assert.equal(m.portalCard, undefined);
  assert.equal(m.sourceDiscussion, undefined);
});
