import { test } from "node:test";
import assert from "node:assert/strict";
import { createDemo, demoRequest } from "./browser-demo.mjs";
import { cardPost } from "./module-threads.mjs";
import { recordChanges, responsible, workspaceView } from "./qboard-model.mjs";
import { assignmentChanges, personalPackage } from "./qboard-exchange.mjs";
import { assignedTo, studioAssignments } from "./task-views.mjs";
import {
  draftTaskFields,
  messageTaskDraft,
  messageTaskFields,
  messageTaskKey,
  messageWork,
  projectMessageWork,
  sourceMessage,
} from "./message-task.mjs";

const project = { id: "p", participants: ["a", "b", "lead"], phases: ["Open"] };
const parent = { id: "t", project: "p", owner: "a", title: "Edit" };
const root = { id: "m", project: "p", text: "Root", taskId: "t" };
const reply = {
  id: "r/123",
  project: "p",
  text: "  Edit the cut  ",
  parent: "m",
};
const fixture = {
  user: "a",
  rights: [],
  projects: [project],
  tasks: [parent],
  posts: [root, reply],
  teams: [{ id: "art", participants: ["a", "b"] }],
};

test("create from a reply preserves the exact post, root task and trimmed selection", () => {
  const changes = messageTaskDraft(fixture, reply.id, " the cut ", "attempt");
  const db = recordChanges({}, fixture, changes, "task from message");
  const local = workspaceView(structuredClone(db), fixture);
  const [{ draft }] = messageWork(fixture, local, reply);
  assert.equal(draft.title, "the cut");
  assert.equal(draft.project, "p");
  assert.equal(draft.id, messageTaskKey(reply.id, "attempt"));
  assert.equal(sourceMessage(fixture, local, draft.id, "p"), reply);
  assert.equal(sourceMessage(fixture, local, draft.id, "other"), undefined);
  assert.equal(draftTaskFields(fixture, local, draft).parentTask, parent.id);
  assert.equal(draftTaskFields(fixture, local, draft).sourcePost, reply.id);
  assert.deepEqual(messageWork(fixture, local, root), []);
  assert.deepEqual(
    messageTaskDraft(fixture, reply.id, "the cut", "attempt"),
    changes,
  );
  assert.notDeepEqual(messageTaskDraft(fixture, reply.id, "the cut"), changes);
  const task = { ...parent, id: "new", requestKey: draft.id, phase: "Done" };
  const next = { ...fixture, tasks: [parent, task] };
  assert.deepEqual(messageWork(next, local, reply), [{ task }]);
  const after = recordChanges(
    db,
    next,
    assignmentChanges(next, draft, task),
    "assigned",
  );
  assert.deepEqual(messageWork(next, workspaceView(after, next), reply), [
    { task },
  ]);
  assert.deepEqual(messageWork(next, {}, reply), [{ task }]);
});

test("direct and team conversions stay creator-only and cannot leak the post on assignment", () => {
  for (const room of ["dm:a:b", "team:art"]) {
    const post = { id: "private-note", text: "Private text", project: room };
    const d = { ...fixture, posts: [post] };
    assert.equal(messageTaskFields(d, post.id), null);
    const db = recordChanges(
      {},
      d,
      messageTaskDraft(d, post.id),
      "task from message",
    );
    const local = workspaceView(db, d);
    const [{ draft }] = messageWork(d, local, post);
    assert.equal(draft.title, post.text);
    assert.equal(draft.project, undefined);
    assert.equal(sourceMessage(d, local, draft.id), post);
    assert.doesNotMatch(
      JSON.stringify(personalPackage(d, local)),
      /private-note|Private text/i,
    );
    const fields = draftTaskFields(d, local, draft);
    assert.equal(fields.title, "");
    assert.equal(fields.description, "");
    assert.doesNotMatch(
      JSON.stringify(fields),
      /private-note|Private text|dm:a:b|team:art/,
    );
    const task = { ...parent, id: "assigned", requestKey: draft.id };
    const promoted = { ...d, tasks: [task] };
    const db2 = recordChanges(
      db,
      promoted,
      assignmentChanges(promoted, draft, task),
      "assigned",
    );
    assert.deepEqual(
      messageWork(promoted, workspaceView(db2, promoted), post),
      [{ task }],
    );
    for (const user of ["b", "lead"]) {
      const other = { ...promoted, user, rights: ["manage"] };
      const before = workspaceView(db, other);
      assert.equal(before.drafts, undefined);
      assert.equal(before.messageSources, undefined);
      assert.deepEqual(messageWork(other, workspaceView(db2, other), post), []);
    }
    assert.equal(messageTaskDraft({ ...d, user: "lead" }, post.id), null);
    assert.equal(
      sourceMessage({ ...d, posts: [] }, local, draft.id),
      undefined,
    );
    const revoked = workspaceView(db, { ...d, posts: [] });
    assert.equal(revoked.drafts?.[draft.id], undefined);
    assert.equal(revoked.messageSources?.[draft.id], undefined);
    assert.equal(sourceMessage(d, {}, messageTaskKey(post.id), "p"), undefined);
    assert.deepEqual(messageWork(d, local, { ...post, project: "p" }), []);
    const malformed = { ...d, posts: [{ ...post, project: "dm:a:b:lead" }] };
    assert.equal(messageTaskDraft(malformed, post.id), null);
  }
});

