import { ProjectLocation } from "./project-navigation";
import React, { useEffect, useRef, useState } from "react";
import {
  ScanLine,
  Plus,
  X,
  SquareDashed,
  Lasso,
  MousePointer2,
  Undo2,
  Redo2,
  Eye,
  EyeOff,
  ArrowUpRight,
  ChevronRight,
  Link2,
  Trash2,
  Download,
  CheckSquare,
  Images,
  Pencil,
} from "lucide-react";
import {
  use,
  id,
  manager,
  pick,
  name,
  dates,
  users,
  plural,
  fileUrl,
  imgFile,
  Btn,
  Select,
  Field,
  Empty,
  Avatar,
  MemberLink,
} from "./shared";
import {
  pictureFor,
  forTask,
  pictureCategories,
  pictureCsv,
  bounds,
  hasOutline,
  reshape,
} from "./picture.mjs";
import { sourceRoute, boardRef } from "./creative-links.mjs";
import "./picture.css";

export function PictureButton({
  file,
  version = file.versions.length,
  source,
  compact = false,
  returnTo,
}) {
  const { d, open } = use();
  const n = pictureFor(d, file.id, version)?.items.length;
  if (!imgFile(file) || (!manager && !n) || (process.env.KHP_AUTH && !file.versions[version-1]?.still)) return null;
  const label = n
    ? "View breakdown · " + plural(n, "area")
    : "Break down image";
  return (
    <Btn
      className={compact ? "picShortcut " + (n ? "hasAreas" : "") : ""}
      icon={ScanLine}
      label={label}
      onClick={() =>
        open("Picture breakdown", {
          file: file.id,
          project: file.project,
          v: version,
          source,
          returnTo,
        })
      }
    >
      {compact ? (
        <>
          {n || null}
          <span className="picShortcutLabel">
            {n ? (n === 1 ? "area" : "areas") : "Break down"}
          </span>
        </>
      ) : (
        label
      )}
    </Btn>
  );
}

