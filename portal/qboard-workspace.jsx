// @ts-check
import { ProjectLocation } from "./project-navigation";
import { useState } from "react";
import { use, Btn, Select, Field, id, dates, time, manager } from "./shared";
import { download } from "./desk-data.mjs";
import {
  reviewPackage,
  projectPackage,
  personalPackage,
  previousPackage,
} from "./qboard-exchange.mjs";

export function WorkspaceData() {
  const { d, desk, show, say } = use();
  const projects = d.projects.filter(
    (p) => manager || p.managers?.includes(id),
  );
  const [project, choose] = useState(projects[0]?.id || "");
  const [review, set] = useState(null),
    [error, warn] = useState(""),
    [reading, wait] = useState(false);
  const busy = reading || desk.pending;
  const [earlier] = useState(() => {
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
      const result = reviewPackage(d, desk.local, input, project);
      set({
        ...result,
        source: input,
        personal: input.format === "qboard-personal-1",
      });
    } catch (err) {
      warn(
        err instanceof SyntaxError || err instanceof TypeError
          ? "Cannot read this QBoard export. Check the file format."
          : err.message,
      );
    } finally {
      wait(false);
    }
  }
  async function restore() {
    try {
      const latest = reviewPackage(d, desk.local, review.source, project);
      if (JSON.stringify(latest.changes) !== JSON.stringify(review.changes)) {
        set({ ...review, ...latest });
        return warn("Some records changed. Review the updated list.");
      }
      if (await desk.batch(latest.changes, "workspace import")) {
        show(null);
        say("Imported " + latest.changes.length + " records");
      }
    } catch (err) {
      warn(err.message);
    }
  }
  function write(personal) {
    try {
      const result = personal
        ? personalPackage(d, desk.local)
        : projectPackage(d, desk.local, project);
      download(
        JSON.stringify(result, null, 2),
        personal ? "qboard-personal.json" : "qboard-plans-" + project + ".json",
        "application/json",
      );
    } catch (err) {
      warn(err.message);
    }
  }
  return (
    <fieldset className="stack qbTransfer" disabled={busy}>
      <p>
        {d.deployed
          ? "QBoard changes stay in this browser under your account."
          : "Project changes are shared by eligible preview accounts in this browser."}{" "}
        Clearing site data removes them.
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
          </small>
          <div>
            <Btn onClick={() => write(false)}>Download project plans</Btn>
          </div>
        </section>
      )}
      <section className="stack">
        <h3>Import and review</h3>
        {earlier && (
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
          {projects.length ? ", a project plan or a QBoard task list" : ""}.
          Existing records are kept. Review the destination before importing.
        </p>
        <input
          type="file"
          aria-label="QBoard JSON file"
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
        <summary>Undo history · {desk.history.length}</summary>
        <p>
          Restore a previous edit you made. Portal writes and review decisions
          are excluded.
        </p>
        {desk.history.map((h) => (
          <div className="deskLine" key={h.token}>
            <span>
              {h.label}
              <small>
                {dates(h.at)} · {time(h.at)}
              </small>
            </span>
            <Btn onClick={() => desk.reverse(h.token)}>Undo</Btn>
          </div>
        ))}
      </details>
    </fieldset>
  );
}
