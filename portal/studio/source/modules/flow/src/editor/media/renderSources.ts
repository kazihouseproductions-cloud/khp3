import { mediaUrl } from "../project/storage";
import { type Clip, currentVersion } from "../project/types";
import { openVideo, releaseVideo, seekVideo } from "./mediaDom";
import type { RenderSpan } from "./mediaPlan";

export function renderSources(signal: AbortSignal) {
  const loaded = new Map<string, HTMLVideoElement>();
  async function get(clip: Clip) {
    const existing = loaded.get(clip.id);
    if (existing) return existing;
    const version = currentVersion(clip);
    if (!version)
      throw new Error(`The source for ${clip.name} is unavailable.`);
    const video = await openVideo(await mediaUrl(version.mediaId), signal);
    loaded.set(clip.id, video);
    return video;
  }
  async function forSpan(span: RenderSpan) {
    const stack = span.clip ? [...(span.underlays ?? []), span.clip] : [];
    for (const [id, video] of loaded) {
      if (stack.some((clip) => clip.id === id)) continue;
      releaseVideo(video);
      loaded.delete(id);
    }
    const videos: HTMLVideoElement[] = [];
    for (const clip of stack) {
      const video = await get(clip);
      video.dataset.sfSpec = JSON.stringify(span.effects?.[clip.id] ?? {});
      video.dataset.sfOffset = String(clip.offset);
      video.playbackRate = clip.speed ?? 1;
      video.dataset.sfSpeed = String(clip.speed ?? 1);
      video.dataset.sfLength = String(clip.length);
      videos.push(video);
    }
    const seek = (time: number) =>
      Promise.all(
        videos.map((video, i) => {
          const clip = stack[i];
          const offset =
            clip === span.clip
              ? span.offset
              : clip.offset + (span.start - clip.start) * (clip.speed ?? 1);
          return seekVideo(
            video,
            Math.max(0, offset + (time - span.start) * (clip.speed ?? 1)),
            signal,
          );
        }),
      );
    return { videos, seek };
  }
  return {
    get,
    forSpan,
    close: () => {
      for (const video of loaded.values()) releaseVideo(video);
      loaded.clear();
    },
  };
}
