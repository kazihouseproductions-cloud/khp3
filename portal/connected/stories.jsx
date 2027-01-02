import { NativeStory } from "./native/scene";
import { DragValue, Participants, watch } from "./participants";
import { useState, useEffect, useRef } from "react";
import { RevisionExport } from "./revision-export";
import {
  Camera37,
  Code38,
  duration37,
  sequence37,
} from "../studio/source/modules/Board37";
import { Field, Btn } from "../form-controls";
import { ShootingCalls } from "./shoots";
import { References } from "./connections";
import { SourceWork } from "./source-work";
import { PanelImage, ImagePlacement } from "./panel-image";
import { usePortalSession, accessProblem } from "../session-ui";
import { useCommand } from "./tasks";
import { reposition } from "./story-edits.mjs";
import { sheetSession } from "./sheet-session.mjs";
import { allPages } from "./client.mjs";

function span(r) {
  return r.first_frame + 1 + "–" + r.end_frame + " · " + r.fps + " fps";
}

export function SelectionViewer({ item }) {
  const { original, current, current_range } = item;
  return (
    <>
      <a href={"#/Stories/" + original.document_id}>Open storyboard</a>
      <h1>Saved {original.kind} selection</h1>
      <p>{original.label || "Untitled " + original.kind}</p>
      <strong>
        Original frames {span(item)}
        {item.loop ? " · Loop" : ""}
      </strong>
      <p>
        {current_range
          ? "Latest saved frames " + span(current_range)
          : "These frames are unavailable in the latest revision."}
      </p>
      {current && current.label !== original.label && (
        <p>Latest label · {current.label || "Untitled"}</p>
      )}
      {item.pending_changes && (
        <p>There are newer edits without a saved revision.</p>
      )}
    </>
  );
}

function FrameLink({ source }) {
  const { client } = usePortalSession();
  const [kind, set] = useState("whole");
  const { submit, blocked, notice } = useCommand((r) => {
    location.hash = "#/Selections/" + r.id;
  });
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const first_frame =
          kind === "whole" ? source.first_frame : Number(f.get("start")) - 1;
        const end_frame =
          kind === "whole"
            ? source.end_frame
            : kind === "frame"
              ? first_frame + 1
              : Number(f.get("last"));
        submit((opts) =>
          client.createSelection(
            source.document_id,
            {
              kind,
              revision_id: source.revision_id,
              source_id: source.id,
              first_frame,
              end_frame,
              loop: f.has("loop"),
              fps: source.fps,
            },
            opts,
          ),
        );
      }}
    >
      <fieldset className="stack" disabled={blocked}>
        <legend>Frames {span(source)}</legend>
        <Field label="Link to">
          <select
            aria-label="Link to"
            value={kind}
            onChange={(e) => set(e.target.value)}
          >
            <option value="whole">Whole {source.kind}</option>
            <option value="frame">Single frame</option>
            <option value="range">Frame range</option>
          </select>
        </Field>
        {kind !== "whole" && (
          <Field label="First frame">
            <input
              name="start"
              type="number"
              required
              min={source.first_frame + 1}
              max={source.end_frame}
              defaultValue={source.first_frame + 1}
            />
          </Field>
        )}
        {kind === "range" && (
          <Field label="Last frame">
            <input
              name="last"
              type="number"
              required
              min={source.first_frame + 1}
              max={source.end_frame}
              defaultValue={source.end_frame}
            />
          </Field>
        )}
        <label className="connectedCheck">
          <input type="checkbox" name="loop" /> Loop selection
        </label>
        <button type="submit">Create selection link</button>
      </fieldset>
      {notice}
    </form>
  );
}

