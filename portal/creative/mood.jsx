import "./redirect.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { BoardWorkspace } from "./mood/components/moodboard";
import { historyReducer } from "./mood/lib/board-model";
import {
  init,
  source,
  saveMediaBatch,
  saveDoc,
  postCardMessage,
  exit,
  showError,
} from "./local";
import { canvasSnapshot } from "../canvas-model.mjs";
import "./editor.css";
import "./canvas.css";

// The native editor is only mounted for an authorized Canvas. Older /editor
// bookmarks continue through redirect.js and the Portal route resolver.
function Canvas({ board, doc, session, counts, discussion, tasks, access }) {
  const [live, setLive] = useState({
    counts,
    tasks,
    access,
    rev: discussion.rev,
    cards: discussion.cards,
  });
  const [record, setRecord] = useState(() => {
    const present = structuredClone(doc.present);
    for (const item of present.items)
      if (item.image?.assetVersionId)
        item.image.src = source(item.image.assetVersionId);
    return { title: doc.title, history: { past: [], future: [], present } };
  });
  const [status, setStatus] = useState("Saved");
  const readOnly = live.access !== "Edit";
  const current = useRef(record),
    revision = useRef(doc.revision),
    queue = useRef(Promise.resolve()),
    pending = useRef(null),
    failure = useRef(null),
    timer = useRef(null),
    saving = useRef(0);
  const tell = (type, params = {}) =>
    parent.postMessage({ type, board: board.id, ...params }, location.origin);
  useEffect(() => {
    function refresh(event) {
      const m = event.data;
      if (
        event.origin !== location.origin ||
        event.source !== window.parent ||
        m?.type !== "khp:revision" ||
        m.board !== board.id
      )
        return;
      setLive((old) =>
        m.threadRev < old.rev
          ? old
          : {
              counts: m.counts,
              tasks: m.tasks,
              rev: m.threadRev,
              cards: m.cardThreads,
              access: m.access,
            },
      );
    }
    function guard(e) {
      if (pending.current || saving.current || failure.current) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    window.addEventListener("message", refresh);
    window.addEventListener("beforeunload", guard);
    tell("khp:canvasReady");
    return () => {
      window.removeEventListener("message", refresh);
      window.removeEventListener("beforeunload", guard);
      clearTimeout(timer.current);
    };
  }, [board.id]);
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const record = pending.current;
    if (!record) return queue.current;
    pending.current = null;
    saving.current++;
    queue.current = queue.current.then(async () => {
      try {
        await saveDoc(
          canvasSnapshot(record, revision.current),
          revision.current,
        );
        revision.current++;
        failure.current = null;
        if (!pending.current && saving.current === 1) setStatus("Saved");
      } catch (e) {
        failure.current = e;
        setStatus("Save failed");
      } finally {
        saving.current--;
      }
    });
    return queue.current;
  }, []);
  const change = useCallback(
    (next) => {
      if (readOnly) return;
      current.current = next;
      pending.current = next;
      setRecord(next);
      setStatus("Saving…");
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, 350);
    },
    [readOnly, flush],
  );
  const onAction = useCallback(
    (action) => {
      if (readOnly) return;
      const prev = current.current;
      const history = historyReducer(prev.history, action);
      if (history !== prev.history) change({ ...prev, history });
    },
    [change, readOnly],
  );
  useEffect(() => {
    function onHidden() {
      if (document.hidden) void flush();
    }
    document.addEventListener("visibilitychange", onHidden);
    return () => document.removeEventListener("visibilitychange", onHidden);
  }, [flush]);
  const upload = useCallback(
    async (file, signal) => {
      if (readOnly) throw Error("This canvas is view only.");
      await flush();
      if (failure.current) throw failure.current;
      const [key] = await saveMediaBatch([file], signal);
      return { src: source(key), assetVersionId: key };
    },
    [readOnly, flush],
  );

  // Portal posts and task status never enter the canvas undo stack or saves.
  const visible = useMemo(() => {
    const { history } = record;
    const items = history.present.items.map((item) => {
      if (item.projectRef?.kind === "Task") {
        const task = live.tasks[item.id];
        return { ...item, title: task ? task.title : "Task unavailable" };
      }
      const shared = live.cards[item.id];
      if (item.kind !== "comment" || !Array.isArray(shared)) return item;
      return {
        ...item,
        messages: [...item.messages, ...shared].sort(
          (a, b) => a.createdAt - b.createdAt,
        ),
      };
    });
    return {
      ...record,
      history: { ...history, present: { ...history.present, items } },
    };
  }, [record, live]);
  async function postProject(card, text, request) {
    if (readOnly) throw Error("This canvas is view only.");
    await flush();
    if (failure.current) throw failure.current;
    if (
      !current.current.history.present.items.some(
        (i) => i.id === card && i.kind === "comment",
      )
    )
      throw Error("This comment card is no longer available.");
    const next = await postCardMessage(
      card,
      text,
      live.cards[card]?.[0]?.id,
      request,
    );
    setLive((old) => (next.rev >= old.rev ? { ...old, ...next } : old));
  }
  async function leave(action) {
    await flush();
    if (!failure.current) action();
    else if (
      action === exit &&
      confirm("Changes could not be saved. Leave this canvas anyway?")
    )
      exit();
  }
  return (
    <>
      <BoardWorkspace
        tasks={live.tasks}
        marked={live.counts}
        document={visible}
        onPostProject={postProject}
        actor={session.actor}
        people={session.directory}
        onAction={onAction}
        readOnly={readOnly}
        onRename={(title) =>
          title !== current.current.title &&
          change({ ...current.current, title })
        }
        onProject={(image, view, target) =>
          leave(() => tell("khp:project", { image, view, target }))
        }
        onMessages={() => leave(() => tell("khp:canvasMessages"))}
        onExit={() => leave(exit)}
        connected
        persistent
        onRetainImage={() => {}}
        uploadImage={upload}
        sourceCard={new URLSearchParams(location.search).get("image")}
        sourceRow={null}
      />
      <div className="canvasSave" role="status">
        {readOnly ? "View only" : status}
        {failure.current && (
          <>
            <span>{failure.current.message}</span>
            <button
              type="button"
              onClick={() => {
                pending.current = current.current;
                setStatus("Saving…");
                void flush();
              }}
            >
              Retry
            </button>
          </>
        )}
      </div>
    </>
  );
}
if (new URLSearchParams(location.search).get("canvasEditor") === "1") {
  document.title = "Canvas";
  init()
    .then((props) =>
      createRoot(document.getElementById("editor")).render(
        <Canvas {...props} />,
      ),
    )
    .catch(showError);
}
