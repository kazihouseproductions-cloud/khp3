import test from "node:test";
import assert from "node:assert/strict";
import {
  groupKinds,
  groupViews,
  groupQuery,
  groupRoute,
  groupsFor,
  groupDocument,
} from "./module-groups.mjs";
import { editorRequest, updateCatalog } from "./module-model.mjs";
import { applyStory, storyNamespace } from "./studio/group-story.mjs";
import { studioParams } from "./studio/routes.mjs";

const project = {
  id: "p1",
  name: "Feature",
  moduleRights: { writer: "Edit", flow: "Edit", story: "Edit", tabs: null },
};
const session = {
  user: "a",
  projects: [project],
  teams: [],
  people: { a: { name: "Alice" } },
  spaces: { "p:p1": { entries: [] } },
  boards: [],
};
const group = (tool, id) => ({
  id,
  tool,
  scope: "General",
  name: "Demo",
  local: true,
  owner: "a",
  grants: {},
});
test("every group opens distinct tools with the same parent, including the two storyboards", () => {
  assert.deepEqual(groupKinds, ["Cutroom", "SceneFlow"]);
  assert.deepEqual(groupViews("Cutroom"), [
    "Script",
    "Storyboard",
    "Mood board",
    "Sheets",
    "Word",
    "Slides",
    "Studio inventory",
    "Picture breakdown",
    "Organizer",
  ]);
  assert.deepEqual(groupViews("SceneFlow"), [
    "Storyboard",
    "Edit",
    "Feedback",
    "View",
  ]);
  for (const type of groupKinds) {
    const root = group(type, "root");
    const settings = groupViews(type).map((view) => {
      assert.deepEqual(groupRoute(root, view), ["Module", "root", view]);
      const q = groupQuery(type, view);
      assert.equal(q.module, type === "Cutroom" ? "writer" : "flow");
      return JSON.stringify(q);
    });
    assert.equal(new Set(settings).size, settings.length);
  }
  assert.equal(groupQuery("SceneFlow", "Feedback").mode, "review");
  assert.equal(groupQuery("Cutroom", "Storyboard").board, "storyboard");
  assert.equal(groupQuery("Cutroom", "Mood board").board, "main");
  assert.equal(groupQuery("SceneFlow", "Storyboard").mode, "storyboard");
  assert.throws(() => groupRoute(group("SceneFlow", "a"), "Word"));
});
test("project group links keep exact board IDs and respect view restrictions", () => {
  const boards = ["one", "two"].map((id) => ({
    type: "SceneFlow",
    id,
    name: id,
    project: "p1",
  }));
  const d = { ...session, boards };
  const { groups } = groupsFor(d, {}, "p:p1");
  assert.equal(groups.length, 2);
  for (const row of groups) {
    for (const view of groupViews(row.tool)) {
      const [page, project, id, sub] = groupRoute(row, view);
      assert.equal(id, row.id);
      const params = studioParams({ page, board: row.board, sub, as: "a" });
      assert.equal(params.get("flow"), row.id);
      assert.equal(params.get("mode"), groupQuery("SceneFlow", view).mode);
      assert.equal(project, "p1");
    }
  }
  assert.deepEqual(
    groupViews("SceneFlow", {
      flow: "View",
      story: "Off",
      tabs: ["flow/view"],
    }),
    ["View"],
  );
  assert.deepEqual(
    groupViews("Cutroom", { writer: "Edit", tabs: ["writer/documents"] }),
    ["Sheets", "Word", "Slides"],
  );
  assert.deepEqual(groupViews("SceneFlow", { flow: "Off", story: "Off" }), []);
});
test("a single catalog record backs all views without mixing titles, projects or standalone files", () => {
  let db = {};
  for (const [tool, id] of [
    ["Cutroom", "c1"],
    ["Cutroom", "c2"],
    ["SceneFlow", "s"],
    ["Word", "old"],
  ])
    db = updateCatalog(db, session, { action: "new", file: group(tool, id) });
  const { groups, singles } = groupsFor(session, db, "General");
  assert.equal(groups.length, 3);
  const cut = groupsFor(session, db, "General", "", "storyboard", "Cutroom");
  assert.deepEqual(
    cut.groups.map((r) => r.id),
    ["c1", "c2"],
  );
  const flow = groupsFor(session, db, "General", "", "", "SceneFlow");
  assert.deepEqual(
    flow.groups.map((r) => r.id),
    ["s"],
  );
  assert.deepEqual(flow.singles, []);
  assert.deepEqual(
    singles.map((s) => s.id),
    ["old"],
  );
  assert.equal(
    groupsFor(session, db, "General", "Storyboard").groups.length,
    3,
  );
  assert.equal(groupsFor(session, db, "General", "Word").groups.length, 2);
  assert.equal(
    groupsFor(session, db, "General", "", "feedback").groups.length,
    1,
  );
  const docs = {};
  for (const id of ["c1", "s"]) {
    const item = db.files[id],
      kind = groupQuery(item.tool, groupViews(item.tool)[0]).module;
    docs[id] = editorRequest({}, session, item, {
      api: "module",
      kind,
      body: { revision: 0, data: { test: id } },
    }).next;
    for (const view of groupViews(item.tool)) {
      const read = editorRequest(docs[id], session, item, {
        api: "module",
        kind: groupQuery(item.tool, view).module,
        body: null,
      });
      assert.equal(read.result.data.test, id);
    }
  }
  assert.equal(
    editorRequest({}, session, db.files.c2, {
      api: "module",
      kind: "writer",
      body: null,
    }).result.data,
    null,
  );
});
test("project story isolation applies to explicit groups and preserves a previously bound storyboard", () => {
  const board = { id: "s", project: "p1", type: "SceneFlow" };
  const d = {
    ...session,
    boards: [board],
    spaces: {
      "p:p1": { entries: [{ kind: "Module", ref: "s", tool: "SceneFlow" }] },
    },
  };
  assert.equal(groupDocument(d, board), "s");
  assert.equal(
    groupDocument({ ...d, storyboards: [{ project: "p1", flow: "s" }] }, board),
    "",
  );
  assert.equal(
    groupDocument(
      { ...d, storyboards: [{ project: "p1", flow: "other" }] },
      board,
    ),
    "s",
  );
  assert.equal(groupDocument(session, board), "");
});
test("project panels check access and separate boards, previews and protected accounts", () => {
  const boards = ["a", "b"].map((id) => ({
    id,
    project: "p1",
    type: "SceneFlow",
  }));
  const d = {
    ...session,
    boards,
    spaces: {
      "p:p1": {
        entries: boards.map((b) => ({
          kind: "Module",
          ref: b.id,
          tool: b.type,
        })),
      },
    },
  };
  const key = storyNamespace(d, "p1", "a", true);
  assert.notEqual(key, storyNamespace(d, "p1", "b", false));
  assert.notEqual(
    key,
    storyNamespace({ ...d, browserDemo: true }, "p1", "a", false),
  );
  const secure = { ...d, deployed: true };
  assert.notEqual(
    storyNamespace(secure, "p1", "a", false),
    storyNamespace({ ...secure, user: "b" }, "p1", "a", false),
  );
  const restricted = (changes) => ({
    ...d,
    projects: [
      { ...project, moduleRights: { ...project.moduleRights, ...changes } },
    ],
  });
  assert.equal(
    storyNamespace(
      restricted({ flow: "View", story: "View" }),
      "p1",
      "a",
      false,
    ),
    key,
  );
  for (const denied of [
    { story: "View" },
    { flow: "View" },
    { flow: "Off" },
    { story: "Off" },
    { tabs: ["flow/view"] },
  ])
    assert.throws(
      () => storyNamespace(restricted(denied), "p1", "a", true),
      /unavailable/,
    );
  assert.throws(
    () => storyNamespace({ ...d, boards: [] }, "p1", "a", false),
    /unavailable/,
  );
  assert.throws(() => storyNamespace(d, "another", "a", false), /unavailable/);
});
test("blank panels have independent revisions and reject stale or malformed saves", () => {
  const initial = applyStory({}, null);
  assert.deepEqual(initial, { revision: 0, data: { shots: [] } });
  const data = { shots: [{ id: "panel-1", description: "First" }] };
  const story = applyStory({}, { revision: 0, data });
  assert.deepEqual(story, { revision: 1, data });
  assert.throws(() => applyStory({ story }, { revision: 0, data }), {
    status: 409,
  });
  assert.throws(
    () => applyStory({ story }, { revision: 1, data: {} }),
    /panels/,
  );
  assert.deepEqual(applyStory({ story }, null), story);
  assert.deepEqual(applyStory({}, null), initial);
});

