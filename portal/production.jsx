import { ProjectLocation } from "./project-navigation";
import React, { useState, useRef, useEffect } from "react";
import {
  ArrowUpRight,
  ArrowLeft,
  ArrowRight,
  Plus,
  Folder,
  Link2,
  Check,
  File,
  Columns2,
  Play,
  Unlink,
  Construction,
  Film,
  Pencil,
  BookOpen,
} from "lucide-react";
import {
  use,
  id,
  Btn,
  Empty,
  Field,
  Select,
  Tabs,
  Heading,
  name,
  pick,
  pathOf,
  fileUrl,
  imgFile,
  plural,
  matches,
  useViewSetting,
  Badge,
} from "./shared";
import { TaskSymbol } from "./task-symbol";
import {
  describe,
  refKey,
  sourceRoute,
  boardRef,
  sceneRef,
  cueTime,
  moment,
} from "./creative-links.mjs";
import {
  related,
  sceneItems,
  categories,
  projectPanels,
  matchesSource,
  locateFrame,
  shotTasks,
  canLinkAsset,
  projectCards,
  linkedCards,
  distinct,
} from "./production.mjs";
import "./production.css";
import { deliveries } from "./task-work.mjs";

const isVideo = (f) => /\.(mp4|mov|webm|m4v)$/i.test(f?.name);
const asFile = (f) => ({ kind: "File", id: f.id, version: f.versions.length });
const asShot = (b, c) => moment(b, c, c.start);
import { pictureTasks } from "./picture.mjs";
export function workTasks(d, r) {
  const marked = pictureTasks(d, r);
  return d.tasks.filter(
    (t) =>
      marked.includes(t.id) ||
      (r.kind === "Moodboard" &&
        linkedCards(d, { kind: "Task", id: t.id }).some((x) =>
          matchesSource(r, x),
        )) ||
      (d.taskReferences[t.id] || []).some(
        (x) =>
          matchesSource(r, x) ||
          (x.scene && related(d, x).some((y) => matchesSource(r, y))),
      ),
  );
}
export function TinyMedia({ r, file, asset, wide = false }) {
  const { d } = use();
  const f = file || asset || describe(d, r).file;
  const v = r?.version || f?.versions?.length || 1;
  const src = f && fileUrl(f, v);
  const spin = ["spin.mp4", "blink-block.mp4"].includes(
    f?.versions?.[v - 1]?.src || f?.src,
  );
  return (
    <span className={"prodThumb" + (wide ? " wide" : "")}>
      {imgFile(f) ? (
        <img loading="lazy" alt="" src={src + (asset ? "&width=360" : "")} />
      ) : spin ? (
        <img alt="" src="/cover.jpg" />
      ) : isVideo(f) ? (
        <Film size={20} />
      ) : (
        <File size={18} />
      )}
      {spin && <Play size={15} fill="currentColor" />}
    </span>
  );
}
export function WorkCover({ board }) {
  const images = board.images?.slice(0, 3) || [];
  const shot = board.shots?.[0];
  return images.length ? (
    <span className={"boardSamples count" + images.length}>
      {images.map((x) => (
        <TinyMedia key={x.image} r={{ ...boardRef(board), ...x }} />
      ))}
    </span>
  ) : shot ? (
    <TinyMedia wide r={asShot(board, shot)} />
  ) : null;
}

