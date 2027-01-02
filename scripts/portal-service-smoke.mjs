// Spin up an isolated service. No real accounts, reverse proxy or physical network.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { request } from "node:http";
import { join } from "node:path";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
const cwd = fileURLToPath(new URL("../", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "portal-test-")),
  dir = join(temp, "store");
const token = randomBytes(32).toString("hex"),
  pass = randomBytes(30).toString("hex");
const secret = join(temp, "key"),
  roster = join(temp, "roster"),
  invites = join(temp, "private"),
  snapshot = join(temp, "backup");
writeFileSync(secret, token);
writeFileSync(
  roster,
  JSON.stringify(
    ["Admin", "Reviewer", "Finance"].map((name, i) => ({
      name,
      email: name + "@example.test",
      finance: i === 2,
    })),
  ),
);
async function port() {
  const sock = createServer().listen(0, "127.0.0.1");
  await once(sock, "listening");
  const n = sock.address().port;
  sock.close();
  await once(sock, "close");
  return n;
}
const p = await port(),
  q = await port(),
  env = {
    ...process.env,
    PORTAL_STORE: dir,
    PORTAL_MODE: "staging",
    PORTAL_CONTAINER: "0",
    PORTAL_PORT: String(p),
    PORTAL_BUILD: "prebuilt",
    PORTAL_COLLECTOR_TOKEN_FILE: secret,
    PORTAL_COLLECTOR_PORT: String(q),
    PORTAL_VERIFIED_READERS: "ogopogo",
  };
const run = (...args) =>
  execFileSync(process.execPath, ["portal/provision.mjs", ...args], {
    env,
    cwd,
    windowsHide: true,
  });
let child, exit;
const start = async () => {
  child = spawn(
    process.execPath,
    [
      process.argv.includes("--source")
        ? "portal/server.mjs"
        : "portal/protected.mjs",
    ],
    { env, cwd, windowsHide: true, stdio: ["ignore", "pipe", "inherit"] },
  );
  exit = once(child, "exit");
  await Promise.race([
    once(child.stdout, "data", { signal: AbortSignal.timeout(10000) }),
    exit.then(() => {
      throw Error("Startup failed");
    }),
  ]);
};
const stop = async () => {
  if (child) {
    child.kill();
    await exit;
    child = null;
  }
};
let cookie = "",
  user = "",
  rev = 1;
