import { NativeWriting } from "./native/scene";
import { NativeWorkspace } from "./native/workspace";
import { Participants, focusCell } from "./participants";
import { useState, useEffect, useRef } from "react";
import { RevisionExport } from "./revision-export";
import { StructuredDocument } from "../studio/source/modules/writer/app/StructuredDocument";
import { Btn, Field } from "../form-controls";
import { usePortalSession, accessProblem } from "../session-ui";
import { useCommand } from "./tasks";
import { useReview } from "./roles";
import { allPages } from "./client.mjs";
import { displaySheet, sheetSession } from "./sheet-session.mjs";
import { Publication } from "./publication";

const open = (sheet) => {
  location.hash = "#/Sheets/" + sheet.id;
};

export function Sheets({ space, items }) {
  const { client } = usePortalSession();
  const { submit, notice, blocked } = useCommand(open);
  return (
    <>
      <h1>Sheets</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const title = e.currentTarget.elements.title.value;
          submit((options) =>
            client.createDocument(space, { title, kind: "sheet" }, options),
          );
        }}
      >
        <fieldset disabled={blocked} className="stack">
          <Field label="Sheet name">
            <input name="title" required maxLength={120} />
          </Field>
          <div>
            <Btn className="primary" type="submit">
              Create sheet
            </Btn>
          </div>
        </fieldset>
      </form>
      {notice}
      <p>New sheets start in your private General space.</p>
      <div className="connectedList">
        {items.map((item) => (
          <a key={item.id} href={"#/Sheets/" + item.id}>
            <strong>{item.title}</strong>
            <span>
              {item.project_id
                ? item.can_edit
                  ? "Project · Edit"
                  : "Project · View"
                : item.can_share
                  ? "General"
                  : item.can_edit
                    ? "Shared · Edit"
                    : "Shared · View"}{" "}
              · {item.id.slice(0, 8)}
            </span>
          </a>
        ))}
      </div>
    </>
  );
}

function SheetSharing({ doc, refresh, sequence }) {
  const { client, session } = usePortalSession();
  const [people, set] = useState(null);
  const [problem, warn] = useState("");
  const { propose, confirmation, busy, error } = useReview(
    refresh,
    doc.policy_version,
  );
  async function load() {
    try {
      set(
        (await allPages(client.listMembers, {})).filter(
          (m) => m.id !== session.person_id,
        ),
      );
    } catch (e) {
      warn(accessProblem(e));
    }
  }
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open && !people) load();
      }}
    >
      <summary>Share {doc.kind}</summary>
      {confirmation ||
        (people && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const fields = new FormData(e.currentTarget);
              propose({
                kind: "document.share",
                document_id: doc.id,
                document_version: doc.version,
                sequence,
                person_id: fields.get("person"),
                permission: fields.get("permission"),
              });
            }}
          >
            <fieldset className="stack" disabled={busy}>
              <Field label="Share with">
                <select name="person" required>
                  <option value="">Choose a member</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.display_name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={doc.kind==="sheet" ? "Sheet access":"Document access"}>
                <select name="permission">
                  <option value="view">View</option>
                  <option value="edit">Edit</option>
                  <option value="remove">Remove access</option>
                </select>
              </Field>
              <div>
                <Btn type="submit">Review {doc.kind} access</Btn>
              </div>
            </fieldset>
          </form>
        ))}
      {(error || problem) && <p role="alert">{error || problem}</p>}
    </details>
  );
}

