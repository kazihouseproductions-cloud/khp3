import {
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  Eye,
  Upload,
  Film,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Settings2,
  Star,
  ThumbsUp,
  X,
} from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import type { Project } from "../project/types";
import { stageDefinitions } from "../project/workflow";
import type { StudioPreferences, WorkspaceMode } from "./studioState";

export function ModeSwitcher({
  mode,
  setMode,
  canEdit,
  upload,
  uploading,
  quick,canFeedback = true,story,storyActive,
}: {
  mode: WorkspaceMode;
  setMode: (mode: WorkspaceMode) => void;
  canEdit: boolean;
  upload?: () => void;
  uploading?: boolean;
  story?:()=>void;storyActive?:boolean;quick?:()=>void;canFeedback?: boolean;
}) {
  return (
    <nav className="sf-mode-switch" aria-label="Workspace mode">
      {(!parent.qStudio.positionTabs||parent.qStudio.positionTabs.includes('flow/story'))&&story&&canEdit&&<button type="button" aria-pressed={!!storyActive} onClick={story} style={{order:-1}}><Film size={15}/><span>Storyboard</span></button>}
      {(
        [
          ["edit", Pencil, "Edit"],
          ["review", Check, "Feedback"],
          ["view", Eye, "View"],
        ] as const
      )
        .filter(
          ([value]) =>
            (!parent.qStudio.positionTabs||parent.qStudio.positionTabs.includes('flow/'+value)) &&
            (value !== "edit" || canEdit) &&
            (value !== "review" || canFeedback),
        )
        .map(([value, Icon, label]) => (
          <button
            key={value}
            type="button"
            style={{ order: value === "edit" ? 0 : value === "review" ? 2 : 3 }}
            aria-pressed={!storyActive&&!uploading && mode === value}
            disabled={value === "edit" && !canEdit}
            title={
              value === "edit" && !canEdit
                ? "Editing is available to editors and supervisors"
                : `${label} mode`
            }
            onClick={() => setMode(value)}
          >
            <Icon size={15} />
            <span>{label}</span>
          </button>
        ))}
      {upload && (!parent.qStudio.positionTabs||parent.qStudio.positionTabs.includes('flow/upload')) && (
        <button
          type="button"
          style={{ order: 1 }}
          aria-pressed={!!uploading}
          onClick={upload}
          title="Upload shot versions"
        >
          <Upload size={15} />
          <span>Upload</span>
        </button>
      )}
    </nav>
  );
}

export function InformationMenu({
  preferences: p,
  setPreferences,
}: {
  preferences: StudioPreferences;
  setPreferences: Dispatch<SetStateAction<StudioPreferences>>;
}) {
  return (
    <>
      <button
        type="button"
        title="Toggle overlay"
        aria-pressed={p.information !== "minimal"}
        onClick={() =>
          setPreferences((old) => ({
            ...old,
            information: old.information === "minimal" ? "standard" : "minimal",
          }))
        }
      >
        Overlay {p.information === "minimal" ? "off" : "on"}
      </button>
      <details className="sf-information-menu sf-overlay-preset">
        <summary title="Overlay presets and fields">▾</summary>
        <div>
          <label>
            Size{" "}
            <input
              type="range"
              min={80}
              max={200}
              step={10}
              value={p.overlayScale ?? 100}
              onChange={(e) =>
                setPreferences((old) => ({
                  ...old,
                  overlayScale: Number(e.target.value),
                }))
              }
            />
            {p.overlayScale ?? 100}%
          </label>
          <label className="sf-position-choice">
            Corner{" "}
            <select
              value={p.overlayCorner ?? "tl"}
              onChange={(e) => {
                const corner = e.target.value as "tl" | "tr" | "bl" | "br";
                setPreferences((old) => ({ ...old, overlayCorner: corner }));
              }}
            >
              <option value="tl">Top left</option>
              <option value="tr">Top right</option>
              <option value="bl">Bottom left</option>
              <option value="br">Bottom right</option>
            </select>
          </label>
          <div className="sf-preset-row">
            {(["Off", "Simple", "Medium", "Full"] as const).map((label) => (
              <button
                key={label}
                type="button"
                onClick={() =>
                  setPreferences((old) => ({
                    ...old,
                    information:
                      label === "Off"
                        ? "minimal"
                        : label === "Full"
                          ? "detailed"
                          : "standard",
                    informationFields:
                      label === "Off"
                        ? old.informationFields
                        : label === "Simple"
                          ? ["shot", "movieTime"]
                          : label === "Medium"
                            ? ["shot", "stage", "status", "uploader"]
                            : [
                                "shot",
                                "stage",
                                "version",
                                "status",
                                "uploader",
                                "date",
                                "movieTime",
                                "shotTime",
                              ],
                  }))
                }
              >
                {label}
              </button>
            ))}
          </div>
          <details>
            <summary>Custom fields</summary>
            <label title="Permanently include selected fields on local timeline and selected-shot video exports">
              <input
                type="checkbox"
                checked={!!p.burnOverlay}
                onChange={(e) =>
                  setPreferences((old) => ({
                    ...old,
                    burnOverlay: e.target.checked,
                  }))
                }
              />
              Include in video export
            </label>
            {(
              [
                ["shot", "Shot"],
                ["stage", "Stage"],
                ["version", "Version"],
                ["status", "Status"],
                ["uploader", "Uploaded by"],
                ["date", "Upload date"],
                ["movieTime", "TC"],
                ["shotTime", "Shot TC"],
              ] as const
            ).map(([field, label]) => (
              <label key={field}>
                <input
                  type="checkbox"
                  checked={p.informationFields.includes(field)}
                  onChange={(event) =>
                    setPreferences((old) => ({
                      ...old,
                      information: "standard",
                      informationFields: event.target.checked
                        ? [...old.informationFields, field]
                        : old.informationFields.filter(
                            (value) => value !== field,
                          ),
                    }))
                  }
                />
                {label}
              </label>
            ))}
          </details>
        </div>
      </details>
    </>
  );
}

