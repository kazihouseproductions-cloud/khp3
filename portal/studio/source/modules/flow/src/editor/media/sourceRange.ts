import type { SourceRange } from "./binOrganization";

import {fps} from "../project/rate.ts";
export function normalizeSourceRange(duration: number, range?: SourceRange): SourceRange {
  const end = Number.isFinite(duration) ? Math.max(0, duration) : 0;
  const frame = Math.min(1 / fps, end);
  const start = Math.max(0, Math.min(end - frame, Number.isFinite(range?.in) ? range!.in : 0));
  const out = Math.max(start + frame, Math.min(end, Number.isFinite(range?.out) ? range!.out : end));
  return { in: start, out };
}

export function setSourceMark(range: SourceRange, duration: number, time: number, mark: "in" | "out"): SourceRange {
  const full = normalizeSourceRange(duration);
  const frame = Math.min(1 / fps, full.out);
  const point = Math.max(0, Math.min(full.out, Math.round((Number.isFinite(time) ? time : 0) * fps) / fps));
  if (mark === "in") {
    const start = Math.min(Math.max(0, full.out - frame), point);
    return normalizeSourceRange(duration, { in: start, out: Math.max(start + frame, range.out) });
  }
  const out = Math.min(full.out, Math.max(frame, point + frame));
  return normalizeSourceRange(duration, { in: Math.min(range.in, Math.max(0, out - frame)), out });
}

export function sourceSeekTime(time: number, duration: number) {
  const end = Number.isFinite(duration) ? Math.max(0, duration) : 0;
  return Math.max(0, Math.min(Math.max(0, end - 1 / 240), Number.isFinite(time) ? time : 0));
}
