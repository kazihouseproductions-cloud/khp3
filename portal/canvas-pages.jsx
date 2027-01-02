import { useEffect, useMemo, useState, useRef } from "react";
import {
  ArrowUpRight,
  FolderTree,
  MessageSquare,
  Link2,
  Plus,
  Search,
  PencilRuler,
} from "lucide-react";
import { use, Btn, Empty, Field, Heading, id, endpoint } from "./shared";
import { LocationRail, SharedWithMe } from "./modules";
import { ProjectLocation } from "./project-navigation";
import {
  canvasAccess,
  canvasProjects,
  canvasTasks,
  initialCanvas,
  isCanvas,
} from "./canvas-model.mjs";
import { cardThreads } from "./module-threads.mjs";
import { areaCounts } from "./picture.mjs";
import { boardRef } from "./creative-links.mjs";
import "./canvas.css";

async function readBoard(board, signal) {
  const r = await fetch(
    "/canvas?" + new URLSearchParams({ as: id, board: board.id }),
    { cache: "no-store", signal },
  );
  if (!r.ok) throw Error("This project board is unavailable.");
  const record = await r.json();
  if (
    record.board.id !== board.id ||
    record.board.project !== board.project ||
    record.board.type !== "Moodboard"
  )
    throw Error("This board has changed.");
  return record.doc;
}

// A board projection contains the shared storage type, but not its editor.
// Resolve saved documents only when browsing creative work. Cache the kind,
// never the contents. No requests on keystrokes or project polling.
export function useCanvasCatalog(snapshot, route) {
  const [known, setKnown] = useState(new Map());
  const [attempt, retry] = useState(0);
  const relevant =
    !route ||
    route === "#/" ||
    /^#\/?(?:Canvas|Moodboard|Projects|Cutroom|Resources|Messages|Divisions|My(?:%20| )tasks|Taskboard|Members|Notifications)(?:\/|$)/.test(
      route,
    );
  const candidates = useMemo(() => {
    if (!snapshot || !relevant) return [];
    const visible = new Set(
      snapshot.projects
        .filter((p) => canvasAccess(p) !== "Off")
        .map((p) => p.id),
    );
    return snapshot.boards.filter(
      (b) =>
        b.type === "Moodboard" &&
        visible.has(b.project) &&
        (b.count != null || b.editor),
    );
  }, [snapshot, relevant]);
  const key = JSON.stringify(candidates.map((b) => [b.project, b.id]));
  useEffect(() => {
    const controller = new AbortController();
    const queue = JSON.parse(key).filter(([, id]) => !known.has(id));
    async function inspect() {
      while (queue.length && !controller.signal.aborted) {
        const [project, id] = queue.shift();
        let kind;
        try {
          kind = isCanvas(await readBoard({ project, id }, controller.signal))
            ? "canvas"
            : "writer";
        } catch {
          kind = "error";
        }
        if (!controller.signal.aborted)
          setKnown((previous) => new Map(previous).set(id, kind));
      }
    }
    for (let i = 0; i < 3; i++) void inspect();
    return () => controller.abort();
  }, [key, attempt]);
  return useMemo(() => {
    if (!snapshot) return snapshot;
    const identify = new Set(candidates.map((b) => b.id));
    return {
      ...snapshot,
      boards: snapshot.boards.map((b) => {
        if (b.type !== "Moodboard") return b;
        const state = known.get(b.id);
        if (state === "canvas") return { ...b, canvas: true };
        if (state === "error") return { ...b, canvasError: true };
        return !state && identify.has(b.id)
          ? { ...b, checkingCanvas: true }
          : b;
      }),
      retryCanvases: () => {
        setKnown(
          (previous) => new Map([...previous].filter(([, s]) => s !== "error")),
        );
        retry((n) => n + 1);
      },
    };
  }, [snapshot, candidates, known]);
}

