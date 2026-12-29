import { validDay } from "./task-work.mjs";

export const panelNames = {
  creative: "Subprojects & creative",
  files: "Files",
  pictures: "Picture breakdowns",
  tasks: "Tasks",
  thread: "Main thread",
  schedule: "Schedule",
  people: "Members",
  activity: "Project updates",
  review: "Review queue",
  mine: "My work",
  mood: "Moodboards",
  shots: "SceneFlow",
  script: "Cutroom",
  storyboard: "Storyboard",
  shifts: "Work calendar",
  progress: "Phase progress",
  directory: "Directory",
  projects: "Projects",
  teamProgress: "Team progress",
  breakdown: "Breakdown sheet",
  shotList: "Shot list",
  episodes: "Episode tracker",
  chart: "Org chart",
  gallery: "Gallery",
  player: "Player",
  calendar: "Calendar",
};
export const defaultPanels = [
  { id: "creative", wide: true },
  { id: "files", wide: true },
  { id: "tasks", wide: false },
  { id: "thread", wide: false },
];
export const pictureCategories = [
  "Character",
  "Prop",
  "Location",
  "Set",
  "Costume",
  "Artwork",
  "Other",
];
export const pictureFor = (d, file, version) =>
  d.pictures?.find((b) => b.file === file && b.version === version);
export const areaCounts = (d, project) =>
  Object.fromEntries(
    (d.pictures || [])
      .filter((b) => b.project === project && b.items.length)
      .map((b) => [b.file + ":" + b.version, b.items.length]),
  );
export const forTask = (d, id) =>
  (d.pictures || []).filter((b) => b.items.some((row) => row.task === id));
