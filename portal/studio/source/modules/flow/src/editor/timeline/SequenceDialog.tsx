import { useEffect, useRef, useState } from "react";
import type { Edit, Project } from "../project/types";
import { resequenceShots } from "./shotNaming";
export function SequenceDialog({
  project,
  ids,
  playhead,
  edit,
  close,
  rename,
}: {
  project: Project;
  ids: string[];
  playhead: number;
  edit: Edit;
  close: () => void;
  rename: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const selected = project.clips
    .filter((c) => ids.includes(c.id))
    .sort((a, b) => a.start - b.start);
  const match = selected[0]?.name.match(/(\d+[a-z]*)[_-](\d+)/i);
  const [mode, setMode] = useState(
      rename ? "manual" : ids.length ? "continue" : "reset",
    ),
    [scene, setScene] = useState(match?.[1] || "1"),
    [first, setFirst] = useState(rename ? match?.[2] || "1" : "1");
  const [suffix, setSuffix] = useState(
    rename ? selected[0]?.name.match(/\d\s+([a-z]+)$/i)?.[1] || "" : "",
  );
  const clips =
    mode === "reset"
      ? project.clips
          .filter(
            (c) =>
              !c.parentId &&
              c.layerId === "parent" &&
              c.start + c.length > playhead,
          )
          .sort((a, b) => a.start - b.start)
      : selected;
  const apply = (draft: Project) =>
    resequenceShots(
      draft,
      clips.map((c) => c.id),
      mode === "current" ? match?.[1] || "1" : mode === "manual" ? scene : "1",
      mode === "manual" || mode === "current" ? Number(first) : 1,
      mode === "current" ? "manual" : mode,
      rename ? suffix : "",
    );
  const copy = {
    ...project,
    clips: project.clips.map((c) => ({ ...c })),
    shots: { ...project.shots },
  };
  let error = "";
  try {
    apply(copy);
  } catch (e) {
    error = (e as Error).message;
  }
  return (
    <dialog
      ref={ref}
      className="sf-studio-dialog sf-numbering"
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (
            !error &&
            edit("Sequence", "Renumbered selected shots", apply, true)
          )
            close();
        }}
      >
        <strong>Sequence · {clips.length} selected</strong>
        <select
          aria-label="Numbering"
          value={mode}
          onChange={(e) => setMode(e.target.value)}
        >
          <option value="continue">Continue from previous shot</option>
          <option value="new">Start a new scene</option>
          <option value="manual">Custom scene and shot</option>
          <option value="current">Current scene · renumber shots</option>
          <option value="reset">Sequence all scenes from playhead</option>
        </select>
        {mode === "reset" && (
          <p>
            Renumber the current shot and following shots. Each scene change
            starts a new number at shot 1.
          </p>
        )}
        {(mode === "manual" || mode === "current") && (
          <div>
            <label hidden={mode === "current"}>
              Scene{" "}
              <input
                value={scene}
                maxLength={10}
                onChange={(e) => setScene(e.target.value.toUpperCase())}
              />
            </label>{" "}
            <label>
              First shot{" "}
              <input
                type="number"
                min={1}
                value={first}
                onChange={(e) => setFirst(e.target.value)}
              />
            </label>
          </div>
        )}
        {rename && mode === "manual" && (
          <label>
            Shot suffix
            <input
              value={suffix}
              placeholder="B, C, D…"
              maxLength={6}
              onChange={(e) =>
                setSuffix(e.target.value.replace(/[^a-z]/gi, "").toUpperCase())
              }
            />
          </label>
        )}
        {error ? (
          <p role="alert" style={{ color: "#ad3740" }}>
            {error}
          </p>
        ) : (
          <div style={{ maxHeight: "36vh", overflow: "auto" }}>
            {clips.map((c) => (
              <p key={c.id}>
                {c.name} → <b>{copy.clips.find((o) => o.id === c.id)?.name}</b>
              </p>
            ))}
          </div>
        )}
        <div>
          <button type="button" onClick={close}>
            Cancel
          </button>{" "}
          <button className="sf-primary" disabled={!!error}>
            Apply
          </button>
        </div>
      </form>
    </dialog>
  );
}
