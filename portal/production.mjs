import {
  boardRef,
  sceneRef,
  refKey,
  describe,
  resolveReference,
  locateFrame,
  cueTime,
  moment,
} from "./creative-links.mjs";
export { locateFrame };

export const categories = [
  "Reference",
  "Cast",
  "Props",
  "Locations",
  "Artwork",
];
export const canLinkAsset = (v, project, asset) =>
  !v.restrictedLibrary ||
  v.refs.some((r) => r.asset === asset && r.project === project);
// Use only canonical same-project IDs from the viewer's current workspace.
export function projectCards(d, project) {
  const cards = d.tasks
    .filter((t) => t.project === project)
    .map((t) => ({
      target: { kind: "Task", id: t.id },
      title: t.title,
      detail: t.phase,
      owner: t.owner,
    }));
  for (const board of d.boards.filter((b) => b.project === project)) {
    for (const scene of board.scenes || [])
      cards.push({
        target: sceneRef(board, scene),
        title: scene.heading,
        detail: board.name,
      });
    for (const shot of board.shots || [])
      cards.push({
        target: moment(board, shot),
        title: board.name + " · " + shot.shot,
        detail: "V" + shot.take + " · " + shot.stage,
      });
  }
  return cards;
}
export function linkedCards(d, target) {
  return d.boards.flatMap((b) =>
    (b.pins || [])
      .filter((p) => matchesSource(target, p.target))
      .map((p) => ({ ...boardRef(b), card: p.card })),
  );
}
export function taskSources(d, t) {
  // Keep feedback attached to the task ahead of media inherited from a script scene.
  const direct = [...(d.taskReferences?.[t.id] || [])].reverse();
  const refs = distinct([
    ...direct.filter((r) => r.feedback),
    ...direct.filter((r) => !r.feedback),
    ...direct.flatMap((r) => related(d, r)),
    ...linkedCards(d, { kind: "Task", id: t.id }),
  ]);
  return refs.filter((r) => {
    if (r.kind === "Moodboard" && !r.card && !r.image)
      return !refs.some((x) => x.id === r.id && (x.image || x.card));
    if (r.clip && !r.feedback)
      return !refs.some((x) => x.feedback && matchesSource(x, r));
    return true;
  });
}
export function pinsForBoard(d, b, doc) {
  return (doc?.present?.items || []).flatMap((item) => {
    if (
      item?.kind !== "link" ||
      !item.projectRef ||
      typeof item.id !== "string"
    )
      return [];
    const r = item.projectRef;
    if (r.kind === "Task")
      return d.tasks.some((t) => t.id === r.id && t.project === b.project)
        ? [{ card: item.id, target: { kind: "Task", id: r.id } }]
        : [];
    if (r.kind === "SceneFlow" && r.clip) {
      const flow = d.boards.find(
        (x) => x.type === r.kind && x.id === r.id && x.project === b.project,
      );
      const shot = flow?.shots.find((x) => x.clip === r.clip);
      return shot ? [{ card: item.id, target: moment(flow, shot) }] : [];
    }
    if (r.kind !== "Cutroom" || !r.scene) return [];
    try {
      return [{ card: item.id, target: resolveReference(d, b.project, r) }];
    } catch {
      return [];
    }
  });
}
export function referenceTitle(d, r) {
  const { label, b } = describe(d, r);
  if (!r.clip) return "Review " + label;
  const x = locateFrame(b, r);
  return [
    x.shot,
    x.take && "V" + x.take,
    cueTime(x.archived ? r.sourceTime : x.at),
    r.note?.trim() || "Review shot",
  ]
    .filter(Boolean)
    .join(" · ")
    .slice(0, 150);
}
export function matchesSource(target, ref) {
  if (!target || !ref || target.id !== ref.id || target.kind !== ref.kind)
    return false;
  if (target.card) return target.card === ref.card;
  if (target.scene) return target.scene === ref.scene;
  if (target.image && ref.pin?.source_id && !ref.file)
    return target.image===ref.pin.source_id;
  if (target.image) return refKey(target) === refKey(ref);
  if (target.clip) {
    if(ref.pin?.source_id && !ref.file)return target.clip===ref.pin.source_id && Math.round(target.at*24)===ref.pin.frame;
    if (
      target.clip !== ref.clip ||
      target.file !== ref.file ||
      target.version !== ref.version
    )
      return false;
    if (target.feedback && ref.feedback)
      return target.feedback === ref.feedback;
    return Math.abs(target.sourceTime - ref.sourceTime) < 1e-6;
  }
  if (target.kind === "File")
    return target.version == null || target.version === ref.version;
  return true;
}
export const distinct = (refs) => [
  ...new Map(refs.map((r) => [refKey(r), r])).values(),
];
export function shotTasks(d, board, clip) {
  // A revision stays on the shot even after a new version becomes active.
  const onShot = (x) =>
    x.kind === board.type && x.id === board.id && x.clip === clip;
  return d.tasks.filter(
    (t) =>
      t.project === board.project &&
      (d.taskReferences[t.id] || []).some(
        (x) => onShot(x) || (x.scene && related(d, x).some(onShot)),
      ),
  );
}
export function deliveryTakes(d, t) {
  const refs = (d.taskReferences[t.id] || []).flatMap((r) =>
    r.scene ? related(d, r) : [r],
  );
  const shots = [];
  for (const b of d.boards.filter(
    (b) => b.project === t.project && b.type === "SceneFlow",
  ))
    for (const c of b.shots || [])
      if (refs.some((r) => r.id === b.id && r.clip === c.clip))
        shots.push(moment(b, c));
  return shots;
}
export function filePlaces(d, file, version) {
  const pins = related(d, { kind: "File", id: file.id, version });
  const uses = (x) => x.file === file.id && x.version === version;
  for (const b of d.boards.filter((x) => x.project === file.project)) {
    for (const img of b.images || [])
      if (uses(img)) pins.push({ ...boardRef(b), ...img });
    for (const c of b.shots || []) if (uses(c)) pins.push(moment(b, c));
  }
  return distinct(pins);
}
// Links hold project-scoped references. They never copy images or clips into a second editor.
export function related(d, r) {
  const result = [];
  for (const edge of d.connections || []) {
    if (matchesSource(r, edge.from)) result.push(edge.to);
    if (matchesSource(r, edge.to)) result.push(edge.from);
  }
  for (const b of d.boards) {
    if (b.type !== "Cutroom") continue;
    for (const s of b.scenes || []) {
      const scene = sceneRef(b, s);
      if (matchesSource(r, scene)) result.push(...s.refs);
      if (s.refs.some((x) => matchesSource(r, x))) result.push(scene);
    }
  }
  return distinct([...result, ...linkedCards(d, r)]);
}
export function sceneItems(d, r) {
  return (d.connections || []).flatMap((e) => {
    const item = matchesSource(r, e.from)
      ? e.to
      : matchesSource(r, e.to)
        ? e.from
        : null;
    return item ? [{ ...item, category: e.category, connection: e.id }] : [];
  });
}
export function scriptItems(d, script) {
  const items = new Map();
  for (const s of script.scenes || []) {
    const refs = [
      ...s.refs.map((x) => ({ ...x, category: "Reference" })),
      ...sceneItems(d, sceneRef(script, s)),
    ];
    for (const ref of refs) {
      const key = ref.category + refKey(ref);
      if (!items.has(key))
        items.set(key, { key, ref, category: ref.category, scenes: [] });
      const list = items.get(key).scenes;
      if (!list.includes(s)) list.push(s);
    }
  }
  return [...items.values()];
}
export function panelFor(edge) {
  const [art, shot] = edge.from.image
    ? [edge.from, edge.to]
    : [edge.to, edge.from];
  if (!art.image || !shot.clip) return;
  return { id: edge.id, art, shot, caption: edge.caption || "" };
}
export function visibleStoryboard(d, project) {
  if (d.projects?.find((p) => p.id === project)?.moduleRights?.story === "Off")
    return [];
  const saved = d.storyboards?.find((b) => b.project === project);
  const seen = new Set(saved?.seenEdges || []);
  const extra = projectPanels(d, project)
    .filter((e) => !seen.has(e.id))
    .map(({ id, art, shot, caption }) => ({
      id,
      shot: "shot-" + id,
      name: shot.shot,
      caption,
      file: art.file,
      version: art.version,
      duration: 2,
      clip: shot.clip,
    }));
  // A single edit shot may have several panels linked to it.
  const seed = projectPanels(d, project);
  for (const p of extra)
    p.shot =
      saved?.panels.find((i) => i.clip === p.clip)?.shot ||
      "shot-" + seed.find((e) => e.shot.clip === p.clip).id;
  return [...(saved?.panels || []), ...extra];
}
export function projectPanels(d, project) {
  return (d.connections || [])
    .filter((e) => e.project === project)
    .map(panelFor)
    .filter(Boolean);
}
export function connectionKey(a, b) {
  const stable = (x) => refKey(x.clip ? { ...x, at: x.sourceTime } : x);
  return JSON.stringify([stable(a), stable(b)].sort());
}
export function changeProduction(d, v, p, a, u, now) {
  if (!p) throw Error("Open an accessible project first.");
  const owned = (e) => e.project === p.id;
  const find = (id) => d.connections?.find((e) => owned(e) && e.id === id);
  const event = { project: p.id, by: u, at: now };
  if (a.op === "useAsset") {
    const asset = v.library.find((x) => x.id === a.asset);
    if (!asset || !canLinkAsset(v, p.id, asset.id))
      throw Error("This Library item is unavailable in this project.");
    if (!d.refs.some((r) => owned(r) && r.asset === asset.id))
      d.refs.push({ ...event, asset: asset.id });
    if (d.files.some((f) => owned(f) && f.asset === asset.id)) return;
    let name = asset.name;
    const used = new Set(
      d.files.filter(owned).map((f) => f.name.toLowerCase()),
    );
    for (let i = 1; used.has(name.toLowerCase()); i++)
      name = "Library " + i + " · " + asset.name;
    d.files.unshift({
      id: crypto.randomUUID(),
      project: p.id,
      name,
      asset: asset.id,
      versions: [{ owner: u, at: now, src: asset.src }],
    });
    return;
  }
  if (a.op === "connectWork") {
    const resolve = (r) => {
      if (r?.kind === "File" && !v.files.some((f) => owned(f) && f.id === r.id))
        throw Error("Use a file from this project.");
      const x = resolveReference(v, p.id, r, true);
      if (
        x.clip &&
        !x.feedback &&
        r.sourceTime != null &&
        Math.abs(x.sourceTime - r.sourceTime) > 1e-6
      )
        throw Error(
          "The clip moved. Open the source again to choose the frame.",
        );
      return x;
    };
    const from = resolve(a.from),
      to = resolve(a.to);
    if (from.id === to.id && from.kind === to.kind)
      throw Error("Choose a different source.");
    const key = connectionKey(from, to);
    if (
      (d.connections || []).some(
        (e) => owned(e) && connectionKey(e.from, e.to) === key,
      )
    )
      return;
    if (
      related(v, from).some((r) => refKey(r) === refKey(to)) &&
      (from.scene || to.scene)
    )
      throw Error("This is already linked to the scene.");
    const category = a.category || "Reference";
    if (!categories.includes(category))
      throw Error("Select an asset category.");
    const caption =
      typeof a.caption === "string" ? a.caption.trim().slice(0, 160) : "";
    (d.connections ??= []).push({
      id: crypto.randomUUID(),
      ...event,
      from,
      to,
      category,
      caption,
    });
    return;
  }
  const edge = find(a.id);
  if (!edge || (edge.by !== u && !p.managers.includes(u)))
    throw Error("Only the link owner or project manager can change it.");
  if (a.op === "captionPanel") {
    if (
      !panelFor(edge) ||
      typeof a.caption !== "string" ||
      a.caption.length > 160
    )
      throw Error("Use a caption of up to 160 characters.");
    edge.caption = a.caption.trim();
    return;
  }
  if (a.op === "disconnectWork") {
    d.connections = d.connections.filter((e) => e !== edge);
    return;
  }
  if (a.op === "movePanel") {
    const panels = projectPanels(d, p.id);
    const index = panels.findIndex((e) => e.id === a.id);
    if (index < 0 || ![1, -1].includes(a.step) || !panels[index + a.step])
      throw Error("Panel position unavailable.");
    const other = find(panels[index + a.step].id);
    const first = d.connections.indexOf(edge),
      second = d.connections.indexOf(other);
    d.connections[first] = other;
    d.connections[second] = edge;
    return;
  }
  throw Error("Unknown creative action.");
}
