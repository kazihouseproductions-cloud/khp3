import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
import { createDemo, demoRequest } from "./browser-demo.mjs";
import {
  cardPost,
  cardSource,
  cardSelection,
  cardMessageRoute,
  connectThreads,
  projectPosts,
  visibleJobs,
} from "./module-threads.mjs";
import { studioTeams, splitRoutes, teamPost } from "./studio/team-routes.mjs";
import { moodParams } from "./studio/mood-file.mjs";
import { studioParams } from "./studio/routes.mjs";
import { taskStatus } from "./task-status.mjs";

// Match demo-client's discard-on-failure transaction without starting a server.
function fixture() {
  let state = createDemo();
  const request = async (
    path,
    payload,
    status = 200,
    key = crypto.randomUUID(),
  ) => {
    const next = structuredClone(state);
    const res = demoRequest(
      next,
      path,
      payload && {
        method: path.startsWith("/studio-api/state") ? "PUT" : "POST",
        headers: {
          "X-Portal-Action": encodeURIComponent(
            JSON.stringify({
              request: key,
              rev: state.contentRev || 1,
            }),
          ),
        },
        body: JSON.stringify(payload),
      },
    );
    const result = await res.json();
    assert.equal(res.status, status, path + " " + (result.error || ""));
    if (res.ok) state = next;
    return result;
  };
  const path = (api, project = "head", as = "th") =>
    "/studio-api/" +
    api +
    "?project=" +
    project +
    "&as=" +
    as +
    (project === "head" ? "&flow=b2&script=head-script" : "");
  return {
    desk: (payload, status, project, as) =>
      request(path("state", project, as), payload, status),
    message: (input, status, as) =>
      request(path("message", "head", as), input, status),
    portal: (input, status, key, as = "th") =>
      request("/api?as=" + as, input, status, key),
  };
}

const work = (props = {}) => ({
  id: "fromStudio",
  parent: "head",
  title: "New scene work",
  owner: "",
  status: "In progress",
  supervisor: "Arif Ahmed",
  assignees: [],
  origin: {
    kind: "writer",
    id: "scene/scene-1",
    anchor: "scene-1",
    writerDocument: "head-script",
  },
  ...props,
});
const task = (d, key = "fromStudio") => d.tasks.find((t) => t.studioId === key);
const row = (s, key = "fromStudio") => s.data.tasks.find((t) => t.id === key);

test("Studio → Portal → Studio retains unassigned, supervisor, co-assignees and edit history", async () => {
  const { desk, portal } = fixture();
  const before = await desk();
  before.data.tasks.push(work());
  const saved = await desk(before);
  const next = await desk();
  assert.equal(saved.revision, next.revision);
  assert.equal(row(next).owner, "");
  assert.equal(row(next).supervisor, "Arif Ahmed");
  const job = task(await portal());
  assert.equal(job.owner, "");
  assert.equal(job.studioSupervisor, "aa");
  assert.equal((await portal()).taskReferences[job.id][0].scene, "scene-1");
  await desk(next);
  assert.equal(task(await portal()).history.length, 1);
  const edited = await desk();
  row(edited).title = "Unassigned after an edit";
  await desk(edited);
  assert.equal(task(await portal()).owner, "");
  assert.equal(task(await portal()).history[0].text, "Updated details");
  const assigned = await desk();
  Object.assign(row(assigned), {
    owner: "Nadia Tariq",
    assignees: ["Nadia Tariq", "Samiul Islam"],
  });
  await desk(assigned);
  assert.deepEqual(row(await desk()).assignees, [
    "Nadia Tariq",
    "Samiul Islam",
  ]);
  const asCoOwner = await portal(undefined, 200, undefined, "si");
  assert.equal(
    visibleJobs(asCoOwner, "2026-12-30").find((t) => t.job === "fromStudio")
      .mine,
    true,
  );
  const current = task(asCoOwner);
  const edit = {
    ...current,
    op: "task",
    task: current.id,
    owner: "",
    studioAssignees: [],
    studioSupervisor: "th",
    title: "Keep me unassigned",
  };
  await portal(edit, 403, undefined, "si");
  await portal(edit);
  assert.equal(row(await desk()).owner, "");
  assert.equal(row(await desk()).supervisor, "Tariq Hasan");
  await desk(before, 409);
});

