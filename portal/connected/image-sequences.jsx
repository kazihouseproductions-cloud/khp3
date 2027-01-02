import { useEffect, useState } from "react";
import { Field } from "../form-controls";
import { usePortalSession, accessProblem } from "../session-ui";
import { useCommand } from "./tasks";
import { allPages } from "./client.mjs";

function numbered(file) {
  const m = /^(.*?)([0-9]+)\.(png|jpe?g)$/i.exec(file.name);
  if (!file.still || !m || Number(m[2]) > 999999999) return [];
  return [{ ...file, prefix: m[1], frame: Number(m[2]) }];
}

function SequenceForm({ space, files, items, refresh }) {
  const { client } = usePortalSession();
  const { submit, blocked, notice } = useCommand(refresh);
  const [ids, pick] = useState([]),
    [policy, choose] = useState("reject");
  const rows = files.flatMap(numbered).sort((a, b) => a.frame - b.frame);
  const selection = rows.filter((f) => ids.includes(f.head));
  const start = selection[0]?.frame,
    end = selection.at(-1)?.frame;
  const gaps = [],
    numbers = new Set(selection.map((f) => f.frame));
  if (end - start < 2000)
    for (let i = start; i <= end; i++) if (!numbers.has(i)) gaps.push(i);
  const mixed = selection.some(
    (f) =>
      f.prefix !== selection[0].prefix ||
      JSON.stringify(f.still) !== JSON.stringify(selection[0].still),
  );
  if (rows.length < 2)
    return (
      <p>
        Upload at least two numbered, verified PNG or JPEG stills to create a
        sequence.
      </p>
    );
  const error = mixed
    ? "Use matching names, dimensions, format, color profile and alpha."
    : numbers.size !== selection.length
      ? "A frame number appears twice."
      : end - start >= 2000
        ? "Choose a range of at most 2,000 frames."
        : "";
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const [fps_n, fps_d] = f.get("rate").split("/").map(Number);
        submit((opts) =>
          client.createImageSequence(
            space,
            {
              label: f.get("label"),
              previous: f.get("previous") || null,
              gap_policy: policy,
              color_policy: "srgb",
              fps_n,
              fps_d,
              frames: selection.map((r) => ({
                frame: r.frame,
                file_id: r.id,
                version_id: r.head,
              })),
            },
            opts,
          ),
        );
      }}
    >
      <fieldset disabled={blocked} className="stack">
        <legend>Group numbered frames</legend>
        <Field label="Sequence name">
          <input name="label" required maxLength={120} />
        </Field>
        <Field label="Frame rate">
          <select name="rate" aria-label="Frame rate" defaultValue="24/1">
            {[
              "12/1",
              "24000/1001",
              "24/1",
              "25/1",
              "30000/1001",
              "30/1",
              "48/1",
              "50/1",
              "60/1",
            ].map((r) => (
              <option key={r} value={r}>
                {r.replace(/\/1$/, "")} fps
              </option>
            ))}
          </select>
        </Field>
        {!!items.length && (
          <Field label="Revises">
            <select name="previous" aria-label="Revises">
              <option value="">New sequence</option>
              {items
                .filter((item) => !items.some((r) => r.previous === item.id))
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label} · {item.id.slice(0, 8)}
                  </option>
                ))}
            </select>
          </Field>
        )}
        {rows.map((r) => (
          <label key={r.head} className="connectedCheck">
            <input
              type="checkbox"
              aria-label={"Frame " + r.frame}
              checked={ids.includes(r.head)}
              onChange={(e) => {
                pick(
                  e.target.checked
                    ? [...ids, r.head]
                    : ids.filter((id) => id !== r.head),
                );
                choose("reject");
              }}
            />
            {r.frame} · {r.name} · {r.still.width}×{r.still.height}{" "}
            {r.still.alpha ? " · RGBA" : " · RGB"}
          </label>
        ))}
        {!!selection.length && (
          <p>
            {selection.length} selected · Frames {start}–{end} · sRGB, including
            untagged images
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {!!gaps.length && (
          <>
            <p role="alert">Missing frames · {gaps.join(", ")}</p>
            <Field label="Missing frame action">
              <select
                value={policy}
                aria-label="Missing frame action"
                onChange={(e) => choose(e.target.value)}
              >
                <option value="reject">Correct the selection</option>
                <option value="hold">Hold the previous frame</option>
                <option value="blank">Insert a blank</option>
              </select>
            </Field>
          </>
        )}
        <button
          type="submit"
          disabled={
            selection.length < 2 ||
            !!error ||
            (!!gaps.length && policy === "reject")
          }
        >
          Confirm image sequence
        </button>
      </fieldset>
      {notice}
    </form>
  );
}

export function ImageSequences({ space, files, canUpload }) {
  const { client } = usePortalSession();
  const [items, set] = useState(null),
    [error, warn] = useState(""),
    [open, show] = useState(false),
    [v, bump] = useState(0);
  useEffect(() => {
    if (!open) return;
    const ac = new AbortController();
    set(null);
    warn("");
    allPages(
      client.listResources,
      { space_id: space, kind: "image_sequence" },
      ac.signal,
    )
      .then((rows) => {
        if (!ac.signal.aborted) set(rows);
      })
      .catch((e) => {
        if (!ac.signal.aborted) warn(accessProblem(e));
      });
    return () => ac.abort();
  }, [client, space, v, open]);
  return (
    <details onToggle={(e) => show(e.currentTarget.open)}>
      <summary>Image sequences</summary>
      {error && <p role="alert">{error}</p>}
      {items && (
        <>
          {items.map((row) => (
            <section key={row.id}>
              <h3>
                {row.label} · {row.first_frame}–{row.last_frame}
              </h3>
              <p>
                {row.fps_n / row.fps_d} fps · {row.still.width}×
                {row.still.height} · sRGB · {row.gap_policy} ·{" "}
                {row.id.slice(0, 8)}
              </p>
            </section>
          ))}
          {canUpload && (
            <SequenceForm
              files={files}
              items={items}
              space={space}
              refresh={() => bump((n) => n + 1)}
            />
          )}
        </>
      )}
    </details>
  );
}
