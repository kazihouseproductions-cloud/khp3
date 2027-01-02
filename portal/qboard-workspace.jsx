// @ts-check
import { ProjectLocation } from "./project-navigation";
import { useEffect, useRef, useState } from "react";
import { use, Btn, Select, Field, id, dates, time, manager } from "./shared";
import { download } from "./desk-data.mjs";
import {
  reviewPackage,
  projectPackage,
  personalPackage,
  previousPackage,
} from "./qboard-exchange.mjs";

export function WorkspaceData() {
  const { d, desk, show, say, remote, refresh } = use();
  const active=useRef(), attempts=useRef(new Map());
  const [boardLog,display]=useState([]);
  const [historyError,report]=useState("");
  const history = process.env.KHP_AUTH ? boardLog
    .filter(row=>row.undo_label || row.redo_label)
    .map(row=>({token:row.id,version:row.version,label:row.title,at:Date.parse(row.changed_at),
      undo:row.undo_label,redo:row.redo_label})).sort((a,b)=>b.at-a.at) : desk.history;
  async function reverse(row,action) {
    if (!process.env.KHP_AUTH) return desk.reverse(row.token);
    const signal=active.current.signal;
    wait(true);
    report("");
    try {
      const updated=await remote.reverseBoard(row.token,row.version,action,signal);
      if(!signal.aborted)display(current=>current.map(r=>r.id===updated.id?updated:r));
    } catch(err) {
      if(!signal.aborted) report(remote.problem(err));
    } finally {
      if(!signal.aborted) wait(false);
    }
  }
  useEffect(()=>{
    const controller=new AbortController();
    active.current=controller;
    if(process.env.KHP_AUTH)remote.boardEdits(controller.signal).then(rows=>{
      if(!controller.signal.aborted) display(rows);
    }).catch(err=>{ if(!controller.signal.aborted) report(remote.problem(err)); });
    return ()=>controller.abort();
  },[]);
  const projects = d.projects.filter(
    (p) => manager || p.managers?.includes(id),
  );
  const [project, choose] = useState(projects[0]?.id || "");
  const [review, set] = useState(null),
    [error, warn] = useState(""),
    [reading, wait] = useState(false);
  const busy = reading || desk.pending;
  const [earlier] = useState(() => {
    if(process.env.KHP_AUTH)return null;
    try {
      return JSON.parse(sessionStorage.getItem("khp/desk/1/" + id) || "null");
    } catch {
      return null;
    }
  });
  function recover(destination) {
    warn("");
    set(null);
    try {
      const source = previousPackage(d, earlier, destination);
      set({
        ...reviewPackage(d, desk.local, source, destination),
        source,
        personal: !destination,
      });
    } catch {
      warn("Could not read the data from this tab.");
    }
  }
  async function load(file) {
    warn("");
    set(null);
    if (!file) return;
    wait(true);
    try {
      if (file.size > 8 * 1024 * 1024)
        throw Error("Choose a JSON file smaller than 8 MiB.");
      const input = JSON.parse(await file.text());
      const result = process.env.KHP_AUTH?
        await remote.reviewTransfer(d,input,project,active.current.signal):
        reviewPackage(d, desk.local, input, project);
      set({
        ...result,
        source: input,
        personal: input.format === "qboard-personal-1",
      });
    } catch (err) {
      warn(
        err instanceof SyntaxError || err instanceof TypeError
          ? "Cannot read this workspace export. Check the file format."
          : err.message,
      );
    } finally {
      wait(false);
    }
  }
  async function restore() {
    try {
      wait(true);
      warn("");
      const latest = process.env.KHP_AUTH?
        await remote.reviewTransfer(d,review.source,project,active.current.signal):
        reviewPackage(d, desk.local, review.source, project);
      if (JSON.stringify([latest.changes,latest.versions]) !== JSON.stringify([review.changes,review.versions])) {
        set({ ...review, ...latest });
        return warn("Some records changed. Review the updated list.");
      }
      if(process.env.KHP_AUTH){
        await remote.restoreTransfer(latest,attempts.current,active.current.signal);
        refresh();
        show(null);
        say("Imported " + latest.changes.length + (latest.changes.length===1?" record":" records"));
        return;
      }
      if (await desk.batch(latest.changes, "workspace import")) {
        show(null);
        say("Imported " + latest.changes.length + " records");
      }
    } catch (err) {
      warn(err.message);
    } finally {
      wait(false);
    }
  }
  async function write(personal) {
    try {
      wait(true);
      warn("");
      const result = process.env.KHP_AUTH ? await remote.backup(d,personal?"":project,active.current.signal): personal
        ? personalPackage(d, desk.local)
        : projectPackage(d, desk.local, project);
      download(
        JSON.stringify(result, null, 2),
        personal ? "portal-personal.json" : "portal-plans-" + project + ".json",
        "application/json",
      );
    } catch (err) {
      warn(err.message);
    } finally {
      wait(false);
    }
  }
  return (
    <fieldset className="stack qbTransfer" disabled={busy}>
      <p>
        {process.env.KHP_AUTH ? "Back up your workspace or review a file before importing it into Portal." : <>{d.deployed
          ? "Workspace changes stay in this browser under your account."
          : "Project changes are shared by eligible preview accounts in this browser."}{" "}
        Clearing site data removes them.</>}
      </p>
      <section className="stack">
        <h3>Personal backup</h3>
        <small>
          Boards, calendars, saved messages, favorites and project alerts. Keep
          this file private.
        </small>
        <div>
          <Btn onClick={() => write(true)}>Download personal backup</Btn>
        </div>
      </section>
      {projects.length > 0 && (
        <section className="stack">
          <h3>Production plans</h3>
          <Field label="Transfer project">
            <Select
              label="Transfer project"
              options={projects.map((p) => [p.id, p.path])}
              value={project}
              onChange={(value) => {
                choose(value);
                set(null);
                warn("");
              }}
            />
          </Field>
          <small>
            Includes contributors, stages, estimates, planned costs and credits.
            Excludes approvals, rates, grants, messages and uploaded files.
            {process.env.KHP_AUTH && " Imports keep existing plans. History and credits remain in the export only. Unmatched rows become private drafts. Review costs on assigned tasks."}
          </small>
          <div>
            <Btn onClick={() => write(false)}>Download project plans</Btn>
          </div>
        </section>
      )}
      <section className="stack">
        <h3>Import and review</h3>
        {!process.env.KHP_AUTH && earlier && (
          <div className="stack">
            <p>
              Earlier edits are available in this tab. Review before saving.
              Imported project plans will be visible to project participants.
            </p>
            <div className="row wrap">
              <Btn onClick={() => recover("")}>
                Review earlier personal data
              </Btn>
              {project && earlier.plans && (
                <Btn onClick={() => recover(project)}>
                  Review earlier project plans
                </Btn>
              )}
            </div>
          </div>
        )}
        <p>
          Choose your personal backup
          {projects.length ? ", a project plan or a task list" : ""}.
          Existing records are kept. Review the destination before importing.
        </p>
        <input
          type="file"
          aria-label="Workspace JSON file"
          accept=".json,application/json"
          onChange={(e) => {
            load(e.target.files[0]);
            e.target.value = "";
          }}
        />
        {reading && <progress aria-label="Reading backup" />}
        {error && <p role="alert">{error}</p>}
        {review && (
          <div className="stack qbInset">
            <strong>
              {review.personal ? (
                "My workspace"
              ) : (
                <ProjectLocation project={project} />
              )}
            </strong>
            <small>
              {review.changes.length} new · {review.skipped.length} skipped
            </small>
            <ul className="qbPreview">
              {[...review.labels, ...review.skipped]
                .slice(0, 100)
                .map((title, i) => (
                  <li key={i}>{title}</li>
                ))}
            </ul>
            {review.labels.length + review.skipped.length > 100 && (
              <small>Showing the first 100 rows.</small>
            )}
            <button
              type="button"
              className="btn primary"
              disabled={!review.changes.length}
              onClick={restore}
            >
              Import {review.changes.length}{" "}
              {review.changes.length === 1 ? "record" : "records"}
            </button>
          </div>
        )}
      </section>
      <details>
        <summary>Undo history · {history.length}</summary>
        {historyError && <p role="alert">{historyError}</p>}
        {process.env.KHP_AUTH ? <p>Review the most recent change on each of your personal boards.</p> : <p>
          Restore a previous edit you made. Portal writes and review decisions
          are excluded.
        </p>}
        {history.map((h) => (
          <div className="deskLine" key={h.token}>
            <span>
              {h.label}
              <small>
                {dates(h.at)} · {time(h.at)}
              </small>
            </span>
            {(!process.env.KHP_AUTH || h.undo) && <Btn onClick={() => reverse(h,"undo")}>
              {process.env.KHP_AUTH ? "Undo "+h.undo : "Undo"}
            </Btn>}
            {process.env.KHP_AUTH && h.redo && <Btn onClick={() => reverse(h,"redo")}>Redo {h.redo}</Btn>}
          </div>
        ))}
      </details>
    </fieldset>
  );
}
