import { directoryIds } from "./member-directory.mjs";
import { messageTitle } from "./message-preview.mjs";
import { boardRef, moment, sourceRoute, cueTime } from "./creative-links.mjs";
import { taskRoute } from "./task-work.mjs";
import { requestTitle, typeLabel } from "./requests.mjs";

const normalize = (s) =>
  s.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
export function searchPortal(d, value) {
  const q = normalize(value);
  if (!q || !d) return [];
  const people = d.people;
  const terms = q.split(" ");
  const paths = new Map(d.projects.map((p) => [p.id, p.path]));
  const rows = [];
  function add(kind, name, detail, route, person) {
    const label = normalize(name);
    const full = label + " " + normalize(detail + " " + kind);
    if (!terms.every((t) => full.includes(t))) return;
    const rank =
      label === q
        ? 0
        : label.startsWith(q)
          ? 1
          : label.includes(q)
            ? 2
            : terms.every((t) => label.includes(t))
              ? 3
              : 4;
    rows.push({ kind, name, detail, route, person, rank });
  }
  for (const p of d.projects)
    add("Project", p.name, p.path.split(" / ").slice(0, -1).join(" / "), [
      "Projects",
      p.id,
    ]);
  for (const p of d.projects)
    if (q.includes("board") || normalize(p.name) === q)
      add("Taskboard", p.name + " board", p.path, ["Taskboard", p.id]);
  for (const t of d.teams || []) add("Team", t.name, t.type, ["Teams", t.id]);
  for (const [key, s] of Object.entries(d.spaces || {})) {
    const division = key.startsWith("d:"),
      k = key.slice(2),
      route = [division ? "Divisions" : "Projects", k],
      detail = division ? d.teams.find((t) => t.id === k)?.name : paths.get(k);
    for (const group of s.groups.filter((t) => t.visible))
      add("Team", group.name, detail, [...route, "People", group.id]);
    for (const entry of s.entries)
      add("Directory", entry.name, detail + " · " + entry.kind, [
        ...route,
        "Directory",
        entry.parent || "_",
        entry.id,
      ]);
  }
  for (const u of directoryIds(d)) {
    const person = people[u];
    add(
      "Member",
      person.name,
      person.role + " · " + person.team,
      ["Members", u],
      u,
    );
  }
  for (const b of d.boards) {
    add(b.type, b.name, paths.get(b.project), [b.type, b.project, b.id]);
    for (const shot of b.shots || [])
      add(
        "SceneFlow",
        shot.shot + " · V" + shot.take,
        b.name + " · " + paths.get(b.project),
        sourceRoute(d, moment(b, shot)),
      );
    for (const n of b.notes || [])
      add(
        "SceneFlow",
        n.note + " · " + n.shot + " · V" + n.take,
        b.name + " · " + cueTime(n.at) + " · " + paths.get(b.project),
        sourceRoute(d, { ...boardRef(b), ...n }),
      );
    for (const s of b.scenes || [])
      add("Cutroom", s.heading, b.name + " · " + paths.get(b.project), [
        b.type,
        b.project,
        b.id,
        s.id,
      ]);
  }
  for (const t of d.tasks)
    add("Task", t.title, [paths.get(t.project), people[t.owner]?.name].filter(Boolean).join(" · "), [
      "Projects",
      t.project,
      "Task",
      t.id,
    ]);
  for (const b of d.pictures || []) {
    const file = d.files.find((f) => f.id === b.file);
    if (file)
      for (const item of b.items)
        add(
          "File",
          item.title,
          file.name + " · v" + b.version + " · " + paths.get(b.project),
          ["Projects", b.project, "File", file.id, b.version + "~" + item.id],
        );
  }
  for (const f of d.files)
    add("File", f.name, paths.get(f.project), [
      "Projects",
      f.project,
      "File",
      f.id,
    ]);

  for (const r of d.reports) {
    add(
      "Request",
      r.id + " · " + typeLabel(r.type),
      r.status + " · " + requestTitle(r),
      ["Reports", r.id],
    );
  }
  for (const m of d.posts.slice().reverse()) {
    if (m.taskId) {
      const t = d.tasks.find((t) => t.id === m.taskId);
      if (t)
        add(
          "Comment",
          messageTitle(m),
          (people[m.author]?.name || "") +
            " · " +
            t.title +
            " · " +
            paths.get(m.project),
          taskRoute(t, m.id),
        );
      continue;
    }
    const label =
      paths.get(m.project) ||
      (m.project.startsWith("dm:")
        ? "Direct message"
        : "#" +
          (d.teams.find((t) => t.id === m.project.slice(5))?.name ||
            m.project.slice(5)));
    add(
      m.parent ? "Reply" : "Message",
      messageTitle(m),
      [people[m.author]?.name,label].filter(Boolean).join(" · "),
      ["Messages", m.project, "Discussion", m.parent || m.id],
    );
  }
  return rows.sort((a, b) => a.rank - b.rank);
}
