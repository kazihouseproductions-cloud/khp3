import test from "node:test";
import assert from "node:assert/strict";
import { taskView, supervisorKeys, filterChoices } from "./task-views.mjs";

test("personal views separate review from active and completed work", () => {
  const p = { done: "Delivered" };
  assert.equal(taskView({ phase: "Review" }, p), "Review");
  assert.equal(
    taskView({ phase: "Review", review: "Changes requested" }, p),
    "Active",
  );
  assert.equal(taskView({ phase: "Open" }, p), "Active");
  assert.equal(
    taskView({ phase: "Open", review: "Changes requested" }, p),
    "Active",
  );
  for (const review of ["Submitted", "Approved"])
    assert.equal(taskView({ phase: "Open", review }, p), "Review");
  assert.equal(
    taskView({ phase: "Delivered", review: "Approved" }, p),
    "Complete",
  );
});
test("supervisor candidates stay within the project and exclude the assignee", () => {
  const p = {
    participants: ["a", "b", "c", "d"],
    managers: ["b", "x"],
    approvers: ["c", "a"],
  };
  assert.deepEqual(supervisorKeys(p, "a", "d"), ["d", "b", "c"]);
  assert.deepEqual(supervisorKeys(p, "b", "x"), ["a", "c"]);
});
test("project paths and member descriptions are searchable with normalized terms", () => {
  const choices = [
    ["a", "Props / Crane"],
    ["b", "Paint / Crane"],
    ["c", "Lina Karim", "Production"],
  ];
  assert.deepEqual(filterChoices(choices, "  CRANE  props "), [choices[0]]);
  assert.deepEqual(filterChoices(choices, "PROD lina"), [choices[2]]);
  assert.deepEqual(filterChoices(choices, "missing"), []);
});
