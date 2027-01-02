import { useState, useEffect } from "react";
import { Field, Btn } from "../form-controls";
import { usePortalSession, accessProblem } from "../session-ui";
import { clock41 } from "../studio/source/modules/schedule41";
import { allPages } from "./client.mjs";
import { useCommand } from "./tasks";

function Schedule({ doc, source, current, refresh }) {
  const { client } = usePortalSession();
  const [preview, show] = useState(null),
    [error, warn] = useState(""),
    [loading, busy] = useState(false),
    [cancel, ask] = useState(false);
  const { submit, blocked, notice } = useCommand(refresh);
  const published = current && !current.cancelled;
  async function propose(e) {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    busy(true);
    warn("");
    try {
      show(
        await client.saveShootCall(doc.id, source.id, {
          intent: "preview",
          base_version: doc.version,
          revision_id: source.revision_id,
          document_id: doc.id,
          source_id: source.id,
          call_version: current?.version || null,
          calendar_id: current?.calendar_id || null,
          day: values.get("day"),
          wall_time: values.get("time"),
          zone: values.get("zone"),
          minutes: Number(values.get("minutes")),
          shoot_order: Number(values.get("order")),
        }),
      );
    } catch (e) {
      warn(accessProblem(e));
    } finally {
      busy(false);
    }
  }
  return (
    <details>
      <summary>
        {published ? "Move or cancel call" : "Schedule shooting call"}
      </summary>
      <form hidden={!!preview} onSubmit={propose}>
        <fieldset disabled={blocked || loading} className="stack">
          <Field label="Shoot day">
            <input
              type="date"
              name="day"
              required
              defaultValue={current?.day}
            />
          </Field>
          <Field label="Call time">
            <input
              type="time"
              name="time"
              required
              defaultValue={current?.wall_time || "09:00"}
            />
          </Field>
          <Field label="Shoot timezone">
            <input
              name="zone"
              required
              defaultValue={current?.zone || "Asia/Dhaka"}
            />
          </Field>
          <Field label="Shoot minutes">
            <input
              type="number"
              name="minutes"
              required
              min="1"
              max="1440"
              defaultValue={current?.minutes || 60}
            />
          </Field>
          <Field label="Shoot order">
            <input
              type="number"
              name="order"
              required
              min="1"
              max="1000000"
              defaultValue={current?.shoot_order || 1}
            />
          </Field>
          <button type="submit">Review shooting call</button>
          {published && (
            <Btn
              onClick={() =>
                cancel
                  ? submit((opts) =>
                      client.cancelShootCall(
                        doc.id,
                        source.id,
                        { base_version: current.version },
                        opts,
                      ),
                    )
                  : ask(true)
              }
            >
              {cancel ? "Confirm cancellation" : "Cancel shooting call"}
            </Btn>
          )}
          {cancel && <Btn onClick={() => ask(false)}>Keep call</Btn>}
        </fieldset>
      </form>
      {preview && (
        <section>
          <h3>{preview.title}</h3>
          <ul>
            {preview.effects.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
          <div className="row wrap">
            <Btn disabled={blocked} onClick={() => show(null)}>
              Back to schedule
            </Btn>
            <Btn
              disabled={blocked}
              onClick={() =>
                submit((opts) =>
                  client.saveShootCall(
                    doc.id,
                    source.id,
                    {
                      intent: "confirm",
                      base_version: preview.base_version,
                      review_id: preview.review_id,
                    },
                    opts,
                  ),
                )
              }
            >
              Publish shooting call
            </Btn>
          </div>
        </section>
      )}
      {error && <p role="alert">{error}</p>}
      {notice}
    </details>
  );
}

export function ShootingCalls({ doc, source, choose }) {
  const { client } = usePortalSession();
  const [items, set] = useState(null),
    [version, bump] = useState(0),
    [error, warn] = useState("");
  useEffect(() => {
    const ac = new AbortController();
    allPages(
      client.listShootCalls.bind(null, doc.id),
      { include_cancelled: doc.can_schedule },
      ac.signal,
    )
      .then((rows) => {
        if (!ac.signal.aborted) set(rows);
      })
      .catch((e) => {
        if (!ac.signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client, doc.id, doc.can_schedule, version]);
  if (error) return <p role="alert">{error}</p>;
  if (!items) return null;
  const calls = items.filter((c) => !c.cancelled);
  return (
    <section className="stack">
      <h3>Shooting calls</h3>
      {!calls.length && <span>No scheduled calls.</span>}
      {calls.map((c) => {
        const [hour, minute] = c.wall_time.split(":").map(Number);
        return (
          <Btn key={c.id} onClick={() => choose(c.source_id)}>
            {c.shoot_order} · {c.day} · {clock41(hour * 60 + minute)} {c.zone} ·{" "}
            {c.minutes} min · {c.label || c.kind}
          </Btn>
        );
      })}
      {source && doc.can_schedule && (
        <Schedule
          key={source.id}
          doc={doc}
          source={source}
          current={items.find((c) => c.source_id === source.id)}
          refresh={() => {
            set(null);
            bump((v) => v + 1);
          }}
        />
      )}
    </section>
  );
}
