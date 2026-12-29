import { feedbackFrameTags } from "../project/frameFeedback";
import {
  type Feedback,
  type Project,
  timecode,
  type Version,
} from "../project/types";
import { fps } from "../timeline/timelineEdits";

const frameSlots = [
  { role: "before", label: "Before pin", name: "before.png", offset: -1 },
  { role: "at_pin", label: "At pin", name: "at-pin.png", offset: 0 },
  { role: "after", label: "After pin", name: "after.png", offset: 1 },
] as const;

export type FeedbackExportEntry = {
  feedback: Feedback;
  shotName: string;
  shotId: string;
  version: Version;
  sourceFrame: number;
  clipFrame: number | null;
  folder: string;
  frames: {
    role: (typeof frameSlots)[number]["role"];
    label: string;
    number: number;
    offsetFrames: number;
    path: string;
  }[];
  imagePath?: string;
  audioPath?: string;
};

export function feedbackExportPlan(
  project: Pick<Project, "feedback" | "clips">,
): FeedbackExportEntry[] {
  const clips = new Map(project.clips.map((clip) => [clip.id, clip]));
  return project.feedback
    .map((feedback) => {
      const clip = clips.get(feedback.clipId);
      const version = clip?.versions.find(
        (item) => item.id === feedback.versionId,
      );
      if (
        !clip ||
        !version?.mediaId ||
        !Number.isFinite(version.duration) ||
        version.duration <= 0
      )
        throw new Error(
          `The footage for feedback on ${clip?.name ?? "a missing shot"} is unavailable.`,
        );
      if (!Number.isFinite(feedback.sourceTime) || feedback.sourceTime < 0)
        throw new Error(
          `A feedback pin on ${clip.name} has an invalid timestamp.`,
        );
      return { clip, version, feedback };
    })
    .sort(
      (a, b) =>
        a.clip.start - b.clip.start ||
        a.feedback.sourceTime - b.feedback.sourceTime,
    )
    .map(({ clip, version, feedback }, index) => {
      const sourceFrame = Math.round(feedback.sourceTime * fps);
      const relativeFrame = sourceFrame - Math.round(clip.offset * fps);
      const clipFrame =
        relativeFrame >= 0 && relativeFrame < Math.round(clip.length * fps)
          ? relativeFrame
          : null;
      const last = Math.max(0, Math.ceil(version.duration * fps - 1e-7) - 1);
      const folder = `feedback/${String(index + 1).padStart(3, "0")}`;
      return {
        feedback,
        shotName: clip.name,
        shotId: clip.parentId ?? clip.id,
        version,
        sourceFrame,
        clipFrame,
        folder,
        frames: frameSlots.map(({ role, label, name, offset }) => ({
          role,
          label,
          number: Math.min(last, Math.max(0, sourceFrame + offset)),
          offsetFrames: offset,
          path: `${folder}/${name}`,
        })),
      };
    });
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function feedbackReport(title: string, entries: FeedbackExportEntry[]) {
  const cards = entries
    .map(
      ({
        feedback,
        shotName,
        version,
        sourceFrame,
        clipFrame,
        frames,
        imagePath,
        audioPath,
      }) => {
        const tags = feedbackFrameTags(feedback)
          .map((tag) => tag.label)
          .join(", ");
        const clipTime =
          clipFrame === null
            ? "Outside current trim"
            : timecode(clipFrame / fps);
        return `<article>
<h2>${escapeHtml(shotName)} <small>${clipTime}</small></h2>
<dl><dt>Original file</dt><dd>${escapeHtml(version.filename)}</dd>
${clipFrame !== sourceFrame ? `<dt>Source time</dt><dd>${timecode(sourceFrame / fps)}</dd>` : ""}
<dt>Reviewer</dt><dd>${escapeHtml(feedback.author || "Unknown")}</dd>
<dt>Status</dt><dd>${escapeHtml(feedback.status)}</dd>
${tags ? `<dt>Frame tags</dt><dd>${escapeHtml(tags)}</dd>` : ""}</dl>
${feedback.text ? `<p class="note">${escapeHtml(feedback.text)}</p>` : ""}
<div class="frames">${frames
          .map(
            (frame) =>
              `<figure><a href="${frame.path}"><img src="${frame.path}" alt="${frame.label}" loading="lazy"></a><figcaption>${frame.label} · ${timecode(frame.number / fps)}</figcaption></figure>`,
          )
          .join("")}</div>
${imagePath ? `<figure><a href="${imagePath}"><img src="${imagePath}" alt="Feedback image" loading="lazy"></a><figcaption>Feedback image</figcaption></figure>` : ""}
${audioPath ? `<p><audio src="${audioPath}" controls preload="none"></audio> <a href="${audioPath}">Open voice note</a></p>` : ""}
</article>`;
      },
    )
    .join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} — Feedback</title>
<style>
body { max-width: 68rem; margin: auto; padding: 1.5rem; font: 1rem/1.5 system-ui, sans-serif; }
article { border-top: 1px solid #aaa; margin-top: 1.5rem; padding-top: .75rem; break-inside: avoid; }
h2 small { margin-left: .5rem; font: 1rem ui-monospace, monospace; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: .2rem .75rem; }
dt, figcaption { font-weight: 600; }
dd, figure { margin: 0; overflow-wrap: anywhere; }
.note { white-space: pre-wrap; overflow-wrap: anywhere; }
.frames { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); gap: .75rem; margin: .75rem 0; }
img { display: block; max-width: 100%; height: auto; background: #eee; }
</style>
</head>
<body>
<h1>${escapeHtml(title)} — Feedback</h1>
<p>${entries.length} ${entries.length === 1 ? "pin" : "pins"} · Clip time (MM:SS:FF at ${fps} fps). Frame captions use source time.</p>
${cards}
</body>
</html>`;
}