test("A lost editor acknowledgement and double-click reuse one delivery ID", async () => {
  const source = readFileSync(
    new URL("./studio/source/src/suite.js", import.meta.url),
    "utf8",
  );
  const code = source.slice(
    source.indexOf("let dockAttempt"),
    source.indexOf("async function qMore("),
  );
  const ids = [];
  const send = runInNewContext(code + "\ndeliverDock", {
    deliver: async (m) => {
      ids.push(m.id);
      if (ids.length === 1) throw Error("Lost response");
    },
  });
  const first = { id: "first", text: "Send once", task: "here" };
  const attempt = send(first);
  assert.equal(send({ ...first, id: "double" }), attempt);
  assert.throws(
    () => send({ ...first, task: "elsewhere" }),
    /previous message/,
  );
  await assert.rejects(attempt, /Lost response/);
  await send({ ...first, id: "retry", time: "later" });
  await send({ ...first, id: "intentional" });
  assert.deepEqual(ids, ["first", "first", "intentional"]);
});

test("Submitted without a matching phase survives readback until an explicit Portal move", async () => {
  const { desk, portal } = fixture();
  const s = await desk(undefined, 200, "prop");
  s.data.tasks.push(
    work({ parent: "prop", status: "Submitted", origin: undefined }),
  );
  await desk(s, 200, "prop");
  const t = task(await portal());
  assert.equal(t.review, "");
  assert.equal(taskStatus(t, "Completed", ""), "In review");
  assert.equal(row(await desk(undefined, 200, "prop")).status, "Submitted");
  await portal({
    op: "move",
    task: t.id,
    project: "prop",
    phase: "In progress",
  });
  assert.equal(row(await desk(undefined, 200, "prop")).status, "In progress");
});

test("Done feedback, a shot group and a missing source retain separate identities without approving a delivery", async () => {
  const { desk, portal } = fixture();
  const s = await desk();
  const origin = {
    kind: "flow",
    portalBoard: "b2",
    id: "review-hold",
    clipId: "clip1",
    status: "done",
    time: 2.1667,
  };
  s.data.tasks.push(
    work({ origin, status: "Submitted" }),
    work({
      id: "group",
      origin: { kind: "flow", id: "group/Shot/clip1", link: "clip1" },
    }),
  );
  await desk(s);
  const d = await portal();
  const t = task(d);
  assert.equal(t.phase, "Submitted");
  assert.equal(d.taskReferences[t.id][0].feedback, "review-hold");
  const board = d.boards.find((b) => b.id === "b2");
  for (const [key, expected] of [
    ["group", "clip1"],
    ["fromStudio", "review-hold"],
  ]) {
    const [page, , id, sub] = task(d, key).studioSource.route;
    assert.equal(id, board.id);
    assert.equal(studioParams({ page, board, sub }).get("source"), expected);
  }
  const next = await desk();
  assert.equal(row(next).status, "Submitted");
  row(next).origin.unavailable = true;
  await desk(next);
  assert.equal(task(await portal()).studioSource.unavailable, true);
  const attempt = await desk();
  row(attempt).status = "Approved";
  await desk(attempt, 409);
  assert.equal(task(await portal()).review, "");
  const review = await desk();
  row(review, "t3").status = "Complete";
  await desk(review, 409);
});

