// Studio Desk v72 transport. Editor documents are versioned independently.
// Only the current Portal view may provide file versions, people and work.
import { digest } from "lib0/hash/sha256";
import { fromBase64, toBase64, toHexString } from "lib0/buffer";
import { encodeUtf8 } from "lib0/string";
import * as Y from "yjs";
import { moduleRights } from "../spaces.mjs";
import { apply, view } from "../model.mjs";
import { projectPanels } from "../production.mjs";
import { studioRoute } from "./routes.mjs";
import { moment } from "../creative-links.mjs";
const hash = (x) => toHexString(digest(encodeUtf8(JSON.stringify(x))));
const pick = (rows, id) => rows?.find((r) => r.id === id);
const types = { flow: "SceneFlow", writer: "Cutroom" };
function check(ok, message = "This project is unavailable.", status = 403) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
function fresh(ok) {
  check(
    ok,
    "A newer edit was saved. Reopen this tool to see what changed.",
    409,
  );
}
const validId = (x) =>
  typeof x === "string" &&
  /^[A-Za-z0-9_-]{1,140}$/.test(x) &&
  !Object.hasOwn(Object.prototype, x);
const alias = (file, version) => {
  const id = hash([file, version]);
  return (
    "/media/" +
    [
      id.slice(0, 8),
      id.slice(8, 12),
      id.slice(12, 16),
      id.slice(16, 20),
      id.slice(20, 32),
    ].join("-")
  );
};
export function mediaTable(files) {
  const rows = new Map();
  for (const f of files)
    f.versions.forEach((ver, i) =>
      rows.set(alias(f.id, i + 1), {
        id: f.id,
        version: i + 1,
        name: f.name,
        owner: ver.owner,
        at: ver.at,
      }),
    );
  return rows;
}
export function studioContext(d, u, params) {
  const v = view(d, u),
    p = pick(v.projects, params.project);
  check(p && validId(p.id));
  const boards = v.boards.filter((b) => b.project === p.id);
  const resolve = (key) => {
    const matches = boards.filter(
      (b) => b.type === types[key === "script" ? "writer" : key],
    );
    if (!params[key])
      return pick(matches, d.studio?.stories?.[p.id]?.[key]) || matches[0];
    if (key === "script" && p.moduleRights.writer === "Off") return undefined;
    const selected = pick(matches, params[key]);
    check(selected);
    return selected;
  };
  const files = v.files.filter((f) => f.project === p.id),
    members = p.participants.map((id) => ({ id, ...v.people[id] }));
  const manager = v.rights.includes("manage");
  return {
    d,
    u,
    p,
    v,
    files,
    members,
    manager,
    media: mediaTable(files),
    flow: resolve("flow"),
    writer: resolve("script"),
    scope: "p/" + p.id,
  };
}
function scriptStart(b) {
  if (!b?.scenes?.length) return null;
  const doc = new Y.Doc();
  doc.getMap("meta").set("title", b.name);
  doc.getMap("meta").set("sceneNumbers", true);
  const rows = b.scenes.flatMap((s) => [
    { id: s.id, type: "Scene Heading", text: s.heading },
    { id: "action-" + s.id, type: "Action", text: s.body || "" },
  ]);
  doc.getArray("blocks").push(
    rows.map((r) => {
      const block = new Y.Map();
      block.set("id", r.id);
      block.set("type", r.type);
      block.set("text", new Y.Text(r.text));
      return block;
    }),
  );
  const update = toBase64(Y.encodeStateAsUpdate(doc));
  doc.destroy();
  return {
    rows,
    items: b.scenes.map((s) => ({
      id: "scene/" + s.id,
      anchor: s.id,
      category: "Scenes",
      name: s.heading,
    })),
    update,
  };
}
function scriptSave(c, board, data) {
  check(
    typeof data?.update === "string" &&
      Array.isArray(data.rows) &&
      Array.isArray(data.items),
    "The script is incomplete.",
    400,
  );
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, fromBase64(data.update));
    const title = doc.getMap("meta").get("title");
    if (typeof title === "string" && title.trim())
      board.name = title.trim().slice(0, 160);
    const live = new Map(
      doc
        .getArray("blocks")
        .toArray()
        .map((b) => [b.get("id"), b]),
    );
    check(
      data.rows.every(
        (r) =>
          live.has(r.id) && String(live.get(r.id).get("text") ?? "") === r.text,
      ),
      "The script changed while saving.",
      409,
    );
  } finally {
    doc.destroy();
  }
  const scenes = [];
  for (const r of data.rows) {
    if (r.type === "Scene Heading") {
      const prev = pick(board.scenes, r.id);
      scenes.push({
        id: r.id,
        heading: r.text.trim() || "Untitled scene",
        body: "",
        refs: prev?.refs || [],
      });
    } else if (scenes.length) {
      const s = scenes.at(-1);
      s.body += (s.body ? "\n" : "") + r.text;
    }
  }
  board.scenes = scenes;
  board.count = scenes.length;
  board.revision = (board.revision || 0) + 1;
  (c.d.studio.scripts ??= {})[board.id] = structuredClone(data);
}
function storyStart(c) {
  const shots = [];
  for (const edge of projectPanels(c.v, c.p.id)) {
    const { art, shot, caption } = edge;
    if (!art.file || !c.media.has(alias(art.file, art.version))) continue;
    const scene =
      c.writer?.scenes.find((s) =>
        s.refs?.some((r) => r.clip === shot.clip || r.id === shot.id),
      ) || c.writer?.scenes[0];
    let target = shots.find((s) => s.editClip === shot.clip);
    if (!target) {
      const name = shot.shot || "01_001";
      target = {
        id: "shot-" + edge.id,
        name,
        scene: String(
          scene
            ? c.writer.scenes.indexOf(scene) + 1
            : Number(name.split("_")[0]) || 1,
        ),
        shotCode: name.split("_")[1] || "001",
        sceneId: scene?.id,
        heading: scene?.heading || "",
        action: scene?.body || "",
        location: "",
        dialogue: "",
        camera: "",
        cameraNotes: "",
        description: "",
        tags: [],
        tagKeys: [],
        characters: [],
        editClip: shot.clip,
        panels: [],
      };
      shots.push(target);
    }
    target.panels.push({
      id: edge.id,
      image: alias(art.file, art.version),
      duration: 2,
      description: caption,
      action: caption,
      portalEdge: edge.id,
    });
  }
  return { shots };
}
function flowMedia(c, data, writing) {
  // All media on disk uses a version key in Portal's timeline. In the editor,
  // opaque, same-origin URLs let video elements and the canvas share that take.
  const transform = (k, v) => {
    if (k !== "mediaId" || !v || typeof v !== "string") return v;
    if (!writing) {
      const m = v.match(/^([^:]+):(\d+)$/);
      if (!m) return v;
      const url = alias(m[1], Number(m[2]));
      check(c.media.has(url), "Source file unavailable.");
      return url;
    }
    const f = c.media.get(v);
    check(f, "Choose media from this project's files.", 400);
    return f.id + ":" + f.version;
  };
  return JSON.parse(JSON.stringify(data, transform));
}
function flowStart(c) {
  const b = c.flow,
    doc = c.d.documents?.[b?.id];
  if (!b || !doc) return null;
  const saved = flowMedia(c, doc, false),
    extra = c.d.studio?.flows?.[b.id];
  if (extra?.revision === doc.revision)
    return { ...structuredClone(extra), saved };
  const shots = b.shots.map((s) => ({
    id: s.clip,
    name: s.shot,
    shot: s.shot,
    category: "Shots",
    scene: s.shot.split("_")[0],
    shotCode: s.shot.split("_")[1],
    start: s.start,
    length: s.length,
    offset: s.offset,
    version: s.key,
    url: alias(s.file, s.version),
    filename: pick(c.files, s.file)?.name,
    stage: s.stage,
  }));
  const items = b.notes.map((n) => ({
    id: n.feedback,
    name: n.note,
    clipId: n.clip,
    shot: n.shot,
    sourceTime: n.sourceTime,
    time: n.at,
    category: "Feedback",
    status: n.status,
    url: alias(n.file, n.version),
    version: n.key,
  }));
  return { saved, shots, items };
}
export function readModule(c, kind) {
  check(
    c.p.moduleRights[kind] !== "Off",
    "Ask a project lead for access to this module.",
  );
  check(["story", "writer", "flow"].includes(kind));
  if (kind === "story") {
    const record = c.d.studio?.stories?.[c.p.id];
    const seed = storyStart(c);
    if (!record) return { revision: 0, data: seed };
    const data = structuredClone(record.data);
    // Remember which links were offered. Deliberately removed panels must stay removed.
    const seen = new Set(record.seenEdges || []);
    if (record.seenEdges)
      for (const shot of seed.shots) {
        const added = shot.panels.filter((i) => !seen.has(i.portalEdge));
        if (!added.length) continue;
        const existing = data.shots.find((s) => s.editClip === shot.editClip);
        if (existing) existing.panels.push(...added);
        else data.shots.push({ ...shot, panels: added });
      }
    return { revision: record.revision, data };
  }
  const b = c[kind];
  if (kind === "writer")
    return {
      revision: b?.revision || 0,
      data: structuredClone(c.d.studio?.scripts?.[b?.id]) || scriptStart(b),
    };
  return {
    revision: c.d.documents?.[b?.id]?.revision || 0,
    data: flowStart(c),
  };
}
function schedule(c, data) {
  if (!data.calendar42) return [];
  const time = (n) =>
    [Math.floor(n / 60) % 24, n % 60]
      .map((v) => String(v).padStart(2, "0"))
      .join(":");
  const rows = [];
  for (const s of data.shots) {
    const add = (call, panel, index) => {
      const { shootStart: start, shootDay: due, shootMinutes } = call;
      if (
        !/^\d{4}-\d\d-\d\d$/.test(due) ||
        !Number.isInteger(start) ||
        start < 0
      )
        return;
      const title =
        time(start) +
        "–" +
        time(start + (Number(shootMinutes) || 60)) +
        " · " +
        (s.name || s.heading || "Shot") +
        (panel ? " · Panel " + (index + 1) : "");
      rows.push({
        id: "shoot/" + c.p.id + "/" + s.id + "/" + (panel || ""),
        project: c.p.id,
        phase: "Shoot",
        title,
        due,
        shot: s.id,
        panel,
      });
    };
    add(s);
    s.panels.forEach((i, index) => {
      if (i.call45) add({ ...s, ...i.call45 }, i.id, index);
    });
  }
  return rows;
}
function mark(c, content = false) {
  c.d.rev++;
  if (content) c.d.contentRev = c.d.rev;
}
export function writeModule(c, kind, { data, revision }) {
  check(
    c.p.moduleRights[kind] === "Edit",
    "Ask a project lead for edit access.",
  );
  const { p, u, d } = c;
  check(["story", "writer", "flow"].includes(kind));
  let b = c[kind];
  const before =
    (kind === "story"
      ? d.studio?.stories?.[p.id]?.revision
      : kind === "writer"
        ? b?.revision
        : d.documents?.[b?.id]?.revision) || 0;
  fresh((revision ?? 0) === before);
  const now = Date.now();
  d.studio ??= {};
  if (kind === "story") {
    check(
      Array.isArray(data?.shots) &&
        data.shots.every(
          (s) =>
            typeof s?.id === "string" &&
            Array.isArray(s.panels) &&
            s.panels.every((i) => typeof i?.id === "string"),
        ),
      "Choose valid storyboard panels.",
      400,
    );
    const panels = data.shots.flatMap((s) =>
      s.panels.map((i) => {
        const f = c.media.get(i.image || i.rough || i.colorStudy);
        return {
          id: i.id,
          shot: s.id,
          name: s.name || s.heading || "Shot",
          clip: s.editClip,
          caption: i.description || i.action || s.description || "",
          duration: i.duration || 0,
          ...(f ? { file: f.id, version: f.version } : {}),
        };
      }),
    );
    const seenEdges = projectPanels(c.v, p.id).map((e) => e.id);
    if (!c.flow && panels.length) {
      apply(d, u, {
        op: "board",
        project: p.id,
        type: "SceneFlow",
        name: p.name + " · SceneFlow",
      });
      c.flow = d.boards.at(-1);
    }
    const flow = c.flow?.id,
      script = c.writer?.id;
    (d.studio.stories ??= {})[p.id] = {
      revision: before + 1,
      data: structuredClone(data),
      panels,
      seenEdges,
      shoots: schedule(c, data),
      flow,
      script,
      updated: now,
      editor: u,
    };
    mark(c, true);
    return { revision: before + 1, id: flow };
  }
  if (!b) {
    apply(d, u, {
      op: "board",
      type: types[kind],
      project: p.id,
      name: p.name + " · " + types[kind],
    });
    c[kind] = b = d.boards.at(-1);
  }
  const target = pick(d.boards, b.id);
  if (kind === "writer") {
    scriptSave(c, target, data);
    Object.assign(target, { updated: now, editor: u });
    mark(c, true);
  } else {
    check(
      data?.saved?.project &&
        Array.isArray(data.saved.project.clips) &&
        Array.isArray(data.shots) &&
        Array.isArray(data.items),
      "Choose a valid timeline.",
      400,
    );
    const doc = flowMedia(c, data.saved, true);
    doc.revision = before + 1;
    apply(d, u, {
      op: "creative",
      id: b.id,
      project: p.id,
      expected: before,
      doc,
    });
    (d.studio.flows ??= {})[b.id] = {
      revision: doc.revision,
      items: structuredClone(data.items),
      shots: structuredClone(data.shots),
    };
  }
  return { revision: before + 1, id: b.id };
}
const name = (c, id) => c.members.find((x) => x.id === id)?.name || "";
const member = (c, n) => {
  const matches = c.members.filter((x) => x.name === n);
  check(
    matches.length < 2,
    "More than one member has that name. Choose them in Portal.",
  );
  return matches[0]?.id;
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const day = (t) => new Date(t).toISOString();
const managerOf = (c) =>
  name(c, c.p.approvers[0] || c.p.managers[0]) || "Project lead";
const pickFields = (src, keys) =>
  Object.fromEntries(
    keys
      .split(" ")
      .filter((k) => Object.hasOwn(src, k))
      .map((k) => [k, structuredClone(src[k])]),
  );
const deskKeys =
  "projectDocs extraThreads hidden42 sceneLinks markers calendars itemIndex departmentThreads itemThreads feedbackQueue stages stageList channels bts59 levelSettings departmentProfiles fileTags50 threadRoutes postRoutes milestones sceneTimes";
const jobFields =
  "origin portalSource relatedItems parent stage team departments subteamId assignedDept creator supervisor level hours cost59 shot scene seconds series62 episode assigned62 final tags start submitted completed progress scoreOverride category checklist";
const postFields =
  "direct channel postChannels itemKey sourceDiscussion reference photos media kind parent replyTo";
function status(c, t) {
  if (t.phase === c.p.done) return "Complete";
  if (t.review === "Approved") return "Approved";
  if (t.review === "Submitted" || t.phase === "Submitted") return "Submitted";
  if (t.review === "Revision requested") return "Returned";
  return "In progress";
}
function attachment(c, link) {
  if (link?.kind !== "File") return;
  const f = pick(c.files, link.id);
  return (
    f && {
      name: f.name,
      url: alias(f.id, link.version || f.versions.length),
      type: mime(f.name),
    }
  );
}
function mime(n) {
  return (
    {
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      gif: "image/gif",
      webp: "image/webp",
      mov: "video/quicktime",
      mp4: "video/mp4",
      webm: "video/webm",
      wav: "audio/wav",
      mp3: "audio/mpeg",
      pdf: "application/pdf",
    }[n.split(".").at(-1).toLowerCase()] || "application/octet-stream"
  );
}
function deskKey(c) {
  return c.d.studio?.desks?.[c.p.id] || {};
}
function deskRevision(c) {
  const { d, p } = c;
  return hash([
    p.participants,
    p.phases,
    p.name,
    p.moduleRights,
    c.v.spaces["p:" + p.id].groups,
    c.v.spaces["p:" + p.id].settings,
    d.tasks.filter((t) => t.project === p.id),
    d.posts.filter((m) => m.project === p.id),
    deskKey(c),
  ]);
}
export function studioDesk(c) {
  const { p, v, scope, members, u } = c,
    old = deskKey(c),
    boss = managerOf(c),
    actor = name(c, u);
  const users = members.map((m) => m.name);
  const teams = Object.fromEntries(
    [...new Set(members.map((m) => m.team).filter(Boolean))].map((k) => [
      k,
      members.filter((x) => x.team === k).map((x) => x.name),
    ]),
  );
  const titles = Object.keys(teams);
  const linked = old.jobs || {};
  const jobId = (k) => linked[k]?.key || k;
  const space = v.spaces["p:" + p.id],
    settings = space.settings;
  const grants = Object.fromEntries(
    members.map((m) => [m.name, moduleRights(space, m.id, p.managers)]),
  );
  const projectTeams = space.groups.map((t) => ({
    ...t,
    lead: name(c, t.lead),
    members: t.members.map((k) => name(c, k)),
    access62: Object.fromEntries(
      t.members
        .filter((k) => grants[name(c, k)]?.tabs)
        .map((k) => [name(c, k), { tabs: grants[name(c, k)].tabs }]),
    ),
  }));
  const root = {
    projectTeams,
    id: p.id,
    title: p.name,
    parent: "",
    projectMembers: users,
    owner: boss,
    supervisor: name(c, settings.supervisor) || boss,
    creator: boss,
    team: titles[0] || "Production",
    divisions: [...new Set([...titles, ...(settings.departments || [])])],
    status: "In progress",
    start: settings.start || "",
    due: settings.due || "",
    priority: 2,
    caption: settings.description || "",
    projectType: settings.type,
    structure: settings.structure,
  };
  const local = v.tasks.filter((t) => t.project === p.id);
  const tasks = local.map((t) => {
    const owner = name(c, t.owner),
      meta = linked[t.id] || {};
    return {
      ...pickFields(meta, jobFields),
      id: jobId(t.id),
      parent: local.some((x) => jobId(x.id) === meta.parent)
        ? meta.parent
        : p.id,
      owner,
      assignees: owner ? [owner] : [],
      creator: meta.creator || boss,
      team: meta.team || t.department || v.people[t.owner]?.team || root.team,
      supervisor: boss,
      title: t.title,
      start: t.start || "",
      due: t.due || "",
      caption: t.description || "",
      priority: t.priority === "High" ? 1 : t.priority === "Low" ? 3 : 2,
      status: status(c, t),
      stage:
        meta.stage && !p.phases.includes(meta.stage) ? meta.stage : t.phase,
    };
  });
  const messages = v.posts
    .filter(
      (m) =>
        m.project === p.id ||
        (m.project.startsWith("dm:") && old.messages?.[m.id]?.direct),
    )
    .map((m) => {
      const meta = old.messages?.[m.id] || {};
      const photos =
        m.links?.map((l) => attachment(c, l)).filter(Boolean) || [];
      return {
        kind: "Message",
        channel: p.name,
        ...pickFields(meta, postFields),
        id: meta.key || m.id,
        task: jobId(m.taskId) || p.id,
        by: name(c, m.author) || v.people[m.author]?.name || "Former member",
        text: m.text,
        time: day(m.at),
        ...(photos.length ? { media: photos[0], photos } : {}),
      };
    });
  const resources = [...c.media].map(([url, f]) => ({
    name: f.name,
    url,
    type: mime(f.name),
    version: f.version,
    at: f.at,
    by: name(c, f.owner),
    id: f.id + ":" + f.version,
  }));
  const leads = Object.fromEntries(titles.map((n) => [n, boss]));
  const subteams = v.teams
    .filter((t) => t.type !== "Department" && t.projects.includes(p.id))
    .map((t) => ({
      id: t.id,
      name: t.name,
      visible: true,
      dept: p.id,
      members: t.members.map((i) => name(c, i)).filter(Boolean),
    }));
  const roles = Object.fromEntries(
    users.map((n) => [n, { writer: grants[n].writer, flow: grants[n].flow }]),
  );
  const names42 = {
    writer: c.writer?.name || p.name,
    flow: c.flow?.name || p.name,
  };
  const data = {
    ...pickFields(old, deskKeys),
    people: users,
    teams,
    leads,
    subteams,
    messages,
    tasks: [root, ...tasks],
    suite: { [scope]: { roles, names42, writer: true, flow: true } },
    resources42: { [scope]: resources },
    portal: {
      manager: c.manager,
      actor,
      boss,
      script: c.writer?.id,
      flow: c.flow?.id,
      project: p.id,
      boards: v.boards
        .filter((b) => b.project === p.id)
        .map(({ id, type, name, updated }) => ({ id, type, name, updated })),
    },
  };
  return { revision: deskRevision(c), data };
}
function reference(c, i) {
  if (!i) return;
  const b = i.portalBoard
    ? pick(
        c.v.boards.filter((b) => b.project === c.p.id),
        i.portalBoard,
      )
    : c[i.kind];
  if (!b || b.type !== types[i.kind]) return;
  const result = { kind: b.type, id: b.id };
  if (b.type === "Cutroom") {
    const scene = pick(
      b.scenes,
      i.anchor || i.anchors?.[0] || i.id?.replace(/^scene\//, ""),
    );
    if (scene) result.scene = scene.id;
  } else if (b.type === "SceneFlow") {
    const n = b.notes?.find((n) => n.feedback === i.id);
    const shot = b.shots?.find(
      (s) => s.clip === (i.clipId || i.link || i.clip || i.id),
    );
    if (n)
      return {
        ...result,
        feedback: n.feedback,
        clip: n.clip,
        file: n.file,
        version: n.version,
        at: n.at,
        sourceTime: n.sourceTime,
        shot: n.shot,
      };
    if (shot) return moment(b, shot, i.at ?? i.time ?? shot.start);
  }
  return result;
}
function deskMessage(c, m) {
  const { p, d, u } = c,
    stored = d.studio.desks[p.id];
  check(validId(m.id), "Invalid message.", 400);
  let channel = p.id;
  if (m.direct) {
    check(
      Array.isArray(m.direct) &&
        m.direct.length === 2 &&
        m.direct.includes(name(c, u)),
      "Choose a private conversation you belong to.",
    );
    const peer = member(
      c,
      m.direct.find((n) => n !== name(c, u)),
    );
    check(peer && c.v.contacts.includes(peer), "Choose a project member.");
    channel = "dm:" + [u, peer].sort().join(":");
  }
  if (Object.values(stored.messages).some((x) => x.key === m.id)) return;
  const t =
    !m.direct &&
    d.tasks.find(
      (t) => t.project === p.id && (stored.jobs[t.id]?.key || t.id) === m.task,
    );
  const media = [
    ...new Set(
      [m.media, ...(m.photos || [])].map((q) => q?.url).filter(Boolean),
    ),
  ]
    .map((url) => c.media.get(url))
    .filter(Boolean);
  const ref = reference(c, m.reference);
  const links = [
    ...media.map(({ id, version }) => ({ kind: "File", id, version })),
    ...(ref ? [ref] : []),
  ];
  const text = String(m.text || "").trim();
  if (!text && !links.length) return;
  const prior = d.posts.find(
    (x) =>
      x.project === channel &&
      (stored.messages[x.id]?.key || x.id) === (m.replyTo || m.parent),
  );
  apply(d, u, {
    op: "post",
    project: channel,
    folder: p.id,
    text,
    links,
    taskId: t?.id,
    parent: prior?.taskId === t?.id ? prior?.parent || prior?.id : undefined,
  });
  const post = d.posts.at(-1);
  const item = m.reference;
  if (
    ref &&
    item &&
    (item.shared36 || item.rangeEnd > item.rangeStart || item.assetKey)
  ) {
    const module = ref.kind === "Cutroom" ? "writer" : "flow";
    const selection = pickFields(
      item,
      "mode at shot panel board card folder image boardMode item name shared36",
    );
    if (item.rangeEnd > item.rangeStart)
      Object.assign(selection, { from: item.rangeStart, to: item.rangeEnd });
    if (item.assetKey) selection.item = item.assetKey;
    const route = studioRoute({
      ...selection,
      project: p.id,
      module,
      [module === "writer" ? "script" : "flow"]: ref.id,
      source: item.link || item.id || "",
    });
    post.studioSource = {
      board: ref.id,
      route,
      label: item.mode === "animatic" ? "Animatic" : route[0],
      title: String(item.name || "Open selection").slice(0, 160),
    };
  }
  stored.messages[post.id] = { key: m.id, ...pickFields(m, postFields) };
}
function storage(c) {
  const studio = (c.d.studio ??= {});
  const desks = (studio.desks ??= {});
  return (desks[c.p.id] ??= { jobs: {}, messages: {} });
}
export function postMessage(c, m) {
  storage(c);
  deskMessage(c, m);
  return studioDesk(
    studioContext(c.d, c.u, {
      project: c.p.id,
      flow: c.flow?.id,
      script: c.writer?.id,
    }),
  );
}
export function saveDesk(c, { revision, data }) {
  fresh(revision === deskRevision(c));
  const { u, d, p, manager } = c;
  const before = studioDesk(c).data;
  check(
    Array.isArray(data?.tasks) &&
      Array.isArray(data.messages) &&
      data.tasks.length <= before.tasks.length + 1500,
  );
  check(pick(data.tasks, p.id)?.title === p.name, "Rename projects in Portal.");
  const ids = new Set(data.tasks.map((t) => t.id));
  check(ids.size === data.tasks.length);
  const saved = storage(c);
  const removed = before.tasks.filter((t) => !ids.has(t.id));
  for (const row of removed) {
    const t = d.tasks.find(
      (t) => t.project === p.id && saved.jobs[t.id]?.key === row.id,
    );
    check(
      t &&
        saved.jobs[t.id]?.createdBy === u &&
        t.history.length === 1 &&
        !d.posts.some((x) => x.taskId === t.id) &&
        !t.file &&
        !t.review,
      "This task has changed. Keep its review history in Portal.",
    );
    d.tasks = d.tasks.filter((x) => x !== t);
    delete saved.jobs[t.id];
    delete d.taskReferences?.[t.id];
  }
  const changes = data.tasks.filter(
    (t) => t.id !== p.id && !same(t, pick(before.tasks, t.id)),
  );
  for (const row of changes) {
    const prior = pick(before.tasks, row.id);
    const job = d.tasks.find(
      (t) => t.project === p.id && (saved.jobs[t.id]?.key || t.id) === row.id,
    );
    check(validId(row.id) && ids.has(row.parent) && row.parent !== row.id);
    let curr = row;
    for (let i = 0; curr.id !== p.id; i++) {
      check(i < data.tasks.length, "A task cannot contain itself.");
      curr = pick(data.tasks, curr.parent);
      check(curr);
    }
    const who = member(c, row.owner) || job?.owner || u;
    check(
      !row.owner || member(c, row.owner),
      "Choose a member of this project.",
    );
    check(
      manager || (who === u && (!job || job.owner === u)),
      "Only managers can reassign work.",
    );
    const stage = p.phases.find(
      (x) => x.toLowerCase() === String(row.stage).toLowerCase(),
    );
    let phase = stage || job?.phase || p.phases[0];
    if (row.status !== prior?.status) {
      if (row.status === "Complete") phase = p.done;
      else if (row.status === "Submitted")
        phase = p.phases.find((x) => x.toLowerCase() === "submitted") || phase;
      else if (phase === p.done)
        phase = p.phases.find((x) => x !== p.done) || phase;
    }
    check(
      !job?.review || phase === job.phase,
      "Use Portal review controls to decide an active delivery.",
    );
    const item = row.origin || row.portalSource;
    const origin = item && {
      ...item,
      scope: c.scope,
      portalBoard:
        prior?.origin?.portalBoard ||
        prior?.portalSource?.portalBoard ||
        c[item.kind]?.id,
    };
    const source = reference(c, origin);
    const priorRefs = job ? c.v.taskReferences[job.id] || [] : [];
    const refs =
      source &&
      !priorRefs.some(
        (r) =>
          r.id === source.id &&
          r.scene === source.scene &&
          r.clip === source.clip,
      )
        ? [...priorRefs, source]
        : undefined;
    const command = {
      op: "task",
      task: job?.id,
      project: p.id,
      title: row.title,
      owner: who,
      description: row.caption || "",
      checks: job?.checks || [],
      blocked: job?.blocked || "",
      file: job?.file,
      version: job?.version,
      phase,
      due: row.due || "",
      start: row.start || "",
      priority:
        row.priority === 1 ? "High" : row.priority === 3 ? "Low" : "Normal",
      references: refs,
    };
    apply(d, u, command);
    const current = job || d.tasks[0];
    current.studioId = row.id;
    const link = origin?.id || origin?.assetKey;
    saved.jobs[current.id] = {
      ...pickFields(row, jobFields),
      [row.origin ? "origin" : "portalSource"]: origin,
      key: row.id,
      createdBy: !job ? u : saved.jobs[job.id]?.createdBy,
    };
    if (link && origin.portalBoard) {
      const selection = pickFields(
        origin,
        "mode at shot panel board card folder image boardMode name shared36",
      );
      if (origin.kind === "writer" && origin.assetKey)
        selection.item = origin.assetKey;
      const route = studioRoute({
        ...selection,
        project: p.id,
        module: origin.kind,
        [origin.kind === "writer" ? "script" : "flow"]: origin.portalBoard,
        source: link,
      });
      current.studioSource = {
        board: origin.portalBoard,
        item: link,
        asset: origin.assetKey,
        title: origin.name,
        route,
      };
    }
  }
  for (const m of data.messages)
    if (!before.messages.some((x) => x.id === m.id)) deskMessage(c, m);
  Object.assign(saved, pickFields(data, deskKeys));
  mark(c);
  if (removed.length) d.contentRev = d.rev;
  return { revision: deskRevision(c) };
}
