import test from "node:test";
import assert from "node:assert/strict";
import { createDemo } from "./browser-demo.mjs";
import { apply, view } from "./model.mjs";
import { studioContext, studioDesk, postMessage } from "./studio/records.mjs";
import {
  projectPosts, connectThreads, prepareMessage, cardPost, cardThreads, cardSource,
  threadTopics, threadMatches, canShareDiscussion, feedbackDue,
} from "./module-threads.mjs";
import { messageTitle } from "./message-preview.mjs";

function fixture() {
  const state = createDemo();
  const context = (user = "th") => studioContext(state, user, {
    project: "head", script: "head-script", flow: "b2",
  });
  const read = (user = "th") => {
    const { data } = studioDesk(context(user));
    const posts = projectPosts(view(state, user), "head");
    connectThreads(data, posts);
    return data.messages;
  };
  return { state, context, read };
}

test("a Cutroom item and two selected threads share one post with replies in both directions", () => {
  const { state, context, read } = fixture();
  const item = { kind: "writer", id: "scene/scene-2", anchor: "scene-2", scope: "p/head" };
  const root = { id: "editorRoot", kind: "Message", text: "Check this scene", channel: "Art",
    postChannels: ["Art", "Editorial"], sourceDiscussion: "board:test", reference: item };
  const before = state.posts.length;
  postMessage(context(), root);
  postMessage(context(), root);
  assert.equal(state.posts.length, before + 1);
  const original = state.posts.at(-1);
  assert.equal(original.links[0].scene, "scene-2");
  const reply = prepareMessage({ id: "editorReply", reply: root.id, text: "Scene checked" }, read());
  postMessage(context(), reply);
  assert.equal(state.posts.at(-1).parent, original.id);
  apply(state, "nt", { op: "post", project: "head", parent: original.id, text: "One more change" });
  const rows = read("nt");
  assert.equal(rows.find(m => m.id === reply.id).reply, root.id);
  const incoming = rows.find(m => m.text === "One more change");
  assert.equal(incoming.reply, root.id);
  assert.deepEqual(incoming.postChannels, root.postChannels);
  assert.deepEqual(threadTopics(rows.find(m => m.id === root.id)), ["Art", "Editorial"]);
  assert.equal(threadMatches(original, "Cutroom"), true);
  assert.equal(threadMatches(original, "SceneFlow"), false);
  assert.ok(!view(state, "lk").posts.some(m => m.id === original.id));
});

test("project messages and task replies use the project channel and keep their task", () => {
  const { state, context, read } = fixture();
  apply(state, "nt", { op: "post", project: "head", taskId: "t0", text: "Check task" });
  const original = state.posts.at(-1);
  const rows = read();
  const row = rows.find(m => m.id === original.id);
  assert.equal(row.channel, "Project · " + context().p.name);
  postMessage(context(), prepareMessage({ id: "replyTask", text: "On it", reply: row.id }, rows));
  assert.equal(state.posts.at(-1).taskId, "t0");
  assert.equal(state.posts.at(-1).parent, original.id);
});

test("private replies inherit the pair, stale targets fail and item-only never broadcasts", () => {
  const { state, context, read } = fixture();
  const direct = [studioDesk(context()).data.portal.actor, "Nadia Tariq"];
  postMessage(context(), { id: "dmRoot", text: "Private review", direct });
  const original = state.posts.at(-1);
  const reply = prepareMessage({ id: "dmReply", text: "Noted", reply: "dmRoot" }, read("nt"));
  postMessage(context("nt"), reply);
  assert.equal(state.posts.at(-1).project, "dm:nt:th");
  assert.equal(state.posts.at(-1).parent, original.id);
  assert.ok(!read("aa").some(m => m.id === "dmReply"));
  assert.throws(() => prepareMessage({ reply: "missing" }, read()), /unavailable/i);
  assert.equal(canShareDiscussion([]), false);
  assert.equal(canShareDiscussion(["Item only"]), false);
  assert.equal(canShareDiscussion(["Art"]), true);
  assert.throws(() => prepareMessage({ channel: "Item only", text: "Restricted" }, []), /item/i);
});

