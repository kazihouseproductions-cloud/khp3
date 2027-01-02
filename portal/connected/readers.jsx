import { useState } from "react";
import { Btn, Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { useCommand } from "./tasks";
import { ReaderSetup, PunchReview } from "./attendance-review";

const formatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dhaka",
  dateStyle: "medium",
  timeStyle: "short",
});
const when = (value) =>
  value ? formatter.format(new Date(value)) : "No record";

function Review({ reader, refresh }) {
  const { client } = usePortalSession();
  const [data, show] = useState(null);
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [queued, mark] = useState(false);
  const { submit, blocked, notice } = useCommand(() => mark(true));
  async function read(kind, filters) {
    if (busy) return;
    wait(true);
    warn("");
    show(null);
    try {
      const result =
        kind === "runs"
          ? await client.listReaderRuns(reader.id, filters)
          : await client.searchReaderEvidence({
              reader_id: reader.id,
              ...filters,
            });
      show({ ...result, kind, filters });
    } catch (e) {
      warn(accessProblem(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <div className="row wrap">
        {reader.enabled && (
          <Btn
            disabled={blocked}
            onClick={() =>
              submit((options) => client.queueReaderSync(reader.id, options))
            }
          >
            Sync now
          </Btn>
        )}
        {queued && (
          <span role="status">Read requested. Refresh to check progress.</span>
        )}
      </div>
      {notice}
      <ReaderSetup
        key={reader.version}
        reader={reader}
        events={data?.kind === "evidence" ? data.rows : []}
        complete={() => {
          show(null);
          refresh();
        }}
      />
      <form
        className="row wrap"
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault();
          const { pin, status, ...dates } = Object.fromEntries(
            [...new FormData(event.currentTarget)].filter(([, value]) => value),
          );
          if (event.nativeEvent.submitter?.value === "runs")
            read("runs", dates);
          else read("evidence", { ...dates, pin, status });
        }}
      >
        <Field label="From date">
          <input name="start" type="date" />
        </Field>
        <Field label="Through date">
          <input name="end" type="date" />
        </Field>
        <Field label="Reader PIN">
          <input
            name="pin"
            inputMode="numeric"
            pattern="[0-9]{1,16}"
            maxLength={16}
          />
        </Field>
        <Field label="Reason">
          <select name="status">
            <option value="">All evidence</option>
            <option value="unverified">Unverified</option>
            <option value="future">Future date</option>
            <option value="verification_changed">Verification changed</option>
          </select>
        </Field>
        <button type="submit" value="evidence" disabled={busy}>
          Review evidence
        </button>
        <button type="submit" value="runs" disabled={busy}>
          Run history
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <Btn onClick={() => show(null)}>Close results</Btn>
          {!data.rows.length && <p>No matching records.</p>}
          <div className="connectedList">
            {data.rows.map((row) => (
              <div key={row.id}>
                {data.kind === "runs" ? (
                  <>
                    <strong>
                      {when(row.read_at)} · {row.state}
                    </strong>
                    <span>
                      Before {row.before_count} · scanned {row.scanned} · after{" "}
                      {row.after_count}
                    </span>
                    <span>
                      {row.accepted} new · {row.duplicates} repeated ·{" "}
                      {row.total} expected
                    </span>
                    {row.failure && (
                      <span>{row.failure.replaceAll("_", " ")}</span>
                    )}
                  </>
                ) : (
                  <>
                    <strong>PIN {row.pin}</strong>
                    <span>
                      {row.raw_local.replace("T", " ")} · state {row.raw_state}
                    </span>
                    <span>
                      Verification {row.observed_methods.join(", ")} ·{" "}
                      {row.reasons.join(", ").replaceAll("_", " ")}
                    </span>
                    {row.automatic && (
                      <span>Posted automatically from a verified reader</span>
                    )}
                    <PunchReview
                      key={row.version}
                      row={row}
                      reader={reader}
                      complete={() => {
                        refresh();
                        read("evidence", data.filters);
                      }}
                    />
                  </>
                )}
              </div>
            ))}
          </div>
          {data.next_cursor && (
            <Btn
              disabled={busy}
              onClick={() =>
                read(data.kind, { ...data.filters, cursor: data.next_cursor })
              }
            >
              Next 50
            </Btn>
          )}
        </>
      )}
    </>
  );
}

export function Readers({ admin }) {
  const { client } = usePortalSession();
  const [data, show] = useState(null);
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  async function refresh() {
    wait(true);
    warn("");
    try {
      show(await client.getReaderHealth());
    } catch (e) {
      show(null);
      warn(accessProblem(e));
    } finally {
      wait(false);
    }
  }
  return (
    <section>
      <h2>Studio readers</h2>
      <Btn onClick={refresh} disabled={busy}>
        {data ? "Refresh readers" : "Check readers"}
      </Btn>
      {error && <p role="alert">{error}</p>}
      {data?.length === 0 && <p>No readers configured.</p>}
      {data?.map((r) => (
        <section key={r.id}>
          <h3>{r.office}</h3>
          <p
            role={
              r.stale || r.last_state === "failed" || r.last_state === "partial"
                ? "alert"
                : "status"
            }
          >
            {!r.enabled ? "Disabled" : r.last_state || "Awaiting first read"}
            {r.stale ? " · Stale" : ""} · Direction {r.direction}
          </p>
          <p>
            Last attempt {when(r.last_attempt)} · Last complete read{" "}
            {when(r.last_success)}
          </p>
          <p>
            Last received batch {when(r.last_batch)} · Latest recorded punch{" "}
            {when(r.latest_punch)}
          </p>
          {!!r.capacity && (
            <p role={r.used >= 0.9 * r.capacity ? "alert" : "status"}>
              {r.used} of {r.capacity} reader slots used{" "}
              {r.used >= 0.9 * r.capacity ? " · Low capacity" : ""}
            </p>
          )}
          <p>
            {r.pending} rows pending in submitted runs · {r.unresolved} held for
            review
          </p>
          {admin && <Review reader={r} refresh={refresh} />}
        </section>
      ))}
    </section>
  );
}