function writingText(entries) {
  return entries.map(row=>row.kind==="block"?row.text:row.kind==="slide"?[row.title,row.body].join("\n"):
    row.runs.map(run=>run.insert).join("")).join("\n");
}
function historyValue(edit) {
  if(edit?.value?.operation==="writer.material"){
    const value=edit.value.material;
    return value?.title || value?.name || value?.kind || "Empty";
  }
  return edit?.value?.entries ? writingText(edit.value.entries) : edit?.value || "Empty";
}
function SheetHistory({ doc }) {
  const { client } = usePortalSession();
  const [data, show] = useState(null),
    [past, select] = useState(null),
    [problem, warn] = useState("");
  const { submit, notice, blocked } = useCommand(open);
  async function load() {
    warn("");
    try {
      const [saved, history] = await Promise.all([
        client.listRevisions(doc.id, {}),
        client.getValueHistory(doc.id, {}),
      ]);
      show({ saved: saved.rows, history: history.rows });
    } catch (e) {
      warn(accessProblem(e));
    }
  }
  async function view(id) {
    try {
      select(await client.getRevision(doc.id, id));
    } catch (e) {
      warn(accessProblem(e));
    }
  }
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open) load();
      }}
    >
      <summary>{doc.kind==="sheet" ? "Sheet history":"File history"}</summary>
      {data && (
        <div className="stack">
          <h3>Recent revisions</h3>
          <div className="row wrap">
            {data.saved.map((item) => (
              <Btn key={item.id} onClick={() => view(item.id)}>
                Revision {item.number} · {item.sequence} edits
              </Btn>
            ))}
          </div>
          {past && (
            <>
              <h3>Revision {past.number}</h3>
              {past.content.entries ? <pre>{writingText(past.content.entries)}</pre> : <div className="sheetGrid">
                <StructuredDocument
                  readOnly
                  row={displaySheet(past.content, [], () => {})}
                />
              </div>}
              {doc.can_share && (
                <Btn
                  disabled={blocked}
                  onClick={() =>
                    submit((opts) =>
                      client.copyDocument(
                        doc.id,
                        {
                          title: ("Copy of " + doc.title).slice(0, 120),
                          revision_id: past.id,
                          space_id: doc.space_id,
                        },
                        opts,
                      ),
                    )
                  }
                >
                  Restore as copy
                </Btn>
              )}
              {notice}
            </>
          )}
          <h3>Recent changes</h3>
          {data.history.map((event) => (
            <div key={event.id}>
              <strong>
                {event.sequence} · {event.operation}
              </strong>
              <p>
                {historyValue(event.prior)} →{" "}
                {historyValue(event.accepted)}
              </p>
              <small>
                {new Date(event.created_at).toLocaleString()} · {event.actor}
              </small>
            </div>
          ))}
        </div>
      )}
      {problem && <p role="alert">{problem}</p>}
    </details>
  );
}

export function sheetStatus(state) {
  if (state.conflict) return "Check pending changes";
  if (state.recovering) return "Checking device copy…";
  if (!state.live) {
    if (state.pending)
      return state.device?.stored
        ? "Offline · " + state.pending + " on this device · Not saved to NAS"
        : "Unsaved · Only in this tab";
    return state.lastSync
      ? "Offline · Last synced " + new Date(state.lastSync).toLocaleTimeString()
      : "Connecting…";
  }
  if (state.pending) return "Saving · " + state.pending + " pending";
  if (state.device?.writing) return "Finishing sync…";
  return (state.canEdit ? "Saved" : "View only") + " · " + state.sequence;
}

export function useOfflineEditor(state, screenKey, allowOffline) {
  const local =
    !!state.lastSync &&
    !state.denied &&
    !state.conflict &&
    ((state.canEdit && state.device?.available) ||
      (state.pending && state.device?.error));
  useEffect(() => {
    if (!local) return;
    allowOffline(screenKey);
    return () => allowOffline(null);
  }, [local, screenKey, allowOffline]);
}

export function SheetRecovery({ state, session, blocked, kind = "sheet" }) {
  const [removing, remove] = useState(null);
  if (!state.device) return null;
  return (
    <>
      {state.live && state.canEdit && state.device.available && (
        <small>Offline editing available</small>
      )}
      {state.device.error && <p role="alert">{state.device.error}</p>}
      {state.recoveryMessage && <p role="status">{state.recoveryMessage}</p>}
      {!state.live &&
        state.pending > 0 &&
        state.device.stored &&
        !state.device.durable && (
          <p role="alert">
            This browser may clear device storage. Keep this tab open until the
            NAS confirms.
          </p>
        )}
      {state.live &&
        state.canEdit &&
        !state.pending &&
        state.device.entries.length > 0 && (
          <section
            className="stack"
            aria-label={
              kind === "sheet" ? "Sheet recovery" : kind + " recovery"
            }
          >
            <strong>Unconfirmed edits on this device</strong>
            <p>
              Recovery checks access and retries the original edits. A pending
              value may replace a more recent change. Check the result after
              syncing.
            </p>
            {state.device.entries.map((entry, index) => (
              <fieldset key={entry.id} disabled={blocked} className="row wrap">
                <legend>Device copy {index + 1}</legend>
                {removing === entry.id ? (
                  <>
                    <Btn
                      onClick={() => {
                        session.current.discard(entry);
                        remove(null);
                      }}
                    >
                      Remove unsent copy
                    </Btn>
                    <Btn onClick={() => remove(null)}>Keep edits</Btn>
                  </>
                ) : (
                  <>
                    <Btn onClick={() => session.current.recover(entry)}>
                      Recover {kind} edits
                    </Btn>
                    <Btn onClick={() => remove(entry.id)}>
                      Discard {kind} edits
                    </Btn>
                  </>
                )}
              </fieldset>
            ))}
          </section>
        )}
    </>
  );
}

