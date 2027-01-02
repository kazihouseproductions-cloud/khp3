import { useEffect, useState } from "react";
import "./style.css";
import "./appearance.css";
import { Btn, Field } from "./form-controls";
import { ConfirmChange } from "./access-review";
import { ProjectCreateForm } from "./project-create-form";
import {
  PortalSessionGate,
  accessProblem,
  usePortalSession,
} from "./session-ui";
import "./spaces.css";
import "./workspace.css";

export { AccountSecurity, usePortalSession } from "./session-ui";
export { NewAccount, AccountRecovery, ConfirmChange } from "./access-review";

// Production composition point. A generated client and the connected workspace
// are mandatory. No sample profile, legacy fetch or browser store fallback.
export function PortalEntry({ client, workspace }) {
  return (
    <PortalSessionGate client={client}>
      <AuthorizedWorkspace workspace={workspace} />
    </PortalSessionGate>
  );
}

function AuthorizedWorkspace({ workspace: Workspace }) {
  const { client, recheck, signOut, session } = usePortalSession();
  const [viewer, show] = useState(null);
  const [error, warn] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    client
      .bootstrap({ signal })
      .then((data) => {
        if (signal.aborted) return;
        if (data.viewer.id !== session.person_id) {
          warn("Your account changed. Check your sign-in again.");
          return;
        }
        show(data);
      })
      .catch((problem) => {
        if (signal.aborted) return;
        if (problem.status === 401) recheck();
        else
          warn(
            "Couldn’t open your workspace. Check your connection or access.",
          );
      });
    return () => controller.abort();
  }, [client, session.person_id]);
  if (error)
    return (
      <main className="accountGate sessionGate">
        <section className="panel box stack">
          <p role="alert">{error}</p>
          <Btn onClick={recheck}>Try again</Btn>
          <Btn onClick={signOut}>Sign out</Btn>
        </section>
      </main>
    );
  if (!viewer)
    return (
      <p role="status" className="loading">
        Opening your workspace…
      </p>
    );
  return <Workspace bootstrap={viewer} />;
}

// These lists are permission-filtered, compact choice projections. Never show a
// first page as a complete set of destinations or authorized recipients.
async function choices(read, query, signal) {
  let cursor;
  const rows = [];
  do {
    signal.throwIfAborted();
    const page = await read({ ...query, cursor, limit: 100 }, { signal });
    rows.push(...page.rows);
    cursor = page.next_cursor;
  } while (cursor);
  return rows;
}

