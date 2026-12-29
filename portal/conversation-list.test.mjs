import { test } from "node:test";
import assert from "node:assert/strict";
import { conversationList } from "./conversation-list.mjs";

const d = {
  projects: [
    { id: "p", name: "Project", path: "Parent / Project" },
    { id: "empty", name: "Empty", path: "Empty" },
  ],
  teams: [{ id: "v", name: "Video" }],
  contacts: ["a", "b"],
  posts: [
    { project: "p", at: 2 },
    { project: "dm:a:b", at: 5 },
    { project: "team:v", at: 4 },
    { project: "dm:a:b", at: 1 },
    { project: "unavailable", at: 8 },
  ],
};
const list = (sort, data = d) =>
  conversationList(data, "b", () => "Alex", sort, { p: true });
test("grouping keeps starred rows separate without duplicating a conversation", () => {
  const { groups } = list("Group by type");
  assert.deepEqual(
    groups.map(([key, rows]) => [key, ...rows.map(([id]) => id)]),
    [
      ["Starred", "p"],
      ["Project threads", "empty"],
      ["Team channels", "team:v"],
      ["Direct messages", "dm:a:b"],
    ],
  );
});
test("newer messages interleave types by latest activity and keep icon metadata", () => {
  const { entries, groups } = list("Newer messages");
  assert.deepEqual(groups, [["", entries]]);
  assert.deepEqual(entries, [
    ["dm:a:b", "Alex", "", "a"],
    ["team:v", "# Video"],
    ["p", "Project", "Parent / Project"],
    ["empty", "Empty", "Empty"],
  ]);
  const reply = { project: "p", at: 6, reply: "parent" };
  assert.equal(
    list("Newer messages", { ...d, posts: [...d.posts, reply] }).entries[0][0],
    "p",
  );
});
