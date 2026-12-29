import test from "node:test";
import assert from "node:assert/strict";
import { createDemo, demoRequest } from "./browser-demo.mjs";

const get = (state, url) => demoRequest(state, url);
const save = (state, action, rev, request = crypto.randomUUID(), who = "th") =>
  demoRequest(state, "/api?as=" + who, {
    method: "POST",
    headers: {
      "X-Portal-Action": encodeURIComponent(JSON.stringify({ rev, request })),
    },
    body: JSON.stringify(action),
  });

test("the browser demo opens Projects with a sample profile and scoped data", async () => {
  const state = createDemo();
  const profile = await get(state, "/account?as=th").json();
  assert.ok(profile.signedIn && profile.browserDemo && !profile.protected);
  const admin = await get(state, "/api?as=th").json();
  assert.equal(admin.deployed, false);
  assert.equal(admin.user, "th");
  assert.ok(
    admin.files
      .find((f) => f.id === "spin")
      .versions[0].demoUrl.startsWith("/spin.mp4?"),
  );
  assert.ok(admin.projects.some((p) => p.id === "head"));
  assert.equal(get(state, "/api?as=th&rev=" + admin.rev).status, 204);
  const guest = await get(state, "/api?as=lk").json();
  assert.ok(
    guest.projects.length && !guest.projects.some((p) => p.id === "head"),
  );
  assert.equal(get(state, "/api?as=unknown").status, 401);
  assert.equal(
    (await get(state, "/account?as=unknown").json()).signedIn,
    false,
  );
  assert.equal(get(state, "/canvas?as=lk&board=b1").status, 404);
  assert.equal(
    (await get(state, "/canvas?as=th&board=b1").json()).board.id,
    "b1",
  );
});

test("edits update one browser's sample projects, reject stale writes and skip replays", async () => {
  const state = createDemo();
  const before = await get(state, "/api?as=th").json();
  const project = {
    op: "project",
    name: "Demo edit",
    project: "",
    phases: ["To do", "Done"],
  };
  const created = await save(state, project, before.contentRev, "one").json();
  assert.ok(created.projects.some((p) => p.name === project.name));
  const replay = await save(state, project, before.contentRev, "one").json();
  assert.equal(replay.rev, created.rev);
  assert.equal(save(state, project, before.contentRev, "two").status, 409);
  const other = await get(createDemo(), "/api?as=th").json();
  assert.ok(!other.projects.some((p) => p.name === project.name));
});

test("the demo never impersonates a protected service or accepts passwords", () => {
  const state = createDemo();
  assert.equal(
    demoRequest(state, "/account?as=th", {
      method: "POST",
      body: JSON.stringify({ action: "password", password: "test-only" }),
    }).status,
    400,
  );
  state.deployed = true;
  assert.equal(get(state, "/account?as=th").status, 403);
  assert.equal(get(state, "/api?as=th").status, 403);
});

test("the demo opens the editors on the same project and keeps edits in that project", async () => {
  const d = createDemo();
  const q = "?as=th&project=head&scope=p%2Fhead&flow=b2";
  const state = await get(d, "/studio-api/state" + q).json();
  assert.equal(state.data?.portal?.project, "head");
  const load = (kind) => "/studio-api/module" + q + "&kind=" + kind;
  const flow = await get(d, load("flow")).json();
  assert.ok(flow.data.saved.project.clips.length);
  const writer = await get(d, load("writer")).json();
  assert.ok(writer.data.update.length > 0);
  const story = await get(d, load("story")).json();
  assert.ok(story.data.shots.length);
  const edit = () =>
    demoRequest(d, load("story"), {
      method: "PUT",
      body: JSON.stringify(story),
    });
  assert.equal(edit().status, 200);
  assert.equal(edit().status, 409);
  assert.equal(get(d, load("writer").replace("as=th", "as=lk")).status, 403);
});
