import { getItemMedia } from "@khp/platform/media-client";
import { strToU8, Zip, ZipPassThrough } from "fflate";
import { feedbackFrameTags } from "../project/frameFeedback";
import { mediaUrl } from "../project/storage";
import type { Project } from "../project/types";
import { paintStrokes } from "../review/frameAnnotations";
import { paintFrameTag } from "../review/paintFrameTag";
import { fps } from "../timeline/timelineEdits";
import {
  type DatasetFrame,
  type FeedbackDatasetContext,
  feedbackDatasetGuide,
  feedbackDatasetManifest,
  feedbackDatasetRecord,
} from "./feedbackDataset";
import { feedbackExportPlan, feedbackReport } from "./feedbackExportPlan";
import { png } from "./frameCapture";
import { openVideo, releaseVideo, seekVideo } from "./mediaDom";
import { downloadMedia } from "./mediaExport";

async function mediaBlob(id: string, signal: AbortSignal) {
  const response = await fetch(await mediaUrl(id), { signal });
  if (!response.ok) throw new Error("A feedback media file is unavailable.");
  return response.blob();
}

async function attachmentImage(blob: Blob) {
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not capture the feedback image.");
    context.drawImage(bitmap, 0, 0);
    return await png(canvas);
  } finally {
    bitmap.close();
  }
}

const audioExtensions: Record<string, string> = {
  "audio/ogg": "ogg",
  "audio/webm": "webm",
  "audio/mp4": "m4a",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/aac": "aac",
};

const videoExtensions: Record<string, string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/x-m4v": "m4v",
  "video/x-matroska": "mkv",
  "video/x-msvideo": "avi",
  "video/mp2t": "m2ts",
};