export function CanvasList() {
  const { d, pid, go, open } = use();
  const [query, search] = useState("");
  const projects = canvasProjects(d);
  const selected = projects.find((p) => "p:" + p.id === pid);
  const scope = selected ? pid : "General";
  const list = [
    { id: "General", name: "General", label: "General", group: "" },
    ...projects.map((p) => ({
      id: "p:" + p.id,
      name: p.name,
      label: p.path || p.name,
      group: "Projects",
    })),
  ];
  if (pid === "Shared") return <SharedWithMe family="Canvas" list={list} />;
  const available = selected ? [selected] : projects;
  const ids = new Set(available.map((p) => p.id));
  const records = d.boards.filter(
    (b) => ids.has(b.project) && b.type === "Moodboard",
  );
  const checking = records.some((b) => b.checkingCanvas);
  const failed = records.some((b) => b.canvasError);
  const rows = records
    .filter(
      (b) =>
        b.canvas && b.name.toLowerCase().includes(query.toLowerCase().trim()),
    )
    .sort((a, b) => b.updated - a.updated);
  const canCreate = available.some((p) => canvasAccess(p) === "Edit");
  const create = () => open("New canvas", { project: selected?.id });
  return (
    <>
      <Heading
        actions={
          <Btn
            icon={Plus}
            className="primary"
            disabled={!canCreate}
            title={!canCreate ? "Project edit access is required." : undefined}
            onClick={create}
          >
            New canvas
          </Btn>
        }
      >
        Canvas
      </Heading>
      <div className="modulesPage">
        <LocationRail
          family="Canvas"
          scope={scope}
          list={list}
          selectScope={(value) => go("Canvas", value)}
        />
        <section className="moduleContents">
          <div className="between wrap modulePath">
            <div className="moduleLocationTitle">
              <h2>
                {selected ? (
                  <ProjectLocation project={selected.id} />
                ) : (
                  "General"
                )}
              </h2>
              {selected && (
                <Btn
                  className="ghost"
                  icon={FolderTree}
                  onClick={() => go("Projects", selected.id, "Directory")}
                >
                  Open directory <ArrowUpRight size={14} />
                </Btn>
              )}
            </div>
            {(rows.length > 0 || query) && (
              <label className="moduleSearch canvasSearch">
                <Search size={16} />
                <input
                  type="search"
                  aria-label="Search canvases"
                  placeholder="Search canvases"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
            )}
          </div>
          {checking && <p role="status">Checking project boards…</p>}
          {failed && (
            <p role="alert">
              Some boards could not be checked.{" "}
              <Btn onClick={d.retryCanvases}>Retry</Btn>
            </p>
          )}
          {rows.length > 0 ? (
            <div className="canvasGrid">
              {rows.map((b) => (
                <article key={b.id}>
                  <button
                    className="openCanvas"
                    onClick={() => go("Canvas", b.project, b.id)}
                  >
                    <PencilRuler size={21} />
                    <span>
                      <strong>{b.name}</strong>
                      <small>
                        {!selected &&
                          projects.find((p) => p.id === b.project)?.name +
                            " · "}
                        {b.count === 1 ? "1 item" : (b.count || 0) + " items"}
                      </small>
                    </span>
                  </button>
                  <Btn
                    className="ghost"
                    label={"Project links for " + b.name}
                    icon={Link2}
                    onClick={() =>
                      open("Project links", {
                        project: b.project,
                        reference: boardRef(b),
                      })
                    }
                  />
                  <Btn
                    className="ghost"
                    label={"Messages for " + b.name}
                    icon={MessageSquare}
                    onClick={() =>
                      open("Messages", {
                        project: b.project,
                        conversation: b.project,
                      })
                    }
                  />
                </article>
              ))}
            </div>
          ) : (
            !checking &&
            !failed &&
            (query ? (
              <Empty>
                No matching canvases.{" "}
                <Btn onClick={() => search("")}>Clear search</Btn>
              </Empty>
            ) : canCreate ? (
              <button
                type="button"
                className="emptyGroup canvasStart"
                onClick={create}
              >
                <Plus size={20} /> Start a new canvas
              </button>
            ) : (
              <Empty>No canvases available in this location.</Empty>
            ))
          )}
        </section>
      </div>
    </>
  );
}

