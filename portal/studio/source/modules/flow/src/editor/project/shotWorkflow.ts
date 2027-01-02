import type {
  Clip,
  Feedback,
  JsonValue,
  Project,
  ReviewStatus,
} from "./types.ts";
import { currentVersion } from "./types.ts";

export type ShotActor = { id?: string; role: string };
export type ShotRecord = {
  assigneeId?: string;
  supervisorId?: string;
  uploadDate?:string;
  plannedStage?:string;
  uploaders?: string[];
  status?: ReviewStatus;
  statusVersionId?: string;
  statusChangedAt?: number;
  notes?: string;
};
export type ShotColumn = { id: string; label: string };
type ShotWorkflow = {
  records: Record<string, ShotRecord>;
  restrictedUsers: string[];
};
type ShotSheet = {
  columns: ShotColumn[];
  cells: Record<string, Record<string, string>>;
};
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const text = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";
const strings = (value: unknown) =>
  Array.isArray(value)
    ? [
        ...new Set(
          value.filter(
            (item): item is string => typeof item === "string" && !!item.trim(),
          ),
        ),
      ]
    : [];
const statuses = new Set(["pending", "done", "approved", "complete"]);
export const canManageShots = (actor: ShotActor) =>
  actor.role === "Admin" || actor.role === "Executive";
export const shotKey = (clip: Pick<Clip, "id" | "parentId">) =>
  clip.parentId ?? clip.id;

