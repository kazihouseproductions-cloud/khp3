import test from "node:test";
import assert from "node:assert/strict";
import {
  moduleKinds,
  shortcuts,
  placements,
  catalogItems,
  visibleLocal,
  updateCatalog,
  moduleQuery,
  editorRequest,
} from "./module-model.mjs";
const p = {
  id: "show",
  name: "Show",
  path: "Series / Show",
  participants: ["a", "b"],
  moduleRights: { writer: "Edit", story: "Off", flow: "View" },
};
const d = {
  user: "a",
  projects: [p],
  teams: [{ id: "art", name: "Art", projects: ["show"] }],
  people: { a: { name: "Ada" }, b: { name: "Ben" } },
  boards: [{ id: "file", project: "show", name: "Plan", type: "Cutroom" }],
  spaces: {
    "p:show": {
      entries: [
        {
          id: "dir",
          kind: "Folder",
          name: "Preproduction",
          parent: "",
          perm: { create: true },
        },
        {
          id: "f",
          kind: "Folder",
          name: "Design",
          parent: "dir",
          perm: { create: false },
        },
        {
          kind: "Module",
          id: "ref",
          name: "Plan",
          ref: "file",
          tool: "Sheets",
          parent: "dir",
        },
      ],
    },
    "d:art": { entries: [] },
  },
};
test("QBoard 70.1 has ten shortcuts plus the two full editors", () => {
  assert.deepEqual(shortcuts, [
    "Script",
    "Storyboard",
    "Edit",
    "Mood board",
    "Sheets",
    "Word",
    "Slides",
    "Studio inventory",
    "Picture breakdown",
    "Organizer",
  ]);
  assert.deepEqual(moduleKinds, [...shortcuts, "Cutroom", "SceneFlow"]);
  for (const k of moduleKinds) {
    const q = moduleQuery(k);
    assert.equal(
      q.module,
      ["Storyboard", "Edit", "SceneFlow"].includes(k) ? "flow" : "writer",
    );
    if (k === "Mood board") assert.equal(q.board, "main");
    else if (shortcuts.includes(k)) assert.equal(q.mode, k.toLowerCase());
  }
});
test("Save in preserves project paths and respects folder and editor permissions", () => {
  const list = placements(d, "Script");
  assert.equal(list[0].label, "General");
  assert.ok(list.some((r) => r.label === "Series / Show / Preproduction"));
  assert.ok(!list.some((r) => r.parent === "f"));
  for (const k of ["Storyboard", "Edit"])
    assert.ok(!placements(d, k).some((r) => r.scope === "p:show"));
});
test("A hidden parent excludes child projects from module creation and departments", () => {
  const child = { ...p, id: "child", parent: p.id };
  const sample = {
    ...d,
    projects: [p, child],
    teams: [{ ...d.teams[0], projects: ["child"] }],
    spaces: {
      ...d.spaces,
      "p:show": { settings: { archived: true }, entries: [] },
      "p:child": { entries: [] },
    },
  };
  const options = placements(sample, "Script");
  assert.deepEqual(
    options.map((option) => option.scope),
    ["General", "d:art"],
  );
  assert.deepEqual(options[1].projects, []);
});
test("The module index keeps launchers, filters names and types and avoids duplicate boards", () => {
  assert.deepEqual(
    catalogItems(d, {}, "p:show").map((r) => r.tool),
    ["Cutroom", "SceneFlow", "Sheets"],
  );
  assert.equal(catalogItems(d, {}, "p:show", "Sheets", "plAn").length, 1);
  assert.equal(catalogItems(d, {}, "p:show", "Sheets", "unused").length, 0);
  assert.equal(catalogItems(d, {}, "General").length, 0);
});
test("Standalone files retain their owner and grants when linked to a project", () => {
  const file = { id: "local1", name: "Notes", tool: "Word", scope: "General" };
  let db = updateCatalog({}, d, { action: "new", file });
  const other = { ...d, user: "b" };
  assert.equal(visibleLocal(db, other, file.id), null);
  assert.throws(() =>
    updateCatalog(db, other, { action: "link", id: file.id, scope: "p:show" }),
  );
  db = updateCatalog(db, d, {
    id: file.id,
    action: "share",
    person: "b",
    role: "Commenter",
  });
  db = updateCatalog(db, other, {
    action: "share",
    id: file.id,
    comment: "Add a date",
  });
  assert.equal(visibleLocal(db, d, file.id).comments.length, 1);
  assert.throws(() =>
    updateCatalog(db, other, {
      id: file.id,
      action: "share",
      person: "a",
      role: "Remove",
    }),
  );
  db = updateCatalog(db, d, { id: file.id, action: "link", scope: "p:show" });
  assert.equal(catalogItems(other, db, "p:show", "Word").length, 1);
  db = updateCatalog(db, d, {
    id: file.id,
    action: "share",
    person: "b",
    role: "Remove",
  });
  assert.equal(visibleLocal(db, other, file.id), null);
  assert.equal(visibleLocal(db, d, file.id).scope, "p:show");
});
test("Standalone editor saves reject stale revisions and viewer writes", () => {
  const file = {
    id: "abc",
    tool: "Script",
    name: "Untitled",
    owner: "a",
    scope: "General",
    grants: { b: "Viewer" },
  };
  const put = {
    api: "module",
    kind: "writer",
    body: { revision: 0, data: { rows: [{ text: "Opening" }] } },
  };
  const { next } = editorRequest({}, d, file, put);
  assert.equal(
    editorRequest(next, d, file, { api: "module", kind: "writer" }).result.data
      .rows[0].text,
    "Opening",
  );
  assert.throws(() => editorRequest(next, d, file, put), /newer/);
  assert.throws(
    () => editorRequest({}, { ...d, user: "b" }, file, put),
    /edit/i,
  );
  assert.equal(
    editorRequest(next, d, file, { api: "state" }).result.data.portal.actor,
    "Ada",
  );
});