export default function StudioControls({
  preferences: p,
  setPreferences,
  cinema,
  setCinema,
  openSettings,
  canConfigure,
}: {
  project: Project;
  preferences: StudioPreferences;
  setPreferences: Dispatch<SetStateAction<StudioPreferences>>;
  cinema: boolean;
  setCinema: (value: boolean) => void;
  previous: () => void;
  next: () => void;
  previousFeedback: () => void;
  nextFeedback: () => void;
  openSettings: () => void;
  highlightCount: number;
  canConfigure: boolean;
}) {
  return (
    <div className="sf-studio-controls sf-studio-topbar">
      <div className="sf-control-cluster">
        <button
          type="button"
          aria-label={
            p.leftCollapsed ? "Show left panel" : "Collapse left panel"
          }
          title="Media, updates, and shots"
          onClick={() =>
            setPreferences((old) => ({
              ...old,
              leftCollapsed: !old.leftCollapsed,
            }))
          }
        >
          {p.leftCollapsed ? (
            <PanelLeftOpen size={17} />
          ) : (
            <PanelLeftClose size={17} />
          )}
        </button>
        <span>
          {p.mode === "edit" ? "" : p.mode === "review" ? "Review" : "Viewer"}
        </span>
      </div>
      <div className="sf-control-cluster sf-topbar-right">
        {canConfigure && (
          <button
            type="button"
            onClick={openSettings}
            title="Project settings and shortcuts"
          >
            <Settings2 size={16} />
          </button>
        )}
        {p.mode !== "view" && (
          <button
            type="button"
            aria-label={
              p.rightCollapsed ? "Show right panel" : "Collapse right panel"
            }
            title="Feedback, versions, and info"
            onClick={() =>
              setPreferences((old) => ({
                ...old,
                rightCollapsed: !old.rightCollapsed,
              }))
            }
          >
            {p.rightCollapsed ? (
              <PanelRightOpen size={17} />
            ) : (
              <PanelRightClose size={17} />
            )}
          </button>
        )}
      </div>
    </div>
  );
}

export function ReviewSymbol({
  status,
  size = 19,
}: {
  status?: string;
  size?: number;
}) {
  if (status === "complete")
    return (
      <Star size={size} className="sf-status-complete" fill="currentColor" />
    );
  if (status === "approved")
    return (
      <ThumbsUp
        size={size}
        className="sf-status-approved"
        fill="currentColor"
      />
    );
  if (status === "done")
    return <Check size={size} className="sf-status-done" strokeWidth={3.5} />;
  return <Circle size={size} className="sf-status-pending" strokeWidth={2.5} />;
}
