import { AskButton } from "./assistant";
import { assignedReviewer } from "./frontend-rules.mjs";
import { TaskReferences, taskSources, SourceButton } from "./creative-pages";
import { deliveryTakes } from "./production.mjs";
import { refKey, sourceRoute } from "./creative-links.mjs";
import React, { useEffect, useState, useRef } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  CheckSquare,
  CalendarDays,
  Clock3,
  ChevronRight,
  Copy,
  Link2,
  Folder,
  File,
  Columns3,
  History,
  MessageCircle,
  Plus,
  Reply,
  Flag,
  Send,
  Upload,
  UserRound,
  AlertCircle,
  CheckCircle2,
  Pencil,
  Clock,
  X,
} from "lucide-react";
import { day } from "./business-date.mjs";
import { messageLinks } from "./model.mjs";
import { MessageSource, MessageTools } from "./message-tools";
import { pendingExtension, deliveries, taskRoute } from "./task-work.mjs";
import { addDays } from "./calendar.mjs";
import {
  Composer,
  MessageBody,
  linkIcons,
  linkText,
  linkRecord,
} from "./conversation";
import {
  Btn,
  fileUrl,
  Avatar,
  Select,
  Field,
  id,
  manager,
  use,
  pick,
  name,
  plural,
  dates,
  time,
  since,
  size,
  Badge,
  Empty,
  FileSymbol,
  users,
  useViewSetting,
  MemberLink,
  MemberNames,
} from "./shared";
import { ProjectLocation, OpenBoard } from "./project-navigation";
import { TaskSymbol } from "./task-symbol";
import "./tasks.css";

import { TaskPictures } from "./picture";
function isLinked(post, t) {
  return (
    post.project === t.project &&
    (post.taskId
      ? post.taskId === t.id
      : messageLinks(post).some((x) => x.kind === "Task" && x.id === t.id))
  );
}
function commentsOn(d, t) {
  const comments = process.env.KHP_AUTH ? (d.comments || []).filter(m => m.taskId === t.id) : [];
  const mirrored = new Set(comments.map(m => m.record.message_id).filter(Boolean));
  const posts = process.env.KHP_AUTH ? [...d.posts.filter(m => !mirrored.has(m.id)), ...comments] : d.posts;
  const roots = new Set(
    posts.filter((m) => !m.parent && isLinked(m, t)).map((m) => m.id),
  );
  return posts.filter(
    (m) => m.project === t.project && (roots.has(m.parent) || isLinked(m, t)),
  );
}
export function TaskSignals({ t, compact = false }) {
  const { d, open, unread } = use();
  const comments = commentsOn(d, t);
  const fresh = comments.filter((m) => unread.includes(m));
  const checks = t.checks || [],
    pending = pendingExtension(t);
  const review = t.review && t.review !== t.phase;
  if (!comments.length && !pending && !review && (!compact || !checks.length))
    return null;
  return (
    <span className="taskSignals">
      {pending && (
        <span title="Extension requested" className="signalTime">
          <Clock3 size={12} />
          Extension
        </span>
      )}
      {review && (
        <span className="signalReview">
          {t.review === "Changes requested" ? "Revision" : t.review}
        </span>
      )}
      {compact && checks.length > 0 && (
        <span title="Checklist">
          <CheckSquare size={12} />
          {checks.filter((x) => x[1]).length}/{checks.length}
        </span>
      )}
      {comments.length > 0 && (
        <button
          className={fresh.length ? "hasUnread" : ""}
          onClick={() =>
            open("Task details", {
              task: t.id,
              anchor: fresh[0]?.id || "comments",
            })
          }
          title={
            plural(comments.length, "comment") +
            (fresh.length ? " · " + fresh.length + " unread" : "")
          }
          aria-label={
            "Comments on " +
            t.title +
            (fresh.length ? ", " + fresh.length + " unread" : "")
          }
        >
          <MessageCircle size={13} />
          {comments.length}
          {!!fresh.length && <i />}
        </button>
      )}
    </span>
  );
}

const stamp = (at) => (at ? dates(at) + " · " + time(at) : "");
function FileButton({ file, v }) {
  const { open } = use();
  if (!file || !file.versions[v - 1]) return null;
  return (
    <button
      className="pinFile"
      onClick={() => open("File details", { file: file.id, v })}
    >
      <FileSymbol file={file} />
      <span>
        {file.name}
        <small>
          v{v} · {size(file.versions[v - 1].size)}
        </small>
      </span>
      <ArrowUpRight size={14} />
    </button>
  );
}

function CheckActions({t,index}) {
  const {send,busy}=use();
  const [removing,confirm]=useState(null);
  const item=t.record.checklist[index];
  const action={op:"check",task:t.id,index,item:item.id,itemVersion:item.version,version:t.record.checklist_version};
  return <span className="row">
    {removing ? <>
      <button type="button" disabled={busy} onClick={()=>send({...removing,remove:true},"Checklist item removed")}>Confirm removal</button>
      <button type="button" onClick={()=>confirm(null)}>Cancel</button>
    </> : <>
      <button type="button" aria-label={"Move up "+item.label} disabled={busy || !index} onClick={()=>send({...action,step:-1})}>↑</button>
      <button type="button" aria-label={"Move down "+item.label} disabled={busy || index===t.record.checklist.length-1} onClick={()=>send({...action,step:1})}>↓</button>
      <button type="button" aria-label={"Remove "+item.label} disabled={busy} onClick={()=>confirm(action)}><X size={14}/></button>
    </>}
  </span>;
}

