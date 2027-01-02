import React, { useEffect, useState } from "react";
import { use, Btn, id, pick, endpoint } from "../shared";
import { visibleStoryboard } from "../production.mjs";
export { visibleStoryboard };
import { studioParams, studioRoute } from "./routes.mjs";
import { imagePolicy, reference, source } from "../ai-model.mjs";
import { groupDocument } from "../module-groups.mjs";
import { moodParams } from "./mood-file.mjs";
import { day } from "../business-date.mjs";
import {
  projectPosts,
  visibleJobs,
  cardMessageRoute,
} from "../module-threads.mjs";
import {
  draftTaskFields,
  messageTaskDraft,
  projectMessageWork,
} from "../message-task.mjs";
import { studioTeams } from "./team-routes.mjs";
import "./pages.css";

export function storyPage(
  d,
  project,
  mode = "storyboard",
  shot = "",
  panel = "",
  documentId = "",
) {
  const record = d.storyboards?.find((b) => b.project === project);
  const flow = d.boards.find(
    (b) => b.type === "SceneFlow" && b.project === project,
  );
  return studioRoute({
    project,
    module: "flow",
    flow: documentId || record?.flow || flow?.id || "studio",
    ...(record?.script ? { script: record.script } : {}),
    mode,
    shot,
    panel,
  });
}
export function StudioFrame({ frame, board, point }) {
  const { page, sub, anchor, go, update, say, p, tab, d, open, desk, assistant } = use();
  function sendThreads() {
    frame.current?.contentWindow?.postMessage(
      {
        type: "khp:threads",
        ai: {
          ask: !!source(d, p.id, reference("board", board)),
          image: imagePolicy(d, p.id, board.id),
        },
        project: p.id,
        posts: projectPosts(d, p.id),
        messageWork: projectMessageWork(d, desk.local, p.id),
        jobs: visibleJobs(d, day()),
        teams: studioTeams(d, p.id),
      },
      location.origin,
    );
  }
  useEffect(sendThreads, [
    d.ai, board,
    d.posts,
    d.tasks,
    d.teams,
    d.projects,
    p.id,
    desk.local.drafts,
  ]);
  const [src] = useState(() => {
    const query = board.type === "Moodboard"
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
          });
    if (groupDocument(d, board)) query.set("moduleGroup", board.type);
    return "/studio?" + query;
  });
  useEffect(() => {
    const receive = async (e) => {
      if (
        e.source !== frame.current?.contentWindow ||
        e.origin !== location.origin
      )
        return;
      if (e.data?.type === "khp:ask") {
        if (e.data.project !== p.id || e.data.board !== board.id) return;
        const base = reference("board", board);
        const selected = e.data.card
          ? { ...base, kind: "card", card: e.data.card }
          : e.data.clip ? { ...base, kind: "shot", clip: e.data.clip } : base;
        assistant.current?.show({
          selection: source(d, p.id, selected) ? selected : base,
        });
        return;
      }
      if (e.data?.type === "khp:inbox") {
        let conversation = p.id;
        if (e.data.team) {
          if (!d.teams.some((t) => t.id === e.data.team))
            return say("Team unavailable.");
          conversation = "team:" + e.data.team;
        } else if (e.data.person) {
          const matches = d.contacts.filter(
            (k) => k !== id && d.people[k]?.name === e.data.person,
          );
          if (matches.length !== 1)
            return say("This private conversation is unavailable.");
          conversation = "dm:" + [id, matches[0]].sort().join(":");
        }
        return open("Messages", { project: p.id, conversation });
      }
      if (
        ![
          "khp:navigate",
          "khp:task",
          "khp:card",
          "khp:messageTask",
          "khp:messageWork",
        ].includes(e.data?.type)
      )
        return;
      try {
        const res = await fetch(endpoint);
        if (!res.ok) throw Error();
        const next = await res.json();
        if (!frame.current) return;
        update(next);
        if (e.data.type === "khp:messageWork") {
          const { project, post, id } = e.data;
          const work =
            project === p.id &&
            projectMessageWork(next, desk.local, project).find(
              (x) => x.id === id && x.post === post,
            );
          if (!work) return say("This task is no longer available.");
          if (!work.draft) return go("Projects", project, "Task", work.id);
          return open(
            "New task",
            draftTaskFields(next, desk.local, desk.local.drafts[work.id]),
          );
        }
        if (e.data.type === "khp:messageTask") {
          const { project, post, text, request } = e.data;
          if (!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(request || ""))
            return say("Reopen Messages to create this task.");
          const changes =
            project === p.id &&
            next.posts.some((m) => m.project === project && m.id === post) &&
            messageTaskDraft(next, post, text, request);
          if (!changes) return say("This message is unavailable.");
          if (await desk.batch(changes, "task from message"))
            say("Added to unassigned work");
          return;
        }
        if (e.data.type === "khp:card") {
          const { board, card } = e.data;
          if (
            /^[\w-]+$/.test(card) &&
            next.boards.some(
              (b) =>
                b.project === p.id && b.type === "Moodboard" && b.id === board,
            )
          )
            return go(
              ...cardMessageRoute(p.id, { ...e.data.selection, board, card }),
            );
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
  }, [frame, go, update, p, id, d, desk, say, open]);
  if (p.moduleRights[board.type==="SceneFlow"?"flow":"writer"]==="Off") {
    return <p role="status">Module inactive. Your saved work is preserved.</p>;
  }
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
