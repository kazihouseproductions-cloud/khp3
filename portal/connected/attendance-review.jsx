import { useState } from "react";
import { usePortalSession, ConfirmChange } from "../khp3";
import { Field, Btn } from "../form-controls";
import { accessProblem } from "../session-ui";
import { allPages } from "./client.mjs";
import { addDays } from "../calendar.mjs";

function ReviewForm({ collect, children, complete }) {
  const { client } = usePortalSession();
  const [review, preview] = useState(null),
    [busy, wait] = useState(false),
    [error, warn] = useState("");
  async function check(e) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    wait(true);
    warn("");
    try {
      preview(
        await client.previewAttendanceChange({
          ...collect(form),
          reason: form.get("reason"),
        }),
      );
    } catch (e) {
      warn(accessProblem(e));
    } finally {
      wait(false);
    }
  }
  if (review)
    return (
      <ConfirmChange
        review={review}
        action="Confirm attendance change"
        back={() => preview(null)}
        confirm={(body, o) =>
          client.confirmAttendanceChange(review.review_id, body, o)
        }
        complete={(result) => {
          preview(null);
          complete(result);
        }}
      />
    );
  return (
    <form className="stack" autoComplete="off" onSubmit={check}>
      {children}
      <Field label="Reason for attendance change">
        <textarea name="reason" required maxLength={1000} />
      </Field>
      {error && <p role="alert">{error}</p>}
      <Btn type="submit" disabled={busy}>
        Review attendance change
      </Btn>
    </form>
  );
}

const stamp = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Dhaka",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
const value = (instant) =>
  instant ? stamp.format(new Date(instant)).replace(" ", "T") : "";
export function ShiftCorrection({ shift, complete }) {
  const [reverse, change] = useState(false);
  return (
    <details>
      <summary>Correct shift</summary>
      <ReviewForm
        complete={complete}
        collect={(f) => ({
          shift_id: shift.id,
          base_version: shift.version,
          ...(reverse
            ? { kind: "reversal", adjustment_id: shift.adjustment_id }
            : {
                kind: "adjustment",
                start: f.get("start"),
                end: f.get("end"),
                case_id: f.get("case_id") || null,
                reconciliation: f.get("reconciliation") || null,
              }),
        })}
      >
        {shift.adjustment_id && (
          <label className="connectedFlag">
            <input
              type="checkbox"
              checked={reverse}
              onChange={(e) => change(e.target.checked)}
            />
            Reverse the latest correction
          </label>
        )}
        {!reverse && (
          <>
            <Field label="Start in Dhaka">
              <input
                type="datetime-local"
                name="start"
                step="1"
                required
                defaultValue={value(shift.started_at)}
              />
            </Field>
            <Field label="End in Dhaka">
              <input
                type="datetime-local"
                name="end"
                step="1"
                required
                defaultValue={value(shift.ended_at)}
              />
            </Field>
            <p>
              Provide an approved correction ID or a documented reconciliation
              reference.
            </p>
            <Field label="Approved request ID">
              <input name="case_id" maxLength={36} />
            </Field>
            <Field label="Reconciliation reference">
              <input name="reconciliation" maxLength={1000} />
            </Field>
          </>
        )}
      </ReviewForm>
    </details>
  );
}

export function PunchReview({ reader, row, complete }) {
  const decided = ["confirm", "exclude"].includes(row.decision);
  return (
    <div className="stack">
      <span>
        {row.assignment_id
          ? row.person_id
            ? "Assigned"
            : "On hold"
          : "Unassigned"}{" "}
        · {row.direction || "No verified direction"} ·{" "}
        {row.decision || "Undecided"}
      </span>
      <details>
        <summary>Review this punch</summary>
        <ReviewForm
          complete={complete}
          collect={(f) => ({
            kind: "punch",
            reader_id: reader.id,
            event_id: row.id,
            action: f.get("action"),
            previous: row.decision_id,
            base_version: row.version,
          })}
        >
          <Field label="Punch decision">
            <select name="action">
              {decided ? (
                <option value="reverse">Reverse decision</option>
              ) : (
                <>
                  <option value="exclude">Exclude punch</option>
                  {row.direction && row.person_id && (
                    <option value="confirm">Confirm {row.direction}</option>
                  )}
                </>
              )}
            </select>
          </Field>
        </ReviewForm>
      </details>
    </div>
  );
}

export function ReaderSetup({ reader, events, complete, directionOnly = false }) {
  const { client, session } = usePortalSession();
  const [members, show] = useState([]),
    [kind, set] = useState(directionOnly ? "direction" : "hold"),
    [error, warn] = useState("");
  async function open(e) {
    if (!e.currentTarget.open || members.length) return;
    try {
      show(await allPages(client.listMembers, {}));
      warn("");
    } catch (e) {
      warn(accessProblem(e));
    }
  }
  return (
    <details onToggle={open}>
      <summary>{directionOnly ? "Verify direction codes" : "Assignments and witnessed directions"}</summary>
      <ReviewForm
        complete={complete}
        collect={(f) => ({
          kind,
          reader_id: reader.id,
          base_version: reader.version,
          start: f.get("start"),
          end: addDays(f.get("end"), 1),
          ...(kind === "direction"
            ? {
                witness_id: f.get("member"),
                in_event: f.get("in"),
                out_event: f.get("out"),
              }
            : { pin: f.get("pin"), person_id: f.get("member") || null }),
        })}
      >
        {!directionOnly && <Field label="Reader change">
          <select value={kind} onChange={(e) => set(e.target.value)}>
            <option value="hold">Hold PIN</option>
            <option value="mapping">Assign PIN</option>
            <option value="direction">Verify direction codes</option>
          </select>
        </Field>}
        <Field label="Effective from">
          <input required type="date" name="start" />
        </Field>
        <Field label="Valid through">
          <input required type="date" name="end" max="9999-12-30" />
        </Field>
        {kind !== "direction" && (
          <Field label="PIN to assign or hold">
            <input
              name="pin"
              inputMode="numeric"
              required
              pattern="[0-9]{1,16}"
            />
          </Field>
        )}
        {kind !== "hold" && (
          <Field
            label={
              kind === "direction" ? "Independent witness" : "Assigned employee"
            }
          >
            <select required name="member">
              <option value="">Choose a person</option>
              {members
                .filter(
                  (m) => kind !== "direction" || m.id !== session.person_id,
                )
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name}
                  </option>
                ))}
            </select>
          </Field>
        )}
        {kind === "direction" && (
          <>
            <p>
              Select an independently witnessed IN
              and OUT pair from this reader. Only newly received records can use
              the new direction codes.
            </p>
            {["in", "out"].map((v) => (
              <Field key={v} label={"Witnessed " + v.toUpperCase()}>
                <select name={v} required>
                  <option value="">Choose a punch</option>
                  {events.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.pin} · {row.raw_local} · state {row.raw_state}
                    </option>
                  ))}
                </select>
              </Field>
            ))}
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </ReviewForm>
    </details>
  );
}
