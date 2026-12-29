import React, { useEffect, useState } from "react";
import { Columns3, Play, Search, ArrowUpRight } from "lucide-react";
import {
  use,
  Heading,
  Btn,
  id,
  Empty,
  plural,
  pick,
  pathOf,
  endpoint,
} from "../shared";
import { visibleStoryboard } from "../production.mjs";
export { visibleStoryboard };
import { studioParams, studioRoute } from "./routes.mjs";
import { projectPosts } from "../module-threads.mjs";
import "./pages.css";

export function StoryIndex() {
  const { d, go } = use();
  const [filter, set] = useState("");
  const rows = d.projects
    .filter((p) => p.moduleRights.story !== "Off")
    .map((p) => {
      const flow = d.boards.find(
        (b) => b.type === "SceneFlow" && b.project === p.id,
      );
      const script = d.boards.find(
        (b) => b.type === "Cutroom" && b.project === p.id,
      );
      const n = visibleStoryboard(d, p.id).length;
      return { p, flow, script, n };
    })
    .filter(({ p }) => p.path.toLowerCase().includes(filter.toLowerCase()))
    .sort(
      (a, b) =>
        Number(b.n > 0) - Number(a.n > 0) ||
        Number(!!(b.flow || b.script)) - Number(!!(a.flow || a.script)),
    );
  return (
    <>
      <Heading>Storyboard</Heading>
      <div className="storyToolbar">
        <h2>
          Projects <em>{rows.length}</em>
        </h2>
        <label>
          <Search size={16} />
          <input
            type="search"
            aria-label="Find a project"
            placeholder="Find a project"
            value={filter}
            onChange={(e) => set(e.target.value)}
          />
        </label>
      </div>
      <div className="panel storyProjects">
        {rows.map(({ p, n, flow, script }) => (
          <div key={p.id} className="storyProject">
            <button onClick={() => go(...storyPage(d, p.id))}>
              <Columns3 size={18} />
              <span>
                <strong>{p.name}</strong>
                <small>
                  {p.parent ? pathOf(d, p.parent) + " · " : ""}
                  {n ? plural(n, "panel") : "No panels yet"}
                </small>
              </span>
            </button>
            <div className="row wrap">
              {script && (
                <Btn
                  className="ghost"
                  onClick={() => go("Cutroom", p.id, script.id)}
                >
                  Cutroom
                </Btn>
              )}
              {flow && (
                <Btn
                  className="ghost"
                  onClick={() => go("SceneFlow", p.id, flow.id)}
                >
                  SceneFlow
                </Btn>
              )}
              {n > 0 && (
                <Btn
                  icon={Play}
                  className="ghost"
                  onClick={() => go(...storyPage(d, p.id, "animatic"))}
                >
                  Animatic
                </Btn>
              )}
              <Btn
                className="green ghost"
                onClick={() => go(...storyPage(d, p.id))}
              >
                {n ? "Open" : "Start"} storyboard <ArrowUpRight size={14} />
              </Btn>
            </div>
          </div>
        ))}
        {!rows.length && (
          <Empty>
            {filter ? (
              "No matching projects."
            ) : d.projects.length ? (
              "No projects with Storyboard access."
            ) : (
              <div className="firstProject">
                <h2>Storyboards live inside projects</h2>
                <p>
                  {d.admin
                    ? "Create a project first, then begin your storyboard."
                    : "Ask your supervisor for access to a project."}
                </p>
                <Btn onClick={() => go("Projects")}>Go to Projects</Btn>
              </div>
            )}
          </Empty>
        )}
      </div>
    </>
  );
}
export function storyPage(
  d,
  project,
  mode = "storyboard",
  shot = "",
  panel = "",
) {
  const record = d.storyboards?.find((b) => b.project === project);
  const flow = d.boards.find(
    (b) => b.type === "SceneFlow" && b.project === project,
  );
  return studioRoute({
    project,
    module: "flow",
    flow: record?.flow || flow?.id || "studio",
    ...(record?.script ? { script: record.script } : {}),
    mode,
    shot,
    panel,
  });
}
export function StudioFrame({ frame, board, point }) {
  const { page, sub, anchor, go, update, say, p, tab, d } = use();
  function sendThreads() {
    frame.current?.contentWindow?.postMessage({
      type: "khp:threads", project: p.id, posts: projectPosts(d, p.id),
    }, location.origin);
  }
  useEffect(sendThreads, [d.posts, p.id]);
  const [src] = useState(
    () =>
      "/studio?" +
      studioParams({
        page,
        board,
        sub,
        anchor,
        as: id,
        clip:
          point?.clip ||
          board.shots?.find(
            (s) => sub && s.start <= +sub && +sub < s.start + s.length,
          )?.clip,
        at: point?.at,
      }),
  );
  useEffect(() => {
    const receive = async (e) => {
      if (
        e.source !== frame.current?.contentWindow ||
        e.origin !== location.origin
      )
        return;
      if (!["khp:navigate", "khp:task", "khp:card"].includes(e.data?.type)) return;
      try {
        const res = await fetch(endpoint);
        if (!res.ok) throw Error();
        const next = await res.json();
        if (!frame.current) return;
        update(next);
        if (e.data.type === "khp:card") {
          const { board, card } = e.data;
          if (/^[\w-]+$/.test(card) && next.boards.some(b =>
            b.project === p.id && b.type === "Moodboard" && b.id === board))
            return go("Moodboard", p.id, board, card);
          return say("This board is unavailable.");
        }
        if (e.data.type === "khp:task") {
          const task = next.tasks.find(
            (t) =>
              t.project === p.id &&
              (t.id === e.data.id || t.studioId === e.data.id),
          );
          if (task) return go("Projects", p.id, "Task", task.id);
          return say("Task unavailable.");
        }
        const args = studioRoute(e.data.params);
        if (args[1] === p.id) go(...args);
      } catch {
        say("Could not open this project. Please try again.");
      }
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [frame, go, update, p, id]);
  if (
    page === "Cutroom" &&
    sub &&
    !sub.startsWith("~") &&
    !pick(board.scenes || [], sub)
  )
    return (
      <div className="savedMoment panel box">
        <p>This scene is no longer in the script.</p>
        <Btn onClick={() => go("Cutroom", p.id, tab)}>Open current script</Btn>
      </div>
    );
  return (
    <iframe
      className="khEditor"
      title={page + " · " + board.name}
      ref={frame}
      onLoad={sendThreads}
      src={src}
    />
  );
}
