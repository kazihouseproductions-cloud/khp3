// Static demo only. Deterministic answers from the same user projection as
// Portal. No question or proposed change is written to the workspace.
import { savedInputs } from "./studio/ai-image.mjs";
import { view } from "./model.mjs";
import { active } from "./organization.mjs";
import { browserWorkspace, browserAction } from "./browser-integration.mjs";
import { withReportingAccess } from "./demo-members.mjs";
import { source, imagePolicy } from "./ai-model.mjs";
import {
  workspaceAnswer,
  reviewChange,
  taskChange,
  changeMemory,
  requireValue,
  forbidden,
} from "./ai-workspace.mjs";

const pending = new Map(),
  privateMemory = new Map();
const uid = () => crypto.randomUUID();
function personal(user) {
  const key = "khp/ai/demo/" + user;
  // Never place personal data in IndexedDB, localStorage, workspace exports
  // or the project model. Demo preferences only survive in the current tab.
  const value = globalThis.sessionStorage?.getItem(key);
  return value
    ? JSON.parse(value)
    : privateMemory.get(key) || { enabled: true, entries: [] };
}
function savePersonal(user, data) {
  const key = "khp/ai/demo/" + user;
  if (globalThis.sessionStorage)
    globalThis.sessionStorage.setItem(key, JSON.stringify(data));
  else privateMemory.set(key, data);
}
function memoryList(state, d, project) {
  if (!project) return personal(d.user);
  const p = d.projects.find((p) => p.id === project);
  requireValue(p, forbidden, 403);
  return {
    enabled: true,
    entries: (state.aiDecisions || []).filter(
      (e) => e.project === project && source(d, project, e.source),
    ),
  };
}
function commit(state, d, v, key) {
  const { intent, project } = v;
  if (intent === "create" || intent === "assign") {
    const action = taskChange(d, v, key);
    withReportingAccess(state, (s) => browserAction(s, d.user, action, key));
    // Task-to-task links have their own reference type in the browser demo.
    if (intent === "create" && v.source?.kind === "task")
      state.tasks[0].demoSourceTask = v.source.id;
    state.changes[key] = state.rev;
    return { intent, project, task: v.task || state.tasks[0].id };
  }
  if (project)
    state.aiDecisions = changeMemory(
      { entries: state.aiDecisions || [] },
      v,
    ).entries;
  else savePersonal(d.user, changeMemory(personal(d.user), v));
  return { intent, project };
}
function demoImage(state, d, id, body, write) {
  const key = write ? body.requestId : id;
  requireValue(/^[a-zA-Z0-9-]{12,80}$/.test(key));
  const existing = state.aiJobs?.[key];
  const { project, board, node } = existing || body;
  if (!existing && !write)
    requireValue(false, "No saved generation was found.", 404);
  requireValue(imagePolicy(d, project, board), forbidden, 403);
  if (existing) {
    requireValue(existing.user === d.user, forbidden, 403);
    if (write)
      requireValue(
        body.project === project &&
          body.board === board &&
          body.node === node &&
          body.preview === existing.preview,
        "This request belongs to a different image preview.",
        409,
      );
    const elapsed = Date.now() - existing.created;
    const phase =
      elapsed < 650 ? "Queued" : elapsed < 2000 ? "Generating" : "Ready";
    return {
      id: key,
      phase,
      preview: existing.preview,
      ...(phase === "Ready" ? { result: existing.result } : {}),
    };
  }
  // Resolve the exact saved record again inside the demo transaction. A
  // Cutroom has its own script revision, independent of project board files.
  const target = state.boards.find(
    (b) => b.project === project && b.id === board,
  );
  const record =
    target?.type === "Cutroom"
      ? { writer: state.studio?.scripts?.[board], revision: target.revision }
      : state.documents?.[board];
  const current = savedInputs(record, node);
  requireValue(
    current &&
      !current.error &&
      current.requestId === key &&
      current.revision === body.revision &&
      current.stamp === body.preview,
    "Inputs changed. Review the saved notes.",
    409,
  );
  const prior = Object.values(state.aiJobs || {}).find(
    (j) => j.node === node && j.board === board && j.project === project,
  );
  const file = d.files.find(
    (f) => f.project === project && f.id === prior?.result.file,
  );
  const label = file?.name || "Mood study " + key.slice(0, 8) + ".jpg";
  // Static fixtures only. Run the normal project file/version update once.
  const upload = {
    op: "upload",
    project,
    name: label,
    file: file?.id,
    blob: ["alif.jpg", "stage.jpg", "mayapur.jpg"][
      (file?.versions.length || 0) % 3
    ],
  };
  withReportingAccess(state, (s) => browserAction(s, d.user, upload, key));
  const saved = state.files.find(
    (f) => f.project === project && f.name === label,
  );
  const result = { file: saved.id, version: saved.versions.length };
  (state.aiJobs ??= {})[key] = {
    user: d.user,
    project,
    board,
    node,
    created: Date.now(),
    preview: current.stamp,
    result,
  };
  return { id: key, phase: "Queued", preview: current.stamp };
}
function handle(state, url, options) {
  const u = new Headers(options.headers).get("X-Demo-User");
  requireValue(
    state.browserDemo && !state.deployed && active(state.organization, u),
    forbidden,
    403,
  );
  const d = withReportingAccess(state, (s) => browserWorkspace(s, view(s, u)));
  d.browserDemo = true;
  const [, , route, id, op] = url.pathname.split("/");
  const body = options.body ? JSON.parse(options.body) : {};
  const write = options.method === "POST";
  if (route === "image-jobs") return demoImage(state, d, id, body, write);
  const now = Date.now();
  for (const [id, data] of pending) if (data.expires <= now) pending.delete(id);
  const key = u + "/" + (route === "receipts" ? id : body.requestId);
  const receipt = state.aiReceipts?.[key];
  if (route === "memories" && !write)
    return memoryList(state, d, url.searchParams.get("project"));
  if (route === "conversations" && write && op === "delete") {
    for (const [id, data] of pending) if (data.user === u) pending.delete(id);
    return { deleted: true };
  }
  if (route === "receipts" || (route === "proposals" && receipt)) {
    requireValue(
      receipt &&
        (!receipt.project ||
          d.projects.some((p) => p.id === receipt.project)) &&
        (!receipt.task || d.tasks.some((t) => t.id === receipt.task)),
      "No receipt found.",
      404,
    );
    if (route === "proposals") requireValue(receipt.proposal === id);
    return { receipt };
  }
  requireValue(write && /^[\w-]{12,80}$/.test(body.requestId));
  const readMemory = (project) => memoryList(state, d, project);
  if (route === "turns") {
    if (!body.intent) return workspaceAnswer(d, body, readMemory);
    const preview = reviewChange(d, body, readMemory);
    const id = uid();
    pending.set(id, {
      body,
      preview,
      user: u,
      rev: state.contentRev,
      expires: now + 600000,
    });
    return { proposal: { ...preview, id, requestId: body.requestId } };
  }
  requireValue(route === "proposals" && op === "decision");
  const item = pending.get(id);
  requireValue(
    item && item.user === u && item.body.requestId === body.requestId,
    "Preview unavailable. Review again.",
    409,
  );
  if (body.decision === "cancel") {
    pending.delete(id);
    return { cancelled: true };
  }
  requireValue(body.decision === "confirm");
  const v = item.preview;
  if (
    item.rev !== state.contentRev ||
    JSON.stringify(reviewChange(d, item.body, readMemory)) !== JSON.stringify(v)
  ) {
    pending.delete(id);
    throw Object.assign(
      Error("The record changed. Check the latest values and review again."),
      { status: 409, latest: v.task },
    );
  }
  const saved = {
    ...commit(state, d, v, key),
    proposal: id,
    requestId: body.requestId,
  };
  (state.aiReceipts ??= {})[key] = saved;
  pending.delete(id);
  return { receipt: saved };
}
export function demoAI(state, url, options) {
  try {
    return Response.json(handle(state, url, options));
  } catch (error) {
    return Response.json(
      { error: error.message, latest: error.latest },
      { status: error.status || 400 },
    );
  }
}
