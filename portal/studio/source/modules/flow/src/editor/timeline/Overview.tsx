import {
  Check,
  Clapperboard,
  Layers3,
  Pipette,
  UserRound,
  X,
} from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import {
  type Clip,
  currentVersion,
  type Layer,
  type Project,
} from "../project/types";
import { stageDefinitions, stageColor, stageLabel } from "../project/workflow";
import { reviewAuthorColor } from "../review/reviewCommon";
import { DesignIcon } from "../ui/DesignIcon";
import OverviewBar, { type TimeRange } from "./OverviewBar";
import { sceneColor, sceneLabel } from "./sceneColors";
import { fps, shotColumns } from "./timelineEdits";
import {
  uploaderKey,
  uploaderLabel,
  type useOverviewPalette,
} from "./useOverviewPalette";

const modes = ["Scene", "Stage", "Uploaded by"] as const;
type Mode = (typeof modes)[number];
const modeIcons = {
  Scene: Clapperboard,
  Stage: Layers3,
  "Uploaded by": UserRound,
};
const paletteCategory = {
  Scene: "scene",
  Stage: "stage",
  "Uploaded by": "uploader",
} as const;

function category(clip: Clip, mode: Mode, project?: Project) {
  const version = currentVersion(clip);
  if (mode === "Uploaded by") {
    return { key: uploaderKey(version), label: uploaderLabel(version) };
  }
  if (mode === "Scene") {
    const label = sceneLabel(clip.name);
    return { key: label, label };
  }
  const key = version?.stage ?? "Not Set";
  return { key, label: stageLabel(key, project) };
}

// Use the real timeline origin and preserve gaps in free placement mode.
function overviewRanges(clips: Clip[], _layerId: string | undefined) {
  const last = Math.max(0, ...clips.map((clip) => Math.round((clip.start + clip.length) * fps)));
  return last ? [{ first: 0, last, start: 0, end: last }] : [];
}
function overviewPosition(ranges: TimeRange[], time: number) {
  const tick = Math.round(time * fps);
  const range = ranges.find((r) => tick < r.last);
  return range
    ? range.start + Math.max(0, tick - range.first)
    : (ranges.at(-1)?.end ?? 0);
}