test("unavailable sources fail closed, stale parents are never silently retargeted", () => {
  for (const posts of [
    [],
    [reply],
    [root, { ...reply, restricted: true }],
    [{ ...root, restricted: true }, reply],
    [{ ...root, project: "q" }, reply],
  ]) {
    const d = { ...fixture, posts };
    assert.equal(messageTaskDraft(d, reply.id), null);
    assert.equal(messageTaskFields(d, reply.id), null);
    assert.equal(
      sourceMessage(d, {}, messageTaskKey(reply.id), "p"),
      undefined,
    );
  }
  assert.equal(messageTaskDraft({ ...fixture, user: "other" }, root.id), null);
  const foreign = { ...fixture, tasks: [{ ...parent, project: "other" }] };
  assert.equal(messageTaskFields(foreign, reply.id).parentTask, undefined);
});

test("the editor receives only project task labels and the promoted draft disappears", () => {
  const dm = { id: "dm", text: "Private request", project: "dm:a:b" };
  const d = { ...fixture, posts: [...fixture.posts, dm] };
  const db = recordChanges(
    {},
    d,
    [
      ...messageTaskDraft(d, reply.id, "the cut"),
      ...messageTaskDraft(d, dm.id),
    ],
    "task from message",
  );
  const local = workspaceView(db, d);
  const [taskDraft] = Object.values(local.drafts);
  assert.deepEqual(projectMessageWork(d, local, "p"), [
    {
      post: reply.id,
      id: taskDraft.id,
      title: "the cut",
      draft: true,
      phase: "",
    },
  ]);
  assert.deepEqual(projectMessageWork(d, local, "dm:a:b"), []);
  assert.deepEqual(projectMessageWork(d, local, "other"), []);
  const task = {
    ...parent,
    id: "new",
    requestKey: taskDraft.id,
    phase: "Open",
  };
  const next = { ...d, tasks: [...d.tasks, task] };
  assert.deepEqual(projectMessageWork(next, local, "p"), [
    {
      post: reply.id,
      id: "new",
      title: parent.title,
      draft: false,
      phase: "Open",
    },
  ]);
});

test("titles use visible message text only and preserve up to 160 Unicode characters", () => {
  const post = {
    id: "card",
    ...cardPost({ id: "b", project: "p" }, "c", "Change mood"),
  };
  const d = {
    ...fixture,
    posts: [post, { ...root, text: " 🎨".trim().repeat(161) }],
  };
  assert.equal(messageTaskFields(d, post.id).description, "Change mood");
  assert.equal(
    messageTaskDraft(d, post.id, "Injected")[0][2].title,
    "Change mood",
  );
  assert.equal(messageTaskDraft(d, root.id)[0][2].title, "🎨".repeat(160));
});

test("demo creation retry creates one task and projected status stays live", async () => {
  const state = createDemo();
  const d = await demoRequest(state, "/api?as=th").json();
  const post = d.posts.find((m) => m.taskId === "t0");
  const { title, project, description } = messageTaskFields(d, post.id);
  const key = messageTaskKey(post.id);
  const save = (body, rev, request) =>
    demoRequest(state, "/api?as=th", {
      method: "POST",
      headers: {
        "X-Portal-Action": encodeURIComponent(JSON.stringify({ rev, request })),
      },
      body: JSON.stringify(body),
    }).json();
  const action = {
    op: "task",
    project,
    title,
    description,
    owner: "th",
    requestKey: key,
    phase: d.projects.find((p) => p.id === project).phases[0],
    checks: [],
  };
  const result = await save(action, d.contentRev, key);
  const retried = await save(action, d.contentRev, key);
  assert.equal(result.rev, retried.rev);
  const work = messageWork(retried, {}, post);
  assert.equal(work.length, 1);
  const task = work[0].task;
  const updated = await save(
    { ...action, task: task.id, title: "Renamed", requestKey: "edit" },
    result.contentRev,
    "edit",
  );
  assert.equal(messageWork(updated, {}, post)[0].task.title, "Renamed");
  assert.equal(
    sourceMessage(updated, {}, task.requestKey, task.project).id,
    post.id,
  );
});

test("studio assignment filters include co-assignees without changing who can edit", () => {
  const task = {
    ...parent,
    ...studioAssignments(project, "a", ["a", "b", "b", "unknown"], "lead"),
  };
  assert.deepEqual(task.studioAssignees, ["a", "b"]);
  assert.equal(task.studioSupervisor, "lead");
  assert.equal(assignedTo(task, "b"), true);
  assert.equal(responsible(task, {}, "b"), true);
  assert.equal(assignedTo(task, "lead"), false);
  assert.deepEqual(
    studioAssignments(project, "", ["b"], "lead").studioAssignees,
    [],
  );
  assert.equal(
    studioAssignments(project, "lead", [], "lead").studioSupervisor,
    "lead",
  );
  assert.equal(
    studioAssignments(project, "lead", [], "unknown").studioSupervisor,
    "",
  );
  const member = { ...fixture, user: "b", tasks: [task] };
  assert.throws(
    () =>
      recordChanges({}, member, [["plans", task.id, { stage: "Art" }]], "edit"),
    /allowed|owner/,
  );
});