export function pictureTasks(d, r) {
  if (!r) return [];
  const matches = r.scene
    ? (b, i) => i.scene?.board === r.id && i.scene.scene === r.scene
    : (b) =>
        b.file === (r.kind === "File" ? r.id : r.file) &&
        b.version === r.version;
  return (d.pictures || []).flatMap((b) =>
    b.items.filter((i) => i.task && matches(b, i)).map((i) => i.task),
  );
}
function requireThat(
  value,
  message = "You do not have access to this action.",
) {
  if (!value) throw Error(message);
}
function label(value, max = 120, optional = false) {
  const text = value ?? "";
  requireThat(
    typeof text === "string" &&
      (optional || text.trim()) &&
      text.trim().length <= max,
    "Check the name or instructions for each area.",
  );
  return text.trim();
}
export function movePanel(panels, from, to) {
  if (
    ![from, to].every(
      (n) => Number.isInteger(n) && n >= 0 && n < panels.length,
    ) ||
    from === to
  )
    return panels;
  const order = panels.slice();
  order.splice(to, 0, order.splice(from, 1)[0]);
  return order;
}
export function saveLayout(d, v, p, a) {
  const key = a.division ? "d:" + a.division : p?.id;
  requireThat(a.division ? v.teams.some((t) => t.id === a.division) : p);
  const panels = a.panels;
  const prefs = (d.prefs[v.user] ??= {});
  const layouts = { ...prefs.layouts };
  if (panels === null) delete layouts[key];
  else {
    requireThat(
      Array.isArray(panels) &&
        panels.length &&
        panels.every(
          (x) =>
            x &&
            Object.hasOwn(panelNames, x.id) &&
            typeof x.id === "string" &&
            typeof x.wide === "boolean",
        ) &&
        new Set(panels.map((x) => x.id)).size === panels.length,
      "Choose at least one panel. Each panel can appear once.",
    );
    layouts[key] = panels.map(({ id, wide, source }) => {
      requireThat(
        !source ||
          (typeof source === "string" && Object.hasOwn(v.spaces, source)),
      );
      return { id, wide, ...(source ? { source } : {}) };
    });
  }
  prefs.layouts = layouts;
}
export function visiblePictures(d, files, manager) {
  return (d.pictures || [])
    .filter((row) =>
      files.some(
        (f) =>
          f.id === row.file &&
          f.project === row.project &&
          f.versions[row.version - 1],
      ),
    )
    .map((b) =>
      manager ? b : { ...b, items: b.items.map(({ cost, ...area }) => area) },
    );
}
export function hasOutline(points) {
  const area = points.reduce((sum, [x, y], i) => {
    const [u, v] = points[(i + 1) % points.length];
    return sum + x * v - y * u;
  }, 0);
  return Math.abs(area) > 0.00004;
}
function region(i) {
  const unit = (n) => Number.isFinite(n) && n >= 0 && n <= 1;
  const { x, y, w, h, points } = i;
  requireThat(
    [x, y, w, h].every(unit) &&
      w >= 0.005 &&
      h >= 0.005 &&
      x + w <= 1.000001 &&
      y + h <= 1.000001,
    "Draw an area within the image.",
  );
  if (points) {
    requireThat(
      Array.isArray(points) &&
        points.length >= 3 &&
        points.length <= 200 &&
        points.every(
          (p) =>
            Array.isArray(p) &&
            p.length === 2 &&
            p.every(unit) &&
            p[0] >= x - 0.000001 &&
            p[0] <= x + w + 0.000001 &&
            p[1] >= y - 0.000001 &&
            p[1] <= y + h + 0.000001,
        ) &&
        hasOutline(points),
      "Check the outline of the area.",
    );
  }
  return { x, y, w, h, ...(points ? { points } : {}) };
}
// Plan the complete change before touching any record. A failed batch creates no tasks.
export function changePicture(d, v, p, f, a, now) {
  requireThat(p && f?.project === p.id && v.rights.includes("manage"));
  requireThat(
    /\.(gif|jpe?g|png|webp)$/i.test(f.name) &&
      Number.isInteger(a.version) &&
      f.versions[a.version - 1],
    "Choose an image revision in this project.",
  );
  const prev = pictureFor(d, f.id, a.version);
  requireThat(
    a.revision === (prev?.revision ?? 0),
    "This breakdown changed. Reopen the image to load the newer version.",
  );
  if (a.source) {
    const board = v.boards.find(
      (b) =>
        b.project === p.id && b.type === "Moodboard" && b.id === a.source.board,
    );
    requireThat(
      board?.images.some(
        (r) =>
          r.image === a.source.image &&
          r.file === f.id &&
          r.version === a.version,
      ),
      "This board image changed. Reopen it to continue.",
    );
  }
  requireThat(
    Array.isArray(a.items) &&
      a.items.length <= 80 &&
      new Set(a.items.map((i) => i?.id)).size === a.items.length,
    "Use up to 80 unique areas.",
  );
  const event = { at: now, by: v.user };
  const staged = [];
  function assign(opts, title, description, checks = []) {
    const { owner, phase, due = "" } = opts;
    requireThat(
      p.participants.includes(owner) &&
        p.phases.includes(phase) &&
        phase !== p.done,
      "Choose a project member and an open phase.",
    );
    requireThat(due === "" || validDay(due), "Choose a valid deadline.");
    const id = crypto.randomUUID();
    staged.push({
      id,
      project: p.id,
      owner,
      title,
      description,
      checks,
      phase,
      due,
      start: "",
      blocked: "",
      priority: "Normal",
      review: "",
      history: [
        {
          ...event,
          kind: "Assigned work",
          text: "Assigned from " + f.name + " · v" + a.version,
        },
      ],
    });
    return id;
  }
  const grouped = a.items.filter((i) => i?.group);
  requireThat(!grouped.length || a.group, "Add the group task details.");
  const groupId = grouped.length
    ? assign(
        a.group,
        label(a.group.title),
        label(a.group.note, 1200, true),
        grouped.map((i) => [label(i.title), false]),
      )
    : "";
  const items = a.items.map((i) => {
    requireThat(
      i && typeof i.id === "string" && /^[a-z\d_-]{1,80}$/i.test(i.id),
      "Choose a valid area.",
    );
    const row = {
      id: i.id,
      title: label(i.title),
      note: label(i.note, 1200, true),
      ...region(i),
      category: i.category || "Artwork",
      department: label(i.department, 80, true),
    };
    requireThat(
      pictureCategories.includes(row.category),
      "Choose an item category.",
    );
    for (const key of ["cost", "hours"]) {
      if (i[key] == null || i[key] === "") continue;
      requireThat(
        Number.isFinite(i[key]) && i[key] >= 0 && i[key] <= 1e9,
        "Use a positive estimate.",
      );
      row[key] = i[key];
    }
    if (i.scene) {
      const b = v.boards.find(
        (b) =>
          b.project === p.id && b.id === i.scene.board && b.type === "Cutroom",
      );
      requireThat(
        b?.scenes?.some((s) => s.id === i.scene.scene),
        "Choose a scene from this project.",
      );
      row.scene = { board: b.id, scene: i.scene.scene };
    }
    requireThat(
      [i.task, i.create, i.group].filter(Boolean).length <= 1,
      "Choose one task for this area.",
    );
    if (i.task) {
      requireThat(
        v.tasks.some((t) => t.project === p.id && t.id === i.task),
        "Choose a task from this project.",
      );
      row.task = i.task;
    } else if (i.group) row.task = groupId;
    else if (i.create) row.task = assign(i.create, row.title, row.note);
    return row;
  });
  const previous = prev?.items || [];
  const touched = new Set(
    [...previous, ...items].map((i) => i.task).filter(Boolean),
  );
  const linked = (rows, id) => rows.filter((i) => i.task === id);
  for (const t of v.tasks.filter(
    (t) => t.project === p.id && touched.has(t.id),
  )) {
    const before = linked(previous, t.id),
      after = linked(items, t.id);
    const publicNotes = (rows) =>
      rows.map((i) => [
        i.id,
        i.title,
        i.note,
        i.category,
        i.department || "",
        i.hours,
        i.scene?.board,
        i.scene?.scene,
        i.x,
        i.y,
        i.w,
        i.h,
        i.points,
      ]);
    if (
      JSON.stringify(publicNotes(before)) === JSON.stringify(publicNotes(after))
    )
      continue;
    const verb = !after.length
      ? "Unlinked"
      : !before.length
        ? "Linked"
        : "Updated";
    t.history.unshift({
      ...event,
      text: verb + " picture breakdown · " + f.name + " · v" + a.version,
      kind: "Task updated",
    });
  }
  d.tasks.unshift(...staged);
  const record = {
    project: p.id,
    file: f.id,
    version: a.version,
    revision: a.revision + 1,
    ...event,
    items,
  };
  if (prev) Object.assign(prev, record);
  else (d.pictures ??= []).push(record);
}

