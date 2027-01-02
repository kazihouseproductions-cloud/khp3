import { useEffect, useState } from "react";
import { Field, Btn } from "../form-controls";
import { usePortalSession, accessProblem } from "../session-ui";
import { allPages } from "./client.mjs";
import { useCommand } from "./tasks";

function pin(source) {
  return {
    kind: "source",
    document_id: source.document_id,
    revision_id: source.revision_id,
    source_id: source.id,
  };
}

function NewLink({ doc, source, items, refresh }) {
  const { client } = usePortalSession();
  const { submit, notice, blocked } = useCommand(refresh);
  const [kind, choose] = useState("source"),
    [data, set] = useState(null),
    [problem, warn] = useState("");
  useEffect(() => {
    const ac = new AbortController();
    set(null);
    warn("");
    if (kind === "source") return;
    const [get, params] =
      kind === "task"
        ? [client.listTasks, { project_id: doc.project_id }]
        : [client.listResources, { space_id: doc.space_id }];
    allPages(get, params, ac.signal)
      .then((rows) => {
        if (!ac.signal.aborted) set(rows);
      })
      .catch((e) => {
        if (!ac.signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client, doc.project_id, doc.space_id, kind]);
  const options =
    kind === "source"
      ? items.filter((item) => item.id !== source.id)
      : data || [];
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget),
          end = options.find((r) => r.id === fields.get("target"));
        if (!end) return;
        submit((opts) =>
          client.createConnection(
            doc.project_id,
            {
              category: fields.get("category"),
              start: pin(source),
              end:
                kind === "source"
                  ? pin(end)
                  : kind === "task"
                    ? { kind, task_id: end.id, version: end.version }
                    : { kind, file_id: end.id, version_id: end.head },
              caption: fields.get("caption"),
            },
            opts,
          ),
        );
      }}
    >
      <fieldset disabled={blocked} className="stack">
        <Field label="Reference type">
          <select
            aria-label="Reference type"
            value={kind}
            onChange={(e) => {
              set(null);
              choose(e.target.value);
            }}
          >
            <option value="source">Shot or panel</option>
            <option value="task">Project task</option>
            <option value="file">Current file version</option>
          </select>
        </Field>
        <Field label="Reference target">
          <select
            name="target"
            aria-label="Reference target"
            required
            key={kind}
          >
            <option value="">Choose a reference</option>
            {options.map((r) => (
              <option key={r.id} value={r.id}>
                {kind === "source"
                  ? r.kind +
                    " " +
                    (r.position + 1) +
                    " · " +
                    (r.first_frame + 1) +
                    "–" +
                    r.end_frame +
                    " · " +
                    r.label.slice(0, 70)
                  : r.name || r.title}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Category">
          <select name="category" aria-label="Category">
            <option value="reference">Reference</option>
            <option value="continuity">Continuity</option>
            <option value="adaptation">Adaptation</option>
          </select>
        </Field>
        <Field label="Reference caption">
          <input name="caption" maxLength={500} />
        </Field>
        <button type="submit">Add reference</button>
      </fieldset>
      {notice}
      {problem && <p role="alert">{problem}</p>}
    </form>
  );
}

function Link({ item, refresh, source }) {
  const { client } = usePortalSession();
  const { submit, notice, blocked } = useCommand(refresh);
  const [remove, ask] = useState(false);
  const incoming =
    item.start.source_id !== source.id ||
    item.start.document_id !== source.document_id;
  const other = incoming ? item.start : item.end;
  const label =
    (incoming ? item.start_label : item.end_label) || "Untitled " + other.kind;
  return (
    <section className="stack">
      <span>
        {incoming ? "From" : "To"} · {item.category} · {other.kind}
      </span>
      {other.kind === "file" ? (
        <a
          download
          href={
            "/api/v1/files/" +
            other.file_id +
            "/versions/" +
            other.version_id +
            "/content"
          }
        >
          {label}
        </a>
      ) : other.kind === "task" ? (
        <a href={"#/Tasks/" + other.task_id}>{label}</a>
      ) : (
        <a
          href={
            "#/Sources/" +
            other.document_id +
            "/" +
            other.revision_id +
            "." +
            other.source_id
          }
        >
          {label}
        </a>
      )}
      {item.caption && <p>{item.caption}</p>}
      {item.can_edit && (
        <form
          className="row wrap"
          onSubmit={(e) => {
            e.preventDefault();
            const caption = new FormData(e.currentTarget).get("caption");
            submit((opts) =>
              client.editConnection(
                item.id,
                { caption, base_version: item.version },
                opts,
              ),
            );
          }}
        >
          <Field label="Edit reference caption">
            <input name="caption" maxLength={500} defaultValue={item.caption} />
          </Field>
          <button disabled={blocked} type="submit">
            Save caption
          </button>
          <Btn
            disabled={blocked}
            onClick={() =>
              remove
                ? submit((opts) =>
                    client.removeConnection(
                      item.id,
                      { base_version: item.version },
                      opts,
                    ),
                  )
                : ask(true)
            }
          >
            {remove ? "Confirm unlink" : "Remove reference"}
          </Btn>
          {remove && <Btn onClick={() => ask(false)}>Keep reference</Btn>}
        </form>
      )}
      {notice}
    </section>
  );
}

export function References({ doc, source, items }) {
  const { client } = usePortalSession();
  const [open, show] = useState(false),
    [links, list] = useState(null),
    [problem, warn] = useState(""),
    [v, bump] = useState(0);
  const refresh = () => bump((n) => n + 1);
  useEffect(() => {
    if (!open) return;
    const ac = new AbortController();
    warn("");
    list(null);
    allPages(
      client.listConnections.bind(null, doc.project_id),
      { document_id: doc.id, source_id: source.id },
      ac.signal,
    )
      .then((rows) => {
        if (!ac.signal.aborted) list(rows);
      })
      .catch((e) => {
        if (!ac.signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client, open, doc.id, doc.project_id, source.id, v]);
  return (
    <details onToggle={(e) => show(e.currentTarget.open)}>
      <summary>Project references</summary>
      {problem && <p role="alert">{problem}</p>}
      {links && (
        <>
          {!links.length && <p>No project references.</p>}
          {links.map((r) => (
            <Link key={r.id} item={r} refresh={refresh} source={source} />
          ))}
          {doc.can_edit && (
            <NewLink
              doc={doc}
              source={source}
              items={items}
              refresh={refresh}
            />
          )}
        </>
      )}
    </details>
  );
}

export function PinnedSource({ source }) {
  return (
    <>
      <a href={"#/Stories/" + source.document_id}>Open storyboard</a>
      <h1>
        Saved {source.kind} {source.position + 1}
      </h1>
      <p>{source.label}</p>
      <span>
        Frames {source.first_frame + 1}–{source.end_frame} · {source.fps} fps
      </span>
    </>
  );
}
