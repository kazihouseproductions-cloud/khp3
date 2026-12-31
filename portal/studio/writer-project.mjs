// The same asset key can occur in several scripts and boards in one project.
// Retain the flat directory used by the folder and resource pickers.
export function writerIndex(previous, items, documentId, moodboard, legacy) {
  const rows = items.map(
    ({
      id,
      assetKey,
      name,
      category,
      description,
      anchor,
      anchors,
      pictures,
      card,
      imageId,
      board,
      boardMode,
      folder,
    }) => ({
      id,
      assetKey,
      name,
      category,
      description,
      anchor,
      anchors,
      pictures,
      card,
      imageId,
      board,
      boardMode,
      folder,
      ...(documentId
        ? { writerDocument: documentId, portalBoard: documentId }
        : {}),
      ...(moodboard ? { moodboard: true } : {}),
    }),
  );
  const own = (i) => {
    const id = i.writerDocument || i.portalBoard;
    return id ? id === documentId : legacy;
  };
  const insert = previous.findIndex(own);
  const others = previous.filter((i) => !own(i));
  others.splice(insert < 0 ? others.length : insert, 0, ...rows);
  return others;
}

export function writerPictures(pictures, known = []) {
  const seen = new Set(known.map((p) => p.url));
  return (pictures || []).filter((p) => {
    if (
      !/^\/media\/[\da-f-]{36}$/i.test(p?.url) ||
      (p.type && !p.type.startsWith("image/")) ||
      seen.has(p.url)
    )
      return false;
    seen.add(p.url);
    return true;
  });
}

// Keep independent planning edits. A source change controls only fields that
// still reflect the preceding source snapshot, never the review decision.
export function applyWriterPlan(task, item, people, stageName, stageKey) {
  const old = task.origin;
  const same = (after, before) => (after ?? "") === (before ?? "");
  const follows = (key, field = key) =>
    !same(item[key], old[key]) && same(task[field], old[key]);
  if (item.name && follows("name", "title")) task.title = item.name;
  if (follows("description", "caption")) task.caption = item.description || "";
  if (follows("owner") && item.owner && people.includes(item.owner)) {
    task.assignees = [item.owner];
    task.owner = item.owner;
    if (task.owner) task.assignedDept = task.subteamId = "";
  }
  const date = (key) =>
    follows(key) && (!item[key] || /^\d{4}-\d{2}-\d{2}$/.test(item[key]))
      ? item[key] || ""
      : task[key];
  const start = date("start"),
    due = date("due");
  if (!due || !start || start <= due) {
    task.start = start;
    task.due = due;
  }
  if (
    item.stage !== "Complete" &&
    item.stage !== old.stage &&
    same(stageName(task.stage), old.stage)
  )
    task.stage = item.stage ? stageKey(item.stage) : "";
}
