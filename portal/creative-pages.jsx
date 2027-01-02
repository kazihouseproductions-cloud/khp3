import { CanvasFrame } from "./canvas-pages";
import { canvasAccess } from "./canvas-model.mjs";
import { ProjectLocation } from "./project-navigation";
import React, { useEffect, useRef, useState } from "react";
import {
  Palette,
  BookOpen,
  Clapperboard,
  Plus,
  File,
  ChevronRight,
  Link2,
  MessageSquare,
  Folder,
  X,
  ArrowUpRight,
  Repeat,
  Play,
  Pause,
} from "lucide-react";
import {
  use,
  id,
  manager,
  endpoint,
  pick,
  Btn,
  Select,
  name,
  since,
  fileUrl,
  Field,
  Empty,
  Tabs,
  MemberLink,
} from "./shared";
import { TaskSymbol } from "./task-symbol";
import {
  FromProject,
  ShotList,
  Storyboard,
  ConnectWork,
  workTasks,
} from "./production";
import {
  related,
  matchesSource,
  referenceTitle,
  taskSources,
  distinct as unique,
} from "./production.mjs";
import { Composer, MessageBody } from "./conversation";
import { PictureButton } from "./picture";
import { messageLinks } from "./model.mjs";
import { ancestry } from "./organization.mjs";
import {
  sourceRoute,
  describe,
  tools,
  refKey,
  boardRef,
  sceneRef,
  moment,
  cueTime,
  parseFrame,
  locateFrame,
} from "./creative-links.mjs";
import "./creative-pages.css";
import { studioRoute } from "./studio/routes.mjs";
import { moduleLabel } from "./module-model.mjs";
import { StudioFrame, storyPage } from "./studio/pages";

const types = {
  Canvas: "Canvases",
  Moodboard: "Mood boards",
  Cutroom: "Cutroom scripts",
  SceneFlow: "SceneFlow projects",
};
const icons = {
  Moodboard: Palette,
  Cutroom: BookOpen,
  SceneFlow: Clapperboard,
  File,
};
export function CreativeIcon({ kind, size = 16 }) {
  const Icon = icons[kind];
  return <Icon size={size} className={"toolIcon icon" + kind} />;
}
export { taskSources };
function choices(d, b, withDetails = true) {
  const refs = [boardRef(b)];
  if (withDetails) {
    for (const s of b.scenes || []) refs.push(sceneRef(b, s));
    for (const i of b.images || []) refs.push({ ...boardRef(b), ...i });
    for (const c of b.shots || []) refs.push(moment(b, c));
    for (const f of b.notes || []) refs.push({ ...boardRef(b), ...f });
  }
  return refs.map((r) => [
    r,
    describe(d, r).label +
      (r.feedback ? " · " + (r.note || "Feedback").slice(0, 56) : ""),
  ]);
}

