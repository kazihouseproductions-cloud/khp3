// Durations are in seconds. Allow a rounding error smaller than one frame, never a missing frame.
export function bufferedSeconds(ranges, time, end) {
  for (let i = 0; i < ranges.length; i++) {
    if (ranges.start(i) <= time + 0.001 && ranges.end(i) > time)
      return Math.max(0, Math.min(end, ranges.end(i)) - time);
  }
  return 0;
}
export function canStart(buffer, remaining, stalls) {
  return buffer + 0.002 >= Math.min(remaining, Math.min(4, 2 + stalls));
}
export function prefetch(parts, active, options) {
  if (options.saveData || options.hidden || options.stalled || !options.online)
    return [];
  const allowed = [];
  let bytes = active.byte_count,
    first = active.end;
  const budget = options.constrained ? 16 << 20 : 32 << 20;
  if (!Number.isSafeInteger(bytes) || bytes < 1) return [];
  for (const part of parts) {
    if (
      part.first !== first ||
      part.state !== "ready" ||
      !Number.isSafeInteger(part.byte_count) ||
      part.byte_count < 1
    )
      break;
    bytes += part.byte_count;
    if (bytes > budget || allowed.length >= 2) break;
    allowed.push(part);
    first = part.end;
  }
  return allowed;
}
