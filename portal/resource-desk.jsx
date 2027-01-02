// @ts-check
import { ProjectLocation } from "./project-navigation";
import { useState } from "react";
import {
  ArrowUpRight,
  ArrowLeft,
  Plus,
  Upload,
  Link2,
  StickyNote,
  MessageSquare,
  MoreHorizontal,
  GripHorizontal,
} from "lucide-react";
import {
  use,
  id,
  pick,
  FileSymbol,
  Field,
  Heading,
  Btn,
  Empty,
  Select,
  dates,
  name,
  imgFile,
  fileUrl,
  pathOf,
  matches,
  useViewSetting,
} from "./shared";
import { LibraryView } from "./production";
import { resourceRows } from "./resource-rows.mjs";
import { boardRoute } from "./space-directory";
import { moduleKinds, moduleLabel, savedTool } from "./module-model.mjs";
import { shortcuts } from "./spaces.mjs";

import { taskRoute } from "./task-work.mjs";
import { safeLink } from "./desk-data.mjs";
import { DeskUndo, Find } from "./desk-local";

export function Resources() {
  const { d, pid, go, open } = use();
  const pages = [
    "All resources",
    "Library",
    "Creative files",
    "Personal boards",
    "Compare",
  ];
  const view = pages.includes(pid) ? pid : pages[0];
  const shortLabels = { "All resources": "All", "Personal boards": "Boards", "Creative files": "Creative" };
  const [project, set] = useViewSetting("resourcesProject", ""),
    [query, find] = useViewSetting("resourcesQuery", ""),
    [type, filter] = useViewSetting("resourcesType", "");
  const space = "p:" + project;
  const rows =
    view === "All resources" ? resourceRows(d, project, type, query) : [];
  const modules = d.boards.filter(
    (b) =>
      (!project || b.project === project) &&
      (!type || shortcuts[type]?.[0] === b.type) &&
      (b.type !== "Moodboard" || pick(d.projects, b.project)?.moduleRights.writer !== "Off") &&
      matches([moduleLabel(savedTool(d,b)), b.type, b.name, pathOf(d, b.project)].join(" "), query) &&
      (!["Storyboard", "Animatic"].includes(type) ||
        pick(d.projects, b.project)?.moduleRights.story !== "Off"),
  );
  const target = project || d.projects[0]?.id;
  function add(kind) {
    if (kind === "Module") {
      const chosen = moduleLabel(type);
      return open("New module", {
        scope: project ? space : "General",
        tool: moduleKinds.includes(chosen) ? chosen : "Script",
      });
    }
    if (!project || kind === "Link")
      return open("Resource destination", { kind, project, tool: type });
    if (kind === "Upload") return open("Upload", { project });
    open("Add to directory", { space, kind, tool: type || "Script" });
  }
  return (
    <>
      <Heading
        actions={
          view === "Personal boards" ? (
            <DeskUndo />
          ) : view === "All resources" && target ? (
            <>
              <Btn icon={Upload} onClick={() => add("Upload")}>
                Upload
              </Btn>
              <Btn icon={Plus} className="primary" onClick={() => add("Link")}>
                Add resource
              </Btn>
            </>
          ) : view === "Creative files" && target ? (
            <Btn icon={Plus} className="primary" onClick={() => add("Module")}>
              New creative file
            </Btn>
          ) : null
        }
      >
        Resources
      </Heading>
      <div
        className="tabs resourceTabs"
        role="group"
        aria-label="Resource views"
      >
        {pages.map((page) => (
          <button
            key={page}
            type="button"
            className={view === page ? "active" : ""}
            aria-pressed={view === page}
            aria-label={page}
            onClick={() => go("Resources", page)}
          >
            {shortLabels[page] ? (
              <>
                <span className="resourceLong">{page}</span>
                <span className="resourceShort">{shortLabels[page]}</span>
              </>
            ) : (
              page
            )}
          </button>
        ))}
      </div>
      {view === "Library" ? (
        <LibraryView />
      ) : view === "Personal boards" ? (
        <PersonalBoards />
      ) : view === "Compare" ? (
        <CompareImages />
      ) : (
        <>
          <div className="deskBar">
            <Find
              label={
                view === "Creative files"
                  ? "Find a creative file"
                  : "Find files, links or library assets"
              }
              value={query}
              set={find}
            />
            <Select
              label="Resource project"
              options={d.projects.map((p) => [p.id, p.path])}
              first="All locations"
              value={project}
              onChange={set}
            />
            <Select
              label="Resource type"
              value={type}
              first={view === "Creative files" ? "All tools" : "All types"}
              options={
                view === "Creative files"
                  ? Object.keys(shortcuts).map(k => [k, moduleLabel(k)])
                  : [
                      "File",
                      "Link",
                      "Note",
                      ...(d.deployed ? [] : ["Library asset"]),
                    ]
              }
              onChange={filter}
            />
            <Btn
              onClick={() => {
                find("");
                set("");
                filter("");
              }}
            >
              Reset
            </Btn>
          </div>
          {view === "Creative files" ? (
            <>
              {modules.map((b) => (
                <div className="deskLine" key={b.id}>
                  <span className="locationRow">
                    <button
                      className="recordLink"
                      onClick={() => go(...boardRoute(b, type || savedTool(d,b)))}
                    >
                      {b.name}
                    </button>
                    <small>
                      <ProjectLocation project={b.project} /> · {b.canvas?"Canvas":moduleLabel(savedTool(d,b))}
                    </small>
                  </span>
                  <select
                    aria-label={"Open " + b.name + " in"}
                    value=""
                    onChange={(e) => go(...boardRoute(b, e.target.value))}
                  >
                    <option value="" disabled>
                      Open tool
                    </option>
                    {Object.keys(shortcuts)
                      .filter(
                        (k) =>
                          shortcuts[k][0] === b.type &&
                          (!["Storyboard", "Animatic"].includes(k) ||
                            pick(d.projects, b.project)?.moduleRights.story !==
                              "Off"),
                      )
                      .map((k) => (
                        <option key={k} value={k}>{moduleLabel(k)}</option>
                      ))}
                  </select>
                </div>
              ))}
              {!modules.length && <Empty>No matching creative files</Empty>}
            </>
          ) : (
            <>
              {rows.map((r) => (
                <div key={r.space + r.id} className="deskLine resourceRow">
                  {(r.kind === "File" || r.kind === "Library asset") &&
                  imgFile(r) ? (
                    <img
                      width="52"
                      height="40"
                      alt=""
                      loading="lazy"
                      src={
                        fileUrl(
                          pick(r.kind === "File" ? d.files : d.library, r.id),
                        ) + (process.env.KHP_AUTH ? "" : "&width=360")
                      }
                    />
                  ) : (
                    <div className="resourceIcon" aria-hidden="true">
                      {r.kind === "Link" ? (
                        <Link2 size={18} />
                      ) : r.kind === "Note" ? (
                        <StickyNote size={18} />
                      ) : (
                        <FileSymbol file={r} />
                      )}
                    </div>
                  )}
                  <span className="locationRow">
                    <button
                      className="recordLink"
                      onClick={() =>
                        r.kind === "File"
                          ? open("File details", { file: r.id })
                          : r.kind === "Library asset"
                            ? open("File details", { asset: r.id, project })
                            : open("Item details", {
                                space: r.space,
                                entry: r.id,
                              })
                      }
                    >
                      {r.name}
                    </button>
                    <small>
                      {r.space.startsWith("p:") ? (
                        <ProjectLocation project={r.space.slice(2)} />
                      ) : (
                        r.location
                      )}{" "}
                      · {r.kind}
                    </small>
                  </span>
                  {r.kind === "Link" && safeLink(r.url) && (
                    <a href={safeLink(r.url)} target="_blank" rel="noreferrer">
                      Open link <ArrowUpRight size={14} />
                    </a>
                  )}
                  {r.kind === "File" && (
                    <Btn
                      className="ghost"
                      icon={MessageSquare}
                      onClick={() =>
                        open("Project discussion", {
                          project: r.space.slice(2),
                          reference: {
                            kind: "File",
                            id: r.id,
                            version: pick(d.files, r.id).versions.length,
                          },
                        })
                      }
                    >
                      Discuss
                    </Btn>
                  )}
                </div>
              ))}
              {!rows.length && <Empty>No matching resources</Empty>}
            </>
          )}
        </>
      )}
    </>
  );
}