export default function Overview({
  clips,
  layers,
  time,
  palette,
  project,
  onSeek,
}: {
  clips: Clip[];
  layers: Layer[];
  time: number;
  palette: ReturnType<typeof useOverviewPalette>;
  project?: Project;
  onSeek: (time: number) => void;
}) {
  const [date,setDate]=useState(""),[period,setPeriod]=useState("all"),[eventType,setEventType]=useState("upload");
  function inRange(c:Clip){
    if(period==="all")return true;
    const v=currentVersion(c),at=eventType==="done"?v?.submittedAt:v?.created;
    if(!at)return false;
    if(period==="day")return !date||new Date(at).toDateString()===new Date(date+"T00:00:00").toDateString();
    return Date.now()-at<=Number(period)*86400000;
  }
  const [mode, setMode] = useState<Mode>("Stage");
  const [layerId, setLayerId] = useState("parent");
  const layer = layers.find((item) => item.id === layerId) ?? layers[0];
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const displayClips = useMemo(() => {
    const columns = new Map(shotColumns(clips).map((clip) => [clip.id, clip]));
    // Preserve the timeline's stacking order even when a shot column is expanded.
    return clips.map((clip) => columns.get(clip.id) ?? clip);
  }, [clips]);
  const ranges = useMemo(
    () => overviewRanges(displayClips, layer?.id),
    [displayClips, layer?.id],
  );
  const blocks = useMemo(
    () =>
      displayClips
        .filter((clip) => clip.layerId === layer?.id)
        .map((clip) => ({
          clip,
          group: category(clip, mode, project),
          start: overviewPosition(ranges, clip.start),
        })),
    [displayClips, layer?.id, ranges, mode, project],
  );
  const divisions = useMemo(
    () =>
      layer?.id === "parent"
        ? []
        : displayClips
            .filter((clip) => clip.layerId === "parent")
            .map((clip) => ({
              clip,
              start: overviewPosition(ranges, clip.start),
            })),
    [displayClips, ranges, layer?.id],
  );
  const groups = useMemo(
    () =>
      mode === "Stage"
        ? stageDefinitions(project).map((stage) => ({ key: stage.id, label: stage.label }))
        : [
            ...new Map(blocks.map(({ group }) => [group.key, group])).values(),
          ].sort((a, b) =>
            a.label.localeCompare(b.label, undefined, { numeric: true }),
          ),
    [mode, blocks, project],
  );
  function color(group: { key: string; label: string }) {
    const saved = palette.colors[`${paletteCategory[mode]}:${group.key}`];
    if (saved) return saved;
    if (mode === "Uploaded by") return reviewAuthorColor(group.label);
    return mode === "Scene"
      ? sceneColor(group.label, {})
      : stageColor(group.key, project);
  }
  const total = ranges.at(-1)?.end ?? 0;
  const cursor = overviewPosition(ranges, time);
  function renderBlocks(preview = false) {
    const geometry = (start: number, clip: Clip) => ({
      left: `${(100 * start) / total}%`,
      width: `${(100 * Math.max(1, Math.round(clip.length * fps))) / total}%`,
    });
    return (
      <>
        {blocks.map(({ clip, group, start }) => (
          <span
            className="sft-overview-block"
            key={clip.id}
            data-overview-clip={preview ? undefined : clip.id}
            title={`${clip.name} · ${layer.name} · ${group.label}`}
            style={{
              ...geometry(start, clip),
              opacity:inRange(clip)?1:.12,backgroundColor: color(group),
            }}
          />
        ))}
        {divisions.map(({ clip, start }) => (
          <i
            aria-hidden="true"
            className="sft-parent-division"
            key={clip.id}
            data-parent-division={preview ? undefined : clip.id}
            style={geometry(start, clip)}
          />
        ))}
      </>
    );
  }
  return (
    <div className="sft-overview">
      <label className="sft-overview-layer">
        <select
          aria-label="Overview layer"
          value={layer?.id ?? ""}
          onChange={(e) => setLayerId(e.target.value)}
        >
          {layers
            .slice()
            .reverse()
            .map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
        </select>
        <DesignIcon name="imgFiRrAngleSmallDown" />
      </label>
      <OverviewBar
        clips={clips}
        layers={layers}
        time={time}
        ranges={ranges}
        cursor={cursor}
        onSeek={onSeek}
      >
        <div className="sft-overview-row">
          {renderBlocks()}
          {total > 0 && (
            <i
              className="sft-overview-playhead"
              style={{
                left: `min(${(cursor / total) * 100}%, calc(100% - 2px))`,
              }}
            />
          )}
        </div>
      </OverviewBar>
      <button
        className="sft-mini"
        type="button"
        aria-label="Overview palette"
        aria-haspopup="dialog"
        title="Overview palette"
        onClick={() => dialog.current?.showModal()}
      >
        <DesignIcon name="imgFiRrPalette" />
      </button>
      <dialog
        ref={dialog}
        className="sf-dialog sft-palette"
        aria-labelledby={titleId}
      >
        <div className="sf-dialog-title">
          <h2 id={titleId}>Overview palette</h2>
          <button
            type="button"
            aria-label="Close overview palette"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <fieldset className="sft-color-modes">
          <legend>Overview by</legend>
          {modes.map((option) => {
            const Icon = modeIcons[option];
            return (
              <label key={option} data-selected={mode === option}>
                <input
                  type="radio"
                  name={titleId}
                  checked={mode === option}
                  onChange={() => setMode(option)}
                />
                <Icon size={21} aria-hidden="true" />
                <span>{option}</span>
                {mode === option && (
                  <Check
                    className="sft-mode-check"
                    size={14}
                    aria-hidden="true"
                  />
                )}
              </label>
            );
          })}
        </fieldset>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><select aria-label="Palette activity" value={eventType} onChange={e=>setEventType(e.target.value)}><option value="upload">Uploaded</option><option value="done">Marked done</option></select>
        <select aria-label="Palette date range" value={period} onChange={e=>setPeriod(e.target.value)}><option value="all">All dates</option><option value="2">Last two days</option><option value="3">Last three days</option><option value="day">Specific day</option></select>{period==="day"&&<input type="date" value={date} onChange={e=>setDate(e.target.value)}/>}</div>
        <section className="sft-palette-preview" aria-label="Layer preview">
          <div>
            <strong>{layer?.name}</strong>
            <span>
              {blocks.length} {blocks.length === 1 ? "clip" : "clips"}
            </span>
          </div>
          <div className="sft-overview-row" aria-hidden="true">
            {renderBlocks(true)}
          </div>
        </section>
        <h3 className="sft-color-heading">Color key</h3>
        {palette.status === "loading" && <output>Loading colors…</output>}
        {palette.status === "failed" && (
          <p role="alert">
            The saved colors could not be loaded.{" "}
            <button type="button" onClick={palette.retry}>
              Retry
            </button>
          </p>
        )}
        {palette.error && <p role="alert">{palette.error}</p>}
        <div className="sft-color-list">
          {groups.map((group) => (
            <label key={group.key}>
              <span
                className="sft-color-swatch"
                style={{ backgroundColor: color(group) }}
              >
                <input
                  type="color"
                  aria-label={`${group.label} color`}
                  value={color(group)}
                  disabled={palette.status !== "ready"}
                  onChange={(e) =>
                    palette.change(
                      paletteCategory[mode],
                      group.key,
                      e.target.value,
                    )
                  }
                />
              </span>
              <span>{group.label}</span>
              <Pipette size={13} aria-hidden="true" />
            </label>
          ))}
          {!groups.length && <p>Add clips to this layer to see its colors.</p>}
        </div>
        <button
          type="button"
          className="sf-primary"
          onClick={() => dialog.current?.close()}
        >
          Done
        </button>
      </dialog>
    </div>
  );
}
