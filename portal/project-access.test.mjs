import test from "node:test";
import assert from "node:assert/strict";
import { seed } from "./seed.mjs";
import { view } from "./model.mjs";
import { deskRedirect } from "./workspace-navigation.mjs";
import {
  canEditProjectAccess,
  accessRows,
  memberRows,
  searchAccess,
  sharingSections,
} from "./project-access.mjs";

test("Old library bookmarks reach the Library tab within Resources", () => {
  for (const page of ["Library", "Asset Browser"])
    assert.deepEqual(deskRedirect(page, "old"), ["Resources", "Library"]);
  assert.equal(deskRedirect("Resources", "Library"), null);
});
test("Project access shows users and teams, including a searchable effective grant", () => {
  const d = view(seed(), "th"),
    p = d.projects.find((x) => x.id === "stage");
  assert.equal(canEditProjectAccess(d, p), true);
  const rows = accessRows(d, "project", "stage", { "team:Paint": "allow" });
  assert.ok(rows.find((row) => row.key === "user:th").locked);
  assert.equal(searchAccess(rows, "  pAiNt  ", "Teams")[0].key, "team:Paint");
  assert.equal(searchAccess(rows, "lina", "Users")[0].effective.ok, true);
  assert.equal(searchAccess(rows, "lina", "Teams").length, 0);
  assert.equal(searchAccess(rows, "missing").length, 0);
  assert.equal(
    accessRows(d, "project", "stage", {
      "team:Paint": "allow",
      "user:lk": "deny",
    }).find((x) => x.key === "user:lk").effective.ok,
    false,
  );
  assert.equal(p.participants.includes("lk"), false);
});
test("Subproject sharing permits direct changes only and keeps protected grants locked", () => {
  const d = view(seed(), "aa"),
    get = (k) => d.projects.find((p) => p.id === k);
  assert.equal(canEditProjectAccess(d, get("stage")), false);
  assert.equal(canEditProjectAccess(d, get("head")), true);
  const rows = memberRows(d, get("head"), get("head").members);
  assert.equal(rows.find((x) => x.key === "user:th").locked, true);
  assert.equal(rows.find((x) => x.key === "user:lk").locked, false);
  assert.ok(
    rows.some((x) => x.team) &&
      rows.filter((x) => x.team).every((x) => x.locked),
  );
});
test("A read-only viewer only sees projected members and visible teams", () => {
  const d = view(seed(), "lk"),
    p = d.projects.find((x) => x.id === "paint");
  assert.equal(canEditProjectAccess(d, p), false);
  const rows = memberRows(d, p, p.members);
  assert.ok(rows.length > 0 && rows.every((x) => x.locked));
  assert.deepEqual(
    rows.filter((x) => x.team).map((x) => x.label),
    ["Paint"],
  );
  assert.ok(
    rows
      .filter((x) => !x.team)
      .every((x) => p.participants.includes(x.key.slice(5))),
  );
});

test("sharing separates effective grants and exceptions from the directory", () => {
  const d = view(seed(), "th");
  const list = (draft) => accessRows(d, "project", "stage", draft);
  const initial = sharingSections(list({}), false);
  assert.ok(initial["People with access"].some((row) => row.locked));
  assert.ok(
    !Object.values(initial)
      .flat()
      .some((row) => row.key === "team:Paint"),
  );
  const directory = sharingSections(list({}), true);
  assert.ok(
    directory["Add to project"].some((row) => row.key === "team:Paint"),
  );
  const staged = sharingSections(
    list({ "team:Paint": "allow", "user:lk": "deny" }),
    false,
  );
  assert.ok(
    staged["People with access"].some((row) => row.key === "team:Paint"),
  );
  assert.ok(staged["Exceptions"].some((row) => row.key === "user:lk"));
});