function Sources({ doc, checkpoint, sequence, enabled, onPlacement }) {
  const { client } = usePortalSession();
  const [items, list] = useState([]),
    [selected, pick] = useState(""),
    [source, set] = useState(null),
    [error, warn] = useState("");
  useEffect(() => {
    const ac = new AbortController();
    const filter = { revision_id: checkpoint.id };
    const work = selected
      ? client.getSource(doc.id, selected, filter, { signal: ac.signal })
      : allPages(client.listSources.bind(null, doc.id), filter, ac.signal);
    work
      .then((value) => {
        if (!ac.signal.aborted) (selected ? set : list)(value);
      })
      .catch((e) => {
        if (!ac.signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client, doc.id, checkpoint.id, selected]);
  return (
    <section className="stack">
      <h2>Saved shots and panels</h2>
      <Field label="Saved source">
        <select
          aria-label="Saved source"
          value={selected}
          onChange={(e) => {
            set(null);
            warn("");
            pick(e.target.value);
          }}
        >
          <option value="">Select a shot or panel</option>
          {items.map((s) => (
            <option key={s.id} value={s.id}>
              {s.kind} {s.position + 1} · {span(s)} · {s.label.slice(0, 70)}
            </option>
          ))}
        </select>
      </Field>
      {source && <FrameLink key={selected} source={source} />}
      {source?.kind === "panel" && (
        <ImagePlacement
          key={"image" + selected}
          onPlacement={onPlacement}
          doc={doc}
          source={source}
          sequence={sequence}
          enabled={enabled}
        />
      )}
      {source && (
        <SourceWork key={"work" + selected} source={source} doc={doc} />
      )}
      {source && (
        <References
          key={"ref" + selected}
          doc={doc}
          source={source}
          items={items}
        />
      )}
      <ShootingCalls
        doc={doc}
        source={source}
        choose={(id) => {
          if (selected !== id) {
            set(null);
            warn("");
            pick(id);
          }
        }}
      />
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

function Order({ items, index, kind, change, drag }) {
  if (items.length < 2) return null;
  return (
    <div className="row wrap">
      <DragValue
        {...drag}
        kind={kind}
        id={items[index].id}
        property="order"
        label={"Drag " + kind + " order"}
        value={index}
        min={0}
        max={items.length - 1}
        edit={(next) => reposition(kind + ".move", items, index, next - index)}
      />
      {[-1, 1].map((delta) => (
        <Btn
          key={delta}
          disabled={!items[index + delta]}
          onClick={() =>
            change(reposition(kind + ".move", items, index, delta))
          }
        >
          Move {kind} {delta < 0 ? "earlier" : "later"}
        </Btn>
      ))}
    </div>
  );
}

function Panel({ panel, change, enabled, drag }) {
  const id = panel.id;
  return (
    <>
      {panel.image && (
        <PanelImage
          key={panel.image.version_id}
          image={panel.image}
          caption={panel.caption}
        />
      )}
      <Field label="Panel caption">
        <textarea
          readOnly={!enabled}
          maxLength={2048}
          value={panel.caption}
          onChange={(e) =>
            change({ operation: "panel.caption", id, value: e.target.value })
          }
        />
      </Field>
      {panel.camera && <p>{panel.camera}</p>}
      {enabled && (
        <>
          <Camera37
            inline
            value={panel.camera}
            set={(value) => change({ operation: "panel.camera", id, value })}
          />
          <form
            className="row wrap"
            onSubmit={(e) => {
              e.preventDefault();
              const frames = Number(
                new FormData(e.currentTarget).get("frames"),
              );
              if (frames !== panel.frames)
                change({
                  operation: "panel.retime",
                  id,
                  previous: panel.frames,
                  frames,
                });
            }}
          >
            <Field label="Duration in frames">
              <input
                key={panel.frames}
                type="number"
                name="frames"
                required
                min="1"
                max="86400"
                defaultValue={panel.frames}
              />
            </Field>
            <button type="submit">Set timing</button>
            <DragValue
              {...drag}
              kind="panel"
              id={id}
              property="timing"
              label="Drag panel duration"
              value={panel.frames}
              min={1}
              max={86400}
              edit={(frames) => ({
                operation: "panel.retime",
                id,
                frames,
                previous: panel.frames,
              })}
            />
          </form>
        </>
      )}
    </>
  );
}

import { sheetStatus, SheetRecovery, useOfflineEditor } from "./sheets";
export function StoryEditor({
  doc,
  checkpoint,
  refresh,
  screenKey,
  allowOffline,
  Header,
}) {
  const { client } = usePortalSession();
  const { submit, blocked, notice } = useCommand(refresh);
  const [state, set] = useState({
    content: checkpoint.content,
    sequence: checkpoint.sequence,
  });
  const session = useRef();
  useEffect(() => {
    const editor = sheetSession(client, doc, checkpoint, set);
    session.current = editor;
    return () => editor.close();
  }, [client, doc, checkpoint]);
  useOfflineEditor(state, screenKey, allowOffline);
  if (state.denied) return <p role="alert">Storyboard unavailable.</p>;
  const change = (edit) => session.current.change(edit);
  const [placement, placed] = useState(0);
  const enabled = state.canEdit && !blocked && state.sequence >= placement;
  const drag = { session, enabled: enabled && state.live && !state.pending };
  const shots = sequence37(state.content.shots);
  const fps = state.content.fps;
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
        <section className="stack" role="alert">
          <p>
            {state.pending
              ? "There are unsaved edits in this tab."
              : "Changes saved. Continue?"}
          </p>
          <Btn onClick={() => session.current.stay()}>Stay and edit</Btn>
          <Btn
            disabled={state.waiting || !!state.conflict}
            onClick={() => session.current.syncAndClose()}
          >
            Sync and close
          </Btn>
        </section>
      )}
      <div className="row wrap">
        <span>
          Revision {checkpoint.number} · {checkpoint.sequence} edits
        </span>
        {state.live && <RevisionExport doc={doc} checkpoint={checkpoint} />}
        {state.canEdit && (
          <Btn
            className="primary"
            disabled={!state.live || !enabled || !!state.pending}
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
          </Btn>
        )}
      </div>
      {notice}
      {state.live && checkpoint.content.shots.length > 0 && (
        <Sources
          onPlacement={placed}
          doc={doc}
          checkpoint={checkpoint}
          sequence={state.sequence}
          enabled={enabled && !state.pending}
        />
      )}
  </>;
  if (Header) return <NativeStory Header={Header} doc={doc} status={sheetStatus(state)}
    session={session} state={state}>{controls}</NativeStory>;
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
        {doc.group_id ? "Back to group" : "Back to project"}
      </a>
      <h1>{doc.title}</h1>
      <p role="status">{sheetStatus(state)}</p>
      </>
      <h2>Storyboard · {fps} fps</h2>
      {!shots.length && <p>No shots yet.</p>}
      {shots.map((s, i) => (
        <section key={s.id} className="stack" {...watch(session, "shot", s.id)}>
          <h3>
            <Code38 s={s} />
          </h3>
          <Field label="Shot description">
            <input
              readOnly={!enabled}
              value={s.description}
              maxLength={2048}
              onChange={(e) =>
                change({
                  operation: "shot.description",
                  id: s.id,
                  value: e.target.value,
                })
              }
            />
          </Field>
          {enabled && (
            <Order
              items={shots}
              index={i}
              kind="shot"
              change={change}
              drag={drag}
            />
          )}
          {s.panels.map((p, j) => (
            <fieldset
              className="stack"
              key={p.id}
              {...watch(session, "panel", p.id)}
            >
              <legend>
                Panel {j + 1} · {duration37(p.frames, fps, "Timecode")}
              </legend>
              <Panel panel={p} change={change} enabled={enabled} drag={drag} />
              {enabled && (
                <Order
                  items={s.panels}
                  index={j}
                  kind="panel"
                  drag={drag}
                  change={change}
                />
              )}
            </fieldset>
          ))}
          {enabled && (
            <Btn
              onClick={() =>
                change({
                  operation: "panel.append",
                  id: crypto.randomUUID(),
                  shot: s.id,
                })
              }
            >
              Add panel
            </Btn>
          )}
        </section>
      ))}
      {enabled && (
        <form
          className="row wrap"
          onSubmit={(e) => {
            e.preventDefault();
            const scene = new FormData(e.currentTarget).get("scene").trim();
            if (scene)
              change({
                operation: "shot.append",
                id: crypto.randomUUID(),
                panel: crypto.randomUUID(),
                scene,
              });
          }}
        >
          <Field label="Scene">
            <input name="scene" maxLength={40} required defaultValue="1" />
          </Field>
          <button type="submit">Add shot</button>
        </form>
      )}
      {controls}
    </>
  );
}
