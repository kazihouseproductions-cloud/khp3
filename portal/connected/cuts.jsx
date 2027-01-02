import { NativeCut } from "./native/scene";
import { DragValue, Participants, watch } from "./participants";
import { useState, useRef, useEffect } from "react";
import { Field } from "../form-controls";
import { usePortalSession, accessProblem } from "../session-ui";
import { sheetSession } from "./sheet-session.mjs";
import { useCommand } from "./tasks";
import { allPages } from "./client.mjs";
import { Preview } from "./preview";
import { Feedback } from "./feedback";
import { RevisionExport } from "./revision-export";

function ClipPosition({ clip, change }) {
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const values = new FormData(e.currentTarget);
        const pos = {
          track: Number(values.get("track")),
          start: Number(values.get("start")),
        };
        change(
          clip
            ? {
                operation: "clip.move",
                id: clip.id,
                version: clip.version,
                ...pos,
              }
            : {
                operation: "clip.append",
                id: crypto.randomUUID(),
                label: values.get("label").trim(),
                ...pos,
              },
        );
        if (!clip) e.currentTarget.reset();
      }}
    >
      {!clip && (
        <Field label="Clip name">
          <input name="label" required maxLength={120} />
        </Field>
      )}
      <Field label="Track">
        <select name="track" defaultValue={clip?.track ?? 0}>
          {[0, 1, 2, 3].map((t) => (
            <option value={t} key={t}>
              {t + 1}
              {!t ? " · bottom" : t === 3 ? " · top" : ""}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Start frame">
        <input
          name="start"
          required
          min={0}
          max={86399}
          type="number"
          defaultValue={clip?.start ?? 0}
        />
      </Field>
      <button type="submit">{clip ? "Move clip" : "Add clip"}</button>
    </form>
  );
}

function AddTake({ doc, clip, files }) {
  const { client } = usePortalSession();
  const [id, pick] = useState("");
  const { submit, notice, blocked } = useCommand(() => pick(""));
  const file = files.find((f) => f.head === id);
  if (!files.length)
    return (
      <p>
        No inspected 24 fps movies available. Upload a project file and reopen
        the cut after verification.
      </p>
    );
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!file) return;
        const values = new FormData(e.currentTarget);
        submit((opts) =>
          client.createTake(
            doc.id,
            clip.id,
            {
              clip_version: clip.version,
              generation: doc.generation,
              change_id: opts.requestId,
              first: Number(values.get("first")),
              end: Number(values.get("end")),
              alpha: values.get("alpha") || "opaque",
              file_id: file.id,
              version_id: file.head,
            },
            opts,
          ),
        );
      }}
    >
      <fieldset disabled={blocked} className="stack">
        <Field label="Project movie">
          <select value={id} onChange={(e) => pick(e.target.value)} required>
            <option value="">Choose an inspected version</option>
            {files.map((f) => (
              <option key={f.head} value={f.head}>
                {f.name} · {f.movie.width}×{f.movie.height} · {f.movie.frames}{" "}
                frames · {f.head.slice(0, 8)}
              </option>
            ))}
          </select>
        </Field>
        {file && (
          <div key={file.head} className="stack">
            <Field label="First source frame">
              <input
                type="number"
                name="first"
                min={0}
                max={file.movie.frames - 1}
                defaultValue={0}
                required
              />
            </Field>
            <Field label="End frame (excluded)">
              <input
                type="number"
                name="end"
                min={1}
                max={file.movie.frames}
                defaultValue={file.movie.frames}
                required
              />
            </Field>
            {file.movie.alpha && (
              <Field label="Alpha mode">
                <select name="alpha" required defaultValue="">
                  <option value="">Check the source export settings</option>
                  <option value="straight">Straight</option>
                  <option value="premultiplied">Premultiplied</option>
                </select>
              </Field>
            )}
            <button type="submit">Add take</button>
          </div>
        )}
      </fieldset>
      {notice}
    </form>
  );
}

