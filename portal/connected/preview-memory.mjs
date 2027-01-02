// One instance per mounted, pinned preview. Keep compressed bytes out of persistent storage.
const MiB = 1 << 20;
export function fitsPreview(
  rows,
  frames,
  { deviceMemory, saveData, online, hidden },
) {
  if (!online || saveData || hidden || !rows.length) return false;
  const ceiling = (deviceMemory <= 2 ? 16 : deviceMemory >= 4 ? 128 : 32) * MiB;
  const ids = new Set();
  let first = 0,
    total = 0;
  const sizes = [];
  for (const row of rows) {
    if (
      row.state !== "ready" ||
      row.first !== first ||
      !row.id ||
      ids.has(row.id) ||
      !Number.isSafeInteger(row.end) ||
      row.end <= first ||
      !Number.isSafeInteger(row.byte_count) ||
      row.byte_count < 1 ||
      row.byte_count > 12 * MiB
    )
      return false;
    ids.add(row.id);
    first = row.end;
    total += row.byte_count;
    if (total > ceiling) return false;
    sizes.push(row.byte_count);
  }
  // Reserve room for an active decoder and two staged ones, including their temporary Blob copies.
  const staging = sizes
    .sort((a, b) => b - a)
    .slice(0, 3)
    .reduce((s, n) => s + n, 0);
  return first === frames && total + 2 * staging <= ceiling;
}

export const sectionUrl = (plan, part) =>
  "/api/v1/playback-plans/" +
  encodeURIComponent(plan.id) +
  "/sections/" +
  encodeURIComponent(part.id) +
  "/content";
const matches = (a, b) =>
  a.revision_id === b.revision_id &&
  a.document_id === b.document_id &&
  a.sequence_id === b.sequence_id &&
  a.frames === b.frames &&
  a.profile === b.profile;

async function authorized(fetchSection, plan, part, signal, method) {
  const response = await fetchSection(sectionUrl(plan, part), {
    signal,
    method,
    credentials: "same-origin",
    redirect: "error",
    cache: "no-store",
  });
  signal.throwIfAborted();
  const validator = response.headers.get("ETag");
  if (
    response.status !== 200 ||
    response.headers.get("Content-Type")?.split(";")[0] !== "video/mp4" ||
    Number(response.headers.get("Content-Length")) !== part.byte_count ||
    !validator ||
    validator.startsWith("W/")
  ) {
    await response.body?.cancel();
    throw Object.assign(new Error("Unavailable preview section"), {
      status: response.status,
    });
  }
  return { response, validator };
}

export function previewMemory(update, fetchSection = fetch) {
  const entries = new Map();
  let active, scope;
  function clear(message = "") {
    active?.abort();
    active = scope = undefined;
    entries.clear();
    update({ message, retained: false });
  }
  async function prepare(plan, manifest, first, options) {
    clear();
    scope = plan;
    active = new AbortController();
    const { signal } = active;
    update({ message: "Checking sequence size", retained: true });
    try {
      const rows = await manifest(signal);
      signal.throwIfAborted();
      if (!fitsPreview(rows, plan.frames, options)) {
        clear("Full sequence prepared on NAS · Streaming to this device");
        return;
      }
      const index = rows.findIndex((part) => part.end > first);
      let frames = 0;
      for (const part of rows.slice(index).concat(rows.slice(0, index))) {
        const { response, validator } = await authorized(
          fetchSection,
          plan,
          part,
          signal,
          "GET",
        );
        const bytes = await response.arrayBuffer();
        signal.throwIfAborted();
        if (bytes.byteLength !== part.byte_count)
          throw new Error("Short preview section");
        entries.set(part.id, {
          bytes,
          validator,
          first: part.first,
          end: part.end,
        });
        frames += part.end - part.first;
        update({
          message:
            frames === plan.frames
              ? "Entire sequence in memory"
              : frames + " of " + plan.frames + " frames in tab memory",
          retained: true,
        });
      }
    } catch (error) {
      if (signal.aborted) return;
      clear("Full sequence prepared on NAS · Streaming to this device");
      if ([401, 403, 404, 410].includes(error.status)) throw error;
    }
  }
  async function read(plan, part, signal) {
    const entry = entries.get(part.id);
    if (!entry || !scope || !matches(scope, plan)) return;
    const { validator } = await authorized(
      fetchSection,
      plan,
      part,
      signal,
      "HEAD",
    );
    if (entries.get(part.id) !== entry) return;
    if (
      entry.validator !== validator ||
      entry.bytes.byteLength !== part.byte_count ||
      entry.first !== part.first ||
      entry.end !== part.end
    ) {
      clear("This preview changed. Streaming a fresh copy.");
      return;
    }
    return new Blob([entry.bytes], { type: "video/mp4" });
  }
  return { prepare, read, clear };
}