test("Reject stale tasks, reply aliases, mixed audiences, draft and item-only writes without fallback", async () => {
  const { desk, portal, message } = fixture();
  const count = (await portal()).posts.length;
  for (const bad of [
    { task: "notHere" },
    { parent: "notHere" },
    { replyTo: "notHere" },
    { reply: "notHere" },
    { channel: "Item only" },
    { postChannels: [] },
    { channel: "Team · Old [unknown]" },
    { reference: { status: "draft" } },
  ])
    await message({ id: "bad", text: "do not send", ...bad }, 400);
  const snapshot = await desk();
  snapshot.data.messages.push({ id: "bad", task: "unknown", text: "discard" });
  await desk(snapshot, 400);
  assert.equal((await portal()).posts.length, count);
  const input = { id: "root1", task: "t0", text: "Ready" };
  const posted = await message(input);
  const root = posted.data.messages.find((m) => m.id === input.id);
  await message({ ...input, time: "later" });
  await message({ ...input, text: "Changed" }, 409);
  await message({ ...input }, 409, "nt");
  await message(
    { id: "wrongTask", text: "No", task: "t1", parent: "root1" },
    400,
  );
  await message(
    {
      id: "wrongAudience",
      direct: ["Tariq Hasan", "Nadia Tariq"],
      text: "No",
      reply: "root1",
    },
    400,
  );
  await message({ id: "reply1", reply: root.portalPostId, text: "Replied" });
  const d = await portal();
  assert.equal(d.posts.length, count + 2);
  assert.equal(d.posts.at(-1).parent, root.portalPostId);
  assert.equal(d.posts.at(-1).taskId, "t0");
  const data = (await desk()).data;
  const map = connectThreads(data, projectPosts(d, "head").reverse());
  assert.equal(map.get(d.posts.at(-1).id).reply, "root1");
});

test("A DM reply stays private and a missing target never creates a public post", async () => {
  const { portal, message } = fixture();
  await message({
    id: "private",
    text: "Private review",
    direct: ["Tariq Hasan", "Nadia Tariq"],
  });
  await message(
    { id: "answer", text: "Acknowledged", reply: "private" },
    200,
    "nt",
  );
  await message(
    { id: "other", text: "Do not publish", reply: "private" },
    400,
    "aa",
  );
  const d = await portal();
  assert.equal(d.posts.at(-1).project, "dm:nt:th");
  assert.ok(
    !(await portal(undefined, 200, undefined, "aa")).posts.some(
      (p) => p.text === "Acknowledged",
    ),
  );
});

test("Team posts and replies are scoped to eligible members and stay outside the shared project desk", async () => {
  const { portal, desk } = fixture();
  const snapshot = await portal();
  const teams = studioTeams(snapshot, "head");
  const animation = teams.find((t) => t.id === "Animation");
  const paint = teams.find((t) => t.id === "Paint");
  assert.throws(() => splitRoutes([paint.channel], teams), /unavailable/);
  const { topics, recipients } = splitRoutes(
    [animation.channel, animation.channel, "Animation"],
    teams,
  );
  assert.deepEqual(topics, ["Animation"]);
  assert.equal(recipients.length, 1);
  const msg = {
    text: "Private team delivery",
    task: "t0",
    sourceDiscussion: "topic",
    reference: {
      kind: "writer",
      portalBoard: "head-script",
      anchor: "scene-1",
    },
  };
  const action = teamPost(snapshot, "head", animation, msg, []);
  const d = await portal(action, 200, "studioTeam");
  const post = d.posts.at(-1);
  assert.equal(post.project, "team:Animation");
  assert.equal(post.links[0].id, "t0");
  assert.equal(post.links[1].scene, "scene-1");
  assert.equal(
    (await portal(action, 200, "studioTeam")).posts.length,
    d.posts.length,
  );
  await portal({ ...action, text: "Changed" }, 409, "studioTeam");
  const reply = await portal(
    {
      op: "post",
      project: post.project,
      parent: post.id,
      text: "Team response",
    },
    200,
    undefined,
    "nt",
  );
  const rows = studioTeams(reply, "head").find(
    (t) => t.id === "Animation",
  ).posts;
  assert.equal(rows.at(-1).sourceDiscussion, "topic");
  assert.deepEqual(rows.at(-1).tasks, ["t0"]);
  assert.equal(post.studioSource.route[0], "Cutroom");
  assert.ok(
    !(await portal(undefined, 200, undefined, "rm")).posts.some(
      (p) => p.id === post.id,
    ),
  );
  assert.ok(
    !(await desk()).data.messages.some(
      (m) => m.text === msg.text || m.text === "Team response",
    ),
  );
});

