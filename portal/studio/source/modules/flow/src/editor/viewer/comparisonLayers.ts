import type { Clip, Version } from "../project/types";
import type { ComparisonSelection } from "../workspace/studioState";
import { comparisonInPoint, comparisonSourceTime } from "./comparisonTime.ts";

/** Comparison order never changes upload order, version numbers, or the cut. */
export function comparisonLayers(
  versions: Version[],
  selection: ComparisonSelection,
): Version[] {
  const scope = selection.scope ?? "pair";
  let candidates = versions;
  if (scope === "pair")
    candidates = versions.filter(
      (version) => version.id === selection.a || version.id === selection.b,
    );
  if (scope === "stages") {
    const latest = new Map<string, Version>();
    for (const version of versions)
      if (
        !latest.has(version.stage) ||
        latest.get(version.stage)!.created <= version.created
      )
        latest.set(version.stage, version);
    candidates = [...latest.values()];
  }
  const positions = new Map(
    (selection.order ?? []).map((id, index) => [id, index]),
  );
  const original = new Map(
    versions.map((version, index) => [version.id, index]),
  );
  return [...candidates].sort((a, b) => {
    const aOrder = positions.get(a.id),
      bOrder = positions.get(b.id);
    if (aOrder !== undefined || bOrder !== undefined)
      return (
        (aOrder ?? Number.MAX_SAFE_INTEGER) -
        (bOrder ?? Number.MAX_SAFE_INTEGER)
      );
    return (
      b.created - a.created ||
      (original.get(b.id) ?? 0) - (original.get(a.id) ?? 0)
    );
  });
}

export function comparisonOpacity(
  selection: ComparisonSelection,
  versionId: string,
) {
  const amount = selection.opacity?.[versionId];
  return typeof amount === "number" && Number.isFinite(amount)
    ? Math.max(0, Math.min(100, amount))
    : 100;
}

export function comparisonOffset(
  selection: ComparisonSelection,
  versionId: string,
) {
  const amount = selection.offsets?.[versionId];
  return typeof amount === "number" && Number.isFinite(amount) ? amount : 0;
}

/** A shifted version holds its first/last frame outside its real source interval. */
export function comparisonFrame(
  clip: Clip,
  version: Version,
  time: number,
  alignment = 0,
) {
  const unbounded =
    comparisonInPoint(clip, version) + time - alignment - clip.start;
  return {
    time: comparisonSourceTime(clip, version, time - alignment),
    inRange: unbounded >= 0 && unbounded < version.duration - 1 / 240,
  };
}

export function reorderComparison(
  selection: ComparisonSelection,
  versions: Version[],
  versionId: string,
  direction: -1 | 1,
): ComparisonSelection {
  const order = comparisonLayers(versions, selection).map(
    (version) => version.id,
  );
  const index = order.indexOf(versionId),
    target = index + direction;
  if (index < 0 || target < 0 || target >= order.length) return selection;
  [order[index], order[target]] = [order[target], order[index]];
  return { ...selection, order };
}
