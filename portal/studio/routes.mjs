// Studio navigation is part of the Portal history, including exact shot/panel links.
const idPattern = /^[a-zA-Z0-9_-]+$/;
export function studioRoute(query) {
  const params = new URLSearchParams(query);
  const project = params.get("project"),
    writer = params.get("module") === "writer";
  if (!idPattern.test(project || "")) return ["Projects"];
  const mode = params.get("mode"),
    story = !writer && ["storyboard", "animatic"].includes(mode);
  const board = params.get(writer ? "script" : "flow");
  const page = story ? "Storyboard" : writer ? "Cutroom" : "SceneFlow";
  const id = idPattern.test(board || "") ? board : "studio";
  for (const key of [
    "as",
    "project",
    "scope",
    "module",
    writer ? "script" : "flow",
  ])
    params.delete(key);
  return [page, project, id, ...studioExtra(params)];
}

export function studioExtra(values) {
  const params=new URLSearchParams(values);
  const extra = new URLSearchParams();
  for (const key of [
    "flow",
    "script",
    "mode",
    "source",
    "at",
    "to",
    "from",
    "anchor",
    "sheet",
    "board",
    "folder",
    "item",
    "image",
    "boardMode",
    "card",
    "shot",
    "panel",
    "name",
    "shared36",
  ])
    if (params.has(key)) extra.set(key, params.get(key));
  return extra.size
      ? [
          "~" +
            btoa(extra.toString())
              .replaceAll("+", "-")
              .replaceAll("/", "_")
              .replace(/=+$/, ""),
        ]
      : [];
}
export function studioSelection(sub) {
  let extra = "";
  if (sub?.startsWith("~"))
    try {
      const token = sub.slice(1);
      extra = /^[\w-]+$/.test(token)
        ? atob(token.replaceAll("-", "+").replaceAll("_", "/"))
        : decodeURIComponent(token);
    } catch {
      /* Ignore a truncated shared selection and open the whole board. */
    }
  return new URLSearchParams(extra);
}

export function studioParams({ page, board, sub, anchor, as, clip, at }) {
  const writer = page === "Cutroom";
  const q = studioSelection(sub);
  q.set("as", as);
  q.set("project", board.project);
  q.set("scope", "p/" + board.project);
  q.set("module", writer ? "writer" : "flow");
  if (board.id !== "studio") q.set(writer ? "script" : "flow", board.id);
  if (page === "Storyboard" && q.get("mode") !== "animatic")
    q.set("mode", "storyboard");
  if (sub && !sub.startsWith("~")) {
    if (writer) {
      q.set("anchor", sub);
      q.set("source", "scene/" + sub);
    } else if (Number.isFinite(Number(sub))) q.set("at", String(at ?? sub));
  }
  if (!writer && anchor && !anchor.startsWith("!")) q.set("source", anchor);
  else if (clip) q.set("source", clip);
  return q;
}