test("a project reply links to the existing editor post even when the two IDs differ", () => {
  const { state, context, read } = fixture();
  postMessage(context(), { id: "fromFlow", text: "Frame note", reference: { kind: "flow", id: "selection" } });
  const parent = state.posts.at(-1).id;
  apply(state, "nt", { op: "post", project: "head", parent, text: "Reviewed" });
  const reply = read().find(m => m.text === "Reviewed");
  assert.equal(reply.reply, "fromFlow");
  const posts = projectPosts(view(state, "nt"), "head");
  const { data } = studioDesk(context());
  const stale = posts.filter(p => p.id !== parent);
  connectThreads(data, stale);
  assert.ok(!data.messages.find(m => m.text === "Reviewed").reply);
});

test("a shared Moodboard card keeps one project root, replies and a precise return link", () => {
  const { state } = fixture();
  const board = state.boards.find(b => b.type === "Moodboard" && b.project === "head");
  const root = cardPost(board, "card-a", "Check the palette");
  apply(state, "th", root);
  const original = state.posts.at(-1);
  assert.equal(cardSource(original).card, "card-a");
  assert.equal(cardSource(original).text, "Check the palette");
  assert.equal(messageTitle(original), "Check the palette");
  const posts = () => cardThreads(view(state, "nt"), board);
  apply(state, "nt", { op: "post", project: "head", text: "Warmer", parent: original.id });
  apply(state, "th", cardPost(board, "card-a", "Adjusted", posts()["card-a"][0].id));
  assert.deepEqual(posts()["card-a"].map(m => m.text), ["Check the palette", "Warmer", "Adjusted"]);
  assert.equal(state.posts.at(-1).parent, original.id);
  assert.equal(posts()["card-b"], undefined);
  assert.equal(cardSource({ ...original, links: [] }), null);
  assert.equal(cardSource({ ...original, project: "dm:nt:th" }), null);
  assert.equal(cardSource({ ...original, restricted: true }), null);
  assert.equal(cardSource({ ...original, text: original.text + "/bad" }), null);
  assert.deepEqual(Object.keys(cardThreads(view(state, "lk"), board)), []);
});

test("a SceneFlow message preserves a frame, reply root and time across a refresh", () => {
  const { state, context, read } = fixture();
  const frame = view(state, "th").boards.find(b => b.id === "b2").shots[0];
  const reference = { kind: "flow", clipId: frame.clip, id: frame.clip, at: frame.start, portalBoard: "b2" };
  postMessage(context(), { id: "flow-note", text: "Review the frame", reference, channel: "Animation" });
  const post = state.posts.at(-1);
  const link = post.links.find(l => l.kind === "SceneFlow");
  assert.equal(link.clip, frame.clip);
  assert.equal(link.at, frame.start);
  assert.equal(link.version, frame.version);
  apply(state, "nt", { op: "post", project: "head", text: "Checked", parent: post.id });
  const reply = read().find(m => m.text === "Checked");
  assert.equal(reply.reply, "flow-note");
  assert.deepEqual(threadTopics(reply), ["Animation"]);
});

test("only the author’s published feedback becomes due, with a full hour of delay by default", () => {
  const item = { created: 1000, authorId: "th", status: "pending" };
  assert.equal(feedbackDue(item, "th", "After 1 hour", 3600999), false);
  assert.equal(feedbackDue(item, "th", "After 1 hour", 3601000), true);
  assert.equal(feedbackDue(item, "th", "Immediately", 1000), true);
  assert.equal(feedbackDue(item, "th", "Manually", 7201000), false);
  assert.equal(feedbackDue(item, "nt", "Immediately"), false);
  assert.equal(feedbackDue({ ...item, status: "draft" }, "th", "Immediately"), false);
});

test("an incoming post during refresh preserves older replies without guessing between authors", () => {
  const { state, context } = fixture();
  postMessage(context(), { id: "cut", text: "Check", channel: "Art" });
  const parent = state.posts.at(-1).id;
  apply(state, "nt", { op: "post", project: "head", text: "Done", parent });
  const posts = projectPosts(view(state, "nt"), "head");
  apply(state, "nt", { op: "post", project: "head", text: "Next" });
  const { data } = studioDesk(context());
  assert.equal(connectThreads(data, posts).get(parent).id, "cut");
  assert.equal(data.messages.find(m => m.text === "Done").reply, "cut");
  posts.find(p => p.id === parent).by = "Someone else";
  assert.equal(connectThreads(studioDesk(context()).data, posts).has(parent), false);
});
