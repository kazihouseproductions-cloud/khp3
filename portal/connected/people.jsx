import { useState } from "react";
import { Btn, Field } from "../form-controls";
import { accessProblem, usePortalSession } from "../session-ui";
import { ShiftSummary } from "./attendance";
import { useCommand } from "./tasks";
import { ExportForm } from "./revision-export";

const percent = (n) => (n === null ? "Unrated" : n + "%");

function Measures({ info }) {
  return (
    <span>
      {info.attempts} scored attempts · {info.early} early · {info.on_time} on
      time · {info.late} late · {info.excluded} excluded · {info.revised} with
      adjustment history
    </span>
  );
}
export function People({ rows, team, self, policyVersion }) {
  const { client } = usePortalSession();
  const [selected, choose] = useState([]);
  const [results, show] = useState([]);
  const [period, change] = useState({});
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  async function compare() {
    wait(true);
    warn("");
    try {
      show(
        await client.comparePerformance({ person_ids: selected, ...period }),
      );
    } catch (e) {
      show([]);
      warn(accessProblem(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <h1>{team ? "My team" : "Members"}</h1>
      <div className="connectedList">
        {rows
          .filter((m) => !team || (m.can_view_attendance && m.id !== self))
          .map((m) => (
            <div key={m.id}>
              <a href={"#/Members/" + m.id}>
                <strong>{m.display_name}</strong>
              </a>
              <span>{m.ongoing} ongoing</span>
              {m.can_view_attendance && (
                <>
                  <ShiftSummary person={m.id} name={m.display_name} />
                  <label>
                    <input
                      type="checkbox"
                      aria-label={"Compare " + m.display_name}
                      checked={selected.includes(m.id)}
                      disabled={
                        busy ||
                        (selected.length >= 20 && !selected.includes(m.id))
                      }
                      onChange={(event) => {
                        show([]);
                        choose(
                          event.target.checked
                            ? [...selected, m.id]
                            : selected.filter((x) => x !== m.id),
                        );
                      }}
                    />{" "}
                    Compare
                  </label>
                </>
              )}
            </div>
          ))}
      </div>
      {selected.length > 1 && (
        <fieldset className="row wrap" disabled={busy}>
          <legend>Submission dates in Dhaka</legend>
          {["start", "end"].map((key) => (
            <Field label={key === "start" ? "From" : "Through"} key={key}>
              <input
                type="date"
                value={period[key] || ""}
                onChange={(e) => {
                  show([]);
                  change({ ...period, [key]: e.target.value || undefined });
                }}
              />
            </Field>
          ))}
          <Btn onClick={compare}>Compare delivery timing</Btn>
        </fieldset>
      )}
      {error && <p role="alert">{error}</p>}
      {results.length > 0 && (
        <div className="connectedList">
          {results.map((r) => (
            <div key={r.person_id}>
              <strong>{r.display_name}</strong>
              <span>{r.count} scored tasks</span>
              <span>{percent(r.average)}</span>
              <span>
                Manual rating ·{" "}
                {r.manual === null ? "Unrated" : r.manual + "/100"}
              </span>
              <Measures info={r} />
            </div>
          ))}
          <ExportForm
            report={{
              format: "xlsx",
              person_ids: selected,
              ...period,
              base_version: policyVersion,
            }}
          />
        </div>
      )}
    </>
  );
}

function Attempt({ task, item, edit, refresh }) {
  const { client } = usePortalSession();
  const [kind, choose] = useState("exclude");
  const { submit, notice, blocked } = useCommand(refresh);
  return (
    <div>
      <p>
        Attempt {item.number} · Due {item.due} · Submitted {item.submitted} ·{" "}
        {percent(item.score)}
      </p>
      {item.adjustments.length > 0 && (
        <details>
          <summary>
            Adjustment history · Original {percent(item.original)}
          </summary>
          {item.adjustments.map((h) => (
            <p key={h.version}>
              {h.kind} · {percent(h.result)} · {h.reason}
            </p>
          ))}
        </details>
      )}
      {edit && (
        <details>
          <summary>Adjust attempt {item.number}</summary>
          <form
            className="row wrap"
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              submit((options) =>
                client.adjustScore(
                  task.task_id,
                  {
                    kind,
                    round_id: item.round_id,
                    base_version: item.version,
                    task_version: task.task_version,
                    reason: fields.get("reason"),
                    value:
                      kind === "override" ? Number(fields.get("value")) : null,
                  },
                  options,
                ),
              );
            }}
          >
            <Field label="Change">
              <select value={kind} onChange={(e) => choose(e.target.value)}>
                <option value="exclude">Exclude</option>
                <option value="forgive">Forgive late penalty</option>
                <option value="override">Override</option>
                <option value="reverse">Reverse latest change</option>
              </select>
            </Field>
            {kind === "override" && (
              <Field label="Score">
                <input required name="value" type="number" min={0} max={110} />
              </Field>
            )}
            <Field label="Reason">
              <input required name="reason" maxLength={500} />
            </Field>
            <Btn type="submit" disabled={blocked}>
              Save adjustment
            </Btn>
          </form>
          {notice}
        </details>
      )}
    </div>
  );
}

function Timing({ info, day, refresh }) {
  const { client } = usePortalSession();
  const { submit, notice, blocked } = useCommand(refresh);
  return (
    <>
      <h2>Delivery timing</h2>
      <strong>
        {percent(info.average)} · {info.count} scored tasks
      </strong>
      <Measures info={info} />
      <span>
        Manual rating ·{" "}
        {info.manual === null ? "Unrated" : info.manual + "/100"}
      </span>
      <p>
        Each completed task counts once. Its attempts use the deadline recorded
        at submission. Early delivery earns 110%, on time earns 100% and each
        late day costs ten points.
      </p>
      {info.tasks.map((task) => (
        <details key={task.task_id}>
          <summary>
            {task.title} · {percent(task.score)}
          </summary>
          <a href={"#/Tasks/" + task.task_id}>Open task</a>
          {task.attempts.map((a) => (
            <Attempt
              key={a.round_id}
              item={a}
              task={task}
              edit={info.can_adjust}
              refresh={refresh}
            />
          ))}
        </details>
      ))}
      {info.can_rate && (
        <form
          className="row wrap"
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            submit((options) =>
              client.recordRating(
                info.person_id,
                {
                  effective: fields.get("effective"),
                  score: Number(fields.get("rating")),
                  reason: fields.get("reason"),
                  base_version: info.version,
                },
                options,
              ),
            );
          }}
        >
          <Field label="Effective date">
            <input required type="date" name="effective" defaultValue={day} />
          </Field>
          <Field label="Manual rating">
            <input required type="number" name="rating" min={0} max={100} />
          </Field>
          <Field label="Rating reason">
            <input required name="reason" maxLength={500} />
          </Field>
          <Btn type="submit" disabled={blocked}>
            Record rating
          </Btn>
        </form>
      )}
      {notice}
      {info.ratings.length > 0 && (
        <details>
          <summary>Rating history</summary>
          {info.ratings.map((r) => (
            <p key={r.version}>
              {r.effective} · {r.score}/100 · {r.reason}
            </p>
          ))}
        </details>
      )}
    </>
  );
}

export function MemberProfile({ member, performance, work, day, refresh }) {
  return (
    <>
      <a href="#/Members">Members</a>
      <h1>{member.display_name}</h1>
      <span>{member.title}</span>
      {member.introduction && <p>{member.introduction}</p>}
      <h2>Project work</h2>
      <span>
        {member.ongoing} ongoing · {member.visible_ongoing} visible to you
      </span>
      <div className="connectedList">
        {work.map((t) => (
          <a key={t.id} href={"#/Tasks/" + t.id}>
            <strong>{t.title}</strong>
            <span>{t.due_date}</span>
          </a>
        ))}
      </div>
      {member.can_view_attendance && (
        <ShiftSummary person={member.id} name={member.display_name} />
      )}
      {performance && <Timing info={performance} day={day} refresh={refresh} />}
    </>
  );
}
