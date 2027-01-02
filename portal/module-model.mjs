// @ts-check
// Start with tools42 in QBoard 70.1, then include both full editors everywhere.
export const shortcuts = [
  "Script",
  "Storyboard",
  "Edit",
  "Mood board",
  "Sheets",
  "Word",
  "Slides",
  "Studio inventory",
  "Picture breakdown",
  "Organizer",
];
export const moduleKinds = [...shortcuts, "Cutroom", "SceneFlow"];
export const moduleLabel = (tool) =>
  tool === "Moodboard" ? "Mood board" : tool;
export function savedTool(d, board) {
  const entry = d.spaces["p:" + board.project]?.entries.find(
    (r) => r.kind === "Module" && r.ref === board.id,
  );
  return entry?.tool || board.type;
}
export function moduleQuery(tool) {
  const module = ["Storyboard", "Edit", "SceneFlow"].includes(tool)
    ? "flow"
    : "writer";
  if (tool === "Mood board") return { module, board: "main" };
  return shortcuts.includes(tool)
    ? { module, mode: tool.toLowerCase() }
    : { module };
}
function archived(d, p) {
  const seen = new Set();
  for (
    let x = p;
    x && !seen.has(x.id);
    x = d.projects.find((parent) => parent.id === x.parent)
  ) {
    if (d.spaces["p:" + x.id]?.settings?.archived) return true;
    seen.add(x.id);
  }
  return false;
}
export function scopes(d) {
  const list = [
    { id: "General", name: "General", label: "General", group: "" },
  ];
  for (const [records, prefix, group] of [
    [d.projects, "p:", "Projects"],
    [d.teams, "d:", "Departments"],
  ]) {
    for (const p of records) {
      const id = prefix + p.id;
      const space = d.spaces[id];
      if (
        space &&
        !space.settings?.archived &&
        (prefix !== "p:" || !archived(d, p))
      )
        list.push({ id, name: p.name, label: p.path || p.name, group });
    }
  }
  return list;
}
function allowed(p, tool, write = false) {
  const k = tool === "Storyboard" ? "story" : moduleQuery(tool).module;
  const access = p?.moduleRights?.[k];
  return access === "Edit" || (!write && access === "View");
}
export function placements(d, tool) {
  const list = [
    {
      scope: "General",
      parent: "",
      label: "General",
      name: "General",
      projects: [],
    },
  ];
  for (const s of scopes(d).slice(1)) {
    const space = d.spaces[s.id],
      division = s.id.startsWith("d:");
    const ids = division
      ? d.teams.find((t) => t.id === s.id.slice(2)).projects
      : [s.id.slice(2)];
    const projects = d.projects.filter(
      (p) => ids.includes(p.id) && !archived(d, p) && allowed(p, tool, true),
    );
    if (!projects.length && !division) continue;
    const folders = space.entries.filter((r) => r.kind === "Folder");
    list.push({
      scope: s.id,
      parent: "",
      label: s.label,
      name: s.name,
      projects,
    });
    for (const f of folders) {
      if (!f.perm.create) continue;
      const chain = [],
        seen = new Set();
      for (
        let r = f;
        r && !seen.has(r.id);
        r = folders.find((x) => x.id === r.parent)
      ) {
        chain.unshift(r.name);
        seen.add(r.id);
      }
      list.push({
        scope: s.id,
        parent: f.id,
        label: [s.label, ...chain].join(" / "),
        name: s.name,
        projects,
      });
    }
  }
  return list;
}
export function localRole(file, user) {
  return file.owner === user ? "Owner" : file.grants?.[user];
}
export function visibleLocal(db, d, id) {
  const file = db?.files?.[id];
  if (!file || !localRole(file, d.user)) return null;
  if (file.scope !== "General" && !d.spaces[file.scope]) return null;
  return file;
}
export function updateCatalog(db, d, change) {
  const actor = d.user;
  const files = { ...db.files };
  if (change.action === "new") {
    const { id, name, tool, scope, parent = "" } = change.file;
    if (files[id] || !name.trim() || !moduleKinds.includes(tool))
      throw Error("Choose a tool and enter a name.");
    if (
      !placements(d, tool).some((p) => p.scope === scope && p.parent === parent)
    )
      throw Error("Choose an available folder.");
    files[id] = {
      id,
      name: name.trim(),
      tool,
      scope,
      parent,
      owner: actor,
      grants: {},
      comments: [],
      updated: Date.now(),
    };
  } else {
    const file = visibleLocal(db, d, change.id);
    if (!file) throw Error("This module is unavailable.");
    const role = localRole(file, actor);
    const next = { ...file, updated: Date.now() };
    if (change.action === "link") {
      if (
        role !== "Owner" ||
        !placements(d, file.tool).some(
          (p) => p.scope === change.scope && !p.parent,
        )
      )
        throw Error("Choose a project you can edit.");
      next.scope = change.scope;
      next.parent = "";
    } else if (change.action === "share") {
      const { person, role: grant, comment } = change;
      if (person) {
        if (
          role !== "Owner" ||
          person === actor ||
          !d.people[person] ||
          d.deployed ||
          !["Viewer", "Commenter", "Editor", "Remove"].includes(grant)
        )
          throw Error("Choose an available profile.");
        next.grants = { ...file.grants };
        if (grant === "Remove") delete next.grants[person];
        else next.grants[person] = grant;
      }
      if (comment?.trim()) {
        if (role === "Viewer") throw Error("Comment access is required.");
        next.comments = [
          ...file.comments,
          { by: actor, at: Date.now(), text: comment.trim() },
        ];
      }
    } else throw Error("Unknown module action.");
    files[file.id] = next;
  }
  return { ...db, files };
}


