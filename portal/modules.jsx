// @ts-check
import { Fragment, useState, useEffect } from "react";
import {
  Layers,
  Plus,
  MessageSquare,
  Eye,
  FilePenLine,
  PanelsTopLeft,
  Film,
  Images,
  Sheet,
  FileText,
  Presentation,
  Package,
  ScanLine,
  FolderOpen,
  BookOpen,
  Clapperboard,
  PencilRuler,
  Search,
  MoreHorizontal,
  LayoutGrid,
  List,
  ExternalLink,
  Folder,
  Users,
  Copy,
  Link2,
  ArrowUpRight,
  Share2,
  FolderTree,
} from "lucide-react";
import {
  use,
  Btn,
  Select,
  Field,
  Empty,
  Heading,
  name,
  since,
  id,
} from "./shared";
import {
  moduleKinds,
  placements,
  scopes,
  catalogItems,
  localRole,
  visibleLocal,
} from "./module-model.mjs";
import {
  groupKinds,
  groupRoute,
  groupViews,
  groupsFor,
  sharedProjects,
} from "./module-groups.mjs";
import {
  collectionRoute,
  studioFor,
  studioIndex,
} from "./workspace-navigation.mjs";
import { boardRef } from "./creative-links.mjs";
import { boardRoute } from "./space-directory";
import { ProjectLocation } from "./project-navigation";
import "./modules.css";

const symbols = [
  FilePenLine,
  PanelsTopLeft,
  Film,
  Images,
  Sheet,
  FileText,
  Presentation,
  Package,
  ScanLine,
  FolderOpen,
  BookOpen,
  Clapperboard,
];
const tones = [
  "#a05b23",
  "#7754c6",
  "#c64563",
  "#c65f15",
  "#148361",
  "#3265c6",
  "#a67508",
  "#117970",
  "#7647b0",
  "#0e7e91",
  "#554bc2",
  "#3061a4",
];
function Mark({ tool, size = 18 }) {
  if (tool === "Feedback")
    return <MessageSquare aria-hidden="true" size={size} color="#a86019" />;
  if (tool === "View")
    return <Eye aria-hidden="true" size={size} color="#0e7e91" />;
  const i = moduleKinds.indexOf(tool),
    Icon = symbols[i] || Layers;
  return (
    <Icon aria-hidden="true" size={size} color={tones[i]} strokeWidth={1.8} />
  );
}
function ModulePicker({
  choose,
  selected,
  disabled,
  individual,
  onSwitch,
  family,
}) {
  const choices = individual
    ? moduleKinds.filter(
        (k) => !groupKinds.includes(k) && (!family || family === studioFor(k)),
      )
    : groupKinds;
  return (
    <>
      <div
        className={"typePicker" + (individual ? "" : " groupTypes")}
        role="group"
        aria-label="Choose file type"
      >
        {choices.map((tool) => (
          <button
            type="button"
            key={tool}
            disabled={disabled}
            aria-pressed={tool === selected}
            onClick={() => choose(tool)}
          >
            <Mark tool={tool} size={19} />
            <span>{tool}</span>
          </button>
        ))}
      </div>
      {!family && (
        <button
          className="moduleKindSwitch"
          type="button"
          disabled={disabled}
          onClick={onSwitch}
        >
          {individual
            ? "Create a connected group"
            : "Create an individual file"}
        </button>
      )}
    </>
  );
}
function remember(storage, key, value) {
  try {
    storage.setItem(key, value);
  } catch {
    /* Browsing can continue without saved preferences. */
  }
}
function recall(storage, key) {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}
function contextScope(page, pid) {
  if (page === "Projects" && pid) return "p:" + pid;
  if (page === "Divisions" && pid) return "d:" + pid;
  return studioIndex(page, pid) && pid ? pid : "General";
}
export function StudioNav({ close }) {
  const { go, page, pid } = use();
  return (
    <div className="group studioNav" role="group" aria-label="Tools">
      <small>Tools</small>
      {[...groupKinds, "Canvas"].map((family) => {
        const Icon =
          family === "Canvas"
            ? PencilRuler
            : family === "Cutroom"
              ? BookOpen
              : Clapperboard;
        return (
          <button
            key={family}
            className={"navitem" + (page === family ? " selected" : "")}
            title={family}
            aria-label={family}
            aria-current={page === family ? "page" : undefined}
            onClick={() => {
              close();
              const current = contextScope(page, pid);
              go(
                family,
                family === "Canvas" && current.startsWith("d:")
                  ? "General"
                  : current,
              );
            }}
          >
            <Icon size={18} />
            <span>{family}</span>
          </button>
        );
      })}
    </div>
  );
}

