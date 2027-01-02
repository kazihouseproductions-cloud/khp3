import { syncCoverage } from "./coverage.mjs";
import { transfer } from "../transfers.mjs";
import { isCanvas } from "../canvas-model.mjs";
import { groupViews, groupQuery } from "../module-groups.mjs";
import { groupStory } from "./group-story.mjs";
import {aiRequest} from "../ai-client.mjs";
import {savedInputs} from "./ai-image.mjs";
import {retryJournal} from "./browser-retry.mjs";
import {frontendView,supplementDesk,rememberPlans,rememberItem} from "../frontend-projection.mjs";
import {
  isTeamRoute,
  studioTeams,
  splitRoutes,
  teamPost,
} from "./team-routes.mjs";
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
const moduleGroup = qParams.get("moduleGroup");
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
  portalMessageWork = [],
  portalTeams = [];
// Transient links are specific to this Portal viewer. They never enter db.
const workByMessage = new Map();
function portalPostId(message) {
  if (!message || message.direct || qParams.has("localModule")) return;
  if (message.portalPostId && db.messages.includes(message))
    return message.portalPostId;
  for (const [post, row] of connectThreads(db, portalPosts))
    if (row === message || row.id === message.id) return post;
}

// This private projection is kept outside db, which is saved as a shared desk.
function portalTeamRows() {
  return portalTeams
    .filter((t) => t.eligible)
    .flatMap((t) => t.posts.filter((p) => p.project === portalProjectId));
}
function portalTeamRoot(thread) {
  return portalTeamRows().find(
    (m) =>
      !m.parent &&
      m.sourceDiscussion === thread &&
      m.portalBoard === portalTarget(),
  );
}
function portalTeamLog(receive, key) {
  return portalTeamRows().filter(
    (m) =>
      (receive.includes(m.channel) ||
        (key &&
          m.sourceDiscussion &&
          m.sourceDiscussion === qParams.get("discussion"))) &&
      (!key ||
        !m.sourceDiscussion ||
        (m.portalBoard === portalTarget() &&
          (m.card
            ? key === "boardCard/" + m.card || key.endsWith("/" + m.card)
            : !m.itemKey ||
              m.itemKey ===
                JSON.stringify([qScope, qRoute, portalTarget(), key]) ||
              m.itemKey === JSON.stringify([qScope, key])))),
  );
}
function portalTaskHistory(task) {
  const projectRows = taskMessages(task.id).filter(
    (m) => deskAllowed(m) && humanMessage(m) && !m.reply,
  );
  const history = chatHistory(projectRows, false, true);
  if (qParams.has("localModule")) return history;
  const teamRows = portalTeams
    .filter((t) => t.eligible)
    .map((t) => {
      const rows = portalTeamLog([t.channel]).filter(
        (m) =>
          task.receiveChannels?.includes(t.channel) ||
          m.tasks?.includes(task.id),
      );
      return rows.length ? portalTeamHistory(t, rows) : "";
    });
  return history + teamRows.join("");
}
function portalTeamHistory(team, rows = portalTeamLog([team.channel])) {
  return (
    btn(
      "Open " + E(team.name) + " in Messages to reply",
      "qsOpenTeam:" + encodeURIComponent(team.id),
      "tab",
    ) +
    rows
      .map(
        (m) =>
          "<article><b>" +
          (m.parent ? "↳ " : "") +
          E(m.by) +
          "</b><p>" +
          E(m.text) +
          "</p></article>",
      )
      .join("")
  );
}
function syncPortalThreads() {
  if (qParams.has("localModule") || !db?.messages) return;
  const rows = connectThreads(db, portalPosts);
  workByMessage.clear();
  for (const work of portalMessageWork) {
    const message = rows.get(work.post);
    if (!message || message.direct) continue;
    if (!workByMessage.has(message.id)) workByMessage.set(message.id, []);
    workByMessage.get(message.id).push(work);
  }
}
function portalWorkButtons(messageId) {
  return (workByMessage.get(messageId) || [])
    .map(
      (work) =>
        '<button class="taskRef" type="button" data-portal-work="' +
        E(work.id) +
        '">' +
        I("tasks") +
        E(
          work.draft
            ? "Unassigned · " + work.title
            : "Task · " + work.title + " · " + work.phase,
        ) +
        "</button>",
    )
    .join("");
}
function portalWorkLinks(message) {
  if (qParams.has("localModule") || message.direct) return "";
  return "<span data-portal-links>" + portalWorkButtons(message.id) + "</span>";
}
document.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-portal-work]");
  if (!button || qParams.has("localModule")) return;
  const message = button.closest("[data-message]")?.dataset.message;
  const work = workByMessage
    .get(message)
    ?.find((x) => x.id === button.dataset.portalWork);
  if (!work) return note("This task is no longer available.");
  try {
    await settlePortal();
    tellPortal({
      type: "khp:messageWork",
      project: portalProjectId,
      post: work.post,
      id: work.id,
    });
  } catch (error) {
    note(error.message);
  }
});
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
  portalAssistant = event.data.ai || {};
  refreshAssistant();
  portalPosts = event.data.posts;
  portalMessageWork = Array.isArray(event.data.messageWork)
    ? event.data.messageWork
    : [];
  portalJobs = event.data.jobs || [];
  portalTeams = event.data.teams || [];
  if (qReady) window.dispatchEvent(new Event("assign46"));
  syncPortalThreads();
  if (qReady && $("#replyBox"))
    updateLog(
      $("#replyLog"),
      chatHistory(threadItems(activeThread), false, false),
    );
  if (qReady && (qPanel === "Messages" || qPanel === "Task chat")) {
    if (!document.querySelector("#qbSide :focus")) qSide();
    else {
      // Keep the focused composer and any unfinished text intact.
      for (const slot of document.querySelectorAll(
        "#qbSide [data-portal-links]",
      ))
        slot.innerHTML = portalWorkButtons(
          slot.closest("[data-message]").dataset.message,
        );
    }
  }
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
    tellPortal({
      type: "khp:card",
      board: source.board,
      card: source.card,
      selection: source,
    });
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
let standardSnapshot;
async function portalRequest(path, init = {}) {
  const url = new URL(path, location.origin);
  const q = url.searchParams;
  if (url.pathname === "/api/media") {
    q.set("kind", qRoute);
    if (init.body?.name) q.set("filename", init.body.name);
  }
  const local=qParams.has("localModule");
  const write=init.method && init.method!=="GET";
  const stateRequest=url.pathname==="/api/state";
  const messageRequest=url.pathname==="/api/message";
  const standard=!local && standardSnapshot && !db?.portal?.browserDemo;
  let saved;
  if(standard && write && (stateRequest || messageRequest)){
    const body=JSON.parse(init.body);
    if(messageRequest && body.channel==="Item only"){
      const record=rememberItem(db,standardSnapshot.user,body);
      const data=structuredClone(db);
      if(!data.messages.some(m=>m.id===record.id))data.messages.push(record);
      return Response.json({data,revision:rev});
    }
    if(stateRequest){
      saved=body.data;
      saved.messages=saved.messages.filter(m=>m.channel!=="Item only");
      init={...init,body:JSON.stringify(body)};
    }
  }
  const transport = !local && !db?.portal?.browserDemo &&
    url.pathname === "/api/media" && write && init.body?.size ? transfer : studioFetch;
  const r = await transport(portalApi(url.pathname.slice(5), q), {
    ...init,
    headers: { ...init.headers, "x-portal-studio": "1" },
  });
  if (saved && r.ok) {
    try {rememberPlans(saved,standardSnapshot.user,standardSnapshot)}
    catch {note("Task saved. This browser could not retain the extended plan.")}
  }
  // Standalone modules also need the signed-in viewer for position and role checks.
  if (r.ok && (stateRequest && !write || messageRequest)) {
    const packed=r.headers.get("content-type")?.includes("application/octet-stream");
    const state = packed ? await new Response(r.clone().body.pipeThrough(new DecompressionStream("gzip"))).json() : await r.clone().json();
    const info = state.data?.portal;
    if (info) {
      if(!local && !info.browserDemo) {
        if(!standardSnapshot || stateRequest && state.revision!==rev)
          standardSnapshot=frontendView(await portalJSON(portalEndpoint,{cache:"no-store"}));
        supplementDesk(state.data,standardSnapshot);
      }
      actor = info.actor;
      boss = info.boss;
      supervisor = boss;
      if (local) return r;
      if (!moduleGroup && !selectedDesk.flow) selectedDesk.flow = info.flow || "";
      if (portalMood) {
        const file = info.boards.find(
          (b) => b.type === "Moodboard" && b.id === portalMood,
        );
        if (!file) throw Error("This board is unavailable.");
        state.data.suite["p/" + portalProjectId].names42.writer = file.name;
        return Response.json(state);
      }
      if (!moduleGroup && !selectedDesk.script) selectedDesk.script = info.script || "";
      if(!info.browserDemo)return Response.json(state);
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
async function postCardRoutes(snapshot, action, request, routes) {
  if (!routes) return postPortal(snapshot, action, request);
  const { recipients, topics } = splitRoutes(
    routes,
    studioTeams(snapshot, portalProjectId),
  );
  for (const t of recipients) {
    snapshot = await postPortal(
      snapshot,
      {
        ...action,
        project: "team:" + t.id,
        folder: portalProjectId,
      },
      request + "/team/" + t.id,
    );
    portalTeams = studioTeams(snapshot, portalProjectId);
  }
  if (topics.length)
    snapshot = await postPortal(
      snapshot,
      { ...action, studioTopics: topics },
      request,
    );
  return snapshot;
}

// A selected team receives its own Portal room post. Plain channel names
// remain project topics. A team-only send must never fall through to project.
async function sendPortalTeams(message) {
  if (message.direct || qParams.has("localModule")) return message;
  const names = message.postChannels || [message.channel];
  if (!names.some(isTeamRoute)) return message;
  let snapshot = await portalJSON(portalEndpoint, { cache: "no-store" });
  const { recipients, topics } = splitRoutes(
    names,
    studioTeams(snapshot, portalProjectId),
  );
  for (const t of recipients) {
    if (
      message.parent &&
      !t.posts.some(
        (p) =>
          p.id === message.parent && p.project === portalProjectId && !p.parent,
      )
    )
      throw Error("This team thread is unavailable.");
    const action = teamPost(
      snapshot,
      portalProjectId,
      t,
      message,
      db.resources42?.[qScope] || [],
    );
    const key = await deliveryId("team", portalProjectId, t.id, message.id);
    snapshot = await postPortal(snapshot, action, key);
    portalTeams = studioTeams(snapshot, portalProjectId);
  }
  if (!topics.length) {
    refreshLive();
    return null;
  }
  return { ...message, channel: topics[0], postChannels: topics };
}
async function shareProjectCard(card, thread, text, photos, selection, routes) {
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
        selection,
      )
    : {
        op: "post",
        project: board.project,
        text,
        studioReference: {
          ...selection,
          kind: "writer",
          portalBoard: portalMood,
          moodboard: true,
        },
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
  const next = await postCardRoutes(
    snapshot,
    action,
    "board-discussion/" + board.id + "/" + thread,
    routes,
  );
  portalPosts = projectPosts(next, portalProjectId);
  const fresh = await (await portalRequest("/api/state")).json();
  db = fresh.data;
  rev = fresh.revision;
  syncPortalThreads();
  refreshLive();
}
async function portalModule(scope, kind, body, compact) {
  if (moduleGroup && !qParams.has("localModule") && scope === "p/" + portalProjectId) {
    if (kind === "story") {
      const snapshot = frontendView(await portalJSON(portalEndpoint, {cache:"no-store"}));
      return groupStory(snapshot, portalProjectId, portalTarget(), body);
    }
    // A new group has no implicitly paired first script or timeline.
    if (kind !== qRoute) {
      if (body) throw Error("Open the destination document before editing it.");
      return {revision: 0, data: null};
    }
  }
  if (portalMood && kind === "writer" && scope === "p/" + portalProjectId) {
    const record = await portalJSON(
      "/canvas?" + new URLSearchParams({ board: portalMood, as: actorId }),
      { cache: "no-store" },
    );
    const { board, doc } = record;
    if (isCanvas(doc)) throw Error("Open this board in Canvas.");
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
        (c) => (c.image && !resources.some((f) => f.url === c.image)) ||
          (c.generated && !resources.some((f) => f.id === c.generated.file + ":" + c.generated.version)),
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
// A project reel uses a separate SceneFlow board in the same project. It
// must never be saved as a task with a missing project parent.
async function portalReel(key,title) {
  await settlePortal();
  const pending="khp/reel/"+JSON.stringify([actorId,actor,qScope,key]);
  let id=sessionStorage.getItem(pending);
  if(!id || !db.portal.boards.some(b=>b.id===id && b.type==="SceneFlow")){
    const r=await studioFetch(portalApi("copy",{kind:"flow"}),{
      method:"POST",headers:{"content-type":"application/json","x-portal-studio":"1"},
      body:JSON.stringify({title:title+" · BTS",data:null})
    });
    const result=await r.json();
    if(!r.ok||!result.id)throw Error(result.error||"Could not create the reel.");
    id=result.id;
    sessionStorage.setItem(pending,id);
  }
  const state=await state57();
  if(!state.data?.portal?.boards.some(b=>b.id===id))throw Error("Reopen the project to refresh the reel.");
  db=state.data;rev=state.revision;
  return id;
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
let portalAssistant = {};
function refreshAssistant() {
  const button = document.querySelector(".portalAsk");
  if (button) button.hidden = !portalAssistant.ask;
  window.dispatchEvent(new Event("khp:ai-policy"));
}
function moodAssistant(q) {
  const policy = () => {
    const grant = portalAssistant.image;
    if (!grant || grant.project !== portalProjectId || grant.board !== portalTarget())
      return null;
    return portalMood || grant.demo || grant.draftOnly ? grant : null;
  };
  async function save() {
    if (!policy() || policy().draftOnly || q.view) throw Error("Image creation is unavailable.");
    await q.flush();
    await q.waitForDocument();
    if (!policy()) throw Error("Board access changed.");
  }
  return {
    policy, save,
    async generate(node, requestId, preview) {
      const board = portalTarget();
      await save();
      let doc;
      if (portalMood) {
        const record = await portalJSON(
          "/canvas?" + new URLSearchParams({ board, as: actorId }),
          { cache: "no-store" },
        );
        doc = record.doc;
      } else {
        const script = await portalModule(q.scope, "writer");
        doc = { writer: script.data, revision: script.revision };
      }
      const saved = savedInputs(doc, node);
      const grant = policy();
      if (!grant || grant.draftOnly || grant.board !== board) throw Error("Board access changed.");
      if (!saved || saved.error || saved.stamp !== preview || saved.requestId !== requestId)
        throw Object.assign(Error("Inputs changed. Review the saved notes."), { status: 409 });
      return aiRequest(grant.demo ? actorId : undefined, "image-jobs", {
        project: portalProjectId, board, node, requestId, preview,
        revision: saved.revision, estimate: grant.estimate,
      });
    },
    status(id) {
      if (!policy() || policy().draftOnly) throw Error("Board access changed.");
      return aiRequest(policy().demo ? actorId : undefined, "image-jobs/" + encodeURIComponent(id));
    },
    async image(ref) {
      const snapshot = await portalJSON(portalEndpoint, {cache:"no-store"});
      const file = snapshot.files.find(f => f.project===portalProjectId && f.id===ref.file);
      const version = Number.isInteger(ref.version) && file?.versions[ref.version-1];
      if (!version || !/\.(jpg|jpeg|png|webp)$/i.test(file.name))
        throw Error("Image version unavailable.");
      return version.demoUrl || "/media?" + new URLSearchParams({as:actorId,id:file.id,v:ref.version});
    },
  };
}
function portalControls(q) {
  const docKey = (kind, id) => [actorId, q.scope, kind, id || "new"].join("/");
  q.documentKey = docKey(qRoute, portalTarget());
  if (!qParams.has("localModule")) {
    const restoredShares=new Map(q.recovery?.read().shares);
    const retry = document.createElement("button");
    retry.id = "retryShares";
    retry.className = "tab";
    retry.style.display = restoredShares.size ? "inline-flex" : "none";
    retry.textContent = "Retry sharing (" + restoredShares.size + ")";
    retry.onclick = async () => {
      retry.disabled = true;
      try {
        await portalShares.retry();
        for(const [id,args] of restoredShares){
          await q.discuss(...args);
          if(!q.recovery.read().shares?.some(([k])=>k===id))restoredShares.delete(id);
        }
        if(restoredShares.size){
          retry.style.display="inline-flex";
          retry.textContent="Retry sharing ("+restoredShares.size+")";
        }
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
  if (qRoute === "writer" && !qParams.has("localModule"))
    q.moodAI = moodAssistant(q);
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
  if (moduleGroup) {
    const views = groupViews(moduleGroup, {
      writer: q.view ? "View" : "Edit", flow: q.view ? "View" : "Edit",
      story: q.storyReadOnly ? "View" : "Edit", tabs: q.positionTabs,
    });
    for (const view of views) opt("group/" + view, view);
  } else for (const type of ["Cutroom", "SceneFlow"]) {
    const boards = db.portal.boards.filter((b) => b.type === type);
    if (!boards.length) opt(type, type + " · New");
    else for (const b of boards) opt(type + "/" + b.id, type + " · " + b.name);
  }
  if (!moduleGroup) {
    opt("storyboard", "Storyboard");
    opt("animatic", "Animatic");
  }
  menu.onchange = () => {
    const [key, id] = menu.value.split("/");
    menu.value = "";
    if (!key) return;
    if (key === "group") {
      return leaveStudio({
        ...groupQuery(moduleGroup, id),
        project: portalProjectId,
        [qRoute === "writer" ? "script" : "flow"]: portalTarget(),
        groupView: id,
      });
    }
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
      project: portalProjectId,
      ...(moduleGroup === "Cutroom"
        ? { ...groupQuery("Cutroom", "Storyboard"), script: portalTarget(), groupView: "Storyboard" }
        : { ...selectedDesk, module: "flow", mode }),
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
    const chatbot = add("KHP Chatbot", "KHP Chatbot", () => {
      if (!portalAssistant.ask) return;
      const editor = document.querySelector("iframe")?.contentDocument;
      const card = editor?.querySelector("[data-board-entry][data-selected=true]")?.getAttribute("data-board-entry");
      tellPortal({type:"khp:ask", project:portalProjectId, board:portalTarget(),
        card:card || qParams.get("card"),
        clip:qRoute==="flow" ? currentPortalOrigin()?.id || qParams.get("source") : null});
    }, "portalAsk");
    chatbot.insertAdjacentHTML("afterbegin",
      '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8V4H8"/><rect x="4" y="8" width="16" height="12" rx="2"/><path d="M2 14h2m16 0h2M9 13v2m6-2v2"/></svg>');
    refreshAssistant();
  } else {
    const home = document.querySelector(".portalHome");
    if (home) home.title = qRoute === "writer" ? "Back to Cutroom" : "Back to SceneFlow";
    const view = qParams.get("groupView");
    q.link = () =>
      location.origin + "/#/Module/" + encodeURIComponent(portalProjectId) +
      (view && groupViews(moduleGroup).includes(view) ? "/" + encodeURIComponent(view) : "");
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
