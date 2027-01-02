// @ts-check
import {
  catalogItems,
  moduleQuery,
  localRole,
  scopes,
} from "./module-model.mjs";
import { canvasAccess } from "./canvas-model.mjs";
import { studioFor } from "./workspace-navigation.mjs";
import { studioExtra, studioRoute } from "./studio/routes.mjs";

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

// The projection has no project owner. A specific membership is a share.
// Global visibility alone is not one, so also check who owns the visible work.
export function sharedProjects(d, family, db) {
  const visible = new Set(scopes(d).map((s) => s.id));
  const global = d.rights.includes("all") || d.rights.includes("admin");
  const canvas = family === "Canvas";
  const fromAnother = (item) => item.owner && item.owner !== d.user;
  return d.projects.filter((p) => {
    const scope = "p:" + p.id;
    if (!visible.has(scope) || !p.participants.includes(d.user)) return false;
    if (
      canvas
        ? canvasAccess(p) === "Off"
        : !groupViews(family, p.moduleRights).length
    )
      return false;
    if (!global || p.members.includes(d.user)) return true;
    if (canvas)
      return d.boards.some(
        (b) => b.project === p.id && b.canvas && fromAnother(b),
      );
    const { groups, singles } = groupsFor(d, db, scope, "", "", family);
    return groups.some(fromAnother) || singles.some(fromAnother);
  });
}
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
  if (item.local) return item.filesByView?.[view] ?
    ["Module",item.filesByView[view].id,view,...studioExtra(args)] : ["Module",item.id,view];
  const b = item.filesByView?.[view] || item.board;
  if (b.type === "Moodboard") return ["Moodboard",b.project,b.id,...(view==="Storyboard"?studioExtra(args):[])];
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
    const views = row.filesByView ? Object.keys(row.filesByView) : groupViews(row.tool, rights);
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
