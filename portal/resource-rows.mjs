// @ts-check
import { canLinkAsset } from "./production.mjs";

// Combine the current account's projections only. A linked copy keeps its own
// project, versions and discussion. The Library filter always opens the source.
export function resourceRows(d, project = "", type = "", query = "") {
  const rows = [],
    linked = new Set(),
    titles = new Map();
  const needle = query.trim().toLowerCase();
  const matches = (...parts) => parts.join(" ").toLowerCase().includes(needle);
  const space = project && "p:" + project;
  const locations = new Map([
    ...d.projects.map((p) => ["p:" + p.id, p.path]),
    ...d.teams.map((t) => ["d:" + t.id, t.name]),
  ]);
  const library = new Map(!process.env.KHP_AUTH && d.deployed ? [] : d.library.map((a) => [a.id, a]));
  for (const t of d.tasks)
    if (t.file) titles.set(t.file, [...(titles.get(t.file) || []), t.title]);
  if (!type || type === "File")
    for (const f of d.files) {
      if (project && project !== f.project) continue;
      const key = process.env.KHP_AUTH && !f.project ? "General" : "p:" + f.project,
        location = key === "General" ? "General" : locations.get(key),
        asset = library.get(f.asset);
      if (asset) linked.add(asset.id);
      if (
        matches(
          f.name,
          location,
          asset?.name,
          asset?.folder,
          ...(titles.get(f.id) || []),
        )
      )
        rows.push({
          kind: "File",
          id: f.id,
          name: f.name,
          space: key,
          location,
        });
    }
  for (const [key, scope] of Object.entries(d.spaces)) {
    if (space && key !== space) continue;
    const location = locations.get(key);
    for (const r of scope.entries) {
      if (!["Link", "Note"].includes(r.kind) || (type && r.kind !== type))
        continue;
      if (matches(r.name, r.text, location, r.url))
        rows.push({ ...r, space: key, location });
    }
  }
  if (!type || type === "Library asset")
    for (const asset of library.values()) {
      if (linked.has(asset.id)) continue;
      if (
        project &&
        (!canLinkAsset(d, project, asset.id) ||
          !d.refs.some((r) => r.project === project && r.asset === asset.id))
      )
        continue;
      if (matches(asset.name, asset.folder, asset.type))
        rows.push({
          kind: "Library asset",
          id: asset.id,
          name: asset.name,
          space: "library",
          location: asset.folder,
        });
    }
  return rows;
}
