import { NativeMood } from "./native/scene";
import { Participants, watch, MoveHandle } from "./participants";
import { useEffect, useRef, useState } from "react";
import { Field } from "../form-controls";
import { usePortalSession, accessProblem } from "../session-ui";
import { sheetSession } from "./sheet-session.mjs";
import { allPages } from "./client.mjs";
import { useCommand } from "./tasks";

export function Picture({ pin, alt = "Board artwork" }) {
  const [src, setSrc] = useState("");
  const [error, warn] = useState(false);
  useEffect(() => {
    const ac = new AbortController();
    let object;
    fetch(
      "/api/v1/files/" +
        pin.file_id +
        "/versions/" +
        pin.version_id +
        "/content",
      { signal: ac.signal, cache: "no-store", credentials: "same-origin" },
    )
      .then((r) => {
        if (!r.ok) throw Error();
        return r.blob();
      })
      .then((data) => {
        if (!ac.signal.aborted) {
          object = URL.createObjectURL(data);
          setSrc(object);
        }
      })
      .catch(() => {
        if (!ac.signal.aborted) warn(true);
      });
    return () => {
      ac.abort();
      if (object) URL.revokeObjectURL(object);
    };
  }, [pin.file_id, pin.version_id]);
  if (error) return <p>Image unavailable.</p>;
  return src ? (
    <img
      src={src}
      alt={alt}
      style={{
        width: "100%",
        height: "100%",
        minHeight: 0,
        objectFit: "contain",
        flex: 1,
      }}
    />
  ) : (
    <span>Loading image…</span>
  );
}

function Generator({ doc, node, nodes, sequence, enabled, change }) {
  const { client } = usePortalSession();
  const [job, track] = useState(() =>
    doc.image_jobs?.[node.id]
      ? { id: doc.image_jobs[node.id], state: "queued" }
      : null,
  );
  const [issue, warn] = useState("");
  const { blocked, submit, notice } = useCommand(track);
  const inFlight = job?.state === "queued" || job?.state === "running";
  useEffect(() => {
    if (!inFlight) return;
    const ac = new AbortController();
    let timer;
    async function check() {
      if (ac.signal.aborted) return;
      try {
        const result = await client.getGeneration(job.id, {
          signal: ac.signal,
        });
        if (ac.signal.aborted) return;
        track(result);
        warn("");
        if (["running", "queued"].includes(result.state))
          timer = setTimeout(check, 3000);
      } catch (e) {
        if (!ac.signal.aborted) {
          warn(accessProblem(e));
          if (!e.status || e.status >= 500) timer = setTimeout(check, 8000);
        }
      }
    }
    check();
    return () => {
      ac.abort();
      clearTimeout(timer);
    };
  }, [job?.id, client, inFlight]);
  const linked = node.sources.map((id) => nodes.find((n) => n.id === id));
  const refs = linked.filter((n) => n?.kind === "image");
  const texts = linked.filter((n) => n?.kind === "text");
  const inputs = [node, ...linked]
    .filter(Boolean)
    .map(({ id, revision }) => ({ id, revision }));
  const changed =
    node.rendered && JSON.stringify(inputs) !== JSON.stringify(node.rendered);
  const message =
    !texts.length || texts.some((n) => !n.text.trim())
      ? "Connect a text note"
      : refs.length > 1
        ? "Use one reference image"
        : !enabled
          ? "Waiting for changes to sync"
          : !(refs.length ? doc.reference_generation : doc.text_generation)
            ? "Local generation unavailable"
            : "";
  function connect(id, checked) {
    const sources = checked
      ? [...node.sources, id]
      : node.sources.filter((s) => s !== id);
    change({
      operation: "mood.connect",
      id: node.id,
      revision: node.revision,
      sources,
    });
  }
  return (
    <>
      {doc.can_bind && (
        <button
          disabled={!!message || inFlight || blocked}
          onClick={() =>
            submit((opts) =>
              client.generateImage(
                doc.id,
                node.id,
                {
                  generation: doc.generation,
                  sequence,
                  inputs,
                  prior: node.output?.version_id || null,
                },
                opts,
              ),
            )
          }
        >
          {inFlight
            ? job.state === "queued"
              ? "Queued"
              : "Generating…"
            : node.output
              ? "Regenerate"
              : "Generate"}
        </button>
      )}
      {notice}
      <span role="status">
        {issue ||
          (inFlight
            ? ""
            : job?.state === "failed"
              ? "Generation failed. " + job.reason.replaceAll("_", " ")
              : job?.state === "stale" || changed
                ? "Inputs changed"
                : doc.can_bind
                  ? message
                  : "")}
      </span>
      {node.output && (
        <Picture key={node.output.version_id} pin={node.output} />
      )}
      {doc.can_edit && (
        <details>
          <summary>Connect inputs ({linked.length})</summary>
          {nodes
            .filter((n) => n.kind !== "generator")
            .map((n) => {
              const index = node.sources.indexOf(n.id);
              return (
                <label key={n.id} className="connectedCheck">
                  <input
                    type="checkbox"
                    disabled={
                      !enabled ||
                      (index < 0 &&
                        (linked.length >= 16 ||
                          (n.kind === "image" && refs.length > 0)))
                    }
                    checked={index >= 0}
                    onChange={(e) => connect(n.id, e.target.checked)}
                  />
                  {index >= 0 ? index + 1 + ". " : ""}
                  {n.kind === "text"
                    ? n.text.slice(0, 42)
                    : "Image " + n.image.version_id.slice(0, 8)}
                </label>
              );
            })}
        </details>
      )}
    </>
  );
}