// A group owns independently authorized files. The same display title can
// occur in several groups, including in the same project and folder.
export function savedGroup(files, entry, project) {
  const slots = new Map(files.map(f => [f.record.slot,f]));
  const flow = slots.has("story") || slots.has("edit");
  const available = tab => !project?.tabs || project.tabs.some(r => r.tab === tab && r.level !== "off");
  const script=slots.get("write");
  const links = flow
    ? {Storyboard:slots.get("story"),Edit:slots.get("edit"), Feedback:available("flow/review") && slots.get("edit"),
       View:available("flow/view") && slots.get("edit")}
    : {Script:script,Storyboard:slots.get("mood"),"Mood board":slots.get("mood"),
       Sheets:slots.get("sheets"),Word:slots.get("word"),Slides:slots.get("slides"),
       "Studio inventory":available("writer/inventory")&&script,
       "Picture breakdown":available("writer/pictures")&&script,Organizer:available("writer/organizer")&&script};
  const filesByView = Object.fromEntries(Object.entries(links).filter(([,file])=>file));
  const board = Object.values(filesByView)[0];
  if (!board) return;
  if(!project)return {...board,name:board.groupTitle || board.name,local:true,board,filesByView,tool:flow?"SceneFlow":"Cutroom"};
  return { id:entry?.id || board.record.group_id, name:entry?.name || board.name,
    board, filesByView, entry, owner:board.owner, tool:flow?"SceneFlow":"Cutroom", scope:"p:"+project.id };
}

export function catalogItems(d, db, scope, type = "", query = "") {
  const items = [];
  const space = d.spaces[scope];
  const project = d.projects.find((p) => "p:" + p.id === scope);
  if (space) {
    const push = (b, entry = null) => {
      const p = d.projects.find((p) => p.id === b.project);
      const tool =
        b.type === "Moodboard" ? "Mood board" : entry?.tool || b.type;
      if (!p || (!b.record && !allowed(p, tool))) return;
      items.push({
        id: entry?.id || b.id,
        name: entry?.name || b.name,
        tool,
        scope,
        entry,
        board: b,
        owner: b.owner,
        updated: entry?.updated || b.updated,
      });
    };
    if (project) {
      for (const tool of ["Cutroom", "SceneFlow"]) {
        if (!allowed(project, tool)) continue;
        const board = d.boards.find(
          (b) => b.type === tool && b.project === project.id,
        );
        const name =
          project.name +
          (tool === "Cutroom" && space.settings?.structure === "Series"
            ? " Bible"
            : "");
        items.push({
          id: "app-" + tool,
          tool,
          scope,
          name,
          launcher: true,
          board: board || {
            id: "studio",
            type: tool,
            project: project.id,
            name,
          },
        });
      }
    }
    const mounted = new Set();
    const related = new Map();
    for (const board of d.boards) {
      const group = board.record?.group_id;
      if (!group || board.project !== project?.id) continue;
      if (!related.has(group)) related.set(group,[]);
      related.get(group).push(board);
      mounted.add(board.id);
    }
    for (const [group,files] of related) {
      const entry = space.entries.find(e => e.kind === "Group" && e.ref === group);
      const item = savedGroup(files,entry,project);
      if (item) items.push(item);
    }
    for (const entry of space.entries) {
      if (entry.kind !== "Module") continue;
      const b = d.boards.find((b) => b.id === entry.ref);
      if (b && !b.record?.group_id) {
        push(b, entry);
        mounted.add(b.id);
      }
    }
    for (const b of d.boards)
      if (b.project === project?.id && !mounted.has(b.id)) push(b);
  }
  const personal = new Map();
  for (const id of Object.keys(db?.files || {})) {
    const file = visibleLocal(db, d, id);
    if (file?.scope !== scope) continue;
    // An individual share is a single file. Do not suggest sibling access
    // to a recipient or combine snapshots that merely have the same title.
    const group=file.owner===d.user && scope==="General" && file.record?.group_id;
    if(!group)items.push({ ...file, local: true });
    else {
      if(!personal.has(group))personal.set(group,[]);
      personal.get(group).push(file);
    }
  }
  for(const files of personal.values()){
    const item=savedGroup(files,null,null);
    if(item)items.push(item);
  }
  const search = query.trim().toLowerCase();
  return items.filter(
    (r) => (!type || r.tool === type) && r.name.toLowerCase().includes(search),
  );
}

