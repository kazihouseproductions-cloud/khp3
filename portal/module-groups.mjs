// @ts-check
import { catalogItems, moduleQuery, localRole } from "./module-model.mjs";
import { studioFor } from "./workspace-navigation.mjs";
import { studioRoute } from "./studio/routes.mjs";

// The same label can lead to different editors. Always resolve it against
// the parent, never against the first project document of that type.
const tools = {
  Cutroom: {
    Script: "write",
    Storyboard: "mood",
    "Mood board": "mood",
    Sheets: "documents",
    Word: "documents",
    Slides: "documents",
    "Studio inventory": "production",
    "Picture breakdown": "production",
    Organizer: "production",
  },
  SceneFlow: {
    Storyboard: "story",
    Edit: "edit",
    Feedback: "review",
    View: "view",
  },
};
export const groupKinds = Object.keys(tools);
export function groupViews(type, rights = null) {
  if (!groupKinds.includes(type)) return [];
  const module = type === "Cutroom" ? "writer" : "flow";
  const level = rights?.[module];
  if (rights && !["Edit", "View"].includes(level)) return [];
  return Object.keys(tools[type]).filter((view) => {
    const tab = tools[type][view];
    if (tab === "story" && rights?.story === "Off") return false;
    if (level === "View" && tab === "edit") return false;
    return !rights?.tabs || rights.tabs.includes(module + "/" + tab);
  });
}
export function groupQuery(type, view) {
  if (!groupViews(type).includes(view))
    throw Error("Choose a tool in this group.");
  if (type === "SceneFlow")
    return {
      module: "flow",
      mode: view === "Feedback" ? "review" : view.toLowerCase(),
    };
  if (view === "Storyboard") return { module: "writer", board: "storyboard" };
  return moduleQuery(view);
}
export function groupRoute(item, view) {
  const args = groupQuery(item.tool, view);
  if (item.local) return ["Module", item.id, view];
  const b = item.board;
  return studioRoute({
    ...args,
    project: b.project,
    [args.module === "writer" ? "script" : "flow"]: b.id,
  });
}
// Legacy launchers only point at the first board. Their real documents
// already have their own entries, so they must not become duplicate groups.
export function groupsFor(d, db, scope, filter = "", query = "", family = "") {
  const groups = [],
    singles = [];
  const search = query.trim().toLowerCase();
  const matches = (s) => s.toLowerCase().includes(search);
  for (const row of catalogItems(d, db, scope)) {
    if (
      row.launcher ||
      row.board?.canvas ||
      row.board?.checkingCanvas ||
      row.board?.canvasError ||
      (family && studioFor(row.tool) !== family)
    )
      continue;
    if (!groupKinds.includes(row.tool)) {
      if (
        (!filter || row.tool === filter) &&
        matches(row.name + " " + row.tool)
      )
        singles.push(row);
      continue;
    }
    const project = d.projects.find(
      (p) => p.id === (row.board?.project || scope.slice(2)),
    );
    const role = row.local ? localRole(row, d.user) : null;
    const readOnly = role ? !["Owner", "Editor"].includes(role) : false;
    const rights = row.local
      ? readOnly
        ? { writer: "View", flow: "View", story: "View" }
        : null
      : project?.moduleRights;
    const views = groupViews(row.tool, rights);
    if (
      !views.length ||
      (filter && filter !== row.tool && !views.includes(filter))
    )
      continue;
    if (!matches([row.name, row.tool, ...views].join(" "))) continue;
    groups.push({ ...row, views });
  }
  return { groups, singles };
}

// Existing project storyboards continue to use their saved script/flow pair.
// New full-editor directory entries own a separate set of storyboard panels.
export function groupDocument(d, board) {
  if (!board || !groupKinds.includes(board.type) || board.id === "studio")
    return "";
  const story = d.storyboards?.find((s) => s.project === board.project);
  if (story?.[board.type === "Cutroom" ? "script" : "flow"] === board.id)
    return "";
  const entry = Object.values(d.spaces).some((space) =>
    space.entries?.some(
      (e) => e.kind === "Module" && e.ref === board.id && e.tool === board.type,
    ),
  );
  return entry ? board.id : "";
}
