import { test } from "node:test";
import assert from "node:assert/strict";
import { resourceRows } from "./resource-rows.mjs";
const d = {
  projects: [{ id: "p", path: "Studio / Show" }],
  teams: [],
  spaces: {
    "p:p": {
      entries: [
        {
          kind: "Link",
          name: "Art reference",
          id: "ref",
          url: "https://example.com",
        },
        { kind: "Note", name: "Deadline", id: "n", text: "Friday" },
      ],
    },
  },
  library: [
    { id: "a", name: "Mood.png", folder: "Characters" },
    { id: "b", name: "Plan.pdf", folder: "Production" },
  ],
  files: [{ id: "f", name: "Copy.png", asset: "a", project: "p" }],
  refs: [{ asset: "a", project: "p" }],
  tasks: [{ file: "f", title: "Print poster" }],
};
test("All resources includes unlinked library assets, files, notes and links without duplicate sources", () => {
  assert.deepEqual(
    resourceRows(d).map((x) => x.id),
    ["f", "ref", "n", "b"],
  );
  for (const [query, id] of [
    ["CHARACTERS", "f"],
    ["Print poster", "f"],
    ["Studio / Show", "f"],
    ["friday", "n"],
    ["EXAMPLE", "ref"],
    ["production", "b"],
  ])
    assert.equal(resourceRows(d, "", "", query)[0].id, id);
  assert.deepEqual(
    resourceRows(d, "", "Library asset").map((r) => r.id),
    ["a", "b"],
  );
});
test("Project filtering respects project references and deployed mode omits the sample library", () => {
  assert.deepEqual(
    resourceRows(d, "p", "Library asset").map((x) => x.id),
    ["a"],
  );
  assert.equal(
    resourceRows({ ...d, deployed: true }, "", "Library asset").length,
    0,
  );
  assert.equal(
    resourceRows(
      { ...d, library: [], restrictedLibrary: true },
      "",
      "",
      "Characters",
    ).length,
    0,
  );
});
