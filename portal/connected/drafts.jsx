import { useState } from "react";
import { Btn, Field } from "../form-controls";
import { usePortalSession, accessProblem } from "../session-ui";
import { allPages } from "./client.mjs";
import { useCommand } from "./tasks";

function SavedTask({ row, options, names, refresh }) {
  const { client, session } = usePortalSession();
  const [action, select] = useState("");
  const mine = row.author === session.person_id;
  const { submit, blocked, notice } = useCommand((result) => {
    if (result.id) location.hash = "#/Tasks/" + result.id;
    else refresh();
  });
  const audience =
    action === "share" ? options.triage_audience : options.audience;
  function confirm(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const version = { base_version: row.version };
    if (action === "discard")
      return submit((o) => client.discardDraft(row.id, version, o));
    if (action === "share")
      return submit((o) =>
        client.shareDraft(
          row.id,
          { ...version, audience, project_id: options.project_id },
          o,
        ),
      );
    const text = fields.get("draftTitle").trim(),
      brief = fields.get("draftBrief");
    if (action === "edit")
      return submit((o) =>
        client.editDraft(row.id, { ...version, text, brief }, o),
      );
    const task = { title: text, brief, owner_id: fields.get("draftOwner") };
    if (fields.get("draftDue")) task.due_date = fields.get("draftDue");
    submit((o) =>
      client.consumeDraft(
        row.id,
        { ...version, audience, space_id: row.space_id, task },
        o,
      ),
    );
  }
  return (
    <article className="stack">
      <strong>{row.text}</strong>
      <span>
        {row.state === "triage" ? "Project triage" : "Private"} ·{" "}
        {mine ? "You" : names.get(row.author) || "Former member"}
      </span>
      {row.brief && <p>{row.brief}</p>}
      {!action ? (
        <div className="row wrap">
          {mine && row.state === "private" && (
            <>
              <Btn onClick={() => select("edit")}>Edit draft</Btn>
              {options.project_id && (
                <Btn onClick={() => select("share")}>Review sharing</Btn>
              )}
            </>
          )}
          <Btn onClick={() => select("publish")}>Review task</Btn>
          {mine && <Btn onClick={() => select("discard")}>Discard draft</Btn>}
        </div>
      ) : (
        <form onSubmit={confirm}>
          <fieldset className="stack" disabled={blocked}>
            {(action === "edit" || action === "publish") && (
              <>
                <Field label="Draft title">
                  <input
                    name="draftTitle"
                    defaultValue={row.text}
                    maxLength={240}
                    required
                  />
                </Field>
                <Field label="Draft brief">
                  <textarea
                    name="draftBrief"
                    defaultValue={row.brief}
                    maxLength={8000}
                  />
                </Field>
              </>
            )}
            {action === "publish" && (
              <>
                <Field label="Assign to">
                  <select
                    required
                    name="draftOwner"
                    defaultValue={session.person_id}
                  >
                    {options.people.map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.display_name}
                      </option>
                    ))}
                  </select>
                </Field>
                {options.can_schedule && (
                  <Field label="Deadline">
                    <input name="draftDue" type="date" />
                  </Field>
                )}
              </>
            )}
            {(action === "share" || action === "publish") && (
              <p>
                {action === "share"
                  ? "Only the following people can triage this draft"
                  : "The new task will be visible in " + options.name}{" "}
                · {audience.map((id) => names.get(id) || "You").join(", ")}
              </p>
            )}
            {action === "discard" && (
              <p>
                This removes the saved draft. Published work stays unchanged.
              </p>
            )}
            <div className="row wrap">
              <Btn type="submit" className="primary">
                {
                  {
                    edit: "Save changes",
                    publish: "Create from draft",
                    share: "Share for triage",
                    discard: "Confirm discard",
                  }[action]
                }
              </Btn>
              <Btn onClick={() => select("")}>Cancel</Btn>
            </div>
          </fieldset>
        </form>
      )}
      {notice}
    </article>
  );
}

export function TaskDrafts({ space, people = [] }) {
  const { client, session } = usePortalSession();
  const [data, show] = useState(null);
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const [title, write] = useState("");
  const [brief, describe] = useState("");
  async function load() {
    warn("");
    wait(true);
    try {
      const filters = { space_id: space };
      const options = await client.getTaskOptions(space, {});
      const own = await allPages(client.listDrafts, filters);
      const shared = options.project_id
        ? await allPages(client.listDrafts, { ...filters, scope: "triage" })
        : [];
      const names = new Map(
        [...options.people, ...people].map((p) => [p.id, p.display_name]),
      );
      names.set(session.person_id, "You");
      show({
        options,
        names,
        rows: [...own, ...shared.filter((r) => r.author !== session.person_id)],
      });
    } catch (e) {
      show(null);
      warn(accessProblem(e));
    } finally {
      wait(false);
    }
  }
  const { submit, blocked, notice } = useCommand(() => {
    write("");
    describe("");
    load();
  });
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open && !busy) load();
      }}
    >
      <summary>Saved task drafts</summary>
      <p>Save privately. This creates no assignment or alert.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit((o) =>
            client.createDraft(
              { kind: "task", space_id: space, text: title, brief },
              o,
            ),
          );
        }}
      >
        <fieldset disabled={busy || blocked} className="stack">
          <Field label="Private draft title">
            <input
              required
              value={title}
              onChange={(e) => write(e.target.value)}
              maxLength={240}
            />
          </Field>
          <Field label="Private notes">
            <textarea
              value={brief}
              onChange={(e) => describe(e.target.value)}
              maxLength={8000}
            />
          </Field>
          <div className="row wrap">
            <Btn type="submit" disabled={!title.trim()}>
              Save private draft
            </Btn>
            <Btn onClick={load}>Refresh drafts</Btn>
          </div>
        </fieldset>
      </form>
      {notice}
      {error && <p role="alert">{error}</p>}
      {busy ? (
        <p role="status">Checking drafts…</p>
      ) : (
        data?.rows.map((row) => (
          <SavedTask
            key={row.id + row.version}
            row={row}
            options={data.options}
            names={data.names}
            refresh={load}
          />
        ))
      )}
    </details>
  );
}
