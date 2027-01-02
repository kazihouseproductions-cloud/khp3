import { useState } from "react";
import { assignedTo } from "./task-views.mjs";
import {
  ChevronDown,
  ChevronRight,
  ArrowDown,
  Link2,
  ArrowUp,
  ArrowUpRight,
  Columns2,
  GripVertical,
  MoveHorizontal,
  RotateCcw,
  ScanLine,
  X,
  Check,
  PanelTop,
  Palette,
  Clapperboard,
  BookOpen,
  LayoutDashboard,
} from "lucide-react";
import {
  use,
  id,
  pick,
  name,
  plural,
  users,
  dates,
  Btn,
  Avatar,
  Badge,
  Empty,
  MemberLink,
} from "./shared";
import { TaskSymbol } from "./task-symbol";
import { NotificationItem } from "./project-pages";
import { defaultPanels, panelNames as originalNames, movePanel } from "./picture.mjs";
import { storyPage, visibleStoryboard } from "./studio/pages";
import { boardRoute } from "./space-directory";
import { savedTool } from "./module-model.mjs";
import "./project-panels.css";

const panelNames = { ...originalNames, creative: "Subprojects & creative files", mood: "Mood boards" };
function ExtraPanel({ kind, tasks, boards, ids }) {
  const { d, p, open, go, feed } = use();
  const product = { mood: "Moodboard", shots: "SceneFlow", script: "Cutroom" }[
    kind
  ];
  let rows = [],
    link = null,
    empty = "Nothing to show yet.";
  if (product) {
    const Icon = { mood: Palette, shots: Clapperboard, script: BookOpen }[kind];
    rows = boards
      .filter((b) => b.type === product)
      .map((b) => (
        <button
          className="item"
          key={b.id}
          onClick={() => go(...boardRoute(b, savedTool(d, b)))}
        >
          <Icon size={17} />
          <span>
            {b.name}
            <small>{pick(d.projects, b.project)?.name}</small>
          </span>
          <ArrowUpRight size={14} />
        </button>
      ));
    link = (
      <Btn
        className="ghost green"
        onClick={() => go(product === "SceneFlow" ? "SceneFlow" : "Cutroom", "p:" + p.id, ...(kind === "mood" ? ["Mood board"] : []))}
      >
        {product === "Moodboard" ? "Mood boards" : product} <ArrowUpRight size={14} />
      </Btn>
    );
  } else if (kind === "activity") {
    rows = feed
      .filter((r) => ids.includes(r.project))
      .map((r) => <NotificationItem key={r.id} r={r} />);
    empty = "You’re up to date.";
    link = (
      <Btn className="ghost green" onClick={() => go("Notifications")}>
        All notifications
      </Btn>
    );
  } else if (kind === "pictures") {
    rows = d.pictures
      .filter((b) => ids.includes(b.project) && b.items.length)
      .sort((a, b) => b.at - a.at)
      .map((b) => {
        const f = pick(d.files, b.file);
        const linked = new Set(b.items.map((i) => i.task).filter(Boolean)).size;
        return (
          <button
            className="item"
            key={b.file + ":" + b.version}
            onClick={() =>
              open("Picture breakdown", {
                file: b.file,
                project: b.project,
                v: b.version,
              })
            }
          >
            <ScanLine size={18} />
            <span>
              {f.name} · v{b.version}
              <small>
                {plural(b.items.length, "area")} ·{" "}
                {plural(linked, "linked task")}
                {p.id !== b.project
                  ? " · " + pick(d.projects, b.project)?.name
                  : ""}
              </small>
            </span>
            <ArrowUpRight size={15} />
          </button>
        );
      });
    empty = "Open a marked image from Project Files.";
    link = (
      <Btn
        className="ghost green"
        onClick={() => go("Projects", p.id, "Files")}
      >
        Files <ArrowUpRight size={14} />
      </Btn>
    );
  } else if (kind === "storyboard") {
    rows = ids.flatMap((pid) =>
      visibleStoryboard(d, pid).map((x, i) => (
        <button
          key={pid + "/" + x.id}
          className="item"
          onClick={() => go(...storyPage(d, pid, "storyboard", x.shot, x.id))}
        >
          <span className="panelNumber">{i + 1}</span>
          <span>
            {x.caption || x.name}
            <small>
              {x.name} · {x.duration} s
            </small>
          </span>
          <ArrowUpRight size={15} />
        </button>
      )),
    );
    empty = "Start with an empty panel or a scene from Cutroom.";
    link = (
      <Btn className="ghost green" onClick={() => go(...storyPage(d, p.id))}>
        Open storyboard <ArrowUpRight size={14} />
      </Btn>
    );
  } else if (kind === "people") {
    rows = users(p).map((u) => (
      <button
        className="item"
        key={u}
        onClick={() => go("Members", u, "p:" + p.id)}
      >
        <Avatar u={u} />
        <span>
          {name(u)}
          <small>{d.people[u].team}</small>
        </span>
        <ArrowUpRight size={14} />
      </button>
    ));
    link = (
      <Btn
        className="ghost green"
        onClick={() => open("Members", { project: p.id })}
      >
        Members
      </Btn>
    );
  } else {
    link = null;
    const active = tasks.filter(
      (t) => pick(d.projects, t.project)?.done !== t.phase,
    );
    if (kind === "progress") {
      const direct = tasks.filter((t) => t.project === p.id);
      rows = p.phases.map((phase) => {
        const n = direct.filter((t) => t.phase === phase).length;
        return (
          <div className="phaseBar" key={phase}>
            <span>{phase}</span>
            <div>
              <i
                style={{
                  width: (direct.length ? (n / direct.length) * 100 : 0) + "%",
                }}
              />
            </div>
            <strong>{n}</strong>
          </div>
        );
      });
    } else {
      const items =
        kind === "mine"
          ? active.filter((t) => assignedTo(t, id))
          : kind === "review"
            ? active.filter(
                (t) =>
                  t.review === "Submitted" || /review|submitted/i.test(t.phase),
              )
            : active
                .filter((t) => t.due)
                .sort((a, b) => a.due.localeCompare(b.due));
      empty =
        kind === "review"
          ? "No work waiting for review."
          : kind === "mine"
            ? "No open assignments."
            : "No upcoming deadlines.";
      rows = items.map((t) => (
        <div className="item" key={t.id}>
          <Avatar link u={t.owner} s={22} />
          <span>
            <button className="recordLink" onClick={() => open("Task details", {task: t.id})}>
              <TaskSymbol task={t} small />{t.title}
            </button>
            <small><MemberLink u={t.owner} /> · {dates(t.due)}</small>
          </span>
          <Badge value={t.review || t.phase} />
        </div>
      ));
    }
  }
  return (
    <section className="panel box extraPanel">
      <div className="between">
        <h2>
          {panelNames[kind]} {kind !== "progress" && <em>{rows.length}</em>}
        </h2>
        {link}
      </div>
      <div>{rows.length ? rows : <Empty>{empty}</Empty>}</div>
    </section>
  );
}

