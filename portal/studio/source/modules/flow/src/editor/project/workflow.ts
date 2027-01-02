import type { Clip, Feedback, Project, Stage, StageDefinition, TimelineSequence, Version } from "./types";
import { copySequenceSpecs } from "./clipSpecs.ts";
import { canUploadToShot } from "./shotWorkflow.ts";

type Actor = { id?: string; role: string };

export const canEditTimeline = (actor: Actor) => actor.role === "Admin" || actor.role === "Executive";
export const canApproveReview = (actor: Actor) => process.env.KHP_AUTH ? parent.qStudio.canApprove : canEditTimeline(actor);
export const canCompleteReview = (actor: Actor) => process.env.KHP_AUTH ? parent.qStudio.canComplete : actor.role === "Admin";

const DEFAULT_STAGES: StageDefinition[] = [
  { id: "Not Set", label: "Storyboard", color: "#8492a6" },
  { id: "Block", label: "Blocking", color: "#e5a742" },
  { id: "Animatics", label: "Cinematic", color: "#5a9dee" },
  { id: "Polished", label: "Polish", color: "#a78bfa" },
  { id: "Complete", label: "Complete", color: "#50bb8e" },
];

export function stageDefinitions(project?: Pick<Project, "stageDefinitions">): StageDefinition[] {
  const custom = project?.stageDefinitions ?? [];
  const stages = new Map(DEFAULT_STAGES.map((stage) => [stage.id, { ...stage }]));
  for (const stage of custom) {
    if (!stage.id?.trim() || !stage.label?.trim()) continue;
    const color = /^#[0-9a-f]{6}$/i.test(stage.color) ? stage.color : stages.get(stage.id)?.color ?? "#8492a6";
    stages.set(stage.id, { id: stage.id, label: stage.label.trim(), color });
  }
  return [...stages.values()];
}

export function stageLabel(stage: Stage | undefined, project?: Pick<Project, "stageDefinitions">) {
  return stageDefinitions(project).find((entry) => entry.id === stage)?.label ?? stage ?? "Storyboard";
}

export function stageColor(stage: Stage | undefined, project?: Pick<Project, "stageDefinitions">) {
  return stageDefinitions(project).find((entry) => entry.id === stage)?.color ?? "#8492a6";
}

const readableNumber = (value: string) => value.replace(/^0+(?=\d)/, "");

export function shotCode(name: string): { scene: string; shot: string; label: string } {
  const stem = name.replace(/\.[^.]+$/, "").trim();
  const explicit = stem.match(/(?:scene|sc|s)\s*[-_ ]?\s*(\d+)[-_ ]+(?:shot|sh)?\s*[-_ ]?\s*(\d+)/i);
  const pair = explicit ?? stem.match(/(?:^|\D)(\d+[A-Za-z]*)[_-](\d+)(?:\D|$)/);
  if (pair) {
    const scene = readableNumber(pair[1]);
    const suffix = stem.match(/(?:\d+)\s+([a-z]{1,3})$/i)?.[1]?.toUpperCase();
    const shot = readableNumber(pair[2]) + (suffix ? ` ${suffix}` : "");
    return { scene, shot, label: `${scene} - ${shot}` };
  }
  const label = stem.replace(/_/g, " ").replace(/\b0+(?=\d)/g, "").trim() || "Untitled";
  return { scene: label, shot: "", label };
}

export function feedbackStatusLabel(status: Feedback["status"] | undefined) {
  return ({ draft: "Draft", pending: "In progress", done: "In review", approved: "Approved", complete: "Complete" } as const)[status ?? "pending"];
}

// The stored pair describes the moment the note was given; these helpers follow later timeline edits.
type FeedbackAnchor = Pick<Feedback, "sourceTime"> & Partial<Pick<Feedback, "versionId">>;
type FeedbackPlacement = Pick<Clip, "offset"> & Partial<Pick<Clip, "active" | "versions" | "speed">>;
export function feedbackShotTime(feedback: FeedbackAnchor, clip: FeedbackPlacement): number {
  // Gap notes use a shot-relative anchor and survive filling the empty shot.
  if (feedback.versionId === "") return feedback.sourceTime;
  const version = clip.versions?.find((entry) => entry.id === feedback.versionId);
  const active = clip.versions?.find((entry) => entry.id === clip.active);
  const slipDelta = active?.originalPlacement ? clip.offset - active.originalPlacement.offset : 0;
  const inPoint = version?.originalPlacement ? version.originalPlacement.offset + slipDelta : clip.offset;
  return (feedback.sourceTime-inPoint)/(clip.speed??1);
}

