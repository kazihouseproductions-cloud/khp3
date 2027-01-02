import { visibleStoryboard } from "./production.mjs";
import { studioRoute } from "./studio/routes.mjs";
import { setTaskRefs } from "./creative-links.mjs";
import { validDay } from "./task-work.mjs";
export const templates = {
  "2D animation": [
    "Cast",
    "Locations",
    "Props",
    "Art direction",
    "Animation",
    "Compositing",
    "Sound",
  ],
  "Stop motion": [
    "Cast",
    "Locations",
    "Props",
    "Puppets",
    "Miniatures",
    "Fabrication",
    "Animation",
    "Lighting",
    "Sound",
  ],
  Film: [
    "Cast",
    "Locations",
    "Props",
    "Costume",
    "Camera",
    "Lighting",
    "Sound",
    "Editorial",
  ],
  Video: ["Art direction", "Camera", "Sound", "Editorial"],
  Game: ["Design", "Art", "Animation", "Engineering", "Audio", "QA"],
  Maker: ["Design", "Materials", "Fabrication", "Testing"],
  "R&D": ["Research", "Prototyping", "Testing"],
  Custom: [],
};
export const structures = [
  "Project",
  "Series",
  "Season",
  "Episode",
  "Short film",
  "Feature film",
  "Shot",
];
export const modules = {
  writer: {
    write: "Script",
    outline: "Scene cards",
    documents: "Resources",
    mood: "Moodboard",
    review: "Review",
    production: "Departments",
    departments: "Breakdown",
    languages: "Languages",
    reports: "Reports",
    coverage: "Script coverage",
  },
  flow: {
    story: "Storyboard & animatic",
    edit: "Edit",
    upload: "Upload",
    review: "Feedback",
    view: "View",
  },
};
export const positions = {
  "Use module settings": null,
  Writer: ["writer/write", "writer/outline"],
  "Storyboard artist": [
    "writer/write",
    "writer/outline",
    "writer/coverage",
    "flow/story",
  ],
  Editor: ["flow/edit", "flow/upload", "flow/review", "flow/view"],
  Reviewer: ["writer/review", "flow/view", "flow/review"],
  Custom: [],
};
export const shortcuts = {
  Script: ["Cutroom", "script"],
  "Shot list": ["Cutroom", "shotlist"],
  "Scene cards": ["Cutroom", "outline"],
  Breakdown: ["Cutroom", "departments"],
  Sheets: ["Cutroom", "sheets"],
  Word: ["Cutroom", "word"],
  Slides: ["Cutroom", "slides"],
  "Studio inventory": ["Cutroom", "studio inventory"],
  "Picture breakdown": ["Cutroom", "picture breakdown"],
  Organizer: ["Cutroom", "organizer"],
  Moodboard: ["Moodboard", ""],
  Storyboard: ["SceneFlow", "storyboard"],
  Animatic: ["SceneFlow", "animatic"],
  Edit: ["SceneFlow", "edit"],
  Player: ["SceneFlow", "view"],
  SceneFlow: ["SceneFlow", ""],
  Cutroom: ["Cutroom", ""],
};
const get = (a, k) => a?.find((x) => x.id === k),
  unique = (a) => [...new Set(a)];
