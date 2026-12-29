import { createRoot } from "react-dom/client";
import Workspace from "./scene/editor/workspace/Workspace";
import { emptyProject } from "./scene/editor/project/types";
import { init, exit, initialScene, showError } from "./local";
import "./editor.css";

async function run() {
  const { board, doc, session, files } = await init();
  if (!doc) {
    const p = emptyProject();
    p.title = board.name;
    const f = files.find((f) => f.versions[0].src === "spin.mp4");
    if (f) {
      const actor =
        session.directory.find((x) => x.id === "si") || session.actor;
      const v = {
        id: "v1",
        mediaId: f.id + ":1",
        filename: f.name,
        width: 720,
        height: 480,
        duration: 3,
        stage: "Animatics",
        thumbnail: "/cover.jpg",
        author: actor.name,
        authorId: actor.id,
        created: Date.now(),
      };
      p.clips = [
        {
          id: "clip1",
          name: "01_010",
          layerId: "parent",
          parentId: null,
          start: 0,
          length: 3,
          offset: 0,
          versions: [v],
          active: v.id,
          edited: v.created,
          editor: v.author,
          editorId: v.authorId,
        },
      ];
      p.shots["01_010"] = {};
    }
    initialScene({
      revision: 0,
      project: p,
      checkpoints: [],
      aliasSeed: board.id,
    });
  }
  createRoot(document.querySelector("#editor")).render(
    <Workspace
      projectId={board.id}
      session={session}
      connection={undefined}
      feedbackId={new URLSearchParams(location.search).get("feedback")}
      replyThread={null}
      onFiles={exit}
    />,
  );
}
run().catch(showError);
