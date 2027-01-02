import { useState } from "react";
import { Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { useCommand } from "./tasks";
import { Export } from "./cashbook";

export function RevisionExport({ doc, checkpoint }) {
  return doc.can_export ? (
    <ExportForm key={checkpoint.id} doc={doc} checkpoint={checkpoint} />
  ) : null;
}
export function ExportForm({ doc, checkpoint, report }) {
  const { client } = usePortalSession();
  const [choice, choose] = useState(report ? "xlsx" : "csv"),
    [plan, review] = useState(null),
    [job, show] = useState(null),
    [error, warn] = useState(""),
    [waiting, wait] = useState(false);
  const { submit, notice, blocked } = useCommand((res) => {
    show(res);
    review(null);
  });
  async function preview() {
    warn("");
    wait(true);
    show(null);
    try {
      review(
        await client.previewExport(
          report || {
            document_id: doc.id,
            base_version: doc.version,
            revision_id: checkpoint.id,
            format: choice,
          },
        ),
      );
    } catch (e) {
      warn(accessProblem(e));
    } finally {
      wait(false);
    }
  }
  return (
    <details>
      <summary>
        {report ? "Export comparison workbook" : "Export saved revision"}
      </summary>
      {plan ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const current_password = new FormData(e.currentTarget).get(
              "password",
            );
            e.currentTarget.reset();
            submit((opts) =>
              client.createExport(
                plan.review_id,
                { base_version: plan.base_version, current_password },
                opts,
              ),
            );
          }}
        >
          <h3>{plan.title}</h3>
          {plan.effects.map((effect) => (
            <p key={effect}>{effect}</p>
          ))}
          {plan.requires_password && (
            <Field label="Current password">
              <input
                name="password"
                autoComplete="current-password"
                type="password"
                required
              />
            </Field>
          )}
          <div className="row wrap">
            <button disabled={blocked} type="submit">
              Confirm export
            </button>
            <button
              disabled={blocked}
              type="button"
              onClick={() => review(null)}
            >
              Cancel export review
            </button>
          </div>
        </form>
      ) : (
        <div className="row wrap">
          {!report && (
            <Field label="Export format">
              <select
                aria-label="Export format"
                value={choice}
                disabled={waiting}
                onChange={(e) => {
                  show(null);
                  choose(e.target.value);
                }}
              >
                <option value="csv">CSV · Text and values</option>
                <option value="json">JSON · Document and reference IDs</option>
              </select>
            </Field>
          )}
          <button disabled={waiting} onClick={preview}>
            Review export
          </button>
        </div>
      )}
      {notice}
      {job && (
        <Export key={job.id} initial={job} format={choice.toUpperCase()} />
      )}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
