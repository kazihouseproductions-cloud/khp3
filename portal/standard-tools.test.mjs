import test from "node:test";
import assert from "node:assert/strict";
import * as ai from "./ai-model.mjs";
import * as tools from "./module-groups.mjs";
import { studioIndex, deskRedirect } from "./workspace-navigation.mjs";

const project = (id, name, path = name) => ({
  id,
  name,
  path,
  participants: ["me", "other"],
  managers: [],
  members: [],
  moduleFlags: { writer: true, flow: true },
  moduleRights: { writer: "Edit", flow: "Edit", tabs: null },
});
const projects = [
  project("a", "North"),
  project("b", "North Star"),
  project("c", "Shot", "North / Shot"),
  project("d", "Shot", "North Star / Shot"),
];
const workspace = {
  user: "me",
  deployed: false,
  projects,
  teams: [],
  rights: ["admin", "all"],
  spaces: Object.fromEntries(
    projects.map((p) => ["p:" + p.id, { entries: [], settings: {} }]),
  ),
  boards: [
    {
      id: "script",
      project: "b",
      type: "Cutroom",
      name: "Draft",
      owner: "other",
    },
  ],
};

test("the standard workspace supports local tools without conferring service permissions", () => {
  const c = ai.capabilities(workspace);
  assert.equal(c.local, true);
  assert.equal(c.ask, false);
  assert.equal(c.demo, false);
  assert.equal(ai.imagePolicy(workspace, "b", "script")?.draftOnly, true);
  for (const d of [
    { ...workspace, deployed: true },
    { ...workspace, ai: { version: 1, ask: false } },
    { ...workspace, ai: { version: 2 } },
    { ...workspace, deployed: undefined },
  ]) {
    assert.equal(ai.capabilities(d).local, false);
    assert.equal(ai.imagePolicy(d, "b", "script"), null);
  }
  for (const rights of [
    { writer: "View" },
    { writer: "Edit", tabs: ["writer/write"] },
  ]) {
    assert.equal(
      ai.imagePolicy(
        { ...workspace, projects: [{ ...projects[1], moduleRights: rights }] },
        "b",
        "script",
      ),
      null,
    );
  }
});

test("prompt matching is scoped, respects word boundaries and disambiguates paths", () => {
  assert.equal(typeof ai.promptProjects, "function");
  const match = (q) => ai.promptProjects(projects, q).map((p) => p.id);
  assert.deepEqual(match("NORTH Star's brief?"), ["b"]);
  assert.deepEqual(match("When is North Star / Shot due?"), ["d"]);
  assert.deepEqual(match("Tasks in shot"), ["c", "d"]);
  assert.deepEqual(match("North and North Star"), ["a", "b"]);
  assert.deepEqual(match("northern shots"), []);
  assert.deepEqual(match("What is overdue?"), []);
});

test("Shared with me is a collection, never an editor or a redirect", () => {
  for (const name of ["Cutroom", "SceneFlow", "Canvas"]) {
    assert.ok(studioIndex(name, "Shared"));
    assert.equal(deskRedirect(name, "Shared", "Overview", "me"), null);
  }
});

test("shared folders respect project, editor, author and archive boundaries", () => {
  assert.equal(typeof tools.sharedProjects, "function");
  const shared = (d, family) =>
    tools.sharedProjects(d, family).map((p) => p.id);
  assert.deepEqual(shared(workspace, "Cutroom"), ["b"]);
  assert.deepEqual(shared(workspace, "SceneFlow"), []);
  assert.deepEqual(shared(workspace, "Canvas"), []);
  assert.deepEqual(
    shared(
      { ...workspace, boards: [{ ...workspace.boards[0], owner: "me" }] },
      "Cutroom",
    ),
    [],
  );
  const member = {
    ...workspace,
    rights: [],
    spaces: {
      ...workspace.spaces,
      "p:a": { settings: { archived: true }, entries: [] },
    },
    projects: projects.map((p) =>
      p.id === "c"
        ? { ...p, moduleRights: { writer: "Off", flow: "Edit" } }
        : p,
    ),
  };
  assert.deepEqual(shared(member, "Canvas"), ["b", "d"]);
  assert.deepEqual(shared(member, "SceneFlow"), ["b", "c", "d"]);
});
