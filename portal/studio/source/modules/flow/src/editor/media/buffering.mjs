export function bufferWindow(buffered, time, duration) {
  const target = Number.isFinite(duration)
    ? Math.max(0.01, Math.min(3, duration - time))
    : 3;
  for (let i = 0; i < buffered.length; i++) {
    if (buffered.start(i) <= time && time <= buffered.end(i))
      return { ahead: buffered.end(i) - time, target };
  }
  return { ahead: 0, target };
}

export function allowWarmup(hidden, connection) {
  return !hidden && !connection?.saveData &&
    !["2g", "slow-2g"].includes(connection?.effectiveType);
}
