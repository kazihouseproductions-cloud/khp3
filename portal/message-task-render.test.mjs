import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  messageTaskDraft,
  draftTaskFields,
  messageTaskFields,
} from "./message-task.mjs";
import { recordChanges, workspaceView } from "./qboard-model.mjs";

// Render the real form and thread without mounting the app, starting a
// service, opening IndexedDB or writing a generated bundle to the checkout.
async function components() {
  const entry = new URL("./main.jsx", import.meta.url);
  const source = await readFile(entry, "utf8");
  const bootstrap = source.lastIndexOf("if (!process.env.KHP_AUTH && !mountLocalEditor())");
  assert.ok(bootstrap > 0);
  const result = await build({
    stdin: {
      contents:
        source.slice(0, bootstrap) +
        '\nexport {createDemo, demoRequest} from "./browser-demo.mjs";' +
        "\nexport {TaskForm, Replies, MessageBody, UnassignedDrafts, TaskPage, installDirectory, ctx};",
      resolveDir: import.meta.dirname,
      loader: "jsx",
    },
    jsx: "automatic",
    bundle: true,
    platform: "node",
    define: { "process.env.KHP_AUTH": "false" },
    packages: "external",
    format: "cjs",
    write: false,
    loader: { ".css": "empty", ".woff2": "empty" },
  });
  const mod = { exports: {} };
  runInNewContext(result.outputFiles[0].text, {
    module: mod,
    require: createRequire(entry),
    location: { search: "?as=th", hash: "" },
    document: { querySelector: () => null },
    localStorage: { getItem: () => null },
    window: {},
    history: { state: {} },
    crypto,
    Date,
    URL,
    Response,
    Headers,
    URLSearchParams,
    structuredClone,
  });
  return mod.exports;
}

test("task forms and both sides of message links render against a real demo projection", async () => {
  const {
    createDemo,
    demoRequest,
    TaskForm,
    Replies,
    MessageBody,
    UnassignedDrafts,
    TaskPage,
    installDirectory,
    ctx,
  } = await components();
  const d = await demoRequest(createDemo(), "/api?as=th").json();
  installDirectory(d);
  const t = d.tasks.find((x) => x.id === "t0");
  const p = d.projects.find((x) => x.id === t.project);
  const root = d.posts.find((m) => m.taskId === t.id);
  const reply = {
    id: "r1",
    parent: root.id,
    project: root.project,
    author: "th",
    text: "Cut the ending",
    at: Date.now(),
  };
  const dm = {
    id: "d1",
    project: "dm:nt:th",
    text: "Private request",
    author: "nt",
  };
  d.posts = [...d.posts, reply, dm];
  const db = recordChanges(
    {},
    d,
    [...messageTaskDraft(d, reply.id), ...messageTaskDraft(d, dm.id)],
    "task from message",
  );
  const local = workspaceView(db, d);
  const context = {
    d,
    p,
    sub: t.id,
    desk: { local, ready: true },
    unread: [],
    feed: [],
  };
  const render = (Component, modal = {}, props = {}) =>
    renderToStaticMarkup(
      createElement(
        ctx.Provider,
        {
          value: { ...context, modal },
        },
        createElement(Component, props),
      ),
    );
  const [draft, personal] = Object.values(local.drafts);
  assert.match(render(TaskForm, { project: p.id }), /Search members/);
  assert.match(
    render(TaskForm, messageTaskFields(d, reply.id)),
    /Linked to the original project message/,
  );
  assert.match(
    render(TaskForm, draftTaskFields(d, local, draft)),
    /Cut the ending/,
  );
  const privateForm = render(TaskForm, draftTaskFields(d, local, personal));
  assert.doesNotMatch(privateForm, /Private request/);
  assert.match(privateForm, /Enter a public title/);
  assert.match(
    render(MessageBody, {}, { message: reply }),
    /Unassigned · Cut the ending/,
  );
  assert.match(render(UnassignedDrafts), /Source reply/);
  assert.match(
    render(Replies, { post: root.id, focusPost: reply.id }),
    /data-message="r1" aria-current="true"/,
  );
  const studio = {
    ...t,
    studioAssignees: ["nt", "rm"],
    studioSupervisor: "si",
    requestKey: draft.id,
  };
  context.d = { ...d, tasks: d.tasks.map((x) => (x === t ? studio : x)) };
  const edit = render(TaskForm, { task: t.id });
  assert.ok(edit.includes(d.people.si.name));
  assert.ok(edit.includes(d.people.rm.name));
  assert.match(edit, /Additional assignees/);
  assert.match(render(TaskPage), /Source reply/);
  const updated = render(MessageBody, {}, { message: reply });
  assert.ok(updated.includes("Task · " + t.title));
  assert.doesNotMatch(updated, /Unassigned · Cut the ending/);
  studio.owner = "";
  studio.studioAssignees = [];
  assert.match(render(TaskForm, { task: t.id }), /Unassigned/);
  assert.match(render(TaskPage), /Unassigned/);
});