// Standalone Studio documents live under their own IndexedDB key. Build the
// actor-specific envelope on read so a stored revision cannot grant edit access.
export function editorRequest(current, d, file, { api, kind, body }) {
  const role = localRole(file, d.user);
  if (!role) throw Error("This module is unavailable.");
  const edit = role === "Owner" || role === "Editor";
  if (body && !edit) throw Error("Edit access required.");
  if (api === "ensure") return { result: { id: file.id } };
  const key = api === "state" || api === "message" ? "state" : kind;
  if (
    !["state", "writer", "flow", "story"].includes(key) ||
    !["state", "module", "message"].includes(api)
  )
    throw Error("This action requires a project.");
  const saved = current[key] || {
    revision: 0,
    data: key === "story" ? { shots: [] } : null,
  };
  const id = file.id,
    scope = "p/" + id;
  const people = Array.from(
    new Set([file.owner, d.user, ...Object.keys(file.grants)]),
  );
  const name = (k) => d.people[k]?.name || k;
  const actor = name(d.user),
    boss = name(file.owner);
  const roles = Object.fromEntries(
    people.map((k) => {
      const level = ["Editor", "Owner"].includes(localRole(file, k))
        ? "Edit"
        : "View";
      return [name(k), { writer: level, flow: level }];
    }),
  );
  function workspace(data) {
    const members = people.map(name);
    const root = {
      id,
      title: file.name,
      owner: boss,
      supervisor: boss,
      creator: boss,
      parent: "",
      projectMembers: members,
      divisions: ["Production"],
      team: "Production",
      projectTeams: [],
      status: "In progress",
      priority: 2,
      start: "",
      due: "",
    };
    return {
      messages: [],
      subteams: [],
      resources42: { [scope]: [] },
      ...data,
      tasks: [root, ...(data?.tasks || []).filter((t) => t.id !== id)],
      teams: { Production: members },
      leads: { Production: boss },
      people: members,
      suite: {
        [scope]: {
          writer: true,
          flow: true,
          roles,
          names42: { writer: file.name, flow: file.name },
        },
      },
      portal: {
        actor,
        boss,
        manager: file.owner === d.user,
        project: id,
        script: id,
        flow: id,
        boards: ["Cutroom", "SceneFlow"].map((type) => ({
          type,
          id,
          name: file.name,
          updated: file.updated,
        })),
      },
    };
  }
  if (!body)
    return {
      result: {
        ...saved,
        id,
        data: key === "state" ? workspace(saved.data) : saved.data,
      },
    };
  if (api !== "message" && body.revision !== saved.revision)
    throw Object.assign(Error("A newer edit was saved. Reopen this module."), {
      status: 409,
    });
  const data = api === "message" ? workspace(saved.data) : body.data;
  if (api === "message")
    data.messages = [...data.messages, { ...body, by: actor }];
  const value = { revision: saved.revision + 1, data };
  return {
    result: {
      id,
      revision: value.revision,
      ...(api === "message" ? { data } : {}),
    },
    next: { ...current, [key]: value },
  };
}
