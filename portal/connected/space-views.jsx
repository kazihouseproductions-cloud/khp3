import { useState, useEffect, useRef } from "react";
import { ArrowUp, ArrowDown, Trash2 } from "lucide-react";
import { Field, Btn } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { allPages } from "./client.mjs";
import { useCommand } from "./tasks";

const types = {
  people: "People",
  directory: "Directory",
  projects: "Projects",
  tasks: "Tasks",
  gallery: "Gallery",
  thread: "Conversation",
  chart: "Planning chart",
};
function permitted(src, kind) {
  if (!src) return false;
  if (kind === "thread") return !!src.conversation_id;
  if (kind === "gallery") return !!src.project_id;
  if (kind === "projects" || kind === "chart") return src.kind !== "general";
  return kind !== "tasks" || src.kind !== "division";
}

function PanelContent({ kind, src }) {
  const { client } = usePortalSession();
  const [rows, list] = useState(null);
  const [failed, unavailable] = useState(false);
  useEffect(() => {
    const ac = new AbortController(),
      opts = { signal: ac.signal };
    async function load() {
      if (kind === "thread")
        return [
          {
            name: "Open conversation",
            url: "#/Messages/" + src.conversation_id,
          },
        ];
      if (kind === "chart")
        return [{ name: "Open planning chart", url: "#/Spaces/" + src.id }];
      if (kind === "directory")
        return (await client.listEntries(src.id, { limit: 12 }, opts)).rows.map(
          (r) => ({ name: r.name, url: "#/Spaces/" + src.id }),
        );
      if (kind === "tasks")
        return (
          await client.listTasks({ space_id: src.id, limit: 12 }, opts)
        ).rows.map((t) => ({ name: t.title, url: "#/Tasks/" + t.id }));
      if (kind === "gallery")
        return (
          await client.getGallery(src.project_id, { limit: 12 }, opts)
        ).rows.map((g) => ({
          name: g.caption || g.file_name,
          url: "#/Production/" + src.project_id,
        }));
      const room = await client.getSpace(src.id, opts);
      return kind === "projects"
        ? room.projects.map((p) => ({
            name: p.path,
            url: "#/Projects/" + p.id,
          }))
        : room.people.map((p) => ({
            name: p.display_name,
            url: "#/Members/" + p.id,
          }));
    }
    load()
      .then((data) => {
        if (!ac.signal.aborted) list(data);
      })
      .catch(() => {
        if (!ac.signal.aborted) unavailable(true);
      });
    return () => ac.abort();
  }, [kind, src, client]);
  if (failed) return <span>Unavailable</span>;
  if (!rows) return <span>Loading…</span>;
  return (
    <div className="stack">
      {!rows.length && <span>No items here.</span>}
      {rows.map((r, i) => (
        <a key={i} href={r.url}>
          {r.name}
        </a>
      ))}
    </div>
  );
}