export async function exportFeedback(
  project: Project,
  dataset: FeedbackDatasetContext,
  progress: (message: string) => void,
  signal: AbortSignal,
  beforeDownload?: () => Promise<void>,
) {
  const entries = feedbackExportPlan(project);
  if (!entries.length)
    throw new Error("This project has no feedback to export.");

  const exportedAt = new Date().toISOString();
  const files: BlobPart[] = [];
  let archiveBytes = 0;
  let archiveFileCount = 0;
  const zip = new Zip((error, bytes) => {
    if (error) throw error;
    archiveBytes += bytes.byteLength;
    if (archiveBytes >= 0xffffffff)
      throw new Error("This feedback archive exceeds the 4 GB ZIP limit.");
    files.push(bytes);
  });
  function fileEntry(path: string) {
    signal.throwIfAborted();
    if (++archiveFileCount >= 0xffff)
      throw new Error(
        "This feedback archive exceeds the ZIP file count limit.",
      );
    const file = new ZipPassThrough(path);
    zip.add(file);
    return file;
  }
  function add(path: string, bytes: Uint8Array) {
    fileEntry(path).push(bytes, true);
  }
  async function addVideo(path: string, blob: Blob) {
    const file = fileEntry(path);
    const reader = blob.stream().getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        signal.throwIfAborted();
        if (done) break;
        file.push(value);
      }
      file.push(new Uint8Array(), true);
    } finally {
      await reader.cancel();
      reader.releaseLock();
    }
  }

  const byMedia = new Map<string, typeof entries>();
  for (const entry of entries) {
    const id = entry.version.mediaId;
    const pins = byMedia.get(id);
    if (pins) pins.push(entry);
    else byMedia.set(id, [entry]);
  }
  let completed = 0;
  let nextSource = 0;
  const records: ReturnType<typeof feedbackDatasetRecord>[] = [];
  try {
    for (const [mediaId, pins] of byMedia) {
      let video: HTMLVideoElement | undefined;
      let playbackUrl: string | undefined;
      let currentPin = pins[0];
      try {
        signal.throwIfAborted();
        progress(`Exporting feedback ${completed + 1} of ${entries.length}…`);
        const originalSha256 =
          !process.env.KHP_AUTH && dataset.storage === "server"
            ? (await getItemMedia(mediaId, signal)).sha256
            : null;
        const playback = await mediaBlob(mediaId, signal);
        playbackUrl = URL.createObjectURL(playback);
        video = await openVideo(playbackUrl, signal);
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Could not capture the video frames.");
        const mimeType = playback.type || "application/octet-stream";
        const ext = videoExtensions[mimeType.split(";")[0]] ?? "bin";
        const source = {
          path: `footage/${String(++nextSource).padStart(3, "0")}.${ext}`,
          mimeType,
          byteLength: playback.size,
          width: video.videoWidth,
          height: video.videoHeight,
          originalSha256,
        };
        await addVideo(source.path, playback);
        for (const entry of pins) {
          currentPin = entry;
          progress(`Exporting feedback ${completed + 1} of ${entries.length}…`);
          const { feedback, folder } = entry;
          const tags = feedbackFrameTags(feedback);
          const frames: DatasetFrame[] = [];
          for (const frame of entry.frames) {
            const videoEnd = Number.isFinite(video.duration)
              ? video.duration
              : entry.version.duration;
            // Sample inside the frame interval so millisecond-rounded timestamps
            // in a seekable rendition resolve to the intended editor frame.
            const time = Math.min(
              (frame.number + 0.5) / fps,
              Math.max(0, videoEnd - 0.001),
            );
            await seekVideo(video, time, signal);
            context.clearRect(0, 0, canvas.width, canvas.height);
            context.drawImage(video, 0, 0);
            add(
              frame.path,
              new Uint8Array(await (await png(canvas)).arrayBuffer()),
            );
            frames.push({
              role: frame.role,
              path: frame.path,
              sourceFrame: frame.number,
              offsetFrames: frame.offsetFrames,
              seekSeconds: time,
            });
            if (
              frame.label === "At pin" &&
              !feedback.image &&
              (tags.length || feedback.strokes?.length)
            ) {
              for (const tag of tags) paintFrameTag(context, tag);
              paintStrokes(context, feedback.strokes ?? []);
              entry.imagePath = `${folder}/feedback-image.png`;
              add(
                entry.imagePath,
                new Uint8Array(await (await png(canvas)).arrayBuffer()),
              );
            }
          }
          if (feedback.image) {
            const image = await attachmentImage(
              await mediaBlob(feedback.image, signal),
            );
            entry.imagePath = `${folder}/feedback-image.png`;
            add(entry.imagePath, new Uint8Array(await image.arrayBuffer()));
          }
          if (feedback.audio) {
            const audio = await mediaBlob(feedback.audio, signal);
            const ext = audioExtensions[audio.type.split(";")[0]] ?? "bin";
            entry.audioPath = `${folder}/voice.${ext}`;
            add(entry.audioPath, new Uint8Array(await audio.arrayBuffer()));
          }
          let annotationBase:
            | { path: string; hasBakedMarks: boolean }
            | undefined;
          if (feedback.frameImage) {
            const sameAsFeedbackImage = feedback.frameImage === feedback.image;
            const path =
              sameAsFeedbackImage && entry.imagePath
                ? entry.imagePath
                : `${folder}/annotation-base.png`;
            if (!sameAsFeedbackImage) {
              const base = await attachmentImage(
                await mediaBlob(feedback.frameImage, signal),
              );
              add(path, new Uint8Array(await base.arrayBuffer()));
            }
            annotationBase = {
              path,
              hasBakedMarks:
                sameAsFeedbackImage || !!feedback.hasBakedAnnotations,
            };
          }
          records.push(
            feedbackDatasetRecord(
              dataset,
              entry,
              source,
              frames,
              annotationBase,
            ),
          );
          completed++;
        }
      } catch (error) {
        signal.throwIfAborted();
        const { shotName, version } = currentPin;
        throw new Error(
          `${shotName} (${version.filename}): ${error instanceof Error ? error.message : "Could not export feedback."}`,
        );
      } finally {
        if (video) releaseVideo(video);
        if (playbackUrl) URL.revokeObjectURL(playbackUrl);
      }
    }
    add("feedback.html", strToU8(feedbackReport(project.title, entries)));
    const jsonl = records.map((record) => JSON.stringify(record)).join("\n");
    const manifest = feedbackDatasetManifest(dataset, records, exportedAt);
    add("feedback.jsonl", strToU8(`${jsonl}\n`));
    add("dataset.json", strToU8(`${JSON.stringify(manifest, null, 2)}\n`));
    add("DATASET.md", strToU8(feedbackDatasetGuide));
    zip.end();
    signal.throwIfAborted();
    const title = project.title
      .replace(/[\p{Cc}<>:"/\\|?*]/gu, "_")
      .trim()
      .slice(0, 120);
    if(beforeDownload)await beforeDownload();
    signal.throwIfAborted();
    downloadMedia(
      new Blob(files, { type: "application/zip" }),
      `${title || "SceneFlow"}-feedback.zip`,
    );
    return entries.length;
  } catch (error) {
    zip.terminate();
    throw error;
  }
}
