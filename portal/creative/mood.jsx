import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { BoardWorkspace } from "./mood/components/moodboard";
import { createImageItem, historyReducer } from "./mood/lib/board-model";
import {
  init,
  source,
  saveMediaBatch,
  saveDoc,
  postCardMessage,
  exit,
  showError,
} from "./local";
import "./editor.css";

function Mood({ board, doc, session, files, counts, discussion }) {
  const [marked, setMarked] = useState(counts);
  const [threads, setThreads] = useState(discussion);
  useEffect(() => {
    function refresh(e) {
      if (
        e.origin === location.origin &&
        e.source === window.parent &&
        e.data?.type === "khp:revision" &&
        e.data.counts
      ) {
        setMarked(e.data.counts);
        if (e.data.cardThreads)
          setThreads(old => e.data.threadRev > old.rev
            ? { rev: e.data.threadRev, cards: e.data.cardThreads } : old);
      }
    }
    window.addEventListener("message", refresh);
    return () => window.removeEventListener("message", refresh);
  }, []);
  const [record, setRecord] = useState(() => {
    const images = files.filter((f) => /\.(jpg|jpeg|png|webp)$/i.test(f.name));
    const present = doc?.present ?? {
      items: images.map((f, i) => {
        let key = f.id + ":1";
        return createImageItem(
          "ref-" + f.id,
          {
            name: f.name,
            width: 1200,
            height: 800,
            src: source(key),
            assetVersionId: key,
          },
          {
            x: Math.min(300, Math.max(170, innerWidth / 2 - 370)) + i * 380,
            y: Math.min(265, innerHeight * 0.28),
          },
        );
      }),
      connections: [],
    };
    for (const item of present.items)
      if (item.image?.assetVersionId)
        item.image.src = source(item.image.assetVersionId);
    return { title: board.name, history: { past: [], future: [], present } };
  });
  const current = useRef(record),
    revision = useRef(doc?.revision || 0),
    chain = useRef(Promise.resolve()),
    failure = useRef(null);
  const change = useCallback((next) => {
    current.current = next;
    setRecord(next);
    chain.current = chain.current
      .then(async () => {
        const present = structuredClone(next.history.present);
        for (const item of present.items)
          if (item.image?.assetVersionId) item.image.src = "";
        await saveDoc(
          { present, title: next.title, revision: revision.current + 1 },
          revision.current,
        );
        revision.current++;
        failure.current = null;
      })
      .catch((err) => {
        failure.current = err;
        showError(err);
      });
  }, []);
  const onAction = useCallback(
    (action) => {
      const prev = current.current;
      const history = historyReducer(prev.history, action);
      if (history !== prev.history) change({ ...prev, history });
    },
    [change],
  );
  const upload = useCallback(async (file, signal) => {
    const [key] = await saveMediaBatch([file], signal);
    return { src: source(key), assetVersionId: key };
  }, []);
  // Overlay project replies for display only. Undo and document saves use
  // the original canvas history, so they cannot copy or remove Portal posts.
  const visible = useMemo(() => {
    const { history } = record;
    const items = history.present.items.map(item => {
      const shared = threads.cards[item.id];
      return item.kind === "comment" && Array.isArray(shared)
        ? { ...item, messages: [...item.messages, ...shared].sort((a,b) => a.createdAt - b.createdAt) }
        : item;
    });
    return { ...record, history: { ...history, present: { ...history.present, items } } };
  }, [record, threads]);
  async function postProject(card, text, request) {
    await chain.current;
    if (failure.current) throw failure.current;
    if (!current.current.history.present.items.some(i => i.id === card && i.kind === "comment"))
      throw Error("The comment card is no longer available.");
    const next = await postCardMessage(card, text, threads.cards[card]?.[0]?.id, request);
    setThreads(old => next.rev >= old.rev ? next : old);
  }
  return (
    <BoardWorkspace
      marked={marked}
      document={visible}
      onPostProject={postProject}
      actor={session.actor}
      people={session.directory}
      onAction={onAction}
      onRename={(title) =>
        title !== current.current.title && change({ ...current.current, title })
      }
      onProject={(image, view, target) =>
        chain.current.then(() => {
          if (failure.current) return showError(failure.current);
          window.parent.postMessage(
            { type: "khp:project", image, view, target },
            location.origin,
          );
        })
      }
      onExit={() =>
        chain.current.then(() => {
          if (
            !failure.current ||
            confirm("Changes could not be saved. Leave this board anyway?")
          )
            exit();
        })
      }
      connected
      persistent
      onRetainImage={() => {}}
      uploadImage={upload}
      sourceCard={new URLSearchParams(location.search).get("image")}
      sourceRow={null}
    />
  );
}
init()
  .then((props) =>
    createRoot(document.querySelector("#editor")).render(<Mood {...props} />),
  )
  .catch(showError);
