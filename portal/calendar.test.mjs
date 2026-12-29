import { test } from "node:test";
import assert from "node:assert/strict";
import { schedule, shiftDate, weeksFor, intersects } from "./calendar.mjs";
test("a task lasting three weeks is labelled once with continuous segments and both end dates", () => {
  const a = { id: "a", title: "One", start: "2026-12-12", due: "2026-12-22" };
  const visible = schedule([a], weeksFor("2026-12-18")).flatMap((w) => w.bars);
  assert.equal(visible.filter((b) => b.label).length, 1);
  assert.deepEqual(
    visible.map((b) => [b.left, b.right, b.first, b.last]),
    [
      [5, 6, true, false],
      [0, 6, false, false],
      [0, 1, false, true],
    ],
  );
  assert.equal(
    visible.reduce((n, b) => n + b.right - b.left + 1, 0),
    11,
  );
  assert.ok(intersects(a, a.start) && intersects(a, a.due));
});
test("tasks with overlapping dates never occupy the same space and undated tasks stay out", () => {
  const rows = schedule(
    [
      { id: "a", title: "A", start: "2026-12-01", due: "2026-12-04" },
      { id: "b", title: "B", due: "2026-12-04" },
      { id: "c", title: "C", start: "2026-12-05" },
      { id: "d", title: "D" },
    ],
    weeksFor("2026-12-04", "Week"),
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].rows, 2);
  assert.deepEqual(
    rows[0].bars.map((x) => x.lane),
    [0, 1, 0],
  );
});
test("calendar navigation handles leap days, short months and week boundaries", () => {
  assert.equal(shiftDate("2024-02-29", "Year", 1), "2025-02-28");
  assert.equal(shiftDate("2026-01-31", "Month", 1), "2026-02-28");
  assert.equal(shiftDate("2026-12-29", "Week", 1), "2027-01-05");
  assert.equal(shiftDate("2026-03-01", "Day", -1), "2026-02-28");
  assert.equal(weeksFor("2026-03-01").length, 6);
  assert.equal(weeksFor("2026-12-12", "Week")[0][0], "2026-12-07");
});
