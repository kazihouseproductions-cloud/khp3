import { test } from "node:test";
import assert from "node:assert/strict";
import { createDemo, demoRequest } from "./browser-demo.mjs";
import { demoAI } from "./ai-demo.mjs";
import * as Y from "yjs";
import { imageInputs, linkNote } from "./studio/ai-image.mjs";
import { readMood } from "./studio/mood-file.mjs";
import { accessKey, capabilities, source, imagePolicy } from "./ai-model.mjs";

function fixture() {
  const state = createDemo();
  const api = async (route, body, user = "th") => {
    const r = demoAI(state, new URL("https://demo.invalid/ai/" + route), {
      headers: { "X-Demo-User": user },
      ...(body && { method: "POST", body: JSON.stringify(body) }),
    });
    return { status: r.status, ...(await r.json()) };
  };
  const turn = (details, user) =>
    api(
      "turns",
      { project: "head", requestId: crypto.randomUUID(), ...details },
      user,
    );
  const confirm = (v, user) =>
    api(
      "proposals/" + v.proposal.id + "/decision",
      { requestId: v.proposal.requestId, decision: "confirm" },
      user,
    );
  return {
    state,
    api,
    turn,
    confirm,
    read: () => demoRequest(state, "/api").json(),
  };
}
const create = {
  intent: "create",
  title: "Final lighting",
  phase: "Blocking",
  priority: "High",
  owner: "nt",
};
test("AI is opt in. Resolve exact sources against the current project and pinned version", async () => {
  const d = await fixture().read();
  assert.equal(capabilities({ ...d, browserDemo: false }).ask, false);
  assert.ok(source(d, "head", { kind: "task", project: "head", id: "t0" }));
  assert.ok(!source(d, "head", { kind: "task", project: "head", id: "t5" }));
  assert.ok(!source(d, "head", { kind: "task", project: "paint", id: "t5" }));
  assert.ok(
    !source(d, "head", {
      kind: "file",
      project: "head",
      id: "sheet",
      version: 90,
    }),
  );
  assert.ok(
    !source(d, "head", {
      kind: "url",
      project: "head",
      id: "https://example.org",
    }),
  );
  assert.ok(imagePolicy(d, "head", "b1"));
  assert.ok(!imagePolicy(d, "paint", "b1"));
  d.projects.find((p) => p.id === "head").moduleFlags.writer = false;
  assert.ok(!imagePolicy(d, "head", "b1"));
});
test("question stays scoped, specific and private", async () => {
  const { turn, state } = fixture();
  const answer = await turn({
    question: "Who owns this?",
    selection: { kind: "task", project: "head", id: "t0" },
  });
  assert.match(answer.answer, /Nadia/);
  assert.deepEqual(
    answer.sources.map((s) => s.id),
    ["t0"],
  );
  assert.equal(
    (
      await turn({
        question: "deadline",
        selection: { kind: "task", project: "paint", id: "t5" },
      })
    ).status,
    403,
  );
  assert.equal(
    (await turn({ question: "Nonexistent frobnicator" })).status,
    200,
  );
  assert.ok(!JSON.stringify(state).includes("frobnicator"));
});
test("preview and cancel never write. Only the same actor can confirm, with one recoverable receipt", async () => {
  const { turn, state, api, confirm } = fixture(),
    n = state.tasks.length;
  const a = await turn(create);
  assert.equal(state.tasks.length, n);
  await api("proposals/" + a.proposal.id + "/decision", {
    decision: "cancel",
    requestId: a.proposal.requestId,
  });
  assert.notEqual((await confirm(a)).status, 200);
  const b = await turn({
    ...create,
    selection: { kind: "task", id: "t0", project: "head" },
  });
  assert.notEqual((await confirm(b, "nt")).status, 200);
  const { receipt } = await confirm(b);
  assert.ok(receipt.task);
  assert.equal(state.tasks[0].demoSourceTask, "t0");
  assert.deepEqual((await confirm(b)).receipt, receipt);
  assert.deepEqual(
    (await api("receipts/" + b.proposal.requestId)).receipt,
    receipt,
  );
  assert.equal(state.tasks.length, n + 1);
});
test("assignment checks the latest revision, preserves task links and rejects unauthorized actors", async () => {
  const { turn, confirm, state } = fixture(),
    t = state.tasks.find((t) => t.id === "t0");
  const body = { intent: "assign", task: "t0", owner: "si" };
  assert.equal((await turn(body, "nt")).status, 403);
  const a = await turn(body);
  t.title = "Changed";
  state.contentRev++;
  assert.equal((await confirm(a)).status, 409);
  assert.equal(t.owner, "nt");
  const before = structuredClone(t);
  assert.ok((await confirm(await turn(body))).receipt);
  const after = state.tasks.find((t) => t.id === "t0");
  assert.equal(after.owner, "si");
  for (const key of ["file", "version", "checks", "phase", "due"])
    assert.deepEqual(after[key], before[key]);
});
test("shared decisions need a lead and an accessible source, support changes and forgetting", async () => {
  const { turn, api, confirm } = fixture();
  const payload = {
    intent: "memory",
    audience: "project",
    text: "Use warm tones",
    selection: { kind: "task", project: "head", id: "t0" },
  };
  assert.equal((await turn(payload, "nt")).status, 403);
  assert.equal((await turn({ ...payload, selection: undefined })).status, 400);
  const list = async () =>
    (await api("memories?project=head", undefined, "nt")).entries;
  const a = await turn(payload);
  assert.equal((await list()).length, 0);
  await confirm(a);
  const [entry] = await list();
  assert.equal(entry.text, payload.text);
  await confirm(
    await turn({ ...payload, text: "Use cool tones", entry: entry.id }),
  );
  assert.equal((await list())[0].text, "Use cool tones");
  await confirm(await turn({ ...payload, intent: "forget", entry: entry.id }));
  assert.deepEqual(await list(), []);
});

