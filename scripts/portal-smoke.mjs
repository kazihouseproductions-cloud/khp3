// Exercise the SDK-free local preview over HTTP. Never reuse the interactive data directory.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const tempBase = resolve(tmpdir());
const slot = createServer();
slot.listen(0, "127.0.0.1");
await once(slot, "listening");
const { port } = slot.address();
slot.close();
await once(slot, "close");
const store = await mkdtemp(join(tempBase, "khp-demo-"));
const base = "http://127.0.0.1:" + port;
const portable = process.argv.includes("--preview");
const entry = portable ? "portal/preview.mjs" : "portal/server.mjs";
const child = spawn(process.execPath, [entry], {
  cwd: root,
  windowsHide: true,
  stdio: ["ignore", "pipe", "inherit"],
  env: {
    ...process.env,
    PORTAL_STORE: store,
    PORTAL_PORT: String(port),
    PORTAL_BUILD: join(store, "web"),
    PORTAL_PREBUILT: "0",
  },
});
const stopped = once(child, "exit");
const cookies = new Map();
function request(user, path, opts = {}) {
  const url = new URL(path, base);
  url.searchParams.set("as", user);
  return fetch(url, {
    signal: AbortSignal.timeout(12000),
    ...opts,
    headers: { cookie: cookies.get(user) || "", ...opts.headers },
  });
}
async function status(user, path, expected) {
  const res = await request(user, path);
  assert.equal(res.status, expected, path + " / " + user);
  await res.body?.cancel();
}
async function login(user) {
  const res = await request(user, "/account");
  assert.equal(res.status, 200);
  assert.ok((await res.json()).signedIn);
  cookies.set(user, res.headers.getSetCookie()[0].split(";")[0]);
}
async function read(user) {
  const res = await request(user, "/api");
  assert.equal(res.status, 200);
  return res.json();
}
async function post(
  user,
  action,
  rev,
  { bytes, key = crypto.randomUUID(), expected = 200 } = {},
) {
  const header = { request: key, rev, ...(bytes ? action : {}) };
  const res = await request(user, "/api", {
    method: "POST",
    headers: { "X-Portal-Action": encodeURIComponent(JSON.stringify(header)) },
    body: bytes || JSON.stringify(action),
  });
  const data = await res.json();
  assert.equal(
    res.status,
    expected,
    action.op + " / " + user + " / " + (data.error || ""),
  );
  return data;
}
try {
  await new Promise((ok, fail) => {
    const timer = setTimeout(
      () => fail(Error("Preview startup timed out")),
      45000,
    );
    const finish = (cb) => {
      clearTimeout(timer);
      cb();
    };
    child.once("error", (e) => finish(() => fail(e)));
    child.once("exit", () =>
      finish(() => fail(Error("Preview exited before listening"))),
    );
    child.stdout.on("data", (chunk) => {
      if (chunk.toString().includes(base)) finish(ok);
    });
  });
  await status("th", "/api", 401);
  for (const user of ["th", "nt", "lk"]) await login(user);
  for (const path of [
    "/",
    "/main.js",
    "/main.css",
    "/mood.js",
    "/mood.css",
    "/mood-base.css",
    "/scene.js",
    "/scene.css",
    "/scene-base.css",
    "/studio.js",
    "/studio.css",
    "/studio-theme.css",
    "/writer.js",
    "/writer.css",
    "/flow.js",
    "/flow.css",
    "/pdf-reader/thumbnail.mjs",
    "/pdf.min.mjs",
    "/pdf.worker.min.mjs",
    "/type/noto-sans-bengali-regular.ttf",
    "/fonts/InterVariable.woff2",
    "/inter.woff2",
  ])
    await status("th", path, 200);
  const admin = await read("th"),
    guest = await read("lk"),
    artist = await read("nt");
  assert.ok(admin.admin && !guest.admin && !artist.admin);
  assert.deepEqual(guest.projects.map((p) => p.id).sort(), [
    "finishes",
    "paint",
  ]);
  assert.equal(artist.projects.length, 12);
  assert.ok(artist.spaces["d:Animation"] && artist.spaces["p:head"]);
  assert.equal(artist.spaces["d:Animation"].staffNotes, undefined);
  assert.ok(admin.spaces["d:Animation"].staffNotes);
  assert.deepEqual(Object.keys(guest.spaces).sort(), [
    "d:Paint",
    "p:finishes",
    "p:paint",
  ]);
  assert.equal(guest.production.head, undefined);
  assert.ok(artist.files.some((file) => file.id === "blink-block"));
  assert.equal(artist.pictures.length, 2);
  assert.equal(guest.pictures.length, 0);
  for (const [u, snapshot] of [["th", admin], ["nt", artist], ["lk", guest]]) {
    for (const file of snapshot.files)
      for (let i = 0; i < file.versions.length; i++)
        await status(u, "/media?id=" + encodeURIComponent(file.id) + "&v=" + (i + 1), 200);
  }
  await status("nt", "/api?rev=" + artist.rev, 204);
  const studioQuery = "?project=head&script=head-script&flow=b2&scope=p%2Fhead";
  const modulePath = "/studio-api/module" + studioQuery + "&kind=";
  await status("lk", modulePath + "story", 403);
  await status("nt", "/studio" + studioQuery + "&module=writer", 200);
  await status("nt", "/studio" + studioQuery + "&module=flow", 200);
  const script = await (await request("nt", modulePath + "writer")).json();
  assert.ok(script.data.update);
  assert.equal(script.data.rows[2].id, "scene-2");
  const story = await (await request("nt", modulePath + "story")).json();
  assert.equal(story.data.shots[0].panels.length, 2);
  const movie = await (await request("nt", modulePath + "flow")).json();
  const media = movie.data.saved.project.clips[0].versions.at(-1).mediaId;
  const frameRequest = (as, project) =>
    request(as, media, {
      headers: {
        referer: base + "/flow?as=" + as + "&project=" + project,
        range: "bytes=0-7",
      },
    });
  const segment = await frameRequest("nt", "head");
  assert.equal(segment.status, 206);
  assert.equal((await segment.arrayBuffer()).byteLength, 8);
  assert.equal((await frameRequest("nt", "alif")).status, 404);
  assert.equal((await frameRequest("lk", "head")).status, 404);
  const shared = await request(
    "nt",
    "/open-studio" + studioQuery + "&module=flow&mode=animatic&panel=art-2",
    { redirect: "manual" },
  );
  assert.equal(shared.status, 302);
  assert.match(
    shared.headers.get("location"),
    /^\/#\/Storyboard\/head\/b2\/~[\w-]+$/,
  );
  console.log(
    "PASS  Studio editors, shared links, versioned media and project access",
  );
  for (const path of [
    "/media?id=sheet&v=1",
    "/editor?board=b1",
    "/canvas?board=b2",
  ]) {
    await status("lk", path, 404);
    await status("nt", path, 200);
  }
  console.log(
    "PASS  Session, projects, divisions, editor, sample file versions and polling",
  );
  const key = crypto.randomUUID(),
    bytes = Buffer.from("Sample revision A");
  const payload = { op: "upload", project: "head", name: "http-smoke.txt" };
  await post("lk", payload, guest.contentRev, { bytes, expected: 400 });
  const saved = await post("nt", payload, artist.contentRev, { key, bytes });
  const repeated = await post("nt", payload, artist.contentRev, { key, bytes });
  assert.equal(repeated.rev, saved.rev);
  const file = saved.files.find((x) => x.name === payload.name);
  assert.ok(file);
  assert.equal(saved.files.length, artist.files.length + 1);
  const path = "/media?id=" + file.id + "&v=1";
  const range = await request("nt", path, { headers: { range: "bytes=0-5" } });
  assert.equal(range.status, 206);
  assert.equal(await range.text(), "Sample");
  await status("lk", path, 404);
  await post(
    "nt",
    { op: "move", project: "head", task: "t0", phase: "Animation" },
    artist.contentRev,
    { expected: 409 },
  );
  console.log(
    "PASS  Upload replay, revision download, byte range and stale write",
  );
  const postAction = {
    op: "post",
    project: "head",
    text: "@Tariq Hasan version A",
    links: [{ kind: "File", id: file.id, version: 1 }],
  };
  const sent = await post("nt", postAction, saved.contentRev);
  const message = sent.posts.find((m) => m.text === postAction.text);
  assert.ok(message.mentions.includes("th"));
  const readByAdmin = await post(
    "th",
    { op: "read", ids: [message.id] },
    sent.contentRev,
  );
  assert.ok(readByAdmin.read.includes(message.id));
  assert.ok(!(await read("lk")).posts.some((m) => m.id === message.id));
  const edit = {
    op: "creative",
    id: "b1",
    project: "head",
    expected: 0,
    doc: { revision: 1, title: "Test board", present: { items: [] } },
  };
  await post("nt", edit, sent.contentRev);
  await post("nt", edit, sent.contentRev, { expected: 400 });
  console.log("PASS  Mention, private read state and competing board edit");
  const access = {
    op: "organization",
    kind: "access",
    id: "user:nt",
    version: admin.orgVersion,
    value: { rules: { head: "deny" } },
  };
  await post("nt", { ...access, preview: true }, sent.contentRev, {
    expected: 400,
  });
  const plan = await post("th", { ...access, preview: true }, sent.contentRev);
  assert.ok(plan.impact.handoffs.length);
  await status("nt", path, 200);
  await post("th", access, plan.revision, { expected: 409 });
  const changed = await post(
    "th",
    { ...access, reviewed: plan.reviewed },
    plan.revision,
  );
  assert.equal(changed.tasks.find((t) => t.id === "t0").owner, "th");
  await status("nt", path, 404);
  await status("nt", "/canvas?board=b1", 404);
  assert.ok(!(await read("nt")).tasks.some((t) => t.project === "head"));
  const suspend = {
    op: "organization",
    kind: "status",
    id: "nt",
    version: changed.orgVersion,
    value: { active: false },
  };
  const review = await post(
    "th",
    { ...suspend, preview: true },
    changed.contentRev,
  );
  await post("th", { ...suspend, reviewed: review.reviewed }, review.revision);
  await status("nt", "/api", 401);
  console.log(
    "PASS  Admin review, task handoff, folder revocation and session termination",
  );
} finally {
  if (child.exitCode === null && child.signalCode === null) child.kill();
  await stopped.catch(() => {});
  if (
    dirname(store) === tempBase &&
    store.startsWith(join(tempBase, "khp-demo-"))
  )
    await rm(store, { recursive: true, force: true, maxRetries: 4 });
}