export function NewCanvas() {
  const { modal, d, go, send, busy, show } = use();
  const projects = canvasProjects(d).filter((p) => canvasAccess(p) === "Edit");
  const [project, choose] = useState(modal.project || projects[0]?.id || "");
  const [name, rename] = useState("");
  const [partial, setPartial] = useState(null);
  const [error, warn] = useState("");
  const [pending, wait] = useState(false);
  const request = useRef(crypto.randomUUID());
  const save = useRef(crypto.randomUUID());
  async function submit(e) {
    e.preventDefault();
    if (
      !name.trim() ||
      pending ||
      busy ||
      !projects.some((p) => p.id === project)
    )
      return;
    wait(true);
    warn("");
    try {
      let created = partial,
        rev = d.contentRev;
      if (!created) {
        const next = await send(
          {
            op: "board",
            project,
            name: name.trim(),
            type: "Moodboard",
            destination: {
              space: "p:" + project,
              parent: "",
              tool: "Moodboard",
            },
          },
          null,
          null,
          request.current,
        );
        if (!next)
          throw Error(
            "Could not create the canvas. Check the project and retry.",
          );
        created = next.boards.find(
          (b) =>
            b.type === "Moodboard" &&
            b.project === project &&
            b.name === name.trim() &&
            !d.boards.some((prev) => prev.id === b.id),
        );
        if (!created)
          throw Error("Check the project directory before retrying.");
        setPartial(created);
        rev = next.contentRev;
      } else {
        const existing = await readBoard(created);
        if (isCanvas(existing))
          return go("Canvas", created.project, created.id);
        if (existing)
          throw Error(
            "This project file was edited elsewhere. Reopen it from the directory.",
          );
      }
      const result = await send(
        initialCanvas(created),
        null,
        null,
        save.current,
        undefined,
        rev,
      );
      if (!result)
        throw Error(
          "The project file was created. Retry to finish setting up this canvas.",
        );
      go("Canvas", created.project, created.id);
    } catch (e) {
      warn(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <form className="stack" onSubmit={submit}>
      <Field label="Name">
        <input
          aria-label="Name"
          autoFocus
          required
          maxLength={160}
          placeholder="Canvas name"
          value={name}
          disabled={pending || !!partial}
          onChange={(e) => rename(e.target.value)}
        />
      </Field>
      <Field label="Project">
        <select
          aria-label="Canvas project"
          value={project}
          onChange={(e) => choose(e.target.value)}
          disabled={pending || !!partial}
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.path || p.name}
            </option>
          ))}
        </select>
      </Field>
      {error && <p role="alert">{error}</p>}
      <div className="row end">
        <Btn disabled={pending} onClick={() => show(null)}>
          Cancel
        </Btn>
        <Btn
          type="submit"
          className="primary"
          disabled={busy || pending || !name.trim() || !project}
        >
          {pending ? "Creating…" : partial ? "Retry setup" : "Create canvas"}
        </Btn>
      </div>
    </form>
  );
}

export function CanvasFrame({ board, frame }) {
  const { d, sub, p, open, go, update, say } = use();
  const level = canvasAccess(p);
  const state = useMemo(
    () => ({
      type: "khp:revision",
      board: board.id,
      rev: d.contentRev,
      threadRev: d.rev,
      counts: areaCounts(d, board.project),
      cardThreads: cardThreads(d, board),
      tasks: canvasTasks(d, board),
      access: level,
    }),
    [d, board, level],
  );
  const notify = () =>
    frame.current?.contentWindow?.postMessage(state, location.origin);
  useEffect(() => {
    notify();
    async function receive(e) {
      if (
        e.origin !== location.origin ||
        !frame.current ||
        e.source !== frame.current.contentWindow ||
        e.data?.board !== board.id
      )
        return;
      if (e.data.type === "khp:canvasReady") notify();
      if (
        (e.data.type === "khp:canvasChanged" && e.data.rev > d.rev) ||
        e.data.type === "khp:canvasMessages"
      ) {
        try {
          const r = await fetch(endpoint, { cache: "no-store" });
          if (!r.ok) throw Error("Unable to refresh the project.");
          const next = await r.json();
          if (e.source !== frame.current?.contentWindow || next.user !== d.user)
            return;
          update(next);
          if (
            e.data.type === "khp:canvasMessages" &&
            next.boards.some((b) => b.id === board.id)
          )
            open("Messages", {
              project: board.project,
              conversation: board.project,
            });
        } catch {
          if (e.data.type === "khp:canvasMessages")
            say("Could not open Messages. Reconnect and try again.");
        }
      }
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [state, open]);
  if (level === "Off" || !board.canvas)
    return (
      <Empty>
        This canvas is unavailable.{" "}
        <Btn onClick={() => go("Canvas", "p:" + board.project)}>
          Back to Canvas
        </Btn>
      </Empty>
    );
  const q = new URLSearchParams({
    as: id,
    canvasEditor: "1",
    board: board.id,
    image: (sub || "").split("?")[0],
  });
  return (
    <iframe
      className="khEditor"
      title={"Canvas · " + board.name}
      ref={frame}
      src={"/editor?" + q}
      onLoad={notify}
    />
  );
}