function board() {
  const doc = new Y.Doc();
  const add = (id, kind, text) => {
    const row = new Y.Map();
    row.set("kind", kind);
    row.set("folder", "");
    row.set("text", new Y.Text(text));
    doc.getMap("projectMoodPlacements").set(id, row);
    return row;
  };
  const generator = add("g", "generator", ""),
    a = add("a", "note", "Bright sky"),
    b = add("b", "note", "Quiet lake");
  add("c", "note", "Private draft");
  return { doc, generator, a, b, preview: () => imageInputs(doc, "g") };
}
test("only incoming notes in this board and explicit text ranges contribute, in reviewed order", () => {
  const { doc, generator, a, b, preview } = board();
  assert.ok(preview().error);
  doc.getMap("moodConnections").set("out", { from: "g", to: "c" });
  linkNote(doc, "g", "a");
  linkNote(doc, "g", "b");
  assert.equal(preview().prompt, "Bright sky\n\nQuiet lake");
  generator.set("inputOrder", ["b", "a"]);
  assert.equal(preview().prompt, "Quiet lake\n\nBright sky");
  b.set("folder", "elsewhere");
  assert.ok(preview().error);
  b.set("folder", "");
  a.set("mergedComments", true);
  assert.ok(preview().error);
  generator.set("excerpts", {
    a: { from: 0, to: 6, stamp: preview().notes[1].stamp },
  });
  assert.equal(preview().prompt, "Quiet lake\n\nBright");
  a.get("text").insert(0, "New");
  assert.ok(preview().error);
});
test("saved image job rejects changes, is idempotent and only issues version references", async () => {
  const { state, api } = fixture();
  const { doc, preview, generator } = board();
  linkNote(doc, "g", "a");
  const requestId = crypto.randomUUID();
  generator.set("imageJob", requestId);
  state.documents.b1 = {
    revision: 2,
    writer: {
      update: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"),
    },
  };
  const payload = {
    board: "b1",
    project: "head",
    node: "g",
    revision: 2,
    requestId,
    preview: preview().stamp,
  };
  const before = state.files.length;
  assert.equal(
    (await api("image-jobs", { ...payload, preview: "old" })).status,
    409,
  );
  assert.equal(state.files.length, before);
  const job = await api("image-jobs", payload);
  assert.equal(job.phase, "Queued");
  assert.equal((await api("image-jobs", payload)).id, job.id);
  assert.equal(state.files.length, before + 1);
  assert.equal(
    (await api("image-jobs/" + job.id, undefined, "nt")).status,
    403,
  );
  state.aiJobs[job.id].created -= 10000;
  const r = await api("image-jobs/" + job.id);
  assert.equal(r.phase, "Ready");
  assert.deepEqual(r.result, { file: state.files[0].id, version: 1 });
  assert.ok(!JSON.stringify(state.aiJobs).includes("Bright sky"));
});

test("Cutroom image jobs use the selected saved script and recheck its revision", async () => {
  const { state, api, read } = fixture();
  const script = state.boards.find((b) => b.id === "head-script");
  const { doc, preview, generator } = board();
  const requestId = crypto.randomUUID();
  linkNote(doc, "g", "a");
  generator.set("imageJob", requestId);
  const writer = {
    update: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"),
  };
  const payload = {
    project: script.project,
    board: script.id,
    node: "g",
    requestId,
    revision: script.revision,
    preview: preview().stamp,
  };
  const d = await read();
  const project = d.projects.find((p) => p.id === script.project);
  const policy = () => imagePolicy(d, project.id, script.id);
  assert.equal(policy()?.board, script.id);
  assert.equal(imagePolicy(d, project.id, "b2"), null);
  project.moduleRights.tabs = ["writer/write"];
  assert.equal(policy(), null);
  project.moduleRights.tabs = ["writer/mood"];
  project.moduleRights.writer = "View";
  assert.equal(policy(), null);
  project.moduleRights.writer = "Edit";
  d.deployed = true;
  assert.equal(policy(), null);

  // An identical node on a separate board cannot authorize this script's job.
  state.documents.b1 = { writer, revision: script.revision };
  const before = state.files.length;
  assert.equal((await api("image-jobs", payload)).status, 409);
  (state.studio ??= {}).scripts = { [script.id]: writer };
  script.revision++;
  assert.equal((await api("image-jobs", payload)).status, 409);
  assert.equal(state.files.length, before);
  payload.revision = script.revision;
  const job = await api("image-jobs", payload);
  assert.equal(job.phase, "Queued");
  assert.equal((await api("image-jobs", payload)).id, job.id);
  assert.equal(
    (await api("image-jobs", { ...payload, board: "b1" })).status,
    409,
  );
  assert.equal(state.files.length, before + 1);
  assert.equal(state.aiJobs[job.id].board, script.id);
});