function TaskDependencies({t}) {
  const {d,busy,send,go}=use();
  const [parent,choose]=useState(t.parent || ""),[before,change]=useState(t.record.predecessor_ids);
  const rows=d.tasks.filter(row=>row.id!==t.id && row.project===t.project);
  const available=t.record.can_edit && !["pending","approved"].includes(t.record.delivery);
  return <details className="panel box">
    <summary>Task relationships</summary>
    <div className="stack section">
      {[t.parent,...t.record.predecessor_ids].filter(Boolean).map(key=>{
        const row=pick(rows,key);
        return row ? <button className="recordLink" key={key} onClick={()=>go(...taskRoute(row))}>
          {t.parent===key?"Parent":"Predecessor"} · {row.title}</button> : <small key={key}>Related task unavailable</small>;
      })}
      {available && <>
        <label>Parent task<select value={parent} onChange={e=>choose(e.target.value)}>
          <option value="">No parent</option>
          {rows.filter(r=>r.id===t.parent || (!before.includes(r.id) && r.record.can_edit && !["pending","approved"].includes(r.record.delivery)))
            .map(row=><option key={row.id} value={row.id}>{row.title}</option>)}
        </select></label>
        <label>Add predecessor<select value="" onChange={e=>change([...before,e.target.value])}>
          <option value="" disabled>Choose another task</option>
          {rows.filter(r=>r.id!==parent && !before.includes(r.id)).map(row=><option key={row.id} value={row.id}>{row.title}</option>)}
        </select></label>
        {before.map(key=><Btn key={key} onClick={()=>change(before.filter(id=>id!==key))}>
          Remove predecessor · {pick(rows,key)?.title || "Unavailable"}</Btn>)}
        <Btn disabled={busy || (parent===(t.parent||"") && before.join()===t.record.predecessor_ids.join())}
          onClick={()=>send({op:"dependencies",task:t.id,version:t.record.version,parent,before},"Task links saved")}>Save task links</Btn>
      </>}
    </div>
  </details>;
}

function CommentActions({t,m}) {
  const {d,send,busy,go}=use();
  const [preview,set]=useState(null);
  const r=m.record,channel=d.conversations[t.project];
  if(r.withdrawn)return null;
  const command={op:"commentAction",comment:m.id,task:t.id,version:r.version};
  const mine=m.author===d.user;
  return <div className="replyActions">
    {r.resolved_by && <small>Resolved by <MemberLink u={r.resolved_by}/></small>}
    {(mine || d.viewer.manage) && <button disabled={busy} onClick={()=>send({...command,resolved:!r.resolved_by},
      r.resolved_by?"Comment reopened":"Comment resolved")}>{r.resolved_by?"Reopen comment":"Resolve comment"}</button>}
    {r.message_id && channel && <button onClick={()=>go("Messages",t.project,r.message_id)}>View in thread</button>}
    {!r.message_id && channel?.can_send && mine && r.text && !m.restricted && r.source_version===t.record.version &&
      (preview ? <div className="stack">
        <small>Share this comment and its links with {preview.audience.map(name).join(", ")} in the project thread.</small>
        <div className="row">
          <button disabled={busy} onClick={()=>send(preview,"Comment shared in project thread")}>Confirm sharing</button>
          <button onClick={()=>set(null)}>Cancel</button>
        </div>
      </div> : <button onClick={()=>set({...command,publish:true,audience:channel.audience,taskVersion:t.record.version})}>Share to project thread</button>)}
  </div>;
}