const check = (b, msg = "This change is unavailable.") => {
  if (!b) throw new Error(msg);
};
const label = (s, n = 120) => {
  check(
    typeof s === "string" && s.trim() && s.trim().length <= n,
    "Enter a valid name or value.",
  );
  return s.trim();
};
const note = (s, n = 3000) => (s ? label(s, n) : "");
const uid = () => crypto.randomUUID();
function count(value, max = 9999) {
  const n = Number(value || 0);
  check(Number.isInteger(n) && n >= 0 && n <= max, "Check the number entered.");
  return n;
}
function validateDates({ start, due }) {
  check(
    (!start || validDay(start)) &&
      (!due || validDay(due)) &&
      (!start || !due || start <= due),
    "Check the date range.",
  );
}
function setup(a, members) {
  const type = a.type || "Custom",
    structure = a.structure || "Project";
  check(Object.hasOwn(templates, type) && structures.includes(structure));
  check(
    !a.supervisor || members.includes(a.supervisor),
    "Choose a supervisor with access.",
  );
  validateDates(a);
  return {
    type,
    structure,
    supervisor: a.supervisor || "",
    symbol: note(a.symbol, 8),
    description: note(a.description),
    start: a.start || "",
    due: a.due || "",
    runtime: count(a.runtime, 99999),
    season: count(a.season),
    episode: count(a.episode),
    stage: note(a.stage),
    departments: unique(
      (a.departments ?? templates[type]).map((s) => label(s, 65)),
    ).slice(0, 60),
  };
}
export function createStructure(d, project, a, create) {
  if (!a.setup) return;
  const settings = setup(a.setup, project.members),
    series = settings.structure === "Series";
  const seasons = series ? count(a.setup.seasons, 50) : 0,
    episodes = series ? count(a.setup.episodes, 100) : 0;
  check(
    seasons * (episodes + 1) <= 250,
    "Create up to 250 linked projects in one step.",
  );
  const spaces = (d.spaces ??= {});
  spaces["p:" + project.id] = { settings };
  for (let s = 1; s <= seasons; s++) {
    const season = create("Season " + String(s).padStart(2, "0"), project.id);
    const data = {
      ...settings,
      description: "",
      structure: "Season",
      season: s,
      episode: 0,
    };
    spaces["p:" + season.id] = { settings: data };
    for (let e = 1; e <= episodes; e++) {
      const ep = create("Episode " + String(e).padStart(2, "0"), season.id);
      spaces["p:" + ep.id] = {
        settings: { ...data, structure: "Episode", episode: e },
      };
    }
  }
}
export function moduleRights(space, person, leaders = []) {
  const teams = (space?.groups || []).filter((t) => t.members.includes(person));
  const full =
    leaders.includes(person) ||
    space?.settings?.supervisor === person ||
    teams.some((t) => t.lead === person);
  const grants = teams.map((t) => t.roles?.[person]).filter(Boolean);
  const rows = grants.filter((r) => r.tabs);
  const tabs =
    full || !rows.length ? null : unique(rows.flatMap((r) => r.tabs));
  const level = (k) => {
    if (full || !grants.length) return "Edit";
    const relevant = rows.length
      ? rows.filter((r) => r.tabs.some((t) => t.startsWith(k + "/")))
      : grants;
    return relevant.some((r) => r[k] === "Edit")
      ? "Edit"
      : relevant.some((r) => r[k] === "View")
        ? "View"
        : "Off";
  };
  const flow = level("flow");
  return {
    writer: level("writer"),
    flow,
    story: tabs && !tabs.includes("flow/story") ? "Off" : flow,
    tabs,
  };
}
export const kindOf = (t) =>
  ({ Cutroom: "writer", SceneFlow: "flow", Storyboard: "story" })[t];
