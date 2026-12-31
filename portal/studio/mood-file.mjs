// @ts-check
// The Portal stores project board IDs separately from scripts. Use those
// same IDs and media versions with the Modules writer's Freeform board.
import * as Y from "yjs";

export function moodParams(board, as, card) {
  // Earlier message links escaped the entire selection as a single card ID.
  if (card && /^[\w-]+%3f/i.test(card)) {
    try {
      card = decodeURIComponent(card);
    } catch {
      /* malformed legacy link */
    }
  }
  const [id, query] = (card || "").split("?");
  const params = new URLSearchParams({
    as,
    project: board.project,
    scope: "p/" + board.project,
    module: "writer",
    board: "main",
    portalMood: board.id,
    ...(id ? { card: id } : {}),
  });
  const selection = new URLSearchParams(query);
  for (const key of ["board", "folder", "boardMode", "discussion"])
    if (selection.get(key)) params.set(key, selection.get(key));
  return params;
}

function encode(doc) {
  const bytes = Y.encodeStateAsUpdate(doc);
  let raw = "";
  for (let i = 0; i < bytes.length; i += 8192)
    raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(raw);
}

function oldItems({ board, doc }) {
  return (
    doc?.present?.items ??
    (board.images || []).map(({ image, file, version }) => ({
      id: image,
      kind: "image",
      image: { assetVersionId: file + ":" + version },
    }))
  );
}

const owner = JSON.stringify(["Scene", "@project-mood-board"]);
export function readMood(record, resources, departments = []) {
  const { board, doc } = record;
  if (doc?.writer?.update) {
    // Older Writer snapshots may already contain merged legacy discussions.
    // Mark these before showing a prompt, without copying the discussion text.
    const merged = oldItems(record).filter(item =>
      item.messages?.some(message => !message.projectPost),
    );
    if (!merged.length) return doc.writer;
    const writer = new Y.Doc();
    try {
      Y.applyUpdate(writer, Uint8Array.from(atob(doc.writer.update), c => c.charCodeAt(0)));
      let changed = false;
      const cards = writer.getMap("projectMoodPlacements");
      for (const item of merged) {
        const row = cards.get(item.id);
        if (row?.get("kind") === "note" && !row.get("mergedComments")) {
          row.set("mergedComments", true);
          changed = true;
        }
      }
      return changed ? { ...doc.writer, update: encode(writer) } : doc.writer;
    } finally {
      writer.destroy();
    }
  }
  const d = new Y.Doc();
  d.getMap("meta").set("title", board.name);
  d.getMap("meta").set("sceneNumbers", true);
  const block = new Y.Map();
  block.set("type", "Scene Heading");
  block.set("sceneNumber", "1");
  block.set("id", crypto.randomUUID());
  block.set("text", new Y.Text("INT. "));
  d.getArray("blocks").push([block]);
  for (const name of departments)
    if (
      !/^locations?$/i.test(name.trim()) &&
      !["Cast", "Props", "Locations", "Overall", "Scenes"].includes(name)
    )
      d.getMap("breakdownCategories").set(name.toUpperCase(), name);
  const cards = d.getMap("projectMoodPlacements");
  const gallery = d.getMap("referenceGallery");
  const items = oldItems(record);
  const folders = new Set(
    items.filter((i) => i.kind === "collection").map((i) => i.id),
  );
  const boardPreviews = [];
  for (const [index, item] of items.entries()) {
    const { id, image } = item;
    const file = image && resources.find((f) => f.id === image.assetVersionId);
    const src =
      file?.url || (/^data:image\//.test(image?.src) ? image.src : "");
    const folder = folders.has(item.parentId) ? item.parentId : "";
    const kind = src ? "reference" : folders.has(id) ? "folder" : "note";
    const text = [
      item.title,
      item.text,
      item.url,
      item.date,
      ...(item.todos || []).map((t) => (t.done ? "☑ " : "☐ ") + t.text),
      ...(item.messages || [])
        .filter((m) => !m.projectPost)
        .map((m) => m.author + " · " + m.text),
      image && !src ? image.name || "Image unavailable" : "",
    ]
      .filter(Boolean)
      .join("\n");
    const row = new Y.Map();
    const x = item.x ?? 64 + (index % 3) * 305,
      y = item.y ?? 64 + Math.floor(index / 3) * 245;
    const values = {
      kind,
      x,
      y,
      folder,
      width: item.width || 260,
      text: new Y.Text(text),
    };
    if (kind === "note" && item.messages?.some(m => !m.projectPost))
      row.set("mergedComments", true);
    if (item.projectRef) row.set("portalSource", item.projectRef);
    if (src) {
      const photo = new Y.Map();
      for (const [k, v] of Object.entries({
        owner,
        src,
        stage: "Concept",
        name: file?.name || image.name || "Reference",
        added: file?.at || 0,
        titleText: new Y.Text(),
        captionText: new Y.Text(text),
      }))
        photo.set(k, v);
      gallery.set(id, photo);
      Object.assign(values, {
        key: owner,
        imageId: id,
        fallback: file?.name || image.name || "Reference",
      });
    }
    for (const [k, v] of Object.entries(values)) row.set(k, v);
    cards.set(id, row);
    boardPreviews.push({
      id,
      folder,
      board: "main",
      x,
      y,
      label: text || file?.name || kind,
      image: src,
    });
  }
  const update = encode(d);
  d.destroy();
  return {
    update,
    items: [],
    rows: [],
    connected: true,
    inventory: true,
    boardPreviews,
  };
}

export function moodAction(record, body, resources) {
  const { doc, board } = record;
  const expected = doc?.revision || 0;
  if (body.revision !== expected)
    throw Object.assign(Error("A newer edit exists. Reopen the board."), {
      status: 409,
    });
  if (!body.data?.update || !Array.isArray(body.data.boardPreviews))
    throw Error("The board did not finish saving.");
  const originals = new Map(oldItems(record).map((item) => [item.id, item]));
  // Keep the projection used by existing file, task and picture links.
  const items = body.data.boardPreviews.map((card) => {
    const original = originals.get(card.id);
    const file = card.generated
      ? resources.find((r) => r.id === card.generated.file + ":" + card.generated.version)
      : card.image && resources.find((r) => r.url === card.image);
    if (card.generated && !file) throw Error("Refresh the board before attaching this image.");
    return {
      ...original,
      id: card.id,
      x: card.x,
      y: card.y,
      ...(card.portalSource
        ? { kind: "link", projectRef: card.portalSource }
        : {}),
      ...(file
        ? {
            kind: "image",
            image: { ...original?.image, assetVersionId: file.id },
          }
        : {}),
    };
  });
  return {
    op: "creative",
    project: board.project,
    id: board.id,
    expected,
    doc: {
      ...doc,
      revision: expected + 1,
      title: board.name,
      present: { connections: [], ...doc?.present, items },
      writer: body.data,
    },
  };
}