export function feedbackTimelineTime(feedback: FeedbackAnchor, clip: Pick<Clip, "start"> & FeedbackPlacement): number {
  return clip.start + feedbackShotTime(feedback, clip);
}

export function withFeedbackTimecodes(feedback: Feedback, clip: Pick<Clip, "start"> & FeedbackPlacement): Feedback {
  return {
    ...feedback,
    timelineTime: Number.isFinite(feedback.timelineTime) ? feedback.timelineTime : feedbackTimelineTime(feedback, clip),
    shotTime: Number.isFinite(feedback.shotTime) ? feedback.shotTime : feedbackShotTime(feedback, clip),
  };
}

export function isPreviousFeedback(feedback: Pick<Feedback, "versionId">, clip: Pick<Clip, "active">) {
  return feedback.versionId !== clip.active;
}

export function personInitials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words.length > 1 ? `${Array.from(words[0])[0]}${Array.from(words.at(-1)!)[0]}`.toUpperCase() : Array.from(words[0] ?? "?").slice(0, 2).join("").toUpperCase();
}

export function personColor(idOrName: string) {
  let hash = 2166136261;
  for (const char of idOrName) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return ["#8b79d9", "#4b9dc3", "#ad7657", "#4e9b84", "#c16e97", "#a58c41", "#6d88cf", "#b66c62"][(hash >>> 0) % 8];
}

function snapshot(project: Project, id: string, name: string): TimelineSequence {
  return structuredClone({ id, name, allowOverlap: project.allowOverlap, sounds39:project.sounds39, layers: project.layers, clips: project.clips, feedback: project.feedback, shots: project.shots, shotDetails: project.shotDetails });
}

export function ensureTimelineSequences(project: Project): void {
  if (project.sequences?.length && project.sequences.some((entry) => entry.id === project.activeSequenceId)) return;
  const id = project.activeSequenceId ?? crypto.randomUUID();
  if (!project.activeSequenceId) copySequenceSpecs(project, "main", id);
  project.activeSequenceId = id;
  project.sequences = [...(project.sequences ?? []).filter((entry) => entry.id !== id), snapshot(project, id, "Timeline 1")];
}

export function synchronizeActiveSequence(project: Project): void {
  const versions = new Map(project.clips.flatMap((clip) => clip.versions.map((version) => [version.id, version] as const)));
  if (project.mediaBin)
    project.mediaBin = project.mediaBin.map((item) => {
      const latest = versions.get(item.version.id);
      return latest ? { ...item, version: { ...item.version, stage: latest.stage, displayName: latest.displayName, reviewStatus: latest.reviewStatus, submittedAt: latest.submittedAt } } : item;
    });
  if (!project.sequences?.length || !project.activeSequenceId) return;
  const current = project.sequences.find((entry) => entry.id === project.activeSequenceId);
  if (!current) return;
  const notes = new Map(project.feedback.map((item) => [item.id, item]));
  project.sequences = project.sequences.map((entry) => {
    if (entry.id === current.id) return snapshot(project, entry.id, entry.name);
    const sequence = structuredClone(entry);
    // A duplicated edit keeps its placement geometry, while shared versions keep the latest review decision.
    for (const clip of sequence.clips)
      for (const version of clip.versions) {
        const latest = versions.get(version.id);
        if (!latest) continue;
        version.stage = latest.stage;
        version.displayName = latest.displayName;
        version.reviewStatus = latest.reviewStatus;
        version.submittedAt = latest.submittedAt;
      }
    sequence.feedback = sequence.feedback.map((item) => {
      const latest = notes.get(item.id);
      if (!latest) return item;
      if (latest.versionId === item.versionId && latest.sourceTime === item.sourceTime)
        return { ...structuredClone(latest), clipId: item.clipId, timelineTime: item.timelineTime, shotTime: item.shotTime };
      return { ...item, status: latest.status, reverted: latest.reverted, revertCount: latest.revertCount, replies: structuredClone(latest.replies) };
    });
    return sequence;
  });
}

