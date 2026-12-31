import { canvasAccess, canvasTasks, isCanvas } from "../canvas-model.mjs";
import { frontendView } from "../frontend-projection.mjs";
import { people as fallback } from "../seed.mjs";
import { can } from "../model.mjs";
import { areaCounts } from "../picture.mjs";
import { cardThreads, cardPost } from "../module-threads.mjs";
const params = new URLSearchParams(location.search);
const id = params.get("as"),
  boardId = params.get("board");
const endpoint = "/api?as=" + encodeURIComponent(id);
const person = (u) => ({
  ...(data.people || fallback)[u],
  id: u,
  role: members?.approvers?.includes(u)
    ? "Admin"
    : members?.managers?.includes(u)
      ? "Executive"
      : "Member",
});
let members;
let data, session, board, doc;
window.addEventListener("message", (e) => {
  if (
    e.origin === location.origin &&
    e.source === window.parent &&
    e.data?.type === "khp:revision" &&
    data &&
    Number.isInteger(e.data.rev) &&
    e.data.rev > data.contentRev
  )
    data.contentRev = e.data.rev;
});
export async function init() {
  const r = await fetch("/canvas?" + params);
  if (!r.ok) throw Error("This project is unavailable.");
  const record = await r.json();
  board = record.board;
  doc = record.doc;
  data = frontendView(await (await fetch(endpoint)).json());
  const project = data.projects.find((p) => p.id === board.project);
  if (!project) throw Error("This project is unavailable.");
  if (
    params.get("canvasEditor") === "1" &&
    (board.type !== "Moodboard" ||
      board.id !== boardId ||
      !isCanvas(doc) ||
      canvasAccess(project) === "Off")
  )
    throw Error("This canvas is unavailable.");
  members = project;
  session = {
    actor: person(id),
    directory: Object.keys(data.people || fallback)
      .filter((u) => can(project, u))
      .map(person),
    connections: [],
    threads: [],
    notifications: [],
    feedbackTaskMoves: [],
    detachedProjects: [],
  };
  return {
    board,
    doc,
    session,
    access: canvasAccess(project),
    tasks: canvasTasks(data, board),
    counts: areaCounts(data, board.project),
    discussion: { rev: data.rev, cards: cardThreads(data, board) },
    files: board.items
      .map((k) => data.files.find((f) => f.id === k))
      .filter(Boolean),
  };
}
export function exit() {
  if (window === parent)
    location.replace("/?as=" + encodeURIComponent(id) + "#/" + board.type);
  else parent.postMessage("khp:close", location.origin);
}
export const mediaUrl = async (key) => source(key);
export async function projectMedia(file, version) {
  const response = await fetch(endpoint);
  if (!response.ok) throw Error("Project unavailable. Reopen the editor.");
  const current = await response.json();
  const asset = current.files.find(
    (f) => f.project === board.project && f.id === file,
  );
  if (!asset || !Number.isInteger(version) || !asset.versions[version - 1])
    throw Error("Choose an available version in this project.");
  if (current.rev >= data.rev) data = current;
  const key = file + ":" + version;
  return { name: asset.name, key, url: source(key) };
}
export function source(key) {
  const [file, v] = key.split(":");
  if (data?.browserDemo)
    return data.files.find((f) => f.id === file)?.versions[(Number(v) || 1) - 1]
      ?.demoUrl;
  return (
    "/media?as=" +
    encodeURIComponent(id) +
    "&id=" +
    encodeURIComponent(file) +
    "&v=" +
    (Number(v) || 1)
  );
}
export function errorText(err) {
  return err?.message || "Could not save this change.";
}
export function showError(err) {
  document.querySelector(".portalSaveError")?.remove();
  const panel = document.createElement("p");
  panel.className = "portalSaveError";
  panel.textContent = errorText(err);
  document.body.append(panel);
}
async function send(action, file, signal, request = crypto.randomUUID()) {
  if (params.get("canvasEditor") === "1") {
    const r = await fetch(endpoint, { cache: "no-store", signal });
    if (!r.ok) throw Error("Reopen Canvas to check access.");
    const current = frontendView(await r.json());
    if (
      current.user !== data.user ||
      !current.boards.some(
        (b) => b.id === boardId && b.project === board.project,
      ) ||
      canvasAccess(current.projects.find((p) => p.id === board.project)) !==
        "Edit"
    )
      throw Error("Editing access has changed. Reopen Canvas.");
    if (action.op === "creative" && !isCanvas(action.doc))
      throw Error("This canvas cannot be saved.");
    data = current;
  }
  const header = {
    rev: data.contentRev,
    request,
    ...(file ? action : {}),
  };
  const r = await fetch(endpoint, {
    method: "POST",
    headers: { "X-Portal-Action": encodeURIComponent(JSON.stringify(header)) },
    body: file || JSON.stringify(action),
    signal,
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error);
  data = result;
  if (params.get("canvasEditor") === "1") {
    parent.postMessage(
      { type: "khp:canvasChanged", board: boardId, rev: data.rev },
      location.origin,
    );
  }
}
export async function postCardMessage(card, text, root, request) {
  await send(cardPost(board, card, text, root), undefined, undefined, request);
  return { rev: data.rev, cards: cardThreads(data, board) };
}
export async function saveDoc(value, expected) {
  await send({
    op: "creative",
    project: board.project,
    id: board.id,
    doc: value,
    expected,
  });
  doc = value;
}
export async function saveMediaBatch(blobs, signal) {
  const keys = [];
  for (const blob of blobs) {
    const fallback = blob.type.startsWith("audio/")
      ? "voice.webm"
      : "frame.png";
    const raw = blob.name || fallback;
    const name = data.files.some(
      (f) =>
        f.project === board.project &&
        f.name.toLowerCase() === raw.toLowerCase(),
    )
      ? crypto.randomUUID().slice(0, 6) + "-" + raw
      : raw;
    await send({ op: "upload", project: board.project, name }, blob, signal);
    const file = data.files.find(
      (f) => f.project === board.project && f.name === name,
    );
    keys.push(file.id + ":1");
  }
  return keys;
}
export const saveMedia = async (blob) => (await saveMediaBatch([blob]))[0];
// A failed insertion cannot remove the user's successfully uploaded project files.
export const discardMediaBatch = async () => {};
export function initialScene(value) {
  doc = value;
}
export async function loadWorkspace(key) {
  if (key !== boardId || !doc) throw Error("Unknown SceneFlow project");
  return structuredClone(doc);
}
export async function saveWorkspace(key, value, expected, guard) {
  if (key !== boardId || (guard && !guard())) throw Error("Project changed.");
  return saveDoc(value, expected);
}
export const platform = {
  getSnapshot: () => session,
  async publishFeedback(payload) {
    const text =
      payload.text || payload.message || "New feedback in " + board.name;
    await send({
      op: "post",
      project: board.project,
      text,
      links: [{ kind: "SceneFlow", id: board.id }],
    });
  },
  async replyToFeedback({ text }, actorId = id) {
    if (actorId !== id)
      throw Error("Reopen this project to refresh your account.");
    await send({
      op: "post",
      project: board.project,
      text,
      links: [{ kind: "SceneFlow", id: board.id }],
    });
  },
};
// KHP2 server-only branches never run in the local editor.
export const backendEnabled = false;
export class MediaProcessingPending extends Error {}
export class MediaUploadCancellationError extends Error {}
export class MediaUploadCancelled extends Error {}
export class ApiError extends Error {}
const unsupported = () => {
  throw Error("This action requires the KHP2 server.");
};
export const serverApi = { request: unsupported },
  projectsUrl = "",
  mediaScope = unsupported,
  getProjects = unsupported,
  getItemMedia = unsupported,
  uploadItemMedia = unsupported,
  waitForMedia = unsupported,
  confirmMediaAttached = unsupported;