export function ProjectPanels({
  slots,
  tasks,
  boards,
  ids,
  editing,
  onExit,
  scope,
  available = Object.keys(panelNames).filter((k) => k !== "shifts"),
  defaults = defaultPanels,
  connect,
  canConnect = available,
}) {
  const { d, send, busy } = use();
  const p = scope.target;
  const keyName = scope.division ? scope.key : p.id;
  if (process.env.KHP_AUTH && d.layout?.hidden.length) {
    available = available.filter(k => !d.layout.hidden.includes(k));
    defaults = defaults.filter(panel => !d.layout.hidden.includes(panel.id));
  }
  const saved = d.prefs.layouts?.[keyName] || defaults;
  const folded = d.prefs.foldedPanels?.[keyName] || [];
  const fold = (k) =>
    process.env.KHP_AUTH ? send({
      op:"layout", ...(scope.division ? {division:p.id} : {project:p.id}),
      panels:saved, folded:folded.includes(k) ? folded.filter(v => v !== k) : [...folded,k],
    }) : send({
      op: "prefs",
      value: {
        foldedPanels: {
          ...d.prefs.foldedPanels,
          [keyName]: folded.includes(k)
            ? folded.filter((x) => x !== k)
            : [...folded, k],
        },
      },
    });
  const sources = [
    ...d.projects.map((p) => ["p:" + p.id, p.path]),
    ...d.teams.map((t) => ["d:" + t.id, "Divisions / " + t.name]),
  ].filter(([k]) => k !== scope.key);
  const [draft, set] = useState(null),
    [drag, from] = useState(null),
    [target, to] = useState(null);
  const panels = editing && draft ? draft : saved;
  const hidden = available.filter((k) => !panels.some((x) => x.id === k));
  const reset = () => {
    set(null);
    from(null);
    to(null);
    onExit();
  };
  async function save() {
    const same = JSON.stringify(panels) === JSON.stringify(defaults);
    if (
      await send(
        {
          op: "layout",
          ...(scope.division ? { division: p.id } : { project: p.id }),
          panels: same ? null : panels,
          ...(process.env.KHP_AUTH ? {folded} : {}),
        },
        "Your layout is saved",
      )
    )
      reset();
  }
  function move(i, j) {
    set(movePanel(panels, i, j));
  }
  function dropTarget(e) {
    const other = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest("[data-panel-index]");
    return other ? Number(other.dataset.panelIndex) : null;
  }
  const change = (i, patch) =>
    set(panels.map((x, n) => (i === n ? { ...x, ...patch } : x)));
  return (
    <>
      {editing && (
        <div className="layoutControls panel">
          <div>
            <div className="row">
              <LayoutDashboard size={17} />
              <strong>Customize overview</strong>
            </div>
            <small>
              Drag panels or use the arrows. Only your view of {p.name} changes.
            </small>
          </div>
          <div className="row wrap">
            <Btn
              icon={Columns2}
              onClick={() =>
                set(
                  panels.map((x) => ({
                    ...x,
                    wide: !panels.every((p) => p.wide),
                  })),
                )
              }
            >
              {panels.every((p) => p.wide) ? "Two columns" : "Stack panels"}
            </Btn>
            {!!hidden.length && (
              <select
                aria-label="Add panel"
                value=""
                onChange={(e) => {
                  if (e.target.value)
                    set([...panels, { id: e.target.value, wide: false }]);
                }}
              >
                <option value="">+ Add panel</option>
                {hidden.map((k) => (
                  <option key={k} value={k}>
                    {panelNames[k]}
                  </option>
                ))}
              </select>
            )}
            <Btn
              icon={RotateCcw}
              label="Restore default layout"
              className="ghost"
              onClick={() => set(defaults)}
            >
              Reset
            </Btn>
            <Btn disabled={busy} onClick={reset}>
              Cancel
            </Btn>
            <Btn
              disabled={busy}
              icon={Check}
              className="primary"
              onClick={save}
            >
              Save layout
            </Btn>
          </div>
        </div>
      )}
      <div className={"overviewGrid " + (editing ? "arranging" : "")}>
        {panels.map(({ id: key, wide, source }, i) => {
          const title = panelNames[key],
            closed = !editing && folded.includes(key),
            label = source
              ? sources.find(([k]) => source === k)?.[1] || "Unavailable source"
              : "";
          return (
            <section
              aria-label={title + " panel"}
              key={key}
              className={
                "overviewSlot " +
                (wide ? "full " : "") +
                (target === i && drag !== i ? "drop " : "") +
                (drag === i ? "dragging" : "")
              }
              data-panel-index={i}
            >
              {editing && (
                <div className="layoutHandle">
                  <div
                    className="layoutDrag"
                    title={"Drag " + title}
                    onPointerDown={(e) => {
                      if (e.button !== 0 || !e.isPrimary) return;
                      e.preventDefault();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      from(i);
                    }}
                    onPointerMove={(e) => {
                      if (!e.currentTarget.hasPointerCapture(e.pointerId))
                        return;
                      const main = e.currentTarget.closest("main");
                      if (e.clientY > window.innerHeight - 45)
                        main?.scrollBy(0, 18);
                      if (e.clientY < 145) main?.scrollBy(0, -18);
                      to(dropTarget(e));
                    }}
                    onPointerUp={(e) => {
                      if (e.currentTarget.hasPointerCapture(e.pointerId))
                        move(i, dropTarget(e));
                    }}
                    onLostPointerCapture={() => {
                      from(null);
                      to(null);
                    }}
                  >
                    <GripVertical size={18} />
                    <strong>{title}</strong>
                  </div>
                  <div className="layoutButtons">
                    <Btn
                      className="ghost"
                      label={"Move " + title + " earlier"}
                      icon={ArrowUp}
                      disabled={!i}
                      onClick={() => move(i, i - 1)}
                    />
                    <Btn
                      className="ghost"
                      label={"Move " + title + " later"}
                      icon={ArrowDown}
                      disabled={i === panels.length - 1}
                      onClick={() => move(i, i + 1)}
                    />
                    <Btn
                      className="ghost"
                      label={(wide ? "Half width · " : "Full width · ") + title}
                      icon={wide ? Columns2 : MoveHorizontal}
                      onClick={() => change(i, { wide: !wide })}
                    />
                    {canConnect.includes(key) && (
                      <label
                        className="swapControl bindSource"
                        title={"Panel source · " + (label || "This workspace")}
                      >
                        <Link2 size={15} />
                        <span>{label || "Source"}</span>
                        <select
                          aria-label={"Source for " + title}
                          value={source || ""}
                          onChange={(e) =>
                            change(i, { source: e.target.value || undefined })
                          }
                        >
                          <option value="">This workspace</option>
                          {sources.map(([id, n]) => (
                            <option key={id} value={id}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label className="swapControl" title={"Replace " + title}>
                      <PanelTop size={15} />
                      <select
                        disabled={!hidden.length}
                        aria-label={"Replace " + title}
                        value=""
                        onChange={(e) => {
                          if (e.target.value)
                            change(i, {
                              id: e.target.value,
                              source: undefined,
                            });
                        }}
                      >
                        <option value="">Change panel</option>
                        {hidden.map((k) => (
                          <option key={k} value={k}>
                            {panelNames[k]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <Btn
                      className="ghost"
                      label={"Hide " + title}
                      icon={X}
                      disabled={panels.length === 1}
                      onClick={() => set(panels.filter((x) => x.id !== key))}
                    />
                  </div>
                </div>
              )}
              {!editing && (
                <button
                  className={
                    "spFold " +
                    (closed ? "closed" : "") +
                    (source ? " linked" : "")
                  }
                  aria-label={
                    (closed ? "Expand " : "Collapse ") + title + " panel"
                  }
                  aria-expanded={!closed}
                  onClick={() => fold(key)}
                >
                  {closed ? (
                    <ChevronRight size={15} />
                  ) : (
                    <ChevronDown size={15} />
                  )}
                  {closed ? title : ""}
                  {source && <small>{label}</small>}
                </button>
              )}
              {!closed && (
                <div
                  className="panelContent"
                  inert={editing ? true : undefined}
                >
                  {source || scope.division
                    ? connect(key, source)
                    : slots[key] ||
                      (canConnect.includes(key) &&
                      !["shots", "storyboard", "script", "mood"].includes(
                        key,
                      ) ? (
                        connect(key)
                      ) : (
                        <ExtraPanel
                          kind={key}
                          ids={ids}
                          tasks={tasks}
                          boards={boards}
                        />
                      ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
