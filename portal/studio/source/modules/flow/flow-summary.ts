import { currentVersion, type Project } from "./src/editor/project/types.ts";
import {
  allProjectFeedback,
  allProjectClips,
  feedbackTimelineTime,
  shotCode,
  switchTimelineSequence,
} from "./src/editor/project/workflow.ts";
import {
  readShotWorkflow,
  shotReviewStatus,
} from "./src/editor/project/shotWorkflow.ts";

// Prefer the active edit when a historical sequence contains the same IDs.
export function focusFlowSource(project: Project, source?: string) {
  if (!source) return;
  const contains = (p: Pick<Project, "clips" | "feedback">) =>
    p.clips.some((c) => c.id === source) ||
    p.feedback.some((f) => f.id === source && f.status !== "draft");
  if (contains(project)) return;
  const target = project.sequences?.find(
    (seq) => seq.id !== project.activeSequenceId && contains(seq),
  );
  if (target) switchTimelineSequence(project, target.id);
}

export function flowSummary(p: Project) {
  const sequences = [
    { ...p, id: p.activeSequenceId },
    ...(p.sequences || []).filter((seq) => seq.id !== p.activeSequenceId),
  ];
  const clipSequences = new Map<string, (typeof sequences)[number]>();
  const noteSequences = new Map<string, (typeof sequences)[number]>();
  for (const seq of sequences.reverse()) {
    for (const clip of seq.clips) clipSequences.set(clip.id, seq);
    for (const note of seq.feedback) noteSequences.set(note.id, seq);
  }
  const shots = allProjectClips(p)
    .filter((c) => !c.spacer)
    .map((c) => {
      const v = currentVersion(c);
      const seq = clipSequences.get(c.id);
      return {
        id: c.id,
        name: c.name,
        category: "Shots",
        shot: c.name,
        sequenceId: seq?.id,
        scene: shotCode(c.name).scene,
        shotCode: shotCode(c.name).shot,
        owner: readShotWorkflow(p, c).assigneeId,
        status: shotReviewStatus(p, c),
        start: c.start,
        offset: c.offset,
        speed: c.speed,
        length: c.length,
        stage: v?.stage,
        version: v?.id,
        url: v?.mediaId,
        filename: v?.filename,
      };
    });
  const items = allProjectFeedback(p).map((f) => {
    const seq = noteSequences.get(f.id);
    const c = seq?.clips.find((clip) => clip.id === f.clipId && !clip.spacer);
    const v = c?.versions.find((take) => take.id === f.versionId);
    const time =
      c && Number.isFinite(f.sourceTime)
        ? feedbackTimelineTime(f, c)
        : f.timelineTime;
    return {
      id: f.id,
      category: "Feedback",
      sequenceId: seq?.id,
      clipId: f.clipId,
      name: f.text || f.tagLabels?.join(", ") || f.kind + " feedback",
      created: f.created,
      authorId: f.authorId,
      author: f.author,
      replies: f.replies,
      level: f.difficulty,
      status: f.status,
      department: f.department,
      owner: f.assigneeId,
      shot: c?.name,
      shotCode: c && shotCode(c.name).shot,
      scene: c && shotCode(c.name).scene,
      version: f.versionId,
      url: v?.mediaId,
      filename: v?.filename,
      time: time ?? f.sourceTime,
      capturedTime: f.timelineTime,
      sourceTime: f.sourceTime,
      unavailable: Boolean((f.clipId && !c) || (f.versionId && !v)),
    };
  });
  return { shots, items };
}
