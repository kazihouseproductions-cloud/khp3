import { useEffect, useState } from "react";
import { usePortalSession, accessProblem } from "../session-ui";
import { Field } from "../form-controls";
import { allPages } from "./client.mjs";
import { useCommand } from "./tasks";

export function PanelImage({ image, caption }) {
  const { client } = usePortalSession();
  const [bytes, set] = useState(null),
    [open, show] = useState(false),
    [error, warn] = useState("");
  useEffect(() => {
    if (!open) return;
    const ac = new AbortController(),
      signal = ac.signal;
    let url;
    async function read() {
      const info = await client.getFileVersion(
        image.file_id,
        image.version_id,
        { signal },
      );
      if (!info.still || info.byte_count > 33554432) throw new Error();
      const response = await fetch(
        "/api/v1/files/" +
          image.file_id +
          "/versions/" +
          image.version_id +
          "/content",
        { cache: "no-store", signal, redirect: "error" },
      );
      if (
        !response.ok ||
        Number(response.headers.get("Content-Length")) !== info.byte_count
      )
        throw new Error();
      const blob = await response.blob();
      if (blob.size !== info.byte_count || signal.aborted) return;
      url = URL.createObjectURL(
        blob.slice(
          0,
          blob.size,
          info.still.format === "PNG" ? "image/png" : "image/jpeg",
        ),
      );
      set(url);
    }
    set(null);
    warn("");
    read().catch(() => {
      if (!signal.aborted) warn("Panel image unavailable.");
    });
    return () => {
      ac.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [client, open, image.file_id, image.version_id]);
  return (
    <details onToggle={(e) => show(e.currentTarget.open)}>
      <summary>Panel image</summary>
      {error && <p role="alert">{error}</p>}
      {open && bytes && (
        <img
          style={{ maxWidth: "100%", maxHeight: "60vh", objectFit: "contain" }}
          src={bytes}
          alt={caption || "Storyboard panel"}
        />
      )}
    </details>
  );
}

export function ImagePlacement({ doc, source, sequence, enabled, onPlacement }) {
  const { client } = usePortalSession();
  const [data, set] = useState(null),
    [problem, warn] = useState(""),
    [saved, notify] = useState(false);
  const { submit, blocked, notice } = useCommand((receipt) => {
    // HTTP may return before the room has advanced. A revision taken at
    // the previous sequence would miss the placement or fail as stale.
    const target = receipt.sequence ?? sequence + 1;
    notify(target);
    onPlacement?.(target);
  });
  useEffect(() => {
    const ac = new AbortController(),
      signal = ac.signal;
    Promise.all([
      allPages(
        client.listBindings.bind(null, doc.id),
        { revision_id: source.revision_id, source_id: source.id, slot: "panel_image" },
        signal,
      ),
      doc.can_bind
        ? allPages(client.listResources, { space_id: doc.space_id }, signal)
        : [],
    ])
      .then(([[pin], files]) => {
        if (!signal.aborted) set({ pin, files: files.filter((f) => f.still) });
      })
      .catch((e) => {
        if (!signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [
    client,
    doc.id,
    doc.can_bind,
    doc.space_id,
    source.id,
    source.revision_id,
  ]);
  if (problem) return <p role="alert">{problem}</p>;
  if (!data) return null;
  return (
    <>
      {data.pin && (
        <span>
          Saved panel image · {data.pin.name} ·{" "}
          {data.pin.version_id.slice(0, 8)}
        </span>
      )}
      {doc.can_bind &&
        (data.files.length ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const id = new FormData(e.currentTarget).get("version"),
                file = data.files.find((f) => f.head === id);
              if (!file) return;
              notify(false);
              submit((opts) =>
                client.bindMedia(
                  doc.id,
                  {
                    slot: "panel_image",
                    revision_id: source.revision_id,
                    source_id: source.id,
                    sequence,
                    generation: doc.generation,
                    file_id: file.id,
                    version_id: file.head,
                    change_id: opts.requestId,
                  },
                  opts,
                ),
              );
            }}
          >
            <fieldset disabled={!enabled || blocked} className="stack">
              <Field label="Project image">
                <select name="version" aria-label="Project image" required>
                  <option value="">Choose a verified still</option>
                  {data.files.map((f) => (
                    <option key={f.head} value={f.head}>
                      {f.name} · {f.still.width}×{f.still.height}
                    </option>
                  ))}
                </select>
              </Field>
              <button type="submit">Place on panel</button>
            </fieldset>
            {notice}
            {!!saved && sequence < saved && <p role="status">Syncing placement…</p>}
            {!!saved && sequence >= saved && (
              <p role="status">
                Placement accepted. Save a revision to pin it.
              </p>
            )}
          </form>
        ) : (
          <p>Upload a verified project image to place it here.</p>
        ))}
    </>
  );
}
