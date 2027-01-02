import { ProjectLocation } from "./project-navigation";
import { cardMessageRoute, cardSource } from "./module-threads.mjs";
import { messageTitle } from "./message-preview.mjs";
import { draftTaskFields, messageWork } from "./message-task.mjs";
import { moduleLabel } from "./module-model.mjs";
import { describe, sourceRoute, refKey, tools } from "./creative-links.mjs";
import React, { useState, useEffect, useRef } from "react";
import {
  AtSign,
  Reply,
  File,
  CheckSquare,
  Palette, PencilRuler,
  Clapperboard,
  BookOpen,
  Upload,
  X,
  Plus,
  Paperclip,
  RefreshCw,
  Send,
} from "lucide-react";
import {
  use,
  id,
  pick,
  name,
  Avatar,
  Btn,
  Select,
  size,
  matches,
  pathOf,
  MemberLink,
} from "./shared";
import {
  messageLinks,
  destinations,
  audience,
} from "./model.mjs";
import { people } from "./shared";
import { mentionTokens } from "./task-work.mjs";
import { MediaButton } from "./message-tools";
const linkIcons = {
  File: File,
  Task: CheckSquare,
  Moodboard: Palette,
  Canvas: PencilRuler,
  Cutroom: BookOpen,
  SceneFlow: Clapperboard,
};
function linkRecord(d, ref) {
  return pick(
    ref.kind === "File" ? d.files : ref.kind === "Task" ? d.tasks : d.boards,
    ref.id,
  );
}
function linkText(d, ref) {
  if (tools.includes(ref.kind)) return describe(d, ref).label;
  const item = linkRecord(d, ref);
  return item
    ? (item.title || item.name) + (ref.version ? " · v" + ref.version : "")
    : "Unavailable";
}
function MessageBody({ message: m, task = undefined }) {
  const { d, open, go, desk } = use();
  const card = cardSource(m);
  const parts = mentionTokens(
    card?.text ?? m.text,
    audience(d.projects, m.project, d.teams),
    people,
  );
  const source = pick(d.tasks, m.taskId);
  const links = messageLinks(m).filter(
    (l) => !(task && l.kind === "Task" && l.id === task),
  );
  const quoted =
    m.replyTo && m.replyTo !== m.parent && pick(m.discussion ? d.comments || [] : d.posts, m.replyTo);
  const work = messageWork(d, desk.local, m).filter(({ task: item }) =>
    !item || (item.id !== task && item.id !== m.taskId &&
      !links.some((link) => link.kind === "Task" && link.id === item.id)),
  );
  return (
    <>
      {source && source.id !== task && (
        <button
          className="originLink"
          onClick={() =>
            open("Task details", { task: source.id, anchor: m.id })
          }
        >
          <CheckSquare size={13} />
          {source.title}
        </button>
      )}
      {quoted && (
        <small className="quoted">
          <Reply size={12} />
          <MemberLink u={quoted.author} /> · {messageTitle(quoted)}
        </small>
      )}
      {m.text && (
        <p>
          {parts.map((part, i) =>
            typeof part === "object" ? <mark key={i}><MemberLink u={part.id}>{part.label}</MemberLink></mark> : part,
          )}
        </p>
      )}
      {m.restricted && <small>Project attachment unavailable</small>}
      {(links.length > 0 || work.length > 0) && (
        <div className="references">
          {work.map(({ task: item, draft }) => (
            <button
              type="button"
              key={(item || draft).id}
              className="reference"
              disabled={!!draft && !d.projects.length}
              onClick={() => item
                ? open("Task details", { task: item.id })
                : open("New task", draftTaskFields(d, desk.local, draft))}
            >
              <CheckSquare size={15} />
              <span>{item
                ? "Task · " + item.title + " · " + item.phase
                : "Unassigned · " + draft.title}</span>
            </button>
          ))}
          {links.map((ref, i) => {
            const comment = ref.kind === "Moodboard" && card?.board === ref.id;
            const Icon = linkIcons[ref.kind],
              item = linkRecord(d, ref),
              studio = m.studioSource?.board === ref.id ? m.studioSource : null;
            if (!item) return process.env.KHP_AUTH ? <small key={i}>Project attachment unavailable</small> : null;
            const sourceLabel = item.canvas ? "Canvas" : studio?.label || ref.kind;
            return (
              <button
                className="reference"
                title={
                  sourceLabel + " · " + pathOf(d, item.project)
                }
                key={i}
                onClick={() =>
                  ref.kind === "File"
                    ? open("File details", { file: ref.id, v: ref.version })
                    : ref.kind === "Task"
                      ? open("Task details", { task: ref.id })
                      : comment
                        ? go(...cardMessageRoute(item.project, card))
                        : go(...(studio?.route || sourceRoute(d, ref)))
                }
              >
                <Icon size={15} />
                <span>
                  {ref.kind === "Task"
                    ? "Task · "
                    : ref.kind === "File"
                      ? ""
                      : sourceLabel + " · "}
                  {comment ? item.name + " · Open comment" : studio?.title || linkText(d, ref)}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
// Keep unsent file selections while switching threads in this tab. Never persist local bytes.
const composeCache = new Map();
const unsent = new Map();
export function clearComposers() { composeCache.clear(); unsent.clear(); }
function Composer({
  target,
  parent = undefined,
  reply = undefined,
  stop = undefined,
  submitted,
  taskId = undefined,
  initialLink = undefined,
}) {
  const { d, send, say, busy } = use();
  const folders = destinations(d.projects, target, d.teams);
  const textOnly = target.startsWith("dm:") && !folders.length;
  const project = pick(d.projects, target);
  const draftKey =
    "draft/" +
    id +
    "/" +
    target +
    "/" +
    (taskId ? "task/" + taskId + "/" : "") +
    (reply?.id || parent || (initialLink ? refKey(initialLink) : ""));
  const [draft, text] = useState(() => (process.env.KHP_AUTH ? unsent.get(draftKey) : localStorage.getItem(draftKey)) || ""),
    [links, attach] = useState(
      () =>
        composeCache.get(draftKey)?.links || (initialLink ? [initialLink] : []),
    ),
    [files, queue] = useState(() => composeCache.get(draftKey)?.files || []),
    [kind, panel] = useState(""),
    [q, filter] = useState(""),
    [folder, choose] = useState(
      project?.id || composeCache.get(draftKey)?.folder || "",
    ),
    [saving, start] = useState(false),
    [over, drag] = useState(false),
    [mention, suggest] = useState(null),
    [cursor, point] = useState(0);
  const picker = useRef(),
    input = useRef(),
    req = useRef(crypto.randomUUID());
  useEffect(() => {
    if (files.length || links.length)
      composeCache.set(draftKey, { links, files, folder });
    else composeCache.delete(draftKey);
  }, [draftKey, links, files, folder]);
  const dest = pick(folders, folder);
  const members = audience(d.projects, target, d.teams).filter((k) => k !== id);
  const matchesPeople = members.filter((k) =>
    matches(name(k), mention?.term || ""),
  );
  function save(v) {
    text(v);
    if (process.env.KHP_AUTH) {
      if (v) unsent.set(draftKey, v);
      else unsent.delete(draftKey);
    } else localStorage.setItem(draftKey, v);
  }
  function detect(el) {
    const end = el.selectionStart,
      found = el.value.slice(0, end).match(/(?:^|\s)@([\p{L}\d._-]*)$/u);
    suggest(
      found
        ? { from: end - found[1].length - 1, to: end, term: found[1] }
        : null,
    );
    point(0);
  }
  function write(v, from, to) {
    const next = draft.slice(0, from) + v + draft.slice(to);
    save(next);
    suggest(null);
    requestAnimationFrame(() => {
      if (input.current) {
        input.current.focus();
        input.current.setSelectionRange(from + v.length, from + v.length);
        detect(input.current);
      }
    });
  }
  function pickMember(k) {
    write("@" + name(k) + " ", mention.from, mention.to);
  }
  function toggle(which) {
    suggest(null);
    filter("");
    panel(kind === which ? "" : which);
  }
  function stage(list) {
    drag(false);
    if (!dest) {
      panel("File");
      say("Choose a shared project folder first.");
      return;
    }
    const additions = [];
    for (const file of list) {
      if (!file.size || file.size > 100 * 1024 * 1024) {
        say("Use a nonempty file up to 100 MB.");
        continue;
      }
      if (
        [...files, ...additions].some(
          (x) => x.file.name.toLowerCase() === file.name.toLowerCase(),
        )
      )
        continue;
      if (
        d.files.some(
          (x) =>
            x.project === folder &&
            x.name.toLowerCase() === file.name.toLowerCase(),
        )
      ) {
        say(
          "File already exists. Choose the saved file or upload a revision from Files.",
        );
        panel("File");
        filter(file.name);
        continue;
      }
      additions.push({ file, key: crypto.randomUUID() });
    }
    if (additions.length) {
      queue([...files, ...additions]);
      panel("");
      input.current?.focus();
    }
  }
  const items = (
    kind === "Task"
      ? d.tasks
      : kind === "File"
        ? d.files
        : d.boards.filter((b) => !b.checkingCanvas && !b.canvasError && (b.canvas?"Canvas":b.type) === kind)
  ).filter(
    (x) =>
      x.project === folder &&
      x.id !== taskId &&
      matches(x.name || x.title, q) &&
      !links.some((l) => l.id === x.id),
  );
  const ready = !!(draft.trim() || files.length || links.length);
  async function submit() {
    if (!ready || saving || busy) return;
    if ((links.length || files.length) && !dest) {
      say("Select an accessible project folder.");
      return;
    }
    start(true);
    const refs = [...links];
    let rev = d.contentRev;
    let received;
    try {
      for (const item of files) {
        const data = await send(
          { op: "upload", project: folder, name: item.file.name, rev },
          null,
          item.file,
          item.key,
        );
        if (!data) return;
        rev = data.contentRev;
        if (process.env.KHP_AUTH) received = data.files;
        const saved = data.files.find(
          (x) => process.env.KHP_AUTH ? x.id === data.transfer?.file_id : x.project === folder && x.name === item.file.name,
        );
        if (!saved) {
          say("Check the project folder before retrying.");
          return;
        }
        const version = process.env.KHP_AUTH ? saved.versions.findIndex(v => v.id === data.transfer.version_id) + 1 : 1;
        if (!version) {
          say("Reopen the project to check the uploaded revision.");
          return;
        }
        refs.push({ kind: "File", id: saved.id, version, ...(process.env.KHP_AUTH ? {versionId:data.transfer.version_id} : {}) });
        attach([...refs]);
        queue((prev) => prev.filter((x) => x.key !== item.key));
      }
      const result = await send(
        {
          op: "post",
          project: target,
          taskId,
          replyTo: reply?.id,
          parent,
          folder,
          links: refs,
          ...(process.env.KHP_AUTH && received ? { received } : {}),
          text: draft,
        },
        null,
        null,
        req.current,
        undefined,
        rev,
      );
      if (result) {
        req.current = crypto.randomUUID();
        composeCache.delete(draftKey);
        save("");
        attach([]);
        panel("");
        suggest(null);
        submitted(result.commentId || result.posts.at(-1)?.id);
      }
    } finally {
      start(false);
    }
  }
  function keys(e) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape" && (mention || kind)) {
      e.stopPropagation();
      e.preventDefault();
      suggest(null);
      panel("");
      return;
    }
    if (mention && matchesPeople.length) {
      if (["ArrowDown", "ArrowUp"].includes(e.key)) {
        e.preventDefault();
        point(
          (cursor + (e.key === "ArrowUp" ? -1 : 1) + matchesPeople.length) %
            matchesPeople.length,
        );
        return;
      }
      if (["Enter", "Tab"].includes(e.key)) {
        e.preventDefault();
        pickMember(matchesPeople[cursor] || matchesPeople[0]);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }
  useEffect(() => {
    if (reply) input.current?.focus();
  }, [reply]);
  useEffect(() => {
    if (input.current) {
      input.current.style.height = "auto";
      input.current.style.height =
        Math.min(126, input.current.scrollHeight) + "px";
    }
  }, [draft]);
  useEffect(() => {
    if (mention || kind) {
      const box = input.current?.closest(".writeBox");
      box
        ?.querySelector('[aria-selected="true"]')
        ?.scrollIntoView({ block: "nearest" });
      if (taskId) box?.scrollIntoView({ block: "nearest" });
    }
  }, [mention, cursor, kind]);
  const hasAttachments = !!(links.length || files.length);
  const types = ["File", "Task", ...tools, ...(d.boards.some(b=>b.canvas && (!folder || b.project===folder)) ? ["Canvas"] : [])];
  return (
    <div
      className={"writeBox" + (over ? " drag" : "")}
      onDragOver={(e) => {
        e.preventDefault();
        drag(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) drag(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        drag(false);
        if (!saving) stage(e.dataTransfer.files);
      }}
    >
      {reply && (
        <div className="respond">
          <span>
            <strong>Replying to <MemberLink u={reply.author} /></strong> ·{" "}
            {messageTitle(reply)}
          </span>
          <Btn icon={X} className="ghost" label="Cancel reply" onClick={stop} />
        </div>
      )}
      <fieldset disabled={saving}>
        {kind && (
          <div className="attachPanel">
            <div className="between">
              <strong>
                {kind === "File" ? "Project files" : "Link " + moduleLabel(kind)}
              </strong>
              <Btn
                icon={X}
                className="ghost"
                label="Close links"
                onClick={() => panel("")}
              />
            </div>
            {project ? (
              <small>
                <ProjectLocation project={project.id} />
                {kind === "File" ? " / Files" : ""}
              </small>
            ) : !folders.length ? (
              <small>No project folder is shared by everyone here.</small>
            ) : hasAttachments ? (
              <small>
                <ProjectLocation project={dest?.id} />
              </small>
            ) : (
              <Select
                label="Project folder"
                first="Choose a shared project"
                value={folder}
                options={folders.map((p) => [p.id, p.path])}
                onChange={choose}
              />
            )}
            {dest && (
              <>
                <div className="row">
                  {kind === "File" && (
                    <Btn icon={Upload} onClick={() => picker.current.click()}>
                      Upload
                    </Btn>
                  )}
                  <input
                    placeholder={"Find " + kind.toLowerCase() + "…"}
                    value={q}
                    onChange={(e) => filter(e.target.value)}
                  />
                </div>
                <div className="linkItems">
                  {items.map((x) => (
                    <button
                      key={x.id}
                      onClick={() => {
                        attach([
                          ...links,
                          { kind:kind==="Canvas"?"Moodboard":kind, id: x.id, version: x.versions?.length,
                            ...(process.env.KHP_AUTH && x.versions ? {versionId:x.versions.at(-1)?.id} : {}) },
                        ]);
                        panel("");
                        input.current.focus();
                      }}
                    >
                      {x.title || x.name}
                      {x.versions && " · v" + x.versions.length}
                      <Plus size={14} />
                    </button>
                  ))}
                  {!items.length && (
                    <small>
                      {q ? "No matches." : "No more items to link."}
                    </small>
                  )}
                </div>
              </>
            )}
          </div>
        )}
        {mention && !matchesPeople.length && (
          <small className="noMentions">
            No matching people in this conversation
          </small>
        )}
        {mention && matchesPeople.length > 0 && (
          <div
            className="membersList"
            role="listbox"
            aria-label="Mention someone"
          >
            {matchesPeople.map((k, i) => (
              <button
                key={k}
                role="option"
                aria-selected={i === cursor}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pickMember(k)}
              >
                <Avatar u={k} s={19} />
                {name(k)}
                <small>{people[k].role}</small>
              </button>
            ))}
          </div>
        )}
        {hasAttachments && (
          <>
            <small className="folderHint">
              {files.length ? "Upload to " : "Linked from "}
              <ProjectLocation project={dest?.id} />
              {files.length ? " / Files" : ""}
            </small>
            <div className="references">
              {links.map((l) => (
                <button
                  key={l.id}
                  className="reference"
                  title={"Remove " + linkText(d, l)}
                  onClick={() => attach(links.filter((x) => x !== l))}
                >
                  <span>{linkText(d, l)}</span>
                  <X size={14} />
                </button>
              ))}
              {files.map((x) => (
                <button
                  key={x.key}
                  className="reference"
                  title={"Remove " + x.file.name}
                  onClick={() => queue(files.filter((f) => f !== x))}
                >
                  <span>
                    {x.file.name} · {size(x.file.size)}
                  </span>
                  <X size={14} />
                </button>
              ))}
            </div>
          </>
        )}
        <input
          hidden
          type="file"
          multiple
          ref={picker}
          onChange={(e) => {
            stage(e.target.files);
            e.target.value = "";
          }}
        />
        <textarea
          rows={1}
          ref={input}
          aria-label={
            parent
              ? "Write a reply"
              : taskId
                ? "Write a comment"
                : "Write a message"
          }
          placeholder={
            over
              ? "Drop files here"
              : parent
                ? "Write a reply…"
                : taskId
                  ? "Add a comment… Use @ to mention someone"
                  : "Message " + (project?.name || "here") + "…"
          }
          value={draft}
          onChange={(e) => {
            save(e.target.value);
            detect(e.target);
            panel("");
          }}
          onKeyDown={keys}
          onClick={(e) => detect(e.target)}
          onPaste={(e) => {
            if (e.clipboardData.files.length) {
              e.preventDefault();
              stage(e.clipboardData.files);
            }
          }}
        />
        <div className="composeActions">
          {textOnly ? <small>No shared project for attachments</small> : <>
          <button
            title="Upload files"
            aria-label="Upload files"
            onClick={() => (dest ? picker.current.click() : toggle("File"))}
          >
            <Paperclip size={16} />
          </button>
          <MediaButton
            project={dest}
            stage={stage}
            choose={() => {
              toggle("File");
              say("Choose a shared project folder before adding media.");
            }}
          />
          <button
            title="Mention someone"
            aria-label="Mention someone"
            disabled={!members.length}
            onClick={() => {
              const el = input.current,
                pos = el.selectionStart;
              panel("");
              write(
                (pos && !/\s$/.test(draft.slice(0, pos)) ? " " : "") + "@",
                pos,
                el.selectionEnd,
              );
            }}
          >
            <AtSign size={16} />
          </button>
          <i />
          {types.map((which) => {
            const Icon = linkIcons[which];
            return (
              <button
                key={which}
                aria-label={"Link " + moduleLabel(which)}
                title={"Link " + moduleLabel(which)}
                aria-pressed={kind === which}
                onClick={() => toggle(which)}
              >
                <Icon size={15} />
                <span>{moduleLabel(which)}</span>
              </button>
            );
          })}
          </>}
          <button
            className="sendMsg"
            title={saving ? "Sending…" : "Send · Enter"}
            aria-label={
              taskId ? (parent ? "Send reply" : "Post comment") : "Send"
            }
            disabled={!ready || saving || busy}
            onClick={submit}
          >
            {saving ? <RefreshCw size={16} /> : <Send size={16} />}
          </button>
        </div>
      </fieldset>
    </div>
  );
}

export { MessageBody, Composer, linkIcons, linkRecord, linkText };