function Checklist({ t, edit }) {
  const { send, busy } = use();
  const [adding, start] = useState(false),
    [draft, write] = useState("");
  const checks = t.checks || [],
    n = checks.filter((x) => x[1]).length;
  const add = async (e) => {
    e.preventDefault();
    if (!draft.trim()) return;
    if (await send({ op: "check", task: t.id, text: draft })) {
      write("");
      start(false);
    }
  };
  if (!checks.length && !edit) return null;
  return (
    <div className="checkArea">
      {checks.length > 0 && (
        <>
          <div className="row checkHead">
            <h3>Checklist</h3>
            <small>
              {n}/{checks.length}
            </small>
            <progress
              aria-label="Checklist progress"
              value={n}
              max={checks.length}
            />
          </div>
          {checks.map(([item, done], i) => (
            <React.Fragment key={process.env.KHP_AUTH ? t.record.checklist[i].id : i}>
            <label className={"lineCheck" + (done ? " isDone" : "")}>
              <input
                type="checkbox"
                checked={done}
                disabled={!edit || busy}
                onChange={() =>
                  send({ op: "check", task: t.id, index: i, done: !done })
                }
              />
              <span>{item}</span>
            </label>
            {process.env.KHP_AUTH && edit && <CheckActions t={t} index={i}/>}
            </React.Fragment>
          ))}
        </>
      )}
      {edit &&
        (adding ? (
          <form className="row" onSubmit={add}>
            <input
              aria-label="Checklist item"
              placeholder="Add a checklist item"
              autoFocus
              value={draft}
              onChange={(e) => write(e.target.value)}
            />
            <button disabled={!draft.trim() || busy} className="btn">
              Add
            </button>
            <Btn
              className="ghost"
              label="Cancel"
              icon={X}
              onClick={() => start(false)}
            />
          </form>
        ) : (
          <button className="inlineAction" onClick={() => start(true)}>
            <Plus size={14} />
            {checks.length ? "Add item" : "Add checklist"}
          </button>
        ))}
    </div>
  );
}
function Comments({ t, comments, anchor }) {
  const { d, unread, send, busy, offline, go } = use();
  const items=(d.itemMessages||[]).filter(m=>m.taskId===t.id);
  const [replyTo, respond] = useState(""),
    [highlight, shine] = useState(anchor);
  const reply = pick(comments, replyTo);
  const list = useRef(),
    box = useRef();
  const pending = comments.filter((m) => unread.includes(m));
  const markAll = () => send({ op: "read", ids: pending.map((x) => x.id) });
  const jump = (key) => {
    requestAnimationFrame(() => {
      const el =
        key === "comments"
          ? box.current
          : list.current?.querySelector(
              '[data-comment="' + CSS.escape(key) + '"]',
            );
      el?.scrollIntoView({ block: "nearest" });
      if (key === "comments")
        box.current?.querySelector("textarea")?.focus({ preventScroll: true });
    });
  };
  useEffect(() => {
    if (anchor) jump(anchor);
  }, [anchor]);
  useEffect(() => {
    if (!highlight) return;
    const h = setTimeout(() => shine(""), 3600);
    return () => clearTimeout(h);
  }, [highlight]);
  const render = (m, child = false) => {
    const nested = child ? [] : comments.filter((r) => r.parent === m.id);
    return (
      <article
        key={m.id}
        data-comment={m.id}
        className={
          "post taskComment" +
          (child ? " nested" : "") +
          (m.id === highlight ? " highlighted" : "")
        }
      >
        <Avatar link u={m.author} s={child ? 22 : 27} />
        <div>
          <div className="row wrap byline">
            <strong><MemberLink u={m.author} /></strong>
            <small title={stamp(m.at)}>{since(m.at)}</small>
            {!child && !m.taskId && (
              <small className="fromProject">Project thread</small>
            )}
            {pending.includes(m) && <i className="dot" title="Unread" />}
            {!m.discussion && <MessageTools message={m} />}
          </div>
          <MessageBody message={m} task={t.id} />
          {process.env.KHP_AUTH && m.discussion && <CommentActions t={t} m={m}/>}
          <div className="replyActions">
            <button
              onClick={() => {
                respond(m.id);
                requestAnimationFrame(() =>
                  box.current?.scrollIntoView({ block: "nearest" }),
                );
              }}
            >
              <Reply size={13} />
              Reply
            </button>
          </div>
          {nested.map((x) => render(x, true))}
        </div>
      </article>
    );
  };
  return (
    <>
      {!!items.length && <section className="panel box" aria-label="Linked asset discussions">
        <h3>Asset discussion</h3>
        {items.map(m=><article key={m.id}>
          <small>{m.by} · Item only · No channel</small>
          <p className="prose">{m.text}</p>
          {m.studioSource?.route&&<Btn onClick={()=>go(...m.studioSource.route)}>Open asset</Btn>}
        </article>)}
      </section>}
      <div className="commentInfo between">
        <small>
          Visible to {users(pick(d.projects, t.project)).length} project members
        </small>
        {!!pending.length && (
          <button className="inlineAction" disabled={busy} onClick={markAll}>
            Mark {pending.length} read
          </button>
        )}
      </div>
      <div className="commentList" ref={list}>
        {comments
          .filter((m) => !m.parent || !pick(comments, m.parent))
          .map((x) => render(x))}
      </div>
      <div ref={box}>
        <Composer
          key={t.id + "/" + replyTo}
          target={t.project}
          taskId={t.id}
          parent={reply?.parent || reply?.id}
          reply={reply}
          stop={() => respond("")}
          submitted={(key) => {
            respond("");
            shine(key);
            jump(key);
          }}
        />
        {offline && (
          <small className="red">
            Reconnecting. Your comment draft is on this device.
          </small>
        )}
      </div>
    </>
  );
}
function Related({ t, comments }) {
  const { d, open, go } = use();
  const links = new Map();
  function add(x) {
    if (x.id !== t.id && linkRecord(d, x)) links.set(refKey(x), x);
  }
  if (d.browserDemo && t.demoSourceTask && pick(d.tasks, t.demoSourceTask)?.project === t.project)
    add({ kind: "Task", id: t.demoSourceTask });
  for (const x of taskSources(d, t)) add(x);
  if (t.file) add({ kind: "File", id: t.file, version: t.version });
  for (const r of deliveries(t))
    if (r.file) add({ kind: "File", id: r.file, version: r.version });
  for (const m of comments) for (const x of messageLinks(m)) add(x);
  return (
    <section className="resourceList">
      {[...links.values()].map((x, i) => {
        const record = linkRecord(d, x),
          Icon = linkIcons[x.kind];
        return (
          <button
            className="item"
            key={i}
            onClick={() => {
              if (x.kind === "File")
                open("File details", { file: x.id, v: x.version });
              else if (x.kind === "Task") go(...taskRoute(record));
              else go(...sourceRoute(d, x));
            }}
          >
            <Icon size={16} />
            <span>
              {linkText(d, x)}
              <small>{x.kind}</small>
            </span>
            <ArrowUpRight size={14} />
          </button>
        );
      })}
      {!links.size && (
        <p>Files and links from comments and deliveries will appear here.</p>
      )}
      <button
        className="inlineAction"
        onClick={() => go("Projects", t.project, "Files")}
      >
        <Folder size={15} />
        Project files
      </button>
    </section>
  );
}
function Activity({ t }) {
  const { d, send, busy } = use();
  const rounds = deliveries(t);
  return (
    <>
      {rounds.length > 0 && (
        <div className="reviewLog">
          <h3>Delivery history</h3>
          {rounds
            .map((r, i) => (
              <section className="round" key={r.id}>
                <div className="between wrap">
                  <strong>Delivery {i + 1}</strong>
                  <Badge value={r.status} />
                </div>
                <small>
                  {r.by
                    ? <><MemberLink u={r.by} /> · {stamp(r.at)}</>
                    : "Existing submission"}
                  {r.due ? " · Due " + dates(r.due) : ""}
                </small>
                {r.note && <p className="prose">{r.note}</p>}
                <FileButton file={pick(d.files, r.file)} v={r.version} />
                {r.decision && (
                  <div className="decisionText">
                    <strong><MemberLink u={r.decision.by} /></strong> ·{" "}
                    {stamp(r.decision.at)}
                    <p className="prose">{r.decision.note}</p>
                  </div>
                )}
              </section>
            ))
            .reverse()}
        </div>
      )}
      <h3 className="logTitle">Task history</h3>
      {t.history.map((h, i) => (
        <div className="item historyEvent" key={i}>
          <Avatar link u={h.by} s={22} />
          <span>
            {h.text}
            <small>
              <MemberLink u={h.by} /> · {stamp(h.at)}
            </small>
          </span>
          {process.env.KHP_AUTH && h.undoRequest && (
            <Btn disabled={busy} onClick={() => send({op:"previewUndo", task:t.id, original:h.undoRequest})}>
              Review undo
            </Btn>
          )}
        </div>
      ))}
      {!t.history.length && <p>No changes recorded yet.</p>}
    </>
  );
}