export function switchTimelineSequence(project: Project, sequenceId: string): boolean {
  if (!project.sequences?.some((entry) => entry.id === sequenceId) || project.activeSequenceId === sequenceId) return false;
  synchronizeActiveSequence(project);
  const sequence = structuredClone(project.sequences.find((entry) => entry.id === sequenceId)!);
  Object.assign(project, { activeSequenceId: sequence.id, allowOverlap: sequence.allowOverlap, sounds39:sequence.sounds39, layers: sequence.layers, clips: sequence.clips, feedback: sequence.feedback, shots: sequence.shots, shotDetails: sequence.shotDetails });
  return true;
}

export function createTimelineSequence(project: Project, name: string, options: { duplicate?: boolean; id?: string } = {}): string {
  ensureTimelineSequences(project);
  synchronizeActiveSequence(project);
  const id = options.id ?? crypto.randomUUID();
  if (project.sequences!.some((entry) => entry.id === id)) throw new Error("That timeline already exists.");
  if (options.duplicate) copySequenceSpecs(project, project.activeSequenceId!, id);
  const sequence = options.duplicate ? snapshot(project, id, name.trim() || "New timeline") : { id, name: name.trim() || "New timeline", layers: [{ id: "parent", name: "Timeline 1", visible: true, locked: false }], clips: [], feedback: [], shots: {} };
  project.sequences!.push(sequence);
  switchTimelineSequence(project, id);
  return id;
}

export function deleteTimelineSequence(project: Project, sequenceId: string): boolean {
  if (!project.sequences?.some((entry) => entry.id === sequenceId)) return false;
  if (project.sequences.length < 2) throw new Error("Keep at least one timeline in the project.");
  synchronizeActiveSequence(project);
  if (project.activeSequenceId === sequenceId) {
    const index = project.sequences.findIndex((entry) => entry.id === sequenceId);
    const next = project.sequences[index + 1] ?? project.sequences[index - 1];
    switchTimelineSequence(project, next.id);
  }
  project.sequences = project.sequences.filter((entry) => entry.id !== sequenceId);
  const specs = project.workspaceSettings?.clipSpecs;
  if (specs && typeof specs === "object" && !Array.isArray(specs))
    project.workspaceSettings!.clipSpecs = Object.fromEntries(Object.entries(specs).filter(([key]) => !key.startsWith(`${sequenceId}:`)));
  return true;
}

export function allProjectFeedback(project: Project): Feedback[] {
  const items = new Map<string, Feedback>();
  for (const sequence of project.sequences ?? []) {
    if (sequence.id === project.activeSequenceId) continue;
    for (const item of sequence.feedback) items.set(item.id, item);
  }
  for (const item of project.feedback) items.set(item.id, item);
  return [...items.values()];
}

export function newlyPublishedFeedback(before: Project, after: Project): Feedback[] {
  const previous = new Map(allProjectFeedback(before).map((item) => [item.id, item]));
  return allProjectFeedback(after).filter((item) => item.status !== "draft" &&
    (!previous.has(item.id) || previous.get(item.id)?.status === "draft"));
}

export function allProjectClips(project: Project): Clip[] {
  const clips = new Map<string, Clip>();
  const add = (clip: Clip) => {
    const previous = clips.get(clip.id);
    const versions = new Map([...(previous?.versions ?? []), ...clip.versions].map((version) => [version.id, version]));
    clips.set(clip.id, { ...clip, versions: [...versions.values()] });
  };
  for (const sequence of project.sequences ?? []) {
    if (sequence.id === project.activeSequenceId) continue;
    for (const clip of sequence.clips) add(clip);
  }
  for (const clip of project.clips) add(clip);
  return [...clips.values()];
}

