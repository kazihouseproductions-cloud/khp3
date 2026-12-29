import {
  ChevronLeft,
  ChevronRight,
  Repeat2,
  X,
  Eye,
  ArrowLeftRight,
} from "lucide-react";
import {createPortal} from "react-dom";
import type { Dispatch, SetStateAction, ReactNode } from "react";
import {
  type Clip,
  type Project,
  type Feedback,
  timecode,
} from "../project/types";
import {
  feedbackTimelineTime,
  shotCode,
  stageDefinitions,
} from "../project/workflow";
import { ComparisonSettings } from "../review/VersionsPanel";
import { feedbackDepartmentDefinitions } from "../review/feedbackDepartments";
import { InformationMenu, ReviewSymbol } from "./StudioControls";
import type {
  StudioPreferences,
  ComparisonSelection,
  ComparisonMode,
} from "./studioState";

const statuses = [
  ["pending", "In progress"],
  ["done", "Done (in review)"],
  ["approved", "Approved"],
  ["complete", "Complete"],
] as const;
const layouts: [ComparisonMode, string][] = [
  ["pip", "Picture in picture"],
  ["side", "Side by side"],
  ["wipe-v", "Vertical wipe"],
  ["wipe-h", "Horizontal wipe"],
  ["opacity", "Opacity overlay"],
  ["difference", "Difference"],
  ["stack", "Layer stack"],
];
export default function ReviewPlaybackControls({
  preferences: p,
  setPreferences,
  previous,
  next,
  feedbackCount,
  focusLabel,
  project,
  visibleFeedback,
  clip,
  selection,
  onSelectionChange,
  compare,
  closeComparison,
  onFeedback,
  onShot,
  previousShot,
  nextShot,
  selectedFeedback,
  markerChoices,barHost,actions,
  sessionControls,
}: {
  preferences: StudioPreferences;
  setPreferences: Dispatch<SetStateAction<StudioPreferences>>;
  previous: () => void;
  next: () => void;
  feedbackCount: number;
  focusLabel?: string;
  project: Project;
  visibleFeedback?: Feedback[];
  clip?: Clip;
  selection?: ComparisonSelection | null;
  onSelectionChange: (selection: ComparisonSelection) => void;
  compare: () => void;
  closeComparison: () => void;
  onFeedback: (id: string) => void;
  onShot: (id: string) => void;
  previousShot: () => void;
  nextShot: () => void;
  selectedFeedback?: string | null;
  markerChoices:ReactNode;
  barHost?:HTMLElement|null;actions?: ReactNode;
  sessionControls?: ReactNode;
}) {
  function change<K extends keyof StudioPreferences>(
    key: K,
    value: StudioPreferences[K],
  ) {
    setPreferences((old) => ({
      ...old,
      ...(key === "feedbackDisplay" && value === "side"
        ? { rightCollapsed: false }
        : {}),
      [key]: value,
    }));
  }
  const notes = (visibleFeedback ?? project.feedback)
    .filter(note=>note.status!=="draft")
    .map((item) => ({
      item,
      clip: project.clips.find((clip) => clip.id === item.clipId),
    }))
    .filter((entry) => entry.clip)
    .sort(
      (a, b) =>
        feedbackTimelineTime(a.item, a.clip!) -
          feedbackTimelineTime(b.item, b.clip!) ||
        a.item.created - b.item.created,
    );
  const shots = project.clips
    .filter((clip) => clip.layerId === "parent")
    .sort((a, b) => a.start - b.start);
  const authors = [
    ...new Map(
      project.feedback.map((item) => [
        item.authorId || item.author,
        item.author,
      ]),
    ).entries(),
  ];
  const changeStatuses = (
    key: "feedbackStatuses" | "feedbackLoopStatuses",
    value: string,
  ) =>
    change(
      key,
      p[key].includes(value)
        ? p[key].filter((status) => status !== value)
        : [...p[key], value],
    );
  const enabled=p.autoCompare==="auto"||!!selection
  const eligible=notes.filter(({item})=>p.feedbackLoopStatuses.includes(item.status))
  const hint=!clip?"Move to a shot to compare versions.":clip.versions.length<2?
    "This shot needs a second version.":!enabled?"Choose a layout to compare versions.":
    selection?"Comparing two versions":p.comparisonWindow==="feedback"?
    "Waiting for visible feedback on this shot.":"Finish drawing to compare versions."
  const controls=(
      <div className="sf-review-console-bar">
        <div className="sf-feedback-navigator">
          <button
            type="button"
            title="Switch between feedback and visible clips"
            onClick={() =>
              change(
                "reviewNavigation",
                p.reviewNavigation === "feedback" ? "shots" : "feedback",
              )
            }
          >
            {p.reviewNavigation === "feedback" ? "Feedback" : "Clips"}
          </button>
          <button
            type="button"
            disabled={
              p.reviewNavigation === "feedback" ? !notes.length : !shots.length
            }
            title="Previous review point ["
            aria-label="Review previous point"
            onClick={
              p.reviewNavigation === "feedback" ? previous : previousShot
            }
          >
            <ChevronLeft size={16} />
          </button>
          <span title={focusLabel}>
            {p.reviewNavigation === "feedback"
              ? notes.findIndex((n) => n.item.id === selectedFeedback) +
                1 +
                " / " +
                notes.length
              : clip?.name || "Gap"}
          </span>
          <button
            type="button"
            disabled={
              p.reviewNavigation === "feedback" ? !notes.length : !shots.length
            }
            title="Next review point ]"
            aria-label="Review next point"
            onClick={p.reviewNavigation === "feedback" ? next : nextShot}
          >
            <ChevronRight size={16} />
          </button>
        </div>
        <button
          type="button"
          aria-pressed={p.feedbackLoop}
          disabled={!p.feedbackLoop && !feedbackCount}
          title={p.feedbackLoop?"Stop looping feedback":"Loop matching feedback within the before and after range"}
          onClick={() => {
            if(!p.feedbackLoopStatuses.length)change("feedbackLoopStatuses",["done"])
            change("feedbackLoop",!p.feedbackLoop)
          }}
        >
          <Repeat2 size={15} />
          {p.feedbackLoop?"Loop on":"Loop"}
        </button>
        <button
          type="button"
          hidden={p.mode === "edit"}
          title="Keep comparison enabled across shots with multiple versions"
          aria-pressed={p.autoCompare === "auto" || !!selection}
          onClick={() => {
            if (p.autoCompare === "auto" || selection) {
              closeComparison();
              change("autoCompare", "off");
            } else {
              change("autoCompare", "auto");
              compare();
            }
          }}
        >
          <ArrowLeftRight size={15} />
          {selection?"Comparing":enabled?"Compare ready":"Compare"}
        </button>
        {actions}
      </div>
  )
  return (
    <section
      className={
        "sf-review-console" + (p.reviewControlsCollapsed ? " is-collapsed" : "")
      }
      aria-label="Playback and review controls"
    >
      {barHost ? createPortal(controls,barHost) : controls}
      {!p.reviewControlsCollapsed && (
        <div className="sf-review-console-settings">
          <fieldset>
            <legend>Comparison</legend>
            <small className="sf-compare-hint70">{p.mode==="edit"?"Open Feedback to compare versions.":hint}</small>
            <div className="sf-review-filter-status">
              {layouts.map(([value, label], i) => (
                <button
                  type="button"
                  key={value}
                  title={label}
                  aria-label={label}
                  aria-pressed={!!selection && p.comparisonMode === value}
                  onClick={() => {
                    change("comparisonMode",value)
                    if(p.mode==="review"){
                      change("autoCompare","auto")
                      if(!selection)compare()
                    }
                  }}
                >
                  {["◲", "◫", "◧", "⬒", "◐", "◩", "▤"][i]}
                </button>
              ))}
            </div>
            <label>
              Range
              <select
                aria-label="Review comparison range"
                value={p.comparisonWindow}
                onChange={(event) =>
                  change(
                    "comparisonWindow",
                    event.target.value as StudioPreferences["comparisonWindow"],
                  )
                }
              >
                <option value="feedback">Around feedback</option>
                <option value="shot">Whole shot</option>
              </select>
            </label>
            <label>
              Before / after
              <select
                aria-label="Feedback review seconds before and after"
                value={p.feedbackWindow}
                onChange={(event) =>
                  change("feedbackWindow", Number(event.target.value))
                }
              >
                {[0, 1, 2, 3, 5, 10].map((n) => (
                  <option key={n} value={n}>
                    {n}s
                  </option>
                ))}
              </select>
            </label>
            {selection && clip && (
              <ComparisonSettings
                clip={clip}
                selection={selection}
                mode={p.comparisonMode}
                change={onSelectionChange}
              />
            )}
            <div className="sf-review-filter-status">
              <small>Loop around feedback · {p.feedbackLoop?"On":"Off"}</small>
              <small>{p.feedbackWindow?"±"+p.feedbackWindow+"s":"Single frame"} · {eligible.length} matching · {p.feedbackLoopStatuses.length?"Loop only when":"Choose a status"}</small>
              {statuses.map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={p.feedbackLoopStatuses.includes(value)}
                  onClick={() => {
                    changeStatuses("feedbackLoopStatuses",value)
                    if(p.feedbackLoopStatuses.length===1 && p.feedbackLoopStatuses[0]===value)change("feedbackLoop",false)
                  }}
                  title={label}
                >
                  <ReviewSymbol status={value} size={15} />
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Feedback</legend>
            {markerChoices}
            <label>
              Show
              <select
                aria-label="Review note location"
                value={p.feedbackDisplay}
                onChange={(event) =>
                  change(
                    "feedbackDisplay",
                    event.target.value as StudioPreferences["feedbackDisplay"],
                  )
                }
              >
                <option value="off">Hidden</option>
                <option value="overlay">On picture</option>
                <option value="side">Side panel</option>
              </select>
            </label>
            <label>
              Position
              <select
                aria-label="Feedback alignment"
                value={p.feedbackAlignment}
                onChange={(event) =>
                  change(
                    "feedbackAlignment",
                    event.target
                      .value as StudioPreferences["feedbackAlignment"],
                  )
                }
              >
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
              </select>
            </label>
            <label>
              Details
              <select
                aria-label="Feedback detail preset"
                value={
                  p.feedbackDetailFields.length === 0
                    ? "simple"
                    : p.feedbackDetailFields.join() === "author,timecode"
                      ? "medium"
                      : p.feedbackDetailFields.length === 7
                        ? "full"
                        : "custom"
                }
                onChange={(e) =>
                  change(
                    "feedbackDetailFields",
                    e.target.value === "simple"
                      ? []
                      : e.target.value === "medium"
                        ? ["author", "timecode"]
                        : e.target.value === "full"
                          ? [
                              "author",
                              "date",
                              "timecode",
                              "recipient",
                              "status",
                              "version",
                              "previous",
                            ]
                          : ["author"],
                  )
                }
              >
                <option value="simple">Simple</option>
                <option value="medium">Medium</option>
                <option value="full">Full</option>
                <option value="custom">Custom</option>
              </select>
            </label>
            <details className="sf-information-menu sf-detail-picker">
              <summary>
                <Eye size={15} />
                Choose fields
              </summary>
              <div>
                {(
                  [
                    ["author", "Author"],
                    ["date", "Date"],
                    ["timecode", "TC"],
                    ["recipient", "Recipient"],
                    ["status", "Status"],
                    ["version", "Version"],
                    ["previous", "Previous label"],
                  ] as const
                ).map(([field, label]) => (
                  <label key={field}>
                    <input
                      type="checkbox"
                      checked={p.feedbackDetailFields.includes(field)}
                      onChange={(event) =>
                        change(
                          "feedbackDetailFields",
                          event.target.checked
                            ? [...p.feedbackDetailFields, field]
                            : p.feedbackDetailFields.filter(
                                (value) => value !== field,
                              ),
                        )
                      }
                    />
                    {label}
                  </label>
                ))}
              </div>
            </details>
            <div className="sf-review-filter-status">
              <small>Show feedback by status</small>
              {statuses.map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={p.feedbackStatuses.includes(value)}
                  onClick={() => changeStatuses("feedbackStatuses", value)}
                  title={label}
                >
                  <ReviewSymbol status={value} size={15} />
                  {label}
                </button>
              ))}
            </div>
            <label>
              Assigned to
              <select
                aria-label="Filter feedback department"
                value={p.feedbackDepartment}
                onChange={(event) =>
                  change("feedbackDepartment", event.target.value)
                }
              >
                <option value="all">All departments</option>
                {feedbackDepartmentDefinitions(project).map((department) => (
                  <option key={department.name} value={department.name}>
                    {department.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Author
              <select
                aria-label="Filter feedback author"
                value={p.feedbackAuthor}
                onChange={(event) =>
                  change("feedbackAuthor", event.target.value)
                }
              >
                <option value="all">Everyone</option>
                {authors.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>
          <fieldset>
            <legend>Highlight</legend>
            <button
              type="button"
              aria-pressed={!!p.highlightOn}
              onClick={() => change("highlightOn", !p.highlightOn)}
            >
              Highlight {p.highlightOn ? "on" : "off"}
            </button>
            {(
              [
                ["highlightStrip", "Scrubber"],
                ["highlightPicture", "Picture"],
                ["highlightTimeline", "Timeline"],
              ] as const
            ).map(([key, label]) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={p[key] !== false}
                  onChange={(e) => change(key, e.target.checked)}
                />
                {label}
              </label>
            ))}

            <label>
              Stage
              <select
                aria-label="Preview stage across timeline"
                value={p.stageView}
                onChange={(event) => change("stageView", event.target.value)}
              >
                <option value="current">All stages</option>
                {stageDefinitions(project).map((stage) => (
                  <option key={stage.id} value={stage.id}>
                    {stage.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Highlight
              <select
                aria-label="Highlight shots"
                value={p.highlight}
                onChange={(event) =>
                  change(
                    "highlight",
                    event.target.value as StudioPreferences["highlight"],
                  )
                }
              >
                <option value="all">All shots</option>
                <option value="done">Done</option>
                <option value="approved">Approved</option>
                <option value="pending">In progress</option>
                <option value="complete">Complete</option>
                <option value="new">Recent uploads</option>
                <option value="updated">Re-uploaded shots</option>
              </select>
            </label>
            <div className="sf-review-filter-status">
              {(
                [
                  ["color", "Outline matches"],
                  ["dim", "Dim others"],
                  ["pop", "Raise matching clips"],
                  ["desaturate", "Desaturate picture"],
                ] as const
              ).map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={p.highlightStyles.includes(value)}
                  onClick={() =>
                    change(
                      "highlightStyles",
                      p.highlightStyles.includes(value)
                        ? p.highlightStyles.filter((style) => style !== value)
                        : [...p.highlightStyles, value],
                    )
                  }
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="sf-review-checkbox">
              <input
                type="checkbox"
                checked={p.muteCompletedVideo}
                onChange={(event) =>
                  change("muteCompletedVideo", event.target.checked)
                }
              />
              Desaturate complete shots
            </label>
          </fieldset>
          {sessionControls && (
            <div className="sf-review-session-controls">{sessionControls}</div>
          )}
        </div>
      )}
    </section>
  );
}
