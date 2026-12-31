// @ts-check
import { openWorkspace } from "../qboard-store.mjs";
import { groupDocument } from "../module-groups.mjs";

// The project API has a single storyboard slot. Never overwrite it with a
// second group's panels. Use a separate browser record until per-board
// revisions are supported by the service.
export function storyNamespace(d, project, id, write) {
  const board = d.boards.find((b) => b.id === id && b.project === project);
  const rights = d.projects.find((p) => p.id === project)?.moduleRights;
  const level = board?.type === "Cutroom" ? rights?.writer : rights?.flow;
  if (
    !board ||
    !groupDocument(d, board) ||
    !["Edit", "View"].includes(rights?.story) ||
    !["Edit", "View"].includes(level) ||
    (rights.tabs && !rights.tabs.includes("flow/story")) ||
    (write && (rights.story !== "Edit" || level !== "Edit"))
  )
    throw Error("This storyboard is unavailable.");
  return (
    "khp/group-story/v1/" +
    JSON.stringify([
      d.browserDemo ? "demo" : d.deployed ? "protected" : "preview",
      d.deployed ? d.user : null,
      project,
      id,
    ])
  );
}
export function applyStory(previous, body) {
  const current = previous.story || { revision: 0, data: { shots: [] } };
  if (!body) return current;
  if (body.revision !== current.revision)
    throw Object.assign(
      Error("A newer storyboard was saved. Reopen this group."),
      { status: 409 },
    );
  if (!Array.isArray(body.data?.shots))
    throw Error("Check the storyboard panels.");
  return { revision: current.revision + 1, data: body.data };
}
export async function groupStory(d, project, id, body) {
  const namespace = storyNamespace(d, project, id, !!body);
  const store = await openWorkspace(namespace, () => {});
  try {
    if (!body) return applyStory(await store.transact(), null);
    const next = await store.transact((previous) => ({
      ...previous,
      story: applyStory(previous, body),
    }));
    return next.story;
  } finally {
    store.close();
  }
}
