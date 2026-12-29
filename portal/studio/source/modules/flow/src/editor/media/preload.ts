import { backendEnabled } from "@khp/platform/server-api";
import { mediaUrl } from "../project/storage";
import { currentVersion, type Project } from "../project/types";

const maxBytes = 32 * 1024 * 1024;

export class PlaybackPreload {
  private entries = new Map<string, string>();
  private bytes = 0;

  clear() {
    for (const url of this.entries.values()) URL.revokeObjectURL(url);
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
    return this.entries.get(id) === cached ? cached : source;
  }

  private async prepare(id: string, signal: AbortSignal) {
    signal.throwIfAborted();
    if (this.entries.has(id)) return true;
    const remaining = maxBytes - this.bytes;
    if (remaining <= 0) return false;
    const source = await mediaUrl(id);
    // Browser-only projects already share a reusable URL for the local Blob.
    if (!backendEnabled) return true;
    const response = await fetch(source, { signal });
    if (!response.ok || !response.body)
      throw new Error("Video bytes are unavailable.");
    if (Number(response.headers.get("Content-Length")) > remaining) {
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
      }
    } finally {
      reader.releaseLock();
    }
    signal.throwIfAborted();
    if (!size) throw new Error("The video file is empty.");
    const type = response.headers.get("Content-Type") ?? "";
    this.entries.set(id, URL.createObjectURL(new Blob(chunks, { type })));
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
    for (const [index, id] of ids.entries()) {
      progress(`Preloading video ${index + 1} of ${ids.length}`);
      if (await this.prepare(id, signal)) count++;
    }
    return { count, total: ids.length };
  }
}
