import { useState } from "react";
import { ConfirmChange } from "../access-review";
import { Field, Btn } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { allPages } from "./client.mjs";

function Review({ project, admin, restore = false, refresh }) {
  const { client } = usePortalSession();
  const [review, show] = useState(null),
    [busy, wait] = useState(false),
    [error, warn] = useState("");
  const [places, load] = useState(null);
  async function request(fn) {
    if (busy) return;
    wait(true);
    warn("");
    try {
      await fn();
    } catch (e) {
      warn(accessProblem(e));
    } finally {
      wait(false);
    }
  }
  function propose(kind, fields = {}) {
    request(async () =>
      show({
        kind,
        plan: await client.previewProject({
          kind,
          project_id: project.id,
          base_version: project.version,
          ...fields,
        }),
      }),
    );
  }
  if (review)
    return (
      <ConfirmChange
        review={review.plan}
        action={"Confirm " + review.kind}
        back={() => show(null)}
        confirm={(body, opts) =>
          client.confirmProject(review.plan.review_id, body, opts)
        }
        complete={() => {
          show(null);
          if (restore || review.kind === "move")
            location.hash = "#/Projects/" + project.id;
          else location.hash = "#/Projects";
          refresh();
        }}
      />
    );
  return (
    <fieldset className="stack" disabled={busy}>
      {error && <p role="alert">{error}</p>}
      {!restore && (!project.archived || project.archive_root) && (
        <Btn
          onClick={() => propose(project.archived ? "unarchive" : "archive")}
        >
          {project.archived ? "Return to active projects" : "Archive project"}
        </Btn>
      )}
      {admin && (
        <>
          {!places ? (
            <Btn
              onClick={() =>
                request(async () =>
                  load(
                    await allPages(client.listProjects, { purpose: "create" }),
                  ),
                )
              }
            >
              {restore ? "Restore " + project.name : "Move or rename"}
            </Btn>
          ) : (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                const values = new FormData(e.currentTarget);
                propose(restore ? "restore" : "move", {
                  name: values.get("name"),
                  parent_id: values.get("parent") || null,
                });
              }}
            >
              <Field label="Resolved project name">
                <input
                  name="name"
                  defaultValue={project.name}
                  required
                  maxLength={120}
                />
              </Field>
              <Field label="Restore or move inside">
                <select name="parent" defaultValue={project.parent_id || ""}>
                  {places
                    .filter((p) => p.id !== project.id)
                    .map((p) => (
                      <option key={p.id || "root"} value={p.id || ""}>
                        {p.path}
                      </option>
                    ))}
                </select>
              </Field>
              <button type="submit">
                {restore ? "Review restore" : "Review move"}
              </button>
            </form>
          )}
          {!restore && (
            <details>
              <summary>Move project to Trash</summary>
              <p>
                This hides the whole branch until an Admin restores it. Type{" "}
                {project.name} to continue.
              </p>
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  propose("recycle", {
                    confirm_name: new FormData(e.currentTarget).get("confirm"),
                  });
                }}
              >
                <Field label="Confirm project name">
                  <input
                    autoComplete="off"
                    name="confirm"
                    required
                    maxLength={120}
                  />
                </Field>
                <button type="submit">Review removal</button>
              </form>
            </details>
          )}
        </>
      )}
    </fieldset>
  );
}

export function BranchActions({ project, manage, admin, refresh }) {
  return (
    <>
      {project.archived && <p>Archived project</p>}
      {manage && (
        <details>
          <summary>Project lifecycle</summary>
          <Review project={project} admin={admin} refresh={refresh} />
        </details>
      )}
    </>
  );
}

export function Recovery({ admin, refresh }) {
  const { client } = usePortalSession();
  const [items, show] = useState(null),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  async function list(trash) {
    wait(true);
    show(null);
    warn("");
    try {
      const rows = trash
        ? await allPages(client.listRecycledProjects, {})
        : await allPages(client.listProjects, { scope: "archived" });
      show({ rows, trash });
    } catch (e) {
      warn(accessProblem(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <div className="row wrap">
        <Btn disabled={busy} onClick={() => list(false)}>
          Archived projects
        </Btn>
        {admin && (
          <Btn disabled={busy} onClick={() => list(true)}>
            Project Trash
          </Btn>
        )}
        {items && <Btn onClick={() => show(null)}>Close list</Btn>}
      </div>
      {error && <p role="alert">{error}</p>}
      {items && (
        <section>
          <h2>{items.trash ? "Recycled projects" : "Archived projects"}</h2>
          {!items.rows.length && <p>Nothing here.</p>}
          {items.rows.map((row) =>
            items.trash ? (
              <div key={row.id}>
                <strong>{row.name}</strong>
                <Review admin={admin} project={row} restore refresh={refresh} />
              </div>
            ) : (
              <a key={row.id} href={"#/Projects/" + row.id}>
                {row.path}
              </a>
            ),
          )}
        </section>
      )}
    </>
  );
}
