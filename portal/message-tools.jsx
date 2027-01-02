// @ts-check
import { ProjectLocation } from "./project-navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bookmark, Star, Camera, X, Mic, Crop, Pencil } from "lucide-react";
import { use, pick, name, Btn, Select, matches, MemberLink, MemberNames } from "./shared";
import { messageLinks, audience, destinations } from "./model.mjs";
import { messageTitle } from "./message-preview.mjs";
import { messageTaskDraft, messageTaskFields, messageWork, sourceMessage } from "./message-task.mjs";
import { projectPosts, connectThreads, threadTopics, threadMatches } from "./module-threads.mjs";
import { Find } from "./desk-local";
import { routeMatches } from "./qboard-model.mjs";

// Read project thread names only while the person is using the filters.
// The same original post can belong to several threads without being copied.
export function useModuleThreads(target, enabled) {
  const { d } = use();
  const [kind, setKind] = useState("");
  const [topic, setTopic] = useState("");
  const [index, setIndex] = useState(new Map());
  const project = d.projects.some(p => p.id === target);
  useEffect(() => {
    if (!enabled || !project) return;
    if (process.env.KHP_AUTH) {
      const index=new Map();
      for(const post of d.posts)if(post.project===target && !post.restricted) {
        const topics=(post.links||[]).flatMap(link=>{
          const board=pick(d.boards,link.id);
          return board && board.project===target ? [board.name] : [];
        });
        if(topics.length)index.set(post.id,topics);
      }
      setIndex(index);
      return;
    } else {
    let active = true;
    const query = new URLSearchParams({ project: target, as: d.user });
    fetch("/studio-api/state?" + query, { cache: "no-store" })
      .then(r => r.ok ? r.json() : null)
      .then(result => {
        if (!active || !result?.data) return;
        const rows = connectThreads(result.data, projectPosts(d, target));
        setIndex(new Map(Array.from(rows, ([id, m]) => [id, threadTopics(m)])));
      })
      .catch(() => { if (active) setIndex(new Map()); });
    return () => { active = false; };
    }
  }, [enabled, project, target, d.posts, d.user,d.boards]);
  const topics = [...new Set([...index.values()].flat())].sort();
  const selected = topics.includes(topic) ? topic : "";
  return {
    kind, setKind, topic: selected, setTopic, topics,
    active: Boolean(kind || selected),
    includes: m => (kind==="Canvas" || kind==="Moodboard"
      ? (m.links || []).some(l=>l.kind==="Moodboard" && !!pick(d.boards,l.id)?.canvas===(kind==="Canvas"))
      : threadMatches(m, kind)) && (!selected || index.get(m.id)?.includes(selected)),
  };
}

function ConversationFiles({channel,target}) {
  const {remote,go}=use();
  const [state,set]=useState(null),[expanded,expand]=useState(false);
  useEffect(()=>{
    if(!expanded) return;
    const ctl=new AbortController();
    remote.conversationFiles(channel,ctl.signal).then(files=>{
      if(!ctl.signal.aborted)set({files});
    }).catch(e=>{if(!ctl.signal.aborted)set({error:remote.problem(e)});});
    return ()=>ctl.abort();
  },[expanded,channel,remote]);
  return <details onToggle={e=>{expand(e.currentTarget.open); if(!e.currentTarget.open)set(null);}}>
    <summary>Shared files</summary>
    {state?.error && <p role="alert">{state.error}</p>}
    {!state && expanded && <small>Loading files…</small>}
    {state?.files?.length===0 && <small>No shared files.</small>}
    {state?.files?.map(f=><div key={f.id} className="deskLine">
      <button onClick={()=>go("Messages",target,f.message_id)}>{f.name} · v{f.number}</button>
    </div>)}
  </details>;
}