test("Project Moodboard tasks and messages retain the exact board, tab, folder and card", async () => {
  const { portal, desk } = fixture();
  const d = await portal();
  const board = d.boards.find((b) => b.id === "b1");
  const selection = {
    board: "alternate",
    folder: "folder7",
    boardMode: "freeform",
  };
  const action = cardPost(
    board,
    "card2",
    "Check this",
    undefined,
    "dialog7",
    selection,
  );
  const post = (await portal(action)).posts.at(-1);
  assert.equal(cardSource(post).discussion, "dialog7");
  const route = cardMessageRoute("head", cardSource(post));
  const target = moodParams(
    board,
    "th",
    decodeURI(route.join("/")).split("/")[3],
  );
  assert.equal(target.get("card"), "card2");
  assert.equal(target.get("discussion"), "dialog7");
  assert.equal(
    moodParams(board, "th", encodeURIComponent(route[3])).get("folder"),
    "folder7",
  );
  assert.equal(target.get("board"), "alternate");
  const s = await desk();
  s.data.tasks.push(
    work({
      origin: {
        ...selection,
        kind: "writer",
        writerDocument: "b1",
        card: "card2",
        id: "boardCard/card2",
        moodboard: true,
      },
    }),
  );
  await desk(s);
  const next = await portal();
  const job = task(next);
  assert.equal(row(await desk()).origin.portalBoard, "b1");
  assert.equal(next.taskReferences[job.id][0].kind, "Moodboard");
  assert.equal(job.studioSource.route[3], cardSelection(cardSource(post)));
  await portal(
    { ...action, studioCard: { ...action.studioCard, project: "other" } },
    400,
  );
  const shared = await portal({
    op: "post",
    project: "head",
    text: "Share folder",
    links: [{ kind: "Moodboard", id: board.id }],
    studioReference: {
      ...selection,
      kind: "writer",
      portalBoard: board.id,
      moodboard: true,
    },
  });
  const folder = shared.posts.at(-1);
  assert.equal(cardSource(folder), null);
  assert.equal(
    moodParams(board, "th", folder.studioSource.route[3]).get("folder"),
    "folder7",
  );
});

test("An empty posting list is distinct from defaults and incoming routes never publish", async () => {
  const { desk, portal } = fixture();
  const d = await portal();
  const before = await desk();
  const animation = studioTeams(d, "head").find((t) => t.id === "Animation");
  before.data.channelSettings = {
    "channel/lighting": { label: "Lighting", owner: "Tariq Hasan" },
  };
  Object.assign(row(before, "t0"), {
    postChannels: [],
    receiveChannels: [animation.channel, "channel/lighting"],
  });
  await desk(before);
  const next = await desk();
  assert.deepEqual(row(next, "t0").postChannels, []);
  assert.deepEqual(row(next, "t0").receiveChannels, [
    animation.channel,
    "channel/lighting",
  ]);
  assert.equal(row(next, "t1").postChannels, undefined);
  assert.equal(next.data.channelSettings["channel/lighting"].label, "Lighting");
  assert.equal((await portal()).posts.length, d.posts.length);
});

test("Renaming the project relabels scoped topics and cannot merge unrelated projects", () => {
  const data = {
    tasks: [{ id: "p", title: "New" }],
    messages: [
      {
        id: "same",
        channel: "Project · Old",
        postChannels: ["Project · Old", "Art"],
        by: "Nadia",
        text: "one",
        time: new Date(1).toISOString(),
      },
    ],
  };
  const map = connectThreads(data, [
    { id: "same", project: "other", text: "one", by: "Nadia", at: 1 },
  ]);
  assert.equal(map.size, 0);
  assert.equal(data.messages[0].channel, "Project · New");
  assert.deepEqual(data.messages[0].postChannels, ["Project · New", "Art"]);
});

test("A desk snapshot cannot replace an accepted post or silently publish a missing parent", async () => {
  const { desk, message, portal } = fixture();
  const posted = await message({ id: "original", text: "Keep this text" });
  const count = (await portal()).posts.length;
  posted.data.messages.find((p) => p.id === "original").text = "New text";
  await desk(posted, 409);
  const s = await desk();
  s.data.messages.push({ id: "child", text: "Stale", parent: "missing" });
  await desk(s, 400);
  const d = await portal();
  assert.equal(d.posts.length, count);
  assert.equal(d.posts.at(-1).text, "Keep this text");
});
