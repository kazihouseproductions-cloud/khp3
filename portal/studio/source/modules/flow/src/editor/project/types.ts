// Keep the original IDs so saved projects remain readable; projects may add their own stages.
export type Stage = "Not Set" | "Block" | "Animatics" | "Polished" | "Complete" | (string & {});
export type StageDefinition = { id: string; label: string; color: string };
export type ReviewStatus = "pending" | "done" | "approved" | "complete";
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type Version = {
  id: string;
  mediaId: string;
  frameRate?:number;
  width?: number;
  height?: number;
  filename: string;
  splitFrom?: string;
  duration: number;
  stage: Stage;
  thumbnail: string;
  author: string;
  authorId?: string;
  created: number;
  displayName?: string;
  reviewStatus?: ReviewStatus;
  timingPending?:boolean;
  submittedAt?: number;
  highResPreview?:string;
  projectFiles?: {id:string;name:string;kind:string;video?:boolean;image?:boolean}[];
  delivery?: {master:string;source:string;masterName:string;sourceName:string;at:number};
  originalPlacement?: { start: number; length: number; offset: number };
};
export type Clip = {
  soundId?:string;silent39?:boolean;gain39?:number;
  placeholder59?:boolean;title59?:Record<string,any>;
  baseShotId?:string;groupId?:string;anchorOffset?:number;
  id: string;
  name: string;
  layerId: string;
  parentId: string | null;
  spacer?:boolean;
  speed?:number;
  hidden?: boolean;
  start: number;
  length: number;
  offset: number;
  versions: Version[];
  active: string;
  edited: number;
  editor: string;
  editorId?: string;
};
export type Layer = {
  independent?:boolean; muted?:boolean;
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
};
export type Feedback = {
  difficulty?:number;
  id: string;
  clipId: string;
  versionId: string;
  sourceTime: number;
  // Captured when feedback is first saved. sourceTime remains the source-frame anchor.
  timelineTime?: number;
  shotTime?: number;
  captureRevision?: number;
  author: string;
  authorId?: string;
  text: string;
  // Explicit tag-only captions can be combined at the same source-frame anchor.
  tagLabels?: string[];
  status: "draft" | ReviewStatus;
  assigneeId?: string;
  department?: string;
  reverted?: boolean;
  revertCount?: number;
  colorLabels?: string[];
  image?: string;
  frameTag?: FrameTag;
  frameTags?: FrameTag[];
  strokes?: FrameStroke[];
  frameImage?: string;
  // Older feedback can have marks baked into the base image.
  hasBakedAnnotations?: boolean;
  audio?: string;
  kind: "text" | "voice" | "drawing";
  created: number;
  replies?: {
    id?: string;
    author: string;
    authorId?: string;
    text: string;
    createdAt?: number;
  }[];
};
export type FrameTag = {
  id?: string;
  label: string;
  // Drop position within the source frame, from 0 to 1.
  x: number;
  y: number;
  sourcePixelsPerUnit: number;
};
export type FrameStroke = { id: string; points: [number, number][]; color?: string; width?: number; shape?: "freehand" | "line" | "arrow" | "rectangle" | "ellipse" | "text"; text?: string };
export type Activity = {
  id: string;
  revision?: number;
  action: string;
  message: string;
  author: string;
  authorId?: string;
  created: number;
  clipId?: string;
  feedbackId?: string;
};
export type Project = {
  // Opts saved projects into intentional overlaps. Later clips paint on top within a layer.
  allowOverlap?: boolean;
  title: string;
  layers: Layer[];
  clips: Clip[];
  shots: Record<string, Record<string, string>>;
  // Shared projects identify a shot by its storyboard placement across all layers.
  shotDetails?: Record<string, Record<string, string>>;
  feedback: Feedback[];
  activity: Activity[];
  stageDefinitions?: StageDefinition[];
  workspaceSettings?: { [key: string]: JsonValue };
  sequences?: TimelineSequence[];
  activeSequenceId?: string;
  mediaBin?: BinMedia[];
};
export type TimelineSequence = {
  id: string;
  name: string;
  allowOverlap?: boolean;
  layers: Layer[];
  clips: Clip[];
  feedback: Feedback[];
  shots: Record<string, Record<string, string>>;
  shotDetails?: Record<string, Record<string, string>>;
};
export type BinMedia = { id: string; version: Version; added: number };
// Layers are ordered bottom to top. The base layer always has id "parent". Times are seconds.
export type Edit = (
  action: string,
  message: string,
  change: (draft: Project) => void,
  checkpoint?: boolean,
  clipId?: string,
  feedbackId?: string,
) => boolean;
export type DropTarget = {
  kind: "cell" | "new-layer" | "version" | "insert";
  layerId: string;
  time: number;
  clipId?: string;
  parentId?: string;
  side?: "left" | "right";
};
export type Command =
  | "delete"
  | "undo"
  | "redo"
  | "split"
  | "trim-left"
  | "trim-right"
  | "add-left"
  | "add-right"
  | "swap-left"
  | "swap-right"
  | "snap"
  | "magnet"
  | "rearrange"
  | "slip";
export const currentVersion = (clip: Clip): Version | undefined =>
  clip.versions.find((v) => v.id === clip.active) ?? clip.versions[0];
export const stages: Stage[] = [
  "Not Set",
  "Block",
  "Animatics",
  "Polished",
  "Complete",
];
import {fps as displayRate} from "./rate.ts";
export function timecode(seconds: number) {
  const f = Math.max(0, Math.round(seconds * displayRate));
  return [Math.floor(f / (60*displayRate)), Math.floor(f / displayRate) % 60, f % displayRate]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
export function emptyProject(): Project {
  return {
    title: "Untitled project",
    layers: [
      { id: "parent", name: "Timeline 1", visible: true, locked: false },
    ],
    clips: [],
    shots: {},
    feedback: [],
    activity: [],
  };
}
