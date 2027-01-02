import { useEffect, useMemo, useRef, useState } from "react";
import { Btn } from "../form-controls";
import { usePortalSession } from "../session-ui";
import { deviceWriter, reviewEntry, removeEntry } from "./device-journal.mjs";

const unsaved = "Unsaved · Only in this tab";
const recorded = "Saved on this device · not submitted";

function Recovery({ client, scope, row, retire, refresh, disabled, names }) {
  const [draft, set] = useState(null),
    [busy, wait] = useState(false),
    [warning, warn] = useState("");
  const [discarding, discard] = useState(false);
  const controller = useRef(null);
  useEffect(() => {
    controller.current = new AbortController();
    return () => controller.current.abort();
  }, []);

  async function review(submit = false) {
    if (disabled || busy) return;
    wait(true);
    warn("");
    const { signal } = controller.current;
    try {
      const current = await reviewEntry(client, scope, row, signal);
      signal.throwIfAborted();
      if (current.committed) {
        await removeEntry(row);
        retire(row, "The earlier submission was confirmed.");
        return;
      }
      if (!submit || current.task_version !== draft?.task_version) {
        set(current);
        if (submit)
          warn("The task changed again. Review the fields before submitting.");
        return;
      }
      const options = { requestId: current.requestId, signal };
      if (scope.kind === "task")
        await client.editTask(scope.target_id, current.body, options);
      else await client.sendMessage(scope.target_id, current.body, options);
      await removeEntry(row);
      if (!signal.aborted) refresh();
    } catch (e) {
      set(null);
      if (signal.aborted) return;
      if (e.status === 410)
        warn(
          "This draft can no longer be unlocked. Access settings or the device key changed.",
        );
      else
        warn(
          "Unable to confirm the draft. Check your connection and current access before trying again.",
        );
    } finally {
      wait(false);
    }
  }
  async function forget() {
    wait(true);
    try {
      await removeEntry(row);
      retire(row, "Device draft discarded.");
    } catch {
      warn("Could not remove the device draft.");
    } finally {
      wait(false);
    }
  }

  return (
    <fieldset className="stack" disabled={disabled || busy}>
      {discarding ? (
        <>
          <p>Remove this unsent copy from this device?</p>
          <div className="row wrap">
            <Btn onClick={forget}>Remove device copy</Btn>
            <Btn onClick={() => discard(false)}>Keep draft</Btn>
          </div>
        </>
      ) : (
        <>
          {draft ? (
            <>
              {scope.kind === "task" ? (
                <>
                  <p>
                    Draft from version {draft.body.base_version} · Current
                    version {draft.task_version}
                  </p>
                  {draft.task_version !== draft.body.base_version && (
                    <p role="alert">
                      The task has changed. Submitting will replace the fields
                      shown here.
                    </p>
                  )}
                  {Object.entries(draft.body.changes).map(([k, v]) => (
                    <p key={k}>
                      <strong>{k}</strong> · {v || "(clear field)"}
                    </p>
                  ))}
                </>
              ) : (
                <>
                  <p>
                    Send to{" "}
                    {draft.body.audience
                      .map((id) => names.get(id) || "You")
                      .join(", ")}
                  </p>
                  <p style={{ whiteSpace: "pre-wrap" }}>{draft.body.text}</p>
                </>
              )}
              <div className="row wrap">
                <Btn className="primary" onClick={() => review(true)}>
                  {scope.kind === "message"
                    ? "Send device draft"
                    : "Submit device changes"}
                </Btn>
                <Btn onClick={() => set(null)}>Close draft</Btn>
              </div>
            </>
          ) : (
            <Btn onClick={() => review()}>Review device draft</Btn>
          )}
          <Btn onClick={() => discard(true)}>Discard device draft</Btn>
        </>
      )}
      {warning && <p role="alert">{warning}</p>}
    </fieldset>
  );
}

export function useDeviceDraft({
  kind,
  id,
  enabled,
  content,
  refresh,
  names,
  blocked,
}) {
  const { client } = usePortalSession();
  const [status, show] = useState(""),
    [entries, list] = useState([]),
    [durable, retained] = useState(false);
  const [retry, again] = useState(0);
  const storage = useRef(null),
    serial = useRef(0);
  const encoded = content ? JSON.stringify(content) : null;
  // A recovered tab and the original tab must agree on the ID for this exact edit.
  const commandId = useMemo(
    () => (encoded ? crypto.randomUUID() : undefined),
    [encoded],
  );
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const signal = controller.signal;
    const ready = deviceWriter(client, { kind, target_id: id }, signal)
      .then((writer) => {
        if (!signal.aborted) list(writer.entries);
        return writer;
      })
      .catch(() => null);
    storage.current = ready;
    navigator.storage
      ?.persist?.()
      .then((ok) => {
        if (!signal.aborted) retained(ok);
      })
      .catch(() => {});
    return () => {
      controller.abort();
      storage.current = null;
      serial.current++;
    };
  }, [kind, id, enabled, client, retry]);

  async function record(value, requestId) {
    const n = ++serial.current;
    show(value ? unsaved : "");
    const writer = await storage.current;
    if (!writer) return false;
    try {
      await writer.save(value, requestId || commandId);
      if (n === serial.current)
        show(!value ? "" : requestId ? "Checking submission…" : recorded);
      return true;
    } catch {
      if (n === serial.current)
        show(value ? unsaved : "Device copy could not be cleared.");
      return false;
    }
  }

  useEffect(() => {
    if (enabled) record(encoded ? JSON.parse(encoded) : null);
  }, [encoded, enabled, retry]);

  const retire = (row, note) => {
    list((items) => items.filter((x) => x.id !== row.id));
    show(note);
  };
  return {
    commandId,
    async submit(requestId, send) {
      if (!content) return send();
      const stored = await record(content, requestId);
      try {
        const result = await send();
        await record(null);
        return result;
      } catch (e) {
        if (e.status && e.status < 500) await record(content);
        else if (stored) show("Saved on this device · submission unconfirmed");
        throw e;
      }
    },
    clear: () => record(null),
    view: enabled ? (
      <div className="stack">
        {status && <p role="status">{status}</p>}
        {status === unsaved && !blocked && (
          <Btn onClick={() => again((n) => n + 1)}>Retry device storage</Btn>
        )}
        {status === recorded && !durable && (
          <p>
            Browser storage may be cleared. Keep this tab open until you submit.
          </p>
        )}
        {entries.length > 0 && (
          <>
            <h3>Unsent work on this device</h3>
            {entries.map((row) => (
              <Recovery
                key={row.id}
                row={row}
                scope={{ kind, target_id: id }}
                names={names}
                client={client}
                refresh={refresh}
                retire={retire}
                disabled={blocked || !!content}
              />
            ))}
          </>
        )}
      </div>
    ) : null,
  };
}