export function bounds(points) {
  const xs = points.map(([x]) => x),
    ys = points.map(([, y]) => y);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
export function reshape(item, rect) {
  const w = Math.max(0.025, Math.min(1, rect.w)),
    h = Math.max(0.025, Math.min(1, rect.h));
  const x = Math.max(0, Math.min(1 - w, rect.x)),
    y = Math.max(0, Math.min(1 - h, rect.y));
  const fit = (n) => Math.max(0, Math.min(1, n));
  const points = item.points?.map(([a, b]) => [
    fit(x + ((a - item.x) * w) / item.w),
    fit(y + ((b - item.y) * h) / item.h),
  ]);
  return { ...item, x, y, w, h, points };
}
export function pictureCsv(d, items) {
  const header = [
    "Area",
    "Category",
    "Department",
    "Task",
    "Owner",
    "Phase",
    "Due",
    "Hours",
    "Cost (BDT)",
    "Notes",
  ];
  const rows = items.map((i) => {
    const t = d.tasks.find((t) => t.id === i.task);
    return [
      i.title,
      i.category,
      i.department,
      t?.title,
      d.people[t?.owner]?.name,
      t?.phase,
      t?.due,
      i.hours,
      i.cost,
      i.note,
    ];
  });
  const cell = (v) => {
    const text = String(v ?? "").replaceAll('"', '""');
    return '"' + (/^\s*[=+@-]/.test(text) ? "'" : "") + text + '"';
  };
  return [header, ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
}
export function addPictureExamples(d) {
  d.examples ??= {};
  if (d.examples.pictureAreas) return;
  d.examples.pictureAreas = true;
  for (const [file, project] of [
    ["sheet", "head"],
    ["character-poses", "alif"],
  ]) {
    const f = d.files.find((f) => f.id === file && f.project === project);
    if (!f || f.versions[0]?.src !== "sheet.jpg" || pictureFor(d, file, 1))
      continue;
    const task = (id) =>
      d.tasks.find((t) => t.id === id && t.project === project)?.id;
    const scene =
      project === "head" &&
      d.boards.some(
        (b) =>
          b.id === "head-script" &&
          b.project === project &&
          b.scenes?.some((s) => s.id === "scene-1"),
      )
        ? { board: "head-script", scene: "scene-1" }
        : undefined;
    const items = [
      {
        id: "eyelids",
        title: "Eyelid arc",
        category: "Character",
        x: 0.14,
        y: 0.455,
        w: 0.245,
        h: 0.166,
        note: "Keep both pupils visible just before the blink.",
        task: task("t0"),
        scene,
      },
      {
        id: "ear",
        title: "Ear silhouette",
        category: "Character",
        x: 0.675,
        y: 0.147,
        w: 0.19,
        h: 0.37,
        note: "Check the outer curve against the side view.",
        task: task("t2") || task("pose-check"),
      },
      {
        id: "muzzle",
        title: "Muzzle seam",
        category: "Character",
        x: 0.557,
        y: 0.56,
        w: 0.138,
        h: 0.198,
        note: "Soften the transition between the nose and chin.",
      },
    ];
    (d.pictures ??= []).push({
      file,
      project,
      version: 1,
      revision: 1,
      by: "th",
      at: f.versions[0].at,
      items,
    });
  }
}
