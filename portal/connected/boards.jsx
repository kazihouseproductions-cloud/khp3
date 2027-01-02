import { useState, useEffect, useRef } from "react";
import { usePortalSession, accessProblem } from "../session-ui";
import { Field, Btn } from "../form-controls";
import { useCommand } from "./tasks";
import { allPages } from "./client.mjs";

function Name({ board }) {
  return (
    <div className="fields">
      <Field label="Board name">
        <input
          required
          name="title"
          maxLength={120}
          defaultValue={board?.title}
        />
      </Field>
      <Field label="Board folder">
        <input name="folder" maxLength={120} defaultValue={board?.folder} />
      </Field>
    </div>
  );
}

export function BoardList({ boards }) {
  const { client } = usePortalSession();
  const { submit, notice, blocked } = useCommand((b) => {
    location.hash = "#/Boards/" + b.id;
  });
  const [search, filter] = useState("");
  return (
    <div className="stack">
      <h1>Personal boards</h1>
      <p>
        Only you can open your boards. Linked records follow current
        permissions.
      </p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const fields = Object.fromEntries(new FormData(e.currentTarget));
          submit((o) => client.createBoard(fields, o));
        }}
      >
        <Name />
        {notice}
        <Btn type="submit" disabled={blocked}>
          Create board
        </Btn>
      </form>
      <Field label="Find a board or folder">
        <input
          type="search"
          value={search}
          onChange={(e) => filter(e.target.value)}
        />
      </Field>
      <div className="connectedList">
        {boards
          .filter((b) =>
            (b.folder + " " + b.title)
              .toLowerCase()
              .includes(search.toLowerCase()),
          )
          .map((b) => (
            <a key={b.id} href={"#/Boards/" + b.id}>
              {b.folder ? b.folder + " / " : ""}
              {b.title}
            </a>
          ))}
      </div>
    </div>
  );
}

const local = ["note", "date", "folder"];
const types = [
  ...local,
  "task",
  "project",
  "division",
  "person",
  "module",
  "artwork",
];
const routes = {
  task: "Tasks",
  project: "Projects",
  division: "Divisions",
  person: "Members",
  module: "Sheets",
};
const label = (c) => c.title || c.source_title || "Unavailable";
const fields = ({ id, kind, parent_id, source_id, title, day, x, y }) => ({
  id,
  kind,
  parent_id,
  source_id,
  title,
  day,
  x,
  y,
});

