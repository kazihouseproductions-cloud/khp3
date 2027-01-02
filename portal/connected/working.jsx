import { useState } from "react";
import { Btn, Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { allPages } from "./client.mjs";
import { useCommand } from "./tasks";

function Candidate({ row, blocked, onDecide }) {
  const [choice, setChoice] = useState("");
  function decide(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onDecide(row.id, {
      base_version: row.version,
      current_head: row.current_head,
      sha256: row.sha256,
      decision: choice,
      new_name: data.get("name"),
      reason: data.get("reason"),
    });
  }
  return (
    <form className="stack" onSubmit={decide}>
      <strong>
        {row.name} · {row.byte_count.toLocaleString()} bytes
      </strong>
      <span>
        {new Date(row.observed_at).toLocaleString()} ·{" "}
        {row.current_head ? "A file with this name exists" : "New file"}
      </span>
      <details>
        <summary>Compare evidence</summary>
        <p style={{ overflowWrap: "anywhere" }}>SHA-256 {row.sha256}</p>
        {row.current_head && <p>Current version {row.current_head}</p>}
      </details>
      <Field label="Decision">
        <select
          required
          value={choice}
          onChange={(e) => setChoice(e.target.value)}
        >
          <option value="">Choose a decision</option>
          <option value="keep">
            Keep Portal unchanged and discard this snapshot
          </option>
          <option value="publish">
            {row.current_head
              ? "Submit a new version for scanning"
              : "Submit a new project file for scanning"}
          </option>
          <option value="separate">Submit a separate copy for scanning</option>
        </select>
      </Field>
      {choice === "separate" && (
        <Field label="New file name">
          <input name="name" required maxLength={240} />
        </Field>
      )}
      <Field label="Evidence and reason for decision">
        <input name="reason" required maxLength={1500} />
      </Field>
      <button className="btn" disabled={!choice || blocked}>
        Confirm decision
      </button>
    </form>
  );
}

export function Working() {
  const { client } = usePortalSession();
  const [folder, setFolder] = useState("");
  const [rows, setRows] = useState(null);
  const [problem, warn] = useState("");
  const [busy, wait] = useState(false);
  const [done, saved] = useState(false);
  async function load() {
    wait(true);
    warn("");
    setRows(null);
    try {
      setRows(
        await allPages(
          (fields, options) =>
            client.getWorkingChanges(folder, fields, options),
          {},
        ),
      );
    } catch (e) {
      warn(accessProblem(e));
    } finally {
      wait(false);
    }
  }
  const { submit, blocked, notice } = useCommand(() => {
    saved(true);
    load();
  });
  function decide(id, body) {
    saved(false);
    submit((o) => client.resolveWorkingChange(id, body, o));
  }
  return (
    <details>
      <summary>Review working folder changes</summary>
      <div className="stack">
        <p>
          Use the approved folder ID. Confirm the source, its author and the
          project audience before submitting a snapshot. Decisions leave the
          working copy untouched.
        </p>
        <Field label="Working folder ID">
          <input
            value={folder}
            disabled={busy || blocked}
            onChange={(e) => {
              setFolder(e.target.value.trim());
              setRows(null);
              saved(false);
            }}
          />
        </Field>
        <div>
          <Btn
            onClick={() => {
              saved(false);
              load();
            }}
            disabled={busy || blocked || !folder}
          >
            Check for changes
          </Btn>
        </div>
        {notice}
        {problem && <p role="alert">{problem}</p>}
        {done && (
          <p role="status">
            Decision recorded. Check submitted files in the project’s transfers.
          </p>
        )}
        {rows && !rows.length && <p>No snapshots awaiting review.</p>}
        {rows?.map((row) => (
          <Candidate
            key={row.id}
            row={row}
            blocked={blocked || busy}
            onDecide={decide}
          />
        ))}
      </div>
    </details>
  );
}