export function SheetEditor({
  doc: opened,
  checkpoint,
  refresh,
  screenKey,
  allowOffline,
  Header,
}) {
  const { client } = usePortalSession();
  const [state, set] = useState({
    content: checkpoint.content,
    sequence: checkpoint.sequence,
  });
  // Updating file metadata must not tear down the live room, local undo
  // stack, caret or unsent edits in the original writer.
  const [metadata, renamed] = useState(null);
  const doc = metadata?.id === opened.id ? {...opened,...metadata} : opened;
  const session = useRef();
  useOfflineEditor(state, screenKey, allowOffline);
  useEffect(() => {
    const editor = sheetSession(client, opened, checkpoint, set);
    session.current = editor;
    return () => editor.close();
  }, [client, opened, checkpoint]);
  const { submit, notice, blocked } = useCommand(refresh);
  useEffect(() => {
    const old = document.title;
    document.title = state.denied
      ? "Sheet unavailable"
      : (state.pending || (state.lastSync && !state.live)
          ? sheetStatus(state) + " · "
          : "") +
        doc.title +
        " · Sheets";
    return () => {
      document.title = old;
    };
  }, [doc.title, state]);
  if (state.denied) return <p role="alert">Sheet unavailable.</p>;
  const synced =
    state.live && !state.pending && !state.conflict && !state.recovering;
  const row = displaySheet(state.content, [], edit => session.current.change(edit));
  const controls = <>
      <SheetRecovery kind={doc.kind} session={session} state={state} blocked={blocked} />
      <Participants state={state} />
      {state.conflict && <p role="alert">{state.conflict}</p>}
      {state.leaving && (
        <section className="stack" role="alert" aria-label="Pending changes">
          <strong>
            {state.waiting
              ? "Waiting for all edits to save…"
              : state.pending
                ? "Stay until your changes are saved?"
                : "All edits are saved. Continue?"}
          </strong>
          <div className="row wrap">
            <Btn onClick={() => session.current.stay()}>Stay and edit</Btn>
            <Btn
              disabled={state.waiting || !!state.conflict}
              onClick={() => session.current.syncAndClose()}
            >
              Sync and close
            </Btn>
          </div>
        </section>
      )}
      <small>
        Opened revision {checkpoint.number} · {checkpoint.sequence} edits
      </small>
      {synced && <RevisionExport doc={doc} checkpoint={checkpoint} />}
      {state.live && state.canEdit && (
        <>
          <div>
            <Btn
              className="primary"
              disabled={!synced || blocked}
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
          </div>
          <details>
            <summary>Rename {doc.kind}</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const title = e.currentTarget.elements.title.value;
                submit((opts) =>
                  client.editDocumentInfo(
                    doc.id,
                    { title, base_version: doc.version },
                    opts,
                  ),
                );
              }}
            >
              <fieldset disabled={!synced || blocked} className="stack">
                <Field label={"New "+doc.kind+" name"}>
                  <input
                    name="title"
                    maxLength={120}
                    required
                    key={doc.version} defaultValue={doc.title}
                  />
                </Field>
                <div>
                  <Btn type="submit">Save name</Btn>
                </div>
              </fieldset>
            </form>
          </details>
          {notice}
        </>
      )}
      {doc.can_share && synced && (
        <SheetSharing doc={doc} sequence={state.sequence} refresh={refresh} />
      )}
      {state.live && doc.kind==="sheet" && (
        <Publication
          doc={doc}
          checkpoint={checkpoint}
          sequence={state.sequence}
          synced={synced}
          refresh={refresh}
        />
      )}
      {state.live && <SheetHistory doc={doc} />}

  </>;
  if (Header && doc.kind!=="sheet") return <NativeWriting Header={Header} doc={doc} onRename={renamed} status={sheetStatus(state)}
    session={session} state={state}>{controls}</NativeWriting>;
  if (Header) return <NativeWorkspace Header={Header} doc={doc} state={state}
    status={sheetStatus(state)} binding={{
      mode:"sheets", grid:row, locked:!state.canEdit || blocked,
      // Other Studio panes never write into a standalone sheet's history.
      view:true, focus:field => focusCell(session,state.content,field),
    }}>{controls}</NativeWorkspace>;
  return (
    <>
      <>
      {state.live && (
        <>
          <a href="#/Sheets">All sheets</a>
          {doc.group_id ? (
            <a href={"#/Groups/" + doc.group_id}>Back to group</a>
          ) : (
            doc.project_id && (
              <a href={"#/Projects/" + doc.project_id}>Back to project</a>
            )
          )}
        </>
      )}
      <div className="connectedHead">
        <h1>{doc.title}</h1>
        <span role="status">{sheetStatus(state)}</span>
      </div>
      </>
      <div
        className="sheetGrid"
        onFocus={(e) => focusCell(session, state.content, e.target)}
      >
        <StructuredDocument row={row} readOnly={!state.canEdit || blocked} />
      </div>
      {controls}
    </>
  );
}
