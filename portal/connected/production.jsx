import { useState, useEffect } from "react";
import { Btn, Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { allPages } from "./client.mjs";
import { useCommand } from "./tasks";

export function Progress({ project, people }) {
  const { client } = usePortalSession();
  const [view, group] = useState("progress");
  const [person, filter] = useState("");
  const [summary, show] = useState(null);
  const [error, warn] = useState("");
  useEffect(() => {
    const ac = new AbortController();
    client
      .getProduction(
        project.space_id,
        { view, person_id: person || null },
        { signal: ac.signal },
      )
      .then((result) => {
        if (!ac.signal.aborted) {
          show(result);
          warn("");
        }
      })
      .catch((e) => {
        if (!ac.signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [view, client, project.space_id, person]);
  return (
    <section className="stack">
      <h2>Production progress</h2>
      <div className="fields">
        <Field label="Group by">
          <select
            value={view}
            onChange={(e) => {
              show(null);
              group(e.target.value);
            }}
          >
            <option value="progress">Project</option>
            <option value="breakdown">Work type</option>
            <option value="member">Member</option>
            <option value="episode">Episode</option>
            <option value="shot">Shot</option>
          </select>
        </Field>
        <Field label="Contributor">
          <select
            value={person}
            onChange={(e) => {
              show(null);
              filter(e.target.value);
            }}
          >
            <option value="">Everyone</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.display_name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        summary && (
          <div className="connectedList">
            {[summary.total, ...summary.groups].map((row, i) => (
              <article key={i} className="stack">
                <strong>
                  {row.label} · {row.progress}%
                </strong>
                <progress
                  max="100"
                  value={row.progress}
                  aria-label={row.label}
                />
                <span>
                  {row.completed} of {row.count} complete · {row.delivered}{" "}
                  approved · {row.footage} seconds delivered
                </span>
              </article>
            ))}
          </div>
        )
      )}
      <p>
        Totals count tasks without subtasks. Each contributor’s group includes
        their shared work.
      </p>
    </section>
  );
}

export function Credits({ project, tasks, people }) {
  const { client } = usePortalSession();
  const [task, select] = useState("");
  const [sheet, load] = useState(null);
  const [rows, set] = useState([]);
  const [error, warn] = useState("");
  const [review, confirm] = useState(false);
  function show(result) {
    load(result);
    set(result.credits);
    confirm(false);
  }
  const { submit, blocked, notice } = useCommand(async (result) => {
    if (result.credits) show(result);
    else
      try {
        show(await client.listCredits(project.id, { task_id: task || null }));
      } catch (e) {
        warn(accessProblem(e));
      }
  });
  useEffect(() => {
    const ac = new AbortController();
    client
      .listCredits(project.id, { task_id: task || null }, { signal: ac.signal })
      .then((data) => {
        if (!ac.signal.aborted) {
          show(data);
          warn("");
        }
      })
      .catch((e) => {
        if (!ac.signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client, project.id, task]);
  function add(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const person_id = form.get("person");
    set([
      ...rows,
      {
        person_id,
        label: people.find((p) => p.id === person_id).display_name,
        role_name: form.get("role").trim(),
      },
    ]);
    e.currentTarget.reset();
  }
  const changed =
    sheet && JSON.stringify(rows) !== JSON.stringify(sheet.credits);
  function save() {
    const body = {
      task_id: task || null,
      task_version: tasks.find((t) => t.id === task)?.version || null,
      base_version: sheet.version,
      credits: rows.map(({ person_id, role_name }) => ({
        person_id,
        role_name,
      })),
    };
    submit((o) => client.saveCredits(project.id, body, o));
  }
  return (
    <section className="stack">
      <h2>Credits</h2>
      <Field label="Credit subject">
        <select
          value={task}
          disabled={!!changed || blocked}
          onChange={(e) => {
            load(null);
            set([]);
            select(e.target.value);
          }}
        >
          <option value="">Entire project</option>
          {tasks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </select>
      </Field>
      {error && <p role="alert">{error}</p>}
      {notice}
      {sheet && (
        <fieldset className="stack" disabled={blocked}>
          <p>Credits · v{sheet.version}</p>
          {rows.map((r, i) => (
            <div key={i} className="row wrap">
              <span>
                {r.label} · {r.role_name}
              </span>
              {project.can_create_child && !review && (
                <>
                  <Btn
                    disabled={!i}
                    onClick={() => {
                      const a = [...rows];
                      a.splice(i, 1);
                      a.splice(i - 1, 0, r);
                      set(a);
                    }}
                  >
                    Move up
                  </Btn>
                  <Btn onClick={() => set(rows.filter((x) => x !== r))}>
                    Remove credit
                  </Btn>
                </>
              )}
            </div>
          ))}
          {project.can_create_child &&
            (review ? (
              <>
                <strong>
                  Replace these credits with the {rows.length} entries above?
                </strong>
                <Btn onClick={save}>Save credits</Btn>
                <Btn onClick={() => confirm(false)}>Back to credits</Btn>
              </>
            ) : (
              <>
                <form className="stack" onSubmit={add}>
                  <Field label="Credit person">
                    <select name="person" required>
                      <option value="">Choose a contributor</option>
                      {people.map((p) => (
                        <option value={p.id} key={p.id}>
                          {p.display_name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Credited role">
                    <input name="role" maxLength={120} required />
                  </Field>
                  <button className="btn" disabled={rows.length >= 200}>
                    Add credit
                  </button>
                </form>
                {changed && (
                  <>
                    <Btn onClick={() => confirm(true)}>Review credits</Btn>
                    <Btn onClick={() => show(sheet)}>Discard changes</Btn>
                  </>
                )}
              </>
            ))}
        </fieldset>
      )}
    </section>
  );
}

const labels = {
  gallery: "Gallery",
  behind_the_scenes: "Behind the scenes",
  player: "Player",
};
export function Gallery({ project, files, gallery, refresh }) {
  const { client } = usePortalSession();
  const { submit, blocked, notice } = useCommand(refresh);
  const [item, choose] = useState(null);
  const [file, select] = useState("");
  const [versions, load] = useState([]);
  const [error, warn] = useState("");
  const cover = gallery.find((g) => g.cover);
  useEffect(() => {
    if (!file) return;
    const ac = new AbortController();
    allPages((q, o) => client.listFileVersions(file, q, o), {}, ac.signal)
      .then((data) => {
        if (!ac.signal.aborted) {
          load(data);
          warn("");
        }
      })
      .catch((e) => {
        if (!ac.signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client, file]);
  function save(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const fields = {
      caption: f.get("caption"),
      category: f.get("category"),
      position: Number(f.get("position")),
      cover: f.has("cover"),
    };
    if (fields.cover && cover && !item?.cover) {
      fields.previous_cover = cover.id;
      fields.previous_version = cover.version;
    }
    if (item)
      submit((o) =>
        client.editGalleryItem(
          project.id,
          item.id,
          { ...fields, base_version: item.version },
          o,
        ),
      );
    else
      submit((o) =>
        client.addGalleryItem(
          project.id,
          { ...fields, file_id: file, version_id: f.get("version") },
          o,
        ),
      );
  }
  return (
    <section className="stack">
      <h2>Project gallery</h2>
      {!gallery.length && <p>No pinned files.</p>}
      {gallery.map((g) => (
        <article key={g.id} className="stack">
          <strong>
            {labels[g.category]}
            {g.cover ? " · Project cover" : ""}
          </strong>
          <p>{g.caption}</p>
          <a
            download
            href={
              "/api/v1/files/" +
              g.file_id +
              "/versions/" +
              g.version_id +
              "/content"
            }
          >
            Download {g.file_name} · version {g.number}
          </a>
          {project.can_create_child && (
            <Btn disabled={blocked} onClick={() => choose(g)}>
              Edit gallery entry
            </Btn>
          )}
        </article>
      ))}
      {project.can_create_child && (files.length > 0 || item) && (
        <form className="stack" onSubmit={save} key={item?.id || "new"}>
          <fieldset className="stack" disabled={blocked}>
            {item ? (
              <strong>
                {item.file_name} · version {item.number}
              </strong>
            ) : (
              <>
                <Field label="Gallery file">
                  <select
                    value={file}
                    onChange={(e) => {
                      load([]);
                      select(e.target.value);
                    }}
                    required
                  >
                    <option value="">Select a file</option>
                    {files.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Pin version">
                  <select name="version" required>
                    <option value="">Choose a revision</option>
                    {versions.map((v) => (
                      <option key={v.id} value={v.id}>
                        Version {v.number}
                      </option>
                    ))}
                  </select>
                </Field>
              </>
            )}
            <Field label="Category">
              <select name="category" defaultValue={item?.category}>
                {Object.entries(labels).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Caption">
              <input
                name="caption"
                maxLength={1000}
                defaultValue={item?.caption || ""}
              />
            </Field>
            <Field label="Display order">
              <input
                type="number"
                name="position"
                required
                min={0}
                max={1000000}
                defaultValue={item?.position ?? gallery.length}
              />
            </Field>
            <label>
              <input
                name="cover"
                type="checkbox"
                defaultChecked={!!item?.cover}
              />{" "}
              Project cover{" "}
              {cover && !item?.cover
                ? "(replaces " + cover.file_name + " v" + cover.number + ")"
                : ""}
            </label>
            <button className="btn">
              {item ? "Save gallery entry" : "Add to gallery"}
            </button>
            {item && <Btn onClick={() => choose(null)}>Cancel</Btn>}
          </fieldset>
        </form>
      )}
      {notice}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export function Production(props) {
  return (
    <>
      <a href={"#/Projects/" + props.project.id}>Return to project</a>
      <h1>{props.project.name} · Production</h1>
      <Progress {...props} />
      <Gallery {...props} />
      <Credits {...props} />
    </>
  );
}