function Mark({ item, index, active, edit, mini = false }) {
  const { x, y, w, h, points } = item;
  const style = {
    left: x * 100 + "%",
    top: y * 100 + "%",
    width: w * 100 + "%",
    height: h * 100 + "%",
  };
  return (
    <div
      className={
        "picMark " + (active ? "picked " : "") + (points ? "outline" : "")
      }
      style={style}
      data-area={item.id}
    >
      {points && (
        <svg viewBox="0 0 1 1" preserveAspectRatio="none">
          <polygon
            points={points
              .map(([a, b]) => (a - x) / w + "," + (b - y) / h)
              .join(" ")}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
      {!mini && <span className="picIndex">{index + 1}</span>}
      {!mini && active && edit && (
        <span data-handle="resize" className="picHandle" />
      )}
    </div>
  );
}
export function PictureThumb({ file, record, area }) {
  return (
    <span className="picThumb">
      <img alt="" src={fileUrl(file, record.version)} />
      {record.items.map(
        (i, n) =>
          (!area || area === i.id) && (
            <Mark mini key={i.id} item={i} active index={n} />
          ),
      )}
    </span>
  );
}
export function TaskPictures({ task }) {
  const { d, open } = use();
  const pictures = forTask(d, task.id);
  if (!pictures.length) return null;
  return (
    <section className="panel box taskPictures">
      <div className="row">
        <ScanLine size={17} />
        <h3>Marked references</h3>
      </div>
      {pictures.map((b) => {
        const file = pick(d.files, b.file);
        if (!file) return null;
        return b.items
          .filter((i) => i.task === task.id)
          .map((i) => (
            <button
              className="picRef"
              key={[b.file, b.version, i.id].join("/")}
              onClick={() =>
                open("Picture breakdown", {
                  file: file.id,
                  project: file.project,
                  v: b.version,
                  area: i.id,
                })
              }
            >
              <PictureThumb file={file} record={b} area={i.id} />
              <span>
                <small>
                  {file.name} · v{b.version}
                  {file.versions.length !== b.version
                    ? " · Earlier revision"
                    : ""}
                </small>
                <strong>{i.title}</strong>
                {i.note && <span>{i.note}</span>}
              </span>
              <ArrowUpRight size={16} />
            </button>
          ));
      })}
    </section>
  );
}

function Canvas({
  file,
  version,
  items,
  active,
  onSelect,
  tool,
  add,
  modify,
  visible,
  edit,
}) {
  const surface = useRef(null),
    gesture = useRef(null);
  const { say } = use();
  const [draft, draw] = useState(null),
    [failed, fail] = useState(false);
  function coord(e) {
    const { left, top, width, height } =
      surface.current.getBoundingClientRect();
    const unit = (n) => Math.max(0, Math.min(n, 1));
    return [unit((e.clientX - left) / width), unit((e.clientY - top) / height)];
  }
  function down(e) {
    if (e.button !== 0 || !e.isPrimary || !visible) return;
    const key = e.target.closest("[data-area]")?.dataset.area;
    const item =
      (!edit || tool === "select") && items.find((i) => i.id === key);
    if (item) onSelect(key);
    if (!edit || (!item && tool === "select")) return;
    e.preventDefault();
    const start = coord(e);
    gesture.current = {
      start,
      points: [start],
      item,
      resize: e.target.dataset.handle === "resize",
    };
    surface.current.setPointerCapture(e.pointerId);
  }
  function drag(e) {
    const g = gesture.current;
    if (!g || !e.isPrimary) return;
    const [x, y] = coord(e),
      [sx, sy] = g.start;
    const i = g.item;
    if (i) {
      const change = g.resize
        ? { w: Math.min(1 - i.x, x - i.x), h: Math.min(1 - i.y, y - i.y) }
        : { x: i.x + x - sx, y: i.y + y - sy };
      return reshape(i, { ...i, ...change });
    }
    if (tool === "lasso") {
      if (g.points.length >= 200)
        g.points = g.points.filter((_, i) => i % 2 === 0);
      g.points.push([x, y]);
      return { ...bounds(g.points), points: g.points };
    }
    return bounds([g.start, [x, y]]);
  }
  function up(e) {
    const g = gesture.current;
    if (!g || !e.isPrimary) return;
    const r = drag(e);
    gesture.current = null;
    draw(null);
    if (g.item) {
      if (["x", "y", "w", "h"].some((k) => Math.abs(g.item[k] - r[k]) > 0.001))
        modify(r);
    } else if (
      r.w > 0.012 &&
      r.h > 0.012 &&
      (!r.points || hasOutline(r.points))
    )
      add(r);
    else if (r.points) say("Trace around an area, or use Box.");
    else
      add(
        reshape(
          {},
          { x: g.start[0] - 0.075, y: g.start[1] - 0.085, w: 0.15, h: 0.17 },
        ),
      );
  }
  if (failed)
    return (
      <Empty>This revision could not be loaded. Reopen the project file.</Empty>
    );
  return (
    <div className="picStage">
      <div
        ref={surface}
        className={
          "picSurface " +
          (edit && visible ? "drawing " : "") +
          (tool !== "select" ? "cross" : "")
        }
        onPointerDown={down}
        onPointerMove={(e) => {
          if (gesture.current && e.isPrimary) draw(drag(e));
        }}
        onPointerUp={up}
        onLostPointerCapture={() => {
          gesture.current = null;
          draw(null);
        }}
      >
        <img
          src={fileUrl(file, version)}
          alt={file.name}
          draggable={false}
          onError={() => fail(true)}
        />
        {visible &&
          items.map((i, n) => (
            <Mark
              key={i.id}
              index={n}
              item={draft?.id === i.id ? draft : i}
              active={i.id === active}
              edit={edit}
            />
          ))}
        {visible && draft && !draft.id && draft.w > 0 && draft.h > 0 && (
          <Mark item={draft} active index={items.length} />
        )}
      </div>
    </div>
  );
}

function Assignment({ p, value, set }) {
  return (
    <div className="picFields">
      <Field label="Assign to">
        <Select
          label="Assign to"
          value={value.owner}
          onChange={(owner) => set({ ...value, owner })}
          options={users(p).map((u) => [u, name(u)])}
        />
      </Field>
      <Field label="Phase">
        <Select
          label="Phase"
          value={value.phase}
          onChange={(phase) => set({ ...value, phase })}
          options={p.phases.filter((x) => x !== p.done)}
        />
      </Field>
      <Field label="Due date">
        <input
          aria-label="Due date"
          type="date"
          value={value.due || ""}
          onChange={(e) => set({ ...value, due: e.target.value })}
        />
      </Field>
    </div>
  );
}
function AreaForm({ item: i, patch, remove, p, group, setGroup, initial }) {
  const { d } = use();
  const tasks = d.tasks.filter((t) => t.project === p.id);
  const scenes = d.boards
    .filter((b) => b.project === p.id && b.type === "Cutroom")
    .flatMap((b) =>
      (b.scenes || []).map((s) => [
        JSON.stringify({ board: b.id, scene: s.id }),
        b.name + " · " + s.heading,
      ]),
    );
  const mode = i.group
    ? "group"
    : i.create
      ? "new"
      : i.task
        ? "existing"
        : "none";
  const canCreate = p.phases.some((x) => x !== p.done);
  const departments = [
    ...new Set(
      [
        ...d.teams.filter((t) => t.type === "Department").map((t) => t.name),
        ...users(p).map((u) => d.people[u].team),
        i.department,
      ].filter(Boolean),
    ),
  ];
  return (
    <div className="areaForm">
      <div className="row">
        <input
          aria-label="Area name"
          maxLength={120}
          className="areaName"
          placeholder="Name this area"
          value={i.title}
          onChange={(e) => patch({ title: e.target.value })}
        />
        <Btn
          label="Remove area"
          icon={Trash2}
          className="ghost"
          onClick={remove}
        />
      </div>
      <textarea
        aria-label="Instructions"
        rows="2"
        maxLength={1200}
        placeholder="Add instructions for the artist…"
        value={i.note || ""}
        onChange={(e) => patch({ note: e.target.value })}
      />
      <div className="picFields">
        <Field label="Category">
          <Select
            label="Category"
            value={i.category}
            options={pictureCategories}
            onChange={(category) => patch({ category })}
          />
        </Field>
        <Field label="Task">
          <Select
            label="Task action"
            value={mode}
            options={[
              ["none", "Reference only"],
              ...(canCreate
                ? [
                    ["new", "New task"],
                    ["group", "Group into one task"],
                  ]
                : []),
              ...(tasks.length ? [["existing", "Link existing task"]] : []),
            ]}
            onChange={(m) =>
              patch({
                group: m === "group",
                task: m === "existing" ? i.original || tasks[0]?.id : undefined,
                create: m === "new" ? initial : undefined,
              })
            }
          />
        </Field>
      </div>
      {mode === "existing" && (
        <Select
          label="Existing task"
          options={tasks.map((t) => [t.id, t.title + " · " + name(t.owner)])}
          value={i.task}
          onChange={(task) => patch({ task })}
        />
      )}
      {mode === "new" && (
        <Assignment
          p={p}
          value={i.create}
          set={(create) => patch({ create })}
        />
      )}
      {mode === "group" && (
        <div className="picGroup">
          <small>All grouped areas become checklist items on one task.</small>
          <input
            aria-label="Group task title"
            maxLength={120}
            placeholder="Group task title"
            value={group.title}
            onChange={(e) => setGroup({ ...group, title: e.target.value })}
          />
          <Assignment p={p} value={group} set={setGroup} />
        </div>
      )}
      {!canCreate && (
        <small>Set up an open phase on the taskboard to create tasks.</small>
      )}
      <details className="picProduction">
        <summary>Production details</summary>
        <div className="picFields">
          <Field label="Department">
            <Select
              label="Department"
              first="Optional"
              options={departments}
              value={i.department}
              onChange={(department) => patch({ department })}
            />
          </Field>
          {scenes.length > 0 && (
            <Field label="Cutroom scene">
              <Select
                label="Cutroom scene"
                first="Optional"
                options={scenes}
                value={i.scene ? JSON.stringify(i.scene) : ""}
                onChange={(s) =>
                  patch({ scene: s ? JSON.parse(s) : undefined })
                }
              />
            </Field>
          )}
          {[
            ["hours", "Hours"],
            ...(!process.env.KHP_AUTH || p.record?.cost_access==="manage" ? [["cost", "Cost (BDT)"]] : []),
          ].map(([k, label]) => (
            <Field label={label} key={k}>
              <input
                type="number"
                min="0"
                step="0.25"
                placeholder="0"
                value={i[k] ?? ""}
                onChange={(e) =>
                  patch({ [k]: e.target.value === "" ? "" : +e.target.value })
                }
              />
            </Field>
          ))}
        </div>
      </details>
    </div>
  );
}

function pictureLink(record, area) {
  return (
    location.origin +
    location.pathname +
    "#/Projects/" +
    record.project +
    "/File/" +
    record.file +
    "/" +
    record.version +
    "~" +
    area.id
  );
}
export function PictureEditor({ embedded = false }) {
  const { d, modal: m, send, show, open, say, busy, go } = use();
  const file = pick(d.files, m.file),
    p = pick(d.projects, file?.project),
    v = m.v;
  const current = pictureFor(d, m.file, v);
  const [saved, setSaved] = useState(current);
  const [items, setItems] = useState(current?.items || []);
  const [edit, setEdit] = useState(manager && !items.length && !m.area);
  const [active, select] = useState(m.area || items[0]?.id);
  const [visible, showMarks] = useState(true),
    [tool, choose] = useState(items.length ? "select" : "box");
  const [past, remember] = useState([]),
    [future, redo] = useState([]);
  const [review, check] = useState(false),
    [discard, ask] = useState(false);
  const initial = {
    owner: id,
    phase: p?.phases.find((x) => x !== p.done),
    due: "",
  };
  const [group, setGroup] = useState({ ...initial, title: "" });
  const holder = useRef(null),
    chooser = useRef(null);
  const area = pick(items, active),
    dirty =
      items !== (saved?.items || undefined) &&
      (items.length > 0 || !!saved?.items.length);
  const changed = (current?.revision || 0) !== (saved?.revision || 0);
  const canEdit = edit && manager && !review && !busy && !discard;
  const close = () => {
    if (dirty && !discard) {
      ask(true);
      return;
    }
    if (m.returnTo) open(m.returnTo.type, m.returnTo);
    else show(null);
  };
  useEffect(() => {
    if (embedded) return;
    const dialog = holder.current;
    dialog.showModal();
    return () => dialog.close();
  }, [embedded]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    if (!active) return;
    const button = chooser.current?.querySelector('[aria-pressed="true"]');
    if (button) button.scrollIntoView({ block: "nearest" });
  }, [active, review]);
  function replace(next) {
    remember([...past.slice(-29), items]);
    redo([]);
    setItems(next);
    ask(false);
  }
  const modify = (i) => replace(items.map((x) => (x.id === i.id ? i : x)));
  function focus(key) {
    select(key);
    showMarks(true);
  }
  function add(rect) {
    if (items.length >= 80) return say("This image already has 80 areas.");
    const key = crypto.randomUUID();
    replace([
      ...items,
      {
        ...rect,
        id: key,
        title: "Area " + (items.length + 1),
        category: "Artwork",
        note: "",
      },
    ]);
    focus(key);
    choose("select");
    requestAnimationFrame(() =>
      holder.current?.querySelector(".areaName")?.select(),
    );
  }
  function restore(next) {
    setSaved(next);
    setItems(next?.items || []);
    remember([]);
    redo([]);
    ask(false);
    check(false);
    setEdit(false);
    focus(pick(next?.items || [], active)?.id || next?.items[0]?.id);
  }
  function jump(dest, stack) {
    if (!stack.length) return;
    const next = stack.at(-1);
    dest(stack.slice(0, -1));
    if (dest === remember) redo([...future, items]);
    else remember([...past, items]);
    setItems(next);
    focus(pick(next, active)?.id || next.at(-1)?.id);
  }
  const grouped = items.filter((i) => i.group);
  const count = items.filter((i) => i.create).length + Number(!!grouped.length);
  const missing = items.find(
    (i) =>
      !i.title.trim() ||
      (i.group && !group.title.trim()) ||
      i.hours < 0 ||
      i.cost < 0,
  );
  const lost =
    saved?.items.filter(
      (i) =>
        i.task && !items.some((row) => row.id === i.id && row.task === i.task),
    ) || [];
  const linked = new Set(items.map((i) => i.task).filter(Boolean)).size;
  const destination = d.boards
    .filter((b) => b.type === "Moodboard" && b.project === file?.project)
    .flatMap((b) =>
      (b.images || [])
        .filter((x) => x.file === m.file && x.version === v)
        .map((x) => ({ b, ref: { ...boardRef(b), ...x } })),
    );
  async function save() {
    const data = await send(
      {
        op: "picture",
        project: p.id,
        file: m.file,
        version: v,
        revision: saved?.revision || 0,
        ...(process.env.KHP_AUTH && {ledgerVersion:saved?.ledgerVersion}),
        items,
        source: m.source,
        group: grouped.length ? group : undefined,
      },
      count
        ? plural(count, "task") + " created · " + p.name
        : "Picture breakdown saved",
      undefined,
      undefined,
      undefined,
      d.contentRev,
    );
    if (data) restore(pictureFor(data, m.file, v));
  }
  const scene =
    area?.scene &&
    d.boards
      .find((b) => b.id === area.scene.board)
      ?.scenes?.find((s) => s.id === area.scene.scene);
  const work = area?.task && pick(d.tasks, area.task);
  const missingArea = m.area && !items.some((i) => i.id === m.area) && !edit;
  const valid = file?.versions[v - 1] && p && imgFile(file);
  const content = (
    <>
      <div className="picHeader between">
        <div className="row">
          <ScanLine size={20} />
          <div>
            <h2>Picture breakdown</h2>
            {valid && (
              <small>
                {p.name} / {file.name} · v{v}
                {file.versions.length !== v ? " · Earlier revision" : ""}
              </small>
            )}
          </div>
        </div>
        <div className="row">
          {!edit && valid && manager && items.length > 0 && (
            <a
              className="btn ghost picExport"
              title="Export estimates (CSV)"
              href={
                "data:text/csv;charset=utf-8,%EF%BB%BF" +
                encodeURIComponent(pictureCsv(d, items))
              }
              download={file.name + "-v" + v + "-breakdown.csv"}
            >
              <Download size={15} />
              CSV
            </a>
          )}
          {!edit && valid && manager && !missingArea && (
            <Btn
              icon={Pencil}
              onClick={() => {
                setEdit(true);
                showMarks(true);
                choose(items.length ? "select" : "box");
              }}
            >
              Edit<span className="picLong"> breakdown</span>
            </Btn>
          )}
          <Btn
            className="ghost"
            label="Close breakdown"
            icon={X}
            disabled={busy}
            onClick={() => (discard ? ask(false) : close())}
          />
        </div>
      </div>
      {!valid || missingArea ? (
        <Empty>
          This marked area is unavailable. <Btn onClick={close}>Back</Btn>
        </Empty>
      ) : (
        <div className="picBody">
          <div className="picLeft">
            <div className="picToolbar between">
              {canEdit ? (
                <div className="row">
                  {[
                    [MousePointer2, "select", "Select"],
                    [SquareDashed, "box", "Box"],
                    [Lasso, "lasso", "Lasso"],
                  ].map(([Icon, key, label]) => (
                    <Btn
                      key={key}
                      className="ghost"
                      aria-pressed={key === tool}
                      icon={Icon}
                      label={label}
                      onClick={() => {
                        choose(key);
                        showMarks(true);
                      }}
                    >
                      {label}
                    </Btn>
                  ))}
                  <Btn
                    icon={Undo2}
                    className="ghost"
                    label="Undo area edit"
                    disabled={!past.length}
                    onClick={() => jump(remember, past)}
                  />
                  <Btn
                    icon={Redo2}
                    className="ghost"
                    label="Redo area edit"
                    disabled={!future.length}
                    onClick={() => jump(redo, future)}
                  />
                </div>
              ) : (
                <strong>
                  {review ? "Review assignments" : "Image reference"}
                </strong>
              )}
              <Btn
                icon={visible ? Eye : EyeOff}
                className="ghost"
                label={visible ? "Hide marks" : "Show marks"}
                onClick={() => showMarks(!visible)}
              />
            </div>
            <Canvas
              file={file}
              version={v}
              items={items}
              active={active}
              onSelect={focus}
              tool={tool}
              add={add}
              modify={modify}
              visible={visible}
              edit={canEdit}
            />
            <div className="picHint">
              {canEdit ? (
                tool === "select" ? (
                  "Move a mark or drag its corner to resize."
                ) : tool === "lasso" ? (
                  "Trace the outline of an item."
                ) : (
                  "Drag to draw an area or click to place a box."
                )
              ) : (
                <>
                  {!dirty && (
                    <button
                      className="inlineAction"
                      onClick={() => open("File details", { file: file.id, v })}
                    >
                      Project file <ArrowUpRight size={13} />
                    </button>
                  )}
                  {!dirty &&
                    destination.slice(0, 2).map(({ b, ref }) => (
                      <button
                        className="inlineAction"
                        key={ref.id + ref.image}
                        onClick={() => go(...sourceRoute(d, ref))}
                      >
                        <Images size={14} />
                        {b.name}
                        <ArrowUpRight size={13} />
                      </button>
                    ))}
                  {review && (
                    <small>
                      <ProjectLocation project={p.id} /> ·{" "}
                      {plural(count, "new task")}
                    </small>
                  )}
                </>
              )}
            </div>
          </div>
          <div className="picSide">
            <div className="picToolbar between">
              <h3>
                {review ? "Confirm work" : "Areas"} <em>{items.length}</em>
              </h3>
              {canEdit ? (
                <Btn
                  className="ghost green"
                  icon={Plus}
                  onClick={() => {
                    const offset = (items.length % 6) * 0.035;
                    add({
                      x: 0.36 + offset,
                      y: 0.38 + offset,
                      w: 0.25,
                      h: 0.22,
                    });
                  }}
                >
                  Add area
                </Btn>
              ) : (
                <small>{linked ? plural(linked, "linked task") : ""}</small>
              )}
            </div>
            <div
              className={
                "picList " + (review ? "review" : canEdit ? "editing" : "")
              }
              ref={chooser}
            >
              {items.map((i, n) => {
                const t = pick(d.tasks, i.task);
                const assignment = i.group ? group : i.create;
                return (
                  <button
                    key={i.id}
                    aria-pressed={active === i.id}
                    onClick={() => focus(i.id)}
                  >
                    <span className="picIndex">{n + 1}</span>
                    <span>
                      <strong>{i.title || "Untitled area"}</strong>
                      <small>
                        {assignment
                          ? (i.group ? "Group · " + group.title : "New task") +
                            " · " +
                            name(assignment.owner)
                          : t
                            ? name(t.owner) + " · " + t.phase
                            : i.category + " · Reference only"}
                      </small>
                      {review && assignment && (
                        <small>
                          {assignment.phase} · {dates(assignment.due)}
                        </small>
                      )}
                      {review && t && <small>Linked to {t.title}</small>}
                    </span>
                    {t ? (
                      <Avatar u={t.owner} s={21} />
                    ) : assignment ? (
                      <CheckSquare size={15} />
                    ) : (
                      <ChevronRight size={15} />
                    )}
                  </button>
                );
              })}
              {!items.length && (
                <div className="picBlank">
                  <ScanLine size={30} />
                  <strong>
                    {canEdit ? "Mark the first area" : "No areas yet"}
                  </strong>
                  <small>
                    {canEdit
                      ? "Draw on the image or use Add area. Each area can become a task."
                      : "A project lead can mark areas for this image."}
                  </small>
                </div>
              )}
            </div>
            {!review && area && (
              <div className="picDetail" key={area.id}>
                {canEdit ? (
                  <AreaForm
                    item={area}
                    p={p}
                    group={group}
                    setGroup={setGroup}
                    initial={initial}
                    patch={(patch) =>
                      modify({
                        ...area,
                        original: area.original || area.task,
                        ...patch,
                      })
                    }
                    remove={() => {
                      const next = items.filter((i) => i !== area);
                      replace(next);
                      focus(next[0]?.id);
                    }}
                  />
                ) : (
                  <div className="picSummary">
                    <small>
                      {[
                        area.category,
                        area.department,
                        area.hours != null && area.hours + " hours",
                        manager && area.cost != null && "৳" + area.cost,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                    <h3>{area.title}</h3>
                    {area.note && <p>{area.note}</p>}
                    {scene && (
                      <button
                        className="inlineAction"
                        onClick={() =>
                          go("Cutroom", p.id, area.scene.board, scene.id)
                        }
                      >
                        {scene.heading}
                        <ArrowUpRight size={14} />
                      </button>
                    )}
                    {work && (
                      <div className="picWork memberActionRow">
                        <CheckSquare size={17} />
                        <span>
                          <button onClick={() => open("Task details", { task: work.id })}><strong>{work.title}</strong></button>
                          <small>
                            <MemberLink u={work.owner} /> · {dates(work.due)}
                          </small>
                        </span>
                        <ArrowUpRight size={16} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
            {review && lost.length > 0 && (
              <p className="picWarn">
                {plural(lost.length, "area")} will be unlinked. Existing tasks
                stay in the project.
              </p>
            )}
            <div className="picFooter">
              {changed && (
                <p className="picWarn">
                  A newer breakdown is available.{" "}
                  <button
                    className="inlineAction"
                    onClick={() => restore(current)}
                  >
                    Load saved version
                  </button>
                </p>
              )}
              {discard ? (
                <>
                  <strong>Discard unsaved changes?</strong>
                  <div className="row end">
                    <Btn onClick={() => ask(false)}>Keep editing</Btn>
                    <Btn onClick={close}>Discard</Btn>
                  </div>
                </>
              ) : edit ? (
                <>
                  {missing && (
                    <small className="picWarn">
                      Add names and check the estimates before saving.
                    </small>
                  )}
                  <div className="row end">
                    <Btn
                      disabled={busy}
                      onClick={() => (review ? check(false) : restore(current))}
                    >
                      {review ? "Back" : "Cancel"}
                    </Btn>
                    <Btn
                      className="primary"
                      disabled={!dirty || !!missing || busy || changed}
                      onClick={() =>
                        !review && (count || lost.length) ? check(true) : save()
                      }
                    >
                      {!review && (count || lost.length)
                        ? "Review changes"
                        : count
                          ? "Create " + plural(count, "task")
                          : "Save breakdown"}
                    </Btn>
                  </div>
                </>
              ) : (
                <div className="between">
                  {area && (
                    <Btn
                      icon={Link2}
                      className="ghost"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(
                            pictureLink(saved, area),
                          );
                          say("Area link copied · Project access required");
                        } catch {
                          say("Could not copy this link.");
                        }
                      }}
                    >
                      Copy link
                    </Btn>
                  )}
                  {work ? (
                    <Btn
                      className="primary"
                      onClick={() => open("Task details", { task: work.id })}
                    >
                      Open task <ArrowUpRight size={14} />
                    </Btn>
                  ) : (
                    manager &&
                    initial.phase &&
                    area && (
                      <Btn
                        className="primary"
                        icon={Plus}
                        onClick={() => {
                          setEdit(true);
                          choose("select");
                          modify({ ...area, create: initial });
                        }}
                      >
                        Create task
                      </Btn>
                    )
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
  if (embedded)
    return (
      <section ref={holder} className="picWindow embedded panel">
        {content}
      </section>
    );
  return (
    <dialog
      ref={holder}
      className="picWindow"
      aria-label="Picture breakdown"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") e.stopPropagation();
      }}
    >
      {content}
      <PicToast />
    </dialog>
  );
}
function PicToast() {
  const { toast } = use();
  return toast ? (
    <div className="toast" role="status">
      {toast}
    </div>
  ) : null;
}