export function ResourceDestination() {
  const { d, modal, open } = use();
  const [kind, set] = useState(modal.kind),
    [key, choose] = useState(modal.project ? "p:" + modal.project : "");
  const choices = d.projects.map((p) => ["p:" + p.id, p.path]);
  if (["Link", "Note"].includes(kind))
    choices.push(...d.teams.map((t) => ["d:" + t.id, "Division · " + t.name]));
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!choices.some(([k]) => k === key)) return;
        if (kind === "Upload") open("Upload", { project: key.slice(2) });
        else
          open("Add to directory", {
            space: key,
            kind,
            tool: modal.tool || "Script",
          });
      }}
    >
      {modal.kind === "Link" && (
        <Field label="Resource type">
          <Select options={["Link", "Note"]} value={kind} onChange={set} />
        </Field>
      )}
      <Field label="Save to">
        <Select
          first="Choose a destination"
          value={key}
          options={choices}
          onChange={choose}
        />
      </Field>
      <button className="btn primary" disabled={!key}>
        Continue
      </button>
    </form>
  );
}

function CompareImages() {
  const {
    d,
    open,
    desk: { local, put },
  } = use();
  const images = d.files.filter(imgFile).flatMap((f) =>
    f.versions.map((_, i) => ({
      id: f.id + "/" + (i + 1),
      file: f,
      version: i + 1,
    })),
  );
  const [left, first] = useState(images[0]?.id),
    [right, second] = useState(images[1]?.id);
  if (images.length < 2)
    return <Empty>Upload two images or two versions to compare artwork</Empty>;
  return (
    <>
      <p className="deskNote">
        Vote once per image version. Comments go to the project discussion.
      </p>
      <div className="deskCompare">
        {[
          [left, first],
          [right, second],
        ].map(([value, set], i) => {
          const row = pick(images, value);
          return (
            <section key={i}>
              <Select
                label={i ? "Right image" : "Left image"}
                value={value}
                options={images.map((r) => [
                  r.id,
                  r.file.name +
                    " · v" +
                    r.version +
                    " · " +
                    pathOf(d, r.file.project),
                ])}
                onChange={set}
              />
              {row && (
                <>
                  <img
                    alt={row.file.name}
                    src={fileUrl(row.file, row.version)}
                  />
                  <div className="row wrap">
                    <Btn
                      aria-pressed={!!local.votes?.[value]}
                      onClick={() =>
                        put("votes", value, !local.votes?.[value], "image vote")
                      }
                    >
                      {local.votes?.[value] ? "Remove vote" : "Vote"}
                    </Btn>
                    <span role="status">
                      {local.voteCounts?.[value] || 0}{" "}
                      {local.voteCounts?.[value] === 1 ? "vote" : "votes"}
                    </span>
                    <Btn
                      onClick={() =>
                        open("Project discussion", {
                          project: row.file.project,
                          reference: {
                            kind: "File",
                            id: row.file.id,
                            version: row.version,
                          },
                        })
                      }
                    >
                      Comment
                    </Btn>
                    <Btn
                      onClick={() =>
                        open("File details", {
                          file: row.file.id,
                          v: row.version,
                        })
                      }
                    >
                      Details
                    </Btn>
                  </div>
                </>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}

function sources(d) {
  return {
    Task: d.tasks.map((t) => ({
      id: t.id,
      label: t.title,
      route: taskRoute(t),
    })),
    Project: d.projects.map((p) => ({
      id: p.id,
      label: p.path,
      route: ["Projects", p.id],
    })),
    Artwork: d.files
      .filter(imgFile)
      .map((f) => ({ id: f.id, label: f.name, image: fileUrl(f), file: f.id })),
    Module: d.boards.map((b) => ({
      id: b.id,
      label: b.name,
      route: boardRoute(b, savedTool(d, b)),
    })),
    Division: d.teams.map((t) => ({
      id: t.id,
      label: t.name,
      route: ["Divisions", t.id],
    })),
    Person: d.contacts
      .filter((k) => k !== id)
      .map((k) => ({
        id: k,
        label: name(k),
        route: ["Messages", "dm:" + [id, k].sort().join(":")],
      })),
  };
}
function PersonalBoards() {
  const {
    d,
    open,
    go,
    desk: { local, put },
  } = use();
  const boards = Object.values(local.boards || {});
  const [selected, select] = useViewSetting("personalBoard", ""),
    [folder, enter] = useViewSetting("deskFolder", ""),
    [query, find] = useState("");
  const board = pick(boards, selected) || boards[0],
    cards = board?.cards || [];
  const [link, start] = useState(""),
    [compact, layout] = useState(false);
  const parent = pick(cards, folder),
    scope = parent?.id || "";
  const boardSources = sources(d);
  const rows = cards.filter(
    (c) =>
      c.parent === scope &&
      matches(
        c.title || pick(boardSources[c.kind] || [], c.source)?.label || "",
        query,
      ),
  );
  const move = (c, x, y) =>
    put(
      "boards",
      board.id,
      {
        ...board,
        cards: cards.map((i) =>
          i === c
            ? {
                ...i,
                x: Math.max(0, Math.min(x, 1000)),
                y: Math.max(0, Math.min(y, 1800)),
              }
            : i,
        ),
      },
      "card move",
    );
  function connect(c) {
    if (!link || !pick(cards, link)) return start(c.id);
    if (link !== c.id) {
      const pair = [link, c.id].sort(),
        exists = board.edges.some(([a, b]) => a === pair[0] && b === pair[1]);
      put(
        "boards",
        board.id,
        {
          ...board,
          edges: exists
            ? board.edges.filter(([a, b]) => a !== pair[0] || b !== pair[1])
            : [...board.edges, pair],
        },
        "card connection",
      );
    }
    start("");
  }
  const navigate = (k) => {
    enter(k);
    start("");
    find("");
  };
  return (
    <>
      <div className="deskBar">
        {!!boards.length && (
          <Select
            label="Personal board"
            options={boards.map((b) => [b.id, b.title])}
            value={board.id}
            onChange={(k) => {
              navigate("");
              select(k);
            }}
          />
        )}
        <Btn
          icon={Plus}
          onClick={() =>
            open("Personal board", {
              created: (k) => {
                navigate("");
                select(k);
              },
            })
          }
        >
          New board
        </Btn>
        {board && (
          <>
            <Btn onClick={() => open("Personal board", { board: board.id })}>
              Edit board
            </Btn>
            <Btn
              icon={Plus}
              className="primary"
              onClick={() =>
                open("Board card", { board: board.id, folder: scope })
              }
            >
              Add card
            </Btn>
            <Btn onClick={() => layout(!compact)}>
              {compact ? "Canvas" : "List"}
            </Btn>
          </>
        )}
      </div>
      <p>Personal boards are private to your account{process.env.KHP_AUTH ? "." : " in this browser."}</p>
      {board && (
        <>
          <div className="deskBar">
            {parent && (
              <Btn icon={ArrowLeft} onClick={() => navigate(parent.parent)}>
                Back
              </Btn>
            )}
            <h2>{parent?.title || board.title}</h2>
            <Find label="Find a card" value={query} set={find} />
            {link && <Btn onClick={() => start("")}>Cancel connection</Btn>}
          </div>
          {!rows.length ? (
            <Empty>
              {query
                ? "No matching cards"
                : "Add a note, date, folder or linked record"}
            </Empty>
          ) : (
            <div className="deskScroll">
              <div
                className={compact ? "boardList" : "boardPlane"}
                style={
                  compact
                    ? {}
                    : { height: Math.max(400, ...rows.map((c) => c.y + 192)) }
                }
              >
                {!compact && (
                  <svg width="100%" height="100%" aria-hidden="true">
                    {board.edges.map(([a, b]) => {
                      const from = pick(rows, a),
                        to = pick(rows, b);
                      return from && to ? (
                        <line
                          key={a + b}
                          x1={from.x + 94}
                          y1={from.y + 80}
                          x2={to.x + 94}
                          y2={to.y + 80}
                          stroke="currentColor"
                          strokeWidth="2"
                        />
                      ) : null;
                    })}
                  </svg>
                )}
                {rows.map((c) => {
                  const src = pick(boardSources[c.kind] || [], c.source);
                  const title =
                    c.source && !src ? "Unavailable" : c.title || src?.label;
                  const connected = board.edges.filter((edge) =>
                    edge.includes(c.id),
                  ).length;
                  return (
                    <article
                      className="boardCard"
                      key={c.id}
                      style={compact ? {} : { left: c.x, top: c.y }}
                    >
                      <div className="between">
                        {!compact && (
                          <button
                            aria-label={"Move " + title + " with arrow keys"}
                            className="deskGrip"
                            onPointerDown={(e) => {
                              const el = e.currentTarget;
                              el.setPointerCapture(e.pointerId);
                              el.dataset.x = String(e.clientX - c.x);
                              el.dataset.y = String(e.clientY - c.y);
                            }}
                            onPointerMove={(e) => {
                              const el = e.currentTarget;
                              if (!el.hasPointerCapture(e.pointerId)) return;
                              el.parentElement.parentElement.style.transform =
                                "translate(" +
                                (e.clientX - Number(el.dataset.x) - c.x) +
                                "px," +
                                (e.clientY - Number(el.dataset.y) - c.y) +
                                "px)";
                            }}
                            onPointerCancel={(e) => {
                              e.currentTarget.parentElement.parentElement.style.transform =
                                "";
                            }}
                            onPointerUp={(e) => {
                              const el = e.currentTarget;
                              if (!el.hasPointerCapture(e.pointerId)) return;
                              el.parentElement.parentElement.style.transform =
                                "";
                              move(
                                c,
                                e.clientX - Number(el.dataset.x),
                                e.clientY - Number(el.dataset.y),
                              );
                            }}
                            onKeyDown={(e) => {
                              const delta = {
                                ArrowLeft: [-16, 0],
                                ArrowRight: [16, 0],
                                ArrowUp: [0, -16],
                                ArrowDown: [0, 16],
                              }[e.key];
                              if (delta) {
                                e.preventDefault();
                                move(c, c.x + delta[0], c.y + delta[1]);
                              }
                            }}
                          >
                            <GripHorizontal size={16} />
                          </button>
                        )}
                        <small>{c.kind}</small>
                        <Btn
                          icon={MoreHorizontal}
                          label={"Edit " + title}
                          className="ghost"
                          onClick={() =>
                            open("Board card", { board: board.id, card: c.id })
                          }
                        />
                      </div>
                      <button
                        onClick={() =>
                          c.kind === "Folder"
                            ? navigate(c.id)
                            : src?.route
                              ? go(...src.route)
                              : src?.file
                                ? open("File details", { file: src.file })
                                : open("Board card", {
                                    board: board.id,
                                    card: c.id,
                                  })
                        }
                      >
                        {src?.image && <img src={src.image} alt="" />}
                        {title}
                      </button>
                      <div className="between">
                        <small>{c.date && dates(c.date)}</small>
                        <button
                          className="inlineAction"
                          aria-pressed={link === c.id}
                          onClick={() => connect(c)}
                        >
                          {link === c.id
                            ? "Cancel"
                            : link &&
                                board.edges.some(
                                  (pair) =>
                                    pair.includes(c.id) && pair.includes(link),
                                )
                              ? "Disconnect"
                              : "Connect"}
                          {connected ? " · " + connected : ""}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
export function BoardEdit() {
  const {
    modal,
    desk: { local, put },
    show,
  } = use();
  const board = local.boards?.[modal.board];
  const [title, set] = useState(board?.title || "");
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const key = board?.id || crypto.randomUUID();
        const saved = await put(
          "boards",
          key,
          { cards: [], edges: [], ...board, id: key, title: title.trim() },
          "board edit",
        );
        if (process.env.KHP_AUTH && !saved) return;
        modal.created?.(process.env.KHP_AUTH ? saved.boardId : key);
        show(null);
      }}
    >
      <Field label="Board name">
        <input
          required
          maxLength={80}
          value={title}
          onChange={(e) => set(e.target.value)}
        />
      </Field>
      <button disabled={!title.trim()} className="btn primary">
        Save board
      </button>
      {board && (
        <Btn
          onClick={async () => {
            const saved = await put("boards", board.id, null, "board removal");
            if (process.env.KHP_AUTH && !saved) return;
            show(null);
          }}
        >
          Remove board
        </Btn>
      )}
    </form>
  );
}
export function CardEdit() {
  const {
    modal,
    d,
    desk: { local, put },
    show,
  } = use();
  const board = local.boards?.[modal.board],
    cards = board?.cards || [],
    card = pick(cards, modal.card);
  const count = cards.filter((c) => c.parent === modal.folder).length;
  const [draft, set] = useState(
    card || {
      id: crypto.randomUUID(),
      kind: "Note",
      parent: modal.folder || "",
      date: "",
      title: "",
      source: "",
      x: 12 + (count % 4) * 208,
      y: 12 + Math.floor(count / 4) * 188,
    },
  );
  const src = sources(d),
    options = src[draft.kind];
  const mayMove = (c) => {
    for (let x = c; x; x = pick(cards, x.parent))
      if (x.id === draft.id) return false;
    return c.kind === "Folder";
  };
  async function save(remove = false) {
    const next = remove
      ? cards
          .filter((c) => c !== card)
          .map((c) =>
            c.parent === card.id ? { ...c, parent: card.parent } : c,
          )
      : card
        ? cards.map((c) => (c === card ? draft : c))
        : [...cards, draft];
    const edges = remove
      ? board.edges.filter((pair) => !pair.includes(card.id))
      : board.edges;
    const saved = await put("boards", board.id, { ...board, cards: next, edges }, "card edit");
    if (process.env.KHP_AUTH && !saved) return;
    show(null);
  }
  if (!board) return <Empty>Board unavailable</Empty>;
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {!card && (
        <Field label="Card type">
          <Select
            options={["Note", "Date", "Folder", ...Object.keys(src)]}
            value={draft.kind}
            onChange={(kind) => set({ ...draft, kind, source: "" })}
          />
        </Field>
      )}
      {options && (
        <Field label="Source">
          <Select
            first="Choose an item"
            options={options.map((r) => [r.id, r.label])}
            value={draft.source}
            onChange={(source) => set({ ...draft, source })}
          />
        </Field>
      )}
      <Field label={options ? "Alias (optional)" : "Title or note"}>
        <textarea
          required={!options}
          maxLength={1000}
          value={draft.title}
          onChange={(e) => set({ ...draft, title: e.target.value })}
        />
      </Field>
      <Field label="Date">
        <input
          type="date"
          required={draft.kind === "Date"}
          value={draft.date}
          onChange={(e) => set({ ...draft, date: e.target.value })}
        />
      </Field>
      <Field label="Location">
        <Select
          first="Board"
          options={cards.filter(mayMove).map((c) => [c.id, c.title])}
          value={draft.parent}
          onChange={(parent) => set({ ...draft, parent })}
        />
      </Field>
      <div className="row">
        <button
          className="btn primary"
          disabled={
            options ? !pick(options, draft.source) : !draft.title.trim()
          }
        >
          Save card
        </button>
        {card && <Btn onClick={() => save(true)}>Remove card</Btn>}
      </div>
    </form>
  );
}