import { sheetStatus, SheetRecovery, useOfflineEditor } from "./sheets";
export function CutEditor({
  doc,
  checkpoint,
  refresh,
  screenKey,
  allowOffline,
  Header,
}) {
  const [frame, reviewFrame] = useState(null);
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
    if (doc.can_bind)
      allPages(client.listResources, { space_id: doc.space_id }, ac.signal)
        .then((all) => {
          if (!ac.signal.aborted) show(all.filter((f) => f.movie));
        })
        .catch((e) => {
          if (!ac.signal.aborted) warn(accessProblem(e));
        });
    return () => {
      ac.abort();
      editor.close();
    };
  }, [doc, client, checkpoint]);
  useOfflineEditor(state, screenKey, allowOffline);
  if (state.denied) return <p role="alert">Cut unavailable.</p>;
  const enabled = state.canEdit && !state.pending && !blocked;
  const offline =
    state.canEdit && !state.live && !state.awaitingOnline && !blocked;
  const canEditClip = (id) => enabled || (offline && !state.pendingIds.has(id));
  const change = (edit) => session.current.change(edit);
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
      <h2>Video cut · 24 fps</h2>
      <small>Visible takes mix their audio. Preview starts muted.</small>
      {state.live && (
        <Preview
          key={"preview-" + checkpoint.id}
          doc={doc}
          checkpoint={checkpoint}
          reviewFrame={reviewFrame}
        />
      )}
      {state.live && doc.review && (
        <Feedback
          key={"feedback-" + checkpoint.id}
          doc={doc}
          checkpoint={checkpoint}
          frame={frame}
          clear={() => reviewFrame(null)}
        />
      )}
      {state.sequence !== checkpoint.sequence && (
        <p>The timeline has changes since this saved revision.</p>
      )}
      <p>
        Use one frame size across the cut. Takes on the same track must not
        overlap. Each new take needs a separate selection.
      </p>
      {error && <p role="alert">{error}</p>}
      {state.content.clips
        .slice()
        .sort((a, b) => b.track - a.track || a.start - b.start)
        .map((c) => (
          <section
            className="stack"
            key={c.id}
            {...watch(session, "clip", c.id)}
          >
            <h3>
              {c.label} · Track {c.track + 1} · Frame {c.start}
              {!c.visible ? " · Hidden" : ""}
            </h3>
            {!c.active && <p>No take selected</p>}
            {c.takes.map((t, i) => (
              <div key={t.id}>
                Take {i + 1} · {t.first}–{t.end - 1} · {t.alpha} ·{" "}
                {t.movie.audio ? "With audio" : "Silent"} ·{" "}
                {t.version_id.slice(0, 8)}
                {c.active === t.id
                  ? " · Selected"
                  : state.canEdit && (
                      <button
                        disabled={!canEditClip(c.id)}
                        onClick={() =>
                          change({
                            operation: "clip.select",
                            id: c.id,
                            version: c.version,
                            take_id: t.id,
                          })
                        }
                      >
                        Select take {i + 1}
                      </button>
                    )}
              </div>
            ))}
            {state.canEdit && (
              <fieldset className="stack" disabled={!canEditClip(c.id)}>
                <button
                  onClick={() =>
                    change({
                      operation: "clip.visible",
                      id: c.id,
                      version: c.version,
                      visible: !c.visible,
                    })
                  }
                >
                  {c.visible ? "Hide clip" : "Show clip"}
                </button>
                <DragValue
                  session={session}
                  enabled={enabled && state.live}
                  kind="clip"
                  id={c.id}
                  property="timing"
                  label="Drag clip start"
                  value={c.start}
                  min={0}
                  max={86399}
                  edit={(start) => ({
                    operation: "clip.move",
                    id: c.id,
                    version: c.version,
                    track: c.track,
                    start,
                  })}
                />
                <details>
                  <summary>Position</summary>
                  <ClipPosition key={c.version} clip={c} change={change} />
                </details>
                {state.live && doc.can_bind && (
                  <AddTake doc={doc} clip={c} files={files} />
                )}
              </fieldset>
            )}
          </section>
        ))}
      {state.canEdit && (
        <fieldset disabled={!enabled && !offline}>
          <ClipPosition change={change} />
        </fieldset>
      )}
      <p>
        Revision {checkpoint.number} · {checkpoint.sequence} edits
      </p>
      {state.live && <RevisionExport doc={doc} checkpoint={checkpoint} />}
      {state.canEdit && (
        <button
          disabled={
            !state.live || !enabled || state.sequence === checkpoint.sequence
          }
          onClick={() =>
            submit((opts) =>
              client.saveRevision(
                doc.id,
                { generation: doc.generation, sequence: state.sequence },
                opts,
              ),
            )
          }
        >
          Save revision
        </button>
      )}
      {notice}
  </>;
  if (Header) return <NativeCut Header={Header} doc={doc} status={sheetStatus(state)}
    session={session} state={state}>{controls}</NativeCut>;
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
      <p role="status">{sheetStatus(state)}</p>
      </>
      {controls}
    </>
  );
}