export function shotWorkflow(project: Project): ShotWorkflow {
  const data = object(project.workspaceSettings?.shotWorkflow);
  const records: Record<string, ShotRecord> = {};
  for (const [id, value] of Object.entries(object(data.records))) {
    const entry = object(value);
    records[id] = { ...(text(entry.plannedStage)?{plannedStage:text(entry.plannedStage)}:{}), ...(text(entry.uploadDate)?{uploadDate:text(entry.uploadDate)}:{}),
      ...(text(entry.assigneeId) ? { assigneeId: text(entry.assigneeId) } : {}),
      ...(text(entry.supervisorId)
        ? { supervisorId: text(entry.supervisorId) }
        : {}),
      ...(strings(entry.uploaders).length
        ? { uploaders: strings(entry.uploaders) }
        : {}),
      ...(statuses.has(text(entry.status))
        ? {
            status: text(entry.status) as ReviewStatus,
            statusVersionId:
              typeof entry.statusVersionId === "string"
                ? entry.statusVersionId
                : "",
          }
        : {}),
      ...(Number.isFinite(entry.statusChangedAt)
        ? { statusChangedAt: Number(entry.statusChangedAt) }
        : {}),
      ...(typeof entry.notes === "string" ? { notes: entry.notes } : {}),
    };
  }
  return { records, restrictedUsers: strings(data.restrictedUsers) };
}
export function readShotWorkflow(
  project: Project,
  clip: Clip | string,
): ShotRecord {
  const value =
    typeof clip === "string"
      ? project.clips.find((item) => item.id === clip)
      : clip;
  return (
    shotWorkflow(project).records[value ? shotKey(value) : String(clip)] ?? {}
  );
}
export function writeShotWorkflow(
  project: Project,
  clipId: string,
  changes: Partial<ShotRecord>,
): void {
  const clip = project.clips.find((item) => item.id === clipId);
  if (!clip) throw new Error("This shot is no longer on the timeline.");
  const data = shotWorkflow(project);
  const id = shotKey(clip);
  const next = { ...data.records[id], ...changes };
  for (const key of Object.keys(next) as (keyof ShotRecord)[])
    if (next[key] === undefined) delete next[key];
  data.records[id] = next;
  project.workspaceSettings ??= {};
  project.workspaceSettings.shotWorkflow = data as unknown as JsonValue;
}
export function setShotReviewStatus(
  project: Project,
  clipId: string,
  status: ReviewStatus | undefined,
  now = Date.now(),
): void {
  const clip = project.clips.find((item) => item.id === clipId);
  if (!clip) throw new Error("This shot is no longer on the timeline.");
  const primary =
    project.clips.find((item) => item.id === shotKey(clip)) ?? clip;
  if(process.env.KHP_AUTH){
    const active=currentVersion(primary);
    if(active)active.reviewStatus=status??"pending";
  }
  writeShotWorkflow(project, primary.id, {
    status,
    statusVersionId: status === undefined ? undefined : primary.active,
    statusChangedAt: status === undefined ? undefined : now,
  });
}
export function shotReviewStatus(project: Project, clip: Clip): ReviewStatus {
  const primary =
    project.clips.find((item) => item.id === shotKey(clip)) ?? clip;
  const record = readShotWorkflow(project, primary);
  if (record.status && record.statusVersionId === primary.active)
    return record.status;
  const version = currentVersion(primary);
  return (
    version?.reviewStatus ??
    (version?.stage === "Complete" ? "complete" : "pending")
  );
}
export function canUploadToShot(
  project: Project,
  clipId: string | undefined,
  actor: ShotActor,
): boolean {
  if (!actor.id) return false;
  if (process.env.KHP_AUTH && !parent.qStudio.canUpload) return false;
  if (canManageShots(actor)) return true;
  if (actor.role !== "Member" || !clipId) return false;
  const clip = project.clips.find((item) => item.id === clipId);
  if (!clip) return false;
  const record = readShotWorkflow(project, clip);
  return (
    record.assigneeId === actor.id || record.supervisorId===actor.id || currentVersion(clip)?.authorId===actor.id ||
    record.uploaders?.includes(actor.id) === true
  );
}
export function hasRestrictedShotView(
  project: Project,
  actor: ShotActor,
): boolean {
  return (
    !canManageShots(actor) &&
    !!actor.id &&
    shotWorkflow(project).restrictedUsers.includes(actor.id)
  );
}
export function canViewShot(
  project: Project,
  clip: Clip,
  actor: ShotActor,
): boolean {
  if (!hasRestrictedShotView(project, actor)) return true;
  const record = readShotWorkflow(project, clip);
  return (
    record.assigneeId === actor.id ||
    record.supervisorId === actor.id ||
    record.uploaders?.includes(actor.id ?? "") === true
  );
}
export function setRestrictedShotView(
  project: Project,
  actorId: string,
  restricted: boolean,
): void {
  const data = shotWorkflow(project);
  data.restrictedUsers = [
    ...data.restrictedUsers.filter((id) => id !== actorId),
    ...(restricted ? [actorId] : []),
  ];
  project.workspaceSettings ??= {};
  project.workspaceSettings.shotWorkflow = data as unknown as JsonValue;
}
export function shotSheet(project: Project): ShotSheet {
  const data = object(project.workspaceSettings?.shotSheet);
  const columns = Array.isArray(data.columns)
    ? data.columns.flatMap((value) => {
        const entry = object(value);
        return text(entry.id) && text(entry.label)
          ? [{ id: text(entry.id), label: text(entry.label) }]
          : [];
      })
    : [];
  const cells: ShotSheet["cells"] = {};
  for (const [id, value] of Object.entries(object(data.cells)))
    cells[id] = Object.fromEntries(
      Object.entries(object(value)).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
  return { columns, cells };
}
export function addShotColumn(
  project: Project,
  label: string,
  id = crypto.randomUUID(),
): string {
  const data = shotSheet(project);
  const name = label.trim().slice(0, 80);
  if (!name) throw new Error("Give the column a name.");
  if (
    data.columns.some(
      (column) =>
        column.label.toLowerCase() === name.toLowerCase() || column.id === id,
    )
  )
    throw new Error("That column already exists.");
  if (data.columns.length >= 40)
    throw new Error("A shot sheet supports up to 40 custom columns.");
  data.columns.push({ id, label: name });
  project.workspaceSettings ??= {};
  project.workspaceSettings.shotSheet = data as unknown as JsonValue;
  return id;
}
export function writeShotCell(
  project: Project,
  clipId: string,
  columnId: string,
  value: string,
): void {
  const clip = project.clips.find((item) => item.id === clipId);
  if (!clip) throw new Error("This shot is no longer on the timeline.");
  const data = shotSheet(project);
  if (!data.columns.some((column) => column.id === columnId))
    throw new Error("This column is no longer available.");
  const id = shotKey(clip);
  data.cells[id] = { ...data.cells[id], [columnId]: value.slice(0, 16000) };
  project.workspaceSettings ??= {};
  project.workspaceSettings.shotSheet = data as unknown as JsonValue;
}

// This is a browser presentation filter, not a replacement for server access controls.
export function visibleProjectForActor(
  project: Project,
  actor: ShotActor,
): Project {
  if (!hasRestrictedShotView(project, actor)) return project;
  const copy = structuredClone(project);
  const retained = new Set<string>();
  const media = new Set<string>();
  for (const timeline of [copy, ...(copy.sequences ?? [])]) {
    timeline.clips = timeline.clips.filter((clip) =>
      canViewShot(project, clip, actor),
    );
    const ids = new Set(timeline.clips.map((clip) => clip.id));
    const names = new Set(timeline.clips.map((clip) => clip.name));
    for (const clip of timeline.clips) {
      retained.add(shotKey(clip));
      for (const version of clip.versions) media.add(version.mediaId);
    }
    timeline.feedback = timeline.feedback.filter((item) =>
      ids.has(item.clipId),
    );
    timeline.shots = Object.fromEntries(
      Object.entries(timeline.shots).filter(([name]) => names.has(name)),
    );
    if (timeline.shotDetails)
      timeline.shotDetails = Object.fromEntries(
        Object.entries(timeline.shotDetails).filter(([id]) => ids.has(id)),
      );
  }
  const visibleClipIds = new Set(
    [copy, ...(copy.sequences ?? [])].flatMap((timeline) =>
      timeline.clips.map((clip) => clip.id),
    ),
  );
  copy.activity = copy.activity.filter(
    (item) => item.clipId && visibleClipIds.has(item.clipId),
  );
  copy.mediaBin = copy.mediaBin?.filter((entry) =>
    media.has(entry.version.mediaId),
  );
  const workflow = shotWorkflow(copy),
    sheet = shotSheet(copy);
  workflow.records = Object.fromEntries(
    Object.entries(workflow.records).filter(([id]) => retained.has(id)),
  );
  workflow.restrictedUsers = actor.id ? [actor.id] : [];
  sheet.cells = Object.fromEntries(
    Object.entries(sheet.cells).filter(([id]) => retained.has(id)),
  );
  copy.workspaceSettings ??= {};
  copy.workspaceSettings.shotWorkflow = workflow as unknown as JsonValue;
  copy.workspaceSettings.shotSheet = sheet as unknown as JsonValue;
  return copy;
}
export function mayApplyShotFeedback(
  before: Project,
  after: Project,
  actor: ShotActor,
): boolean {
  if (!hasRestrictedShotView(before, actor)) return true;
  const timelines = (project: Project) => [
    ...(project.sequences ?? []).filter(
      (sequence) => sequence.id !== project.activeSequenceId,
    ),
    project,
  ];
  const original = new Map(
    timelines(before).flatMap((timeline) =>
      timeline.feedback.map((item) => [item.id, item] as const),
    ),
  );
  const next = new Map(
    timelines(after).flatMap((timeline) =>
      timeline.feedback.map((item) => [item.id, item] as const),
    ),
  );
  const allowed = new Set(
    timelines(before).flatMap((timeline) =>
      timeline.clips
        .filter((clip) => canViewShot(before, clip, actor))
        .map((clip) => clip.id),
    ),
  );
  if (
    [...original.values()].some(
      (item) => !allowed.has(item.clipId) && !next.has(item.id),
    )
  )
    return false;
  return [...next.values()].every(
    (item) =>
      JSON.stringify(original.get(item.id)) === JSON.stringify(item) ||
      allowed.has(item.clipId),
  );
}
export function feedbackIsOnShot(item: Feedback, clip: Clip): boolean {
  return item.clipId === clip.id || item.clipId === shotKey(clip);
}