test("revocation invalidates session context, citations, pending actions and saved decisions", async () => {
  const { read, state, turn, confirm, api } = fixture();
  const earlier = await read();
  const preview = await turn(create);
  const decision = {
    intent: "memory",
    audience: "project",
    text: "Approved",
    selection: { kind: "task", id: "t0", project: "head" },
  };
  await confirm(await turn(decision));
  state.tasks = state.tasks.filter((t) => t.id !== "t0");
  assert.deepEqual((await api("memories?project=head")).entries, []);
  state.projects = state.projects.filter((p) => p.id !== "head");
  const later = await read();
  assert.notEqual(accessKey(earlier), accessKey(later));
  assert.ok(!source(later, "head", decision.selection));
  assert.notEqual((await confirm(preview)).status, 200);
  assert.notEqual((await api("memories?project=head")).status, 200);
});
test("the demo keeps personal preferences out of the workspace model and other profiles", async () => {
  const { api, state, turn, confirm } = fixture();
  const text = "Show my overdue work first";
  const draft = await turn({
    intent: "memory",
    text,
    audience: "personal",
    project: "",
  });
  await confirm(draft);
  const list = async (user) => (await api("memories", undefined, user)).entries;
  const [entry] = await list("th");
  assert.equal(entry.text, text);
  assert.ok(!JSON.stringify(state).includes(text));
  assert.equal((await list("nt")).length, 0);
  await confirm(await turn({ intent: "forget", entry: entry.id, project: "" }));
  assert.equal((await list("th")).length, 0);
});
test("external image permits require every grant, including the audience and budget", async () => {
  const d = await fixture().read();
  d.browserDemo = false;
  const permit = {
    edit: true,
    createFile: true,
    external: true,
    budget: true,
    allowedAudience: true,
    estimate: "Example",
    audience: "Project members",
  };
  d.ai = { version: 1, projects: { head: { images: { b1: permit } } } };
  assert.equal(capabilities(d).ask, false);
  assert.ok(imagePolicy(d, "head", "b1"));
  for (const key of [
    "edit",
    "createFile",
    "external",
    "budget",
    "allowedAudience",
  ]) {
    permit[key] = false;
    assert.ok(!imagePolicy(d, "head", "b1"));
    permit[key] = true;
  }
  d.projects.find((p) => p.id === "head").moduleRights.writer = "View";
  assert.ok(!imagePolicy(d, "head", "b1"));
});
test("old saved Writer imports require a selection before including merged notes", () => {
  const { doc } = board();
  linkNote(doc, "g", "a");
  const writer = {
    update: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"),
  };
  const record = {
    board: { name: "Import" },
    doc: {
      writer,
      present: {
        items: [{ id: "a", messages: [{ text: "unrelated reply" }] }],
      },
    },
  };
  const migrated = readMood(record, []);
  const y = new Y.Doc();
  Y.applyUpdate(y, Buffer.from(migrated.update, "base64"));
  assert.match(imageInputs(y, "g").error, /Select the words/);
  assert.equal(imageInputs(y, "g").prompt, "");
  assert.equal(writer.update, record.doc.writer.update);
});
test("separate scope checks for matching shots, files and message previews do not change unread IDs", async () => {
  const { read } = fixture();
  const d = await read();
  const before = d.read.slice();
  const post = d.posts.find((m) => m.project === "stage" && m.text && !m.task);
  const message = { kind: "message", id: post.id, project: post.project };
  assert.equal(source(d, "stage", message).preview, post.text);
  assert.deepEqual(d.read, before);
  post.private = true;
  assert.ok(!source(d, "stage", message));
  const shot = { kind: "shot", project: "head", id: "b2", clip: "clip1" };
  assert.equal(source(d, "head", shot).route[3], "0");
  assert.ok(!source(d, "paint", shot));
  assert.ok(!source(d, "head", { ...shot, clip: "other" }));
  const p = d.projects.find((p) => p.id === "head");
  p.moduleRights.flow = "Off";
  assert.ok(!source(d, "head", shot));
});