async function hit(
  path,
  status = 200,
  data = null,
  extra = {},
  internal = false,
) {
  const production = env.PORTAL_MODE === "production";
  const headers = {
    host: production ? new URL(env.PORTAL_ORIGIN || "https://portal.synology.me").host : "127.0.0.1:" + p,
    origin: production ? env.PORTAL_ORIGIN || "https://portal.synology.me" : "http://127.0.0.1:" + p,
    cookie,
    "X-KHP-Account": "1",
    ...extra,
  };
  const body =
    data === null ? null : Buffer.isBuffer(data) ? data : JSON.stringify(data);
  const res = await new Promise((ok, bad) => {
    const r = request(
      {
        host: "127.0.0.1",
        port: internal ? q : p,
        path,
        headers,
        method: body ? "POST" : "GET",
        signal: AbortSignal.timeout(12000),
      },
      ok,
    );
    r.on("error", bad);
    r.end(body);
  });
  const raw = [];
  for await (const b of res) raw.push(b);
  const txt = Buffer.concat(raw).toString();
  assert.equal(
    res.statusCode,
    status,
    path +
      " " +
      res.statusCode +
      " " +
      (txt.includes('"error":') ? txt.slice(0, 140) : ""),
  );
  const c = res.headers["set-cookie"]?.[0];
  if (c) {
    assert.match(c, /HttpOnly/);
    assert.match(c, /SameSite=Strict/);
    if (production) assert.match(c, /; Secure/);
    cookie = c.split(";")[0];
  }
  const out = /^[{\[]/.test(txt) ? JSON.parse(txt) : txt;
  if (out.user && out.signedIn) user = out.user;
  if (out.contentRev) rev = out.contentRev;
  return out;
}
const auth = (action, fields = {}, status = 200) =>
  hit("/account?as=" + user, status, { action, ...fields });
const api = (a, status = 200, bytes = null) =>
  hit("/api?as=" + user, status, bytes || a, {
    "X-Portal-Action": encodeURIComponent(
      JSON.stringify({ rev, request: randomUUID(), ...(bytes ? a : {}) }),
    ),
  });
try {
  run("init", roster, invites);
  const [admin, supervisor, owner] = JSON.parse(readFileSync(invites));
  await start();
  await hit("/api?as=th", 401);
  await hit("/head", 404);
  await hit("/alif.jpg", 404);
  await hit("/jobs", 404);
  for (const path of [
    "/main.js",
    "/inter.woff2",
    "/writer.js",
    "/flow.js",
    "/mood.js",
    "/type/bengali-regular.ttf",
    "/pdf.min.mjs",
    "/pdf-reader/thumbnail.mjs",
  ])
    await hit(path);
  await hit("/api", 403, null, { origin: "https://elsewhere.invalid" });
  assert.equal((await hit("/account")).choices, undefined);
  await auth("activate", { ...admin, password: pass });
  assert.equal(user, admin.id);
  await auth("activate", { ...admin, password: pass }, 401);
  assert.ok((await hit("/")).includes('content="' + admin.id + '"'));
  await hit("/api?as=" + owner.id, 401);
  const first = await hit("/api");
  assert.equal(
    first.projects.length + first.events.length + first.library.length,
    0,
  );
  assert.equal(first.finance, undefined);
  assert.ok(first.admin);
  assert.equal(first.deployed, true);
  await api({ op: "device", user, dir: "IN", key: randomUUID() }, 400);
  await api({ op: "delay" }, 400);
  const project = (
    await api({ op: "project", name: "Studio A", phases: ["To do", "Done"] })
  ).projects[0].id;
  const f = (
    await api(
      { op: "upload", name: "note.txt", project },
      200,
      Buffer.from("recording"),
    )
  ).files[0];
  const file = "/media?id=" + f.id + "&v=1";
  assert.equal(await hit(file), "recording");
  assert.equal(await hit(file, 206, null, { Range: "bytes=-3" }), "ing");
  assert.equal(await hit(file, 206, null, { Range: "bytes=1-3" }), "eco");
  await hit(file, 416, null, { Range: "bytes=9-" });
  const head = await fetch("http://127.0.0.1:" + p + file, {
    method: "HEAD", headers: { cookie },
  });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("content-length"), "9");
  assert.equal(await head.text(), "");
  const receipt = { "X-Portal-Action": encodeURIComponent(JSON.stringify({ rev, request: randomUUID() })) };
  const retry = { op: "project", name: "Retry", phases: ["Open", "Done"] };
  await hit("/api", 200, retry, receipt);
  assert.equal((await hit("/api", 200, retry, receipt)).projects.length, 2);
  await hit("/api", 409, { ...retry, name: "Different" }, receipt);
  const change = {
    op: "organization",
    kind: "user",
    version: 1,
    value: {
      name: "Artist",
      roleId: "staff",
      email: "new@example.test",
      mode: "Studio",
      supervisor: supervisor.id,
    },
  };
  const plan = await api({ ...change, preview: true });
  const staff = (await api({ ...change, reviewed: plan.reviewed })).admin
    .people;
  const target = Object.keys(staff).find((k) => staff[k].name === "Artist");
  const invite = await auth("invite", { person: target });
  await auth("invite", { person: owner.id }, 403);
  await api({
    op: "reader",
    action: "assign",
    reader: "ogopogo",
    user: target,
    pin: "026",
    start: "2025-01-01",
    reason: "Test",
  });
  await api({ op: "reader", action: "sync", reader: "ogopogo" });
  await hit("/jobs", 403, null, {}, true);
  const bearer = { authorization: "Bearer " + token };
  const jobs = () => hit("/jobs", 200, null, bearer, true);
  const now = Math.floor(Date.now() / 1000) * 1000,
    batch = {
      readAt: now,
      reader: "ogopogo",
      complete: true,
      request: (await jobs())[0].request,
      rows: [
        { pin: "026", code: 0, at: now - 60000 },
        { pin: "026", code: 1, at: now - 30000 },
      ],
    };
  if (process.argv.includes("--worker")) {
    execFileSync(
      process.env.PORTAL_TEST_PYTHON || "python",
      ["-B", "scripts/portal-collector-smoke.py", String(now)],
      { env, cwd, windowsHide: true, stdio: "inherit" },
    );
  } else
    assert.equal((await hit("/sync", 200, batch, bearer, true)).accepted, 2);
  assert.equal((await hit("/sync", 200, batch, bearer, true)).duplicates, 2);
  assert.deepEqual(await jobs(), []);
  const reviewHeaders = { "x-portal-review": "1" };
  const browse = () =>
    hit(
      "/reader-review?as=" + user,
      200,
      { state: "Resolved", term: "026" },
      reviewHeaders,
    );
  assert.equal((await browse()).total, 2);
  await auth("logout");
  await hit("/api", 401);
  await auth("activate", { ...invite, password: pass });
  assert.equal(user, target);
  await hit(file, 404);
  await hit(
    "/reader-review?as=" + user,
    403,
    { state: "Review" },
    reviewHeaders,
  );
  const home = await api({ op: "wfh", dir: "IN", key: randomUUID() });
  assert.equal(home.events.length, 3);
  assert.equal(home.events.at(-1).mode, "WFH");
  assert.equal(home.monitor, undefined);
  assert.equal(home.logins, undefined);
  assert.equal(home.admin, undefined);
  await api({ op: "wfh", dir: "OUT", key: randomUUID() });
  await api({ op: "journal", kind: "Income" }, 400);
  await auth("logout");
  await auth("activate", { ...owner, password: pass });
  const entry = {
    op: "journal",
    note: "Example entry",
    kind: "Expense",
    date: "2026-01-01",
    category: "Test",
    cents: 123,
  };
  assert.equal((await api(entry)).finance.entries[0].cents, 123);
  const prev = cookie;
  await auth("password", { current: pass, password: pass + "!" });
  await hit("/api", 401, null, { cookie: prev });
  run("backup", snapshot);
  await stop();
  env.PORTAL_MODE = "production";
  env.PORTAL_STORE = snapshot;
  await start();
  await hit("/api", 401);
  await hit("/health", 403, null, { host: "127.0.0.1" });
  await hit("/health", 403, null, { origin: "http://portal.synology.me" });
  await auth("login", { email: owner.email, password: pass + "!" });
  assert.equal((await hit("/api")).finance.entries.length, 1);
  await auth("logout");
  await auth("login", { email: admin.email, password: pass });
  assert.equal(await hit(file), "recording");
  const restored = await hit("/api");
  assert.equal(restored.finance, undefined);
  assert.equal(restored.events.length, 4);
  await stop();
  env.PORTAL_ORIGIN = "https://khp3.kazihouseproductions.synology.me";
  env.PORTAL_STORE = join(temp, "fresh");
  delete env.PORTAL_COLLECTOR_TOKEN_FILE;
  delete env.PORTAL_VERIFIED_READERS;
  const key = randomBytes(32).toString("hex");
  env.PORTAL_SETUP_SHA256 = createHash("sha256").update(key).digest("hex");
  env.PORTAL_SETUP_EXPIRES = String(Date.now() + 3600000);
  await start();
  await hit("/health", 403, null, { host: "portal.synology.me" });
  assert.equal(await hit("/health"), "setup");
  assert.match(await hit("/"), /Set up KHP3/);
  await hit("/api", 401);
  const setup = { key, people: JSON.parse(readFileSync(roster)).slice(0, 2) };
  const headers = { "X-Portal-Setup": "1" };
  await hit("/setup", 403, { ...setup, key: "wrong" }, headers);
  await hit("/setup", 403, setup);
  await hit("/setup", 400, { key, people: [setup.people[0], setup.people[0]] }, headers);
  const created = await hit("/setup", 200, setup, headers);
  assert.equal(created.length, 2);
  await hit("/setup", 404, setup, headers);
  assert.equal(await hit("/health"), "ready");
  await auth("activate", { ...created[0], password: pass });
  assert.ok((await hit("/api")).admin);
  await stop();
  await start();
  assert.equal(await hit("/health"), "ready");
  await hit("/setup", 404, setup, headers);
  console.log(
    "PASS protected service, invitations, sessions, authorization, project bytes, collector, WFH, private accounts, backup, restore and production proxy headers",
  );
} finally {
  await stop();
  rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
}
