import test from "node:test";
import assert from "node:assert/strict";
import { createDemo, demoRequest } from "./browser-demo.mjs";
import { searchPortal } from "./search.mjs";
import { accessRows, projectRules } from "./project-access.mjs";
import { directoryGroups, memberWork } from "./member-directory.mjs";

async function request(state, user, action, status = 200) {
  const r = demoRequest(
    state,
    "/api?as=" + user,
    action && {
      method: "POST",
      headers: {
        "X-Portal-Action": encodeURIComponent(
          JSON.stringify({
            request: crypto.randomUUID(),
            rev: state.contentRev || 1,
          }),
        ),
      },
      body: JSON.stringify(action),
    },
  );
  const out = await r.json();
  assert.equal(r.status, status, out.error);
  return out;
}

function setup() {
  const data = createDemo();
  const org = data.organization;
  org.people.si.roleId = "supervisor";
  org.people.lk.supervisor = "si";
  org.people.nt.supervisor = "aa";
  return data;
}

test("member search opens the person's profile, including the signed-in member", async () => {
  const d = await request(createDemo(), "th");
  assert.deepEqual(searchPortal(d, "Nadia Tariq")[0].route, ["Members", "nt"]);
  assert.deepEqual(searchPortal(d, "Tariq Hasan")[0].route, ["Members", "th"]);
});

test("a restricted viewer gets active directory identities and exact counts without inaccessible work", async () => {
  const state = createDemo();
  state.organization.people.tw.active = false;
  state.tasks = state.tasks.filter((t) => ["t0", "t10", "t14"].includes(t.id));
  state.tasks[0].studioAssignees = ["nt", "rm", "rm"];
  const d = await request(state, "lk");
  assert.ok(d.contacts.includes("nt"));
  assert.ok(!d.contacts.includes("tw"));
  assert.equal(d.people.nt.email, undefined);
  assert.equal(d.assignedCounts.nt, 2);
  assert.equal(d.assignedCounts.rm, 1);
  assert.equal(d.tasks.length, 0);
  assert.ok(!d.projects.some((p) => p.id === "head"));
  assert.ok(!JSON.stringify(d).includes("Refine eyelid blink animation"));
  assert.equal(d.summaries.nt, undefined);
});

test("an active direct supervisor gets the member’s projects but unrelated people and projects stay private", async () => {
  const state = setup();
  const d = await request(state, "si");
  assert.ok(d.projects.some((p) => p.id === "paint"));
  assert.ok(d.tasks.some((t) => t.project === "paint" && t.owner === "lk"));
  assert.ok(!d.projects.some((p) => p.id === "audio"));
  assert.equal(
    (await request(state, "nt")).projects.some((p) => p.id === "paint"),
    false,
  );
  assert.equal(
    state.projects.find((p) => p.id === "paint").rules?.["user:si"],
    undefined,
  );
  state.organization.people.lk.supervisor = "aa";
  assert.equal(
    (await request(state, "si")).projects.some((p) => p.id === "paint"),
    false,
  );
});

test("direct, team and inherited grants include the supervisor, including in access review, and revoke independently", async () => {
  const state = setup();
  const audio = state.projects.find((p) => p.id === "audio");
  const grant = {
    op: "organization",
    kind: "projectAccess",
    id: "audio",
    version: state.organization.version,
    value: { rules: { "team:Paint": "allow" } },
  };
  const admin = await request(state, "th");
  const rows = accessRows(admin, "project", "audio", grant.value.rules);
  assert.equal(rows.find((r) => r.key === "user:si").effective.ok, true);
  const preview = await request(state, "th", { ...grant, preview: true });
  assert.ok(
    preview.impact.added.some((line) => line.startsWith("Samiul Islam")),
  );
  assert.ok(
    !(await request(state, "si")).projects.some((p) => p.id === "audio"),
  );
  await request(state, "th", { ...grant, reviewed: preview.reviewed });
  assert.ok(
    (await request(state, "si")).projects.some((p) => p.id === "audio"),
  );
  const parent = state.projects.find((p) => p.id === "prop");
  parent.rules = { "user:lk": "tree" };
  assert.ok((await request(state, "si")).projects.some((p) => p.id === "eye"));
  parent.rules = {};
  const direct = state.projects.find((p) => p.id === "audio");
  direct.rules = { "user:si": "allow" };
  assert.ok(
    (await request(state, "si")).projects.some((p) => p.id === audio.id),
  );
});

test("new subproject members bring their supervisor with them, with no unrelated or recursive grants", async () => {
  const state = setup();
  state.organization.people.rm.roleId = "supervisor";
  state.organization.people.si.supervisor = "rm";
  const parent = state.projects.find((p) => p.id === "audio");
  state.projects.push({
    id: "hidden-child",
    name: "Child",
    parent: parent.id,
    members: [],
    phases: ["To do", "Complete"],
    done: "Complete",
  });
  await request(state, "aa", {
    op: "members",
    project: "hidden-child",
    members: ["lk"],
  });
  const d = await request(state, "si");
  assert.ok(d.projects.some((p) => p.id === "hidden-child"));
  assert.ok(!d.projects.some((p) => p.id === "audio"));
  assert.ok(
    !(await request(state, "rm")).projects.some((p) => p.id === "hidden-child"),
  );
  await request(state, "si", {
    op: "post",
    project: "hidden-child",
    text: "Supervisor joined",
  });
  assert.ok(
    (await request(state, "lk")).posts.some(
      (m) => m.text === "Supervisor joined",
    ),
  );
  await request(state, "aa", {
    op: "members",
    project: "hidden-child",
    members: [],
  });
  assert.ok(
    !(await request(state, "si")).projects.some((p) => p.id === "hidden-child"),
  );
});

