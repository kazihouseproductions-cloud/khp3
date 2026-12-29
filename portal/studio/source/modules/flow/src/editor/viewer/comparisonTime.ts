import type { Clip, Version } from "../project/types";

type ComparisonClip = Pick<Clip, "start" | "offset"> &
  Partial<Pick<Clip, "active" | "versions">>;

export function comparisonInPoint(
  clip: ComparisonClip,
  version: Pick<Version, "originalPlacement">,
) {
  const active = clip.versions?.find((item) => item.id === clip.active);
  const originalInPoint = active?.originalPlacement?.offset ?? clip.offset;
  const slipDelta = clip.offset - originalInPoint;
  return (version.originalPlacement?.offset ?? originalInPoint) + slipDelta;
}

/** Compare the same shot-relative moment, respecting each version's original source in-point. */
export function comparisonSourceTime(
  clip: ComparisonClip,
  version: Pick<Version, "duration" | "originalPlacement">,
  timelineTime: number,
) {
  const inPoint = comparisonInPoint(clip, version);
  return Math.max(
    0,
    Math.min(version.duration - 1 / 240, inPoint + timelineTime - clip.start),
  );
}

export function latestStages(versions: Version[]) {
  const stages = new Map<string, Version>();
  for (const version of versions) {
    const previous = stages.get(version.stage);
    if (!previous || version.created >= previous.created)
      stages.set(version.stage, version);
  }
  return [...stages.values()];
}