export function ThreadOptions({ target, mode, setMode, query, find, modules }) {
  const {
      d,
      desk: { local, put },
      open, go, send, busy,
    } = use(),
    fav = !!local.favorites?.[target];
  const rules = Object.values(local.rules || {}).filter(
    (r) => r.source === target,
  );
  const [filter, change] = useState(""),
    [destination, route] = useState("");
  const destinations = [
    ...d.projects.map((p) => [p.id, p.path]),
    ...(process.env.KHP_AUTH ? [] : d.teams.map((t) => ["team:" + t.id, "# " + t.name])),
  ].filter(([k]) => k !== target);
  const incoming = Object.values(local.rules || {}).filter(
    (r) =>
      r.destination === target &&
      r.source !== target &&
      !r.source.startsWith("dm:"),
  );
  const privateMatches = d.posts.filter((m) =>
    incoming.some(
      (r) => r.source === m.project && matches(m.text || "", r.contains),
    ),
  );
  const channels = Object.values(local.routes || {});
  const shared = routeMatches(d, channels, target);
  const routed = process.env.KHP_AUTH ? local.incoming || [] : [...new Set([...privateMatches, ...shared])];
  const channel=d.conversations?.[target];
  const setting=local.alertSetting;
  const lead =
    d.rights.includes("manage") ||
    pick(d.projects, target)?.managers?.includes(d.user);
  const canRoute =
    lead && !!pick(d.projects, target) && !!pick(d.projects, destination);
  const members = audience(d.projects, target, d.teams);
  return (
    <div className="threadTools">
      <div className="deskBar">
        <Find label="Search messages" value={query} set={find} />
        <Select label="Linked creative file" first="All creative files"
          options={["Cutroom", "SceneFlow","Canvas", ["Moodboard", "Mood board"]]}
          value={modules.kind} onChange={modules.setKind} />
        {!!modules.topics.length && (
          <Select label="Editor thread" first="All editor threads"
            options={modules.topics} value={modules.topic} onChange={modules.setTopic} />
        )}
        <Select
          label="Show messages"
          options={["All", "Attachments", "Saved", "Watching", "Reactions"]}
          value={mode}
          onChange={setMode}
        />
        <Btn
          label={fav ? "Unstar conversation" : "Star conversation"}
          aria-pressed={fav}
          icon={Star}
          onClick={() =>
            put("favorites", target, !fav, "conversation favorite")
          }
        />
      </div>
      {!!routed.length && (
        <details>
          <summary>Routed messages · {routed.length}</summary>
          <p>
            Open the original conversation to reply. Project routes require
            access to both projects.
          </p>
          {routed.map((m) => (
            <div key={m.id} className="deskLine">
              {process.env.KHP_AUTH ? <button onClick={()=>go("Messages",m.project,m.id)}>
                {d.conversations[m.project]?.name} · {m.text || "Shared a reference"}
              </button> : <><MemberLink u={m.author} />
              <button onClick={() => open("Replies", { post: m.parent || m.id })}>{messageTitle(m)}</button></>}
            </div>
          ))}
        </details>
      )}
      <details>
        <summary>Members and alerts · {members.length}</summary>
        <p><MemberNames ids={members} /></p>
        {process.env.KHP_AUTH && setting && setting.conversation_id===channel?.id &&
          <Select label="Message alerts" value={setting.mode}
            options={[["all","All messages"],["mentions","Mentions only"],["watched","Watches and mentions"],["mute","Mute alerts"]]}
            onChange={mode=>{if(!busy)send({op:"alertMode",target,mode},"Message alerts updated");}}/>}
        <p>
          Show matching unread messages in My week. Private messages stay in
          their original conversation.
        </p>
        <div className="deskBar">
          <input
            aria-label="Message contains"
            placeholder="Keyword or all messages"
            value={filter}
            maxLength={80}
            onChange={(e) => change(e.target.value)}
          />
          {!target.startsWith("dm:") && (
            <Select
              label="Also list matches under"
              first="My week only"
              options={destinations}
              value={destination}
              onChange={route}
            />
          )}
          <Btn
            disabled={rules.some(
              (r) =>
                !r.thread &&
                r.contains === filter.trim() &&
                (r.destination || "") === destination,
            )}
            onClick={() => {
              const key = crypto.randomUUID();
              put(
                "rules",
                key,
                {
                  id: key,
                  source: target,
                  contains: filter.trim(),
                  destination,
                },
                "alert",
              );
              change("");
            }}
          >
            Watch
          </Btn>
          {canRoute && (
            <Btn
              disabled={channels.some(
                (r) =>
                  r.source === target &&
                  r.destination === destination &&
                  r.contains === filter.trim(),
              )}
              onClick={() => {
                const key = crypto.randomUUID();
                put(
                  "routes",
                  key,
                  {
                    id: key,
                    source: target,
                    destination,
                    contains: filter.trim(),
                  },
                  "project route",
                );
                change("");
              }}
            >
              Route to project
            </Btn>
          )}
        </div>
        {lead && pick(d.projects, target) && (
          <small>
            Project routes automatically list matches for members who can open
            both projects. No messages are copied.
          </small>
        )}
        {channels
          .filter((r) => r.source === target)
          .map((r) => (
            <div className="between" key={r.id}>
              <span>
                {r.contains || "All messages"} →{" "}
                <ProjectLocation project={r.destination} />
              </span>
              {lead && (
                <Btn onClick={() => put("routes", r.id, null, "remove route")}>
                  Remove route
                </Btn>
              )}
            </div>
          ))}
        {rules.map((r) => (
          <div className="between" key={r.id}>
            <span>
              {r.thread
                ? messageTitle(pick(d.posts, r.thread) || {})
                : r.contains || "All messages"}
              {r.destination &&
                " → " +
                  (destinations.find(([k]) => k === r.destination)?.[1] ||
                    "Unavailable")}
            </span>
            <Btn onClick={() => put("rules", r.id, null, "alert")}>
              Stop watching
            </Btn>
          </div>
        ))}
      </details>
      {process.env.KHP_AUTH && channel && <ConversationFiles key={channel.id} channel={channel.id} target={target}/>}
    </div>
  );
}