export function normalizeProjectWorkflow(project: Project): Project {
  const copy = structuredClone(project);
  function normalize(timeline: Pick<Project, "clips" | "feedback">) {
    const clips = new Map(timeline.clips.map((clip) => [clip.id, clip]));
    timeline.feedback = timeline.feedback.map((feedback) => {
      const clip = clips.get(feedback.clipId);
      return clip ? withFeedbackTimecodes(feedback, clip) : feedback;
    });
  }
  normalize(copy);
  for (const sequence of copy.sequences ?? []) normalize(sequence);
  synchronizeActiveSequence(copy);
  return copy;
}

// Timeline checkpoints restore the edit while keeping the latest review decisions.
export function preserveVersionReviewState(snapshot: Project, current: Project, history: Project[] = []): void {
  const versions = new Map([...history].reverse().concat(current).flatMap((project) => [
    ...(project.mediaBin ?? []).map((entry) => [entry.version.id, entry.version] as const),
    ...allProjectClips(project).flatMap((clip) => clip.versions.map((version) => [version.id, version] as const)),
  ]));
  for (const timeline of [snapshot, ...(snapshot.sequences ?? [])])
    for (const clip of timeline.clips)
      for (const version of clip.versions) {
        const existing = versions.get(version.id);
        if (!existing) continue;
        version.reviewStatus = existing.reviewStatus;
        version.submittedAt = existing.submittedAt;
      }
}

const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function unchangedShotDetails(before: Project, after: Project): boolean {
  const newClips = after.clips.filter((clip) => !before.clips.some((entry) => entry.id === clip.id));
  const newNames = new Set(newClips.map((clip) => clip.name));
  const newIds = new Set(newClips.map((clip) => clip.parentId ?? clip.id));
  const additionsOnly = (old: Record<string, Record<string, string>> = {}, next: Record<string, Record<string, string>> = {}, allowed: Set<string>) =>
    Object.entries(old).every(([key, value]) => equal(value, next[key])) &&
    Object.entries(next).every(([key, value]) => Object.hasOwn(old, key) ||
      allowed.has(key) && !!value && Object.values(value).every((text) => typeof text === "string" && !text.trim()));
  return additionsOnly(before.shots, after.shots, newNames) && additionsOnly(before.shotDetails, after.shotDetails, newIds);
}

function versionChangeAllowed(before: Version | undefined, after: Version, actor: Actor): boolean {
  if (before?.reviewStatus === after.reviewStatus) return true;
  if (after.reviewStatus === "complete") return canCompleteReview(actor);
  if (before?.reviewStatus === "complete") return canCompleteReview(actor);
  if (after.reviewStatus === "approved" || before?.reviewStatus === "approved") return canApproveReview(actor);
  return canEditTimeline(actor) || after.authorId === actor.id;
}

