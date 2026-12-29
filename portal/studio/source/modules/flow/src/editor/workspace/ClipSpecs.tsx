import { retime } from "../timeline/trim";
import { RotateCcw, SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Clip, Edit, Project } from "../project/types";
import { currentVersion, timecode } from "../project/types";
import {
  defaultClipSpec,
  readClipSpec,
  writeClipSpec,
  type ClipSpec,
} from "../project/clipSpecs";
import { stageColor, stageLabel } from "../project/workflow";
import ShotLabel from "../review/ShotLabel";

export default function ClipSpecs({
  project,
  playhead,
  clip,
  edit,
  author,
  notify,
  onPreview,
  magnetic = true,
  visibility,
  readOnly = false,
}: {
  project: Project;
  playhead: number;
  clip?: Clip;
  edit: Edit;
  author: string;
  notify: (text: string) => void;
  onPreview?: (value: { clipId: string; value: ClipSpec } | null) => void;
  magnetic?: boolean;
  visibility?: React.ReactNode;
  readOnly?: boolean;
}) {
  const saved = readClipSpec(project, clip?.id);
  const [values, setValues] = useState(saved);
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const drag = useRef<{
    key: keyof ClipSpec;
    x: number;
    y: number;
    value: number;
  } | null>(null);
  const signature = JSON.stringify(saved);
  useEffect(() => {
    setValues(JSON.parse(signature));
  }, [clip?.id, signature]);
  useEffect(() => {
    onPreview?.(null);
    return () => onPreview?.(null);
  }, [clip?.id, onPreview]);
  if (!clip)
    return (
      <div className="sf-specs-empty">
        <SlidersHorizontal size={28} />
        <strong>Select a clip</strong>
        <p>Adjust its picture, opacity, and fade transitions here.</p>
      </div>
    );
  const selected = clip;
  const locked =
    readOnly ||
    project.layers.some(
      (layer) => layer.id === selected.layerId && layer.locked,
    );
  const version = currentVersion(selected);
  function update(key: keyof ClipSpec, value: number) {
    const next = { ...valuesRef.current, [key]: value };
    valuesRef.current = next;
    setValues(next);
    onPreview?.({ clipId: selected.id, value: next });
  }
  function apply(next: ClipSpec) {
    if (locked || JSON.stringify(saved) === JSON.stringify(next)) {
      onPreview?.(null);
      return;
    }
    try {
      const accepted = edit(
        "Clip adjusted",
        `Adjusted ${selected.name}`,
        (draft) => {
          if (!draft.clips.some((item) => item.id === selected.id))
            throw new Error("Select the clip again.");
          writeClipSpec(draft, selected.id, next);
          const target = draft.clips.find((item) => item.id === selected.id)!;
          target.editor = author;
          target.edited = Date.now();
        },
        false,
        selected.id,
      );
      if (!accepted) setValues(saved);
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Could not save clip settings.",
      );
      setValues(saved);
    } finally {
      onPreview?.(null);
    }
  }
  function field(
    key: keyof ClipSpec,
    label: string,
    min: number,
    max: number,
    step = 1,
    suffix = "",
  ) {
    return (
      <label className="sf-specs-field" key={key}>
        <span
          className="sf-scrub-label"
          title="Drag left / right or up / down to adjust"
          onPointerDown={(event) => {
            if (locked) return;
            event.preventDefault();
            drag.current = {
              key,
              x: event.clientX,
              y: event.clientY,
              value: valuesRef.current[key],
            };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const start = drag.current;
            if (!start || start.key !== key) return;
            const delta = event.clientX - start.x + start.y - event.clientY;
            update(
              key,
              Math.min(
                max,
                Math.max(
                  min,
                  Math.round((start.value + delta * step) / step) * step,
                ),
              ),
            );
          }}
          onPointerUp={(event) => {
            if (!drag.current) return;
            drag.current = null;
            if (event.currentTarget.hasPointerCapture(event.pointerId))
              event.currentTarget.releasePointerCapture(event.pointerId);
            apply(valuesRef.current);
          }}
          onPointerCancel={() => {
            drag.current = null;
            setValues(saved);
            onPreview?.(null);
          }}
        >
          {label}
        </span>
        <span className="sf-specs-number">
          <input
            type="number"
            aria-label={label}
            min={min}
            max={max}
            step={step}
            disabled={locked}
            value={values[key]}
            onChange={(e) =>
              update(
                key,
                Math.min(max, Math.max(min, e.target.valueAsNumber || 0)),
              )
            }
            onBlur={() => apply(valuesRef.current)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.currentTarget.blur();
              }
            }}
          />
          {suffix && <small>{suffix}</small>}
        </span>
        <input
          className="sf-specs-slider"
          type="range"
          aria-label={`${label} slider`}
          min={min}
          max={max}
          step={step}
          disabled={locked}
          value={values[key]}
          onChange={(e) => update(key, Number(e.target.value))}
          onPointerUp={() => apply(valuesRef.current)}
          onKeyUp={() => apply(valuesRef.current)}
        />
      </label>
    );
  }
  return (
    <section className="sf-clip-specs" aria-label="Clip specifications">
      <header>
        <strong title={clip.name}>{clip.name||"Picture"}</strong>
        {visibility}
        <button
          type="button"
          aria-label="Reset clip adjustments"
          title="Reset adjustments"
          disabled={locked}
          onClick={() => {
            setValues({ ...defaultClipSpec });
            apply({ ...defaultClipSpec });
          }}
        >
          <RotateCcw size={16} />
        </button>
      </header>
      {locked && (
        <p className="sf-specs-notice">
          {readOnly
            ? "Switch to Edit mode to adjust the picture."
            : "Unlock this layer to change its picture."}
        </p>
      )}
      {selected.layerId!=="parent" && !readOnly && (
        <button type="button" className="sf-pin-at" disabled={locked||playhead<selected.start||playhead>=selected.start+selected.length}
          title="Move playhead over this clip, or use Shift + L at the pointer"
          onClick={()=>edit("Move pin","Changed clip connection",draft=>{
            const target=draft.clips.find(c=>c.id===selected.id)
            if(target)target.anchorOffset=playhead-target.start
          },true,selected.id)}>Set pin at playhead · Shift L</button>
      )}
      {version && (
        <label className="sf-clip-speed">
          Speed{" "}
          <select
            disabled={locked}
            value={clip.speed ?? 1}
            onChange={(e) => {
              const speed = +e.target.value;
              try {
                edit(
                  "Clip speed",
                  "Changed " + selected.name + " to " + speed * 100 + "%",
                  (p) => retime(p, selected.id, speed, magnetic, author),
                  true,
                  selected.id,
                );
              } catch (err) {
                notify(String(err));
              }
            }}
          >
            {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n * 100}%
              </option>
            ))}
          </select>{" "}
          <small>{timecode(clip.length)}</small>
        </label>
      )}
      {field("scale", "Scale", 1, 800, 1, "%")}
      <div className="sf-specs-pair">
        {field("x", "Position X", -200, 200, 1, "%")}
        {field("y", "Position Y", -200, 200, 1, "%")}
      </div>
      {field("rotation", "Rotation", -360, 360, 1, "°")}
      <details><summary>Crop</summary>{['Top','Right','Bottom','Left'].map(k=><div key={k}>{field(('crop'+k) as keyof ClipSpec,k,0,99,1,'%')}</div>)}</details>
      {field("opacity", "Opacity", 0, 100, 1, "%")}
      <h3>Transitions</h3>
      <p className="sf-specs-hint">
        Fade at the beginning or end of this clip.
      </p>
      <div className="sf-specs-presets">
        {[
          ["Cut", 0],
          ["Quick fade", 0.25],
          ["Soft fade", 0.75],
        ].map(([label, seconds]) => (
          <button
            key={label}
            type="button"
            disabled={locked}
            onClick={() => {
              const next = {
                ...values,
                fadeIn: Number(seconds),
                fadeOut: Number(seconds),
              };
              setValues(next);
              apply(next);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <label>Transition <select disabled={locked} value={values.transition46} onChange={e=>apply({...values,transition46:+e.target.value})}>{['Fade through black','Crossfade','Wipe left','Wipe right','Circle in','Circle out'].map((v,i)=><option key={v} value={i}>{v}</option>)}</select></label>
      <small>Drag the top corners of a clip to set timing. Blends use available adjacent footage.</small>
      {field("fadeIn", "Fade in", 0, Math.min(30, clip.length / 2), 0.05, "s")}
      {field(
        "fadeOut",
        "Fade out",
        0,
        Math.min(30, clip.length / 2),
        0.05,
        "s",
      )}
      <details className="sf-specs-details">
        <summary>Source details</summary>
        <p>{version?.filename}</p>
        <dl>
          <dt>Source size</dt>
          <dd>
            {version?.width || "—"} × {version?.height || "—"}
          </dd>
          <dt>Source in</dt>
          <dd>{timecode(clip.offset)}</dd>
          <dt>Source out</dt>
          <dd>{timecode(clip.offset + clip.length)}</dd>
        </dl>
      </details>
    </section>
  );
}
