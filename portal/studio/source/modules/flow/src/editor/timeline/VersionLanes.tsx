import { Eye, EyeOff } from "lucide-react";
import { type CSSProperties, useMemo, useState } from "react";
import type { Clip, Project } from "../project/types";
import { shotCode, stageColor, stageLabel } from "../project/workflow";
import Filmstrip from "./Filmstrip";
import { comparisonInPoint } from "../viewer/comparisonTime";
import {
  stackVersions,
  versionLaneRows,
  type VersionDisplay,
} from "./timelinePresentation";
import "./timelineReview.css";

export default function VersionLanes({
  clips,
  project,
  display,
  scale,
  label,
  previewVersionId,
  preview,
  visibility,
  hiddenVersions,
  stage = "all",
}: {
  clips: Clip[];
  project: Project;
  display: VersionDisplay;
  stage?: string;
  scale: number;
  label: string;
  previewVersionId?: string;
  preview?: (clipId: string, versionId: string) => void;
  hiddenVersions?: string[];
  visibility?: (clipId: string, versionId: string, visible: boolean) => void;
}) {
  const rows = useMemo(() => {
    if (display === "off") return [];
    const lists = clips.map((clip) => ({
      clip,
      versions: stackVersions(clip, display).slice(1),
    }));
    return Array.from(
      { length: Math.max(0, ...lists.map((l) => l.versions.length)) },
      (_, i) =>
        lists.flatMap(({ clip, versions }) =>
          versions[i]
            ? [
                {
                  clip,
                  version: versions[i],
                  number: clip.versions.indexOf(versions[i]) + 1,
                  start: clip.start,
                  length: clip.length,
                },
              ]
            : [],
        ),
    ).reverse();
  }, [clips, display]);
  const [hidden, setHidden] = useState<string[]>([]);
  if (!rows.length) return null;
  return (
    <div
      className={`sft-version-lanes ${display === "latest" ? "is-latest" : "is-all"}`}
      aria-label={`${label} version previews`}
    >
      {rows.map((row, rowIndex) => (
        <div className="sft-version-row" key={rowIndex}>
          <div className="sft-version-row-label" aria-hidden="true" />
          <div className="sft-version-lane">
            {row.map(({ clip, version, number, start, length }) => {
              const key = `${clip.id}:${version.id}`;
              const hiddenTile = (hiddenVersions ?? hidden).includes(
                clip.id + ":" + version.id,
              );
              const code = shotCode(clip.name);
              const width = Math.max(2, length * scale - 2);
              return (
                <div
                  className="sft-version-tile"
                  data-previewing={previewVersionId === version.id || undefined}
                  data-hidden={hiddenTile || undefined}
                  key={key}
                  style={
                    {
                      opacity:
                        stage === "all" || stage === version.stage ? 1 : 0.16,
                      left: start * scale,
                      width,
                      "--version-color": stageColor(version.stage, project),
                    } as CSSProperties
                  }
                >
                  <button
                    type="button"
                    className="sft-version-preview"
                    title={`Preview ${code.label}, v${number}, ${stageLabel(version.stage, project)}`}
                    aria-label={`Preview ${code.label} version ${number}`}
                    disabled={!preview}
                    onClick={() => preview?.(clip.id, version.id)}
                  >
                    {!hiddenTile && (
                      <Filmstrip
                        mediaId={version.mediaId}
                        offset={comparisonInPoint(clip, version)}
                        length={length}
                        width={width}
                        thumbnail={version.thumbnail}
                      />
                    )}
                    <span className="sft-version-tile-caption">
                      <b>V{number}</b>
                      <span>{stageLabel(version.stage, project)}</span>
                      {width > 220 && (
                        <time
                          dateTime={new Date(version.created).toISOString()}
                        >
                          {new Date(version.created).toLocaleDateString(
                            undefined,
                            { month: "short", day: "numeric" },
                          )}
                        </time>
                      )}
                      {clip.active === version.id && <small>In cut</small>}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="sft-version-visibility"
                    title={`${hiddenTile ? "Show" : "Hide"} this version preview`}
                    aria-label={`${hiddenTile ? "Show" : "Hide"} ${code.label} version ${number} preview`}
                    aria-pressed={!hiddenTile}
                    onClick={() => {
                      setHidden((items) =>
                        items.includes(key)
                          ? items.filter((id) => id !== key)
                          : [...items, key],
                      );
                      visibility?.(clip.id, version.id, hiddenTile);
                    }}
                  >
                    {hiddenTile ? <EyeOff size={11} /> : <Eye size={11} />}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