function approvalLine(d, t) {
  const p = pick(d.projects, t.project);
  return p?.approvers?.map(name).join(", ") || "Project admin";
}
function reviewLine(d, t) {
  const p = pick(d.projects, t.project);
  return p?.managers
    ?.filter((u) => !p.approvers.includes(u))
    .map(name)
    .join(", ");
}
function Delivery({ t, edit, activity }) {
  const { d, open, busy } = use(),
    rounds = deliveries(t),
    r = rounds.at(-1),
    evidence = process.env.KHP_AUTH && r?.record ? r : t,
    file = pick(d.files, evidence.file);
  const submitted = t.review === "Submitted",
    changes = t.review === "Changes requested",
    approved = t.review === "Approved",
    reviewing=d.browserDemo?assignedReviewer(d,t):manager,
    canSubmit=edit && (!d.browserDemo||t.owner===d.user);
  const launch = (mode) => open(mode, { task: t.id, round: r?.id });
  return (
    <section id="delivery" className="panel box detailSection">
      <div className="between wrap">
        <h2>Delivery</h2>
        {t.review && <Badge value={t.review} />}
      </div>
      {!!r && (
        <div className="row">
          <button className="roundLink" onClick={activity}>
            Delivery {rounds.length} <ChevronRight size={13} />
          </button>
          {r.by && <MemberLink u={r.by} />}
        </div>
      )}
      {r?.note && t.review && <p className="prose">{r.note}</p>}
      {r?.source && <SourceButton r={r.source} />}
      {file && (
        <>
          <FileButton file={file} v={evidence.version} />
          {evidence.version < file.versions.length && (
            <button
              className="inlineAction"
              onClick={() => open("File details", { file: file.id })}
            >
              Newer file available · v{file.versions.length}
            </button>
          )}
        </>
      )}
      {r?.decision && t.review && (
        <div className="decisionText">
          <strong><MemberLink u={r.decision.by} /></strong> · {stamp(r.decision.at)}
          <p className="prose">{r.decision.note}</p>
        </div>
      )}
      {submitted && (
        <small>
          {reviewLine(d, t) && (
            <>
              {reviewLine(d, t)} · Review
              <br />
            </>
          )}
          {approvalLine(d, t)} · Final approval
        </small>
      )}
      {!submitted && !approved && canSubmit && (!t.due || !t.owner) && <small>Assign an owner and due date to submit this delivery.</small>}
      {!submitted && !approved && canSubmit && t.due && t.owner && (
        <Btn
          className="primary"
          icon={Send}
          disabled={busy}
          onClick={() => launch("Submit delivery")}
        >
          {changes || rounds.length ? "Submit revision" : "Submit for review"}
        </Btn>
      )}
      {approved && d.browserDemo && reviewing && pick(d.projects,t.project)?.done!==t.phase && (
        <Btn onClick={() => launch("Request changes")}>Return with feedback</Btn>
      )}
      {submitted && reviewing && (
        <>
          {(d.browserDemo || d.rights.includes("approve")) && (
            <Btn
              className="primary"
              icon={CheckCircle2}
              onClick={() => launch("Final approval")}
            >
              Final approval
            </Btn>
          )}
          <Btn onClick={() => launch("Request changes")}>Request changes</Btn>
        </>
      )}
      {approved && edit && (
        <small>
          Approved for this delivery. Completion is tracked by phase.
        </small>
      )}
      {!edit && !submitted && !t.review && !file && (
        <small>No delivery yet.</small>
      )}
      {!!rounds.length && (
        <button className="inlineAction" onClick={activity}>
          <History size={14} />
          Delivery history
        </button>
      )}
    </section>
  );
}
function Metadata({ t, p, edit }) {
  const { send, busy, open, d, desk } = use();
  const supervisor = (t.studioSupervisor ?? desk.local.plans?.[t.id]?.supervisor) ||
    d.spaces["p:" + p.id]?.settings.supervisor;
  const additional = (t.studioAssignees || []).filter((k) =>
    k !== t.owner && p.participants.includes(k));
  const pending = pendingExtension(t),
    last = t.extensions?.at(-1);
  const launch = (type) => open(type, { task: t.id, request: pending?.id });
  const canRequest =
    edit && t.due && p.done !== t.phase && t.review !== "Approved";
  return (
    <section className="panel box detailSection" id="deadline">
      <h2>Details</h2>
      <dl className="metaList">
        <dt>
          <UserRound />
          Assignee
        </dt>
        <dd className="row">
          <Avatar link u={t.owner} s={21} />
          <MemberLink u={t.owner} />
        </dd>
        {additional.length > 0 && (
          <>
            <dt><UserRound />Additional assignees</dt>
            <dd><MemberNames ids={additional}/></dd>
          </>
        )}
        {supervisor && p.participants.includes(supervisor) && (
          <>
            <dt><UserRound />Supervisor</dt>
            <dd><MemberLink u={supervisor} /></dd>
          </>
        )}
        <dt>
          <Columns3 />
          Phase
        </dt>
        <dd>
          {edit ? (
            <select
              aria-label="Task phase"
              disabled={busy}
              value={t.phase}
              onChange={(e) =>
                send(
                  {
                    op: "move",
                    task: t.id,
                    project: t.project,
                    phase: e.target.value,
                  },
                  "Phase updated",
                )
              }
            >
              {p.phases.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          ) : (
            <Badge value={t.phase} />
          )}
        </dd>
        <dt>
          <Flag />
          Priority
        </dt>
        <dd>{t.priority || "Normal"}</dd>
        <dt>
          <CalendarDays />
          Start
        </dt>
        <dd>{dates(t.start)}</dd>
        <dt>
          <Clock />
          Deadline
        </dt>
        <dd
          className={
            t.due && t.due < day() && p.done !== t.phase && !t.review
              ? "red"
              : ""
          }
        >
          {dates(t.due)}
          {t.due === day() ? " · Today" : ""}
        </dd>
      </dl>
      {pending ? (
        <div className="extensionNote">
          <Badge value="Extension pending" />
          <p>
            <strong><MemberLink u={pending.by} /></strong> requested {dates(pending.to)}.
          </p>
          <p className="prose">{pending.reason}</p>
          {pending.by === id && (
            <small>
              Waiting for{" "}
              {p.managers
                .filter((k) => k !== id)
                .map(name)
                .join(" or ")}
            </small>
          )}
          {manager && pending.by !== id && (
            <Btn onClick={() => launch("Review extension")}>
              Review extension
            </Btn>
          )}
          {pending.by === id && (
            <Btn onClick={() => launch("Withdraw extension")}>
              Withdraw extension
            </Btn>
          )}
        </div>
      ) : (
        <>
          {last && (
            <div className="decisionText">
              <strong>Extension {last.status.toLowerCase()}</strong> ·{" "}
              {dates(last.from)} → {dates(last.to)}
              {last.decision?.note &&
                last.decision.at !== deliveries(t).at(-1)?.decision?.at && (
                  <p className="prose">{last.decision.note}</p>
                )}
            </div>
          )}
          {canRequest && (
            <button
              className="inlineAction"
              onClick={() =>
                launch(manager ? "Extend deadline" : "Request extension")
              }
            >
              <Clock3 size={14} />
              {manager ? "Extend deadline" : "Request extension"}
            </button>
          )}
        </>
      )}
    </section>
  );
}

import { ProductionSummary } from "./qboard-flow";
export function TaskPage() {
  const { d, p, sub, anchor, go, open, say, feed, send, unread, assistant } = use();
  const t = pick(d.tasks, sub);
  const [tab, set] = useViewSetting("taskTab", "Comments");
  const section = useRef(null);
  const read = feed.filter(
    (f) => f.task === sub && !f.comment && !d.read.includes(f.id),
  );
  useEffect(() => {
    if (t && p?.id === t.project && read.length && !assistant.current?.isCitation(t.id))
      send({ op: "read", ids: read.map((r) => r.id) });
  }, [t?.id, anchor]);
  function showHistory() {
    set("History");
    requestAnimationFrame(() =>
      section.current?.scrollIntoView({ block: "nearest" }),
    );
  }
  useEffect(() => {
    if (["deadline", "delivery"].includes(anchor))
      requestAnimationFrame(() =>
        document.getElementById(anchor)?.scrollIntoView({ block: "nearest" }),
      );
  }, [anchor]);
  if (!t || !p || t.project !== p.id)
    return (
      <>
        <Empty>Task unavailable.</Empty>
        <Btn onClick={() => go("Projects")}>Projects</Btn>
      </>
    );
  const edit = manager || t.owner === id;
  const comments = commentsOn(d, t);
  const prev = history.state?.recordOrigin;
  const back = () => (prev ? history.back() : go("Projects", p.id, "Tasks"));
  const done = p.done === t.phase;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        location.origin + location.pathname + "#/" + taskRoute(t).join("/"),
      );
      say("Task link copied · Project access required");
    } catch {
      say("Copy the task address from your browser.");
    }
  };
  return (
    <div className="taskPage">
      <div className="between taskTop">
        <button className="row backLink" onClick={back}>
          <ArrowLeft size={15} />
          <span>{prev || p.name + " tasks"}</span>
        </button>
        <div className="row">
          <AskButton task={t} />
          <OpenBoard project={p.id} />
          <Btn
            icon={Link2}
            className="ghost"
            label="Copy task link"
            onClick={copy}
          />
          <Btn onClick={() => open("Production plan", { task: t.id })}>
            Production plan
          </Btn>
          {edit && !done && (
            <Btn onClick={() => open("Reschedule", { task: t.id })}>
              Reschedule
            </Btn>
          )}
          {edit && (
            <Btn
              icon={Pencil}
              onClick={() => open("Edit task", { task: t.id })}
            >
              Edit task
            </Btn>
          )}
        </div>
      </div>
      <div className="taskTitleBlock">
        <h1>
          <TaskSymbol task={t} />
          {t.title}
        </h1>
        <div className="row wrap">
          <span className="row taskLocation">
            <Folder size={14} />
            <ProjectLocation project={p.id} />
          </span>
          <span className="metaSep" />
          <Badge value={t.phase} />
          {t.review && t.review !== t.phase && <Badge value={t.review} />}
          <MessageSource requestKey={t.requestKey} project={t.project} />
          <small>
            {done ? "Completed" : t.due ? "Due " + dates(t.due) : "Unscheduled"}
          </small>
        </div>
        <div className="taskJumps">
          <button
            onClick={() => {
              set("Comments");
              requestAnimationFrame(() =>
                section.current?.scrollIntoView({ block: "start" }),
              );
            }}
          >
            <MessageCircle size={13} />
            Comments {comments.length}
            {comments.some((m) => unread.includes(m)) && <i className="dot" />}
          </button>
          <button
            onClick={() =>
              document
                .getElementById("deadline")
                ?.scrollIntoView({ block: "start" })
            }
          >
            Details
          </button>
          <button
            onClick={() =>
              document
                .getElementById("delivery")
                ?.scrollIntoView({ block: "start" })
            }
          >
            Delivery
          </button>
        </div>
      </div>
      <ProductionSummary task={t} />
      <div className="taskLayout">
        <div className="stack taskMain">
          {t.description || t.blocked || t.checks?.length || edit ? (
            <section className="panel box taskBrief">
              {t.blocked && (
                <div className="blockedStrip">
                  <AlertCircle size={15} />
                  Blocked · {t.blocked}
                </div>
              )}
              {t.description ? (
                <>
                  <h3>Description</h3>
                  <p className="prose">{t.description}</p>
                </>
              ) : (
                edit && (
                  <button
                    className="inlineAction"
                    onClick={() => open("Edit task", { task: t.id })}
                  >
                    <Plus size={14} />
                    Add description
                  </button>
                )
              )}
              <Checklist t={t} edit={edit} />
            </section>
          ) : null}
          <TaskPictures task={t} />
          <TaskReferences task={t} />
          {process.env.KHP_AUTH && <TaskDependencies key={t.id+t.record.version} t={t}/>}
          <section ref={section} className="panel box taskTalk">
            <div className="tabs" aria-label="Task sections">
              {["Comments", "Files & links", "History"].map((k) => (
                <button
                  key={k}
                  className={tab === k ? "active" : ""}
                  onClick={() => set(k)}
                >
                  {k}
                  {k === "Comments" && <em>{comments.length}</em>}
                </button>
              ))}
            </div>
            {tab === "Comments" ? (
              <Comments t={t} comments={comments} anchor={anchor} />
            ) : tab === "History" ? (
              <Activity t={t} />
            ) : (
              <Related t={t} comments={comments} />
            )}
          </section>
        </div>
        <div className="stack taskSide">
          <Metadata t={t} p={p} edit={edit} />
          <Delivery t={t} edit={edit} activity={showHistory} />
          <div className="taskShortcuts">
            <button
              className="inlineAction"
              onClick={() => go("Messages", p.id)}
            >
              <MessageCircle size={15} />
              Project messages
            </button>
            <button
              className="inlineAction"
              onClick={() =>
                open("New request", { kind: "Bug report", task: t.id })
              }
            >
              <Flag size={14} />
              Report an issue
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

import { startAfterApproval } from "./qboard-model.mjs";
import { taskAction } from "./desk-data.mjs";
export function ExtensionForm() {
  const { d, modal: m, send, show, busy, desk, say } = use();
  const proposal = desk.local.ranges?.[m.task];
  const t = pick(d.tasks, m.task),
    x = pendingExtension(t);
  const [date, set] = useState(""),
    [reason, write] = useState(""),
    isReview = m.type === "Review extension",
    withdraw = m.type === "Withdraw extension";
  const earliest = addDays(
    t.due >= day() ? t.due : day(),
    t.due >= day() ? 1 : 0,
  );
  async function decide(status) {
    const out = await send(
      {
        op: "extension",
        task: t.id,
        requestId: m.request,
        status,
        to: date,
        reason,
      },
      status === "Requested"
        ? "Extension requested"
        : status === "Extended" || status === "Approved"
          ? "Deadline updated"
          : "Request " + status.toLowerCase(),
    );
    if (!process.env.KHP_AUTH && out && proposal && m.request === proposal.request) {
      if (status === "Approved") {
        const latest = pick(out.tasks, t.id),
          patch = startAfterApproval(latest, proposal, m.request);
        if (patch) {
          const saved = await send(
            taskAction(latest, patch),
            "Dates updated",
            null,
            crypto.randomUUID(),
            undefined,
            out.contentRev,
          );
          if (!saved)
            say("Deadline approved. Reopen the task to check the start.");
        }
      }
      await desk.put("ranges", t.id, null, "closed request", true);
    }
    if (out) show(null);
  }
  if (m.request !== x?.id)
    return <p>This request has changed. Close to see its current status.</p>;
  return (
    <div className="stack">
      <div>
        <h3>{t.title}</h3>
        <p>Current deadline · {dates(t.due)}</p>
      </div>
      {x ? (
        <div className="assignedTo">
          <strong>
            <MemberLink u={x.by} /> requested {dates(x.to)}
          </strong>
          <p className="prose">{x.reason}</p>
          {process.env.KHP_AUTH && x.start !== t.start && <p>Proposed start · {x.start ? dates(x.start) : "No start date"}</p>}
          {!process.env.KHP_AUTH && proposal?.request === x.id && (
            <p>Proposed start · {dates(proposal.start)}</p>
          )}
        </div>
      ) : (
        <Field label="New deadline">
          <input
            type="date"
            min={earliest}
            value={date}
            onChange={(e) => set(e.target.value)}
          />
        </Field>
      )}
      {!withdraw && (
        <Field
          label={isReview ? "Decision note · required to decline" : "Reason"}
        >
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => write(e.target.value)}
            placeholder={
              isReview ? "Share your decision" : "Why is more time needed?"
            }
          />
        </Field>
      )}
      <small>
        {isReview
          ? "Approval updates the task and calendar."
          : withdraw
            ? "The current deadline will stay in place."
            : manager
              ? "The schedule will update immediately. The assignee can see your reason."
              : pick(d.projects, t.project)
                  .managers.filter((u) => u !== id)
                  .map(name)
                  .join(" or ") +
                " can decide. The current deadline stays in place until approval."}
      </small>
      <div className="row end wrap">
        <Btn className="ghost" onClick={() => show(null)}>
          Cancel
        </Btn>
        {isReview && (
          <Btn
            disabled={busy || !reason.trim()}
            onClick={() => decide("Declined")}
          >
            Decline
          </Btn>
        )}
        <Btn
          className="primary"
          disabled={
            busy || (!x && (!reason.trim() || !date || date < earliest))
          }
          onClick={() =>
            decide(
              isReview
                ? "Approved"
                : withdraw
                  ? "Withdrawn"
                  : manager
                    ? "Extended"
                    : "Requested",
            )
          }
        >
          {isReview
            ? "Approve extension"
            : withdraw
              ? "Withdraw request"
              : manager
                ? "Extend deadline"
                : "Send request"}
        </Btn>
      </div>
    </div>
  );
}
export function DeliveryForm() {
  const { d, modal: m, busy, send, show } = use();
  const t = pick(d.tasks, m.task),
    rounds = deliveries(t),
    r = rounds.at(-1),
    submitting = m.type === "Submit delivery",
    revision = m.type === "Request changes";
  const [note, write] = useState(""),
    [due, date] = useState("");
  const [error,fail] = useState("");
  const canUpload = !process.env.KHP_AUTH || !!pick(d.projects,t.project)?.summary?.can_upload;
  const evidence = process.env.KHP_AUTH && r?.record && (!submitting || r.file) ? r : t;
  const [selected, select] = useState(evidence.file || ""),
    f = pick(d.files, selected);
  const [v, setVersion] = useState(evidence.version || f?.versions.length || 1);
  const takes = submitting ? deliveryTakes(d, t) : [];
  const [takeKey, chooseTake] = useState(
    m.take ? refKey(m.take) : takes[0] ? refKey(takes[0]) : "",
  );
  const [mode, setMode] = useState(m.take ? "SceneFlow take" : "Saved file"),
    [upload, setFile] = useState(null);
  const take =
    mode === "SceneFlow take" && takes.find((x) => refKey(x) === takeKey);
  const request = useRef(crypto.randomUUID());
  const minDate = t.due && t.due >= day() ? addDays(t.due, 1) : day();
  const input = useRef();
  async function submit(e) {
    e.preventDefault();
    fail("");
    const status = submitting
      ? "Submitted"
      : revision
        ? "Changes requested"
        : "Approved";
    const data = await send(
      upload
        ? {
            op: "upload",
            project: t.project,
            name: upload.name,
            file: mode === "New revision" ? f.id : undefined,
            delivery: { task: t.id, note },
          }
        : {
            op: "review",
            task: t.id,
            status,
            note,
            round: m.round,
            due,
            file: take ? take.file : selected,
            version: take ? take.version : v,
            take: take || undefined,
          },
      submitting ? "Delivery " + (rounds.length + 1) + " submitted" : status,
      upload,
      request.current,
      process.env.KHP_AUTH ? fail : undefined,
    );
    if (data) show(null);
  }
  if (m.round !== r?.id || (mode === "SceneFlow take" && !take))
    return <p>Submission changed. Close to check the latest delivery.</p>;
  return (
    <form className="stack" onSubmit={submit}>
      <div>
        <h3>{t.title}</h3>
        <small>
          {submitting
            ? "Delivery " + (rounds.length + 1) + " · " + name(t.owner)
            : "Delivery " + rounds.length + (r?.by ? " · " + name(r.by) : "")}
        </small>
      </div>
      {submitting ? (
        <>
          <Field label="Delivery source">
            <Select
              value={mode}
              options={[
                "Saved file",
                ...(takes.length ? ["SceneFlow take"] : []),
                ...(canUpload && evidence.file && (!process.env.KHP_AUTH || pick(d.files, evidence.file)) ? ["New revision"] : []),
                ...(canUpload ? ["New file"] : []),
              ]}
              onChange={(v) => {
                setMode(v);
                select(evidence.file || "");
                setVersion(evidence.version || 1);
                setFile(null);
              }}
            />
          </Field>
          {!canUpload && <small>Use a saved file or a note. New uploads require project upload permission.</small>}
          {take ? (
            <>
              <Field label="Current shot">
                <Select
                  value={takeKey}
                  onChange={chooseTake}
                  options={takes.map((x) => [
                    refKey(x),
                    pick(d.boards, x.id).name +
                      " · " +
                      x.shot +
                      " · V" +
                      x.take,
                  ])}
                />
              </Field>
              <video
                className="takePreview"
                controls
                playsInline
                preload="metadata"
                src={fileUrl(pick(d.files, take.file), take.version)}
              />
              <small>
                {pick(d.files, take.file).name} · File v{take.version} · The
                reviewer receives this saved version.
              </small>
              {r?.file === take.file && r.version === take.version && (
                <small className="red">
                  This is the same file as the last delivery. To send a new
                  take, add a version in SceneFlow first.
                </small>
              )}
            </>
          ) : mode === "Saved file" ? (
            <>
              <Field label="Project file">
                <Select
                  first="No attachment"
                  options={d.files
                    .filter((f) => f.project === t.project)
                    .map((f) => [f.id, f.name])}
                  value={selected}
                  onChange={(file) => {
                    select(file);
                    setVersion(pick(d.files, file)?.versions.length || 1);
                  }}
                />
              </Field>
              {f && (
                <Field label="Revision">
                  <Select
                    value={v}
                    options={f.versions
                      .map((entry, i) => [
                        i + 1,
                        "v" +
                          (i + 1) +
                          " · " +
                          name(entry.owner) +
                          (i === f.versions.length - 1 ? " · Latest" : ""),
                      ])
                      .reverse()}
                    onChange={(v) => setVersion(Number(v))}
                  />
                </Field>
              )}
              {f && v < f.versions.length && (
                <small className="red">
                  You selected an older revision. The latest is v
                  {f.versions.length}.
                </small>
              )}
              {f && r && r.file === f.id && r.version === v && (
                <small>
                  This is the previous delivery’s file. Select New revision to
                  upload an updated copy.
                </small>
              )}
            </>
          ) : (
            <>
              <small>
                {mode === "New revision" ? (
                  "Save as " + f.name + " · v" + (f.versions.length + 1)
                ) : (
                  <>
                    Save in <ProjectLocation project={t.project} /> / Files
                  </>
                )}
              </small>
              <input
                type="file"
                aria-label="Upload delivery file"
                required
                ref={input}
                onChange={(e) => setFile(e.target.files[0] || null)}
              />
            </>
          )}
          <small>
            {reviewLine(d, t) && <>Review by {reviewLine(d, t)}. </>}Final
            approval by {approvalLine(d, t)}. The task stays in its current
            phase.
          </small>
        </>
      ) : (
        <>
          {(f || (process.env.KHP_AUTH && (r?.note || r?.record?.file_name))) && (
            <div className="assignedTo">
              {(f || r?.record?.file_name) && <strong>
                {f?.name || r.record.file_name} · v{evidence.version}
              </strong>}
              {r?.note && <p className="prose">{r.note}</p>}
            </div>
          )}
          {revision && t.due && !pendingExtension(t) && (
            <Field label="Revised deadline · optional">
              <input
                type="date"
                min={minDate}
                value={due}
                onChange={(e) => date(e.target.value)}
              />
            </Field>
          )}
          {revision && pendingExtension(t) && (
            <small>
              Decide the existing extension separately from this review.
            </small>
          )}
          {!revision && (
            <small>
              Give final approval for this delivery. The task stays in its
              current phase.
            </small>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <Field
        label={
          revision
            ? "Changes required"
            : submitting
              ? !selected && mode === "Saved file"
                ? "Delivery note · required without a file"
                : "Delivery note"
              : "Review note · optional"
        }
      >
        <textarea
          rows={3}
          placeholder={
            revision
              ? "What needs to change?"
              : submitting
                ? "What should the reviewer look at?"
                : "Add feedback"
          }
          required={
            revision || (submitting && !selected && mode === "Saved file")
          }
          value={note}
          onChange={(e) => write(e.target.value)}
        />
      </Field>
      <div className="row end">
        <Btn className="ghost" disabled={busy} onClick={() => show(null)}>
          Cancel
        </Btn>
        <button
          disabled={
            busy ||
            ((revision || (submitting && !selected && mode === "Saved file")) &&
              !note.trim()) ||
            (["New revision", "New file"].includes(mode) && !upload)
          }
          className="btn primary"
        >
          {busy
            ? "Saving…"
            : submitting
              ? "Submit delivery"
              : revision
                ? "Request changes"
                : "Approve delivery"}
        </button>
      </div>
    </form>
  );
}
