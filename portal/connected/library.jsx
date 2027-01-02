import { useEffect, useState } from "react";
import { Btn, Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { allPages } from "./client.mjs";
import { useCommand } from "./tasks";

const pin = (file) => ({ file_id: file.id, version_id: file.head });
const href = (p) =>
  "/api/v1/files/" + p.file_id + "/versions/" + p.version_id + "/content";
const idOf = (p) => p.item_id || p.version_id;

export function Versions({ file }) {
  const { client } = usePortalSession();
  const [open, setOpen] = useState(false),
    [items, show] = useState([]),
    [error, warn] = useState("");
  const { submit, notice, blocked } = useCommand((saved) =>
    saved.id
      ? show((rows) => rows.map((v) => (v.id === saved.id ? saved : v)))
      : setOpen(false),
  );
  useEffect(() => {
    if (!open) return;
    const ac = new AbortController();
    allPages((q, o) => client.listFileVersions(file.id, q, o), {}, ac.signal)
      .then((data) => {
        if (!ac.signal.aborted) {
          show(data);
          warn("");
        }
      })
      .catch((e) => {
        if (!ac.signal.aborted) {
          show([]);
          warn(accessProblem(e));
        }
      });
    return () => ac.abort();
  }, [client, file.id, file.head, open]);
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Version history</summary>
      {error && <p role="alert">{error}</p>}
      {items.map((v) => (
        <div className="row wrap" key={v.id}>
          <a download href={href({ file_id: file.id, version_id: v.id })}>
            Version {v.number}
          </a>
          <span>
            {v.byte_count} bytes · {v.votes} {v.votes === 1 ? "vote" : "votes"}
            {v.movie && (
              <span>
                {" "}
                · {v.movie.width}×{v.movie.height} · {v.movie.frames} frames at{" "}
                {v.movie.fps} fps · {v.movie.alpha ? "Alpha channel" : "Opaque"}{" "}
                · Silent
              </span>
            )}
          </span>
          <Btn
            disabled={blocked}
            onClick={() =>
              submit((o) =>
                client.setFileVote(
                  file.id,
                  v.id,
                  { choice: v.voted ? null : "vote" },
                  o,
                ),
              )
            }
          >
            {v.voted ? "Remove vote" : "Vote"}
          </Btn>
        </div>
      ))}
      {notice}
    </details>
  );
}