export function messageMatches(d, m, mode, query, local) {
  const links = messageLinks(m);
  const work = messageWork(d, local, m);
  const text = [
    name(m.author),
    m.text,
    ...work.map(({ task, draft }) => (task || draft).title),
    ...links.map(
      (r) =>
        pick(d.files, r.id)?.name ||
        pick(d.tasks, r.id)?.title ||
        pick(d.boards, r.id)?.name,
    ),
  ].join(" ");
  if (!matches(text, query)) return false;
  if (mode === "Saved") return !!local.saved?.[m.id];
  if (mode === "Attachments") return links.length > 0 || work.length > 0;
  if (mode === "Watching")
    return Object.values(local.rules || {}).some(
      (r) =>
        r.source === m.project &&
        (r.thread
          ? r.thread === (m.parent || m.id)
          : matches(m.text || "", r.contains)),
    );
  if (mode === "Reactions") return !!local.reactions?.[m.id];
  return true;
}

function ChannelCopies({ message }) {
  const { d, send, busy } = use();
  const [expanded, toggle] = useState(false);
  const [selected, choose] = useState([]);
  const [sent, remember] = useState([]);
  const [pending, wait] = useState(false);
  const [failed, warn] = useState("");
  // Only offer a copy where every channel participant can open the project.
  const teams = d.teams.filter((t) =>
    destinations(d.projects, "team:" + t.id, d.teams).some(
      (p) => p.id === message.project,
    ),
  );
  if (!teams.length) return null;
  const chosen = teams.filter(
    (t) => selected.includes(t.id) && !sent.includes(t.id),
  );
  async function share() {
    if (pending || busy || !chosen.length) return;
    wait(true);
    warn("");
    let revision = d.contentRev;
    try {
      for (const team of chosen) {
        const posted = await send(
          {
            op: "post",
            project: "team:" + team.id,
            folder: message.project,
            text: message.text,
            links: messageLinks(message),
          },
          null,
          null,
          "team-copy/" + message.id + "/" + team.id,
          undefined,
          revision,
        );
        if (!posted) {
          warn(
            "Could not send to " +
              team.name +
              ". Retry the remaining channels.",
          );
          return;
        }
        revision = posted.contentRev;
        remember((previous) => [...previous, team.id]);
      }
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button aria-expanded={expanded} onClick={() => toggle(!expanded)}>
        Send to teams
      </button>
      {expanded && (
        <div
          className="channelCopies"
          role="group"
          aria-label="Send to team channels"
        >
          <strong>Share a copy with everyone in each channel</strong>
          <span>Replies stay in the channel where they’re posted.</span>
          {teams.map((t) => (
            <label key={t.id}>
              <input
                type="checkbox"
                checked={selected.includes(t.id)}
                disabled={pending || sent.includes(t.id)}
                onChange={(e) =>
                  choose(
                    e.target.checked
                      ? [...selected, t.id]
                      : selected.filter((k) => k !== t.id),
                  )
                }
              />
              # {t.name} {sent.includes(t.id) && " · Sent"}
            </label>
          ))}
          <button
            type="button"
            onClick={share}
            disabled={!chosen.length || pending || busy}
          >
            {pending ? "Sending…" : failed ? "Retry unsent" : "Send copies"}
          </button>
          {failed && <span role="alert">{failed}</span>}
        </div>
      )}
    </>
  );
}
export function MessageSource({ requestKey, project }) {
  const { d, desk, open } = use();
  const source = sourceMessage(d, desk.local, requestKey, project);
  if (!source) return null;
  return (
    <button
      type="button"
      className="originLink"
      title={messageTitle(source)}
      onClick={() => open("Replies", {
        post: source.parent || source.id,
        focusPost: source.id,
      })}
    >
      {source.parent ? "Source reply" : "Source message"}
    </button>
  );
}

function ReviseMessage({m}) {
  const {send,busy}=use();
  const [editing,edit]=useState(null);
  if(!editing)return <>
    <button onClick={()=>edit({version:m.record.version,withdraw:false})}>Edit message</button>
    <button onClick={()=>edit({version:m.record.version,withdraw:true})}>Withdraw message</button>
  </>;
  return <form className="stack" onSubmit={async e=>{
    e.preventDefault();
    const text=String(new FormData(e.currentTarget).get("text") || "").trim();
    if(text && await send({op:"messageRevision",id:m.id,text,...editing},
      editing.withdraw ? "Message withdrawn" : "Message updated"))edit(null);
  }}>
    <textarea name="text" required maxLength={editing.withdraw?500:8000}
      aria-label={editing.withdraw?"Reason for withdrawing":"Edit message"} rows={3}
      placeholder={editing.withdraw?"Reason for withdrawing":"Message"} defaultValue={editing.withdraw?"":m.text}/>
    <div className="row">
      <button type="button" disabled={busy} onClick={()=>edit(null)}>Cancel</button>
      <button type="submit" disabled={busy}>{editing.withdraw?"Confirm withdrawal":"Save message"}</button>
    </div>
  </form>;
}

export function MessageTools({ message: m }) {
  const {
    desk: { local, put, batch, pending, ready },
    open,
    d,
    say,
  } = use();
  const saved = !!local.saved?.[m.id],
    reaction = local.reactions?.[m.id] || "",
    thread = m.parent || m.id;
  const watching = !!local.rules?.[thread];
  const [visible, show] = useState(false);
  const creating = useRef(false);
  const fields = visible && messageTaskFields(d, m.id);
  const privateChannel = /^(dm|team):/.test(m.project);
  async function makeDraft() {
    if (creating.current) return;
    const changes = messageTaskDraft(d, m.id);
    if (!changes) return say("This message is unavailable.");
    creating.current = true;
    try {
      if (await batch(changes, "task from message")) {
        show(false);
        say(privateChannel ? "Added to your private unassigned work" : "Added to unassigned work");
      }
    } finally {
      creating.current = false;
    }
  }
  return (
    <div className="postTools">
      <button
        aria-pressed={saved}
        title="Save message"
        aria-label={saved ? "Unsave message" : "Save message"}
        onClick={() => put("saved", m.id, !saved, "bookmark")}
      >
        <Bookmark size={14} />
      </button>
      <button aria-expanded={visible} onClick={() => show(!visible)}>
        {reaction || "More"}
      </button>
      {Object.entries(local.reactionCounts?.[m.id] || {}).map(([k, count]) => (
        <span key={k} className="reactionTotal">
          {k} · {String(count)}
        </span>
      ))}
      {visible && (
        <>
          <button
            aria-pressed={watching}
            onClick={() =>
              put(
                "rules",
                thread,
                watching
                  ? null
                  : { id: thread, thread, source: m.project, contains: "" },
                "watch thread",
              )
            }
          >
            {watching ? "Unwatch" : "Watch thread"}
          </button>
          <select
            aria-label="Reaction"
            title="Choose reaction"
            value={reaction}
            onChange={(e) => put("reactions", m.id, e.target.value, "reaction")}
          >
            <option value="">React</option>
            {["Like", "Love", "Celebrate", "Seen", "Done"].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          {process.env.KHP_AUTH && m.author===d.user && m.record && !m.discussion && !m.record.retracted && <ReviseMessage m={m}/>}
          {pick(d.projects,m.project) && !m.restricted && !m.parent && m.author===d.user &&
            <ChannelCopies message={m} />}
          {!m.restricted && (fields || privateChannel) && (
            <button disabled={!ready || pending} onClick={makeDraft}>
              Create task from text{privateChannel ? " · private" : ""}
            </button>
          )}
          {fields && (
            <button onClick={() => open("New task", fields)}>
              Create and assign
            </button>
          )}
        </>
      )}
    </div>
  );
}

// Capture is started only by the media button. Neither pixels nor audio leave the
// composer before the user reviews the selection and explicitly sends the post.
export function MediaButton({ stage, project, choose }) {
  const [visible, set] = useState(false);
  return (
    <>
      <button
        type="button"
        title="Voice, sketch or screenshot"
        aria-label="Add recording or sketch"
        onClick={() => (project ? set(true) : choose())}
      >
        <Camera size={16} />
      </button>
      {visible &&
        createPortal(
          <CaptureMedia
            project={project}
            close={() => set(false)}
            attach={(file) => {
              stage([file]);
              set(false);
            }}
          />,
          document.body,
        )}
    </>
  );
}
function CaptureMedia({ project, close, attach }) {
  const dialog = useRef(null),
    canvas = useRef(null),
    stream = useRef(null),
    rec = useRef(null),
    point = useRef(null);
  const [previous, remember] = useState(null);
  const [tool, set] = useState("Draw"),
    [color, ink] = useState("#a32c40"),
    [audio, setAudio] = useState(null),
    [recording, record] = useState(false),
    [error, fail] = useState(""),
    [loading, wait] = useState(false),
    [drawn, mark] = useState(false),
    [bounds, select] = useState(null);
  function stop() {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }
  function rememberImage() {
    const el = canvas.current;
    remember({
      data: el.getContext("2d").getImageData(0, 0, el.width, el.height),
      drawn,
    });
  }
  function undoImage() {
    if (!previous) return;
    const el = canvas.current;
    el.width = previous.data.width;
    el.height = previous.data.height;
    el.getContext("2d").putImageData(previous.data, 0, 0);
    mark(previous.drawn);
    select(null);
    point.current = null;
    remember(null);
    set("Draw");
  }
  function reset() {
    const el = canvas.current;
    el.width = 840;
    el.height = 400;
    const ctx = el.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, el.width, el.height);
    mark(false);
    point.current = null;
    select(null);
    set("Draw");
  }
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    reset();
    return () => {
      if (rec.current) rec.current.onstop = null;
      stop();
      el.close();
    };
  }, []);
  useEffect(
    () => () => {
      if (audio?.url) URL.revokeObjectURL(audio.url);
    },
    [audio],
  );
  async function capture() {
    fail("");
    wait(true);
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      if (!dialog.current) {
        s.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = s;
      const video = document.createElement("video");
      video.srcObject = s;
      video.muted = true;
      await video.play();
      const el = canvas.current;
      if (!el) return;
      const scale = Math.min(
        1,
        1920 / video.videoWidth,
        1440 / video.videoHeight,
      );
      rememberImage();
      el.width = video.videoWidth * scale;
      el.height = video.videoHeight * scale;
      el.getContext("2d").drawImage(video, 0, 0, el.width, el.height);
      select({ x: 0, y: 0, w: el.width, h: el.height });
      mark(true);
      set("Crop");
    } catch {
      fail(
        "Screen capture was cancelled or unavailable. You can paste a screenshot in the message instead.",
      );
    } finally {
      stop();
      wait(false);
    }
  }
  async function voice() {
    if (recording) {
      if (rec.current?.state === "recording") rec.current.stop();
      stop();
      return;
    }
    fail("");
    wait(true);
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!dialog.current) {
        s.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = s;
      const chunks = [],
        r = new MediaRecorder(s);
      rec.current = r;
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      r.onstop = () => {
        record(false);
        stop();
        const blob = new Blob(chunks, { type: r.mimeType });
        if (!blob.size) return fail("No sound recorded.");
        setAudio({ blob, url: URL.createObjectURL(blob) });
      };
      r.onerror = () => {
        fail("Recording stopped. Check the microphone.");
        stop();
        record(false);
      };
      r.start();
      record(true);
    } catch {
      stop();
      fail(
        "Recording unavailable. Check microphone access or attach an audio file.",
      );
    } finally {
      wait(false);
    }
  }
  function pos(e) {
    const el = canvas.current,
      b = el.getBoundingClientRect();
    return [
      Math.round(
        Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * el.width,
      ),
      Math.round(
        Math.max(0, Math.min(1, (e.clientY - b.top) / b.height)) * el.height,
      ),
    ];
  }
  function begin(e) {
    if (loading || !e.isPrimary || e.button !== 0) return;
    const el = canvas.current,
      ctx = el.getContext("2d");
    el.setPointerCapture(e.pointerId);
    point.current = pos(e);
    if (tool === "Draw") {
      rememberImage();
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.moveTo(...point.current);
      ctx.lineTo(...point.current);
      ctx.stroke();
      mark(true);
    }
  }
  function move(e) {
    if (!point.current) return;
    const [x, y] = pos(e),
      [a, b] = point.current;
    if (tool === "Crop") {
      select({
        x: Math.min(x, a),
        y: Math.min(y, b),
        w: Math.abs(x - a),
        h: Math.abs(y - b),
      });
      return;
    }
    const ctx = canvas.current.getContext("2d");
    ctx.lineTo(x, y);
    ctx.stroke();
    mark(true);
  }
  function crop() {
    if (!valid) return;
    rememberImage();
    const el = canvas.current,
      ctx = el.getContext("2d");
    const data = ctx.getImageData(bounds.x, bounds.y, bounds.w, bounds.h);
    el.width = bounds.w;
    el.height = bounds.h;
    ctx.putImageData(data, 0, 0);
    point.current = null;
    select(null);
    set("Draw");
  }
  function file(blob, ext) {
    if (!blob) return fail("Image unavailable. Try again.");
    attach(
      new File(
        [blob],
        "feedback-" + crypto.randomUUID().slice(0, 8) + "." + ext,
        { type: blob.type },
      ),
    );
  }
  const el = canvas.current;
  const valid =
    bounds &&
    Object.values(bounds).every(Number.isInteger) &&
    bounds.w > 0 &&
    bounds.h > 0 &&
    bounds.x >= 0 &&
    bounds.y >= 0 &&
    bounds.x + bounds.w <= el.width &&
    bounds.y + bounds.h <= el.height;
  return (
    <dialog
      ref={dialog}
      aria-label="Capture feedback"
      onKeyDown={(e) => {
        if (e.key === "Escape") e.stopPropagation();
      }}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      className="captureMedia"
    >
      <div className="modal stack">
        <div className="between">
          <h2>Capture feedback</h2>
          <Btn label="Close capture" icon={X} onClick={close} />
        </div>
        <p>
          Attachments will be stored in <ProjectLocation project={project.id} />{" "}
          when you send the message. Check the image for private information.
        </p>
        <fieldset className="stack" disabled={loading}>
          <div className="row wrap">
            <Btn icon={Mic} onClick={voice}>
              {recording ? "Stop recording" : "Record voice"}
            </Btn>
            <Btn disabled={recording} icon={Camera} onClick={capture}>
              Capture screen
            </Btn>
            <Btn
              icon={Pencil}
              aria-pressed={tool === "Draw"}
              onClick={() => {
                select(null);
                set("Draw");
              }}
            >
              Draw
            </Btn>
            <input
              type="color"
              aria-label="Ink color"
              value={color}
              onChange={(e) => ink(e.target.value)}
            />
            <Btn
              icon={Crop}
              onClick={() => {
                const { width, height } = canvas.current;
                select({ x: 0, y: 0, w: width, h: height });
                set("Crop");
              }}
            >
              Crop
            </Btn>
            <Btn
              label="Undo image edit"
              disabled={!previous}
              onClick={undoImage}
            >
              Undo
            </Btn>
            <Btn
              onClick={() => {
                rememberImage();
                reset();
              }}
            >
              Clear
            </Btn>
          </div>
          {recording && <p role="status">Recording…</p>}
          {audio && (
            <div className="row wrap">
              <audio controls src={audio.url} />
              <Btn
                disabled={recording}
                onClick={() =>
                  file(
                    audio.blob,
                    audio.blob.type.includes("ogg")
                      ? "ogg"
                      : audio.blob.type.includes("mp4")
                        ? "mp4"
                        : "webm",
                  )
                }
              >
                Attach audio
              </Btn>
            </div>
          )}
          <div className="drawArea">
            <canvas
              ref={canvas}
              aria-label="Sketch or drag a crop region"
              onPointerDown={begin}
              onPointerMove={move}
              onLostPointerCapture={() => (point.current = null)}
            />
            {bounds && (
              <span
                style={{
                  left: (bounds.x / el.width) * 100 + "%",
                  top: (bounds.y / el.height) * 100 + "%",
                  width: (bounds.w / el.width) * 100 + "%",
                  height: (bounds.h / el.height) * 100 + "%",
                }}
              />
            )}
          </div>
          {bounds && (
            <div className="row wrap">
              {["x", "y", "w", "h"].map((k, i) => (
                <label key={k}>
                  {["Left", "Top", "Width", "Height"][i]}
                  <input
                    type="number"
                    min={i < 2 ? 0 : 1}
                    max={i % 2 ? el.height : el.width}
                    step={1}
                    value={bounds[k]}
                    onChange={(e) =>
                      select({ ...bounds, [k]: +e.target.value })
                    }
                  />
                </label>
              ))}
              {!valid && (
                <small role="alert">Enter whole pixels within the image.</small>
              )}
              <Btn disabled={!valid} onClick={crop}>
                Apply crop
              </Btn>
            </div>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="row">
            <Btn
              className="primary"
              disabled={recording || !drawn || !!bounds}
              onClick={() => canvas.current.toBlob((blob) => file(blob, "png"))}
            >
              Attach image
            </Btn>
            {bounds && (
              <small>
                Drag a region and apply the crop, or select Draw to keep the
                whole image.
              </small>
            )}
          </div>
        </fieldset>
      </div>
    </dialog>
  );
}
