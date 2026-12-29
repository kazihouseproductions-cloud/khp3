import {
  studioContext,
  readModule,
  writeModule,
  studioDesk,
  saveDesk,
  postMessage,
  mediaTable,
} from "./records.mjs";
import { projectCosts } from "./costs.mjs";
import { storeRevision } from "../revisions.mjs";
import { apply } from "../model.mjs";
const shell =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>KHP Portal · Creative</title><link rel="stylesheet" href="/studio.css"></head><body><aside id="side"></aside><main><header><span><b>KHP Portal</b><span id="crumb">Projects</span></span><div><button id="bell"></button><button id="profile"></button></div></header><div id="view"></div></main><nav id="mobile"></nav><dialog id="modal"></dialog><div id="toast" role="status"></div><script src="/studio.js" defer></script></body></html>';
const embedded = (k) =>
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/' +
  k +
  '.css"><link rel="stylesheet" href="/studio-theme.css"></head><body><div id="editor">Opening editor…</div><script type="module" src="/' +
  k +
  '.js"></script></body></html>';
const suffix = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/mp4": "m4a",
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "application/pdf": "pdf",
};
function upload(c, bytes, mime, requested, dir, kind) {
  const { files, p, u, d } = c;
  const ext = suffix[mime.split(";")[0]] || "bin";
  let name =
    requested
      ?.split(/[\\/]/)
      .pop()
      ?.replace(/[\x00-\x1f]/g, "")
      .slice(-154) ||
    (kind === "writer" ? "Cutroom" : "SceneFlow") +
      "_" +
      Date.now() +
      "." +
      ext;
  if (!name.includes(".")) name += "." + ext;
  const base = name;
  let n = 1;
  while (files.some((f) => f.name.toLowerCase() === name.toLowerCase()))
    name = base.replace(/(\.[^.]*)$/, " (" + ++n + ")$1");
  if (!bytes.length) throw Error("Choose a nonempty file.");
  const blob = crypto.randomUUID();
  apply(d, u, { op: "upload", name, blob, project: p.id, size: bytes.length });
  storeRevision(dir, d, blob, bytes);
  const file = d.files.find((f) => f.versions[0].src === blob);
  return { url: mediaTable([file]).keys().next().value, file: file.id, name };
}
export async function studioHttp({
  url,
  u,
  req,
  res,
  accounts,
  dir,
  get,
  commit,
  fail,
}) {
  const path = url.pathname,
    q = Object.fromEntries(url.searchParams);
  const html = (s) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(s);
  };
  if (path === "/studio") {
    if (!["writer", "flow"].includes(q.module) || q.scope !== "p/" + q.project)
      return fail("Missing editor.", 400);
    studioContext(get(), u, q);
    return html(shell);
  }
  if (path === "/flow" || path === "/writer")
    return html(embedded(path.slice(1)));
  const api = path.slice("/studio-api/".length);
  const write = req.method !== "GET";
  const parts = [];
  let length = 0;
  res.setHeader("Content-Type", "application/json");
  if (write) {
    if (req.headers["x-portal-studio"] !== "1")
      return fail("Invalid action.", 400);
    for await (const part of req) {
      length += part.length;
      if (length > 100 * 1024 ** 2)
        return fail("Use a file under 100 MB.", 413);
      parts.push(part);
    }
  }
  if (!accounts.signedIn(req, u)) return fail("Sign in again.", 401);
  const d = write ? structuredClone(get()) : get();
  const c = studioContext(d, u, q);
  let result;
  const payload =
    write && api !== "media"
      ? JSON.parse(Buffer.concat(parts).toString())
      : null;
  if (api === "module") {
    if (q.scope !== c.scope)
      return fail("Open the other project in Portal.", 403);
    result = write ? writeModule(c, q.kind, payload) : readModule(c, q.kind);
  } else if (api === "ledger" && write) result = projectCosts(c, payload);
  else if (api === "state")
    result = write ? saveDesk(c, payload) : studioDesk(c);
  else if (api === "message" && write) result = postMessage(c, payload);
  else if (api === "media" && write)
    result = upload(
      c,
      Buffer.concat(parts),
      req.headers["content-type"] || "",
      q.filename,
      dir,
      q.kind,
    );
  else if (api === "ensure" && write) {
    if (
      !["writer", "flow"].includes(q.kind) ||
      (!c[q.kind] && c.p.moduleRights[q.kind] !== "Edit")
    )
      return fail("Unknown editor.", 400);
    if (!c[q.kind]) {
      const type = q.kind === "writer" ? "Cutroom" : "SceneFlow";
      apply(d, u, {
        op: "board",
        project: c.p.id,
        type,
        name: c.p.name + " · " + type,
      });
    }
    result = { id: c[q.kind]?.id || d.boards.at(-1).id };
  } else if (api === "copy" && write) {
    if (c.p.moduleRights[q.kind] !== "Edit")
      return fail("Edit access required.", 403);
    if (!["writer", "flow"].includes(q.kind))
      return fail("Unknown editor.", 400);
    const type = q.kind === "writer" ? "Cutroom" : "SceneFlow";
    const name = String(payload.title || "")
      .trim()
      .slice(0, 160);
    apply(d, u, { op: "board", project: c.p.id, type, name });
    const b = d.boards.at(-1);
    if (payload.data) {
      const copy = structuredClone(payload.data);
      if (copy.saved?.project) copy.saved.project.title = name;
      c[q.kind] = b;
      writeModule(c, q.kind, { revision: 0, data: copy });
      b.name = name;
    }
    result = { id: b.id };
  } else return fail("Unrecognized studio action.", 404);
  if (write && !(api === "ledger" && ["read", "receipt"].includes(payload.op)))
    commit(d);
  return res.end(JSON.stringify(result));
}