function ItemForm({ item, files, space, saved }) {
  const { client } = usePortalSession();
  const [kind, setKind] = useState(item?.kind || "note");
  const { submit, notice, blocked } = useCommand(saved);
  function save(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const file = files.find((f) => f.id === form.get("file"));
    const cover = files.find((f) => f.id === form.get("cover"));
    const fields = {
      label: form.get("label"),
      detail: form.get("detail"),
      cover: cover
        ? pin(cover)
        : form.get("cover") === "keep"
          ? item.cover
          : null,
    };
    if (item)
      submit((o) =>
        client.editLibraryItem(
          item.id,
          { ...fields, base_version: item.version },
          o,
        ),
      );
    else
      submit((o) =>
        client.createLibraryItem(
          space,
          {
            ...fields,
            kind,
            url: form.get("url"),
            file: file ? pin(file) : null,
          },
          o,
        ),
      );
  }
  return (
    <form className="stack" onSubmit={save}>
      {!item && (
        <Field label="Resource type">
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="note">Note</option>
            <option value="url">Web link</option>
            <option disabled={!files.length} value="file">
              Current file version
            </option>
          </select>
        </Field>
      )}
      <Field label="Library label">
        <input
          required
          name="label"
          maxLength={120}
          defaultValue={item?.label}
        />
      </Field>
      {kind === "url" && !item && (
        <Field label="Web address">
          <input name="url" required type="url" maxLength={2048} />
        </Field>
      )}
      {kind === "file" && !item && (
        <Field label="File version">
          <select required name="file">
            {files.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Library details">
        <textarea
          required={kind === "note"}
          maxLength={4000}
          name="detail"
          defaultValue={item?.detail}
        />
      </Field>
      {(files.length > 0 || item?.cover) && (
        <Field label="Cover version">
          <select name="cover">
            {item?.cover && <option value="keep">Keep this cover</option>}
            <option value="">No cover</option>
            {files.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {notice}
      <Btn type="submit" disabled={blocked}>
        {item ? "Save resource" : "Add to Library"}
      </Btn>
    </form>
  );
}

function CollectionForm({ collection, choices, space, saved }) {
  const { client } = usePortalSession();
  const [items, setItems] = useState(collection?.items || []);
  const { submit, notice, blocked } = useCommand(saved);
  const byId = new Map(choices.map((c) => [idOf(c.ref), c]));
  const has = (ref) => items.some((i) => idOf(i) === idOf(ref));
  const removed = (collection?.items || []).filter((i) => !has(i));
  function save(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const data = {
      title: form.get("title"),
      caption: form.get("caption"),
      items,
    };
    if (collection)
      submit((o) =>
        client.updateCollection(
          collection.id,
          { ...data, removed, base_version: collection.version },
          o,
        ),
      );
    else
      submit((o) =>
        client.createCollection(space, { ...data, kind: form.get("kind") }, o),
      );
  }
  return (
    <form className="stack" onSubmit={save}>
      <Field label="Collection title">
        <input
          required
          name="title"
          maxLength={120}
          defaultValue={collection?.title}
        />
      </Field>
      {!collection && (
        <Field label="Collection type">
          <select name="kind">
            <option value="folder">Folder</option>
            <option value="comparison">Comparison</option>
            <option value="pictures">Pictures</option>
          </select>
        </Field>
      )}
      <Field label="Collection caption">
        <input
          name="caption"
          maxLength={1000}
          defaultValue={collection?.caption}
        />
      </Field>
      <ol>
        {items.map((p, i) => (
          <li key={idOf(p)}>
            {byId.get(idOf(p))?.name || "Earlier file version"}
            <Btn
              disabled={!i}
              onClick={() => {
                const next = items.slice();
                next.splice(i, 1);
                next.splice(i - 1, 0, p);
                setItems(next);
              }}
            >
              Move up
            </Btn>
            <Btn onClick={() => setItems(items.filter((v) => v !== p))}>
              Remove
            </Btn>
          </li>
        ))}
      </ol>
      <Field label="Add resource">
        <select
          value=""
          onChange={(e) => setItems([...items, byId.get(e.target.value).ref])}
        >
          <option disabled value="">
            Choose a resource
          </option>
          {choices
            .filter((c) => !has(c.ref))
            .map((c) => (
              <option key={idOf(c.ref)} value={idOf(c.ref)}>
                {c.name}
              </option>
            ))}
        </select>
      </Field>
      {removed.length > 0 && (
        <label key={removed.map(idOf).join()}>
          <input type="checkbox" required />
          Remove {removed.length} from this collection and keep the originals
        </label>
      )}
      {notice}
      <Btn type="submit" disabled={blocked}>
        Save collection
      </Btn>
    </form>
  );
}

function LinkResource({ item, projects, saved }) {
  const { client } = usePortalSession();
  const { submit, notice, blocked } = useCommand(saved);
  return (
    <details>
      <summary>Link to a project</summary>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget);
          submit((o) =>
            client.linkResource(
              fields.get("target"),
              {
                item_id: item.id,
                item_version: item.version,
                usage: fields.get("usage"),
              },
              o,
            ),
          );
        }}
      >
        <Field label="Destination project">
          <select name="target" required>
            <option value="">Choose a project</option>
            {projects
              .filter((p) => p.space_id !== item.space_id)
              .map((p) => (
                <option value={p.space_id} key={p.id}>
                  {p.path}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Usage">
          <select name="usage">
            <option value="reference">Reference</option>
            <option value="use">Use in project</option>
          </select>
        </Field>
        <p>
          Only people who already have access to the source will see this link.
          Upload access is required in the destination.
        </p>
        {notice}
        <Btn type="submit" disabled={blocked}>
          Link resource
        </Btn>
      </form>
    </details>
  );
}

export function Library({ files, space, canUpload }) {
  const { client, session } = usePortalSession();
  const [open, setOpen] = useState(false),
    [version, refresh] = useState(0),
    [data, set] = useState(null),
    [error, warn] = useState(""),
    [filter, search] = useState("");
  useEffect(() => {
    if (!open) return;
    const ac = new AbortController();
    Promise.all([
      allPages(client.listLibrary, { space_id: space }, ac.signal),
      allPages((q, o) => client.listCollections(space, q, o), {}, ac.signal),
      allPages(client.listProjects, {}, ac.signal),
      client.getProfile({ signal: ac.signal }),
    ])
      .then(([items, collections, projects, profile]) => {
        if (!ac.signal.aborted) {
          set({ items, collections, projects, profile });
          warn("");
        }
      })
      .catch((e) => {
        if (!ac.signal.aborted) {
          set(null);
          warn(accessProblem(e));
        }
      });
    return () => ac.abort();
  }, [client, open, version, space]);
  const saved = () => {
    set(null);
    refresh((v) => v + 1);
  };
  const local = data?.items.filter((i) => i.space_id === space) || [];
  const choices = [
    ...local.map((i) => ({ ref: { item_id: i.id }, name: i.label })),
    ...files.map((f) => ({ ref: pin(f), name: f.name })),
  ];
  const editable = (i) =>
    canUpload && (session.person_id === i.author || data.profile.manage);
  return (
    <details
      onToggle={(e) => {
        if (e.target === e.currentTarget) {
          setOpen(e.currentTarget.open);
          set(null);
        }
      }}
    >
      <summary>Library and collections</summary>
      {error && <p role="alert">{error}</p>}
      {data && (
        <div className="stack">
          {canUpload && (
            <>
              <details>
                <summary>New resource</summary>
                <ItemForm files={files} space={space} saved={saved} />
              </details>
              <details>
                <summary>New collection</summary>
                <CollectionForm choices={choices} space={space} saved={saved} />
              </details>
            </>
          )}
          {data.collections.map((c) => (
            <details key={c.id}>
              <summary>
                {c.title} · {c.kind}
              </summary>
              <p>{c.caption}</p>
              <ol>
                {c.items.map((p) => (
                  <li key={idOf(p)}>
                    {p.item_id ? (
                      local.find((i) => i.id === p.item_id)?.label
                    ) : (
                      <a download href={href(p)}>
                        {files.find((f) => f.id === p.file_id)?.name ||
                          "Download version"}
                      </a>
                    )}
                  </li>
                ))}
              </ol>
              {editable(c) && (
                <CollectionForm
                  collection={c}
                  choices={choices}
                  space={space}
                  saved={saved}
                />
              )}
            </details>
          ))}
          <Field label="Find a resource">
            <input
              type="search"
              value={filter}
              onChange={(e) => search(e.target.value)}
            />
          </Field>
          {data.items
            .filter((i) =>
              (i.label + " " + i.detail)
                .toLowerCase()
                .includes(filter.toLowerCase()),
            )
            .map((i) => (
              <article className="stack" key={i.id}>
                <strong>{i.label}</strong>
                {i.usage && (
                  <span>
                    Linked as {i.usage}
                    {i.linked_version !== i.version ? " · Source updated" : ""}
                  </span>
                )}
                {i.detail && <p>{i.detail}</p>}
                {i.url && (
                  <a href={i.url} rel="noopener noreferrer" target="_blank">
                    {i.url}
                  </a>
                )}
                {i.file && (
                  <a href={href(i.file)} download>
                    Download pinned version
                  </a>
                )}
                {i.cover && (
                  <a href={href(i.cover)} download>
                    Download cover
                  </a>
                )}
                {!i.usage && editable(i) && (
                  <details>
                    <summary>Edit resource</summary>
                    <ItemForm
                      item={i}
                      files={files}
                      space={space}
                      saved={saved}
                    />
                  </details>
                )}
                {data.projects.some((p) => p.space_id !== i.space_id) && (
                  <LinkResource
                    item={i}
                    projects={data.projects}
                    saved={saved}
                  />
                )}
              </article>
            ))}
        </div>
      )}
    </details>
  );
}
