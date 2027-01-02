// @ts-check
// Storyboard as a standalone file belongs to SceneFlow. A Cutroom
// storyboard always carries its own parent ID in the editor URL.
export function studioFor(tool) {
  return [
    "SceneFlow",
    "Edit",
    "Storyboard",
    "Feedback",
    "View",
    "Animatic",
  ].includes(tool)
    ? "SceneFlow"
    : "Cutroom";
}
export function studioIndex(page, scope) {
  return (
    (page === "Cutroom" || page === "SceneFlow" || page === "Canvas") &&
    (!scope ||
      scope === "General" ||
      scope === "Shared" ||
      /^[pd]:/.test(scope))
  );
}
export function collectionRoute(tool, scope) {
  const page = studioFor(tool);
  return tool === page ? [page, scope] : [page, scope, "Files"];
}
// Migrate old hashes without adding a redundant entry to browser history.
export function deskRedirect(page, section, person, me) {
  if (page === "Projects" && person === "Creative")
    return ["Cutroom", "p:" + section];
  if (page === "Resources" && section === "Modules")
    return ["Resources", "Creative files"];
  if (page === "Modules") {
    const family = studioFor(person);
    const root = [family, section || "General"];
    return person && !["Overview", family].includes(person)
      ? [...root, person]
      : root;
  }
  if (studioIndex(page, section)) return null;
  if (
    ["Moodboard", "Cutroom", "SceneFlow", "Storyboard"].includes(page) &&
    (!person || person === "Overview")
  ) {
    const root = [studioFor(page), section ? "p:" + section : "General"];
    if (page === "Moodboard") return [...root, "Mood board"];
    if (page === "Storyboard") return [...root, "Storyboard"];
    return root;
  }
  if (page === "Library" || page === "Asset Browser")
    return ["Resources", "Library"];
  if (page === "Supervisor")
    return ["Admin", "Supervisor", section, person].filter(Boolean);
  if (page !== "Dashboard") return null;
  if (section === "Supervisor") return ["Admin", "Supervisor"];
  const tab = section === "Delivery" ? "Performance" : "Week";
  return person && person !== "Overview" && person !== me
    ? ["Admin", "Supervisor", tab, person]
    : ["My tasks", tab];
}
export function canSupervise(d) {
  return !!(
    d.rights.includes("manage") ||
    d.reviewer ||
    Object.keys(d.summaries).some((k) => k !== d.user && d.people[k])
  );
}
export function projectTrail(projects, project) {
  const chain = [],
    seen = new Set();
  let next = project;
  while (next && !seen.has(next)) {
    const item = projects.find((p) => p.id === next);
    if (!item) break;
    seen.add(next);
    chain.unshift(item);
    next = item.parent;
  }
  return chain;
}
