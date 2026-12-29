// @ts-check
import { useState } from "react";
import {
  Layers,
  Plus,
  ChevronRight,
  ChevronDown,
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
  const i = moduleKinds.indexOf(tool),
    Icon = symbols[i] || Layers;
  return (
    <Icon aria-hidden="true" size={size} color={tones[i]} strokeWidth={1.8} />
  );
}
function ModulePicker({
  choose,
  selected = "",
  disabled = false,
  location = "",
}) {
  return (
    <div
      className={location ? "moduleTools" : "typePicker"}
      role="group"
      aria-labelledby={location ? "addModuleLabel" : undefined}
      aria-label={location ? undefined : "Choose module type"}
    >
      {moduleKinds.map((tool) => (
        <button
          type="button"
          key={tool}
          disabled={disabled}
          title={location ? "Create " + tool + " in " + location : undefined}
          aria-pressed={location ? undefined : tool === selected}
          onClick={() => choose(tool)}
        >
          <Mark tool={tool} size={19} />
          <span>{tool}</span>
        </button>
      ))}
    </div>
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
  return page === "Modules" && pid ? pid : "General";
}
export function ModuleNav({ shrink, close }) {
  const { go, page, pid, tab, open } = use();
  const [expanded, toggle] = useState(
    () => recall(sessionStorage, "khp/module-menu") === "open",
  );
  const current = page === "Modules",
    scope = contextScope(page, pid);
  const expand = (value) => {
    toggle(value);
    remember(sessionStorage, "khp/module-menu", value ? "open" : "closed");
  };
  return (
    <div className="group moduleNav">
      <div className={"moduleToggle" + (current ? " current" : "")}>
        <button
          className={"navitem" + (current ? " selected" : "")}
          title="Modules"
          aria-label="Modules"
          aria-current={current ? "page" : undefined}
          onClick={() => {
            expand(true);
            go("Modules", scope);
          }}
        >
          <Layers size={18} />
          <span>Modules</span>
        </button>
        {!shrink && (
          <button
            aria-label="Toggle Modules"
            aria-controls="moduleTypes"
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
          >
            {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          </button>
        )}
      </div>
      <div hidden={!expanded || shrink} id="moduleTypes">
        <button
          className="navitem"
          onClick={() => {
            close();
            open("New module", { scope });
          }}
        >
          <Plus size={16} />
          Module
        </button>
        {moduleKinds.map((tool) => (
          <button
            className={"navitem" + (current && tab === tool ? " selected" : "")}
            aria-pressed={current && tab === tool}
            key={tool}
            onClick={() => go("Modules", scope, tool)}
          >
            <Mark tool={tool} />
            {tool}
          </button>
        ))}
      </div>
    </div>
  );
}
function route(item) {
  if (item.local) return ["Module", item.id];
  return boardRoute(item.board, item.tool);
}
export function moduleHref(item, copy = false) {
  const url = new URL("/", location.origin);
  if (!copy && new URLSearchParams(location.search).has("as"))
    url.searchParams.set("as", id);
  url.hash = "/" + route(item).map(encodeURIComponent).join("/");
  return url.href;
}
export function Modules() {
  const { d, pid, tab, go, open, modules } = use();
  const list = scopes(d);
  const chosen = list.find((a) => a.id === pid) || list[0],
    scope = chosen.id;
  const tool = moduleKinds.includes(tab) ? tab : "";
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
    go("Modules", value, tool || "Overview");
  };
  const results = catalogItems(d, modules.db, scope, tool, query);
  const selectType = (value) => go("Modules", scope, value || "Overview");
  const isProject = scope.startsWith("p:");
  const newModule = (kind = tool || "Script") =>
    open("New module", { scope, tool: kind, clearSearch: () => search("") });
  const button = (s) => (
    <button
      key={s.id}
      title={s.label}
      aria-current={scope === s.id ? "location" : undefined}
      onClick={() => selectScope(s.id)}
    >
      {s.group === "Projects" ? (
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
    <>
      <Heading
        actions={
          <Btn className="primary" icon={Plus} onClick={() => newModule()}>
            Module
          </Btn>
        }
      >
        Modules
      </Heading>
      <div className="modulesPage">
        <section className="moduleScopes" aria-label="Module locations">
          <div className="scopeList">
            {button(list[0])}
            {["Projects", "Departments"].map((group) => (
              <div key={group}>
                <h3>{group}</h3>
                {list.filter((s) => s.group === group).map(button)}
              </div>
            ))}
          </div>
          <Select
            label="Module location"
            value={scope}
            options={list.map((s) => [
              s.id,
              s.group ? s.group + " / " + s.label : s.name,
            ])}
            onChange={selectScope}
          />
        </section>
        <section className="moduleContents">
          <div className="between wrap modulePath">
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
          <h3 className="moduleAdd" id="addModuleLabel">
            + Add New
          </h3>
          <ModulePicker choose={newModule} location={chosen.name} />
          <div className="moduleFilters">
            <label className="moduleSearch">
              <Search size={16} />
              <input
                type="search"
                aria-label="Search modules"
                placeholder="Search modules"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <Select
              label="Module type"
              first="All modules"
              value={tool}
              options={moduleKinds}
              onChange={selectType}
            />
            <Btn icon={compact ? LayoutGrid : List} onClick={changeLayout}>
              {compact ? "Icons" : "List"}
            </Btn>
          </div>
          {modules.error && <p role="alert">{modules.error}</p>}
          {!modules.db && !modules.error ? (
            <p role="status">Loading modules…</p>
          ) : results.length ? (
            <div className={compact ? "moduleFiles listMode" : "moduleFiles"}>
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
                        item.name + " · " + item.tool + " · Open in new tab"
                      }
                    >
                      <Mark tool={item.tool} size={compact ? 20 : 28} />
                      <strong>{item.name}</strong>
                      <small>{item.tool}</small>
                      {compact && (
                        <small>{item.updated ? since(item.updated) : ""}</small>
                      )}
                    </a>
                    <Btn
                      icon={MoreHorizontal}
                      label={"Options for " + item.name + " · " + item.tool}
                      className="ghost"
                      onClick={details}
                    />
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="moduleEmpty">
              <Empty>
                {query || tool
                  ? "No matching modules here."
                  : "No modules here yet."}
              </Empty>
              {query || tool ? (
                <Btn
                  onClick={() => {
                    search("");
                    selectType("");
                  }}
                >
                  Clear filters
                </Btn>
              ) : (
                <Btn icon={Plus} onClick={() => newModule()}>
                  New module
                </Btn>
              )}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

export function NewModule() {
  const { d, modal, send, modules, show, busy, go, page } = use();
  const [tool, select] = useState(modal.tool || "Script");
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
    if (page !== "Modules") return show(null);
    modal.clearSearch?.();
    go("Modules", dest.scope);
  };
  const submit = async (e) => {
    e.preventDefault();
    if (!dest || busy || pending || !name.trim()) return;
    waiting(true);
    warn("");
    const tab = window.open("about:blank", "_blank");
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
        await modules.save({ action: "new", file });
        item = { ...file, local: true };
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
          "Module created",
          undefined,
          undefined,
          (s) => (message = s),
        );
        if (!next)
          throw Error(
            message ||
              "Could not create this module. Check your connection and try again.",
          );
        const board = next.boards.find(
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
        item = { board, tool };
      }
      const url = moduleHref(item);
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
        <p>Module created. Open it in a new tab to continue.</p>
        <a
          className="btn primary"
          href={created}
          target="_blank"
          rel="noopener"
          onClick={finish}
        >
          Open module <ExternalLink size={15} />
        </a>
      </div>
    );
  return (
    <form className="stack moduleCreate" onSubmit={submit}>
      <ModulePicker
        selected={tool}
        disabled={pending}
        choose={(k) => {
          select(k);
          warn("");
        }}
      />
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
          Choose a location with permission to create this module.
        </small>
      ) : (
        !target && (
          <small>
            This module is saved in this browser.{" "}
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
          {pending ? "Creating…" : "Create & open"} <ExternalLink size={15} />
        </Btn>
      </div>
    </form>
  );
}
export function ModuleDetails() {
  const { modal, d, modules, open, go, show } = use();
  const { scope, moduleId } = modal;
  const [view, switchTo] = useState("details"),
    [copied, copy] = useState(false);
  const row = catalogItems(d, modules.db, scope).find((x) => x.id === moduleId);
  if (!row) return <Empty>This module is no longer available.</Empty>;
  const item = visibleLocal(modules.db, d, moduleId);
  const dest = scopes(d).find((s) => s.id === scope);
  const copyLink = async () => {
    const url = moduleHref(row, true);
    try {
      await navigator.clipboard.writeText(url);
      copy(true);
    } catch {
      window.prompt("Copy module link", url);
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
          <StandaloneActions file={item} view={view} />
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
  const { d, modules, show, go } = use();
  const [scope, choose] = useState(file.scope),
    [comment, write] = useState(""),
    [person, select] = useState(""),
    [role, set] = useState("Viewer"),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  const grant = localRole(file, id);
  const link = view === "link";
  async function submit(e) {
    e.preventDefault();
    wait(true);
    try {
      await modules.save(
        link
          ? { action: "link", id: file.id, scope }
          : { action: "share", id: file.id, person, role, comment },
      );
      if (link) {
        show(null);
        go("Modules", scope);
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
              options={placements(d, file.tool)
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
            The file keeps its own access settings and stays in browser storage.
          </small>
        </>
      ) : (
        <>
          <small>
            {d.deployed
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
          {grant === "Owner" && !d.deployed && (
            <>
              <Field label="Studio profile">
                <Select
                  label="Studio profile"
                  first="Choose a profile"
                  options={Object.keys(d.people)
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
                    options={["Viewer", "Commenter", "Editor", "Remove"]}
                    value={role}
                    onChange={set}
                  />
                </Field>
              )}
            </>
          )}
          {grant !== "Viewer" && (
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
      {grant !== "Viewer" && (
        <Btn
          type="submit"
          className="primary"
          disabled={busy || (!link && !person && !comment.trim())}
        >
          {link ? "Save link" : "Save"}
        </Btn>
      )}
    </form>
  );
}
