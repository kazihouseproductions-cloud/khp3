import { useEffect, useState } from "react";
import { Btn, Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { allPages } from "./client.mjs";
import { useCommand } from "./tasks";
import { File, FileText, Folder, Link2, ArrowUpRight } from "lucide-react";

function Target({ kind, space }) {
  const { client } = usePortalSession();
  const [rows, setRows] = useState([]),
    [error, warn] = useState("");
  useEffect(() => {
    const ac = new AbortController();
    const read = {
      file: client.listResources,
      task: client.listTasks,
      document: client.listDocuments,
    }[kind];
    allPages(read, { space_id: space }, ac.signal)
      .then((items) => {
        if (!ac.signal.aborted) setRows(items);
      })
      .catch((e) => {
        if (!ac.signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [space, client, kind]);
  return (
    <Field label="Shortcut target">
      <select required name="target_id">
        <option value="">Choose a source</option>
        {rows.map((item) => (
          <option key={item.id} value={item.id}>
            {item.title || item.name}
          </option>
        ))}
      </select>
      {error && <span role="alert">{error}</span>}
    </Field>
  );
}

function Editor({ row, location, mode, rows, parent, close, refresh }) {
  const { client } = usePortalSession();
  const { submit, notice, blocked } = useCommand(refresh);
  const [kind, choose] = useState(row?.kind || "folder");
  const relocating = mode === "Move" || mode === "Restore";
  const edit = mode === "Add" || mode === "Edit";
  const destinations = rows.filter(
    (r) =>
      r.kind === "folder" &&
      r.id !== row?.id &&
      !r.path.some((p) => p.id === row?.id),
  );
  function save(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const version = { base_version: row?.version };
    const space = location.id;
    if (mode === "Add")
      return submit((opts) =>
        client.createEntry(space, { kind, parent_id: parent, ...fields }, opts),
      );
    if (mode === "Edit")
      return submit((opts) =>
        client.editEntry(row.id, { ...version, ...fields }, opts),
      );
    if (mode === "Recycle")
      return submit((opts) =>
        client.recycleItem(
          space,
          { ...version, kind, id: row.id, ...fields },
          opts,
        ),
      );
    const destination = fields.parent_id || null;
    if (mode === "Restore")
      return submit((opts) =>
        client.restoreItem(
          space,
          row.id,
          { ...version, name: fields.name, parent_id: destination },
          opts,
        ),
      );
    const peers = rows.filter(
      (r) => r.id !== row.id && r.parent_id === destination,
    );
    const index = fields.position === "first" ? 0 : peers.length;
    submit((opts) =>
      client.moveEntries(
        space,
        {
          entries: [{ id: row.id, parent_id: row.parent_id, ...version }],
          destination,
          after: peers[index - 1]?.id || null,
          before: peers[index]?.id || null,
        },
        opts,
      ),
    );
  }
  return (
    <form onSubmit={save}>
      <fieldset className="stack" disabled={blocked}>
        <legend>
          {mode} {row?.name || "directory entry"}
        </legend>
        {!row && (
          <Field label="Entry type">
            <select value={kind} onChange={(e) => choose(e.target.value)}>
              {[
                "folder",
                "note",
                "url",
                ...(location.division_id ? [] : ["task", "file"]),
                ...(location.kind === "general" ? ["document"] : []),
              ].map((k) => (
                <option key={k} value={k}>
                  {
                    {
                      folder: "Folder",
                      url: "Web link",
                      note: "Note",
                      task: "Task shortcut",
                      file: "File shortcut",
                      document: "Creative document shortcut",
                    }[k]
                  }
                </option>
              ))}
            </select>
          </Field>
        )}
        {(edit || mode === "Restore") && (
          <Field label="Entry name">
            <input
              name="name"
              required
              maxLength={120}
              defaultValue={row?.name}
            />
          </Field>
        )}
        {edit && kind === "note" && (
          <Field label="Note text">
            <textarea name="body" maxLength={8000} defaultValue={row?.body} />
          </Field>
        )}
        {edit && kind === "url" && (
          <Field label="Web address">
            <input
              type="url"
              required
              name="url"
              maxLength={2048}
              defaultValue={row?.url}
            />
          </Field>
        )}
        {!row && ["file", "task", "document"].includes(kind) && (
          <Target key={kind} kind={kind} space={location.id} />
        )}
        {relocating && (
          <Field label="Destination folder">
            <select name="parent_id" defaultValue={row.parent_id || ""}>
              <option value="">Directory root</option>
              {destinations.map((d) => (
                <option key={d.id} value={d.id}>
                  {[...d.path, d].map((part) => part.name).join(" / ")}
                </option>
              ))}
            </select>
          </Field>
        )}
        {mode === "Move" && (
          <Field label="Place entry">
            <select name="position">
              <option value="last">Last</option>
              <option value="first">First</option>
            </select>
          </Field>
        )}
        {mode === "Recycle" && (
          <>
            <p>
              {kind === "folder"
                ? "Move the contents up one level and recycle this folder."
                : "Keep the original source of any shortcut."}
            </p>
            <Field label="Reason for removal">
              <input name="reason" required maxLength={500} />
            </Field>
          </>
        )}
        {notice}
        <div className="row wrap">
          <button type="submit">{mode} entry</button>
          <Btn onClick={close}>Cancel</Btn>
        </div>
      </fieldset>
    </form>
  );
}

function Open({ row, go }) {
  if (!row.available) return <span>{row.name} · Source unavailable</span>;
  if (row.kind === "folder")
    return <Btn onClick={() => go(row.id)}>{row.name}</Btn>;
  if (row.kind === "note")
    return (
      <details>
        <summary>{row.name}</summary>
        <p style={{ whiteSpace: "pre-wrap" }}>{row.body}</p>
      </details>
    );
  if (row.kind === "url")
    return (
      <a href={row.url} target="_blank" rel="noreferrer noopener">
        {row.name}
      </a>
    );
  if (row.kind === "file")
    return (
      <a
        href={
          "/api/v1/files/" +
          row.target_id +
          "/versions/" +
          row.target_version +
          "/content"
        }
        download
      >
        {row.name}
      </a>
    );
  return (
    <a
      href={
        (row.kind === "task"
          ? "#/Tasks/"
          : row.kind === "group"
            ? "#/Groups/"
            : "#/Documents/") + row.target_id
      }
    >
      {row.name}
    </a>
  );
}

function Contents({ space }) {
  const { client } = usePortalSession();
  const [data, set] = useState(null),
    [parent, go] = useState(null),
    [error, warn] = useState("");
  const [edit, open] = useState(null),
    [bin, toggle] = useState(false),
    [grid, icons] = useState(false);
  const [search, find] = useState("");
  const [rev, refresh] = useState(0);
  useEffect(() => {
    const ac = new AbortController(),
      signal = ac.signal;
    set(null);
    warn("");
    Promise.all([
      client.getSpace(space, { signal }),
      allPages(client.listEntries.bind(null, space), { scope: "tree" }, signal),
      bin ? allPages(client.listRecycled.bind(null, space), {}, signal) : [],
    ])
      .then(([location, rows, recycled]) => {
        if (!signal.aborted) set({ location, rows, recycled });
      })
      .catch((e) => {
        if (!signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client, space, rev, bin]);
  function reload() {
    open(null);
    refresh((v) => v + 1);
  }
  if (error)
    return (
      <>
        <p role="alert">{error}</p>
        <Btn onClick={reload}>Reload directory</Btn>
      </>
    );
  if (!data) return <p role="status">Opening directory…</p>;
  const { rows, recycled, location } = data;
  const editor = location.kind === "general" || location.can_order;
  const folder = rows.find((r) => r.id === parent);
  const current = folder?.id || null;
  if (edit)
    return (
      <Editor
        {...edit}
        location={location}
        rows={rows}
        parent={current}
        close={() => open(null)}
        refresh={reload}
      />
    );
  const entries = (
    bin ? recycled : rows.filter((r) => r.parent_id === current)
  ).filter((r) => r.name.toLowerCase().includes(search.toLowerCase()));
  function visit(id) {
    go(id);
    find("");
  }
  return (
    <section>
      <div className="row wrap">
        {!bin && (
          <>
            <Btn onClick={() => visit(null)}>Directory root</Btn>
            {folder &&
              [...folder.path, folder].map((part) => (
                <Btn key={part.id} onClick={() => visit(part.id)}>
                  {part.name}
                </Btn>
              ))}
            {editor && (
              <Btn onClick={() => open({ mode: "Add" })}>New entry</Btn>
            )}
          </>
        )}
        {editor && (
          <Btn
            onClick={() => {
              toggle(!bin);
              find("");
            }}
          >
            {bin ? "Back to directory" : "Recycle bin"}
          </Btn>
        )}
        <Btn onClick={() => icons(!grid)}>
          {grid ? "List view" : "Icon view"}
        </Btn>
        <Btn onClick={reload}>Refresh directory</Btn>
      </div>
      <Field label="Find an entry">
        <input
          value={search}
          onChange={(e) => find(e.target.value)}
          type="search"
        />
      </Field>
      {!entries.length && (
        <p>
          {bin ? "No recycled entries." : "No matching entries in this folder."}
        </p>
      )}
      <div
        className="connectedList"
        style={
          grid
            ? {
                display: "grid",
                gridTemplateColumns:
                  "repeat(auto-fit,minmax(min(15rem,100%),1fr))",
                gap: 12,
              }
            : undefined
        }
      >
        {entries.map((row) => {
          const Icon =
            { folder: Folder, file: File, note: FileText, url: Link2 }[
              row.kind
            ] || ArrowUpRight;
          return (
            <div key={row.id}>
              <span>
                <Icon size={grid ? 34 : 16} /> {row.kind}
              </span>
              {bin ? (
                <strong>{row.name}</strong>
              ) : (
                <Open row={row} go={visit} />
              )}
              {row.can_edit && (
                <div className="row wrap">
                  {(bin ? ["Restore"] : ["Edit", "Move", "Recycle"]).map(
                    (mode) => (
                      <Btn
                        key={mode}
                        label={mode + " " + row.name}
                        onClick={() => open({ row, mode })}
                      >
                        {mode}
                      </Btn>
                    ),
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function Directory({ space }) {
  const [open, show] = useState(false);
  return (
    <details onToggle={(e) => show(e.currentTarget.open)}>
      <summary>Directory</summary>
      {open && <Contents key={space} space={space} />}
    </details>
  );
}
