// @ts-check
// Migrate old hashes without adding a redundant entry to browser history.
export function deskRedirect(page, section, person, me) {
  if (page === "Projects" && person === "Creative")
    return ["Modules", "p:" + section];
  if (
    ["Moodboard", "Cutroom", "SceneFlow", "Storyboard"].includes(page) &&
    (!person || person === "Overview")
  )
    return [
      "Modules",
      section ? "p:" + section : "General",
      page === "Moodboard" ? "Mood board" : page,
    ];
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
