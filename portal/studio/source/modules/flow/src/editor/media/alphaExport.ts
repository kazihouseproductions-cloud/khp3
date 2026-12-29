import {
  ALL_FORMATS,
  AudioBufferSource,
  BlobSource,
  BufferTarget,
  CanvasSource,
  canEncodeAudio,
  canEncodeVideo,
  Input,
  Output,
  QUALITY_HIGH,
  WebMOutputFormat,
} from "mediabunny";
import { fps } from "../timeline/timelineEdits";
import { paintLayers } from "./frameCapture";
import type { RenderSpan } from "./mediaPlan";
import { renderSources } from "./renderSources";

const sampleRate = 48000;

async function soundtrack(url: string, signal: AbortSignal) {
  const blob = await (await fetch(url, { signal })).blob();
  const input = new Input({
    source: new BlobSource(blob),
    formats: ALL_FORMATS,
  });
  try {
    if (!(await input.getPrimaryAudioTrack())) return null;
    return await new OfflineAudioContext(2, 1, sampleRate).decodeAudioData(
      await blob.arrayBuffer(),
    );
  } finally {
    input.dispose();
  }
}

// The top placement supplies audio, matching the player. Short buffers bound mixing memory.
async function addAudio(
  source: AudioBufferSource,
  buffer: AudioBuffer | null,
  span: RenderSpan,
  signal: AbortSignal,
) {
  const first = Math.round(span.start * sampleRate),
    end = Math.round(span.end * sampleRate);
  for (let start = first; start < end; start += sampleRate) {
    signal.throwIfAborted();
    const context = new OfflineAudioContext(
      2,
      Math.min(sampleRate, end - start),
      sampleRate,
    );
    if (buffer) {
      const node = context.createBufferSource();
      node.buffer = buffer;
      node.connect(context.destination);
      node.playbackRate.value=span.clip?.speed??1;node.start(0,span.offset+(start-first)/sampleRate*node.playbackRate.value);
    }
    await source.add(await context.startRendering());
  }
}

export async function encodeAlphaWebm(
  spans: RenderSpan[],
  progress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<Blob | undefined> {
  if (
    typeof VideoEncoder === "undefined" ||
    typeof AudioEncoder === "undefined"
  )
    return;
  const first = spans.find((span) => span.clip)?.clip;
  const duration = spans.at(-1)?.end;
  if (!duration) throw new Error("The export has no duration.");
  const sources = renderSources(signal);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) throw new Error("Could not create the export canvas.");
  const target = new BufferTarget();
  const output = new Output({ format: new WebMOutputFormat(), target });
  try {
    const initial = first && (await sources.get(first));
    canvas.width = spans[0]?.resolution?.[0]||2 * Math.ceil((initial?.videoWidth ?? 1280) / 2);
    canvas.height = spans[0]?.resolution?.[1]||2 * Math.ceil((initial?.videoHeight ?? 720) / 2);
    if (
      !(await canEncodeVideo("vp9", {
        width: canvas.width,
        height: canvas.height,
      })) ||
      !(await canEncodeAudio("opus", { sampleRate, numberOfChannels: 2 }))
    )
      return;
    const videoTrack = new CanvasSource(canvas, {
      codec: "vp9",
      alpha: "keep",
      bitrate: QUALITY_HIGH,
    });
    const audioTrack = new AudioBufferSource({
      codec: "opus",
      bitrate: 128000,
    });
    output.addVideoTrack(videoTrack, { frameRate: fps });
    output.addAudioTrack(audioTrack);
    await output.start();
    let audioUrl = "",
      audioBuffer: AudioBuffer | null = null;
    for (const span of spans) {
      signal.throwIfAborted();
      const { videos, seek } = await sources.forSpan(span);
      const primary = videos.at(-1);
      if (primary && primary.src !== audioUrl) {
        audioBuffer = await soundtrack(primary.src, signal);
        audioUrl = primary.src;
      }
      await addAudio(audioTrack, primary ? audioBuffer : null, span, signal);
      for (
        let frame = Math.ceil(span.start * fps - 1e-7);
        frame / fps < span.end - 1e-7;
        frame++
      ) {
        signal.throwIfAborted();
        const time = frame / fps;
        await seek(time);
        paintLayers(ctx, videos);span.overlay?.(ctx,time);
        await videoTrack.add(time, Math.min(1 / fps, duration - time));
        progress(Math.min(1, (time + 1 / fps) / duration));
      }
    }
    signal.throwIfAborted();
    await output.finalize();
    if (!target.buffer) throw new Error("The encoder produced an empty video.");
    return new Blob([target.buffer], { type: "video/webm" });
  } finally {
    sources.close();
    if (output.state === "started") await output.cancel();
  }
}
