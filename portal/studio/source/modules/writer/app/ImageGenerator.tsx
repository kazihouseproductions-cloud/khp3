import { useEffect, useRef, useState } from "react";
import type * as Y from "yjs";
import { imageInputs, linkNote } from "../../../../ai-image.mjs";
import { projectPlacements } from "./projectBoard";
import "./imageGenerator.css";

type Result = { file: string; version: number };
type Job = {
  id: string;
  phase: string;
  result?: Result;
  preview: string;
  error?: string;
};
type Permit = {
  project: string;
  board: string;
  demo: boolean;
  local?: boolean;
  draftOnly?: boolean;
  audience?: string;
  estimate?: string;
};
type Bridge = {
  policy: () => Permit | null;
  save: () => Promise<void>;
  generate: (node: string, id: string, preview: string, input?: ReturnType<typeof imageInputs>) => Promise<Job>;
  status: (id: string) => Promise<Job>;
  image: (ref: Result) => Promise<string>;
};
const bridge = () =>
  (parent as Window & { qStudio?: { moodAI?: Bridge } }).qStudio?.moodAI;
export function useImagePolicy() {
  const [value, set] = useState(() => bridge()?.policy());
  useEffect(() => {
    const read = () => set(bridge()?.policy());
    read();
    parent.addEventListener("khp:ai-policy", read);
    return () => parent.removeEventListener("khp:ai-policy", read);
  }, []);
  return value;
}