test("a directory conversation stays between two active people without exposing a project", async () => {
  const state = createDemo();
  const project = "dm:lk:nt";
  const result = await request(state, "lk", {
    op: "post",
    project,
    text: "Directory hello",
  });
  const root = result.posts.find((m) => m.text === "Directory hello");
  assert.equal(root.author, "lk");
  const reply = await request(state, "nt", {
    op: "post",
    project,
    parent: root.id,
    text: "Reply",
  });
  assert.ok(reply.posts.some((m) => m.parent === root.id));
  assert.ok(
    !(await request(state, "th")).posts.some((m) => m.project === project),
  );
  assert.ok(
    !(await request(state, "lk")).projects.some((p) => p.id === "head"),
  );
  await request(state, "rm", { op: "post", project, text: "Third party" }, 400);
});

test("profiles list assigned work once, omit finished tasks and refuse inactive or unknown IDs", async () => {
  const state = setup();
  const view = await request(state, "th");
  const visible = view.tasks.find((t) => t.id === "t0");
  visible.studioAssignees = ["nt", "si", "si"];
  assert.equal(
    memberWork(view, "si").tasks.filter((t) => t.id === "t0").length,
    1,
  );
  assert.ok(
    !memberWork(view, "nt").tasks.some(
      (t) => t.title === "Deliver homepage artwork",
    ),
  );
  assert.ok(
    directoryGroups(view, "Animation", "nadia artist").some(
      ([label, keys]) => label === "Artist" && keys.join() === "nt",
    ),
  );
  assert.equal(directoryGroups(view, "Paint", "Nadia").length, 0);
  assert.equal(memberWork(view, "constructor"), null);
  const limited = await request(state, "lk");
  delete limited.assignedCounts;
  assert.deepEqual(memberWork(limited, "nt"), {
    tasks: [],
    total: 0,
    complete: false,
  });
  limited.people.nt.active = false;
  assert.equal(memberWork(limited, "nt"), null);
});

test("supervising one person on an excluded branch does not expose an unrelated child", async () => {
  const d = setup();
  const audio = d.projects.find((p) => p.id === "audio");
  audio.members.push("lk");
  audio.rules = { "user:si": "exclude" };
  d.projects.push({
    id: "other",
    name: "Independent",
    parent: "audio",
    members: [],
    rules: { "team:Animation": "allow" },
    phases: ["Plan", "Done"],
    done: "Done",
  });
  d.organization.teams.find((t) => t.id === "Animation").members.push("si");
  const s = await request(d, "si");
  assert.ok(s.projects.some((p) => p.id === "audio"));
  assert.ok(!s.projects.some((p) => p.id === "other"));
  assert.equal(
    d.projects.find((p) => p.id === "audio").rules["user:si"],
    "exclude",
  );
});

test("only the last report removes supervision, while disabling the lead removes their access", async () => {
  const state = setup();
  const org = state.organization;
  org.people.nt.supervisor = "si";
  const audio = state.projects.find((p) => p.id === "audio");
  audio.members.push("lk");
  const canSee = async () =>
    (await request(state, "si")).projects.some((p) => p.id === "audio");
  assert.ok(await canSee());
  org.people.lk.supervisor = "aa";
  assert.ok(await canSee());
  org.people.nt.supervisor = "aa";
  assert.ok(!(await canSee()));
  org.people.nt.supervisor = "si";
  org.people.si.active = false;
  const admin = await request(state, "th");
  assert.ok(
    !admin.projects.find((p) => p.id === "audio").participants.includes("si"),
  );
});

test("service admin previews include a missing supervisor in the same reviewed project grant", async () => {
  const d = await request(setup(), "th");
  delete d.browserDemo;
  const rules = { "team:Paint": "allow" };
  const reviewed = projectRules(d, "audio", rules);
  assert.deepEqual(reviewed, { "team:Paint": "allow", "user:si": "allow" });
  assert.deepEqual(rules, { "team:Paint": "allow" });
  assert.equal(
    accessRows(d, "project", "audio", rules).find((r) => r.key === "user:si")
      .effective.ok,
    true,
  );
  assert.deepEqual(
    projectRules(d, "audio", { "user:lk": "allow", "user:si": "deny" }),
    { "user:lk": "allow", "user:si": "deny" },
  );
  assert.deepEqual(projectRules(d, "audio", { "user:rm": "allow" }), {
    "user:rm": "allow",
  });
  assert.deepEqual(
    projectRules({ ...d, browserDemo: true }, "audio", rules),
    rules,
  );
});
