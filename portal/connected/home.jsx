import { useState } from "react";
import { Btn, Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { useCommand } from "./tasks";

function Links({ items }) {
  if (!items.length) return <p>Nothing to show.</p>;
  return (
    <div className="connectedList">
      {items.map((item) => (
        <a href={item.path} key={item.path}>
          <strong>{item.label}</strong>
          <span>
            {item.kind === "task" ? "Task" : "Project"} · {item.breadcrumb}
          </span>
        </a>
      ))}
    </div>
  );
}

function Search() {
  const { client } = usePortalSession();
  const [result, show] = useState(null);
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  async function run(text, kind, cursor) {
    wait(true);
    warn("");
    try {
      const { rows, next_cursor } = await client.searchPortal({
        text,
        kinds: kind ? [kind] : undefined,
        cursor,
      });
      show({
        rows: cursor ? [...result.rows, ...rows] : rows,
        next_cursor,
        text,
        kind,
      });
    } catch (e) {
      show(null);
      warn(accessProblem(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          run(form.get("term").trim(), form.get("kind"));
        }}
      >
        <fieldset className="stack" disabled={busy}>
          <div className="fields">
            <Field label="Search projects and tasks">
              <input type="search" maxLength={120} required name="term" />
            </Field>
            <Field label="Search in">
              <select name="kind">
                <option value="">Projects and tasks</option>
                <option value="project">Projects</option>
                <option value="task">Tasks</option>
              </select>
            </Field>
          </div>
          <div>
            <Btn type="submit" className="primary">
              Search
            </Btn>
          </div>
        </fieldset>
      </form>
      {busy && <p role="status">Searching…</p>}
      {error && <p role="alert">{error}</p>}
      {result && (
        <section className="stack">
          <h2>Results for “{result.text}”</h2>
          <Links items={result.rows} />
          <div className="row wrap">
            {result.next_cursor && (
              <Btn
                disabled={busy}
                onClick={() =>
                  run(result.text, result.kind, result.next_cursor)
                }
              >
                More results
              </Btn>
            )}
            <Btn disabled={busy} onClick={() => show(null)}>
              Close results
            </Btn>
          </div>
        </section>
      )}
    </>
  );
}

export function Home({ home, refresh }) {
  const { client } = usePortalSession();
  const { submit, notice, blocked } = useCommand(refresh);
  const { settings, version } = home.preferences;
  function save(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const values = Object.fromEntries(
      Object.keys(settings).map((k) => [k, form.has(k)]),
    );
    submit((options) =>
      client.savePreferences(
        { surface: "home", settings: values, base_version: version },
        options,
      ),
    );
  }
  return (
    <>
      <h1>Home</h1>
      <Search />
      {settings.show_assignments && (
        <section>
          <h2>Open assignments · {home.open_assignments}</h2>
          <Links items={home.assignments} />
        </section>
      )}
      {settings.show_recents && (
        <section>
          <h2>Recently opened</h2>
          <Links items={home.recents} />
        </section>
      )}
      {settings.show_projects && (
        <section>
          <h2>Projects</h2>
          <Links items={home.projects} />
        </section>
      )}
      <details>
        <summary>Customize Home</summary>
        <form onSubmit={save}>
          <fieldset disabled={blocked} className="stack">
            {Object.entries({
              show_assignments: "Open assignments",
              show_recents: "Recently opened",
              show_projects: "Project list",
            }).map(([key, label]) => (
              <label key={key} className="connectedFlag">
                <input
                  type="checkbox"
                  name={key}
                  defaultChecked={settings[key]}
                />
                {label}
              </label>
            ))}
            <div>
              <Btn type="submit">Save Home settings</Btn>
            </div>
          </fieldset>
        </form>
        {notice}
      </details>
    </>
  );
}

export function ProfileText({ profile }) {
  const { client } = usePortalSession();
  const { submit, notice, blocked } = useCommand(() => location.reload());
  return (
    <details>
      <summary>Edit profile</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          submit((opts) =>
            client.editProfile(
              {
                base_version: profile.version,
                display_name: form.get("name"),
                introduction: form.get("intro"),
              },
              opts,
            ),
          );
        }}
      >
        <fieldset className="stack" disabled={blocked}>
          <Field label="Display name">
            <input
              required
              name="name"
              maxLength={120}
              defaultValue={profile.display_name}
            />
          </Field>
          <Field label="Introduction">
            <textarea
              name="intro"
              maxLength={3000}
              defaultValue={profile.introduction}
            />
          </Field>
          <div>
            <Btn type="submit">Save profile</Btn>
          </div>
        </fieldset>
      </form>
      {notice}
    </details>
  );
}

export function Audit({ initial }) {
  const { client } = usePortalSession();
  const [results, show] = useState(initial);
  const [filters, select] = useState({});
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  async function load(fields, cursor) {
    wait(true);
    warn("");
    try {
      const { rows, next_cursor } = await client.listAudit({
        ...fields,
        cursor,
      });
      show({ rows: cursor ? [...results.rows, ...rows] : rows, next_cursor });
      select(fields);
    } catch (e) {
      warn(accessProblem(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <a href="#/Admin">Users</a>
      <h1>Access history</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          load(Object.fromEntries([...form].filter(([, value]) => value)));
        }}
      >
        <fieldset className="stack" disabled={busy}>
          <Field label="Event name">
            <input name="search" maxLength={80} />
          </Field>
          <div className="fields">
            <Field label="From (Dhaka)">
              <input name="start" type="date" />
            </Field>
            <Field label="Through (Dhaka)">
              <input name="end" type="date" />
            </Field>
          </div>
          <div>
            <Btn type="submit">Filter history</Btn>
          </div>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
      <div className="connectedList">
        {results.rows.map((row) => (
          <div key={row.id}>
            <strong>
              {row.action} · {row.outcome}
            </strong>
            <span>
              {new Date(row.created_at).toLocaleString("en-GB", {
                timeZone: "Asia/Dhaka",
              })}{" "}
              Dhaka
            </span>
            <span>Actor {row.actor || "Unavailable"}</span>
            {row.target && <span>Subject {row.target}</span>}
          </div>
        ))}
      </div>
      {!results.rows.length && <p>No matching events.</p>}
      {results.next_cursor && (
        <Btn disabled={busy} onClick={() => load(filters, results.next_cursor)}>
          Older events
        </Btn>
      )}
    </>
  );
}