export function ImageGenerator({
  doc,
  id,
  policy,
  readOnly,
}: {
  doc: Y.Doc;
  id: string;
  policy?: Permit | null;
  readOnly: boolean;
}) {
  const api = bridge();
  const row = projectPlacements(doc).get(id)!;
  const input = imageInputs(doc, id);
  const editable = !!policy && !readOnly && !!api;
  const [choosing, choose] = useState(false);
  const [job, show] = useState<Job | null>(null);
  const [problem, explain] = useState("");
  const [pending, wait] = useState(false);
  const [retry, check] = useState(0);
  const [versions, browse] = useState(false);
  const [version, pick] = useState(0);
  const [picture, display] = useState("");
  const locked = useRef(false),
    mounted = useRef(false);
  const [, paint] = useState(0);
  const key = String(row?.get("imageJob") || "");
  const result = row?.get("generated") as Result | undefined;
  const current = () =>
    mounted.current &&
    !doc.isDestroyed &&
    projectPlacements(doc).get(id) === row;
  const allowed = () => current() && !!api?.policy() && !readOnly;
  useEffect(() => {
    mounted.current = true;
    const update = () => paint((v) => v + 1);
    doc.on("update", update);
    return () => {
      mounted.current = false;
      doc.off("update", update);
    };
  }, [doc, id]);
  useEffect(() => {
    let done = false;
    display("");
    if (result && api)
      api
        .image({ file: result.file, version: version || result.version })
        .then((url) => {
          if (!done) display(url);
        })
        .catch(() => {
          if (!done) explain("Image version unavailable.");
        });
    return () => {
      done = true;
    };
  }, [result?.file, result?.version, version, api]);
  function set(k: string, v: unknown) {
    if (allowed()) row.set(k, v);
  }
  function move(index: number, delta: number) {
    const ids = input.notes.map((n) => n.id);
    ids.splice(index + delta, 0, ids.splice(index, 1)[0]);
    set("inputOrder", ids);
  }
  function failed(message: string) {
    if (!allowed()) return;
    doc.transact(() => {
      row.set("imageFailure", message);
      row.delete("imageJob");
    });
    explain(message);
    show(null);
  }
  async function attach(saved: Job) {
    if (
      !allowed() ||
      !api ||
      !saved.result ||
      row.get("imageJob") !== saved.id ||
      locked.current
    )
      return;
    locked.current = true;
    wait(true);
    const ref = saved.result;
    try {
      await api.save();
      await api.image(ref);
      if (!allowed() || row.get("imageJob") !== saved.id) return;
      if (imageInputs(doc, id).stamp !== saved.preview) {
        explain(
          "Inputs changed. Restore the reviewed inputs or keep the saved image as an earlier version.",
        );
        return;
      }
      const previous = row.get("generated"),
        before = row.get("imageStamp");
      doc.transact(() => {
        row.set("generated", { file: ref.file, version: ref.version });
        row.set("imageStamp", saved.preview);
        row.delete("imageJob");
        row.delete("imageFailure");
      });
      try {
        await api.save();
      } catch (error) {
        if (allowed())
          doc.transact(() => {
            row.set("imageJob", saved.id);
            if (previous) {
              row.set("generated", previous);
              row.set("imageStamp", before);
            } else {
              row.delete("generated");
              row.delete("imageStamp");
            }
          });
        throw error;
      }
      if (current()) {
        pick(0);
        show(null);
        explain("");
      }
    } catch {
      if (current())
        explain(
          "Image saved. Bring this board up to date and attach the saved image.",
        );
    } finally {
      locked.current = false;
      if (current()) wait(false);
    }
  }
  useEffect(() => {
    if (
      policy?.draftOnly ||
      !editable ||
      !api ||
      !key ||
      pending ||
      job?.phase === "Ready"
    )
      return;
    let stopped = false,
      timer = 0;
    async function poll() {
      try {
        const response = await api!.status(key);
        if (
          stopped ||
          !allowed() ||
          key !== row.get("imageJob") ||
          response.id !== key
        )
          return;
        show(response);
        explain("");
        if (response.phase === "Ready" && response.result) {
          await attach(response);
          return;
        }
        if (response.phase === "Failed") {
          failed(response.error || "Generation failed.");
          return;
        }
        timer = window.setTimeout(poll, 650);
      } catch (error: any) {
        if (stopped || !allowed()) return;
        if (error.status === 404) {
          failed("This request was not saved. Review the prompt again.");
          return;
        }
        show({ id: key, phase: "Checking result", preview: "" });
        explain(
          "Cannot confirm this job yet. Check the existing request again.",
        );
      }
    }
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [key, editable, pending, retry, policy?.draftOnly]);
  async function generate() {
    if (
      !editable ||
      locked.current ||
      key ||
      input.error ||
      !api ||
      !policy ||
      policy.draftOnly ||
      !allowed()
    )
      return;
    const requestId = crypto.randomUUID();
    locked.current = true;
    wait(true);
    explain("");
    show(null);
    doc.transact(() => {
      row.set("imageJob", requestId);
      row.delete("imageFailure");
    });
    try {
      const response = await api.generate(id, requestId, input.stamp!, input);
      if (allowed() && response.id === requestId)
        show(response.phase === "Ready" ? null : response);
    } catch (error: any) {
      if (error.status >= 400 && error.status < 500 && error.status !== 408)
        failed(error.message);
      else if (current()) explain("Checking the saved job before continuing.");
    } finally {
      locked.current = false;
      if (current()) wait(false);
    }
  }
  if (!row) return null;
  const changed = !!result && input.stamp !== row.get("imageStamp");
  const phase = key
    ? job?.phase || (pending ? "Saving board" : "Checking result")
    : row.get("imageFailure")
      ? "Failed"
      : result
        ? "Ready"
        : "";
  return (
    <div data-board-control="" className="pm-generate">
      <div className="genLine">
        <strong>Generate image</strong>
        <span role="status">{phase}</span>
      </div>
      <div
        className="genBody"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        {result && (
          <>
            {picture && (
              <img
                src={picture}
                alt={"Generated study, version " + (version || result.version)}
                draggable={false}
              />
            )}
            <div className="genLine">
              {picture && (
                <a href={picture} target="_blank" rel="noopener noreferrer">
                  Open
                </a>
              )}
              <button
                type="button"
                aria-expanded={versions}
                onClick={() => browse(!versions)}
              >
                Versions
              </button>
              {versions && (
                <select
                  aria-label="Image version"
                  value={version || result.version}
                  onChange={(e) => pick(+e.target.value)}
                >
                  {Array.from(
                    { length: result.version },
                    (_, i) => result.version - i,
                  ).map((v) => (
                    <option key={v} value={v}>
                      v{v}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {changed && <strong>Inputs changed</strong>}
          </>
        )}
        {editable && policy ? (
          <>
            <button
              type="button"
              aria-expanded={choosing}
              onClick={() => choose(!choosing)}
            >
              Choose notes
            </button>
            {choosing && (
              <div className="genChoices">
                {input.available.length ? (
                  input.available.map((n) => (
                    <label key={n.id}>
                      <input
                        type="checkbox"
                        checked={input.notes.some((x) => x.id === n.id)}
                        onChange={(e) =>
                          linkNote(doc, id, n.id, !e.target.checked)
                        }
                      />
                      {n.raw.slice(0, 80) || "Empty note"}
                    </label>
                  ))
                ) : (
                  <span>Add a note to this board first.</span>
                )}
              </div>
            )}
            {input.notes.map((n, i) => (
              <div key={n.id}>
                <div className="genLine">
                  <span>
                    {i + 1}.{" "}
                    {n.text?.slice(0, 32) ||
                      (n.merged ? "Imported note" : "Missing text")}
                  </span>
                  <button
                    type="button"
                    disabled={!i}
                    aria-label={"Move input " + (i + 1) + " up"}
                    onClick={() => move(i, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={i === input.notes.length - 1}
                    aria-label={"Move input " + (i + 1) + " down"}
                    onClick={() => move(i, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    aria-label={"Remove input " + (i + 1)}
                    onClick={() => linkNote(doc, id, n.id, true)}
                  >
                    ×
                  </button>
                </div>
                {n.merged && (
                  <label>
                    Select text from imported note
                    <textarea
                      readOnly
                      value={n.raw}
                      onSelect={(e) => {
                        const { selectionStart: from, selectionEnd: to } =
                          e.currentTarget;
                        if (to > from)
                          set("excerpts", {
                            ...(row.get("excerpts") as object),
                            [n.id]: { from, to, stamp: n.stamp },
                          });
                      }}
                    />
                  </label>
                )}
              </div>
            ))}
            {input.error ? (
              <span role="status">{input.error}</span>
            ) : (
              <label>
                Prompt<output>{input.prompt}</output>
              </label>
            )}
            <label>
              Style instructions{" "}
              <textarea
                rows={2}
                maxLength={600}
                placeholder="Optional"
                value={input.style}
                onChange={(e) => set("stylePrompt", e.target.value)}
              />
            </label>
            <div className="genLine">
              <label>
                Aspect ratio
                <select
                  value={input.aspect}
                  onChange={(e) => set("aspect", e.target.value)}
                >
                  {["1:1", "3:2", "2:3"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label>
                Quality
                <select
                  value={input.quality}
                  onChange={(e) => set("quality", e.target.value)}
                >
                  {["Standard", "High"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
            </div>
            {policy.draftOnly ? (
              <span>
                Prepare your prompt here. Image generation requires a connected
                AI service.
              </span>
            ) : (
              <span>
                Estimate · {policy.estimate}
                <br />
                File access · {policy.audience}
              </span>
            )}
            {policy.local && !policy.draftOnly && <span>Generate locally from the connected notes.</span>}
            {!policy.local && !policy.demo && !policy.draftOnly && (
              <span>Generation sends this prompt and style to OpenAI.</span>
            )}
            {policy.draftOnly ? (
              <button type="button" className="genAction" disabled>
                Generate
              </button>
            ) : key && job?.phase === "Ready" ? (
              <>
                <button
                  type="button"
                  disabled={pending || input.stamp !== job.preview}
                  onClick={() => attach(job)}
                >
                  Attach saved image
                </button>
                {input.stamp !== job.preview && (
                  <button
                    type="button"
                    onClick={() => {
                      row.delete("imageJob");
                      show(null);
                      explain("The previous image remains in project files.");
                    }}
                  >
                    Keep in project files
                  </button>
                )}
              </>
            ) : key && job?.phase === "Checking result" ? (
              <button type="button" onClick={() => check((n) => n + 1)}>
                Check result
              </button>
            ) : (
              <button
                type="button"
                className="genAction"
                disabled={!!input.error || !!key || pending}
                onClick={generate}
              >
                {result ? "Regenerate" : "Generate"}
              </button>
            )}
          </>
        ) : (
          !result && <span>Image creation is unavailable.</span>
        )}
        {(problem || row.get("imageFailure")) && (
          <span role="alert">{problem || String(row.get("imageFailure"))}</span>
        )}
      </div>
    </div>
  );
}
