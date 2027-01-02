import { useState } from "react";
import { Field, Btn } from "../form-controls";
import { usePortalSession, accessProblem } from "../session-ui";
import { StructuredDocument } from "../studio/source/modules/writer/app/StructuredDocument";
import { displaySheet } from "./sheet-session.mjs";
import { useCommand } from "./tasks";

export function Publication({ doc, checkpoint, sequence, synced, refresh }) {
  const { client } = usePortalSession();
  const { submit, blocked, notice } = useCommand(refresh);
  const [problem, warn] = useState(""),
    [published, show] = useState(null);
  const current = checkpoint.id === doc.published_revision;
  if (!doc.project_id) return null;
  async function view() {
    warn("");
    try {
      const revision = await client.getRevision(doc.id, doc.published_revision);
      if (revision.publication_id !== doc.publication_id) {
        warn("Publication changed. Refresh this sheet.");
        return;
      }
      show(revision);
    } catch (e) {
      warn(accessProblem(e));
    }
  }
  return (
    <section className="stack">
      {notice}
      {problem && <p role="alert">{problem}</p>}
      {doc.publication_id ? (
        <>
          <p>
            {current
              ? "This saved revision is published."
              : "An earlier revision is published."}
          </p>
          <Btn onClick={view}>View published revision</Btn>
          {published && (
            <>
              <h3>Published revision {published.number}</h3>
              <div className="sheetGrid">
                <StructuredDocument
                  readOnly
                  row={displaySheet(published.content, [], () => {})}
                />
              </div>
              <Btn onClick={() => show(null)}>Close published revision</Btn>
            </>
          )}
          {doc.can_withdraw && (
            <details>
              <summary>Withdraw publication</summary>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const reason = new FormData(e.currentTarget).get("reason");
                  submit((opts) =>
                    client.withdrawPublication(
                      doc.publication_id,
                      { revision_id: doc.published_revision, reason },
                      opts,
                    ),
                  );
                }}
              >
                <Field label="Withdrawal reason">
                  <input name="reason" required maxLength={500} />
                </Field>
                <button type="submit" disabled={blocked || !synced}>
                  Confirm withdrawal
                </button>
              </form>
            </details>
          )}
        </>
      ) : (
        <p>No published revision.</p>
      )}
      {doc.publish_to &&
        !current &&
        (sequence !== checkpoint.sequence ? (
          <p>Save a revision before publishing the latest edits.</p>
        ) : (
          <details>
            <summary>Review publication</summary>
            <p>
              Publish revision {checkpoint.number} of {doc.title} to project
              participants with access to this sheet.{" "}
              {doc.publication_id && "This replaces the current publication."}
            </p>
            <ul>
              {doc.publish_to.map((r) => (
                <li key={r.id}>{r.display_name}</li>
              ))}
            </ul>
            <Btn
              disabled={!synced || blocked}
              onClick={() =>
                submit((opts) =>
                  client.publishRevision(
                    doc.id,
                    {
                      kind: "project",
                      revision_id: checkpoint.id,
                      policy_version: doc.policy_version,
                      sequence,
                      replaces: doc.publication_id,
                      audience: doc.publish_to.map((r) => r.id),
                    },
                    opts,
                  ),
                )
              }
            >
              Publish revision
            </Btn>
          </details>
        ))}
    </section>
  );
}
