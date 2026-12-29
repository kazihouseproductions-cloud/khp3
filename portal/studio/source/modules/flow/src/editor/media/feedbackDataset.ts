import { feedbackFrameTags } from "../project/frameFeedback";
import { fps } from "../timeline/timelineEdits";
import type { FeedbackExportEntry } from "./feedbackExportPlan";

export type FeedbackDatasetContext = {
  projectId: string;
  revision: number;
  storage: "server" | "browser";
  exporterId: string;
};

const schemaVersion = 1;

export type DatasetFootage = {
  path: string;
  mimeType: string;
  byteLength: number;
  width: number;
  height: number;
  originalSha256: string | null;
};

export type DatasetFrame = {
  role: FeedbackExportEntry["frames"][number]["role"];
  sourceFrame: number;
  offsetFrames: number;
  path: string;
  seekSeconds: number;
};

export function feedbackDatasetRecord(
  context: FeedbackDatasetContext,
  entry: FeedbackExportEntry,
  source: DatasetFootage,
  frames: DatasetFrame[],
  annotationBase?: { path: string; hasBakedMarks: boolean },
) {
  const { feedback, version } = entry;
  const text = feedback.text?.trim() ? feedback.text : null;
  return {
    schemaVersion,
    id: `${encodeURIComponent(context.projectId)}/${encodeURIComponent(feedback.id)}`,
    feedbackId: feedback.id,
    projectRevision: context.revision,
    captureRevision: feedback.captureRevision ?? null,
    createdEpochMs: feedback.created,
    groups: {
      projectId: context.projectId,
      shotId: entry.shotId,
      originalSha256: source.originalSha256,
    },
    shotName: entry.shotName,
    placementId: feedback.clipId,
    versionId: version.id,
    mediaId: version.mediaId,
    originalFilename: version.filename,
    sourceDurationSeconds: version.duration,
    sourceFrame: entry.sourceFrame,
    sourceSeconds: entry.sourceFrame / fps,
    clipFrame: entry.clipFrame,
    clipSeconds: entry.clipFrame === null ? null : entry.clipFrame / fps,
    inputs: {
      video: {
        path: source.path,
        mimeType: source.mimeType,
        byteLength: source.byteLength,
        width: source.width,
        height: source.height,
        representation:
          context.storage === "server" ? "review_playback" : "stored_video",
      },
      frames: frames.map((frame) => ({
        ...frame,
        sourceSeconds: frame.sourceFrame / fps,
        boundaryClamped:
          frame.sourceFrame !== entry.sourceFrame + frame.offsetFrames,
      })),
    },
    target: {
      kind: feedback.kind,
      status: feedback.status,
      text,
      image: entry.imagePath ?? null,
      audio: entry.audioPath ?? null,
      annotationBase: annotationBase ?? null,
      tags: feedbackFrameTags(feedback).map(
        ({ label, x, y, sourcePixelsPerUnit }) => ({
          label,
          x,
          y,
          sourcePixelsPerUnit,
        }),
      ),
      strokes: (feedback.strokes ?? []).map(({ id, points }) => ({
        id,
        points: points.map(([x, y]) => [x, y]),
      })),
      colorLabels: feedback.colorLabels ?? [],
    },
    quality: {
      published: feedback.status !== "draft",
      hasWrittenFeedback: text !== null,
      authoredByExporter: feedback.authorId
        ? feedback.authorId === context.exporterId
        : null,
    },
  };
}

export function feedbackDatasetManifest(
  context: FeedbackDatasetContext,
  records: ReturnType<typeof feedbackDatasetRecord>[],
  exportedAt: string,
) {
  return {
    schemaVersion,
    createdAt: exportedAt,
    projectId: context.projectId,
    projectRevision: context.revision,
    storage: context.storage,
    editorFramesPerSecond: fps,
    feedbackFile: "feedback.jsonl",
    counts: {
      pins: records.length,
      publishedPins: records.filter((record) => record.quality.published)
        .length,
      publishedPinsWithWrittenFeedback: records.filter(
        (record) =>
          record.quality.published && record.quality.hasWrittenFeedback,
      ).length,
      footageFiles: new Set(records.map((record) => record.inputs.video.path))
        .size,
    },
  };
}

export const feedbackDatasetGuide = `# SceneFlow feedback dataset

feedback.jsonl contains one row per feedback pin visible in the project at export time.
dataset.json records the schema version, project revision, editor frame rate and row counts.
feedback.html is the human review report. JSONL paths are relative to the root of the extracted ZIP.

## Inputs and targets

- inputs contains clean frames and the complete playable clip, stored once per reviewed source in each ZIP. Server footage is the review rendition. Browser footage is the stored local video.
- target contains feedback text, annotations, attachments and workflow status. Use target fields as labels when training feedback generation. Keep them out of the model inputs.
- An annotation base shows the review canvas when available. It may include multiple layers and previously baked marks. Tag and stroke coordinates are normalized to that review canvas. A value of null means the base is unavailable.
- sourceFrame and clipFrame are zero-based editor frame numbers. sourceSeconds and clipSeconds use seconds. A null clip time means the pin is outside the current trim. seekSeconds records the actual seek request used to capture a PNG. boundaryClamped identifies a missing neighbor replaced by the nearest available source frame.
- Use published pins with written feedback for a first text training set. Filter authoredByExporter for a set of your own notes. This field is relative to the account making the export and is null when the reviewer ID is unavailable. Drafts, drawings and voice notes remain available for curation. Voice audio has no automatic transcript. Workflow status describes review progress. Frames without a pin provide no verified example of correct animation.

## Combining exports

- Keep media paths scoped to each extracted archive. Select the latest applicable project snapshot for current records or deduplicate repeated pins by id. A later export can contain edited notes or omit deleted pins.
- Hold out whole projects or shots when measuring how the model works on unfamiliar footage. Keep related versions and sources with the same originalSha256 together across splits. A null hash means a verified original hash was unavailable. Recuts and near-duplicate sources may still need manual grouping.
- Reviewer identity fields are omitted from JSONL. Filenames, notes, audio, images and the HTML report can still contain identifying or private material. Review the material and usage rights before sharing the ZIP or using it for training.
`;
