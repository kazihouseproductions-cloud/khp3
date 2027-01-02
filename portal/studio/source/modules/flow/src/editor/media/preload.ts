import { backendEnabled } from "@khp/platform/server-api";
import { mediaUrl } from "../project/storage";
import { currentVersion, type Project } from "../project/types";
import { allowWarmup, bufferWindow } from "./buffering.mjs";

const maxBytes = 32 * 1024 * 1024;

export class PlaybackPreload {
  private entries = new Map<string, {url: string; size: number}>();
  private bytes = 0;
  private generation = 0;
  private manual = false;
  private warming?: AbortController;

  clear() {
    this.generation++;
    this.warming?.abort();
    for (const {url} of this.entries.values()) URL.revokeObjectURL(url);
    this.entries.clear();
    this.bytes = 0;
  }

  async url(id: string) {
    const source = await mediaUrl(id);
    const cached = this.entries.get(id);
    if (!cached) return source;
    const response = await fetch(source, { method: "HEAD" });
    if ([401, 403, 404].includes(response.status)) this.clear();
    if (!response.ok) throw new Error("The video is unavailable.");
    return this.entries.get(id) === cached ? cached.url : source;
  }

  watch(video: HTMLVideoElement, current: string, next: string) {
    if (!next.startsWith("/media/") || current === next || this.entries.has(next)) return;
    const controller = new AbortController();
    const stop = () => controller.abort();
    const connection = (navigator as Navigator & {connection?: object}).connection;
    let started = false;
    const check = () => {
      if (!allowWarmup(document.hidden, connection)) return stop();
      if (started || this.manual || video.readyState < 3 || video.seeking || video.paused) return;
      const {ahead, target} = bufferWindow(video.buffered, video.currentTime, video.duration);
      if (ahead + 0.05 < target) return;
      started = true;
      this.warming?.abort();
      this.warming = controller;
      // Leave enough room for one small proxy without evicting the active player.
      for (const [id, entry] of this.entries) {
        if (this.bytes + 5 * 1024 ** 2 <= maxBytes) break;
        if (id === current) continue;
        this.entries.delete(id);
        this.bytes -= entry.size;
        URL.revokeObjectURL(entry.url);
      }
      // A speculative failure must never stop playback.
      void this.prepare(next, controller.signal, undefined, 5 * 1024 ** 2).catch(() => {});
    };
    const options = {signal: controller.signal};
    for (const event of ["playing", "progress", "timeupdate"])
      video.addEventListener(event, check, options);
    for (const event of ["waiting", "seeking"])
      video.addEventListener(event, stop, options);
    document.addEventListener("visibilitychange", check, options);
    check();
    return stop;
  }

  private async prepare(id: string, signal: AbortSignal, report?: (value: string) => void, limit = maxBytes) {
    signal.throwIfAborted();
    const generation = this.generation;
    if (this.entries.has(id)) return true;
    const remaining = Math.min(limit, maxBytes - this.bytes);
    if (remaining <= 0) return false;
    const source = await mediaUrl(id);
    // Browser-only projects already share a reusable URL for the local Blob.
    if (!backendEnabled && !source.startsWith("/media/")) return true;
    const response = await fetch(source, { signal });
    if (!response.ok || !response.body)
      throw new Error("Video bytes are unavailable.");
    const expected = Number(response.headers.get("Content-Length"));
    if (expected > remaining) {
      await response.body.cancel();
      return false;
    }
    const reader = response.body.getReader();
    const chunks: BlobPart[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > remaining) {
          await reader.cancel();
          return false;
        }
        chunks.push(new Uint8Array(value));
        report?.(expected > 0 ? Math.floor(100 * size / expected) + "%" : (size / 1e6).toFixed(1) + " MB");
      }
    } finally {
      reader.releaseLock();
    }
    signal.throwIfAborted();
    if (generation !== this.generation || this.bytes + size > maxBytes) return false;
    if (this.entries.has(id)) return true;
    if (expected && size !== expected) throw new Error("The download was interrupted. Retry preload.");
    if (!size) throw new Error("The video file is empty.");
    const type = response.headers.get("Content-Type") ?? "";
    this.entries.set(id, {url: URL.createObjectURL(new Blob(chunks, { type })), size});
    this.bytes += size;
    return true;
  }

  async prepareProject(
    project: Project,
    layer: string,
    progress: (message: string) => void,
    signal: AbortSignal,
  ) {
    const priority = project.clips
      .filter((clip) => clip.layerId === layer)
      .flatMap((clip) => currentVersion(clip)?.mediaId ?? []);
    const ids = [
      ...new Set([
        ...priority,
        ...project.clips.flatMap((clip) => clip.versions.map((v) => v.mediaId)),
      ]),
    ];
    let count = 0;
    this.manual = true;
    this.warming?.abort();
    try {
      for (const [index, id] of ids.entries()) {
        const message = `Preloading video ${index + 1} of ${ids.length}`;
        progress(message);
        if (await this.prepare(id, signal, value => progress(message + " · " + value))) count++;
      }
    } finally {
      this.manual = false;
    }
    return { count, total: ids.length };
  }
}
