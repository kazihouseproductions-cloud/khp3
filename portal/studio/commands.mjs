import {
  readModule,
  writeModule,
  studioDesk,
  saveDesk,
  postMessage,
} from "./records.mjs";
import { projectCosts } from "./costs.mjs";
import { apply } from "../model.mjs";

// Both transports pass in a scoped project. Neither can skip module permissions.
export function studioCommand(c, api, q, write, payload) {
  const { d, u } = c;
  function fail(message, status) {
    throw Object.assign(Error(message), { status });
  }
  let result;
  if (api === "module") {
    if (q.scope !== c.scope) fail("Open the other project in Portal.", 403);
    result = write ? writeModule(c, q.kind, payload) : readModule(c, q.kind);
  } else if (api === "ledger" && write) result = projectCosts(c, payload);
  else if (api === "state")
    result = write ? saveDesk(c, payload) : studioDesk(c);
  else if (api === "message" && write) result = postMessage(c, payload);
  else if (api === "ensure" && write) {
    if (
      !["writer", "flow"].includes(q.kind) ||
      (!c[q.kind] && c.p.moduleRights[q.kind] !== "Edit")
    )
      fail("Unknown editor.", 400);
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
    if (c.p.moduleRights[q.kind] !== "Edit") fail("Edit access required.", 403);
    if (!["writer", "flow"].includes(q.kind)) fail("Unknown editor.", 400);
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
  } else fail("Unrecognized studio action.", 404);
  return result;
}