function useInsert(b) {
  const { show, say } = use();
  return (file, version, clip, card, scene) => {
    const editor = document.querySelector(".khEditor");
    if (!editor) return say("Open the editor to place a file.");
    editor.contentWindow.postMessage(
      {
        type: "khp:insert",
        board: b.id,
        file: file?.id,
        version,
        clip,
        scene,
        target: card?.target,
        title: card?.title,
      },
      location.origin,
    );
    show(null);
  };
}
export function FromProject({ b, initialClip, story = false, scene }) {
  const { d, send, busy } = use();
  const insert = useInsert(b);
  const mood = b.type === "Moodboard";
  const writer = b.type === "Cutroom",
    image = mood || story || writer;
  const [anchor, setAnchor] = useState(scene || b.scenes?.[0]?.id || "");
  const [q, search] = useState(""),
    [tab, change] = useState("Project Files");
  const [target, setTarget] = useState(initialClip || ""),
    [versions, setVersions] = useState({});
  const files = d.files.filter((f) => f.project === b.project);
  const allowed = image ? imgFile : isVideo;
  const items = (
    tab === "Library"
      ? d.library.filter((a) => canLinkAsset(d, b.project, a.id))
      : files
  ).filter((f) => allowed(f) && matches(f.name + " " + (f.folder || ""), q));
  const cards =
    tab === "Project work"
      ? projectCards(d, b.project).filter((c) =>
          matches(
            [c.target.kind, c.title, c.detail, c.owner && name(c.owner)].join(
              " ",
            ),
            q,
          ),
        )
      : [];
  return (
    <section className="prodPane">
      <div className="between wrap">
        <Tabs
          values={[
            "Project Files",
            ...(mood ? ["Project work"] : []),
            "Library",
          ]}
          active={tab}
          set={(x) => {
            change(x);
            search("");
          }}
        />
        <input
          type="search"
          aria-label="Find media"
          placeholder={
            tab === "Project work"
              ? "Find a task, scene or shot"
              : image
                ? "Find an image"
                : "Find a video"
          }
          value={q}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      {tab === "Project work" ? (
        <>
          <p className="prodHint">
            Place a link on the board. Open the card to get back to the original
            work.
          </p>
          {cards.map((c) => (
            <div className="prodFlex" key={refKey(c.target)}>
              <div className="prodGrow">
                <strong>{c.title}</strong>
                <small>
                  {[c.target.kind, c.detail, c.owner && name(c.owner)]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </div>
              <Btn
                icon={Plus}
                disabled={busy}
                label={"Place " + c.title}
                onClick={() => insert(null, null, null, c)}
              >
                Place
              </Btn>
            </div>
          ))}
          {!cards.length && <Empty>No matching tasks, scenes or shots.</Empty>}
        </>
      ) : (
        <>
          {writer && !b.scenes?.length && (
            <Empty>Add a scene heading in Cutroom to attach artwork.</Empty>
          )}
          {writer && !!b.scenes?.length && (
            <Field label="Scene">
              <Select
                label="Scene"
                value={anchor}
                onChange={setAnchor}
                options={b.scenes.map((s, i) => [
                  s.id,
                  i + 1 + " · " + s.heading,
                ])}
              />
            </Field>
          )}
          {!image && !!b.shots.length && (
            <Field label="Place video as">
              <Select
                label="Place video as"
                value={target}
                onChange={setTarget}
                options={[
                  ["", "New shot at end"],
                  ...b.shots.map((c) => [
                    c.clip,
                    "New version of " + c.shot + " · " + cueTime(c.start),
                  ]),
                ]}
              />
            </Field>
          )}
          <p className="prodHint">
            {tab === "Library"
              ? "A Library item will also appear in this project’s Files."
              : writer
                ? "Add a reference to this scene’s artwork."
                : story
                  ? "Use an empty panel or insert a new panel after the selected one."
                  : mood
                    ? "Place an existing image on the canvas. The card keeps this file version."
                    : "Reuse a saved project video without uploading another copy."}
          </p>
          <div className="prodShelf">
            {items.map((item) => {
              const saved = item.versions
                ? item
                : files.find((f) => f.asset === item.id);
              const version = item.versions
                ? versions[item.id] || item.versions.length
                : 1;
              return (
                <article key={item.id}>
                  <TinyMedia
                    file={item}
                    asset={!item.versions ? item : null}
                    r={{ version }}
                    wide
                  />
                  <strong title={item.name}>{item.name}</strong>
                  <small>
                    {item.folder ||
                      "Added by " + name(item.versions[version - 1].owner)}
                  </small>
                  <div className="between">
                    {item.versions?.length > 1 ? (
                      <Select
                        label={"Version of " + item.name}
                        value={version}
                        options={item.versions.map((v, i) => [
                          i + 1,
                          "v" + (i + 1),
                        ])}
                        onChange={(v) =>
                          setVersions({ ...versions, [item.id]: +v })
                        }
                      />
                    ) : (
                      <small>
                        {item.versions ? "v1" : saved ? "In files" : "Library"}
                      </small>
                    )}
                    <Btn
                      icon={Plus}
                      disabled={busy || (writer && !anchor)}
                      label={(mood ? "Place " : "Use ") + item.name}
                      onClick={async () => {
                        let file = saved;
                        if (!file) {
                          const next = await send({
                            op: "useAsset",
                            project: b.project,
                            asset: item.id,
                          });
                          file = next?.files?.find(
                            (f) =>
                              f.asset === item.id && f.project === b.project,
                          );
                        }
                        if (file)
                          insert(
                            file,
                            version,
                            target || undefined,
                            undefined,
                            writer ? anchor : undefined,
                          );
                      }}
                    >
                      {writer
                        ? "Add to scene"
                        : story
                          ? "Add panel"
                          : mood
                            ? "Place"
                            : target
                              ? "Add version"
                              : "Add shot"}
                    </Btn>
                  </div>
                </article>
              );
            })}
          </div>
          {!items.length && (
            <Empty>
              No {image ? "images" : "videos"} match in {tab}.
            </Empty>
          )}
        </>
      )}
    </section>
  );
}

function Compare({ shot }) {
  const { d } = use();
  const [a, left] = useState(shot.takes.find((t) => t.key !== shot.key)?.key),
    [b, right] = useState(shot.key);
  const [frame, set] = useState(0);
  const range = [a, b].map((k) => shot.takes.find((t) => t.key === k));
  const videos = useRef([]);
  const [failed, fail] = useState(false);
  const max = Math.max(
    0,
    Math.floor(Math.min(...range.map((t) => t?.duration || 0)) * 24) - 1,
  );
  const current = Math.min(max, frame);
  useEffect(() => {
    for (const video of videos.current)
      if (video?.readyState) video.currentTime = current / 24;
  }, [current, a, b]);
  if (!range.every(Boolean))
    return <Empty>Reopen the shot to see the latest versions.</Empty>;
  return (
    <div className="prodCompare">
      {range.map((t, i) => {
        const file = pick(d.files, t.file);
        return (
          <section key={i}>
            <Select
              label={i ? "Right version" : "Left version"}
              value={t.key}
              onChange={(k) => {
                (i ? right : left)(k);
                fail(false);
              }}
              options={shot.takes.map((v) => [
                v.key,
                "V" + v.take + " · " + pick(d.files, v.file)?.name,
              ])}
            />
            <video
              ref={(el) => (videos.current[i] = el)}
              src={fileUrl(file, t.version)}
              muted
              playsInline
              preload="auto"
              onLoadedMetadata={(e) =>
                (e.currentTarget.currentTime = current / 24)
              }
              onError={() => fail(true)}
            />
            <small>
              {t.stage} · {t.author || name(file.versions[t.version - 1].owner)}
            </small>
          </section>
        );
      })}
      <div className="row">
        <Btn
          icon={ArrowLeft}
          label="Previous frame"
          disabled={!current}
          onClick={() => set(current - 1)}
        />
        <input
          type="range"
          value={current}
          min={0}
          max={max}
          aria-label="Compare source frames"
          onChange={(e) => set(+e.target.value)}
        />
        <Btn
          icon={ArrowRight}
          label="Next frame"
          disabled={current >= max}
          onClick={() => set(current + 1)}
        />
        <strong>{cueTime(current / 24)}</strong>
      </div>
      <small>
        {failed
          ? "One version could not be played."
          : a === b
            ? "Select a different version on either side."
            : "Both previews follow the same source frame at 24 fps."}
      </small>
    </div>
  );
}
export function ShotList({ b, choose, selected, addVersion }) {
  const { d, go, open } = use();
  const [q, search] = useState(""),
    [filter, select] = useState("All shots"),
    [comp, setComp] = useState("");
  const shots = b.shots
    .map((c) => {
      const r = asShot(b, c);
      const notes = b.notes.filter((n) => n.clip === c.clip);
      const tasks = shotTasks(d, b, c.clip);
      return { c, r, notes, tasks };
    })
    .filter(
      ({ c, notes, tasks }) =>
        (filter === "All shots" ||
          (filter === "Assigned to me"
            ? tasks.some((t) => t.owner === id)
            : filter === "Changes requested"
              ? tasks.some((t) => t.review === filter)
              : notes.some((n) => n.status === "pending"))) &&
        matches(
          [
            c.shot,
            c.stage,
            ...notes.map((n) => n.note),
            ...tasks.map((t) => t.title + " " + name(t.owner)),
          ].join(" "),
          q,
        ),
    );
  return (
    <div className="prodPane">
      <div className="between wrap">
        <input
          type="search"
          aria-label="Search shots"
          placeholder="Shot, note or artist"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <Select
          label="Show shots"
          value={filter}
          onChange={select}
          options={[
            "All shots",
            "Assigned to me",
            "Pending feedback",
            "Changes requested",
          ]}
        />
      </div>
      {!shots.length && (
        <Empty>
          {b.shots.length
            ? "No matching shots."
            : "Add a video from the project or drop one on the timeline."}
        </Empty>
      )}
      {shots.map(({ c, r, notes, tasks }) => (
        <article
          key={c.clip}
          className={
            "prodShot" + (selected?.clip === c.clip ? " currentShot" : "")
          }
        >
          <div className="prodFlex">
            <button className="prodGrow" onClick={() => choose(r)}>
              <strong>
                {c.shot} · V{c.take}
              </strong>
              <small>
                {cueTime(c.start)} · {Math.round(c.length * 24)} frames ·{" "}
                {c.stage}
              </small>
            </button>
            {c.takes.length > 1 && (
              <Btn
                icon={Columns2}
                onClick={() => setComp(comp === c.clip ? "" : c.clip)}
              >
                {comp === c.clip ? "Close comparison" : "Compare"}
              </Btn>
            )}
            {addVersion && (
              <Btn
                icon={Plus}
                label={"Add version to " + c.shot}
                onClick={() => addVersion(c.clip)}
              >
                Version
              </Btn>
            )}
            <Btn icon={Link2} onClick={() => choose(r)}>
              Link
            </Btn>
            <Btn
              icon={ArrowUpRight}
              label={"Open shot " + c.shot}
              onClick={() => go(...sourceRoute(d, r))}
            />
          </div>
          {comp === c.clip && <Compare shot={c} />}
          {notes.map((n) => (
            <button
              className="shotNote"
              key={n.feedback}
              onClick={() => choose({ ...boardRef(b), ...n })}
            >
              <span>
                {cueTime(n.at)} · V{n.take}
              </span>
              <strong>{n.note}</strong>
              <Badge value={n.reverted ? "Reverted" : n.status} />
            </button>
          ))}
          {tasks.map((t) => (
            <div key={t.id} className="shotTask">
              <button
                className="shotNote"
                onClick={() => open("Task details", { task: t.id })}
              >
                <span>
                  {name(t.owner)}
                  {t.due && <small>Due {t.due}</small>}
                </span>
                <strong>
                  <TaskSymbol task={t} small />{t.title}
                  {t.review === "Changes requested" && (
                    <small>{deliveries(t).at(-1)?.decision?.note}</small>
                  )}
                </strong>
                <Badge value={t.review || t.phase} />
              </button>
              {t.owner === id &&
                !["Submitted", "Approved"].includes(t.review) &&
                t.phase !== pick(d.projects, b.project).done && (
                  <Btn
                    className="ghost green"
                    onClick={() =>
                      open("Submit delivery", {
                        task: t.id,
                        round: deliveries(t).at(-1)?.id,
                        take: r,
                      })
                    }
                  >
                    Submit V{c.take}
                  </Btn>
                )}
            </div>
          ))}
          {!tasks.length && (
            <button className="inlineAction" onClick={() => choose(r)}>
              Add a task or reference
            </button>
          )}
        </article>
      ))}
    </div>
  );
}
export function Storyboard({ project, start }) {
  const { d, open, go, send, busy, modal } = use();
  const panels = projectPanels(d, project);
  const [key, focus] = useState(
    modal.panel ||
      panels.find(
        (x) => matchesSource(x.art, start) || matchesSource(x.shot, start),
      )?.id,
  );
  const [edit, setEdit] = useState(null);
  const index = Math.max(
    0,
    panels.findIndex((p) => p.id === key),
  );
  const panel = panels[index];
  if (!panel)
    return (
      <Empty>
        Connect a Moodboard image to a SceneFlow frame to start a storyboard.
      </Empty>
    );
  const { art, shot, caption } = panel;
  const scenes = distinct(
    [...related(d, art), ...related(d, shot)].filter((r) => r.scene),
  );
  const image = describe(d, art),
    clip = describe(d, shot);
  const editable =
    pick(d.projects, project)?.managers.includes(id) ||
    pick(d.connections, panel.id)?.by === id;
  const move = async (step) => {
    focus(panel.id);
    const result = await send(
      { op: "movePanel", project, id: panel.id, step },
      "Panel moved",
    );
    if (result)
      open("Project links", {
        ...modal,
        project,
        reference: start,
        view: "Storyboard",
        revision: result.contentRev,
      });
  };
  return (
    <section className="prodPane">
      <div className="between wrap">
        <strong>
          Panel {index + 1} of {panels.length}
        </strong>
        <div className="row">
          <Btn
            icon={ArrowLeft}
            disabled={!index}
            label="Previous panel"
            onClick={() => focus(panels[index - 1].id)}
          />
          <Btn
            icon={ArrowRight}
            disabled={index >= panels.length - 1}
            label="Next panel"
            onClick={() => focus(panels[index + 1].id)}
          />
        </div>
      </div>
      <div className="prodFrames">
        <button onClick={() => go(...sourceRoute(d, art))}>
          {image.file && (
            <img src={fileUrl(image.file, art.version)} alt={image.file.name} />
          )}
          <span>
            {image.title}
            <ArrowUpRight size={15} />
          </span>
        </button>
        <button onClick={() => go(...sourceRoute(d, shot))}>
          {clip.file && (
            <video
              key={panel.id}
              muted
              preload="metadata"
              playsInline
              src={fileUrl(clip.file, shot.version)}
              onLoadedMetadata={(e) => {
                e.currentTarget.currentTime = shot.sourceTime;
              }}
            />
          )}
          <span>
            {clip.detail}
            <ArrowUpRight size={15} />
          </span>
        </button>
      </div>
      {edit?.id === panel.id ? (
        <form
          className="prodFlex"
          onSubmit={async (e) => {
            e.preventDefault();
            const result = await send(
              { op: "captionPanel", project, id: panel.id, caption: edit.text },
              "Caption saved",
            );
            if (result) {
              setEdit(null);
              open("Project links", { ...modal, revision: result.contentRev });
            }
          }}
        >
          <input
            className="prodGrow"
            aria-label="Panel caption"
            autoFocus
            value={edit.text}
            maxLength={160}
            onChange={(e) => setEdit({ ...edit, text: e.target.value })}
          />
          <Btn disabled={busy} type="button" onClick={() => setEdit(null)}>
            Cancel
          </Btn>
          <button className="btn primary" disabled={busy}>
            Save
          </button>
        </form>
      ) : (
        <div className="between wrap">
          <div className="prodFlex">
            <p className="cueNote">{caption || shot.note || image.detail}</p>
            {editable && (
              <Btn
                icon={Pencil}
                label="Edit caption"
                className="ghost"
                onClick={() => setEdit({ id: panel.id, text: caption })}
              />
            )}
          </div>
          {editable && panels.length > 1 && (
            <div className="row">
              <small>Move panel</small>
              <Btn
                icon={ArrowLeft}
                label="Move panel earlier"
                disabled={busy || index === 0}
                onClick={() => move(-1)}
              />
              <Btn
                icon={ArrowRight}
                label="Move panel later"
                disabled={busy || index === panels.length - 1}
                onClick={() => move(1)}
              />
            </div>
          )}
        </div>
      )}
      {scenes.map((r) => {
        const { label, scene } = describe(d, r);
        return (
          <button
            className="panelScene"
            key={refKey(r)}
            onClick={() => go(...sourceRoute(d, r))}
          >
            <span>
              <BookOpen size={15} />
              {label}
              <ArrowUpRight size={14} />
            </span>
            <small>{scene?.body}</small>
          </button>
        );
      })}
      <div className="prodStrip">
        {panels.map((p, i) => (
          <button
            key={p.id}
            aria-pressed={i === index}
            title={p.caption || p.shot.shot}
            onClick={() => focus(p.id)}
          >
            <TinyMedia r={p.art} />
            <small>
              {String(i + 1).padStart(2, "0")} · {p.shot.shot}
            </small>
          </button>
        ))}
      </div>
    </section>
  );
}

export function ConnectWork({ r, choices }) {
  const { d, send, open, busy, modal } = use();
  const { b } = describe(d, r);
  const [value, set] = useState(""),
    [q, find] = useState(""),
    [category, change] = useState("Reference"),
    [caption, write] = useState("");
  const [frame, seek] = useState(0);
  const video = useRef();
  const connected = related(d, r);
  const options = [
    ...d.boards
      .filter((x) => x.project === b.project && x.id !== b.id)
      .flatMap((other) =>
        choices(d, other).map(([ref, label]) => [
          ref,
          other.type + " · " + label,
        ]),
      ),
    ...d.files
      .filter((f) => f.project === b.project)
      .map((f) => [asFile(f), "File · " + f.name + " · v" + f.versions.length]),
  ].filter(
    ([ref, label]) =>
      ((ref.clip && !ref.feedback) ||
        !connected.some((link) => refKey(link) === refKey(ref))) &&
      matches(label, q),
  );
  const item = options.find(([ref]) => refKey(ref) === value)?.[0];
  const target = item && describe(d, item);
  const shot =
    item?.clip &&
    !item.feedback &&
    target.b.shots.find((x) => x.clip === item.clip);
  const to = shot ? moment(target.b, shot, shot.start + frame / 24) : item;
  const pairing = (r.image && to?.clip) || (r.clip && to?.image);
  const duplicate = to && connected.some((link) => refKey(link) === refKey(to));
  const archived = locateFrame(b, r).archived;
  const sourceLinks = sceneItems(d, r);
  const save = async (action, message) => {
    const next = await send({ ...action, project: b.project }, message);
    if (next) {
      set("");
      find("");
      write("");
      seek(0);
      open("Project links", {
        ...modal,
        revision: next.contentRev,
        reference: r,
      });
    }
  };
  return (
    <div className="prodPane">
      <p className="prodHint">
        Link to <strong>{describe(d, r).label}</strong>
      </p>
      {archived ? (
        <Empty>Choose a frame in the current edit to make a new link.</Empty>
      ) : (
        <>
          <input
            type="search"
            value={q}
            placeholder="Find a scene, shot, image or file"
            aria-label="Find a project reference"
            onChange={(e) => {
              find(e.target.value);
              set("");
            }}
          />
          <Select
            label="Project reference"
            value={value}
            first={
              options.length ? "Choose a reference" : "No matching references"
            }
            onChange={(k) => {
              set(k);
              seek(0);
            }}
            options={options.map(([ref, label]) => [refKey(ref), label])}
          />
          {item && (
            <>
              {shot && (
                <div className="prodPickFrame">
                  <video
                    ref={video}
                    key={value}
                    muted
                    playsInline
                    preload="metadata"
                    src={fileUrl(target.file, item.version)}
                    onLoadedMetadata={(e) =>
                      (e.currentTarget.currentTime = to.sourceTime)
                    }
                  />
                  <div className="prodGrow">
                    <strong>
                      {cueTime(to.at)} · V{to.take}
                    </strong>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0, Math.ceil(shot.length * 24) - 1)}
                      value={frame}
                      aria-label="Choose a frame"
                      onChange={(e) => {
                        seek(+e.target.value);
                        video.current.currentTime =
                          shot.offset + +e.target.value / 24;
                      }}
                    />
                    <small>Choose the frame to link.</small>
                  </div>
                </div>
              )}
              {imgFile(target.file) && (
                <div className="prodFlex">
                  <TinyMedia r={item} />
                  <strong>{target.file.name}</strong>
                </div>
              )}
              {(r.scene || item.scene) && (
                <Field label="Breakdown category">
                  <Select
                    value={category}
                    options={categories}
                    onChange={change}
                  />
                </Field>
              )}
              {pairing && (
                <Field label="Storyboard caption">
                  <input
                    value={caption}
                    placeholder="Optional direction for this panel"
                    maxLength={160}
                    onChange={(e) => write(e.target.value)}
                  />
                </Field>
              )}
              <Btn
                className="primary"
                icon={Link2}
                disabled={busy || duplicate}
                onClick={() =>
                  save(
                    { op: "connectWork", from: r, to, caption, category },
                    pairing
                      ? "Storyboard panel added"
                      : "Connected in this project",
                  )
                }
              >
                {duplicate
                  ? "Already connected"
                  : pairing
                    ? "Add storyboard panel"
                    : "Connect reference"}
              </Btn>
            </>
          )}
        </>
      )}
      {sourceLinks.length > 0 && (
        <section className="relatedWork">
          <h3>Connections</h3>
          {sourceLinks.map((x) => (
            <div key={x.connection} className="prodFlex">
              <span className="prodGrow">
                {describe(d, x).label}
                <small>
                  {x.category} · {x.kind}
                </small>
              </span>
              {(pick(d.connections, x.connection)?.by === id ||
                pick(d.projects, b.project)?.managers.includes(id)) && (
                <Btn
                  disabled={busy}
                  className="ghost"
                  icon={Unlink}
                  label={"Unlink " + describe(d, x).label}
                  onClick={() =>
                    save(
                      { op: "disconnectWork", id: x.connection },
                      "Reference unlinked · Files kept",
                    )
                  }
                >
                  Unlink
                </Btn>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

export function LibraryView({ project, inline = false }) {
  const { d, open, send, busy, go } = use();
  const [q, find] = useViewSetting("librarySearch", ""),
    [folder, limit] = useViewSetting("libraryFolder", ""),
    [kind, select] = useViewSetting("libraryType", "");
  const [onlyLinked, toggle] = useState(false);
  const [dest, choose] = useState(project || "");
  const linked = (a) =>
    d.files.find((f) => f.asset === a.id && f.project === dest);
  const available = d.library.filter(
    (a) => !dest || canLinkAsset(d, dest, a.id),
  );
  const items = available.filter(
    (a) =>
      matches([a.name, a.type, a.folder].join(" "), q) &&
      (!folder || folder === a.folder) &&
      (!kind || kind === a.type) &&
      (!onlyLinked || linked(a)),
  );
  if (d.deployed)
    return (
      <>
        {!inline && <Heading>Library</Heading>}
        <section className="panel box stack">
          <span className="prodPending">
            <Construction size={16} /> Under construction
          </span>
          <h2>Shared asset library</h2>
          <p>
            NAS indexing is being prepared. You can already upload files, keep
            versions and attach references inside each project.
          </p>
          <div>
            <Btn
              onClick={() =>
                project ? go("Projects", project, "Files") : go("Projects")
              }
            >
              {project ? "Open project files" : "Browse projects"}
            </Btn>
          </div>
        </section>
      </>
    );
  const filters = (k) => [...new Set(available.map((x) => x[k]))].sort();
  return (
    <div className={"prodLibrary" + (inline ? " inline" : "")}>
      {!inline && (
        <Heading
          sub="Browse sample assets and link them to a project."
          actions={
            <span className="prodPending">
              <Construction size={15} /> NAS indexing · Under construction
            </span>
          }
        >
          Library
        </Heading>
      )}
      <div className="prodFilters">
        <input
          type="search"
          aria-label="Search Library"
          placeholder="Find a file or folder"
          value={q}
          onChange={(e) => find(e.target.value)}
        />
        <Select
          label="Library folder"
          value={folder}
          first="All folders"
          options={filters("folder")}
          onChange={limit}
        />
        <Select
          label="Library type"
          value={kind}
          first="All types"
          options={filters("type")}
          onChange={select}
        />
      </div>
      <div className="between wrap">
        <small>{plural(items.length, "asset")}</small>
        {!project && (
          <Select
            label="Destination project"
            first="Choose project to link"
            value={dest}
            options={d.projects.map((p) => [p.id, p.path])}
            onChange={(v) => {
              choose(v);
              toggle(false);
            }}
          />
        )}
        {dest && (
          <label className="row">
            <input
              type="checkbox"
              checked={onlyLinked}
              onChange={(e) => toggle(e.target.checked)}
            />
            Linked only
          </label>
        )}
      </div>
      <div className="prodShelf">
        {items.map((a) => {
          const file = linked(a);
          return (
            <article key={a.id}>
              <button
                className="prodAsset"
                onClick={() =>
                  open("File details", { asset: a.id, project: dest })
                }
              >
                <TinyMedia asset={a} wide />
                <strong>{a.name}</strong>
                <small>
                  {a.folder} · {a.type}
                </small>
              </button>
              {file ? (
                <Btn
                  icon={Check}
                  className="ghost green"
                  onClick={() =>
                    open("File details", { file: file.id, project: dest })
                  }
                >
                  In Project Files
                </Btn>
              ) : (
                <Btn
                  icon={Link2}
                  disabled={busy}
                  onClick={async () => {
                    if (!dest) return open("File details", { asset: a.id });
                    const result = await send(
                      { op: "useAsset", project: dest, asset: a.id },
                      "Linked to " + pathOf(d, dest),
                    );
                    if (inline && result)
                      open("File details", {
                        project: dest,
                        file: result.files.find(
                          (f) => f.project === dest && f.asset === a.id,
                        ).id,
                      });
                  }}
                >
                  Link to project
                </Btn>
              )}
            </article>
          );
        })}
      </div>
      {!items.length && (
        <Empty>
          {available.length
            ? "No matching assets."
            : dest
              ? "No Library items have been shared with this project."
              : "No Library items have been shared with you."}
        </Empty>
      )}
      {dest && !inline && (
        <Btn icon={Folder} onClick={() => go("Projects", dest, "Files")}>
          Open project files
        </Btn>
      )}
    </div>
  );
}
export function ProjectLibrary() {
  const { modal } = use();
  return (
    <>
      <p className="prodHint">
        <ProjectLocation project={modal.project} /> · Local samples
      </p>
      <LibraryView inline project={modal.project} />
    </>
  );
}