// Members can upload to explicitly assigned or permitted shots. Supervisors control the cut and assignments.
export function mayApplyProjectChange(before: Project, after: Project, actor: Actor): boolean {
  const versions = (project: Project) => [...(project.mediaBin ?? []).map((item) => item.version), ...(project.sequences ?? []).filter((sequence) => sequence.id !== project.activeSequenceId).flatMap((sequence) => sequence.clips.flatMap((clip) => clip.versions)), ...project.clips.flatMap((clip) => clip.versions)];
  const oldVersions = new Map(versions(before).map((version) => [version.id, version]));
  for (const version of versions(after))
    if (!versionChangeAllowed(oldVersions.get(version.id), version, actor)) return false;
  if (canEditTimeline(actor)) return true;
  if (!equal(before.workspaceSettings?.clipSpecs, after.workspaceSettings?.clipSpecs)) return false;
  if (!equal(before.workspaceSettings?.shotWorkflow, after.workspaceSettings?.shotWorkflow) || !equal(before.workspaceSettings?.shotSheet, after.workspaceSettings?.shotSheet)) return false;
  if (!equal(before.workspaceSettings?.mediaFolders, after.workspaceSettings?.mediaFolders) || !equal(before.workspaceSettings?.mediaBinFolders, after.workspaceSettings?.mediaBinFolders)) return false;
  if (!actor.id || !equal(before.stageDefinitions, after.stageDefinitions) || before.title !== after.title) return false;
  const immutableVersion = (version: Version) => {
    const { displayName: _name, stage: _stage, reviewStatus: _status, submittedAt: _submitted, originalPlacement: _placement, ...original } = version;
    return original;
  };
  for (const item of after.mediaBin ?? []) {
    const old = before.mediaBin?.find((entry) => entry.id === item.id);
    if(old&&actor.role==="Member"&&equal({...old,version:{...old.version,stage:item.version.stage}},item))continue;
    if ((!old || !equal(old, item)) && item.version.authorId !== actor.id) return false;
    if (old && !equal(immutableVersion(old.version), immutableVersion(item.version))) return false;
  }
  if ((before.mediaBin ?? []).some((item) => !after.mediaBin?.some((entry) => entry.id === item.id) && item.version.authorId !== actor.id)) return false;
  // Switching a saved timeline is a viewing action; editing its contents still uses the same rules.
  let base = before;
  if (before.activeSequenceId !== after.activeSequenceId) {
    base = structuredClone(before);
    if (!after.activeSequenceId || !switchTimelineSequence(base, after.activeSequenceId)) return false;
  }
  const introducesUpload = after.clips.some((clip) => {
    const prior = base.clips.find((entry) => entry.id === clip.id);
    return !prior || clip.versions.some((version) => !prior.versions.some((entry) => entry.id === version.id));
  });
  const overlapChanged = !!base.allowOverlap !== !!after.allowOverlap;
  if (!equal(base.layers, after.layers) || overlapChanged && (!after.allowOverlap || !introducesUpload) || !unchangedShotDetails(base, after)) return false;
  const oldClips = new Map(base.clips.map((clip) => [clip.id, clip]));
  if (!equal(base.clips.map((clip) => clip.id), after.clips.filter((clip) => oldClips.has(clip.id)).map((clip) => clip.id))) return false;
  if (base.clips.some((clip) => !after.clips.some((entry) => entry.id === clip.id))) return false;
  for (const clip of after.clips) {
    const prior = oldClips.get(clip.id);
    if (!prior) return false;
    if (clip.versions.some((version) => !prior.versions.some((entry) => entry.id === version.id)) && !canUploadToShot(base, clip.id, actor)) return false;
    const geometry = (entry: Clip) => ({ id: entry.id, name: entry.name, layerId: entry.layerId, parentId: entry.parentId, start: entry.start, length: entry.length, offset: entry.offset, hidden: entry.hidden,speed:entry.speed });
    if (!equal(geometry(prior), geometry(clip))) return false;
    if (prior.active !== clip.active && !clip.versions.some((version) => version.id === clip.active && version.authorId === actor.id && !prior.versions.some((entry) => entry.id === version.id))) return false;
    if (prior.versions.some((version) => !clip.versions.some((entry) => entry.id === version.id))) return false;
    for (const version of clip.versions) {
      const old = prior.versions.find((entry) => entry.id === version.id);
      if (!old && version.authorId !== actor.id) return false;
      if(old&&canUploadToShot(base,clip.id,actor)&&equal({...old,projectFiles:version.projectFiles},version)&&!old.projectFiles?.some(file=>!version.projectFiles?.some(f=>equal(f,file))))continue;
      if(old&&actor.role==="Member"&&equal({...old,stage:version.stage},version))continue;
      if (old && !equal(old, version) && old.authorId !== actor.id) return false;
      if(old&&!old.delivery&&old.reviewStatus==="complete"&&version.delivery?.master&&canUploadToShot(base,clip.id,actor)&&equal({...old,delivery:version.delivery},version))continue;
      if (old && !equal(immutableVersion(old), immutableVersion(version))) return false;
    }
  }
  const sequenceStructure = (project: Project) => project.sequences?.map((sequence) => ({ id: sequence.id, name: sequence.name }));
  if (!equal(sequenceStructure(base), sequenceStructure(after))) return false;
  const mirrored = normalizeProjectWorkflow(base);
  mirrored.clips = after.clips;
  mirrored.feedback = after.feedback;
  synchronizeActiveSequence(mirrored);
  for (const sequence of after.sequences ?? []) {
    if (sequence.id === after.activeSequenceId) continue;
    const prior = mirrored.sequences?.find((entry) => entry.id === sequence.id);
    if (!equal(prior, sequence)) return false;
  }
  return true;
}