function Editor({ space, initial, sources, reload, switchTo }) {
  const { client } = usePortalSession();
  const [panels, store] = useState(initial.panels);
  const [hidden, hide] = useState(initial.hidden);
  const [editing, edit] = useState(false);
  const shared = initial.audience === "shared";
  const { submit, blocked, notice } = useCommand(reload);
  const choices = sources.filter((s) => !shared || s.kind !== "general");
  function change(i, fields) {
    store(panels.map((p, k) => (i === k ? { ...p, ...fields } : p)));
  }
  function move(i, d) {
    const copy = panels.slice();
    copy.splice(i + d, 0, copy.splice(i, 1)[0]);
    store(copy);
  }
  function save(reset = false) {
    const data = panels.map(
      ({ id, kind, source_id, folded, width, height }) => ({
        id,
        kind,
        source_id,
        folded,
        width,
        height,
      }),
    );
    submit((opts) =>
      client.saveLayout(
        space,
        {
          audience: initial.audience,
          base_version: initial.version,
          shared_version: initial.shared_version,
          panels: reset ? null : data,
          hidden: shared && !reset ? hidden : [],
        },
        opts,
      ),
    );
  }
  function add() {
    const kind = Object.keys(types).find(
      (k) =>
        !hidden.includes(k) &&
        permitted(
          choices.find((s) => s.id === space),
          k,
        ),
    );
    if (kind)
      store([
        ...panels,
        {
          kind,
          id: crypto.randomUUID(),
          source_id: space,
          height: 240,
          width: "half",
          folded: false,
        },
      ]);
  }
  return (
    <div className="stack">
      <div className="row wrap">
        <strong>
          {shared
            ? "Shared layout"
            : initial.inherited
              ? "Using default layout"
              : "My saved layout"}
        </strong>
        {!editing && (
          <>
            <Btn onClick={() => edit(true)}>Arrange panels</Btn>
            {initial.can_manage && (
              <Btn onClick={() => switchTo(shared ? "personal" : "shared")}>
                {shared ? "My panels" : "Shared defaults"}
              </Btn>
            )}
          </>
        )}
      </div>
      {editing && shared && (
        <fieldset>
          <legend>Hide from every layout here</legend>
          {Object.entries(types).map(([k, v]) => (
            <label key={k} className="connectedCheck">
              <input
                type="checkbox"
                checked={hidden.includes(k)}
                onChange={(e) => {
                  hide(
                    e.target.checked
                      ? [...hidden, k]
                      : hidden.filter((x) => x !== k),
                  );
                  store(panels.filter((p) => p.kind !== k));
                }}
              />
              {v}
            </label>
          ))}
        </fieldset>
      )}
      <div className="workspacePanels">
        {panels.map((p, i) => {
          const src = choices.find((s) => s.id === p.source_id);
          return (
            <section
              className="workspacePanel"
              key={p.id}
              style={{ gridColumn: p.width === "full" ? "1/-1" : undefined }}
            >
              <strong>
                {src ? types[p.kind] + " · " + src.name : "Source unavailable"}
              </strong>
              {editing && (
                <fieldset disabled={blocked} className="stack">
                  <Field label="Panel source">
                    <select
                      value={p.source_id || ""}
                      onChange={(e) => {
                        const next = choices.find(
                          (s) => s.id === e.target.value,
                        );
                        change(i, {
                          source_id: next.id,
                          kind: permitted(next, p.kind)
                            ? p.kind
                            : Object.keys(types).find(
                                (k) =>
                                  !hidden.includes(k) && permitted(next, k),
                              ),
                        });
                      }}
                    >
                      <option disabled value="">
                        Choose a source
                      </option>
                      {choices.map((s) => (
                        <option
                          key={s.id}
                          value={s.id}
                          disabled={
                            !Object.keys(types).some(
                              (k) => !hidden.includes(k) && permitted(s, k),
                            )
                          }
                        >
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Panel type">
                    <select
                      value={p.kind}
                      onChange={(e) => change(i, { kind: e.target.value })}
                    >
                      {Object.entries(types)
                        .filter(
                          ([k]) => !hidden.includes(k) && permitted(src, k),
                        )
                        .map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                    </select>
                  </Field>
                  <Field label="Panel height">
                    <input
                      type="range"
                      min="120"
                      max="800"
                      value={p.height}
                      onChange={(e) =>
                        change(i, { height: Number(e.target.value) })
                      }
                    />
                  </Field>
                  <div className="row wrap">
                    <Btn onClick={() => change(i, { folded: !p.folded })}>
                      {p.folded ? "Expand" : "Fold"}
                    </Btn>
                    <Btn
                      onClick={() =>
                        change(i, {
                          width: p.width === "half" ? "full" : "half",
                        })
                      }
                    >
                      {p.width === "half" ? "Full width" : "Half width"}
                    </Btn>
                    <Btn
                      icon={ArrowUp}
                      label="Move panel up"
                      disabled={!i}
                      onClick={() => move(i, -1)}
                    />
                    <Btn
                      icon={ArrowDown}
                      label="Move panel down"
                      disabled={i === panels.length - 1}
                      onClick={() => move(i, 1)}
                    />
                    <Btn
                      icon={Trash2}
                      label="Remove panel"
                      onClick={() => store(panels.filter((x) => x.id !== p.id))}
                    />
                  </div>
                </fieldset>
              )}
              {src && !p.folded && (
                <div style={{ height: p.height, overflow: "auto" }}>
                  <PanelContent key={src.id + p.kind} src={src} kind={p.kind} />
                </div>
              )}
            </section>
          );
        })}
      </div>
      {notice}
      {editing && (
        <div className="row wrap">
          <Btn disabled={blocked || panels.length >= 32} onClick={add}>
            Add panel
          </Btn>
          <Btn
            disabled={blocked || panels.some((p) => !p.source_id)}
            onClick={() => save()}
          >
            Save layout
          </Btn>
          <Btn disabled={blocked} onClick={() => save(true)}>
            Reset layout
          </Btn>
          <Btn disabled={blocked} onClick={reload}>
            Discard changes
          </Btn>
        </div>
      )}
    </div>
  );
}

function Diagram({ room, initial, reload }) {
  const { client } = usePortalSession();
  const ref = useRef(null),
    drag = useRef(null);
  const [nodes, update] = useState(initial.nodes);
  const [active, pick] = useState("");
  const [zoom, scale] = useState(1);
  const { notice, submit, blocked } = useCommand(reload);
  const current = nodes.find((n) => n.person_id === active);
  const names = new Map(room.people.map((p) => [p.id, p.display_name]));
  const width = Math.max(360, ...nodes.map((n) => n.x + 201));
  const height = Math.max(150, ...nodes.map((n) => n.y + 96));
  function patch(id, values) {
    update((old) =>
      old.map((n) => (n.person_id === id ? { ...n, ...values } : n)),
    );
  }
  function add(id) {
    if (!id) return;
    const index = nodes.length;
    update([
      ...nodes,
      {
        person_id: id,
        x: 15 + (index % 3) * 205,
        y: 15 + Math.floor(index / 3) * 110,
        role: "",
        links: [],
      },
    ]);
    pick(id);
  }
  function remove() {
    update(
      nodes
        .filter((n) => n.person_id !== active)
        .map((n) => ({ ...n, links: n.links.filter((i) => i !== active) })),
    );
    pick("");
  }
  function down(e, n) {
    if (!initial.can_edit || blocked) return;
    pick(n.person_id);
    drag.current = { x: e.clientX, y: e.clientY, n };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e) {
    const d = drag.current;
    if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const clamp = (v) => Math.max(0, Math.min(10000, Math.round(v)));
    patch(d.n.person_id, {
      x: clamp(d.n.x + (e.clientX - d.x) / zoom),
      y: clamp(d.n.y + (e.clientY - d.y) / zoom),
    });
  }
  return (
    <div className="stack">
      <p>
        These planning connections leave reporting lines and approvals
        unchanged.
      </p>
      <div className="row wrap">
        {initial.can_edit && (
          <Field label="Add planning card">
            <select
              value=""
              disabled={blocked}
              onChange={(e) => add(e.target.value)}
            >
              <option value="">Choose a person</option>
              {room.people
                .filter((p) => !nodes.some((n) => n.person_id === p.id))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.display_name}
                  </option>
                ))}
            </select>
          </Field>
        )}
        <Field label="Chart zoom">
          <input
            type="range"
            min=".05"
            step=".05"
            max="1.5"
            value={zoom}
            onChange={(e) => scale(Number(e.target.value))}
          />
        </Field>
        <Btn
          onClick={() =>
            scale(Math.min(1, ref.current.clientWidth / width, 480 / height))
          }
        >
          Fit chart
        </Btn>
      </div>
      <div ref={ref} style={{ overflow: "auto", maxHeight: 500 }}>
        <div
          style={{
            width: width * zoom,
            height: height * zoom,
            position: "relative",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              position: "relative",
              width,
              height,
              transformOrigin: "top left",
              transform: "scale(" + zoom + ")",
            }}
          >
            <svg width={width} height={height} aria-hidden="true">
              {nodes.flatMap((n) =>
                n.links.map((id) => {
                  const target = nodes.find((t) => t.person_id === id);
                  return (
                    <line
                      key={n.person_id + id}
                      x1={n.x + 90}
                      x2={target.x + 90}
                      y1={n.y + 35}
                      y2={target.y + 35}
                      stroke="currentColor"
                      strokeWidth="1.5"
                    />
                  );
                }),
              )}
            </svg>
            {nodes.map((n) => (
              <button
                type="button"
                key={n.person_id}
                aria-pressed={active === n.person_id}
                onClick={() => pick(n.person_id)}
                onPointerDown={(e) => down(e, n)}
                onPointerMove={move}
                onLostPointerCapture={() => {
                  drag.current = null;
                }}
                className="planningNode"
                style={{
                  left: n.x,
                  top: n.y,
                  touchAction: initial.can_edit ? "none" : "auto",
                }}
              >
                <strong>{names.get(n.person_id)}</strong>
                <span>{n.role}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      {current &&
        (initial.can_edit ? (
          <fieldset disabled={blocked} className="stack">
            <legend>{names.get(active)}</legend>
            <Field label="Planning role">
              <input
                maxLength={120}
                value={current.role}
                onChange={(e) => patch(active, { role: e.target.value })}
              />
            </Field>
            {["x", "y"].map((axis) => (
              <Field label={"Card " + axis} key={axis}>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  value={current[axis]}
                  onChange={(e) =>
                    patch(active, { [axis]: Number(e.target.value) })
                  }
                />
              </Field>
            ))}
            {nodes
              .filter((n) => n !== current)
              .map((n) => (
                <label className="connectedCheck" key={n.person_id}>
                  <input
                    type="checkbox"
                    checked={current.links.includes(n.person_id)}
                    onChange={(e) =>
                      patch(active, {
                        links: e.target.checked
                          ? [...current.links, n.person_id]
                          : current.links.filter((id) => id !== n.person_id),
                      })
                    }
                  />{" "}
                  Connect to {names.get(n.person_id)}
                </label>
              ))}
            <Btn onClick={remove}>Remove card</Btn>
          </fieldset>
        ) : (
          <p>
            {current.links.map((id) => names.get(id)).join(", ") ||
              "No outgoing connections"}
          </p>
        ))}
      {notice}
      {initial.can_edit && (
        <div className="row wrap">
          <Btn
            disabled={blocked}
            onClick={() =>
              submit((opts) =>
                client.saveOrgChart(
                  room.id,
                  {
                    nodes,
                    base_version: initial.version,
                    policy_version: initial.policy_version,
                  },
                  opts,
                ),
              )
            }
          >
            Save planning chart
          </Btn>
          <Btn disabled={blocked} onClick={reload}>
            Discard changes
          </Btn>
        </div>
      )}
    </div>
  );
}

function Loader({ space, diagram }) {
  const { client } = usePortalSession();
  const [view, set] = useState(null),
    [error, warn] = useState("");
  const [audience, switchTo] = useState("personal");
  const [rev, bump] = useState(0);
  const reload = () => {
    set(null);
    bump((v) => v + 1);
  };
  useEffect(() => {
    const ac = new AbortController(),
      options = { signal: ac.signal };
    warn("");
    const request = diagram
      ? Promise.all([
          client.getOrgChart(space, options),
          client.getSpace(space, options),
        ])
      : Promise.all([
          client.getLayout(space, { audience }, options),
          allPages(client.listSpaces, {}, ac.signal),
        ]);
    request
      .then((result) => {
        if (!ac.signal.aborted) set(result);
      })
      .catch((e) => {
        if (!ac.signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client, space, diagram, audience, rev]);
  if (error)
    return (
      <>
        <p role="alert">{error}</p>
        <Btn onClick={reload}>Try again</Btn>
      </>
    );
  if (!view) return <p role="status">Loading…</p>;
  return diagram ? (
    <Diagram initial={view[0]} room={view[1]} reload={reload} />
  ) : (
    <Editor
      initial={view[0]}
      space={space}
      sources={view[1]}
      reload={reload}
      switchTo={(a) => {
        set(null);
        switchTo(a);
      }}
    />
  );
}

export function SpaceViews({ space, personal = false }) {
  const [panels, show] = useState(false),
    [chart, draw] = useState(false);
  return (
    <>
      <details onToggle={(e) => show(e.currentTarget.open)}>
        <summary>Overview panels</summary>
        {panels && <Loader key={space} space={space} />}
      </details>
      {!personal && (
        <details onToggle={(e) => draw(e.currentTarget.open)}>
          <summary>Planning chart</summary>
          {chart && <Loader key={space} space={space} diagram />}
        </details>
      )}
    </>
  );
}
