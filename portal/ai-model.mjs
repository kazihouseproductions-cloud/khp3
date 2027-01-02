import { taskRoute } from "./task-work.mjs";
import { cueTime, sourceRoute } from "./creative-links.mjs";

// Absent, old or incomplete capability envelopes fail closed. The independent
// static demo adapter has no provider, token, billing account or network fallback.
export function capabilities(d) {
  if (process.env.KHP_AUTH && d.assistantAccess) {
    const {projects,exact,project_id}=d.assistantAccess;
    const ids=new Set(projects.map(p=>p.id));
    return {projects:d.projects.filter(p=>ids.has(p.id)),ask:exact,actions:!!project_id,memory:false,local:false,demo:false};
  }
  const demo = d.browserDemo === true && !d.deployed;
  // Standard Portal can search the signed-in view and open task reviews.
  // Never treat local controls as a grant to send content to an AI service.
  const local = d.deployed === false && !demo && d.ai === undefined;
  const flags = d.ai?.version === 1 ? d.ai : null;
  const projects = d.projects.filter(
    (p) => local || demo || flags?.projects?.[p.id]?.ask === true,
  );
  const ask =
    projects.length > 0 &&
    (demo || (flags?.ask === true && flags?.history === true));
  return {
    demo,
    local,
    projects,
    ask,
    actions:
      ask && (demo || (flags?.actions === true && flags?.receipts === true)),
    memory:
      ask && (demo || (flags?.memory === true && flags?.receipts === true)),
  };
}

// Match whole project names or full paths only within the authorized list.
// A longer match contains its parent names, e.g. "Alif / Prop / Head".
export function promptProjects(projects, text) {
  const normalize = (s) =>
    s
      .normalize("NFKC")
      .toLowerCase()
      .replace(/\s*\/\s*/g, "/")
      .replace(/\s+/g, " ")
      .trim();
  const input = normalize(text);
  const hits = [];
  for (const project of projects) {
    for (const label of new Set([project.name, project.path])) {
      if (!label) continue;
      const term = normalize(label);
      if (!term) continue;
      let start = input.indexOf(term);
      while (start >= 0) {
        const end = start + term.length;
        if (
          !/[\p{L}\p{M}\p{N}_]$/u.test(input.slice(0, start)) &&
          !/^[\p{L}\p{M}\p{N}_]/u.test(input.slice(end))
        )
          hits.push({ start, end, project });
        start = input.indexOf(term, end);
      }
    }
  }
  const direct = hits.filter(
    ({ start, end }) =>
      !hits.some(
        (other) =>
          other.start <= start &&
          other.end >= end &&
          (other.start < start || other.end > end),
      ),
  );
  return [...new Set(direct.map((match) => match.project))];
}
export function canLead(d, p) {
  return !!p && p.managers.includes(d.user) && d.rights.includes("manage");
}
export function eligible(d, p) {
  return p.participants.filter(
    (k) =>
      d.people[k]?.active !== false &&
      d.people[k] &&
      (k === d.user || d.rights.includes("manage")),
  );
}
export function imagePolicy(d, project, id) {
  const { demo, local } = capabilities(d);
  const p = d.projects.find((x) => x.id === project);
  const b = d.boards.find((x) => x.id === id && x.project === project);
  const rights = p?.moduleRights;
  if (
    !b ||
    b.canvas ||
    (b.type !== "Moodboard" && !(b.type === "Cutroom" && (demo || local))) ||
    !p?.moduleFlags?.writer ||
    rights?.writer !== "Edit" ||
    (rights.tabs && !rights.tabs.includes("writer/mood")) ||
    !p.participants.includes(d.user)
  )
    return null;
  if (local) return { demo: false, draftOnly: true, project, board: id };
  if (demo)
    return {
      demo: true,
      project,
      board: id,
      estimate: "Free demo · sample image",
      audience: p.path + " members",
    };
  const permit = d.ai?.version === 1 && d.ai?.projects?.[project]?.images?.[id];
  if (
    !permit ||
    !["edit", "createFile", "external", "budget", "allowedAudience"].every(
      (k) => permit[k] === true,
    ) ||
    !permit.estimate ||
    !permit.audience
  )
    return null;
  return {
    demo: false,
    project,
    board: id,
    estimate: permit.estimate,
    audience: permit.audience,
  };
}
export function accessKey(d) {
  const c = capabilities(d);
  return JSON.stringify([
    d.user,
    d.orgVersion,
    d.rights,
    d.ai,
    c.projects.map((p) => [
      p.id,
      p.participants,
      p.managers,
      p.moduleRights,
      p.moduleFlags,
    ]),
  ]);
}
// Look up every target again in the current projection. Never execute links,
// commands, project names or HTML from an answer.
/** @returns {{project:string, kind:string, title:string, route?:any[], task?:any, file?:string, v?:number, board?:any, preview?:string}|undefined} */
export function source(d, scope, r) {
  if (!r || (scope !== "*" && r.project !== scope)) return;
  const caps = capabilities(d);
  if (!caps.ask && !caps.local) return;
  const p = caps.projects.find((p) => p.id === r.project);
  if (!p) return;
  const find = (rows) => rows.find((x) => x.project === p.id && x.id === r.id);
  const common = { project: p.path, kind: r.kind };
  if (r.kind === "brief" && r.id === p.id)
    return { ...common, title: "Project brief", route: ["Projects", p.id] };
  if (r.kind === "task") {
    const cited = process.env.KHP_AUTH && d.assistantAccess?.cited.get(r.id);
    const t = cited && cited.project === p.id ? cited : find(d.tasks);
    if (t) return { ...common, title: t.title, task: t, route: taskRoute(t) };
  }
  if (r.kind === "file") {
    const f = find(d.files);
    if (Number.isInteger(r.version) && f?.versions[r.version - 1])
      return {
        ...common,
        title: f.name + " · v" + r.version,
        file: f.id,
        v: r.version,
      };
  }
  if (r.kind === "message") {
    const post = find(d.posts);
    if (
      post &&
      !post.private &&
      !post.studioDiscussion &&
      !post.task &&
      !post.group &&
      !post.to &&
      !p.id.startsWith("dm:")
    )
      return {
        ...common,
        title: "Project discussion",
        preview: post.text,
        route: ["Messages", p.id],
      };
  }
  const board = find(d.boards);
  if (!board) return;
  const tool = board.type === "SceneFlow" ? "flow" : "writer";
  if (
    !p.moduleFlags?.[tool] ||
    !["View", "Edit"].includes(p.moduleRights?.[tool])
  )
    return;
  const ref = { kind: board.type, id: board.id };
  if (r.kind === "board") return { ...common, title: board.name, board };
  if (r.kind === "shot") {
    const shot = board.shots?.find((s) => s.clip === r.clip);
    if (shot && Number.isFinite(shot.start))
      return {
        ...common,
        title: board.name + " · " + shot.shot + " · " + cueTime(shot.start),
        route: sourceRoute(d, { ...ref, at: shot.start }),
      };
  }
  if (r.kind === "card" && r.card) {
    const image = board.images?.find((i) => i.image === r.card);
    const pin = board.pins?.find((i) => i.card === r.card);
    if (image || pin)
      return {
        ...common,
        title: board.name + " · " + r.card,
        route: sourceRoute(d, { ...ref, card: r.card }),
      };
  }
}
export const reference = (kind, item) => ({
  kind,
  id: item.id,
  project: item.project,
});
