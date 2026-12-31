import * as Y from "yjs";

// A change indicator for the UI. A production service must independently
// verify the revision, inputs, processing rights and price before accepting.
export function stamp(value) {
  let a = 17,
    b = 23;
  for (let i = 0; i < value.length; i++) {
    a = Math.imul(a ^ value.charCodeAt(i), 16777619);
    b = Math.imul(b + value.charCodeAt(i), 65599);
  }
  return (a >>> 0).toString(36) + "." + (b >>> 0).toString(36);
}
export function linkNote(doc, node, id, remove = false) {
  const links = doc.getMap("moodConnections");
  const row = doc.getMap("projectMoodPlacements").get(node);
  const key = JSON.stringify([node, id].sort());
  doc.transact(() => {
    const order = imageInputs(doc, node)
      .notes.map((n) => n.id)
      .filter((k) => k !== id);
    if (remove) {
      links.delete(key);
      const excerpts = { ...row.get("excerpts") };
      delete excerpts[id];
      row.set("excerpts", excerpts);
    } else {
      links.set(key, { from: id, to: node });
      order.push(id);
    }
    row.set("inputOrder", order);
  });
}
export function imageInputs(doc, node) {
  const cards = doc.getMap("projectMoodPlacements"),
    row = cards.get(node);
  if (!row || row.get("kind") !== "generator")
    return {
      error: "This card is no longer available.",
      notes: [],
      available: [],
    };
  const folder = row.get("folder");
  const available = [];
  for (const [id, n] of cards)
    if (
      n.get("kind") === "note" &&
      n.get("folder") === folder &&
      !n.get("deskRef") &&
      !n.get("portalSource")
    ) {
      const raw = String(n.get("text") || "");
      available.push({
        id,
        raw,
        stamp: stamp(raw),
        merged: !!n.get("mergedComments"),
      });
    }
  const incoming = new Set();
  for (const edge of doc.getMap("moodConnections").values())
    if (edge.to === node) incoming.add(edge.from);
  const ids = [
    ...new Set([
      ...(row.get("inputOrder") || []).filter((k) => incoming.has(k)),
      ...incoming,
    ]),
  ];
  let error = ids.length ? "" : "Choose a note or connect one to this card.";
  const notes = ids.map((id) => {
    const n = available.find((n) => n.id === id);
    if (!n) {
      error = "Remove the missing input or restore the note on this board.";
      return { id, text: "" };
    }
    const range = row.get("excerpts")?.[id];
    const selected =
      range?.stamp === n.stamp &&
      Number.isInteger(range.from) &&
      Number.isInteger(range.to) &&
      range.from >= 0 &&
      range.from < range.to &&
      range.to <= n.raw.length;
    const text = (
      n.merged ? (selected ? n.raw.slice(range.from, range.to) : "") : n.raw
    ).trim();
    if (!text)
      error = n.merged
        ? "Select the words to include from each imported note."
        : "Fill in or remove empty notes.";
    return { ...n, text };
  });
  const prompt = notes.map((n) => n.text).join("\n\n");
  const style = String(row.get("stylePrompt") || "");
  const aspect = row.get("aspect") || "1:1",
    quality = row.get("quality") || "Standard";
  if (
    !["1:1", "3:2", "2:3"].includes(aspect) ||
    !["Standard", "High"].includes(quality)
  )
    error = "Check aspect and quality.";
  if (prompt.length + style.length > 6000)
    error = "Shorten the prompt to 6,000 characters.";
  return {
    notes,
    available,
    prompt,
    style,
    aspect,
    quality,
    error,
    stamp: stamp(JSON.stringify([ids, prompt, style, aspect, quality])),
  };
}
export function savedInputs(doc, node) {
  if (!doc?.writer?.update) return null;
  const y = new Y.Doc();
  try {
    Y.applyUpdate(
      y,
      Uint8Array.from(atob(doc.writer.update), (c) => c.charCodeAt(0)),
    );
    const row = y.getMap("projectMoodPlacements").get(node);
    if (row?.get("kind") !== "generator") return null;
    return {
      ...imageInputs(y, node),
      requestId: row.get("imageJob"),
      revision: doc.revision,
    };
  } finally {
    y.destroy();
  }
}