function Position({ node, change, enabled, linked }) {
  return (
    <details>
      <summary>Position and size</summary>
      <form
        className="stack"
        key={JSON.stringify(node.rectangle)}
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          change({
            operation: "mood.move",
            id: node.id,
            rectangle: Object.fromEntries(
              Object.entries(Object.fromEntries(data)).map(([k, v]) => [
                k,
                Number(v),
              ]),
            ),
          });
        }}
      >
        {["x", "y", "width", "height"].map((k, i) => (
          <Field key={k} label={["Left", "Top", "Width", "Height"][i]}>
            <input
              type="number"
              min={[0, 0, 160, 150][i]}
              max={i < 2 ? 16000 : 1200}
              name={k}
              defaultValue={node.rectangle[k]}
              required
            />
          </Field>
        ))}
        <button disabled={!enabled}>Apply position</button>
        <button
          type="button"
          disabled={linked || !enabled}
          onClick={() =>
            change({
              operation: "mood.remove",
              id: node.id,
              revision: node.revision,
            })
          }
        >
          Remove card
        </button>
        {linked && <small>Disconnect the card first.</small>}
      </form>
    </details>
  );
}

import { sheetStatus, SheetRecovery, useOfflineEditor } from "./sheets";
export function MoodEditor({
  doc,
  checkpoint,
  refresh,
  screenKey,
  allowOffline,
  Header,
}) {
  const { client } = usePortalSession(),
    session = useRef();
  const [state, set] = useState({
    content: checkpoint.content,
    sequence: checkpoint.sequence,
  });
  const [files, show] = useState([]),
    [error, warn] = useState("");
  const { submit, notice, blocked } = useCommand(refresh);
  useEffect(() => {
    const editor = sheetSession(client, doc, checkpoint, set);
    session.current = editor;
    const ac = new AbortController();
    if (doc.can_edit)
      allPages(client.listResources, { space_id: doc.space_id }, ac.signal)
        .then((items) => {
          if (!ac.signal.aborted) show(items.filter((i) => i.still));
        })
        .catch((e) => {
          if (!ac.signal.aborted) warn(accessProblem(e));
        });
    return () => {
      editor.close();
      ac.abort();
    };
  }, [doc, client, checkpoint]);
  useOfflineEditor(state, screenKey, allowOffline);
  if (state.denied) return <p role="alert">Mood Board unavailable.</p>;
  const enabled = state.canEdit && !state.pending && !blocked;
  const offline =
    state.canEdit && !state.live && !state.awaitingOnline && !blocked;
  const canEditNode = (id) => enabled || (offline && !state.pendingIds.has(id));
  const change = (edit) => session.current.change(edit);
  const nodes = state.content.nodes;
  function add(kind, fields) {
    let i = 0;
    while (
      nodes.some(
        (n) =>
          Math.abs(n.rectangle.x - (20 + 340 * (i % 3))) < 80 &&
          Math.abs(n.rectangle.y - (20 + 340 * Math.floor(i / 3))) < 80,
      )
    )
      i++;
    change({
      operation: "mood." + kind,
      id: crypto.randomUUID(),
      rectangle: {
        x: 20 + 340 * (i % 3),
        y: 20 + 340 * Math.floor(i / 3),
        width: 312,
        height: 312,
      },
      ...fields,
    });
  }
  const width = Math.max(
      700,
      ...nodes.map((n) => n.rectangle.x + n.rectangle.width + 20),
    ),
    height = Math.max(
      360,
      ...nodes.map((n) => n.rectangle.y + n.rectangle.height + 20),
    );
  const controls = <>
      <SheetRecovery
        kind={doc.kind}
        session={session}
        state={state}
        blocked={blocked}
      />
      <Participants state={state} session={session} />
      {state.conflict && <p role="alert">{state.conflict}</p>}
      {state.leaving && (
        <div>
          <button onClick={() => session.current.stay()}>Stay and edit</button>
          <button
            disabled={!!state.conflict || state.waiting}
            onClick={() => session.current.syncAndClose()}
          >
            Sync and close
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {doc.can_edit && (
        <div className="row wrap">
          <form
            className="row wrap"
            onSubmit={(e) => {
              e.preventDefault();
              const text = new FormData(e.currentTarget).get("text");
              if (text.trim()) {
                add("text", { text });
                e.currentTarget.reset();
              }
            }}
          >
            <Field label="Text note">
              <input required name="text" maxLength={2000} />
            </Field>
            <button disabled={!enabled && !offline}>Add note</button>
          </form>
          {state.live && files.length > 0 && (
            <form
              className="row wrap"
              onSubmit={(e) => {
                e.preventDefault();
                const file = files.find(
                  (f) => f.id === new FormData(e.currentTarget).get("image"),
                );
                if (file)
                  add("image", {
                    image: { file_id: file.id, version_id: file.head },
                  });
              }}
            >
              <Field label="Project image">
                <select required name="image">
                  {files.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </Field>
              <button disabled={!enabled}>Add image</button>
            </form>
          )}
          <button
            disabled={!enabled && !offline}
            onClick={() => add("generator", {})}
          >
            Add generator
          </button>
          <button
            disabled={
              !state.live || !enabled || state.sequence === checkpoint.sequence
            }
            onClick={() =>
              submit((o) =>
                client.saveRevision(
                  doc.id,
                  { generation: doc.generation, sequence: state.sequence },
                  o,
                ),
              )
            }
          >
            Save board revision
          </button>
        </div>
      )}
      {notice}
  </>;
  if (Header) return <NativeMood Header={Header} doc={doc} status={sheetStatus(state)}
    session={session} state={state}>{controls}
    {state.live && nodes.filter(n=>n.kind==="generator").map((node,index)=>(
      <details key={node.id}>
        <summary>Generator {index+1} · Local inputs and output</summary>
        {node.sources.map(id=>nodes.find(n=>n.id===id)).filter(Boolean).map(input=>
          input.kind==="image" ? <Picture key={input.image.version_id} pin={input.image} /> :
            <p key={input.id}>{input.text}</p>)}
        <Generator doc={doc} node={node} nodes={nodes} sequence={state.sequence}
          enabled={enabled && !state.pending} change={change} />
      </details>
    ))}
    </NativeMood>;
  return (
    <>
      <>
      <a
        href={
          doc.group_id
            ? "#/Groups/" + doc.group_id
            : "#/Projects/" + doc.project_id
        }
      >
        Back to {doc.group_id ? "group" : "project"}
      </a>
      <h1>{doc.title}</h1>
      <p role="status">Mood Board · {sheetStatus(state)}</p>
      </>
      {controls}
      <div
        style={{
          overflow: "auto",
          maxHeight: "68vh",
          border: "1px solid #8886",
          borderRadius: 12,
        }}
      >
        <div
          style={{
            width,
            height,
            position: "relative",
            background:
              "radial-gradient(#8886 1px,transparent 1px) 0 0 / 16px 16px",
          }}
        >
          <svg width={width} height={height} aria-hidden="true">
            {nodes.flatMap((n) =>
              n.sources.map((id) => {
                const start = nodes.find((t) => t.id === id)?.rectangle,
                  end = n.rectangle;
                return (
                  start && (
                    <line
                      key={n.id + id}
                      x1={start.x + start.width / 2}
                      y1={start.y + start.height / 2}
                      x2={end.x + end.width / 2}
                      y2={end.y + end.height / 2}
                      stroke="#418c86"
                      strokeWidth="3"
                    />
                  )
                );
              }),
            )}
          </svg>
          {nodes.map((n) => (
            <article
              key={n.id}
              {...watch(session, "node", n.id)}
              style={{
                position: "absolute",
                left: n.rectangle.x,
                top: n.rectangle.y,
                width: n.rectangle.width,
                height: n.rectangle.height,
                padding: 14,
                boxSizing: "border-box",
                display: "flex",
                flexDirection: "column",
                gap: 8,
                background: "Canvas",
                color: "CanvasText",
                border: "1px solid #8889",
                borderRadius: 10,
                overflow: "auto",
              }}
            >
              {doc.can_edit && (
                <MoveHandle
                  node={n}
                  session={session}
                  enabled={enabled && state.live}
                />
              )}
              {n.kind === "generator" ? (
                <Generator
                  doc={doc}
                  node={n}
                  nodes={nodes}
                  sequence={state.sequence}
                  enabled={enabled && state.live}
                  change={change}
                />
              ) : n.kind === "image" ? (
                <Picture key={n.image.version_id} pin={n.image} />
              ) : doc.can_edit ? (
                <form
                  className="stack"
                  key={n.revision}
                  onSubmit={(e) => {
                    e.preventDefault();
                    change({
                      operation: "mood.text",
                      id: n.id,
                      text: new FormData(e.currentTarget).get("text"),
                    });
                  }}
                >
                  <Field label="Board note">
                    <textarea
                      rows={4}
                      name="text"
                      defaultValue={n.text}
                      maxLength={2000}
                    />
                  </Field>
                  <button disabled={!canEditNode(n.id)}>Save note</button>
                </form>
              ) : (
                <p>{n.text}</p>
              )}
              {doc.can_edit && (
                <Position
                  node={n}
                  change={change}
                  enabled={canEditNode(n.id)}
                  linked={nodes.some((other) => other.sources.includes(n.id))}
                />
              )}
            </article>
          ))}
        </div>
      </div>
    </>
  );
}