const fullRights = {
  edit: true,
  comment: true,
  upload: true,
  create: true,
  share: true,
};
function permissions(raw, row, admin, user) {
  if (admin || !row) return fullRights;
  let parent = row;
  for (let n = 0; parent && n <= raw.length; n++) {
    const r = parent.grants?.[user];
    if (r)
      return {
        edit: r.level === "Editor",
        comment: r.level !== "Viewer",
        upload: r.upload,
        create: r.create,
        share: false,
      };
    parent = get(raw, parent.parent);
  }
  return { ...fullRights, share: row.by === user };
}
export function projectData(d, p, id = "p:" + p.id) {
  const raw = d.spaces?.[id] || {};
  return {
    ...raw,
    groups: (raw.groups || []).map((t) => ({
      ...t,
      members: t.members.filter((k) => p.participants.includes(k)),
      lead: p.participants.includes(t.lead) ? t.lead : "",
      roles: Object.fromEntries(
        Object.entries(t.roles).filter(([k]) => p.participants.includes(k)),
      ),
    })),
  };
}
// Directory grants can narrow collaboration inside a space. They never grant project membership.
export function spaceView(d, u, projects, teams, boards, files, tasks, rights) {
  const spaces = {},
    production = {};
  for (const s of [...projects, ...teams]) {
    const division = teams.includes(s),
      id = (division ? "d:" : "p:") + s.id;
    const data = projectData(d, s, id);
    const raw = d.spaces?.[id] || {},
      members = s.participants;
    const manage = division
      ? s.leads.includes(u) || rights.includes("admin")
      : rights.includes("manage");
    const settings = { ...raw.settings };
    if (!members.includes(settings.supervisor)) settings.supervisor = "";
    const groups = data.groups;
    const allowed = (pid) =>
      division ? s.projects.includes(pid) : s.id === pid;
    if (
      settings.cover &&
      !files.some((f) => f.id === settings.cover && allowed(f.project))
    )
      delete settings.cover;
    const entries = (raw.entries || [])
      .filter((r) => {
        if (r.kind === "File")
          return files.some((f) => r.ref === f.id && allowed(f.project));
        if (r.kind === "Module")
          return boards.some(
            (b) =>
              r.ref === b.id &&
              allowed(b.project) &&
              (!["Storyboard", "Animatic"].includes(r.tool) ||
                get(projects, b.project)?.moduleRights.story !== "Off"),
          );
        if (r.kind === "Task")
          return tasks.some(
            (t) =>
              r.ref === t.id &&
              allowed(t.project) &&
              (!division || s.members.includes(t.owner)),
          );
        return true;
      })
      .map(({ grants, ...r }) => {
        const perm = permissions(
          raw.entries,
          get(raw.entries, r.id),
          manage,
          u,
        );
        return {
          ...r,
          perm,
          ...(perm.share
            ? {
                grants: Object.fromEntries(
                  Object.entries(grants || {}).filter(([k]) =>
                    members.includes(k),
                  ),
                ),
              }
            : {}),
        };
      });
    const chart = (raw.chart || []).filter(
      (n) => !n.person || members.includes(n.person),
    );
    const shifts = Object.fromEntries(
      Object.entries(raw.shifts || {}).filter(([k]) =>
        members.includes(k.split("/")[0]),
      ),
    );
    spaces[id] = {
      manage,
      settings,
      groups,
      entries,
      chart,
      shifts,
      ...(manage
        ? {
            staffNotes: (raw.staffNotes || []).filter((n) =>
              members.includes(n.person),
            ),
            shiftChanges: (raw.shiftChanges || []).filter((n) =>
              members.includes(n.person),
            ),
          }
        : {}),
      order: (raw.order || []).filter((k) => members.includes(k)),
    };
    if (!division) {
      const jobs = d.studio?.desks?.[s.id]?.jobs || {};
      const local = tasks.filter((t) => t.project === s.id);
      const keys = new Map(local.map((t) => [jobs[t.id]?.key || t.id, t.id]));

      const items = boards
        .filter((b) => b.project === s.id && b.type === "Cutroom")
        .flatMap((b) =>
          (d.studio?.scripts?.[b.id]?.items || []).map(
            ({ id, anchor, stage, category, name, description, assetKey }) => ({
              id,
              anchor,
              stage,
              category,
              name,
              description,
              assetKey,
              board: b.id,
            }),
          ),
        );
      production[s.id] = {
        items,
        jobs: Object.fromEntries(
          local.map((t) => [
            t.id,
            {
              parent: keys.get(jobs[t.id]?.parent),
              team: t.department || jobs[t.id]?.team,
            },
          ]),
        ),
      };
    }
  }
  return { spaces, production };
}

