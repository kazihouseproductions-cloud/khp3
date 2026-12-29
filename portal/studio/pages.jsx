import React, { useEffect, useState } from "react";
import { use, Btn, id, pick, endpoint } from "../shared";
import { visibleStoryboard } from "../production.mjs";
export { visibleStoryboard };
import { studioParams, studioRoute } from "./routes.mjs";
import { moodParams } from "./mood-file.mjs";
import { day } from "../seed.mjs";
import { projectPosts, visibleJobs, teamInbox } from "../module-threads.mjs";
import "./pages.css";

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
  const { page, sub, anchor, go, update, say, p, tab, d, open } = use();
  function sendThreads() {
    frame.current?.contentWindow?.postMessage(
      {
        type: "khp:threads",
        project: p.id,
        posts: projectPosts(d, p.id),
        jobs: visibleJobs(d, day()),
        teams: teamInbox(d),
      },
      location.origin,
    );
  }
  useEffect(sendThreads, [d.posts, d.tasks, d.teams, p.id]);
  const [src] = useState(
    () =>
      "/studio?" +
      (board.type === "Moodboard"
        ? moodParams(board, id, sub)
        : studioParams({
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
          })),
  );
  useEffect(() => {
    const receive = async (e) => {
      if (
        e.source !== frame.current?.contentWindow ||
        e.origin !== location.origin
      )
        return;
      if (e.data?.type === "khp:inbox") {
        let conversation = p.id;
        if (e.data.person) {
          const matches = d.contacts.filter(
            (k) => k !== id && d.people[k]?.name === e.data.person,
          );
          if (matches.length !== 1)
            return say("This private conversation is unavailable.");
          conversation = "dm:" + [id, matches[0]].sort().join(":");
        }
        return open("Messages", { project: p.id, conversation });
      }
      if (!["khp:navigate", "khp:task", "khp:card"].includes(e.data?.type))
        return;
      try {
        const res = await fetch(endpoint);
        if (!res.ok) throw Error();
        const next = await res.json();
        if (!frame.current) return;
        update(next);
        if (e.data.type === "khp:card") {
          const { board, card } = e.data;
          if (
            /^[\w-]+$/.test(card) &&
            next.boards.some(
              (b) =>
                b.project === p.id && b.type === "Moodboard" && b.id === board,
            )
          )
            return go("Moodboard", p.id, board, card);
          return say("This board is unavailable.");
        }
        if (e.data.type === "khp:task") {
          const task = next.tasks.find(
            (t) =>
              t.id === e.data.id ||
              (t.project === p.id && t.studioId === e.data.id),
          );
          if (task) return go("Projects", task.project, "Task", task.id);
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
    board.type === "Moodboard" &&
    !["Edit", "View"].includes(p.moduleRights.writer)
  )
    return <p role="alert">You don’t have access to this Mood board.</p>;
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
      title={(page === "Moodboard" ? "Mood board" : page) + " · " + board.name}
      ref={frame}
      onLoad={sendThreads}
      src={src}
    />
  );
}
