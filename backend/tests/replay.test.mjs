import test from "node:test";
import assert from "node:assert/strict";
import { liveReplay } from "../../portal/connected/replay.mjs";

const bootstrap = { event_cursor: "start", policy_version: "1", viewer: { id: "actor" } };
const change = (id, next) => ({
  events: [{ id, kind: "message.created" }], event_cursor: next, policy_version: "1", more: false,
});

function setup(t, client, listen, invalidate) {
  const controller = new AbortController();
  t.after(() => controller.abort());
  return liveReplay(client, bootstrap, new Set([listen]), controller.signal, invalidate, () => {});
}

test("waits for active readers and coalesces a second hint before advancing", async t => {
  const requests = [], events = [];
  let release;
  const blocked = new Promise(resolve => { release = resolve; });
  const replay = setup(t, {
    async getChanges({cursor}) {
      requests.push(cursor);
      return cursor === "start" ? change("a", "second") :
        cursor === "second" ? change("a", "third") : change("b", "fourth");
    },
  }, async kind => { events.push(kind); await blocked; });
  const first = replay.ready();
  await replay.notify();
  assert.deepEqual(requests, ["start"]);
  release();
  await first;
  await replay.notify();
  assert.deepEqual(requests, ["start", "second", "third"]);
  assert.deepEqual(events, ["changed", "changed"]);
});

test("does not commit a failed page and resets only after matching authorization", async t => {
  const requests = [], events = [];
  let failed = false;
  const replay = setup(t, {
    async getChanges({cursor}) {
      requests.push(cursor);
      if (cursor === "expire") throw { status: 410 };
      return change("a", "expire");
    },
    async bootstrap() { return {...bootstrap, event_cursor: "replacement"}; },
  }, async kind => {
    if (!failed) { failed = true; throw new Error("interrupted refresh"); }
    events.push(kind);
  });
  await replay.ready();
  await replay.notify();
  await replay.notify();
  assert.deepEqual(requests, ["start", "start", "expire", "replacement"]);
  assert.deepEqual(events, ["changed", "reset", "changed"]);
});

test("stops when a policy change invalidates the active workspace", async t => {
  let reset = 0;
  const replay = setup(t, {
    async getChanges() { throw {status: 410}; },
    async bootstrap() { return {...bootstrap, policy_version:"2"}; },
  }, () => assert.fail("stale consumer"), () => { reset++; });
  await replay.ready();
  await replay.notify();
  assert.equal(reset, 1);
});