export function CreateProject({ initialParent = "", onCreated }) {
  const { client, recheck } = usePortalSession();
  const [parent, select] = useState(initialParent);
  const [locations, store] = useState(null);
  const [people, offer] = useState(null);
  const [assigning, beginAssignment] = useState(false);
  const [checkingLocations, checking] = useState(false);
  const [review, preview] = useState(null);
  const [busy, working] = useState(false);
  const [error, warn] = useState("");
  const [revision, refresh] = useState(0);
  const location = locations?.find((row) => (row.id ?? "") === parent);
  const canAssign =
    location?.can_assign_people || location?.can_assign_departments;
  useEffect(() => {
    const request = new AbortController();
    const { signal } = request;
    choices(client.listProjects.bind(client), { purpose: "create" }, signal)
      .then((rows) => {
        if (!signal.aborted) {
          store(rows);
          checking(false);
        }
      })
      .catch((err) => {
        if (signal.aborted) return;
        if (err.status === 401) recheck();
        else warn("Couldn’t load project locations.");
      });
    return () => request.abort();
  }, [client, revision]);

  useEffect(() => {
    if (!assigning || !location || checkingLocations) return;
    const request = new AbortController();
    const { signal } = request;
    const query = { purpose: "project_create", parent_id: parent || undefined };
    offer(null);
    Promise.all([
      location.can_assign_people
        ? choices(client.listMembers.bind(client), query, signal)
        : [],
      location.can_assign_departments
        ? choices(client.listDivisions.bind(client), query, signal)
        : [],
    ])
      .then(([members, teams]) => {
        if (signal.aborted) return;
        offer([
          ...members.map((p) => ["user:" + p.id, p.display_name, p.title]),
          ...teams.map((t) => ["team:" + t.id, t.name, "Department"]),
        ]);
      })
      .catch((err) => {
        if (signal.aborted) return;
        if (err.status === 401) recheck();
        else warn("Couldn’t load assignment options.");
      });
    return () => request.abort();
  }, [client, location, parent, assigning, checkingLocations]);

  function reload() {
    warn("");
    preview(null);
    offer(null);
    checking(true);
    refresh((n) => n + 1);
  }
  async function save(fields) {
    if (busy || !location) return;
    working(true);
    warn("");
    try {
      const plan = await client.previewProject({
        kind: "create",
        base_version: location.base_version,
        ...fields,
      });
      preview(plan);
    } catch (err) {
      if (err.status === 401) return recheck();
      warn(
        err.code === "sibling_name_taken"
          ? "This name already exists here."
          : accessProblem(err),
      );
    } finally {
      working(false);
    }
  }
  if (locations?.length === 0)
    return <p role="status">No available project locations.</p>;
  return (
    <>
      {error && !review && (
        <div className="row wrap">
          <p role="alert">{error}</p>
          <Btn onClick={reload}>Refresh options</Btn>
        </div>
      )}
      {(!locations || checkingLocations) && !error && (
        <p role="status">Loading project locations…</p>
      )}
      {locations && (
        <div hidden={!!review}>
          <ProjectCreateForm
            initialParent={initialParent}
            root={locations.some((row) => row.id === null)}
            parents={locations
              .filter((row) => row.id)
              .map((row) => [row.id, row.path])}
            onParent={(id) => {
              offer(null);
              warn("");
              select(id);
            }}
            choices={people || []}
            departments={location?.can_assign_departments}
            loadChoices={canAssign ? () => beginAssignment(true) : undefined}
            loading={assigning && !!location && !people && !error}
            blocked={checkingLocations}
            busy={busy}
            onCreate={save}
          />
        </div>
      )}
      {review && (
        <ConfirmChange
          review={review}
          back={reload}
          action="Confirm project"
          confirm={(body, options) =>
            client.confirmProject(review.review_id, body, options)
          }
          complete={(result) => onCreated(result.project_id)}
        />
      )}
    </>
  );
}

// Production → Episodes, after a manager has configured the project as a series.
// Generate the full reviewed branch at once. Never loop over individual creates.
export function GenerateSeries({ project, onCreated }) {
  const { client, recheck } = usePortalSession();
  const [seasons, setSeasons] = useState("1");
  const [episodes, setEpisodes] = useState("1");
  const [review, preview] = useState(null);
  const [busy, working] = useState(false);
  const [error, warn] = useState("");
  const count = Number(seasons) * (1 + Number(episodes));
  if (!project.can_generate_series || project.structure !== "Series")
    return null;
  async function save(event) {
    event.preventDefault();
    if (busy || count > 250) return;
    working(true);
    warn("");
    try {
      preview(
        await client.previewProject({
          kind: "generate_series",
          project_id: project.id,
          base_version: project.version,
          seasons: Number(seasons),
          episodes_per_season: Number(episodes),
        }),
      );
    } catch (problem) {
      if (problem.status === 401) return recheck();
      warn(accessProblem(problem));
    } finally {
      working(false);
    }
  }
  if (review)
    return (
      <ConfirmChange
        review={review}
        back={() => preview(null)}
        action="Generate seasons"
        confirm={(body, options) =>
          client.confirmProject(review.review_id, body, options)
        }
        complete={() => onCreated(project.id)}
      />
    );
  return (
    <form className="stack securityView" onSubmit={save}>
      <h2>Generate seasons for {project.name}</h2>
      <fieldset className="stack" disabled={busy}>
        <div className="fields">
          <Field label="Seasons">
            <input
              type="number"
              min={1}
              max={50}
              required
              value={seasons}
              onChange={(e) => setSeasons(e.target.value)}
            />
          </Field>
          <Field label="Episodes per season">
            <input
              type="number"
              min={0}
              max={100}
              required
              value={episodes}
              onChange={(e) => setEpisodes(e.target.value)}
            />
          </Field>
        </div>
        <small role="status">{count} new projects · Up to 250 per batch</small>
        {error && <p role="alert">{error}</p>}
        <button className="btn primary" disabled={count > 250}>
          {busy ? "Checking…" : "Review structure"}
        </button>
      </fieldset>
    </form>
  );
}