function ModuleGroup({ type, item, views, create, details, compact }) {
  const groupClass =
    "toolGroup " + (type === "Cutroom" ? "writerGroup" : "flowGroup");
  if (!item) {
    const split = Math.ceil(views.length / 2);
    return (
      <button
        type="button"
        className={groupClass + " emptyGroup moduleStart"}
        onClick={create}
      >
        <span className="modulePreview" aria-hidden="true">
          {[views.slice(0, split), views.slice(split)].map((row, i) => (
            <span className="innerModules" key={i}>
              {row.map((view) => (
                <span key={view}>
                  <Mark tool={view} size={21} />
                  <span>{view}</span>
                </span>
              ))}
            </span>
          ))}
        </span>
        <span className="startLabel">
          <Plus size={20} aria-hidden="true" />
          Start a new {type}
        </span>
      </button>
    );
  }
  const title = item.name;
  const label = title + " · " + type;
  return (
    <article
      className={groupClass + (compact ? " groupList" : "")}
      aria-label={label}
      onContextMenu={(e) => {
        if (!e.target.closest("a")) {
          e.preventDefault();
          details(item);
        }
      }}
    >
      <div className="toolGroupHeading">
        <Mark tool={type} size={20} />
        <div>
          <h3>{title}</h3>
        </div>
        <Btn
          icon={MoreHorizontal}
          className="ghost"
          label={"Options for " + label}
          onClick={() => details(item)}
        />
      </div>
      <div className="innerModules">
        {views.map((view) => (
          <a
            key={view}
            href={moduleHref(item, false, view)}
            target="_blank"
            rel="noopener"
            title={title + " · Open " + view + " in a new tab"}
          >
            <Mark tool={view} size={19} />
            <span>{view}</span>
          </a>
        ))}
      </div>
    </article>
  );
}
function route(item) {
  if (item.local) return ["Module", item.id];
  return boardRoute(item.board, item.tool);
}
export function moduleHref(item, copy = false, view = "") {
  const url = new URL("/", location.origin);
  if (!process.env.KHP_AUTH && !copy && new URLSearchParams(location.search).has("as"))
    url.searchParams.set("as", id);
  url.hash =
    "/" +
    (view ? groupRoute(item, view) : route(item))
      .map(encodeURIComponent)
      .join("/");
  return url.href;
}
export function LocationRail({ family, list, scope, selectScope }) {
  const shared = {
    id: "Shared",
    label: "Shared with me",
    name: "Shared with me",
    group: "",
  };
  const button = (s) => (
    <button
      key={s.id}
      title={s.label}
      aria-current={scope === s.id ? "location" : undefined}
      onClick={() => selectScope(s.id)}
    >
      {s.id === "Shared" ? (
        <Share2 size={15} />
      ) : s.group === "Projects" ? (
        <Folder size={15} />
      ) : s.group === "Departments" ? (
        <Users size={15} />
      ) : (
        <Layers size={15} />
      )}
      <span>{s.name}</span>
    </button>
  );
  return (
    <section className="moduleScopes" aria-label={family + " locations"}>
      <div className="scopeList">
        {button(list[0])}
        {button(shared)}
        {["Projects", "Departments"]
          .filter((group) => list.some((s) => s.group === group))
          .map((group) => (
            <div key={group}>
              <h3>{group}</h3>
              {list.filter((s) => s.group === group).map(button)}
            </div>
          ))}
      </div>
      <Select
        label={family + " location"}
        value={scope}
        options={[list[0], shared, ...list.slice(1)].map((s) => [
          s.id,
          s.group ? s.group + " / " + s.label : s.name,
        ])}
        onChange={selectScope}
      />
    </section>
  );
}

