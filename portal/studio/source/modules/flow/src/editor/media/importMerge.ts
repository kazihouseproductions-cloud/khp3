import type { Feedback, Project } from "../project/types.ts";

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** Apply only import changes, preserving comments and panel metadata edited during preparation. */
function mergeValue(
  before: unknown,
  prepared: unknown,
  current: unknown,
): unknown {
  if (same(before, prepared)) return current;
  if (same(before, current) || same(prepared, current)) return prepared;
  if (
    (before === undefined || record(before)) &&
    (prepared === undefined || record(prepared)) &&
    (current === undefined || record(current))
  ) {
    const a = (before ?? {}) as Record<string, unknown>,
      b = (prepared ?? {}) as Record<string, unknown>,
      c = (current ?? {}) as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    for (const key of new Set([
      ...Object.keys(a),
      ...Object.keys(b),
      ...Object.keys(c),
    ])) {
      const value = mergeValue(a[key], b[key], c[key]);
      if (value !== undefined) result[key] = value;
    }
    return result;
  }
  throw new Error(
    "Shot information changed while this import was being prepared. Drop the files again to keep the latest information.",
  );
}

export function mergeImportFeedback(
  before: Project,
  prepared: Project,
  current: Project,
): Feedback[] {
  const originalNotes = new Map(before.feedback.map((note) => [note.id, note]));
  const preparedNotes = new Map(
    prepared.feedback.map((note) => [note.id, note]),
  );
  const originalClips = new Map(before.clips.map((clip) => [clip.id, clip]));
  const preparedClips = new Map(prepared.clips.map((clip) => [clip.id, clip]));
  return current.feedback.flatMap((note) => {
    const original = originalNotes.get(note.id);
    const next = preparedNotes.get(note.id);
    if (original) {
      if (!next) {
        if (!same(original, note))
          throw new Error(
            "A note was updated on the part being overwritten. Drop the files again to keep the latest review changes.",
          );
        return [];
      }
      const originalClip = originalClips.get(original.clipId),
        nextClip = preparedClips.get(original.clipId);
      const placementChanged =
        !nextClip ||
        originalClip?.offset !== nextClip.offset ||
        originalClip?.length !== nextClip.length;
      const anchorChanged =
        note.clipId !== original.clipId ||
        note.sourceTime !== original.sourceTime ||
        note.versionId !== original.versionId;
      if (placementChanged && anchorChanged)
        throw new Error(
          "A note was moved while its shot was being cut. Drop the files again to retain its new position.",
        );
      // Preserve the latest message, assignment and review state; only move its placement anchor.
      return [
        {
          ...note,
          clipId: next.clipId === original.clipId ? note.clipId : next.clipId,
        },
      ];
    }
    const originalClip = originalClips.get(note.clipId),
      nextClip = preparedClips.get(note.clipId);
    if (
      originalClip &&
      (!nextClip ||
        originalClip.offset !== nextClip.offset ||
        originalClip.length !== nextClip.length)
    )
      throw new Error(
        "A new note was added to a shot being cut. Drop the files again so the note stays with the correct frames.",
      );
    return [note];
  });
}

export function mergeImportMetadata(
  before: Project,
  prepared: Project,
  current: Project,
) {
  return {
    feedback: mergeImportFeedback(before, prepared, current),
    shots: mergeValue(
      before.shots,
      prepared.shots,
      current.shots,
    ) as Project["shots"],
    shotDetails: mergeValue(
      before.shotDetails,
      prepared.shotDetails,
      current.shotDetails,
    ) as Project["shotDetails"],
    workspaceSettings: mergeValue(
      before.workspaceSettings,
      prepared.workspaceSettings,
      current.workspaceSettings,
    ) as Project["workspaceSettings"],
  };
}