test("saved creative groups use only the permitted files of the selected group",()=>{
  const projectWithTabs={...project,tabs:[{tab:"flow/review",level:"view"},{tab:"flow/view",level:"off"}]};
  const doc=(group,slot)=>({project:"p1",name:"River",type:slot==="mood"?"Moodboard":"Cutroom",id:group+"-"+slot,
    record:{group_id:group,slot},owner:"artist"});
  const d={...session,projects:[projectWithTabs],boards:[
    doc("one","write"),doc("two","mood"),doc("one","word"),doc("two","write"),
    {...doc("three","edit"),type:"SceneFlow"},
  ]};
  const {groups,singles}=groupsFor(d,{files:{}},"p:p1");
  assert.equal(groups.length,3);
  assert.equal(singles.length,0);
  assert.deepEqual(groups[0].views,["Script","Word"]);
  assert.deepEqual(groups[1].views,["Script","Storyboard","Mood board"]);
  const story=groupRoute(groups[1],"Storyboard");
  assert.deepEqual(story.slice(0,3),["Moodboard","p1","two-mood"]);
  assert.equal(new URLSearchParams(Buffer.from(story[3].slice(1),"base64url").toString()).get("board"),"storyboard");
  assert.deepEqual(groups[2].views,["Edit","Feedback"]);
  assert.deepEqual(groupRoute(groups[1],"Mood board"),["Moodboard","p1","two-mood"]);
  assert.equal(groupRoute(groups[0],"Script")[2],"one-write");
  assert.equal(groupRoute(groups[1],"Script")[2],"two-write");
  assert.equal(groupRoute(groups[2],"Feedback")[2],"three-edit");
});
