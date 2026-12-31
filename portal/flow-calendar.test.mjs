import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

function source(file, from, to) {
  const text = readFileSync(
    new URL("./studio/source/src/" + file + ".js", import.meta.url),
    "utf8",
  );
  const start = text.indexOf(from);
  const end = text.indexOf(to, start);
  assert.ok(start >= 0 && end > start);
  return text.slice(start, end);
}

async function storyboard() {
  const timers = new Map();
  const events = {};
  const state = {
    after: (el) => {
      state.calendar = el;
    },
  };
  const db = { markers: [{ id: "other", shoot42: "p/other" }], calendars: [] };
  let next = 0;
  const q = {};
  const ctx = {
    actor: "Lead",
    busy: false,
    db,
    q,
    qScope: "p/main",
    qRoute: "flow",
    qParams: new URLSearchParams(),
    structuredClone,
    window: {
      addEventListener: (name, fn) => {
        events[name] = fn;
      },
    },
    document: { createElement: () => ({ setAttribute() {} }) },
    $: () => state,
    state,
    qOn: () => true,
    qLevel: () => "Edit",
    scopeName: () => "Main",
    shareProduction36() {},
    note() {},
    setTimeout(fn, delay) {
      timers.set(++next, { fn, delay });
      return next;
    },
    clearTimeout: (id) => timers.delete(id),
    edits: 0,
    writes: 0,
    offline: true,
    async qApi(scope, kind, body) {
      if (body) {
        assert.equal(body.revision, ctx.edits);
        ctx.edits++;
      }
      return { revision: ctx.edits, data: { shots: [] } };
    },
    async save(update) {
      ctx.writes++;
      if (ctx.offline) return false;
      update();
      return true;
    },
    async tick() {
      assert.equal(timers.size, 1);
      const [[id, timer]] = timers;
      timers.delete(id);
      timer.fn();
      await new Promise((resolve) => setImmediate(resolve));
      return timer.delay;
    },
    warns() {
      let blocked = false;
      events.beforeunload({
        preventDefault() {
          blocked = true;
        },
      });
      return blocked;
    },
  };
  runInNewContext(
    [
      source("suite", "function flowSyncQueue67(", "function qRenderModule("),
      source(
        "studio36",
        "async function connectStory36(",
        "function productionRef36(",
      ),
      source(
        "studio36",
        "async function syncCalendar42(",
        "function syncCoverage71(",
      ),
    ].join("\n"),
    ctx,
  );
  await ctx.connectStory36(q);
  return ctx;
}

const schedule = (day, calendar42 = "@") => ({
  calendar42,
  shots: [
    {
      id: "shot",
      scene: 1,
      shotCode: "A",
      shootDay: day,
      shootStart: 0,
      panels: [{ id: "panel", call45: { shootDay: day, shootStart: 60 } }],
    },
  ],
});

test("calendar retries a committed storyboard without resubmitting it and warns before close", async () => {
  const c = await storyboard();
  await c.q.saveStory(schedule("2026-12-30"));
  await c.tick();
  assert.equal(c.state.textContent, "Saved");
  assert.match(c.state.calendar.textContent, /retrying/);
  assert.ok(c.warns());
  c.offline = false;
  assert.equal(await c.tick(), 1200);
  assert.equal(c.edits, 1);
  assert.equal(c.writes, 2);
  assert.ok(c.state.calendar.hidden);
  assert.ok(!c.warns());
  assert.equal(c.db.calendars.length, 1);
  assert.equal(c.db.markers.length, 3);
  assert.equal(new Set(c.db.markers.map((m) => m.id)).size, 3);
  await c.q.saveStory(schedule("2026-12-30"));
  await c.q.awaitStory();
  assert.equal(c.writes, 2);
});

test("the latest saved calls win across retries, and clearing affects only this scope", async () => {
  const c = await storyboard();
  await c.q.saveStory(schedule("2026-12-30"));
  await c.tick();
  await c.q.saveStory(schedule("2026-12-31", "d/Art"));
  await assert.rejects(c.q.awaitStory(), /Calendar sync is pending/);
  assert.ok(c.warns());
  c.offline = false;
  await c.tick();
  assert.equal(c.db.calendars.length, 1);
  assert.equal(c.db.calendars[0].id, "shoot42/d/Art");
  assert.equal(c.db.markers.filter((m) => m.date === "2026-12-31").length, 2);
  assert.equal(c.edits, 2);
  c.offline = true;
  await c.q.saveStory(schedule("2027-01-01"));
  await c.tick();
  await c.q.saveStory({ calendar42: null, shots: [] });
  c.offline = false;
  await c.q.awaitStory();
  assert.equal(c.db.markers.length, 1);
  assert.equal(c.db.markers[0].id, "other");
  assert.equal(c.edits, 4);
  assert.ok(!c.warns());
});
