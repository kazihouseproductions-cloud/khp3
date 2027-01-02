import { visibleLocal } from "./module-model.mjs";
import { ProjectLocation } from "./project-navigation";
import { useState, useEffect } from "react";
import {
  Plus,
  ChevronRight,
  ArrowLeft,
  ArrowUpRight,
  Layers,
  Folder,
  File,
  Users,
  Boxes,
  List,
  LayoutGrid,
  Settings2,
  MoreHorizontal,
  Copy,
  Trash2,
  Link2,
  NotebookPen,
  Upload,
  FolderOpen,
  SquareCheck,
  ClipboardList,
} from "lucide-react";
import {
  use,
  id,
  name,
  since,
  Btn,
  Empty,
  Select,
  Field,
  Tabs,
  pick,
  plural,
  matches,
  unique,
  pathOf,
  useViewSetting,
  MemberLink,
} from "./shared";
import { moduleLabel, savedTool } from "./module-model.mjs";
import { shortcuts } from "./spaces.mjs";
import { studioRoute } from "./studio/routes.mjs";

import { scopeData, SmallSearch, archived } from "./space-shared";
export function boardRoute(b, tool, extra = {}) {
  if (b.type === "Moodboard") return [b.canvas ? "Canvas" : b.type, b.project, b.id];
  const writer = b.type === "Cutroom",
    mode = shortcuts[tool]?.[1];
  return studioRoute({
    module: writer ? "writer" : "flow",
    project: b.project,
    [writer ? "script" : "flow"]: b.id,
    ...(mode ? { mode } : {}),
    ...extra,
  });
}
function trail(rows, k) {
  const path = [];
  for (let item = pick(rows, k); item; item = pick(rows, item.parent))
    path.unshift(item);
  return path;
}
function follow({ d, go, open }, ctx, x) {
  const route = ctx.route;
  if (x.kind === "Folder") go(...route, "Directory", x.id);
  else if (process.env.KHP_AUTH && x.kind === "Group") {
    const project = d.projects.find(p => "p:" + p.id === ctx.key);
    const board = d.boards.find(b => b.project === project?.id && b.record?.group_id === x.ref);
    if (board) go(...boardRoute(board,board.tool));
    else open("Item details", { space:ctx.key,entry:x.id });
  }
  else if (x.kind === "Module")
    go(...boardRoute(pick(d.boards, x.ref), x.tool));
  else if (x.kind === "Task") open("Task details", { task: x.ref });
  else if (x.kind === "File") open("File details", { file: x.ref });
  else if (x.kind === "Link")
    window.open(x.url, "_blank", "noopener,noreferrer");
  else open("Item details", { space: ctx.key, entry: x.id });
}
const types = {
  Folder,
  Note: NotebookPen,
  Link: Link2,
  Task: SquareCheck,
  Module: Layers,
  File,
  Project: FolderOpen,
  Team: Users,
  Division: Boxes,
  Bible: NotebookPen,
  Inventory: ClipboardList,
};
export function EntryForm() {
  const app = use(),
    { d, modal: m, show, send, go, open, busy, say } = app,
    ctx = scopeData(d, m.space, false);
  const rows = ctx.space.entries,
    row = pick(rows, m.entry);
  const [value, set] = useState(() =>
    row
      ? {
          id: row.id,
          ...(process.env.KHP_AUTH ? { version:row.record?.version } : {}),
          kind: row.kind,
          name: row.name,
          text: row.text,
          url: row.url,
          parent: row.parent,
          tool: row.tool,
        }
      : {
          name: m.name || "",
          kind: m.kind || "Folder",
          tool: m.tool || "Script",
          url: m.url || "",
          parent: m.parent || "",
          ref: m.ref || "",
        },
  );
  const [project, choose] = useState(
      !ctx.division ? ctx.target.id : ctx.projects[0]?.id || "",
    ),
    [person, select] = useState(""),
    [comment, type] = useState(""),
    [grant, setGrant] = useState({});
  const update = (patch) => set({ ...value, ...patch });
  const folders = rows.filter(
    (r) =>
      r.kind === "Folder" && !trail(rows, r.id).some((n) => n.id === value.id),
  );
  const write = async (action, payload = value) => {
    const result = await send(
      { op: "space", action, space: ctx.key, value: payload },
      action === "remove"
        ? "Removed from directory"
        : action === "comment"
          ? "Comment added"
          : "Saved",
    );
    if (result && (!process.env.KHP_AUTH || action!=="share")) show(null);
  };
  const submit = async (e) => {
    e.preventDefault();
    if (value.kind === "Upload")
      return open("Upload", {
        project,
        dropped: m.dropped,
        destination: { space: ctx.key, parent: value.parent },
      });
    if (value.kind === "Module" && !row && !value.ref) {
      const type = shortcuts[value.tool][0],
        data = await send(
          {
            op: "board",
            type,
            name: value.name,
            project,
            destination: {
              space: ctx.key,
              parent: value.parent,
              tool: value.tool,
            },
          },
          "Created in project",
        );
      if (data) go(...boardRoute(process.env.KHP_AUTH ? pick(data.boards,data.fileId) : data.boards.at(-1), value.tool));
    } else write("entry");
  };
  if (m.entry && !row) return <Empty>Item unavailable.</Empty>;
  const custom = !row && !m.kind,
    create = value.kind === "Module" && !value.ref && !row,
    upload = value.kind === "Upload",
    edit = !row || row.perm.edit;
  const allowed = (tool, project) => {
    const rights = pick(d.projects, project)?.moduleRights || {};
    return ["Storyboard", "Animatic"].includes(tool)
      ? rights.story
      : ["Cutroom", "Moodboard"].includes(shortcuts[tool]?.[0])
        ? rights.writer
        : shortcuts[tool]?.[0] === "SceneFlow"
          ? rights.flow
          : "Edit";
  };
  const sources = (
    value.kind === "Task"
      ? ctx.tasks
      : value.kind === "Module"
        ? d.boards.filter((b) => b.type === shortcuts[value.tool]?.[0])
        : d.files
  ).filter(
    (f) =>
      ctx.ids.includes(f.project) &&
      (value.kind !== "Module" || allowed(value.tool, f.project) !== "Off"),
  );
  const roles = ["Viewer", "Commenter", "Editor", "Inherit"];
  return (
    <div className="stack spForm">
      {row && (
        <div className="between">
          <small>
            {moduleLabel(row.tool || row.kind)} · <MemberLink u={row.by} /> ·{" "}
            {since(row.updated || row.at)}
          </small>
          <div className="row">
            {row.kind !== "Note" && (
              <Btn icon={ArrowUpRight} onClick={() => follow(app, ctx, row)}>
                Open
              </Btn>
            )}
            <Btn
              icon={Copy}
              onClick={() =>
                navigator.clipboard
                  .writeText(
                    location.origin +
                      location.pathname +
                      "#/" +
                      [
                        ...ctx.route,
                        "Directory",
                        row.parent || "_",
                        row.id,
                      ].join("/"),
                  )
                  .then(() => say("Link copied"))
              }
            >
              Copy link
            </Btn>
          </div>
        </div>
      )}
      <form className="stack" onSubmit={submit}>
        {custom && (
          <Field label="Add">
            <Select
              value={value.kind}
              options={[
                "Folder",
                "Note",
                "Link",
                "Upload",
                "Module",
                "File",
                "Task",
              ].map((k) => [
                k,
                {
                  Module: "Module or shortcut",
                  File: "Project file shortcut",
                  Task: "Task shortcut",
                  Upload: "Upload to project",
                }[k] || k,
              ])}
              onChange={(kind) => update({ kind, ref: "", name: "" })}
            />
          </Field>
        )}
        {!row && value.kind === "Module" && (
          <Field label="Tool">
            <Select
              value={value.tool}
              options={Object.keys(shortcuts).map(k => [k, moduleLabel(k)])}
              onChange={(tool) => update({ tool, ref: "", name: "" })}
            />
          </Field>
        )}
        {!row && ["Task", "Module", "File"].includes(value.kind) && (
          <Field label="Source">
            <Select
              first={value.kind === "Module" ? "Create new" : "Choose existing"}
              value={value.ref}
              options={sources.map((f) => [
                f.id,
                (f.name || f.title) + " · " + pathOf(d, f.project),
              ])}
              onChange={(ref) => {
                const f = pick(sources, ref);
                update({ ref, name: f?.title || f?.name || "" });
              }}
            />
          </Field>
        )}
        {(create || upload) && (
          <Field label="Save to project">
            <Select
              value={project}
              options={ctx.projects.map((p) => [p.id, p.path])}
              onChange={choose}
            />
          </Field>
        )}
        {!upload && (
          <Field label="Name">
            <input
              required
              readOnly={!edit}
              autoFocus={!row}
              value={value.name}
              onChange={(e) => update({ name: e.target.value })}
            />
          </Field>
        )}
        {value.kind === "Note" && (
          <Field label="Note">
            <textarea
              rows={6}
              value={value.text || ""}
              readOnly={!edit}
              onChange={(e) => update({ text: e.target.value })}
            />
          </Field>
        )}
        {value.kind === "Link" && (
          <Field label="Web address">
            <input
              type="url"
              required
              readOnly={!edit}
              placeholder="https://"
              value={value.url || ""}
              onChange={(e) => update({ url: e.target.value })}
            />
          </Field>
        )}
        {edit && (
          <Field label="Folder">
            <Select
              first={ctx.target.name + " / Root"}
              options={folders.map((r) => [
                r.id,
                trail(rows, r.id)
                  .map((x) => x.name)
                  .join(" / "),
              ])}
              value={value.parent}
              onChange={(parent) => update({ parent })}
            />
          </Field>
        )}
        {edit && (
          <div className="between">
            {row ? (
              <Btn
                icon={Trash2}
                onClick={() => {
                  if (
                    confirm(
                      row.kind === "Folder"
                        ? "Remove this folder and move its contents up one level?"
                        : "Remove this directory entry? Original project files and tasks are kept.",
                    )
                  )
                    write("remove");
                }}
              >
                Remove
              </Btn>
            ) : (
              <span />
            )}
            {create && allowed(value.tool, project) !== "Edit" && (
              <small>
                Select an existing item or a project where you can create this
                module.
              </small>
            )}
            <button
              className="btn primary"
              disabled={
                busy ||
                (create && allowed(value.tool, project) !== "Edit") ||
                (["File", "Task"].includes(value.kind) && !row && !value.ref) ||
                ((upload || create) && !project)
              }
            >
              {row
                ? "Save changes"
                : upload
                  ? "Choose files"
                  : create
                    ? "Create & open"
                    : "Add"}
            </button>
          </div>
        )}
      </form>
      {row && row.perm.share && (
        <details className="spDetail">
          <summary>Sharing & permissions</summary>
          <div className="spStack">
            <small>
              Only people in this workspace can open the link. Folder
              permissions apply to its contents. Project files keep their
              original access.
            </small>
            <Select
              label="Member"
              first="Choose member"
              value={person}
              options={ctx.members
                .filter((k) => k !== id)
                .map((k) => [
                  k,
                  name(k) +
                    (row.grants?.[k] ? " · " + row.grants[k].level : ""),
                ])}
              onChange={(k) => {
                select(k);
                setGrant(row.grants?.[k] || { level: "Inherit" });
              }}
            />
            {person && (
              <>
                <Select
                  label="Access level"
                  options={roles}
                  value={grant.level}
                  onChange={(level) =>
                    setGrant({
                      level,
                      upload: level === "Editor",
                      create: level === "Editor",
                    })
                  }
                />
                {row.kind === "Folder" && grant.level !== "Inherit" && (
                  <div className="spBar">
                    {[
                      ["upload", "Upload files"],
                      ["create", "Create creative files"],
                    ].map(([k, n]) => (
                      <label key={k}>
                        <input
                          type="checkbox"
                          checked={!!grant[k]}
                          onChange={() =>
                            setGrant({ ...grant, [k]: !grant[k] })
                          }
                        />
                        {n}
                      </label>
                    ))}
                  </div>
                )}
                <Btn
                  onClick={() =>
                    write("share", { id: row.id, person, ...grant })
                  }
                >
                  Update access
                </Btn>
              </>
            )}
          </div>
        </details>
      )}
      {row && (
        <div className="spStack">
          <h3>Comments</h3>
          {(row.comments || []).map((c) => (
            <div key={c.id}>
              <small>
                <MemberLink u={c.by} /> · {since(c.at)}
              </small>
              <p>{c.text}</p>
            </div>
          ))}
          {row.perm.comment && (
            <div className="row">
              <input
                placeholder="Add a comment"
                value={comment}
                onChange={(e) => type(e.target.value)}
              />
              <Btn
                disabled={!comment.trim()}
                onClick={() => write("comment", { id: row.id, text: comment })}
              >
                Post
              </Btn>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
export function DirectoryPane({ ctx, compact = false }) {
  const app = use(),
    { d, go, open, send, sub, anchor, tab } = app,
    { target, space, division, route, key } = ctx;
  const rows = space.entries,
    parent = compact || sub === "_" ? "" : sub || "",
    folder = pick(rows, parent),
    path = trail(rows, parent);
  const [q, find] = useState(""),
    [filter, choose] = useViewSetting("dirFilter" + key, "All"),
    [sort, order] = useViewSetting("dirSort", "Name"),
    [grid, change] = useViewSetting("dirGrid", false);
  const [drag, grab] = useState(null);
  const showDetails = (k) => open("Item details", { space: key, entry: k });
  const at = (k) => {
    find("");
    choose("All");
    go(...route, "Directory", k);
  };
  useEffect(() => {
    if (!compact && anchor && tab === "Directory" && pick(rows, anchor))
      showDetails(anchor);
  }, [anchor, key]);
  const newItem = (kind, props = {}) =>
    open("Add to directory", { space: key, kind, parent, ...props });
  const groups = space.groups;
  const list = [];
  const add = (kind, name, subtitle, click, x = {}) =>
    list.push({ kind, name, subtitle, click, ...x });
  for (const r of rows)
    if (
      r.parent === parent ||
      (q.trim() && (!parent || trail(rows, r.parent).includes(folder)))
    )
      add(
        r.kind,
        r.name,
        [
          r.kind==="Module" && pick(d.boards,r.ref)?.canvas ? "Canvas" : moduleLabel(r.tool || r.kind),
          r.comments?.length ? plural(r.comments.length, "comment") : "",
        ]
          .filter(Boolean)
          .join(" · "),
        () => (r.kind === "Folder" ? at(r.id) : follow(app, ctx, r)),
        { entry: r, at: r.updated },
      );
  for (const fileId of Object.keys(app.modules.db?.files || {})) {
    const local = visibleLocal(app.modules.db, d, fileId);
    if (local?.scope === key && local.parent === parent)
      add(
        "Module",
        local.name,
        local.tool,
        () => open("Module details", { scope: key, moduleId: fileId }),
        { at: local.updated },
      );
  }
  const root = !parent;
  const shown = new Set(
    rows
      .filter((r) => r.parent === "" && (!r.tool || r.kind === "Module"))
      .map((r) => r.ref),
  );
  if (root) {
    for (const p of division
      ? ctx.projects
      : d.projects.filter(
          (p) =>
            p.parent === target.id && (archived(d, target) || !archived(d, p)),
        ))
      add("Project", p.name, p.path, () => go("Projects", p.id), {
        project: p.id,
      });
    if (!division)
      for (const t of d.teams.filter((t) => t.projects.includes(target.id)))
        add("Division", t.name, t.type === "Group" ? "Group" : "Division", () =>
          go("Divisions", t.id),
        );
    for (const t of groups)
      add("Team", t.name, plural(t.members.length, "member"), () =>
        go(...route, "People", t.id),
      );
    if (!division)
      for (
        let p = pick(d.projects, target.parent);
        p;
        p = pick(d.projects, p.parent)
      )
        for (const b of d.boards.filter(
          (b) => b.type === "Cutroom" && b.project === p.id,
        ))
          add("Bible", b.name, "Parent script · " + p.name, () =>
            go(...boardRoute(b, "Script")),
          );
    const ids = ctx.ids;
    const pin = (kind, r, tool) =>
      division || r.project === target.id
        ? { kind, ref: r.id, name: r.name || r.title, tool }
        : null;
    for (const f of d.files.filter(
      (f) => ids.includes(f.project) && !shown.has(f.id),
    ))
      add(
        "File",
        f.name,
        "v" + f.versions.length + " · " + pathOf(d, f.project),
        () => open("File details", { file: f.id }),
        {
          project: f.project,
          caption: "v" + f.versions.length,
          pin: pin("File", f),
          at: f.versions.at(-1).at,
        },
      );
    for (const b of d.boards.filter((b) => ids.includes(b.project))) {
      if (!shown.has(b.id))
        add(
          "Module",
          b.name,
          (b.canvas?"Canvas":moduleLabel(savedTool(d,b))) + " · " + pathOf(d, b.project),
          () => go(...boardRoute(b, savedTool(d, b))),
          {
            project: b.project,
            caption: moduleLabel(savedTool(d,b)),
            pin: pin("Module", b, b.type),
            at: b.updated,
          },
        );
      if (
        b.type === "SceneFlow" &&
        pick(d.projects, b.project).moduleRights.story !== "Off"
      )
        add(
          "Module",
          "Storyboard · " + b.name,
          "Storyboard & animatic",
          () => go(...boardRoute(b, "Storyboard")),
          {
            pin:
              division || b.project === target.id
                ? {
                    ...pin("Module", b, "Storyboard"),
                    name: "Storyboard · " + b.name,
                  }
                : null,
          },
        );
    }
    for (const t of ctx.tasks.filter((t) => !shown.has(t.id)))
      add(
        "Task",
        t.title,
        t.phase + " · " + name(t.owner),
        () => open("Task details", { task: t.id }),
        { pin: pin("Task", t), at: t.history[0]?.at },
      );
    for (const n of unique([
      ...(space.settings.departments || []),
      ...ctx.ids.flatMap((k) => d.production[k].items.map((i) => i.category)),
    ]))
      add("Inventory", n, "Production department", () =>
        go(
          ...route,
          "Production",
          "Breakdown",
          "dept-" + encodeURIComponent(n),
        ),
      );
  }
  const section = (r) =>
    ["Task"].includes(r.kind)
      ? "Tasks"
      : ["Team", "Division"].includes(r.kind)
        ? "Teams"
        : ["Module", "Bible"].includes(r.kind)
          ? "Creative files"
          : "Resources";
  const rank = (x) =>
    [
      "Folder",
      "Project",
      "Division",
      "Team",
      "Bible",
      "Module",
      "File",
      "Link",
      "Note",
      "Inventory",
      "Task",
    ].indexOf(x.kind);
  const filtered = list
    .filter(
      (r) =>
        (filter === "All" || section(r) === filter || r.kind === "Folder") &&
        matches(r.name + " " + r.subtitle, q),
    )
    .sort((a, b) =>
      sort === "Recent"
        ? (b.at || 0) - (a.at || 0)
        : (sort === "Type" || filter === "All" ? rank(a) - rank(b) : 0) ||
          a.name.localeCompare(b.name),
    );
  const drop = (dest) => ({
    onDragOver: (e) => e.preventDefault(),
    onDrop: (e) => {
      e.preventDefault();
      e.stopPropagation();
      const dropped = Array.from(e.dataTransfer.files);
      if (dropped.length)
        return division
          ? newItem("Upload", { dropped, parent: dest })
          : open("Upload", {
              project: target.id,
              dropped,
              destination: dest ? { space: key, parent: dest } : undefined,
            });
      const url = e.dataTransfer
        .getData("text/uri-list")
        .split(/\r?\n/)
        .find((s) => /^https?:/.test(s));
      if (url) return newItem("Link", { url, parent: dest });
      if (!drag) return;
      send(
        {
          op: "space",
          action: "entry",
          space: key,
          value: {
            ...(drag.entry ? { id: drag.entry.id, ...(process.env.KHP_AUTH ? {version:drag.entry.record?.version} : {}) } : drag.pin),
            parent: dest,
          },
        },
        "Directory updated",
      );
      grab(null);
    },
  });
  if (parent && !folder)
    return (
      <Empty>
        Folder unavailable. <Btn onClick={() => at("")}>Back to root</Btn>
      </Empty>
    );
  return (
    <section {...(!compact ? drop(parent) : {})} className="spStack panel box">
      <div className="between">
        <div className="spBar">
          {path.length > 0 && (
            <Btn
              icon={ArrowLeft}
              className="ghost"
              label="Up one folder"
              onClick={() => at(folder.parent)}
            />
          )}
          <button
            className="spRoot"
            {...drop("")}
            onClick={() => (compact ? go(...route, "Directory") : at(""))}
          >
            {compact ? "Directory" : target.name}
          </button>
          {path.map((f) => (
            <span key={f.id} className="row">
              <ChevronRight size={14} />
              <button {...drop(f.id)} onClick={() => at(f.id)}>
                {f.name}
              </button>
            </span>
          ))}
        </div>
        <div className="spBar">
          {compact ? (
            <Btn
              className="ghost green"
              onClick={() => go(...route, "Directory")}
            >
              Open directory
            </Btn>
          ) : (
            <>
              {folder && (
                <Btn icon={Settings2} onClick={() => showDetails(folder.id)}>
                  {folder.perm.edit ? "Folder settings" : "Folder details"}
                </Btn>
              )}
              {(!folder || folder.perm.upload) && (
                <Btn
                  icon={Upload}
                  onClick={() =>
                    division
                      ? newItem("Upload")
                      : open("Upload", {
                          project: target.id,
                          destination: folder
                            ? { space: key, parent }
                            : undefined,
                        })
                  }
                >
                  Upload
                </Btn>
              )}
              {(!folder || folder.perm.create) && (
                <Btn
                  icon={Layers}
                  onClick={() => open("New module", { scope: key, parent })}
                >
                  Creative file
                </Btn>
              )}
              {(!folder || folder.perm.edit || folder.perm.create) && (
                <Btn
                  icon={Plus}
                  className="primary"
                  onClick={() =>
                    newItem(folder && !folder.perm.edit ? "Module" : undefined)
                  }
                >
                  Add
                </Btn>
              )}
            </>
          )}
        </div>
      </div>
      {!compact && (
        <div className="spBar">
          <Tabs
            values={["All", "Tasks", "Resources", "Teams", "Creative files"]}
            active={filter}
            set={choose}
          />
          <SmallSearch value={q} set={find} placeholder="Search directory" />
          <Select
            label="Sort directory"
            options={["Name", "Type", "Recent"]}
            value={sort}
            onChange={order}
          />
          <Btn
            icon={grid ? List : LayoutGrid}
            label={grid ? "List view" : "Icon view"}
            onClick={() => change(!grid)}
          />
        </div>
      )}
      {process.env.KHP_AUTH && !compact && !parent && space.manage && <app.remote.DirectoryTrash id={target.space} entries={rows}/>}
      <div className={grid && !compact ? "spCards" : "spLines"}>
        {filtered.slice(0, compact ? 6 : undefined).map((r, i) => {
          const Icon = types[r.kind] || File;
          return (
            <div
              className={grid && !compact ? "spTile" : "spLine"}
              key={i}
              draggable={!compact && !!(r.pin || r.entry?.perm.edit)}
              onDragStart={() => grab(r)}
              onDragEnd={() => grab(null)}
              {...(r.kind === "Folder" ? drop(r.entry.id) : {})}
            >
              <div className="spFill row locationRow">
                <span className="spIcon">
                  <Icon size={17} />
                </span>
                <span className="spFill">
                  <button className="recordLink" onClick={r.click}>
                    {r.name}
                  </button>
                  <small>
                    {r.project ? (
                      <>
                        {r.caption && r.caption + " · "}
                        <ProjectLocation project={r.project} />
                      </>
                    ) : (
                      r.subtitle
                    )}
                  </small>
                </span>
              </div>
              {!compact && (
                <div className="row">
                  {r.at && <small>{since(r.at)}</small>}
                  {r.entry ? (
                    <Btn
                      icon={MoreHorizontal}
                      className="ghost"
                      label={"Details for " + r.name}
                      onClick={() => showDetails(r.entry.id)}
                    />
                  ) : (
                    r.pin && (
                      <Btn
                        icon={Link2}
                        className="ghost"
                        label={"Shortcut for " + r.name}
                        onClick={() => newItem(r.pin.kind, r.pin)}
                      />
                    )
                  )}
                </div>
              )}
            </div>
          );
        })}
        {!filtered.length && (
          <Empty>
            {q || filter !== "All"
              ? "No matching items."
              : "This folder is empty."}
          </Empty>
        )}
      </div>
    </section>
  );
}
