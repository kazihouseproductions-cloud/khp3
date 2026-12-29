import { useEffect, useState } from "react";

export type WorkspaceMode = "view" | "edit" | "review";
export type ComparisonMode =
  | "pip"
  | "side"
  | "wipe-h"
  | "wipe-v"
  | "opacity"
  | "difference"
  | "stack";
export type FeedbackDisplay = "off" | "side" | "overlay" | "below" | "timeline";
export type FeedbackDetailField =
  | "author"
  | "date"
  | "timecode"
  | "recipient"
  | "status"
  | "version"
  | "previous";
export type HighlightStyle = "color" | "dim" | "pop" | "desaturate";
export type InformationField =
  | "shot"
  | "stage"
  | "version"
  | "status"
  | "uploader"
  | "date"
  | "movieTime"
  | "shotTime";
export type StudioPreferences = {
  mode: WorkspaceMode;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  leftTab: "updates" | "bin" | "shots";
  timelineHeight: number;
  reviewTimelineVisible: boolean;
  leftWidth: number;
  rightWidth: number;
  burnOverlay?: boolean;
  overlayCorner?:"tl"|"tr"|"bl"|"br";overlayScale?:number;
  clipInformation?: "minimal" | "standard" | "detailed";
  information: "minimal" | "standard" | "detailed";
  informationFields: InformationField[];
  feedbackDisplay: FeedbackDisplay;
  feedbackAlignment: "left" | "center" | "right";
  feedbackDetailFields: FeedbackDetailField[];
  feedbackStatuses: string[];
  feedbackLoopStatuses: string[];
  feedbackDepartment: string;
  feedbackAuthor: string;
  feedbackMarkerMode: "author" | "recipient" | "department" | "status" | "all";
  showFeedbackMarkers: boolean;
  editMarkers?: boolean;
  viewerMarkers?: boolean;
  highlightOn?: boolean;
  highlightStrip?: boolean;
  highlightPicture?: boolean;
  highlightTimeline?: boolean;
  stackMethod?: StudioPreferences["versionDisplay"];
  reviewControlsCollapsed: boolean;
  reviewNavigation: "feedback" | "shots";
  showPrevious: boolean;
  highlight:
    | "all"
    | "pending"
    | "done"
    | "approved"
    | "complete"
    | "new"
    | "updated";
  highlightStyles: HighlightStyle[];
  versionDisplay: "off" | "latest" | "all" | "stages" | "both";
  versionStage: string;
  muteCompletedVideo: boolean;
  comparisonMode: ComparisonMode;
  autoCompare: "off" | "alert" | "auto";
  comparisonWindow: "feedback" | "shot";
  feedbackWindow: number;
  feedbackLoop: boolean;
  inspectorDock: "right" | "bottom";
  stageView: string;
};
export const defaultStudioPreferences: StudioPreferences = {
  mode: "view",
  leftCollapsed: false,
  rightCollapsed: false,
  leftTab: "updates",
  timelineHeight: typeof window!=="undefined"&&window.innerHeight<800?300:340,
  reviewTimelineVisible: false,
  leftWidth: 250,
  rightWidth: 350,
  information: "standard",
  informationFields: ["shot", "stage", "status", "uploader"],
  feedbackDisplay: "overlay",
  feedbackAlignment: "left",
  feedbackDetailFields: ["author", "date", "timecode"],
  feedbackStatuses: ["pending", "done", "approved"],
  feedbackLoopStatuses: ["done"],
  feedbackDepartment: "all",
  feedbackAuthor: "all",
  feedbackMarkerMode: "author",
  showFeedbackMarkers: true,editMarkers:false,
  reviewControlsCollapsed: true,
  reviewNavigation: "feedback",
  showPrevious: false,
  highlight: "all",
  highlightStyles: ["color"],
  versionDisplay: "off",
  versionStage: "all",
  muteCompletedVideo: false,
  comparisonMode: "pip",
  autoCompare: "off",
  comparisonWindow: "shot",
  feedbackWindow: 3,
  feedbackLoop: false,
  inspectorDock: "right",
  stageView: "current",
};

export function useStudioPreferences(projectId: string) {
  const [preferences, setPreferences] = useState(defaultStudioPreferences);
  const [ready, setReady] = useState(false);
  const key = `sceneflow.studio.v2.${projectId}`;
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      if (saved && typeof saved === "object") {
        const next = { ...defaultStudioPreferences, ...saved };
        // Always reopen in a safe viewing mode, even after a previous edit session.
        next.mode = "view";
        next.timelineHeight = Math.max(
          160,
          Math.min(1600, Number(next.timelineHeight) || 340),
        );
        next.leftWidth = Math.max(
          190,
          Math.min(
            Math.max(520, window.innerWidth - 270),
            Number(next.leftWidth) || 250,
          ),
        );
        next.rightWidth = Math.max(
          260,
          Math.min(
            Math.max(620, window.innerWidth - 270),
            Number(next.rightWidth) || 350,
          ),
        );
        next.highlightStyles = Array.isArray(saved.highlightStyles)
          ? saved.highlightStyles.filter((style: string) =>
              ["color", "dim", "pop", "desaturate"].includes(style),
            )
          : [saved.highlightStyle || "color"];
        next.feedbackWindow = [0, 1, 2, 3, 5, 10].includes(
          Number(saved.feedbackWindow),
        )
          ? Number(saved.feedbackWindow)
          : 3;
        for (const key of [
          "feedbackStatuses",
          "feedbackLoopStatuses",
        ] as const) {
          next[key] = Array.isArray(saved[key])
            ? saved[key].filter((status: string) =>
                ["pending", "done", "approved", "complete"].includes(status),
              )
            : defaultStudioPreferences[key];
        }
        next.feedbackDetailFields = Array.isArray(saved.feedbackDetailFields)
          ? saved.feedbackDetailFields.filter((field: string) =>
              [
                "author",
                "date",
                "timecode",
                "recipient",
                "status",
                "version",
                "previous",
              ].includes(field),
            )
          : defaultStudioPreferences.feedbackDetailFields;
        next.informationFields = Array.isArray(saved.informationFields)
          ? saved.informationFields.filter((field: string) =>
              [
                "shot",
                "stage",
                "version",
                "status",
                "uploader",
                "date",
                "movieTime",
                "shotTime",
              ].includes(field),
            )
          : defaultStudioPreferences.informationFields;
        if (
          next.feedbackDisplay === "below" ||
          next.feedbackDisplay === "timeline"
        )
          next.feedbackDisplay = "overlay";
        setPreferences(next);
      }
    } catch {
      /* Use defaults when preferences are unavailable. */
    }
    setReady(true);
  }, [key]);
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(key, JSON.stringify(preferences));
    } catch {
      /* Project saves are independent. */
    }
  }, [key, preferences, ready]);
  return [preferences, setPreferences] as const;
}

export type ComparisonSelection = {
  clipId: string;
  a: string;
  b: string;
  hidden?: string[];
  automatic?: boolean;
  amount?: number;
  scope?: "pair" | "stages" | "all";
  order?: string[];
  opacity?: Record<string, number>;
  offsets?: Record<string, number>;
};
