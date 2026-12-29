import { ProjectLocation } from "./project-navigation";
import { cardThreads } from "./module-threads.mjs";
import React, { useEffect, useRef, useState } from "react";
import {
  Palette,
  Construction,
  BookOpen,
  Clapperboard,
  Plus,
  File,
  ChevronRight,
  Link2,
  MessageSquare,
  Folder,
  Pencil,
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
  plural,
  Field,
  Heading,
  Empty,
  Tabs,
} from "./shared";
import { TaskSymbol } from "./task-symbol";
import {
  FromProject,
  ShotList,
  Storyboard,
  ConnectWork,
  workTasks,
  TinyMedia,
} from "./production";
import {
  categories,
  related,
  matchesSource,
  referenceTitle,
  sceneItems,
  taskSources,
  distinct as unique,
  scriptItems,
} from "./production.mjs";
import { Composer, MessageBody } from "./conversation";
import { PictureButton } from "./picture";
import { areaCounts } from "./picture.mjs";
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
import { StudioFrame, storyPage, visibleStoryboard } from "./studio/pages";

export const cutroomReady = true;

const labels = {
  Moodboard: "New board",
  Cutroom: "New script",
  SceneFlow: "New SceneFlow project",
};
const types = {
  Moodboard: "Moodboards",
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
function tasksFor(d, b, scene) {
  return d.tasks.filter(
    (t) =>
      t.project === b.project &&
      taskSources(d, t).some(
        (r) => r.id === b.id && (!scene || scene.id === r.scene),
      ),
  );
}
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
  const groups = tools
    .filter((k) => task || k !== "Cutroom")
    .map((k) => [
      types[k],
      d.boards
        .filter((b) => b.project === project.id && b.type === k)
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
                  r.kind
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

export function ProjectCreative({ boards }) {
  const { d, p, go, open } = use();
  const panels = visibleStoryboard(d, p.id);
  const local = boards.filter((b) => b.project === p.id);
  const first = local.find((b) => b.type === "Moodboard") || local[0];
  return (
    <div className="projectCreative">
      {p.moduleRights.story !== "Off" && (
        <section className="panel prodProject">
          <div className="between wrap">
            <h3>
              Storyboard <small>{plural(panels.length, "panel")}</small>
            </h3>
            <div className="row wrap">
              {first && (
                <Btn
                  icon={Link2}
                  className="ghost green"
                  onClick={() =>
                    open("Project links", {
                      project: p.id,
                      reference: { ...boardRef(first), ...first.images?.[0] },
                      view: "Connect",
                      pickSource: true,
                    })
                  }
                >
                  Connect work
                </Btn>
              )}
              <Btn
                className="ghost green"
                icon={Play}
                onClick={() => go(...storyPage(d, p.id, "animatic"))}
              >
                Animatic
              </Btn>
              <Btn onClick={() => go(...storyPage(d, p.id))}>
                Open storyboard <ArrowUpRight size={14} />
              </Btn>
            </div>
          </div>
          {panels.length ? (
            <div className="prodStrip">
              {panels.map((item, i) => (
                <button
                  key={item.id}
                  onClick={() =>
                    go(...storyPage(d, p.id, "storyboard", item.shot, item.id))
                  }
                >
                  {item.file ? (
                    <TinyMedia
                      file={pick(d.files, item.file)}
                      r={{ kind: "File", id: item.file, version: item.version }}
                    />
                  ) : (
                    <span className="prodThumb">
                      <Clapperboard size={19} />
                    </span>
                  )}
                  <strong>
                    {String(i + 1).padStart(2, "0")} · {item.name}
                  </strong>
                  <small>
                    {Number(Number(item.duration).toFixed(2))} s
                    {item.caption ? " · " + item.caption : ""}
                  </small>
                </button>
              ))}
            </div>
          ) : (
            <p className="prodHint">
              Draw a panel, add artwork or start with a Cutroom scene.
            </p>
          )}
        </section>
      )}
      {tools.map((kind) => {
        const level =
          kind === "Cutroom"
            ? p.moduleRights.writer
            : kind === "SceneFlow"
              ? p.moduleRights.flow
              : "Edit";
        const list = boards
          .filter((b) => b.type === kind)
          .sort((a, b) => (b.updated || 0) - (a.updated || 0));
        return (
          <section key={kind} className="panel workGroup">
            <div className="between">
              <h3>
                <CreativeIcon kind={kind} size={18} />
                {types[kind]} <span>{list.length}</span>
              </h3>
              {level !== "Edit" ? (
                <small>
                  {level === "View" ? "View only" : "Access required"}
                </small>
              ) : kind === "Cutroom" && !cutroomReady ? (
                <button
                  className="inlineAction"
                  onClick={() => go("Cutroom", p.id)}
                >
                  <Construction size={15} /> Under construction
                </button>
              ) : (
                <Btn
                  icon={Plus}
                  className="ghost green"
                  onClick={() => open(labels[kind], { project: p.id })}
                >
                  {labels[kind]}
                </Btn>
              )}
            </div>
            {list.map((b) => {
              const tasks = tasksFor(d, b);
              const pending = b.notes?.filter(
                (n) => n.status === "pending",
              ).length;
              const info =
                kind === "Moodboard"
                  ? plural(b.count ?? b.images.length, "item")
                  : kind === "Cutroom"
                    ? plural(b.scenes.length, "scene")
                    : plural(b.shots.length, "shot");
              return (
                <div className="workRow" key={b.id}>
                  <div className="workName locationRow">
                    <button
                      className="recordLink"
                      onClick={() => go(...sourceRoute(d, boardRef(b)))}
                    >
                      <strong>{b.name}</strong>
                    </button>
                    <small>
                      {b.project !== p.id && (
                        <>
                          <ProjectLocation project={b.project} /> ·{" "}
                        </>
                      )}
                      {info} ·{" "}
                      {b.updated ? "Edited " + since(b.updated) : name(b.owner)}
                    </small>
                  </div>
                  <Btn
                    icon={kind === "SceneFlow" ? Clapperboard : Link2}
                    className="ghost"
                    onClick={() =>
                      open("Project links", {
                        project: b.project,
                        reference: boardRef(b),
                        view: kind === "SceneFlow" ? "Shots" : "Links",
                      })
                    }
                  >
                    {kind === "SceneFlow"
                      ? pending
                        ? pending + " pending"
                        : "Shot list"
                      : tasks.length
                        ? plural(tasks.length, "task")
                        : "Project links"}
                  </Btn>
                  <Btn
                    icon={ChevronRight}
                    label={"Open " + b.name}
                    className="ghost"
                    onClick={() => go(...sourceRoute(d, boardRef(b)))}
                  />
                </div>
              );
            })}
            {!list.length && (
              <p className="noneHere">
                No {types[kind].toLowerCase()} here yet.
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}

export function SourceButton({ r }) {
  const { d, go, open } = use();
  const { file, label } = describe(d, r);
  return (
    <div className="sourceButton locationRow">
      <CreativeIcon kind={r.kind} size={17} />
      <span>
        <button
          className="recordLink"
          type="button"
          title={"Open in " + r.kind}
          onClick={() =>
            r.kind === "File"
              ? open("File details", { file: r.id, v: r.version })
              : go(...sourceRoute(d, r))
          }
        >
          {label}
        </button>
        <small>
          {r.kind === "File" ? (
            <>
              <ProjectLocation project={file?.project} /> · v{r.version}
            </>
          ) : r.feedback ? (
            "SceneFlow feedback"
          ) : (
            r.kind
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
    board.project === task.project &&
    (origin.route ||
      studioRoute({
        project: task.project,
        module: board.type === "Cutroom" ? "writer" : "flow",
        [board.type === "Cutroom" ? "script" : "flow"]: board.id,
        source: origin.item,
        ...(origin.asset ? { item: origin.asset } : {}),
      }));
  if (!refs.length) return null;
  return (
    <section className="panel box taskSources">
      <div className="between">
        <h3>References</h3>
        {deep && (
          <button className="inlineAction" onClick={() => go(...deep)}>
            Open in {deep[0]} <ArrowUpRight size={14} />
          </button>
        )}
        <button
          className="inlineAction"
          onClick={() => go("Projects", task.project, "Creative")}
        >
          All creative work <ChevronRight size={14} />
        </button>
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
        <button
          className="sourceButton"
          type="button"
          key={t.id}
          onClick={() => open("Task details", { task: t.id })}
        >
          <TaskSymbol task={t} small />
          <span>
            {t.title}
            <small>
              {name(t.owner)} · {t.review || t.phase}
            </small>
          </span>
          <ChevronRight size={15} />
        </button>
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
            {name(x.author)} · {since(x.at)}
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
    ["Moodboard", "SceneFlow", "Storyboard", "Cutroom"].includes(page);
  const sections = [
    "Links",
    "Connect",
    ...(b.type === "SceneFlow" ? ["Shots"] : []),
    ...(pick(d.projects, b.project)?.moduleRights.story !== "Off"
      ? ["Storyboard"]
      : []),
    ...(inEditor ? ["From project"] : []),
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
          choices(d, x).map(([ref, label]) => [ref, x.type + " · " + label]),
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
  const { open, update, say, sub, anchor, d, closeBoard, go } = use();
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
        open("Project links", {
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
  useEffect(() => {
    frame.current?.contentWindow?.postMessage(
      {
        type: "khp:revision",
        rev: d.contentRev,
        threadRev: d.rev,
        cardThreads: board.type === "Moodboard" ? cardThreads(d, board) : undefined,
        counts:
          board.type === "Moodboard" ? areaCounts(d, board.project) : undefined,
      },
      location.origin,
    );
  }, [d.rev, board.id, board.project, board.type]);
  const params = new URLSearchParams({ as: id, board: board.id });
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
  if (board.type !== "Moodboard")
    return (
      <StudioFrame frame={frame} board={board} point={destination.target} />
    );
  if (sub)
    params.set(
      board.type === "Moodboard" ? "image" : "at",
      destination.target?.at ?? sub,
    );
  if (destination.target) params.set("clip", destination.target.clip);
  else if (anchor) params.set("feedback", anchor);
  return (
    <iframe
      className="khEditor"
      title={board.type + " · " + board.name}
      ref={frame}
      src={"/editor?" + params}
    />
  );
}

export function SceneForm() {
  const { modal: m, d, go, send, busy } = use();
  const b = pick(d.boards, m.board);
  const s = b?.scenes.find((x) => x.id === m.scene);
  const [heading, setHeading] = useState(s?.heading || "");
  const [body, setBody] = useState(s?.body || "");
  const [refs, change] = useState(s?.refs || []);
  const [expected] = useState(b?.revision);
  if (!b || (m.scene && !s)) return <Empty>Scene unavailable.</Empty>;
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const result = await send(
          {
            op: "scriptScene",
            project: b.project,
            id: b.id,
            scene: s?.id,
            heading,
            body,
            refs,
            expected,
          },
          "Scene saved",
        );
        if (result)
          go(
            "Cutroom",
            b.project,
            b.id,
            s?.id || pick(result.boards, b.id).scenes.at(-1).id,
          );
      }}
    >
      <small>
        <ProjectLocation project={b.project} /> / {b.name}
      </small>
      <Field label="Scene heading">
        <input
          autoFocus
          maxLength={160}
          required
          value={heading}
          onChange={(e) => setHeading(e.target.value)}
        />
      </Field>
      <Field label="Script">
        <textarea
          rows={8}
          maxLength={50000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Action, dialogue, or direction…"
        />
      </Field>
      <ReferencePicker
        project={pick(d.projects, b.project)}
        value={refs}
        onChange={change}
      />
      <button className="btn primary" disabled={busy || !heading.trim()}>
        Save scene
      </button>
    </form>
  );
}

export function CutroomPending() {
  const { d, pid, p, tab, sub, go, open, closeBoard } = use();
  const [preview, enable] = useState(false);
  const scripts = d.boards.filter(
    (b) => b.type === "Cutroom" && (!pid || b.project === pid),
  );
  const direct = tab !== "Overview";
  const script = direct && pick(scripts, tab);
  const scene = script && (sub ? pick(script.scenes, sub) : script.scenes[0]);
  const missing = (direct && (!script || (sub && !scene))) || (pid && !p);
  if (!missing && script) return <ScriptPage />;
  if (!missing)
    return (
      <>
        <Heading
          sub={
            p ? (
              <ProjectLocation project={p.id} />
            ) : (
              "Scripts shared with your projects"
            )
          }
          actions={
            <span className="prodPending">
              <Construction size={15} /> Under construction
            </span>
          }
        >
          Cutroom
        </Heading>
        <section className="panel prodProject">
          <div className="between wrap">
            <h3>Project scripts</h3>
            <div className="row">
              {preview ? (
                <Btn
                  icon={Plus}
                  disabled={!d.projects.length}
                  onClick={() => open("New script", { project: pid })}
                >
                  New script
                </Btn>
              ) : (
                <Btn className="ghost green" onClick={() => enable(true)}>
                  Try local editor
                </Btn>
              )}
            </div>
          </div>
          <p className="prodHint">
            {preview
              ? "Local preview · Scene edits save to this project on this computer."
              : "Open a scene to see its breakdown, references and tasks. Screenplay editing is in preview."}
          </p>
          {scripts.map((b) => (
            <div key={b.id} className="workRow">
              <CreativeIcon kind="Cutroom" size={18} />
              <div className="workName locationRow">
                <button
                  className="recordLink"
                  onClick={() => go("Cutroom", b.project, b.id)}
                >
                  <strong>{b.name}</strong>
                </button>
                <small>
                  <ProjectLocation project={b.project} /> ·{" "}
                  {plural(b.scenes.length, "scene")}
                </small>
              </div>
              <Btn
                icon={Link2}
                className="ghost"
                onClick={() =>
                  open("Project links", {
                    project: b.project,
                    reference: boardRef(b),
                  })
                }
              >
                Project links
              </Btn>
              <Btn
                icon={ChevronRight}
                label={"Read " + b.name}
                className="ghost"
                onClick={() => go("Cutroom", b.project, b.id)}
              />
            </div>
          ))}
          {!scripts.length && <Empty>No scripts in this project yet.</Empty>}
        </section>
      </>
    );
  return (
    <>
      <Heading
        actions={
          <Btn icon={X} onClick={() => closeBoard("Cutroom")}>
            Close script
          </Btn>
        }
      >
        Cutroom
      </Heading>
      <Empty>This reference is unavailable.</Empty>
    </>
  );
}

export function ScriptPage() {
  const { d, p, tab, sub, open, go, closeBoard } = use();
  const [view, change] = useState("Script");
  const [group, groupBy] = useState("By scene");
  const [filter, setFilter] = useState("");
  const [editing, enable] = useState(false);
  const b = d.boards.find(
    (b) => b.id === tab && b.type === "Cutroom" && b.project === p?.id,
  );
  const s = sub ? b?.scenes.find((x) => x.id === sub) : b?.scenes[0];
  const close = (
    <Btn icon={X} onClick={() => closeBoard("Cutroom")}>
      Close script
    </Btn>
  );
  if (!b || (sub && !s))
    return (
      <>
        <Empty>Script or scene unavailable.</Empty>
        {close}
      </>
    );
  const items =
    group === "By item"
      ? scriptItems(d, b).filter((x) => !filter || x.category === filter)
      : [];
  const newScene =
    editing || !s ? (
      <Btn
        icon={Plus}
        className={s ? "" : "primary"}
        onClick={() => open("Add scene", { project: p.id, board: b.id })}
      >
        Add scene
      </Btn>
    ) : (
      <Btn className="ghost" icon={Pencil} onClick={() => enable(true)}>
        Try local editor
      </Btn>
    );
  return (
    <>
      <Heading
        actions={
          <>
            {newScene}
            {close}
          </>
        }
        sub={
          <span className="row">
            <Folder size={15} />
            <ProjectLocation project={p.id} />
          </span>
        }
      >
        {b.name}
      </Heading>
      <div className="between wrap scriptBar">
        <Tabs active={view} values={["Script", "Breakdown"]} set={change} />
        <span className="prodPending">
          <Construction size={15} /> Under construction ·{" "}
          {editing ? "Local editor" : "Preview"}
        </span>
      </div>
      {view === "Breakdown" ? (
        <section className="panel prodProject">
          <div className="between wrap">
            <h3>Scene breakdown</h3>
            <div className="row wrap">
              <Select
                label="Group breakdown"
                value={group}
                options={["By scene", "By item"]}
                onChange={groupBy}
              />
              {group === "By item" && (
                <Select
                  label="Filter items"
                  first="All categories"
                  options={categories}
                  value={filter}
                  onChange={setFilter}
                />
              )}
            </div>
          </div>
          {group === "By item" &&
            items.map(({ key, ref, category, scenes }) => (
              <section key={key} className="sceneBreak">
                <small>
                  {category} · {plural(scenes.length, "scene")}
                </small>
                <SourceButton r={ref} />
                <div className="row wrap">
                  {scenes.map((x) => (
                    <Btn
                      key={x.id}
                      className="ghost green"
                      onClick={() => {
                        change("Script");
                        go("Cutroom", b.project, b.id, x.id);
                      }}
                    >
                      {x.heading}
                    </Btn>
                  ))}
                </div>
              </section>
            ))}
          {group === "By item" && b.scenes.length > 0 && !items.length && (
            <Empty>No items in this category.</Empty>
          )}
          {group === "By scene" &&
            b.scenes.map((x) => {
              const target = sceneRef(b, x),
                items = sceneItems(d, target);
              return (
                <section key={x.id} className="sceneBreak">
                  <div className="between wrap">
                    <button
                      className="inlineAction"
                      onClick={() => {
                        change("Script");
                        go("Cutroom", b.project, b.id, x.id);
                      }}
                    >
                      {x.heading}
                    </button>
                    <Btn
                      icon={Plus}
                      className="ghost"
                      onClick={() =>
                        open("Project links", {
                          project: b.project,
                          reference: target,
                          view: "Connect",
                        })
                      }
                    >
                      Add reference
                    </Btn>
                  </div>
                  <div className="breakGrid">
                    {categories.map((category) => {
                      const group = unique([
                        ...(category === "Reference" ? x.refs : []),
                        ...items.filter((z) => z.category === category),
                      ]);
                      return (
                        group.length > 0 && (
                          <div key={category}>
                            <small>{category}</small>
                            {group.map((r) => (
                              <SourceButton key={refKey(r)} r={r} />
                            ))}
                          </div>
                        )
                      );
                    })}
                  </div>
                  <RelatedTasks tasks={tasksFor(d, b, x)} />
                </section>
              );
            })}
          {!b.scenes.length && (
            <Empty>Add your first scene in the local editor.</Empty>
          )}
        </section>
      ) : (
        <>
          {s ? (
            <div className="scriptLayout">
              <section className="panel sceneList">
                <h3>
                  Scenes <span>{b.scenes.length}</span>
                </h3>
                {b.scenes.map((x) => (
                  <button
                    key={x.id}
                    aria-current={s === x ? "true" : undefined}
                    onClick={() => go("Cutroom", p.id, b.id, x.id)}
                  >
                    {x.heading}
                  </button>
                ))}
              </section>
              <article key={s.id} className="panel scriptPage">
                <div className="between wrap">
                  <small>
                    Cutroom · Scene {b.scenes.indexOf(s) + 1} of{" "}
                    {b.scenes.length}
                  </small>
                  {editing && (
                    <Btn
                      icon={Pencil}
                      className="ghost"
                      onClick={() =>
                        open("Edit scene", {
                          project: p.id,
                          scene: s.id,
                          board: b.id,
                        })
                      }
                    >
                      Edit scene
                    </Btn>
                  )}
                </div>
                <h2>{s.heading}</h2>
                <p className="scriptText">
                  {s.body || "Edit this scene to add action or dialogue."}
                </p>
                <div className="row wrap">
                  <Btn
                    icon={Link2}
                    onClick={() =>
                      open("Project links", {
                        project: b.project,
                        reference: sceneRef(b, s),
                      })
                    }
                  >
                    Project links
                  </Btn>
                  <Btn
                    icon={Plus}
                    className="ghost"
                    onClick={() =>
                      open("Project links", {
                        project: b.project,
                        reference: sceneRef(b, s),
                        view: "Connect",
                      })
                    }
                  >
                    Add reference
                  </Btn>
                </div>
                {!!related(d, sceneRef(b, s)).length && (
                  <section className="relatedWork">
                    <h3>References</h3>
                    {related(d, sceneRef(b, s)).map((r) => (
                      <SourceButton key={refKey(r)} r={r} />
                    ))}
                  </section>
                )}
                <RelatedTasks tasks={tasksFor(d, b, s)} />
                <SourceActions r={sceneRef(b, s)} />
              </article>
            </div>
          ) : (
            <Empty>Add the first scene to this script.</Empty>
          )}
        </>
      )}
    </>
  );
}
