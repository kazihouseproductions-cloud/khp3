import {
  deliveryId,
  feedbackReplies,
  replyDestination,
  discussionQueue,
} from "./delivery.mjs";
import { readMood, moodAction as projectMoodAction } from "./mood-file.mjs";
import {
  cardPost,
  projectPosts,
  connectThreads,
  prepareMessage,
  canShareDiscussion,
  feedbackDue,
} from "../module-threads.mjs";
// This code runs inside the editor host, in the same scope as the v72 docks.
// Do not expose the source site's account switcher or replace the Portal shell.
const portalProjectId = qParams.get("project"),
  actorId = qParams.get("as");
const portalMood =
  !qParams.has("localModule") &&
  qParams.get("module") === "writer" &&
  qParams.get("portalMood");
const selectedDesk = {
  script: portalMood ? "" : qParams.get("script") || "",
  flow: qParams.get("flow") || "",
};
let portalPosts = [],
  portalJobs = [],
  portalTeams = [];
function syncPortalThreads() {
  if (!qParams.has("localModule") && db?.messages)
    connectThreads(db, portalPosts);
}
window.addEventListener("message", (event) => {
  if (
    event.origin !== location.origin ||
    event.source !== window.parent ||
    qParams.has("localModule") ||
    event.data?.type !== "khp:threads" ||
    event.data.project !== portalProjectId ||
    !Array.isArray(event.data.posts)
  )
    return;
  portalPosts = event.data.posts;
  portalJobs = event.data.jobs || [];
  portalTeams = event.data.teams || [];
  if (qReady) window.dispatchEvent(new Event("assign46"));
  syncPortalThreads();
  if (qReady && $("#replyBox"))
    updateLog(
      $("#replyLog"),
      chatHistory(threadItems(activeThread), false, false),
    );
  if (
    qReady &&
    (qPanel === "Messages" || qPanel === "Task chat") &&
    !document.querySelector("#qbSide :focus")
  )
    qSide();
});
function portalMessageReference(ref) {
  if (!ref || qParams.has("localModule")) return ref;
  return {
    ...ref,
    portalBoard:
      ref.portalBoard ||
      (ref.kind === "writer"
        ? portalMood || selectedDesk.script
        : selectedDesk.flow),
  };
}
async function openPortalCard(id) {
  const source = db.messages.find((m) => m.id === id && !m.direct)?.portalCard;
  if (!source || qParams.has("localModule")) return;
  try {
    await settlePortal();
    tellPortal({ type: "khp:card", board: source.board, card: source.card });
  } catch (error) {
    note(error.message);
  }
}
// Project requests retain the existing same-origin transport. Standalone
// modules exchange their document with the authenticated parent tab instead.
function studioFetch(path, init = {}) {
  if (!qParams.has("localModule")) return fetch(path, init);
  const url = new URL(path, location.origin);
  const api = url.pathname.split("/").at(-1);
  const kind = url.searchParams.get("kind");
  const body =
    init.body instanceof Blob
      ? init.body
      : init.body
        ? JSON.parse(init.body)
        : null;
  return new Promise((resolve, reject) => {
    const { port1, port2 } = new MessageChannel();
    const timer = setTimeout(() => {
      port1.close();
      reject(Error("Reopen this module to reconnect."));
    }, 45000);
    port1.onmessage = ({ data }) => {
      clearTimeout(timer);
      port1.close();
      resolve(Response.json(data.result, { status: data.status }));
    };
    window.parent.postMessage(
      { type: "khp:module", api, kind, body },
      location.origin,
      [port2],
    );
  });
}
function portalApi(path, query = {}) {
  const args = new URLSearchParams(query);
  for (const [key, val] of Object.entries({
    as: actorId,
    project: portalProjectId,
    ...selectedDesk,
  }))
    if (val) args.set(key, val);
  return "/studio-api/" + path + "?" + args;
}
async function portalRequest(path, init = {}) {
  const url = new URL(path, location.origin);
  const q = url.searchParams;
  if (url.pathname === "/api/media") {
    q.set("kind", qRoute);
    if (init.body?.name) q.set("filename", init.body.name);
  }
  const r = await studioFetch(portalApi(url.pathname.slice(5), q), {
    ...init,
    headers: { ...init.headers, "x-portal-studio": "1" },
  });
  if (r.ok && url.pathname === "/api/state" && !init.method) {
    const state = await r.clone().json();
    const info = state.data?.portal;
    if (info) {
      actor = info.actor;
      boss = info.boss;
      supervisor = boss;
      if (!selectedDesk.flow) selectedDesk.flow = info.flow || "";
      if (portalMood) {
        const file = info.boards.find(
          (b) => b.type === "Moodboard" && b.id === portalMood,
        );
        if (!file) throw Error("This board is unavailable.");
        state.data.suite["p/" + portalProjectId].names42.writer = file.name;
        return Response.json(state);
      }
      if (!selectedDesk.script) selectedDesk.script = info.script || "";
    }
  }
  return r;
}
async function portalJSON(url, init) {
  const response = await fetch(url, init);
  const result = await response.json();
  if (!response.ok)
    throw Object.assign(Error(result.error || "Project unavailable."), {
      status: response.status,
    });
  return result;
}
const portalEndpoint = "/api?as=" + encodeURIComponent(actorId);
async function postPortal(snapshot, action, request = crypto.randomUUID()) {
  return portalJSON(portalEndpoint, {
    method: "POST",
    headers: {
      "X-Portal-Action": encodeURIComponent(
        JSON.stringify({ rev: snapshot.contentRev, request }),
      ),
    },
    body: JSON.stringify(action),
  });
}
async function shareProjectCard(card, thread, text, photos) {
  const snapshot = await portalJSON(portalEndpoint, { cache: "no-store" });
  const board = snapshot.boards.find(
    (b) =>
      b.project === portalProjectId &&
      b.type === "Moodboard" &&
      b.id === portalMood,
  );
  if (!board) throw Error("Board unavailable.");
  const action = card
    ? cardPost(
        board,
        card,
        text || "Shared a reference",
        undefined,
        thread.includes(":") ? thread : undefined,
      )
    : {
        op: "post",
        project: board.project,
        text,
        links: [{ kind: "Moodboard", id: board.id }],
      };
  const image = board.images?.find((i) => i.image === card);
  if (image) Object.assign(action.links[0], image);
  const state = photos.length
    ? await (await portalRequest("/api/state")).json()
    : null;
  for (const photo of photos) {
    const file = state.data.resources42[qScope].find(
      (r) => r.url === photo.url,
    );
    if (!file) throw Error("Attachment unavailable.");
    const [id, version] = file.id.split(":");
    action.links.push({ kind: "File", id, version: Number(version) });
  }
  const next = await postPortal(
    snapshot,
    action,
    "board-discussion/" + board.id + "/" + thread,
  );
  portalPosts = projectPosts(next, portalProjectId);
  const fresh = await (await portalRequest("/api/state")).json();
  db = fresh.data;
  rev = fresh.revision;
  syncPortalThreads();
  refreshLive();
}
async function portalModule(scope, kind, body, compact) {
  if (portalMood && kind === "writer" && scope === "p/" + portalProjectId) {
    const record = await portalJSON(
      "/canvas?" + new URLSearchParams({ board: portalMood, as: actorId }),
      { cache: "no-store" },
    );
    const { board, doc } = record;
    if (
      board.id !== portalMood ||
      board.type !== "Moodboard" ||
      board.project !== portalProjectId
    )
      throw Error("This Mood board is unavailable.");
    let resources = db.resources42[scope] || [];
    if (!body)
      return {
        revision: doc?.revision || 0,
        id: board.id,
        data: readMood(record, resources, deskProject()?.divisions || []),
      };
    const snapshot = await portalJSON(portalEndpoint, { cache: "no-store" });
    const p = snapshot.projects.find((p) => p.id === portalProjectId);
    if (p?.moduleRights.writer !== "Edit") throw Error("Edit access required.");
    if (
      body.data?.boardPreviews?.some(
        (c) => c.image && !resources.some((f) => f.url === c.image),
      )
    ) {
      const info = await (await portalRequest("/api/state")).json();
      db.resources42[scope] = resources = info.data.resources42[scope];
    }
    const action = projectMoodAction(record, body, resources);
    await postPortal(snapshot, action);
    return { revision: action.doc.revision, id: board.id };
  }
  const r = await studioFetch(
    portalApi("module", { scope, kind }),
    body
      ? {
          method: "PUT",
          headers: {
            "x-portal-studio": "1",
            "content-type": "application/json",
          },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const result = await r.json();
  if (!r.ok)
    throw Object.assign(Error(result.error || "Cannot open this project."), {
      status: r.status,
    });
  if (result.id)
    selectedDesk[kind === "writer" ? "script" : "flow"] = result.id;
  if (compact && result.data) {
    delete result.data.saved;
    delete result.data.update;
  }
  return result;
}
const portalTarget = () =>
  qRoute === "writer" ? portalMood || selectedDesk.script : selectedDesk.flow;
function portalBoardLink(ref) {
  const params = new URLSearchParams();
  for (const key of ["board", "folder", "boardMode"])
    if (ref[key]) params.set(key, ref[key]);
  return (
    "/#/Moodboard/" +
    encodeURIComponent(portalProjectId) +
    "/" +
    encodeURIComponent(portalMood) +
    "/" +
    encodeURIComponent(ref.card || "") +
    (params.size ? "?" + params : "")
  );
}
function portalUrl(scope, kind, source = "") {
  return (
    "/open-studio?" +
    new URLSearchParams({
      project: scope.slice(2),
      module: kind,
      source,
      ...selectedDesk,
    })
  );
}
function tellPortal(payload) {
  window.parent.postMessage(payload, location.origin);
}
const portalShares = discussionQueue((count) => {
  const retry = document.getElementById("retryShares");
  if (retry) {
    retry.style.display = count ? "inline-flex" : "none";
    retry.textContent = "Retry sharing (" + count + ")";
    retry.title = "These comments have not reached Messages.";
  }
  if (count)
    note("Could not share with Messages. Retry sharing from the toolbar.");
});
window.addEventListener("beforeunload", (event) => {
  if (portalShares.pending()) {
    event.preventDefault();
    event.returnValue = "";
  }
});
async function settlePortal() {
  await portalShares.settle();
  if (
    portalShares.pending() &&
    !confirm("Some comments have not reached Messages. Leave without retrying?")
  )
    throw Error("Retry sharing before leaving.");
  const q = window.qStudio;
  if (!q) return;
  if ((await q.flushStory?.()) === false)
    throw Error("Finish saving the storyboard first.");
  await q.flush?.();
  await q.waitForDocument?.();
  await q.awaitStory?.();
}
async function leaveStudio(params) {
  try {
    await settlePortal();
    tellPortal(params ? { type: "khp:navigate", params } : "khp:close");
  } catch (err) {
    note(err.message);
  }
}
async function portalCopy(title, kind, update, empty = false) {
  const q = window.qStudio;
  await settlePortal();
  const data = empty
    ? null
    : kind === "writer" && update
      ? { ...update, items: [] }
      : structuredClone(q.data);
  const r = await studioFetch(portalApi("copy", { kind }), {
    method: "POST",
    headers: { "content-type": "application/json", "x-portal-studio": "1" },
    body: JSON.stringify({ title, data }),
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error || "Couldn't create the copy.");
  await leaveStudio({
    ...selectedDesk,
    [kind === "writer" ? "script" : "flow"]: result.id,
    module: kind,
    project: portalProjectId,
  });
}
function currentPortalOrigin() {
  const q = window.qStudio;
  if (!q) return;
  if (qRoute === "writer") {
    const scene = q.currentScene || q.anchor;
    if (!scene) return;
    return (q.inventory || q.data?.items || []).find(
      (i) => i.id === "scene/" + scene,
    );
  }
  if (q.insertPortalArt) {
    const { shot, panel } = q.storyFocus || {},
      s = q.story().shots.find((i) => i.id === shot);
    if (!s || !panel) return;
    return {
      id: panel,
      shot,
      panel,
      name:
        s.name + " · Panel " + (s.panels.findIndex((p) => p.id === panel) + 1),
      mode: "storyboard",
      category: "Storyboard",
      shared36: true,
    };
  }
  return q.data && qNow();
}
function portalControls(q) {
  const docKey = (kind, id) => [actorId, q.scope, kind, id || "new"].join("/");
  q.documentKey = docKey(qRoute, portalTarget());
  if (!qParams.has("localModule")) {
    const retry = document.createElement("button");
    retry.id = "retryShares";
    retry.className = "tab";
    retry.style.display = "none";
    retry.onclick = async () => {
      retry.disabled = true;
      try {
        await portalShares.retry();
      } finally {
        retry.disabled = false;
      }
    };
    document.querySelector("#qbSave").after(retry);
    q.teamInbox = () => portalTeams;
    const localJobs = q.boardJobs,
      job = q.job,
      show = q.showJob;
    q.boardJobs = (dept, studio = false) =>
      portalJobs.length
        ? portalJobs.filter((j) =>
            dept ? j.departments.includes(dept) : studio || j.mine,
          )
        : localJobs(dept, studio);
    q.job = (id) =>
      portalJobs.find((j) => j.id === id || j.job === id) || job(id);
    q.showJob = async (id) => {
      const task = portalJobs.find((j) => j.id === id || j.job === id);
      if (!task) return show(id);
      try {
        await settlePortal();
        tellPortal({ type: "khp:task", id: task.id });
      } catch (error) {
        note(error.message);
      }
    };
  }
  if (portalMood) {
    q.portalMood = portalMood;
    q.boardSharing = new Set();
    q.openProjectCard = async (target, image, view) => {
      try {
        await settlePortal();
        tellPortal({
          type: "khp:project",
          target,
          image,
          view,
          board: portalMood,
        });
      } catch (error) {
        note(error.message);
      }
    };
    document.querySelector(".qbTop strong").textContent = "Mood board";
    document.title = q.title + " · Mood board";
  }
  const scripts = () => db.portal.boards.filter((b) => b.type === "Cutroom");
  const scriptId = (file) =>
    scripts().find((b) => "device-" + docKey("writer", b.id) === file)?.id;
  q.scripts = () =>
    scripts().map((b) => ({
      id: "device-" + docKey("writer", b.id),
      title: b.name,
      updatedAt: new Date(b.updated || Date.now()).toISOString(),
      role: db.tasks[0].title,
    }));
  q.openScript = (file) => {
    const script = scriptId(file);
    if (!script) throw Error("This screenplay is unavailable in this project.");
    return leaveStudio({
      ...selectedDesk,
      project: portalProjectId,
      module: "writer",
      script,
    });
  };
  q.loadScript = async (file) => {
    const script = scriptId(file);
    if (!script) throw Error("Choose a screenplay in this project.");
    const path = new URL(
      portalApi("module", { scope: q.scope, kind: "writer" }),
      location.origin,
    );
    path.searchParams.set("script", script);
    const r = await studioFetch(path, { cache: "no-store" });
    if (!r.ok) throw Error("This screenplay is unavailable.");
    return (await r.json()).data?.update;
  };
  const top = document.querySelector(".qbTop");
  const add = (label, title, run, cls = "") => {
    const b = document.createElement("button");
    b.className = "tab " + cls;
    b.type = "button";
    b.textContent = label;
    b.title = title;
    b.setAttribute("aria-label", title);
    b.onclick = run;
    top.append(b);
    return b;
  };
  const menu = document.createElement("select");
  menu.setAttribute("aria-label", "Switch creative tool");
  const opt = (key, label) => menu.append(new Option(label, key));
  opt("", "Switch tool");
  for (const type of ["Cutroom", "SceneFlow"]) {
    const boards = db.portal.boards.filter((b) => b.type === type);
    if (!boards.length) opt(type, type + " · New");
    else for (const b of boards) opt(type + "/" + b.id, type + " · " + b.name);
  }
  opt("storyboard", "Storyboard");
  opt("animatic", "Animatic");
  menu.onchange = () => {
    const [key, id] = menu.value.split("/");
    menu.value = "";
    if (!key) return;
    const params = {
      ...selectedDesk,
      project: portalProjectId,
      module: key === "Cutroom" ? "writer" : "flow",
    };
    if (id) params[key === "Cutroom" ? "script" : "flow"] = id;
    if (key === "storyboard" || key === "animatic") params.mode = key;
    leaveStudio(params);
  };
  top.insertBefore(
    menu,
    top.querySelector("span:not(.qbIcon)") || top.firstChild,
  );
  q.home = () => leaveStudio();
  q.link = () =>
    location.origin +
    (qRoute === "writer"
      ? portalUrl(
          q.scope,
          "writer",
          q.currentScene ? "scene/" + q.currentScene : q.source || "",
        )
      : q.insertPortalArt
        ? reelUrl36(q.scope, q.storyFocus?.shot, q.storyFocus?.panel)
        : qNow()
          ? qLink(qNow())
          : portalUrl(q.scope, "flow"));
  if (portalMood)
    q.link = () =>
      location.origin +
      "/#/Moodboard/" +
      encodeURIComponent(portalProjectId) +
      "/" +
      encodeURIComponent(portalMood);
  q.openStory = (shot = "", panel = "", mode = "storyboard") =>
    leaveStudio({
      ...selectedDesk,
      project: portalProjectId,
      module: "flow",
      mode,
      shot,
      panel,
    });
  const projectButton = async (view) => {
    try {
      await settlePortal();
      if (!portalTarget()) {
        const r = await studioFetch(portalApi("ensure", { kind: qRoute }), {
          method: "POST",
          headers: { "x-portal-studio": "1" },
          body: "{}",
        });
        if (!r.ok) throw Error("Save this project before linking.");
        selectedDesk[qRoute === "writer" ? "script" : "flow"] = (
          await r.json()
        ).id;
      }
      tellPortal({
        type: "khp:project",
        view,
        clip: q.clip,
        anchor: q.currentScene || q.anchor,
        at: q.time,
        board: portalTarget(),
        story: !!q.insertPortalArt,
      });
    } catch (e) {
      note(e.message);
    }
  };
  if (!qParams.has("localModule")) {
    add(
      "From project",
      "From project",
      () => projectButton("From project"),
      "portalInsert",
    );
    add("Links", "Project links", () => projectButton("Links"), "portalLinks");
  } else {
    const home = document.querySelector(".portalHome");
    if (home) home.title = "Back to Modules";
    q.link = () =>
      location.origin + "/#/Module/" + encodeURIComponent(portalProjectId);
  }
  add(
    "×",
    "Close " +
      (portalMood
        ? "Mood board"
        : qRoute === "writer"
          ? "script"
          : q.storyMode
            ? "storyboard"
            : "board"),
    q.home,
    "portalClose",
  );
  window.addEventListener("message", async (e) => {
    if (
      e.origin !== location.origin ||
      e.source !== window.parent ||
      e.data?.type !== "khp:insert" ||
      e.data.board !== portalTarget()
    )
      return;
    try {
      if (portalMood && e.data.target) {
        await q.insertBoardCard(null, e.data);
        return;
      }
      const req = await portalRequest("/api/state");
      const value = await req.json();
      const f = value.data.resources42[qScope].find(
        (f) => f.id === e.data.file + ":" + e.data.version,
      );
      if (!f) throw Error("File version unavailable in this project.");
      if (portalMood) {
        db.resources42[qScope] = value.data.resources42[qScope];
        await q.insertBoardCard(f);
        note("Added to Mood board");
      } else if (qRoute === "writer") {
        await q.insertSceneArt(f, e.data.scene);
        note("Added to scene artwork");
      } else if (q.insertPortalArt && f.type.startsWith("image/"))
        await q.insertPortalArt(f);
      else await q.insertPortalFile(f, e.data.clip);
    } catch (err) {
      note(err.message);
    }
  });
  document.addEventListener(
    "click",
    (e) => {
      const a = e.target.closest("a[href]");
      if (!a || a.origin !== location.origin) return;
      const x = new URL(a.href);
      if (x.pathname === "/open-studio") {
        e.preventDefault();
        e.stopPropagation();
        leaveStudio(Object.fromEntries(x.searchParams));
      } else if (
        x.pathname === "/" &&
        (x.searchParams.has("hub") || x.searchParams.has("task"))
      ) {
        e.preventDefault();
        e.stopPropagation();
        const id = x.searchParams.get("task");
        if (id) tellPortal({ type: "khp:task", id });
        else q.home();
      }
    },
    true,
  );
}
