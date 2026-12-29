import test from "node:test";
import assert from "node:assert/strict";
import { seed, day } from "./seed.mjs";
import { initialOrganization } from "./organization.mjs";
import { apply, view, current } from "./model.mjs";
import {
  readerSetup,
  readerView,
  ingestBatch,
  readerJobs,
  readerPage,
} from "./attendance.mjs";
const t = Date.parse("2026-12-25T23:20:00+06:00"),
  now = t + 86400000;
const row = (offset = 0, code = 0, pin = "001") => ({
  at: t + offset * 60000,
  code,
  pin,
});
function setup() {
  const d = seed();
  d.organization = initialOrganization();
  d.events = [];
  readerSetup(d, ["ogopogo"], true);
  return d;
}
function sync(d, rows, reader = "ogopogo") {
  return ingestBatch(d, { reader, rows, readAt: now, complete: true }, now);
}
function assign(d, opts = {}) {
  apply(
    d,
    "th",
    {
      op: "reader",
      reader: "ogopogo",
      action: "assign",
      pin: "001",
      start: day(t),
      user: "nt",
      reason: "Approved",
      ...opts,
    },
    now,
  );
}
test("Outage recovery preserves the original date, handles early OUT delivery and deduplicates both directions", () => {
  const d = setup();
  assign(d);
  sync(d, [row(100, 1)]);
  assert.equal(d.events.length, 0);
  assert.equal(view(d, "th").monitor.pending[0].issue, "Missing check-in");
  assert.deepEqual(sync(d, [row(100, 1), row(), row()]), {
    accepted: 1,
    duplicates: 2,
  });
  assert.equal(d.events.length, 2);
  assert.equal(current(d, "nt").dir, "OUT");
  assert.equal(d.events[1].workDate, day(t));
  assert.equal(view(d, "th").monitor.pending.length, 0);
  assert.equal(view(d, "nt").events[0].at, t);
  assert.equal(view(d, "nt").events[0].pin, undefined);
});
test("Ambiguous Mayapur punches never guess a direction, and only an admin can correct or reverse", () => {
  const d = setup();
  assign(d, { reader: "mayapur" });
  sync(d, [row(), row(180)], "mayapur");
  assert.equal(d.events.length, 0);
  assert.equal(view(d, "aa").monitor.stations[1].pending, 2);
  assert.equal(view(d, "aa").monitor.pending, undefined);
  assert.equal(view(d, "nt").monitor, undefined);
  const [out, inside] = view(d, "th").monitor.pending;
  const cmd = {
    op: "reader",
    action: "resolve",
    reader: "mayapur",
    key: inside.id,
    dir: "IN",
    reason: "Reviewed check-in",
  };
  assert.throws(() => apply(d, "aa", cmd, now));
  assert.throws(() => apply(d, "th", { ...cmd, reason: "" }, now));
  apply(d, "th", cmd, now);
  apply(d, "th", { ...cmd, key: out.id, dir: "OUT" }, now);
  assert.equal(current(d, "nt").dir, "OUT");
  assert.equal(d.readers.raw[out.id].code, 0);
  apply(d, "th", { ...cmd, dir: "Reset" }, now);
  assert.equal(d.events.length, 0);
  assert.equal(d.readers.history.length, 4);
});
test("Effective-dated assignments and HOLD isolate a reused PIN across dates and readers", () => {
  const d = setup();
  sync(d, [row(), row(50)]);
  sync(d, [row()], "mayapur");
  assert.equal(view(d, "th").monitor.pending.length, 3);
  assign(d, { hold: true, end: day(t) });
  assert.equal(d.events.length, 0);
  assert.throws(() => assign(d), /overlap/);
  assign(d, { start: day(now), user: "si" });
  assert.equal(current(d, "si").dir, "IN");
  assert.equal(d.events.length, 1);
  const old = d.readers.assignments[0];
  assign(d, { assignment: old.id, end: day(t) });
  assert.equal(current(d, "nt").at, t);
  assert.equal(d.events.length, 2);
  assert.equal(view(d, "th").monitor.pending[0].reader, "mayapur");
});
test("App check-in always records WFH, including when older conflicting studio punches arrive", () => {
  const d = setup();
  assign(d);
  apply(
    d,
    "nt",
    { op: "wfh", dir: "IN", key: "a", user: "aa", at: t },
    t + 60000,
  );
  sync(d, [row(), row(5, 1), row(9)]);
  assert.equal(d.events.length, 1);
  assert.equal(d.events[0].mode, "WFH");
  assert.equal(d.events[0].at, t + 60000);
  assert.equal(view(d, "th").monitor.pending.length, 3);
  apply(d, "nt", { op: "wfh", dir: "OUT", key: "b" }, t + 1800000);
  assert.equal(d.events.length, 2);
});
test("Staleness starts at 15 minutes, an outage on one device leaves the other current, and queued sync ticks are acknowledged", () => {
  const d = setup();
  sync(d, []);
  sync(d, [], "mayapur");
  assert.equal(readerView(d, "nt", now + 899999).delayed, false);
  assert.equal(readerView(d, "nt", now + 900000).delayed, true);
  ingestBatch(
    d,
    { reader: "mayapur", failed: true, readAt: now + 500 },
    now + 500,
  );
  const s = readerView(d, "th", now + 500).monitor.stations;
  assert.equal(s[1].failed, true);
  assert.equal(s[1].last, now);
  assert.equal(s[0].failed, false);
  apply(d, "th", { op: "reader", reader: "mayapur", action: "sync" }, now);
  const job = readerJobs(d)[0];
  assert.equal(job.id, "mayapur");
  ingestBatch(
    d,
    {
      reader: "mayapur",
      readAt: now + 1000,
      complete: true,
      request: job.request,
    },
    now + 1000,
  );
  assert.deepEqual(readerJobs(d), []);
  assert.equal(readerView(d, "nt", now + 1000).delayed, false);
});
test("Invalid, future, unknown, duplicate and out-of-hours records cannot silently invent successful shifts", () => {
  const d = setup();
  assign(d);
  assert.throws(() => sync(d, [row(), row(0, 0, "")]));
  assert.equal(Object.keys(d.readers.raw).length, 0);
  assert.throws(() => sync(d, [], "other"));
  sync(d, [row(0, 2), row(7), row(8), row(1800)]);
  assert.equal(d.events.length, 1);
  assert.equal(view(d, "th").monitor.pending.length, 3);
  assert.throws(() =>
    apply(d, "nt", { op: "wfh", dir: "OUT", key: "new" }, now),
  );
});
test("Admin punch review is paged and scoped without sending raw PINs with normal production views", () => {
  const d = setup();
  d.deployed = true;
  sync(
    d,
    Array.from({ length: 123 }, (_, i) => row(i, 0, "0908")),
    "mayapur",
  );
  const v = view(d, "th");
  assert.equal(v.monitor.pending.length, 0);
  assert.equal(v.monitor.stations[1].pending, 123);
  const query = { state: "Review", term: "0908", office: "mayapur" };
  assert.equal(readerPage(d, "th", query).rows.length, 50);
  assert.equal(readerPage(d, "th", { ...query, page: 2 }).rows.length, 23);
  assert.equal(readerPage(d, "th", { ...query, office: "ogopogo" }).total, 0);
  assert.throws(() => readerPage(d, "aa", query), /admin/);
  assert.throws(() => readerPage(d, "th", { ...query, page: -1 }));
});