export function SharedWithMe({ family, list }) {
  const { go } = use();
  const selectScope = (value) => go(family, value);
  return (
    <>
      <Heading>{family}</Heading>
      <div className="modulesPage">
        <LocationRail scope="Shared" {...{ family, list, selectScope }} />
        <SharedItems {...{ family, list, selectScope }} />
      </div>
    </>
  );
}

function SharedItems({ family, list, selectScope }) {
  const { d, modules, open } = use();
  const projects = sharedProjects(d, family, modules.db);
  const locations = new Set(list.map((s) => s.id));
  const files =
    family === "Canvas"
      ? []
      : Object.keys(modules.db?.files || {})
          .map((key) => visibleLocal(modules.db, d, key))
          .filter(
            (file) =>
              file &&
              locations.has(file.scope) &&
              file.owner !== d.user &&
              studioFor(file.tool) === family,
          );
  const checking =
    family === "Canvas" && d.boards.some((b) => b.checkingCanvas);
  const failed = family === "Canvas" && d.boards.some((b) => b.canvasError);
  return (
    <section className="moduleContents">
      <div className="modulePath">
        <h2>Shared with me</h2>
      </div>
      {checking && <p role="status">Checking project boards…</p>}
      {failed && (
        <p role="alert">
          Some boards could not be checked.{" "}
          <Btn onClick={d.retryCanvases}>Retry</Btn>
        </p>
      )}
      {projects.length > 0 && (
        <div className="sharedLocations">
          <h3>Projects</h3>
          {projects.map((project) => (
            <button
              key={project.id}
              onClick={() => selectScope("p:" + project.id)}
            >
              <Folder size={18} />
              <span>{project.path || project.name}</span>
              <ArrowUpRight size={16} />
            </button>
          ))}
        </div>
      )}
      {files.length > 0 && (
        <div className="sharedLocations">
          <h3>Shared files</h3>
          {files.map((file) => (
            <button
              key={file.id}
              onClick={() =>
                open("Module details", { scope: file.scope, moduleId: file.id })
              }
            >
              <Mark tool={file.tool} />
              <span>{file.name}</span>
              <small>{file.tool}</small>
            </button>
          ))}
        </div>
      )}
      {!checking && !failed && !projects.length && !files.length && (
        <Empty>Nothing has been shared with you in {family} yet.</Empty>
      )}
    </section>
  );
}

