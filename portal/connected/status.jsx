import { useState } from "react";
import { Btn, Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { allPages } from "./client.mjs";
import { useCommand } from "./tasks";
import { Working } from "./working";

function Failures() {
  const { client } = usePortalSession();
  const [jobs, show] = useState(null);
  const [error, warn] = useState("");
  const [requested, confirm] = useState(false);
  const { submit, blocked, notice } = useCommand(() => {
    confirm(true);
    list();
  });
  async function list() {
    try {
      show(await allPages(client.listFailedJobs, {}));
      warn("");
    } catch (e) {
      show(null);
      warn(accessProblem(e));
    }
  }
  function retry(e, row) {
    e.preventDefault();
    const reason = new FormData(e.currentTarget).get("reason");
    confirm(false);
    submit((o) =>
      client.retryJob(row.id, { base_version: row.version, reason }, o),
    );
  }
  return (
    <section className="stack">
      <h2>Verification issues</h2>
      <Btn disabled={blocked} onClick={list}>
        Check verification issues
      </Btn>
      {error && <p role="alert">{error}</p>}
      {notice}
      {requested && (
        <p role="status">A new verification attempt was requested.</p>
      )}
      {jobs && !jobs.length && <p>No verification issues.</p>}
      {jobs?.map((row) => (
        <article className="stack" key={row.id}>
          <strong>
            {row.state} · {row.reason.replaceAll("_", " ")}
          </strong>
          <span>
            {new Date(row.created_at).toLocaleString()} · Attempts{" "}
            {row.attempts}
          </span>
          {row.retryable && (
            <form className="stack" onSubmit={(e) => retry(e, row)}>
              <Field label="Reason for retry">
                <input required name="reason" maxLength={1500} />
              </Field>
              <button disabled={blocked} className="btn">
                Request another scan
              </button>
            </form>
          )}
        </article>
      ))}
    </section>
  );
}

export function ServiceDetails(){
  const {client}=usePortalSession();
  const [data,set]=useState(null),[busy,wait]=useState(false),[error,warn]=useState("");
  async function load() {
    if (busy) return;
    wait(true);
    warn("");
    try { set(await client.getServiceStatus()); }
    catch (e) { set(null); warn(accessProblem(e)); }
    finally { wait(false); }
  }
  return <details className="panel box" onToggle={e=>{if(e.currentTarget.open && !data)load();}}>
    <summary>Service status</summary>
    <div className="stack">
      <Btn disabled={busy} onClick={load}>{busy ? "Checking…" : "Refresh"}</Btn>
      {error && <p role="alert">{error}</p>}
      {data && <Status data={data} embedded/>}
    </div>
  </details>;
}
export function Status({ data, embedded=false }) {
  const state = {
    recent: "Recent contact",
    stale: "No contact for over 45 seconds",
    unknown: "No contact recorded",
  };
  const storage = {
    unknown: "Unavailable",
    low: "Below reserve",
    above_reserve: "Above reserve",
  };
  const values = [
    ["Database", "Available"],
    ["Worker", state[data.worker]],
    [
      "Last contact",
      data.last_contact
        ? new Date(data.last_contact).toLocaleString()
        : "Unknown",
    ],
    ["Storage", storage[data.storage]],
    ["Waiting for verification", data.pending],
    ["Active claims", data.running],
    ["Waiting for inspection service", data.inspection_wait],
    ["Failed verification jobs", data.failed],
    ["Cleanup queue", data.cleanup],
    [
      "Logical archive snapshot",
      data.last_snapshot
        ? new Date(data.last_snapshot).toLocaleString()
        : "Unknown",
    ],
    [
      "Snapshot age",
      {
        unknown: "Unknown",
        recent: "Within 15 minutes",
        stale: "Older than 15 minutes",
      }[data.backup],
    ],
    [
      "WAL archiving",
      {
        disabled: "Disabled",
        pending: "Awaiting the first archive",
        archived: "Last attempt succeeded",
        failed: "Last attempt failed",
      }[data.wal],
    ],
    [
      "Last archived segment",
      data.last_wal ? new Date(data.last_wal).toLocaleString() : "Unknown",
    ],
    [
      "Local AI",
      data.ai === "configured" ? "Profile configured" : "Not configured",
    ],
    [
      "Media and model worker",
      {
        idle: "Available",
        reserved: "Reserved",
        unconfirmed: "Awaiting safe release",
      }[data.compute],
    ],
    [
      "Memory available for models",
      {
        unmeasured: "Awaiting measurements",
        low: "Below reserve",
        embedding: "Search only",
        text_image: "Up to text-only images",
        reference_image: "Up to reference images",
      }[data.inference_capacity],
    ],
  ];
  return (
    <>
      {!embedded && <><a href="#/Admin">Users</a><h1>Service status</h1></>}
      <div className={embedded ? "stack" : "connectedList"}>
        {values.map(([label, value]) => (
          <div key={label} className={embedded ? "between wrap" : ""}>
            <strong>{label}</strong>
            <span>{value}</span>
          </div>
        ))}
      </div>
      <p>
        Worker contact shows when the service last reported. Check the
        verification queue separately. Use Refresh for a new reading.
      </p>
      <p>
        These readings cover logical archives and database logs. Confirm each
        full recovery point against the retained files and a separate restore
        test.
      </p>
      {(data.backup !== "recent" || data.wal !== "archived") && (
        <p role="alert">
          Check the backup schedule and WAL archive before relying on recovery.
        </p>
      )}
      <Failures />
      <Working />
    </>
  );
}

export function VerificationJob({ id }) {
  const { client } = usePortalSession();
  const [job, update] = useState(null);
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  async function check() {
    wait(true);
    warn("");
    try {
      update(await client.getJob(id));
    } catch (e) {
      update(null);
      warn(accessProblem(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="stack">
      <div>
        <Btn onClick={check} disabled={busy}>
          Check verification
        </Btn>
      </div>
      {job && (
        <div role="status">
          <span>
            {job.state} · {job.attempts} attempts
          </span>
          {job.next_attempt && (
            <p>Next attempt {new Date(job.next_attempt).toLocaleString()}</p>
          )}
          {job.reason && <p>{job.reason.replaceAll("_", " ")}</p>}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