export function ReferencePicker({ project, value, onChange, task, owner }) {
  const { d } = use();
  const [adding, set] = useState(false);
  const groups = [...tools, "Canvas"]
    .filter((k) => task || k !== "Cutroom")
    .map((k) => [
      types[k],
      d.boards
        .filter((b) => b.project === project.id && !b.checkingCanvas && (b.canvas ? "Canvas" : b.type) === k)
        .flatMap((b) => choices(d, b)),
    ]);
  if (task) {
    for (const p of ancestry(d.projects, project).slice(1)) {
      groups.push([
        "Files from " + p.name,
        d.files
          .filter((f) => f.project === p.id)
          .map((f) => [
            { kind: "File", id: f.id, version: f.versions.length },
            f.name + " · v" + f.versions.length,
          ]),
      ]);
    }
  }
  const available = groups
    .map(([label, entries]) => [
      label,
      entries.filter(([r]) => !value.some((x) => refKey(x) === refKey(r))),
    ])
    .filter(([, options]) => options.length);
  const byKey = new Map(
    available.flatMap(([, rows]) => rows.map(([r]) => [refKey(r), r])),
  );
  if (!value.length && !available.length) return null;
  return (
    <div className="refPicker">
      {value.map((r) => {
        const { label, file } = describe(d, r);
        const restricted =
          owner &&
          file &&
          !pick(d.projects, file.project)?.participants.includes(owner);
        return (
          <div key={refKey(r)} className="chosenRef">
            <CreativeIcon kind={r.kind} />
            <div>
              {label}
              <small>
                {r.kind === "File" ? (
                  <>
                    <ProjectLocation project={file.project} /> · v{r.version}
                  </>
                ) : (
                  pick(d.boards,r.id)?.canvas ? "Canvas" : r.kind
                )}
                {restricted && " · Assignee has no access"}
              </small>
            </div>
            <Btn
              icon={X}
              label={"Remove " + label}
              className="ghost"
              onClick={() => onChange(value.filter((x) => x !== r))}
            />
          </div>
        );
      })}
      {available.length > 0 &&
        (adding ? (
          <div className="row">
            <select
              aria-label="Choose a reference"
              autoFocus
              value=""
              onChange={(e) => {
                const r = byKey.get(e.target.value);
                if (r) onChange([...value, r]);
                set(false);
              }}
            >
              <option value="">Choose a reference…</option>
              {available.map(([label, rows]) => (
                <optgroup key={label} label={label}>
                  {rows.map(([r, label]) => (
                    <option key={refKey(r)} value={refKey(r)}>
                      {label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <Btn
              className="ghost"
              label="Cancel reference"
              icon={X}
              onClick={() => set(false)}
            />
          </div>
        ) : (
          <button
            className="inlineAction"
            type="button"
            onClick={() => set(true)}
          >
            <Link2 size={15} />
            Add reference
          </button>
        ))}
    </div>
  );
}

export function SourceButton({ r }) {
  const { d, go, open } = use();
  const { file, label, b } = describe(d, r);
  const tool = b?.canvas ? "Canvas" : r.kind;
  return (
    <div className="sourceButton locationRow">
      <CreativeIcon kind={r.kind} size={17} />
      <span>
        <button
          className="recordLink"
          type="button"
          title={"Open in " + tool}
          onClick={() =>
            r.kind === "File"
              ? open("File details", { file: r.id, v: r.version })
              : go(...(process.env.KHP_AUTH && r.sourceRoute || sourceRoute(d, r)))
          }
        >
          {process.env.KHP_AUTH && r.sourceLabel || label}
        </button>
        <small>
          {r.kind === "File" ? (
            <>
              <ProjectLocation project={file?.project} /> · v{r.version}
            </>
          ) : r.feedback ? (
            "SceneFlow feedback"
          ) : (
            tool
          )}
        </small>
      </span>
      <ArrowUpRight size={14} />
    </div>
  );
}

function MomentPreview({ r, file }) {
  const video = useRef();
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);
  const a = Math.max(0, r.sourceTime - 0.8),
    z = r.sourceTime + 0.8;
  const play = () => {
    const el = video.current;
    el.currentTime = a;
    el.play().catch((err) => {
      if (err.name !== "AbortError") setError(true);
    });
  };
  return (
    <div className="cueVideo">
      {error ? (
        <small>Video unavailable</small>
      ) : (
        <>
          <video
            muted
            playsInline
            preload="metadata"
            src={fileUrl(file, r.version)}
            ref={video}
            aria-label={file.name + " at " + cueTime(r.sourceTime)}
            onLoadedMetadata={(e) => {
              e.target.currentTime = Math.min(r.sourceTime, e.target.duration);
            }}
            onError={() => setError(true)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={play}
            onTimeUpdate={(e) => {
              if (!e.target.paused && e.target.currentTime >= z)
                e.target.currentTime = a;
            }}
          />
          <button
            type="button"
            onClick={() => (playing ? video.current.pause() : play())}
          >
            {playing ? <Pause size={13} /> : <Play size={13} />}{" "}
            {playing ? "Pause" : "Play moment"} <Repeat size={13} />
          </button>
        </>
      )}
    </div>
  );
}

export function TaskReferences({ task }) {
  const { d, go } = use();
  const refs = taskSources(d, task);
  const [selected, select] = useState("");
  const moments = refs.filter(
    (r) =>
      r.at != null &&
      r.file &&
      /\.(mp4|mov|webm|m4v)$/i.test(pick(d.files, r.file)?.name),
  );
  const preview = moments.find((r) => refKey(r) === selected) || moments[0];
  const featured =
    preview ||
    refs.find((r) => r.image) ||
    refs.find(
      (r) =>
        r.kind === "File" &&
        /\.(jpe?g|png|webp)$/i.test(pick(d.files, r.id)?.name),
    );
  const file = featured && pick(d.files, featured.file || featured.id);
  const first = refs.find((r) => r.scene);
  const excerpt = first && describe(d, first).scene?.body;
  const others = refs.filter((r) => r !== preview);
  const visible = preview ? [preview, ...others] : others;
  const limit = Math.max(3, (d.taskReferences?.[task.id] || []).length);
  const origin = task.studioSource,
    board = origin && pick(d.boards, origin.board);
  const deep =
    board &&
    !origin.unavailable &&
    board.project === task.project &&
    (origin.route ||
      studioRoute({
        project: task.project,
        module: board.type === "Cutroom" ? "writer" : "flow",
        [board.type === "Cutroom" ? "script" : "flow"]: board.id,
        source: origin.item,
        ...(origin.asset ? { item: origin.asset } : {}),
      }));
  const area=origin?.route?.[0];
  const inactive=area && pick(d.projects,task.project)?.moduleRights?.[area==="Cutroom"||area==="Moodboard"?"writer":"flow"]==="Off";
  if (!refs.length && !deep && !origin?.unavailable && !inactive) return null;
  return (
    <section className="panel box taskSources">
      {inactive && <p role="status">Module inactive. The task and original source are preserved.</p>}
      {origin?.unavailable && <p role="status">Original source unavailable. Saved references are historical.</p>}
      {origin?.requestedStatus && !origin.unavailable && (
        <p role="status">SceneFlow requested {origin.requestedStatus}. Use Portal review controls to decide this change.</p>
      )}
      <div className="between">
        <h3>References</h3>
        {deep && !inactive && (
          <button className="inlineAction" onClick={() => go(...deep)}>
            Open in {deep[0]} <ArrowUpRight size={14} />
          </button>
        )}
        <div className="row wrap">
          {["Cutroom", "SceneFlow", "Canvas"].map((family) => (
            <button key={family} className="inlineAction" onClick={() => go(family, "p:" + task.project)}>
              {family} <ChevronRight size={14} />
            </button>
          ))}
        </div>
      </div>
      <div className="referencePreview">
        {file &&
          (preview ? (
            <div className="reviewMoment">
              {moments.length > 1 && (
                <Select
                  label="Preview frame"
                  value={refKey(preview)}
                  onChange={select}
                  options={moments.map((r) => [
                    refKey(r),
                    describe(d, r).detail + (r.feedback ? " · Feedback" : ""),
                  ])}
                />
              )}
              <MomentPreview key={refKey(preview)} r={preview} file={file} />
            </div>
          ) : (
            <img
              className="imageRef"
              alt={file.name}
              src={fileUrl(file, featured.version)}
            />
          ))}
        <div className="linkedSources">
          {preview?.note && <p className="cueNote">{preview.note}</p>}
          {excerpt && <p className="cueNote">{excerpt}</p>}
          {visible.slice(0, limit).map((r) => (
            <SourceButton key={refKey(r)} r={r} />
          ))}
          {visible.length > limit && (
            <details className="otherSources">
              <summary>
                {visible.length - limit} more{" "}
                {visible.length - limit === 1 ? "reference" : "references"}
              </summary>
              {visible.slice(limit).map((r) => (
                <SourceButton key={refKey(r)} r={r} />
              ))}
            </details>
          )}
        </div>
      </div>
    </section>
  );
}

function RelatedTasks({ tasks }) {
  const { open } = use();
  if (!tasks.length) return null;
  return (
    <section className="relatedWork">
      <h3>Linked tasks</h3>
      {tasks.map((t) => (
        <div className="sourceButton memberActionRow" key={t.id}>
          <TaskSymbol task={t} small />
          <span>
            <button type="button" onClick={() => open("Task details", { task: t.id })}>{t.title}</button>
            <small><MemberLink u={t.owner} /> · {t.review || t.phase}</small>
          </span>
          <ChevronRight size={15} />
        </div>
      ))}
    </section>
  );
}

function SourceActions({ r }) {
  const { open, d, send, show, busy } = use();
  const { b, label, scene } = describe(d, r);
  const [linking, set] = useState(false);
  const [task, select] = useState("");
  const editable = d.tasks.filter(
    (t) =>
      t.project === b.project &&
      (manager || t.owner === id) &&
      !taskSources(d, t).some((x) => refKey(x) === refKey(r)),
  );
  return (
    <>
      <div className="row wrap workActions">
        <Btn
          icon={Plus}
          className="primary"
          onClick={() =>
            open("New task", {
              project: b.project,
              references: [r],
              title: referenceTitle(d, r),
              description: r.note || "",
            })
          }
        >
          Make task
        </Btn>
        {!!editable.length && (
          <Btn icon={Link2} onClick={() => set(!linking)}>
            Link to task
          </Btn>
        )}
        <Btn
          icon={MessageSquare}
          onClick={() =>
            open("Project discussion", { project: b.project, reference: r })
          }
        >
          Discuss
        </Btn>
      </div>
      {linking && (
        <div className="row attachExisting">
          <Select
            label="Existing task"
            first="Choose a task"
            value={task}
            onChange={select}
            options={editable.map((t) => [t.id, t.title])}
          />
          <Btn
            className="primary"
            disabled={!task || busy}
            onClick={async () => {
              if (
                await send(
                  { op: "linkTask", task, project: b.project, reference: r },
                  "Reference linked",
                )
              ) {
                set(false);
                select("");
                show(null);
              }
            }}
          >
            Link
          </Btn>
        </div>
      )}
    </>
  );
}

export function CanvasTasks() {
  const { d, modal, open } = use();
  const ref = modal.reference;
  const b = pick(d.boards, ref.id);
  if (!b?.canvas || b.project !== modal.project)
    return <Empty>Canvas unavailable.</Empty>;
  const tasks = workTasks(d, ref).filter(
    (t) => !t.restricted && t.project === b.project,
  );
  const writable = canvasAccess(pick(d.projects, b.project)) === "Edit";
  return (
    <div className="stack">
      <div>
        <ProjectLocation project={b.project} />
        <h3>{b.name}</h3>
      </div>
      {writable && <SourceActions r={ref} />}
      {tasks.length ? (
        <RelatedTasks tasks={tasks} />
      ) : (
        <Empty>No linked tasks yet.</Empty>
      )}
      {writable && (
        <Btn
          icon={Plus}
          onClick={() =>
            open("Project links", {
              project: b.project,
              reference: ref,
              view: "From project",
              projectWork: true,
            })
          }
        >
          Place a project task
        </Btn>
      )}
    </div>
  );
}
export function ProjectDiscussion() {
  const { d, modal: m, show, say, go } = use();
  const posts = d.posts.filter(
    (x) =>
      x.project === m.project &&
      !x.taskId &&
      messageLinks(x).some((l) => matchesSource(m.reference, l)),
  );
  return (
    <div className="stack projectTalk">
      <div className="row">
        <ProjectLocation project={m.project} />
        <button
          className="inlineAction"
          onClick={() => go("Projects", m.project, "Thread")}
        >
          <MessageSquare size={15} />
          Thread
        </button>
      </div>
      {posts.slice(-3).map((x) => (
        <div key={x.id} className="workPost">
          <small>
            <MemberLink u={x.author} /> · {since(x.at)}
          </small>
          <MessageBody message={x} />
          <button
            className="inlineAction"
            onClick={() =>
              go("Projects", m.project, "Discussion", x.parent || x.id)
            }
          >
            View replies
          </button>
        </div>
      ))}
      <Composer
        target={m.project}
        initialLink={m.reference}
        submitted={() => {
          show(null);
          say("Posted in the project thread");
        }}
      />
    </div>
  );
}

export function ProjectLinks() {
  const { d, modal: m, go, page, tab } = use();
  const [r, set] = useState(m.reference);
  const b = pick(d.boards, r.id);
  const [view, showView] = useState(m.view || "Links");
  const [placing, place] = useState("");
  const [copyText, goCopy] = useState("Copy link");
  if (!b) return <Empty>Item unavailable.</Empty>;
  const inEditor =
    (b.id === tab || tab === "studio") &&
    ["Moodboard", "SceneFlow", "Storyboard", "Cutroom","Canvas"].includes(page);
  const sections = [
    "Links",
    "Connect",
    ...(b.type === "SceneFlow" ? ["Shots"] : []),
    ...(pick(d.projects, b.project)?.moduleRights.story !== "Off"
      ? ["Storyboard"]
      : []),
    ...(inEditor && (!b.canvas || canvasAccess(pick(d.projects,b.project))==="Edit") ? ["From project"] : []),
  ];
  const choose = (x) => {
    set(x);
    goCopy("Copy link");
    showView("Links");
  };
  const options = m.pickSource
    ? d.boards
        .filter((x) => x.project === b.project)
        .flatMap((x) =>
          choices(d, x).map(([ref, label]) => [ref, moduleLabel(x.type) + " · " + label]),
        )
    : choices(d, b);
  if (!options.some(([x]) => refKey(x) === refKey(r)))
    options.splice(1, 0, [r, describe(d, r).label + " · Current frame"]);
  const direct = related(d, r);
  const scenes = direct.filter((x) => x.scene);
  const connected = unique([
    ...direct,
    ...scenes.flatMap((x) => related(d, x).filter((l) => l.id !== b.id)),
  ]);
  const tasks = workTasks(d, r);
  const { file, scene } = describe(d, r);
  const archived = locateFrame(b, r).archived;
  return (
    <div className="stack workHub">
      <span className="row">
        <Folder size={16} />
        <ProjectLocation project={b.project} />
      </span>
      <Tabs
        active={view}
        values={sections}
        set={(v) => {
          place("");
          showView(v);
        }}
      />
      {view === "Shots" && (
        <ShotList
          b={b}
          choose={choose}
          selected={r}
          addVersion={
            inEditor
              ? (clip) => {
                  place(clip);
                  showView("From project");
                }
              : null
          }
        />
      )}
      {view === "From project" && inEditor && (
        <FromProject
          b={b}
          scene={r.scene}
          initialClip={placing}
          projectWork={!!m.projectWork}
          story={m.story ?? page === "Storyboard"}
        />
      )}
      {view === "Storyboard" &&
        pick(d.projects, b.project)?.moduleRights.story !== "Off" && (
          <>
            <div className="row wrap">
              <Btn onClick={() => go(...storyPage(d, b.project))}>
                Open storyboard <ArrowUpRight size={14} />
              </Btn>
              <Btn
                className="ghost"
                icon={Play}
                onClick={() => go(...storyPage(d, b.project, "animatic"))}
              >
                Animatic
              </Btn>
            </div>
            <Storyboard start={r} project={b.project} />
          </>
        )}
      {(view === "Links" || view === "Connect") && (
        <>
          {options.length > 1 ? (
            <Field
              label={m.pickSource ? "From this project" : b.type + " reference"}
            >
              <Select
                value={refKey(r)}
                options={options.map(([x, label]) => [refKey(x), label])}
                onChange={(key) => {
                  goCopy("Copy link");
                  set(options.find(([x]) => refKey(x) === key)[0]);
                }}
              />
            </Field>
          ) : (
            <strong>{b.name}</strong>
          )}
          {(file || scene) && (
            <section className="prodContext">
              {file && r.clip && (
                <MomentPreview key={refKey(r)} r={r} file={file} />
              )}
              {file && r.image && (
                <img
                  alt={file.name}
                  src={fileUrl(file, r.version)}
                  className="imageRef"
                />
              )}
              <div className="prodGrow">
                {scene && <p className="cueNote">{scene.body}</p>}
                <strong>{file?.name || scene?.heading}</strong>
                {r.image && file && (
                  <PictureButton
                    file={file}
                    version={r.version}
                    source={{ board: b.id, image: r.image }}
                    returnTo={{
                      type: "Project links",
                      project: b.project,
                      reference: r,
                    }}
                  />
                )}
                {r.clip && (
                  <small>
                    {describe(d, r).detail}
                    {r.status ? " · " + r.status : ""}
                  </small>
                )}
                {archived && (
                  <small>This frame belongs to an earlier edit.</small>
                )}
                <button
                  className="inlineAction"
                  onClick={() => go(...sourceRoute(d, r))}
                >
                  Open source <ArrowUpRight size={14} />
                </button>
              </div>
            </section>
          )}
          {view === "Connect" ? (
            <ConnectWork key={refKey(r)} r={r} choices={choices} />
          ) : (
            <>
              {r.note && <p className="cueNote">{r.note}</p>}
              {!archived && <SourceActions key={refKey(r)} r={r} />}
              <RelatedTasks tasks={tasks} />
              {!!connected.length && (
                <section className="relatedWork">
                  <h3>Linked creative work</h3>
                  {connected.map((x) => (
                    <SourceButton r={x} key={refKey(x)} />
                  ))}
                </section>
              )}
              <button
                type="button"
                className="inlineAction"
                onClick={async () => {
                  const url =
                    location.origin +
                    location.pathname +
                    "#/" +
                    sourceRoute(d, r).join("/");
                  try {
                    await navigator.clipboard.writeText(url);
                    goCopy("Copied");
                  } catch {
                    goCopy(url);
                  }
                }}
              >
                <Link2 size={15} />
                {copyText}
              </button>
            </>
          )}
        </>
      )}
    </div>
  );
}

export function LinkedEditor({ board }) {
  const { open, update, say, sub, anchor, d, closeBoard, go, page,p } = use();
  const frame = useRef();
  useEffect(() => {
    async function onProject(event) {
      if (
        event.origin !== location.origin ||
        event.source !== frame.current?.contentWindow ||
        event.data?.type !== "khp:project"
      )
        return;
      try {
        const res = await fetch(endpoint);
        if (!res.ok) throw Error();
        const data = await res.json();
        if (!frame.current || event.source !== frame.current.contentWindow)
          return;
        update(data);
        const b = pick(data.boards, event.data.board || board.id);
        if (!b) throw Error();
        if (b.project !== board.project) return;
        const { image, clip, at, feedback, view, target } = event.data;
        if (target && b.type === "Moodboard") {
          const pin = b.pins?.find((pin) => pin.card === target)?.target;
          if (!pin)
            return say(
              "This card’s source is no longer available in this project.",
            );
          if (pin.kind === "Task")
            return open("Task details", { task: pin.id });
          if (view === "Open") return go(...sourceRoute(data, pin));
          return open("Project links", {
            project: b.project,
            reference: pin,
            revision: data.contentRev,
          });
        }
        const shot = b.shots?.find(
          (c) => c.clip === clip && c.start <= at && c.start + c.length > at,
        );
        const item =
          b.images?.find((i) => i.image === image) ||
          b.notes?.find((n) => n.feedback === feedback);
        if ((image || feedback) && !item)
          return say("This reference has changed. Reopen it and try again.");
        if (view === "Breakdown" && item?.image && b.type === "Moodboard")
          return open("Picture breakdown", {
            file: item.file,
            project: b.project,
            v: item.version,
            source: { board: b.id, image: item.image },
            revision: data.contentRev,
          });
        const scene = b.scenes?.find((s) => s.id === event.data.anchor);
        const reference = scene
          ? sceneRef(b, scene)
          : item
            ? { ...boardRef(b), ...item }
            : shot
              ? moment(b, shot, at)
              : boardRef(b);
        open(view==="Tasks" && board.canvas ? "Canvas tasks" : "Project links", {
          project: b.project,
          reference,
          story: event.data.story,
          view: ["Shots", "From project", "Connect"].includes(view)
            ? view
            : "Links",
          revision: data.contentRev,
        });
      } catch {
        say("Could not open project links. Try again.");
      }
    }
    window.addEventListener("message", onProject);
    return () => window.removeEventListener("message", onProject);
  }, [board.id, open, update, say]);
  const [destination] = useState(() => {
    const token = parseFrame(anchor);
    const ref = token && { ...token, ...boardRef(board), at: Number(sub) };
    return {
      ref,
      target: ref && locateFrame(board, ref),
      known: !anchor || board.notes?.some((n) => n.feedback === anchor),
    };
  });
  if (
    anchor &&
    (destination.target?.archived ||
      (!destination.target && !destination.known))
  ) {
    const ref = destination.ref;
    const f =
      ref &&
      d.files.find(
        (f) =>
          f.project === board.project &&
          f.id === ref.file &&
          f.versions[ref.version - 1],
      );
    return (
      <section className="savedMoment panel box">
        <h2>{board.name}</h2>
        {f ? (
          <>
            <p>This frame is from an earlier edit. Showing the saved source.</p>
            <MomentPreview r={ref} file={f} />
            <small>
              {f.name} · v{ref.version} · {cueTime(ref.sourceTime)}
            </small>
          </>
        ) : (
          <p>This feedback is no longer in this cut.</p>
        )}
        <div className="row wrap">
          <Btn onClick={() => closeBoard("SceneFlow")}>Back</Btn>
          <Btn
            className="primary"
            onClick={() => go("SceneFlow", board.project, board.id)}
          >
            Open current edit
          </Btn>
        </div>
      </section>
    );
  }
  if(board.type==="Moodboard"){
    if(canvasAccess(p)==="Off")return <Empty>This board is unavailable.</Empty>;
    if(board.checkingCanvas)return <p role="status">Opening board…</p>;
    if(board.canvasError)return <Empty>Could not open the board. <Btn onClick={d.retryCanvases}>Retry</Btn></Empty>;
    if(board.canvas||page==="Canvas")return <CanvasFrame board={board} frame={frame}/>;
  }
  return <StudioFrame frame={frame} board={board} point={destination.target} />;
}