function CardForm({ item, board, general, close, change, blocked }) {
  const { client } = usePortalSession();
  const [kind, choose] = useState(item.kind);
  const [rows, show] = useState([]),
    [error, warn] = useState("");
  useEffect(() => {
    const ac = new AbortController();
    if (local.includes(kind)) return;
    const [read, filter] = {
      task: [client.listTasks, {}],
      project: [client.listProjects, {}],
      division: [client.listSpaces, { kind: "division" }],
      person: [client.listMembers, {}],
      module: [client.listDocuments, { kind: "sheet" }],
      artwork: [client.listResources, { space_id: general }],
    }[kind];
    allPages(read, filter, ac.signal)
      .then((data) => {
        if (!ac.signal.aborted) show(data);
      })
      .catch((e) => {
        if (!ac.signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client, kind, general]);
  function submit(e) {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    change({
      action: item.id ? "edit" : "add",
      card: {
        id: item.id || crypto.randomUUID(),
        kind,
        parent_id: values.get("parent") || null,
        source_id: values.get("source") || null,
        title: values.get("title"),
        day: values.get("day") || null,
        x: Number(values.get("x")),
        y: Number(values.get("y")),
      },
    });
  }
  return (
    <form className="stack" onSubmit={submit}>
      {!item.id && (
        <Field label="Card type">
          <select
            value={kind}
            onChange={(e) => {
              choose(e.target.value);
              show([]);
              warn("");
            }}
          >
            {types.map((t) => (
              <option key={t} value={t}>
                {t === "artwork"
                  ? "General file"
                  : t === "module"
                    ? "Sheet"
                    : t}
              </option>
            ))}
          </select>
        </Field>
      )}
      {!local.includes(kind) && (
        <Field label="Source">
          <select
            key={kind + rows.length}
            required
            name="source"
            defaultValue={item.source_id || ""}
          >
            <option value="">Choose a source</option>
            {rows.map((r) => (
              <option key={r.id} value={r.division_id || r.id}>
                {r.path || r.name || r.display_name || r.title}
              </option>
            ))}
          </select>
        </Field>
      )}
      {error && <p role="alert">{error}</p>}
      <Field
        label={
          local.includes(kind) ? "Title or note" : "Private alias (optional)"
        }
      >
        <textarea
          name="title"
          required={local.includes(kind)}
          defaultValue={item.title}
          maxLength={1000}
        />
      </Field>
      <div className="fields">
        <Field label="Card date">
          <input
            name="day"
            type="date"
            required={kind === "date"}
            defaultValue={item.day || ""}
          />
        </Field>
        <Field label="Parent folder">
          <select name="parent" defaultValue={item.parent_id || ""}>
            <option value="">Board</option>
            {board.cards
              .filter((c) => c.id !== item.id && c.kind === "folder")
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Horizontal position">
          <input
            name="x"
            type="number"
            required
            min="0"
            max="1000"
            defaultValue={item.x}
          />
        </Field>
        <Field label="Vertical position">
          <input
            name="y"
            type="number"
            required
            min="0"
            max="1800"
            defaultValue={item.y}
          />
        </Field>
      </div>
      <div className="row wrap">
        <Btn type="submit" disabled={blocked}>
          Save card
        </Btn>
        <Btn onClick={close}>Cancel</Btn>
        {item.id && (
          <Btn
            disabled={blocked}
            onClick={() => change({ action: "remove", card_id: item.id })}
          >
            Remove card
          </Btn>
        )}
      </div>
    </form>
  );
}

export function PersonalBoard({ initial, refresh, general }) {
  const { client } = usePortalSession();
  const [board, show] = useState(initial),
    [editing, edit] = useState(null),
    [folder, enter] = useState(null),
    [link, connect] = useState(null),
    [canvas, toggle] = useState(false);
  const [error, warn] = useState(""),
    [search, filter] = useState("");
  const drag = useRef(null);
  const { submit, notice, blocked } = useCommand((b) => {
    if (!b.cards) return refresh();
    show(b);
    edit(null);
    connect(null);
  });
  const change = (update) =>
    submit((o) =>
      client.editBoard(
        board.id,
        { base_version: board.version, change: update },
        o,
      ),
    );
  function navigate(id) {
    enter(id);
    edit(null);
    connect(null);
    filter("");
  }
  const cards = board.cards.filter(
    (c) =>
      c.parent_id === folder &&
      label(c).toLowerCase().includes(search.toLowerCase()),
  );
  const index = new Map(cards.map((c) => [c.id, c]));
  const parent = board.cards.find((c) => c.id === folder);
  function connected(a, b) {
    return board.edges.some(
      (e) => (e.a === a && e.b === b) || (e.b === a && e.a === b),
    );
  }
  function move(e, c) {
    if (drag.current?.id !== c.id) return;
    const start = drag.current;
    drag.current = null;
    const x = Math.min(
        1000,
        Math.max(0, Math.round(c.x + e.clientX - start.x)),
      ),
      y = Math.min(1800, Math.max(0, Math.round(c.y + e.clientY - start.y)));
    if (x !== c.x || y !== c.y)
      change({ action: "edit", card: { ...fields(c), x, y } });
  }
  async function download() {
    try {
      const verified = await client.getBoard(board.id);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(verified, null, 2)], {
          type: "application/json",
        }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "personal-board.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) {
      warn(accessProblem(e));
    }
  }
  return (
    <div className="stack">
      <a href="#/Boards">Personal boards</a>
      <h1>{board.title}</h1>
      <details key={board.version}>
        <summary>Edit board</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            change({
              action: "rename",
              ...Object.fromEntries(new FormData(e.currentTarget)),
            });
          }}
        >
          <Name board={board} />
          <Btn type="submit" disabled={blocked}>
            Rename board
          </Btn>
        </form>
      </details>
      <div className="row wrap">
        <Btn
          onClick={() =>
            edit({
              kind: "note",
              parent_id: folder,
              x: 12 + (cards.length % 4) * 208,
              y: Math.min(1800, 12 + Math.floor(cards.length / 4) * 188),
            })
          }
        >
          Add card
        </Btn>
        <Btn onClick={() => toggle(!canvas)}>{canvas ? "List" : "Canvas"}</Btn>
        <Btn onClick={refresh}>Reload board</Btn>
        <Btn onClick={download}>Download personal backup</Btn>
        {parent && (
          <Btn onClick={() => navigate(parent.parent_id)}>Back to parent</Btn>
        )}
        {link && <Btn onClick={() => connect(null)}>Cancel connection</Btn>}
      </div>
      {notice}
      {error && <p role="alert">{error}</p>}
      {editing && (
        <CardForm
          key={editing.id || "new"}
          board={board}
          item={editing}
          general={general}
          close={() => edit(null)}
          blocked={blocked}
          change={change}
        />
      )}
      {parent && <h2>{parent.title}</h2>}
      <Field label="Find a card">
        <input
          type="search"
          value={search}
          onChange={(e) => filter(e.target.value)}
        />
      </Field>
      <div className={canvas ? "personalCanvas" : ""}>
        <div className={canvas ? "" : "connectedList"}>
          {canvas && (
            <svg width="1220" height="1980" aria-hidden="true">
              {board.edges.map(
                ({ a, b }) =>
                  index.has(a) &&
                  index.has(b) && (
                    <line
                      key={a + b}
                      x1={index.get(a).x + 98}
                      y1={index.get(a).y + 60}
                      x2={index.get(b).x + 98}
                      y2={index.get(b).y + 60}
                      stroke="currentColor"
                      strokeWidth="2"
                    />
                  ),
              )}
            </svg>
          )}
          {cards.map((c) => (
            <article
              key={c.id}
              style={canvas ? { left: c.x, top: c.y } : undefined}
            >
              <strong
                onPointerDown={(e) => {
                  if (!canvas || blocked) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = { id: c.id, x: e.clientX, y: e.clientY };
                }}
                onPointerUp={(e) => move(e, c)}
                onPointerCancel={() => {
                  drag.current = null;
                }}
              >
                {label(c)}
              </strong>
              {c.day && <time>{c.day}</time>}
              {c.source_id && (
                <a
                  href={
                    c.kind === "artwork"
                      ? "/api/v1/files/" +
                        c.source_id +
                        "/versions/" +
                        c.file_version +
                        "/content"
                      : "#/" + routes[c.kind] + "/" + c.source_id
                  }
                >
                  {c.source_title}
                  {c.progress != null ? " · " + c.progress + "%" : ""}
                </a>
              )}
              {c.kind === "folder" && (
                <Btn onClick={() => navigate(c.id)}>Open folder</Btn>
              )}
              {board.edges
                .filter((edge) => edge.a === c.id || edge.b === c.id)
                .map((e) => {
                  const other = e.a === c.id ? e.b : e.a;
                  return (
                    <small key={other}>
                      Linked to{" "}
                      {label(board.cards.find((card) => card.id === other))}
                    </small>
                  );
                })}
              <div className="row wrap">
                <Btn onClick={() => edit(c)}>Edit card</Btn>
                <Btn
                  disabled={blocked || link === c.id}
                  onClick={() =>
                    link
                      ? change({
                          action: connected(link, c.id)
                            ? "disconnect"
                            : "connect",
                          a: link,
                          b: c.id,
                        })
                      : connect(c.id)
                  }
                >
                  {link
                    ? connected(link, c.id)
                      ? "Disconnect"
                      : "Connect here"
                    : "Connect"}
                </Btn>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