function teamRecord(x, members) {
  const ids = unique(x.members);
  check(
    ids.every((k) => members.includes(k)) && (!x.lead || ids.includes(x.lead)),
    "Choose members and a lead from this workspace.",
  );
  const roles = {};
  for (const k of ids) {
    const r = x.roles?.[k] || {},
      preset = r.preset || "Use module settings";
    check(Object.hasOwn(positions, preset));
    const tabs = preset === "Custom" ? unique(r.tabs) : positions[preset];
    check(
      !tabs ||
        tabs.every((t) =>
          Object.entries(modules).some(([key, values]) =>
            Object.keys(values).some((a) => key + "/" + a === t),
          ),
        ),
    );
    const levels = ["Edit", "View", "Off"];
    check(
      [r.writer || "Edit", r.flow || "Edit"].every((l) => levels.includes(l)),
    );
    roles[k] = {
      title: note(r.title, 80),
      preset,
      tabs,
      writer: r.writer || "Edit",
      flow: r.flow || "Edit",
    };
  }
  return {
    name: label(x.name),
    symbol: note(x.symbol, 8),
    description: note(x.description),
    visible: x.visible !== false,
    lead: x.lead || "",
    members: ids,
    roles,
  };
}
export function changeSpace(d, v, a, now) {
  const key = a.space,
    s = v.spaces[key];
  check(
    s && Object.hasOwn(v.spaces, key),
    "Open an accessible project or division.",
  );
  const division = key.startsWith("d:"),
    target = get(division ? v.teams : v.projects, key.slice(2));
  check(target);
  const live = ((d.spaces ??= {})[key] ??= {}),
    user = v.user,
    members = target.participants;
  const allowed = (pid) =>
    division ? target.projects.includes(pid) : target.id === pid;
  const x = a.value || {};
  if (
    [
      "settings",
      "archive",
      "group",
      "removeGroup",
      "order",
      "chart",
      "shift",
      "staffNote",
    ].includes(a.action)
  ) {
    check(s.manage, "Ask a workspace lead to make this change.");
    if (a.action === "shift" || a.action === "staffNote") {
      check(division && members.includes(x.person));
      const stamp = { by: user, person: x.person, at: now };
      if (a.action === "shift") {
        const time = (t) =>
          typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
        check(
          validDay(x.date) &&
            (x.absent ||
              x.clear ||
              (time(x.start) && time(x.end) && x.start < x.end)),
          "Choose valid working hours.",
        );
        const shifts = (live.shifts ??= {}),
          key = x.person + "/" + x.date;
        const value = x.absent
          ? { absent: true }
          : { start: x.start, end: x.end };
        if (x.clear) delete shifts[key];
        else shifts[key] = value;
        (live.shiftChanges ??= []).unshift({
          ...stamp,
          date: x.date,
          value: x.clear
            ? "Cleared"
            : x.absent
              ? "Absent"
              : x.start + " – " + x.end,
        });
      } else
        (live.staffNotes ??= []).unshift({
          ...stamp,
          text: label(x.text, 3000),
        });
    } else if (a.action === "settings") {
      check(
        !x.cover ||
          v.files.some(
            (f) =>
              f.id === x.cover &&
              allowed(f.project) &&
              /\.(png|webp|gif|jpe?g)$/i.test(f.name),
          ),
      );
      const appearance = {
        color: /^#[0-9a-f]{6}$/i.test(x.color) ? x.color : "",
        cover: x.cover || "",
      };
      if (division)
        live.settings = {
          ...appearance,
          code: note(x.code, 8),
          showScore: x.showScore !== false,
          symbol: note(x.symbol, 8),
          description: note(x.description),
          supervisor: members.includes(x.supervisor) ? x.supervisor : "",
        };
      else {
        const next = setup(x, members),
          name = label(x.name);
        check(
          !d.projects.some(
            (p) =>
              p.parent === target.parent &&
              p.id !== target.id &&
              p.name.toLowerCase() === name.toLowerCase(),
          ),
          "This name already exists here.",
        );
        get(d.projects, target.id).name = name;
        live.settings = { ...s.settings, ...next, ...appearance };
      }
    } else if (a.action === "archive") {
      check(!division);
      live.settings = { ...s.settings, archived: !!x.archived };
    } else if (a.action === "group" || a.action === "removeGroup") {
      const groups = (live.groups ??= []),
        current = get(groups, x.id);
      check(!x.id || current);
      if (a.action === "removeGroup") {
        check(current);
        live.groups = groups.filter((g) => g !== current);
        for (const task of d.tasks)
          if (task.group === current.id) delete task.group;
      } else {
        const row = teamRecord(x, members);
        check(
          !groups.some(
            (t) =>
              t !== current && t.name.toLowerCase() === row.name.toLowerCase(),
          ),
          "Choose a different team name.",
        );
        if (current) {
          Object.assign(current, row);
          for (const task of d.tasks)
            if (task.group === current.id && !row.members.includes(task.owner))
              delete task.group;
        } else groups.push({ id: uid(), ...row });
      }
    } else if (a.action === "order") {
      check(
        x.order.length === members.length &&
          members.every((k) => x.order.includes(k)),
      );
      live.order = x.order;
    } else {
      check(x.nodes.length <= 200);
      const ids = unique(x.nodes.map((n) => label(n.id)));
      check(ids.length === x.nodes.length);
      live.chart = x.nodes.map((n) => {
        check(!n.person || members.includes(n.person));
        return {
          id: n.id,
          person: n.person || "",
          title: label(n.title),
          role: note(n.role, 90),
          x: count(n.x),
          y: count(n.y),
          links: unique(n.links.filter((k) => k !== n.id && ids.includes(k))),
        };
      });
    }
    return;
  }
  const rows = (live.entries ??= []),
    current = get(rows, x.id),
    shown = get(s.entries, x.id);
  check(!x.id || shown);
  const rights = shown?.perm || fullRights;
  if (a.action === "comment") {
    check(current && rights.comment);
    (current.comments ??= []).push({
      id: uid(),
      text: label(x.text, 4000),
      by: user,
      at: now,
    });
  } else if (a.action === "remove") {
    check(current && rights.edit);
    for (const child of rows.filter((r) => r.parent === x.id)) {
      check(permissions(rows, child, s.manage, user).edit);
      child.parent = current.parent;
    }
    live.entries = rows.filter((r) => r !== current);
  } else if (a.action === "share") {
    check(current && rights.share && members.includes(x.person));
    const grants = (current.grants ??= {});
    if (x.level === "Inherit") delete grants[x.person];
    else {
      check(["Viewer", "Commenter", "Editor"].includes(x.level));
      grants[x.person] = {
        level: x.level,
        upload: !!x.upload,
        create: !!x.create,
      };
    }
  } else if (a.action === "entry") {
    const kind = current?.kind || x.kind,
      parent = x.parent ?? current?.parent ?? "";
    const dest = get(s.entries, parent);
    check(
      !parent || dest?.kind === "Folder",
      "Choose a folder in this workspace.",
    );
    const cap = dest?.perm || fullRights;
    check(
      (!current || rights.edit) &&
        (kind === "File"
          ? cap.upload
          : kind === "Module"
            ? cap.create
            : cap.edit),
      "Ask a lead for permission in this folder.",
    );
    for (let dir = dest; dir; dir = get(s.entries, dir.parent))
      check(dir !== shown, "A folder cannot contain itself.");
    check(["Folder", "Note", "Link", "Task", "File", "Module"].includes(kind));
    const name = label(x.name ?? current?.name, 255);
    check(
      !rows.some(
        (r) =>
          r !== current &&
          r.parent === parent &&
          r.name.toLowerCase() === name.toLowerCase(),
      ),
      "That name is already in this folder.",
    );
    const row = { kind, name, parent, updated: now };
    if (kind === "Note") row.text = note(x.text ?? current?.text, 30000);
    if (kind === "Link") {
      row.url = label(x.url ?? current?.url, 3000);
      check(
        URL.canParse(row.url) &&
          ["http:", "https:"].includes(new URL(row.url).protocol),
        "Use a web link starting with https:// or http://.",
      );
    }
    if (["Task", "Module", "File"].includes(kind)) {
      const targetRow = get(
        kind === "Task" ? v.tasks : kind === "Module" ? v.boards : v.files,
        current?.ref || x.ref,
      );
      check(targetRow && allowed(targetRow.project));
      if (division && kind === "Task")
        check(target.members.includes(targetRow.owner));
      row.ref = targetRow.id;
      if (kind === "Module") {
        row.tool = current?.tool || x.tool || targetRow.type;
        check(
          Object.hasOwn(shortcuts, row.tool) &&
            shortcuts[row.tool][0] === targetRow.type,
        );
        if (["Storyboard", "Animatic"].includes(row.tool))
          check(
            get(v.projects, targetRow.project).moduleRights.story !== "Off",
          );
      }
    }
    if (current) Object.assign(current, row);
    else rows.push({ ...row, id: uid(), by: user, at: now });
  } else throw new Error("Unknown workspace action.");
}
export function productionRows(d, ids) {
  return ids.flatMap((project) => {
    const meta = d.production[project],
      boards = d.boards.filter((b) => b.project === project);
    const rows = [];
    for (const b of boards) {
      // Saved Studio headings already carry the correct route and edit rights in meta.items.
      if (b.record?.kind==="script" && meta.items.some(i=>i.board===b.id && i.category==="Scenes")) continue;
      for (const s of b.scenes || [])
        rows.push({
          category: "Scenes",
          id: s.id,
          name: s.heading,
          description: s.body,
          anchor: s.id,
          board: b.id,
        });
      for (const s of b.shots || [])
        rows.push({
          category: "Shots",
          id: s.clip,
          name: s.shot || s.clip,
          at: s.start,
          stage: s.stage,
          description: s.author,
          anchor: s.clip,
          board: b.id,
        });
    }
    for (const i of meta.items) {
      if (
        ["Scene", "Scenes"].includes(i.category) &&
        rows.some(
          (r) =>
            r.board === i.board &&
            r.category === "Scenes" &&
            r.anchor === i.anchor,
        )
      )
        continue;
      rows.push(i);
    }
    const flow =
      d.storyboards.find((x) => x.project === project)?.flow ||
      boards.find((b) => b.type === "SceneFlow")?.id;
    if (flow)
      for (const [i, s] of visibleStoryboard(d, project).entries())
        rows.push({
          category: "Storyboard",
          id: s.id,
          name: (s.name || "Storyboard") + " · Panel " + (i + 1),
          anchor: s.id,
          shot: s.shot,
          description: s.caption,
          board: flow,
        });
    for (const pic of d.pictures.filter((p) => p.project === project))
      for (const item of pic.items)
        rows.push({
          category: item.category,
          id: item.id,
          name: item.title,
          description: item.note,
          file: pic.file,
          version: pic.version,
          task: item.task,
          ...(d.deployed && d.viewer && {canPlan:!!d.viewer.manage}),
          board: "picture:" + pic.file + ":" + pic.version,
        });
    return rows.map((row) => ({
      ...row,
      project,
      key: JSON.stringify([project, row.board, row.category, row.id]),
    }));
  });
}
export function itemRoute(board, row) {
  const writer = board.type === "Cutroom";
  return studioRoute({
    project: row.project,
    module: writer ? "writer" : "flow",
    [writer ? "script" : "flow"]: board.id,
    ...(row.category === "Storyboard"
      ? { mode: "storyboard", panel: row.anchor, shot: row.shot }
      : row.category === "Shots"
        ? { at: row.at, source: row.anchor }
        : {
            anchor: row.anchor || "",
            ...(row.assetKey ? { item: row.assetKey } : {}),
          }),
  });
}
export function planWork(d, v, a, now, apply) {
  const available = productionRows(
    v,
    v.projects.map((p) => p.id),
  );
  const keys = new Set();
  check(a.work.length > 0 && a.work.length <= 100);
  for (const x of a.work) {
    const row = available.find((r) => r.key === x.key),
      p = get(v.projects, row?.project);
    check(
      p && row && !keys.has(x.key),
      "This production item has changed or was already selected.",
    );
    keys.add(x.key);
    const t = get(v.tasks, x.task);
    if (x.task)
      check(
        t &&
          t.project === p.id &&
          (t.owner === v.user || v.rights.includes("manage")),
      );
    else {
      check(
        !v.tasks.some((t) => t.workKeys?.includes(x.key)),
        "This item already has a task.",
      );
      apply(
        d,
        v.user,
        {
          op: "task",
          project: p.id,
          title: x.title || row.name,
          phase: x.phase || p.phases[0],
          description: row.description || "",
          owner: x.owner || v.user,
          priority: "Normal",
          start: x.start || "",
          due: x.due || "",
        },
        now,
      );
    }
    const task = t ? get(d.tasks, t.id) : d.tasks[0];
    task.workKeys = unique([...(task.workKeys || []), x.key]);
    const board = get(v.boards, row.board);
    if (board || row.file) {
      const ref = row.file
        ? { kind: "File", id: row.file, version: row.version }
        : { kind: board.type, id: board.id };
      if (row.category === "Shots")
        Object.assign(ref, { clip: row.anchor, at: row.at });
      else if (
        board?.type === "Cutroom" &&
        board.scenes?.some((s) => s.id === row.anchor)
      )
        ref.scene = row.anchor;
      if (board && !task.studioSource)
        task.studioSource = {
          board: board.id,
          item: row.id,
          title: row.name,
          route: itemRoute(board, row),
        };
      const previous = v.taskReferences[task.id] || [];
      if (row.file && !t) {
        task.file = row.file;
        task.version = row.version;
      }
      setTaskRefs(d, v, task, [...previous, ref]);
      v.taskReferences[task.id] = d.taskReferences[task.id].filter((x) =>
        x.kind === "File" ? get(v.files, x.id) : get(v.boards, x.id),
      );
    }
    if (!t) task.department = note(x.department || row.category, 65);
  }
}