export function StudioCollection() {
  const { d, page: family, pid, tab, go, open, modules } = use();
  const list = scopes(d);
  const chosen = list.find((a) => a.id === pid) || list[0],
    scope = chosen.id;
  const filters = moduleKinds.filter(
    (k) => !groupKinds.includes(k) && studioFor(k) === family,
  );
  const tool = filters.includes(tab) ? tab : "";
  const files = tab === "Files" || !!tool;
  const title = files ? "individual files" : family + "s";
  const searchLabel = "Search " + (files ? title : family);
  const [query, search] = useState("");
  const [compact, layout] = useState(
    () => recall(localStorage, "khp/modules/layout/" + id) === "list",
  );
  const changeLayout = () => {
    layout(!compact);
    remember(
      localStorage,
      "khp/modules/layout/" + id,
      !compact ? "list" : "icons",
    );
  };
  const selectScope = (value) => {
    search("");
    go(
      family,
      value,
      ...(files && value !== "Shared" ? [tool || "Files"] : []),
    );
  };
  if (pid === "Shared") return <SharedWithMe {...{ family, list }} />;
  const { groups, singles: results } = groupsFor(
    d,
    modules.db,
    scope,
    tool,
    query,
    family,
  );
  const selectType = (value) => go(family, scope, value || "Files");
  const isProject = scope.startsWith("p:");
  const project = isProject
    ? d.projects.find((p) => p.id === scope.slice(2))
    : null;
  const canCreate = (kind) =>
    placements(d, kind).some((x) => x.scope === scope && !x.parent);
  const firstFile = tool || filters.find(canCreate) || filters[0];
  const canAdd = files ? filters.some(canCreate) : canCreate(family);
  const newModule = () =>
    open("New module", {
      scope,
      family,
      individual: files,
      tool: files ? firstFile : family,
      clearSearch: () => search(""),
    });
  const details = (item) =>
    open("Module details", { scope, moduleId: item.id });
  const filtering = !!(tool || query.trim());
  const showFilters = filtering || (files ? !!results.length : !!groups.length);
  const views = groupViews(family, project?.moduleRights);
  const rows = groups.sort((a, b) => (b.updated || 0) - (a.updated || 0));
  const showTemplate =
    !files && !rows.length && !filtering && canAdd && views.length > 0;
  return (
    <>
      <Heading
        actions={
          <Btn
            className="primary"
            icon={Plus}
            disabled={!canAdd}
            title={!canAdd ? "Edit access is required." : undefined}
            onClick={newModule}
          >
            {files ? "New file" : "Add new " + family}
          </Btn>
        }
      >
        {family}
      </Heading>
      <div className="modulesPage">
        <LocationRail
          family={family}
          list={list}
          scope={scope}
          selectScope={selectScope}
        />
        <section className="moduleContents">
          <div className="between wrap modulePath">
            <div className="moduleLocationTitle">
              <h2>
                {isProject ? (
                  <ProjectLocation project={scope.slice(2)} />
                ) : (
                  chosen.name
                )}
              </h2>
              {scope !== "General" && (
                <Btn
                  className="ghost"
                  icon={FolderTree}
                  onClick={() =>
                    go(
                      isProject ? "Projects" : "Divisions",
                      scope.slice(2),
                      "Directory",
                    )
                  }
                >
                  Open directory <ArrowUpRight size={14} />
                </Btn>
              )}
            </div>
            <Btn
              className="ghost"
              icon={files ? Layers : FileText}
              onClick={() => go(family, scope, ...(files ? [] : ["Files"]))}
            >
              {files ? "Back to " + family + "s" : "Individual files"}
            </Btn>
          </div>
          {modules.error && <p role="alert">{modules.error}</p>}
          {!modules.db && !modules.error ? (
            <p role="status">Loading modules…</p>
          ) : (
            <>
              {showFilters && (
                <div className="moduleFilters">
                  <label className="moduleSearch">
                    <Search size={16} />
                    <input
                      type="search"
                      aria-label={searchLabel}
                      placeholder={searchLabel}
                      value={query}
                      onChange={(e) => search(e.target.value)}
                    />
                  </label>
                  {files && (
                    <Select
                      label="File type"
                      first="All file types"
                      value={tool}
                      options={filters}
                      onChange={selectType}
                    />
                  )}
                  <Btn
                    icon={compact ? LayoutGrid : List}
                    onClick={changeLayout}
                  >
                    {compact ? "Icons" : "List"}
                  </Btn>
                </div>
              )}
              {!files && (rows.length > 0 || showTemplate) && (
                <div
                  className={"moduleGroups" + (compact ? " compactGroups" : "")}
                >
                  {rows.map((item) => (
                    <Fragment key={item.id}>
                      <ModuleGroup
                        type={family}
                        item={item}
                        views={item.views}
                        create={newModule}
                        details={details}
                        compact={compact}
                      />
                    </Fragment>
                  ))}
                  {showTemplate && (
                    <ModuleGroup
                      type={family}
                      item={null}
                      views={views}
                      create={newModule}
                      details={details}
                      compact={compact}
                    />
                  )}
                </div>
              )}
              {files && (
                <div className="individualModules">
                  <h3>Individual files</h3>
                  <div
                    className={compact ? "moduleFiles listMode" : "moduleFiles"}
                  >
                    {results.map((item) => {
                      const details = () =>
                        open("Module details", { scope, moduleId: item.id });
                      return (
                        <article
                          key={item.id}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            details();
                          }}
                        >
                          <a
                            href={moduleHref(item)}
                            target="_blank"
                            rel="noopener"
                            title={
                              item.name +
                              " · " +
                              item.tool +
                              " · Open in new tab"
                            }
                          >
                            <Mark tool={item.tool} size={compact ? 20 : 28} />
                            <strong>{item.name}</strong>
                            <small>{item.tool}</small>
                            {compact && (
                              <small>
                                {item.updated ? since(item.updated) : ""}
                              </small>
                            )}
                          </a>
                          <Btn
                            icon={MoreHorizontal}
                            label={
                              "Options for " + item.name + " · " + item.tool
                            }
                            className="ghost"
                            onClick={details}
                          />
                        </article>
                      );
                    })}
                  </div>
                </div>
              )}
              {(files ? !results.length : !rows.length && !showTemplate) && (
                <div className="moduleEmpty">
                  <Empty>
                    {filtering
                      ? "No matching " + title + "."
                      : "No " + title + " in this location."}
                  </Empty>
                  {filtering && (
                    <Btn
                      onClick={() => {
                        search("");
                        if (files) selectType("");
                      }}
                    >
                      Clear filters
                    </Btn>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}

export function NewModule() {
  const { d, modal, send, modules, show, busy, go, page } = use();
  const [tool, select] = useState(modal.tool || "Cutroom");
  const group = groupKinds.includes(tool);
  const entryView =
    group && tool === modal.tool && groupViews(tool).includes(modal.view)
      ? modal.view
      : "";
  const inCollection = studioIndex(page, modal.scope);
  const openAfter = !group || !!entryView || !inCollection;
  const [where, place] = useState({
    scope: modal.scope || "General",
    parent: modal.parent || "",
  });
  const [custom, rename] = useState(null),
    [project, choose] = useState("");
  const [pending, waiting] = useState(false),
    [error, warn] = useState(""),
    [created, ready] = useState("");
  const options = placements(d, tool);
  const index = options.findIndex(
    (p) => p.scope === where.scope && p.parent === where.parent,
  );
  const dest = options[index],
    target = dest?.projects.find((p) => p.id === project) || dest?.projects[0];
  const name =
    custom ??
    (dest && dest.scope !== "General" ? dest.name : "Untitled " + tool);
  const finish = () => {
    if (!inCollection) return show(null);
    modal.clearSearch?.();
    go(...collectionRoute(tool, dest.scope));
  };
  const submit = async (e) => {
    e.preventDefault();
    if (!dest || busy || pending || !name.trim()) return;
    waiting(true);
    warn("");
    const tab = openAfter ? window.open("about:blank", "_blank") : null;
    if (tab) tab.opener = null;
    try {
      let item;
      if (!target) {
        const file = {
          id: crypto.randomUUID(),
          name: name.trim(),
          tool,
          scope: dest.scope,
          parent: dest.parent,
        };
        const saved = await modules.save({ action: "new", file });
        if(process.env.KHP_AUTH && group){
          const groupId=saved.catalog.files[saved.fileId]?.record.group_id;
          item=catalogItems(saved,saved.catalog,dest.scope).find(r=>groupId && r.board?.record.group_id===groupId);
          if(!item || (entryView&&!item.filesByView[entryView]))
            throw Error("Group saved. Reopen the collection to choose a tool.");
        }else item = { ...file, id: process.env.KHP_AUTH ? saved.fileId : file.id, local: true };
      } else {
        const kind = tool === "Mood board" ? "Moodboard" : tool;
        const type =
          kind === "Moodboard"
            ? kind
            : ["Edit", "SceneFlow", "Storyboard"].includes(kind)
              ? "SceneFlow"
              : "Cutroom";
        let message = "";
        const next = await send(
          {
            op: "board",
            name: name.trim(),
            type,
            project: target.id,
            destination: { space: dest.scope, parent: dest.parent, tool: kind },
          },
          group ? tool + " created" : "File created",
          undefined,
          undefined,
          (s) => (message = s),
        );
        if (!next)
          throw Error(
            message ||
              "Could not create this module. Check your connection and try again.",
          );
        const board = process.env.KHP_AUTH ? next.boards.find(b=>b.id===next.fileId) : next.boards.find(
          (b) =>
            b.project === target.id &&
            b.type === type &&
            b.name === name.trim() &&
            !d.boards.some((prev) => prev.id === b.id),
        );
        if (!board)
          throw Error(
            "Check the project directory for the saved module before retrying.",
          );
        item = process.env.KHP_AUTH && board.record?.group_id ?
          catalogItems(next,next.catalog,dest.scope).find(r => r.board?.record?.group_id===board.record.group_id) :
          { board, tool };
        if (!item || (item.filesByView && entryView && !item.filesByView[entryView]))
          throw Error("Group saved. Open an available tool from its collection.");
      }
      if (!openAfter) {
        finish();
        return;
      }
      const url = moduleHref(item, false, entryView);
      if (tab && !tab.closed) {
        tab.location.replace(url);
        finish();
      } else ready(url);
    } catch (err) {
      tab?.close();
      warn(err.message);
    } finally {
      waiting(false);
    }
  };
  if (created)
    return (
      <div className="stack">
        <p>
          {group ? tool : "File"} created. Open it in a new tab to continue.
        </p>
        <a
          className="btn primary"
          href={created}
          target="_blank"
          rel="noopener"
          onClick={finish}
        >
          Open <ExternalLink size={15} />
        </a>
      </div>
    );
  return (
    <form className="stack moduleCreate" onSubmit={submit}>
      {(!modal.family || !group) && (
        <ModulePicker
          family={modal.family}
          individual={!group}
          onSwitch={() => {
            select(group ? "Script" : "Cutroom");
            warn("");
          }}
          selected={tool}
          disabled={pending}
          choose={(k) => {
            select(k);
            warn("");
          }}
        />
      )}
      {group && (
        <div className="moduleSummary">
          <strong>
            {entryView ? "Opens in " + entryView : "Included tools"}
          </strong>
          <p>{groupViews(tool, target?.moduleRights).join(" · ")}</p>
        </div>
      )}
      <Field label="Name">
        <input
          required
          value={name}
          maxLength={160}
          onFocus={(e) => e.target.select()}
          disabled={pending}
          onChange={(e) => rename(e.target.value)}
        />
      </Field>
      <Field label="Save in">
        <Select
          label="Save in"
          value={String(index)}
          first={index < 0 ? "Choose a location" : undefined}
          options={options.map((p, i) => [String(i), p.label])}
          onChange={(i) => {
            if (i !== "") {
              place(options[+i]);
              choose("");
              warn("");
            }
          }}
        />
      </Field>
      {dest && dest.scope.startsWith("d:") && target && (
        <Field label="Project">
          <Select
            label="Project"
            value={target.id}
            options={dest.projects.map((p) => [p.id, p.path])}
            onChange={choose}
          />
        </Field>
      )}
      {!dest ? (
        <small role="alert">
          Choose a location where you can create files.
        </small>
      ) : (
        !target && (
          <small>
            {!process.env.KHP_AUTH && <>This {group ? "group" : "file"} is saved in this browser.{" "}</>}
            {dest.scope === "General"
              ? "Only you can open it until you share it."
              : "This department has no editable project for this tool."}
          </small>
        )
      )}
      {error && <p role="alert">{error}</p>}
      <div className="row end">
        <Btn onClick={() => show(null)} disabled={pending}>
          Cancel
        </Btn>
        <Btn
          type="submit"
          className="primary"
          disabled={
            !dest || pending || busy || !name.trim() || (!target && !modules.db)
          }
        >
          {pending ? "Creating…" : openAfter ? "Create & open" : "Create group"}{" "}
          {openAfter && <ExternalLink size={15} />}
        </Btn>
      </div>
    </form>
  );
}
export function ModuleDetails() {
  const { modal, d, modules, open, go, show, remote } = use();
  const { scope, moduleId } = modal;
  const [view, switchTo] = useState("details"),
    [copied, copy] = useState(false);
  const [slot,chooseSlot]=useState(moduleId);
  const row = catalogItems(d, modules.db, scope).find((x) => x.id === moduleId);
  if (!row) return <Empty>This file is no longer available.</Empty>;
  const files=row.local && row.filesByView ? [...new Set(Object.values(row.filesByView))] : [];
  const item = visibleLocal(modules.db, d, files.some(file=>file.id===slot)?slot:moduleId);
  const dest = scopes(d).find((s) => s.id === scope);
  const copyLink = async () => {
    const url = moduleHref(row, true);
    try {
      await navigator.clipboard.writeText(url);
      copy(true);
    } catch {
      window.prompt("Copy link", url);
    }
  };
  return (
    <div className="stack moduleDetails">
      <div className="row">
        <Mark tool={row.tool} size={28} />
        <div>
          <h3>{row.name}</h3>
          <small>
            {row.tool} ·{" "}
            {scope.startsWith("p:") ? (
              <ProjectLocation project={scope.slice(2)} />
            ) : (
              dest?.name
            )}
            {item ? " · " + localRole(item, id) : ""}
          </small>
        </div>
      </div>
      {process.env.KHP_AUTH && row.filesByView && row.board?.record?.group_id && (!row.local || row.owner===d.user) &&
        <remote.GroupName key={row.board.record.group_id} id={row.board.record.group_id}/>}
      <div className="row wrap">
        <a
          className="btn primary"
          href={moduleHref(row)}
          target="_blank"
          rel="noopener"
        >
          Open <ExternalLink size={14} />
        </a>
        <Btn icon={Copy} onClick={copyLink}>
          {copied ? "Copied" : "Copy link"}
        </Btn>
        <Btn
          icon={Share2}
          onClick={() =>
            row.entry
              ? open("Item details", { space: scope, entry: row.entry.id })
              : switchTo("share")
          }
        >
          Share
        </Btn>
        {item?.owner === id && (
          <Btn icon={Link2} onClick={() => switchTo("link")}>
            Link project
          </Btn>
        )}
        {!item && row.board.id !== "studio" && (
          <Btn
            icon={Link2}
            onClick={() =>
              open("Project links", {
                project: row.board.project,
                reference: boardRef(row.board),
              })
            }
          >
            Project links
          </Btn>
        )}
        {!item && (
          <Btn onClick={() => go("Projects", row.board.project)}>
            Project overview
          </Btn>
        )}
      </div>
      {view !== "details" &&
        (item ? (
          <>
            {files.length>1 && <Field label="File in group">
              <Select label="File in group" value={item.id} onChange={chooseSlot}
                options={files.map(file=>[file.id,file.tool])}/>
            </Field>}
            <StandaloneActions key={item.id+"/"+view} file={item} view={view} />
          </>
        ) : (
          <div className="stack">
            <small>
              Project members need access to this editor to open the link.
            </small>
            <Btn
              onClick={() => open("Members", { project: row.board.project })}
            >
              Project members
            </Btn>
            <Btn onClick={() => go("Projects", row.board.project, "Thread")}>
              Open project discussion
            </Btn>
          </div>
        ))}
    </div>
  );
}
function StandaloneActions({ file, view }) {
  const { d, modules, show, go, send, remote } = use();
  const [scope, choose] = useState(file.scope),
    [comment, write] = useState(""),
    [person, select] = useState(""),
    [role, set] = useState("Viewer"),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  const grant = localRole(file, id);
  const link = view === "link";
  const [access, setAccess] = useState(null);
  useEffect(() => {
    if (!process.env.KHP_AUTH || grant !== "Owner") return;
    const controller = new AbortController();
    const {signal} = controller;
    setAccess(null);
    const load = link ? remote.documentLocations(file.id,signal).then(doc=>({doc})) : remote.sheetAudience(file.id,signal);
    load.then(value => {
      if (!signal.aborted) setAccess(value);
    }).catch(err => { if (!signal.aborted) warn(remote.problem(err)); });
    return () => controller.abort();
  },[remote,file.id,link,grant]);
  async function submit(e) {
    e.preventDefault();
    wait(true);
    try {
      if (process.env.KHP_AUTH && !link) {
        await send({op:"sheetShare",doc:access.doc,person,role},null,null,undefined,warn);
        return;
      }
      await modules.save(
        link
          ? { action: "link", id: file.id, scope, version:access?.doc.version }
          : { action: "share", id: file.id, person, role, comment },
      );
      if (link) {
        show(null);
        go(...collectionRoute(file.tool, scope));
      } else {
        write("");
        select("");
        warn("");
      }
    } catch (err) {
      warn(err.message);
    } finally {
      wait(false);
    }
  }
  return (
    <form onSubmit={submit} className="stack">
      {link ? (
        <>
          <Field label="Link project">
            <Select
              label="Link project"
              disabled={process.env.KHP_AUTH && !access?.doc}
              options={process.env.KHP_AUTH ? [
                ["General","Standalone"],
                ...d.projects.filter(p=>access?.doc.placement_project_ids?.includes(p.id))
                  .map(p=>["p:"+p.id,p.path || p.name]),
              ] : placements(d, file.tool)
                .filter((p) => !p.parent)
                .map((p) => [
                  p.scope,
                  p.scope === "General" ? "Standalone" : p.label,
                ])}
              value={scope}
              onChange={choose}
            />
          </Field>
          <small>
            {process.env.KHP_AUTH ? "This personal file keeps its existing permissions." : "The file keeps its own access settings and stays in browser storage."}
          </small>
        </>
      ) : (
        <>
          <small>
            {process.env.KHP_AUTH ? grant === "Owner" ? "Review access changes before sharing this file." : "Only the owner can change access." : d.deployed
              ? "This personal file stays in your browser and account."
              : "Sharing works for preview profiles using this browser."}
          </small>
          {Object.entries(file.grants).map(([key, grant]) => (
            <div className="between" key={key}>
              {name(key)}
              <span>{grant}</span>
            </div>
          ))}
          {file.comments.map((r, i) => (
            <div key={i}>
              <small>
                {name(r.by)} · {since(r.at)}
              </small>
              <p>{r.text}</p>
            </div>
          ))}
          {grant === "Owner" && (process.env.KHP_AUTH ? access?.doc.id === file.id : !d.deployed) && (
            <>
              <Field label="Studio profile">
                <Select
                  label="Studio profile"
                  first="Choose a profile"
                  options={process.env.KHP_AUTH ? access.choices : Object.keys(d.people)
                    .filter((k) => k !== id && d.people[k].active !== false)
                    .map((k) => [k, name(k)])}
                  value={person}
                  onChange={(k) => {
                    select(k);
                    set(file.grants[k] || "Viewer");
                  }}
                />
              </Field>
              {person && (
                <Field label="Access">
                  <Select
                    label="Access"
                    options={process.env.KHP_AUTH ? ["Viewer", "Editor", "Remove"] : ["Viewer", "Commenter", "Editor", "Remove"]}
                    value={role}
                    onChange={set}
                  />
                </Field>
              )}
            </>
          )}
          {!process.env.KHP_AUTH && grant !== "Viewer" && (
            <Field label="Comment">
              <input
                value={comment}
                maxLength={2000}
                onChange={(e) => write(e.target.value)}
              />
            </Field>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {(process.env.KHP_AUTH ? grant === "Owner" : grant !== "Viewer") && (
        <Btn
          type="submit"
          className="primary"
          disabled={busy || (process.env.KHP_AUTH && (!access?.doc || (link && scope===file.scope))) || (!link && !person && !comment.trim())}
        >
          {link ? "Save link" : process.env.KHP_AUTH ? "Review changes" : "Save"}
        </Btn>
      )}
    </form>
  );
}
