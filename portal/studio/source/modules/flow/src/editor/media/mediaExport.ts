import {tracks39} from '../../../Audio39'
import {rangeSpans,type TimelineRange} from "../timeline/range";
import { stageLabel } from "../project/workflow";
import { timecode, currentVersion } from "../project/types";
import type { Project } from "../project/types";
import { fps } from "../timeline/timelineEdits";
import { paintLayers } from "./frameCapture";
import { type RenderSpan, renderSpans } from "./mediaPlan";
import { renderSources } from "./renderSources";
import { readClipSpec } from "../project/clipSpecs";

const formats = [
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/webm",
  "video/mp4",
];

function untilCanceled<T>(
  operation: Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const cancel = () =>
      reject(new DOMException("Export canceled.", "AbortError"));
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) cancel();
    operation
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", cancel));
  });
}

function paint(context: CanvasRenderingContext2D, videos: HTMLVideoElement[]) {
  const { width, height } = context.canvas;
  paintLayers(context, videos);
  const rgba = context.getImageData(0, 0, width, height).data;
  for (let i = 3; i < rgba.length; i += 4) {
    if (rgba[i] !== 255)
      throw new Error(
        "This browser needs a VP9 WebCodecs encoder to export transparent frames.",
      );
  }
}

function playSpan(
  context: CanvasRenderingContext2D,
  duration: number,
  videos: HTMLVideoElement[],
  onTime: (time: number) => void,
  signal: AbortSignal,
): Promise<number> {
  return new Promise((resolve, reject) => {
    let request = 0;
    const started = performance.now();
    const finish = (error?: Error) => {
      cancelAnimationFrame(request);
      document.removeEventListener("visibilitychange", visibility);
      signal.removeEventListener("abort", cancel);
      for (const video of videos) {
        video.removeEventListener("error", failed);
        video.removeEventListener("waiting", stalled);
        video.pause();
      }
      if (error) reject(error);
      else resolve((performance.now() - started) / 1000);
    };
    const cancel = () =>
      finish(new DOMException("Export canceled.", "AbortError"));
    const failed = () =>
      finish(new Error("Video decoding failed during export."));
    const stalled = () =>
      finish(
        new Error(
          "Video playback stalled during export. Retry after preloading the project.",
        ),
      );
    const visibility = () => {
      if (document.hidden)
        finish(
          new Error("Keep the SceneFlow tab visible while rendering video."),
        );
    };
    function draw() {
      try {
        const elapsed = (performance.now() - started) / 1000;
        paint(context, videos);
        onTime(Math.min(duration, elapsed));
        if (elapsed >= duration) finish();
        else request = requestAnimationFrame(draw);
      } catch (error) {
        finish(error instanceof Error ? error : new Error(String(error)));
      }
    }
    document.addEventListener("visibilitychange", visibility);
    for (const video of videos) {
      video.addEventListener("error", failed, { once: true });
      video.addEventListener("waiting", stalled, { once: true });
    }
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) cancel();
    else if (document.hidden) visibility();
    else draw();
  });
}

async function encode(
  spans: RenderSpan[],
  audio: AudioContext,
  format: string,
  progress: (fraction: number) => void,
  signal: AbortSignal,
  tracks:any[]=[],origin=0,
): Promise<Blob> {
  const first = spans.find((span) => span.clip)?.clip;
  if (!spans.length) throw new Error("The export has no duration.");
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", {
    alpha: true,
    willReadFrequently: true,
  });
  if (!context || !canvas.captureStream)
    throw new Error("Canvas video recording is unavailable in this browser.");
  const audioNodes = new WeakMap<
    HTMLVideoElement,
    MediaElementAudioSourceNode
  >();
  let audible: MediaElementAudioSourceNode | undefined;
  const output = audio.createMediaStreamDestination();
  let stream: MediaStream | undefined;
  let recorder: MediaRecorder | undefined;
  let rendererError: Error | undefined;
  const controller = new AbortController();
  const stop = () => controller.abort();
  signal.addEventListener("abort", stop, { once: true });
  if (signal.aborted) controller.abort();
  const rendering = controller.signal;
  const sources = renderSources(rendering);
  try {
    const initial = first ? await sources.get(first) : undefined;
    canvas.width = spans[0]?.resolution?.[0]||2 * Math.ceil((initial?.videoWidth ?? 1280) / 2);
    canvas.height = spans[0]?.resolution?.[1]||2 * Math.ceil((initial?.videoHeight ?? 720) / 2);
    stream = canvas.captureStream(fps);
    for (const track of output.stream.getAudioTracks()) stream.addTrack(track);
    recorder = new MediaRecorder(stream, { mimeType: format });
    const chunks: Blob[] = [];
    const stopped = new Promise<void>((resolve) => {
      recorder?.addEventListener("stop", () => resolve(), { once: true });
    });
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    recorder.onerror = () => {
      rendererError = new Error(
        "The browser video encoder failed. Try a supported source resolution or a different browser.",
      );
      controller.abort();
    };
    const duration = spans[spans.length - 1].end;
    const buffers=new Map()
    for(const r of tracks.filter(t=>!t.muted&&t.start<origin+duration&&t.start+t.duration>origin)){
     if(buffers.has(r.url))continue
     const bytes=await (await fetch(r.url,{signal:rendering})).arrayBuffer()
     try{buffers.set(r.url,await audio.decodeAudioData(bytes))}catch{throw Error('Cannot decode audio for '+r.name)}
    }
    let recordedTime = 0;
    for (const span of spans) {
      rendering.throwIfAborted();
      const remaining = span.end - recordedTime;
      if (remaining <= 0) continue;
      const { videos, seek } = await sources.forSpan(span);
      audible?.disconnect();
      for (const video of videos) {
        if (!audioNodes.has(video))
          audioNodes.set(video, audio.createMediaElementSource(video));
      }
      const primary = videos.at(-1);
      audible = primary && audioNodes.get(primary);
      const c=span.clip,gain=audio.createGain()
      gain.gain.value=c?.silent39||c?.versions.some(v=>v.id===c.soundId)?0:c?.gain39??1
      audible?.connect(gain);gain.connect(output)
      await seek(Math.max(span.start, recordedTime));
      paint(context, videos);
      span.overlay?.(context, recordedTime);
      await untilCanceled(
        Promise.all(videos.map((video) => video.play())),
        rendering,
      );
      if (recorder.state === "inactive") recorder.start(1000);
      else recorder.resume();
      const voices=[]
      for(const t of tracks){
       const buf=buffers.get(t.url)
       if(!buf||t.muted)continue
       const at=origin+recordedTime,delta=Math.max(0,t.start-at),skip=Math.max(0,at-t.start)
       const len=Math.min(remaining-delta,t.duration-skip)
       if(len<=0)continue
       const voice=audio.createBufferSource(),level=audio.createGain(),speed=t.speed||1
       voice.buffer=buf;voice.playbackRate.value=speed;level.gain.value=t.gain??1
       voice.connect(level);level.connect(output)
       voice.start(audio.currentTime+delta,(t.in||0)+skip*speed,len*speed);voices.push(voice)
      }
      recordedTime += await playSpan(
        context,
        remaining,
        videos,
        (t) => {
          span.overlay?.(context, recordedTime + t);
          progress((recordedTime + t) / duration);
        },
        rendering,
      );
      for(const voice of voices)voice.stop()
      recorder.pause();
    }
    recorder.stop();
    await untilCanceled(stopped, rendering);
    if (rendererError) throw rendererError;
    signal.throwIfAborted();
    const blob = new Blob(chunks, { type: recorder.mimeType || format });
    if (!blob.size) throw new Error("The encoder produced an empty video.");
    return blob;
  } catch (error) {
    throw rendererError ?? error;
  } finally {
    signal.removeEventListener("abort", stop);
    if (recorder && recorder.state !== "inactive") recorder.stop();
    audible?.disconnect();
    sources.close();
    for (const track of stream?.getTracks() ?? []) track.stop();
    for (const track of output.stream.getTracks()) track.stop();
    output.disconnect();
  }
}

export function downloadMedia(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
}

export async function exportVideos(
  project: Project,
  selected: string[] | null,
  progress: (message: string) => void,
  signal: AbortSignal,
  fields: string[] = [],
  range?: TimelineRange,
  beforeDownload?: () => Promise<void>,
): Promise<void> {
  signal.throwIfAborted();
  if (!project.clips.length) throw new Error("Add a video before exporting.");
  if(process.env.KHP_AUTH){
    const muted=new Set(project.layers.filter(l=>l.muted).map(l=>l.id));
    if(muted.size)project={...project,clips:project.clips.map(c=>muted.has(c.layerId)?{...c,silent39:true}:c)};
  }
  const clips =
    selected === null
      ? [undefined]
      : project.clips.filter((c) => selected.includes(c.id));
  if (!clips.length) throw new Error("Select at least one clip to export.");
  let audio: AudioContext | undefined;
  try {
    for (const [index, clip] of clips.entries()) {
      signal.throwIfAborted();
      const name = (clip?.name || project.title || "SceneFlow").replace(
        /[<>:"/\\|?*]/g,
        "_",
      );
      let previous = -1;
      progress(`Preparing ${name} (${index + 1}/${clips.length})…`);
      const plan = renderSpans(project, clip);
      const spans = range ? rangeSpans(plan, range) : plan;
      if(!spans.length)throw Error("Select a range inside the timeline.");
      for (const span of spans) {
        span.resolution=String(project.workspaceSettings?.resolution||"").split("x").map(Number);
        const stack = span.clip ? [...(span.underlays ?? []), span.clip] : [];
        const shot = span.clip,
          v = shot && currentVersion(shot);
        if (fields.length && shot && v)
          span.overlay = (ctx, t) => {
            const { width, height } = ctx.canvas;
            const info: Record<string, string> = {
              shot: shot.name,
              stage: stageLabel(v.stage, project),
              status:
                v.reviewStatus === "pending"
                  ? "In progress"
                  : v.reviewStatus || "In progress",
              version: "V" + (shot.versions.indexOf(v) + 1),
              uploader: v.author,
              date: new Date(v.created).toLocaleDateString(),
              movieTime: timecode(t+(range?.start??0)),
              shotTime: timecode(Math.max(0, clip ? t : t - shot.start)),
            };
            ctx.save();
            ctx.font = "600 " + Math.round(height * 0.029) + "px sans-serif";
            ctx.fillStyle = "#fff";
            ctx.shadowColor = "#101319";
            ctx.shadowBlur = height * 0.006;
            ctx.fillText(
              fields
                .map((f) => info[f])
                .filter(Boolean)
                .join("  ·  "),
              width * 0.025,
              height * 0.06,
              width * 0.95,
            );
            ctx.restore();
          };
        span.effects = Object.fromEntries(
          stack.map((layer) => [layer.id, readClipSpec(project, layer.id)]),
        );
      }
      const update = (fraction: number) => {
        const percent = Math.floor(fraction * 100);
        if (percent !== previous)
          progress(
            `Rendering ${name} (${index + 1}/${clips.length}) · ${percent}%`,
          );
        previous = percent;
      };
      const { encodeAlphaWebm } = await import("./alphaExport");
      const tracks=tracks39(project.sounds39,project.clips)
      const origin=clip?.start??range?.start??0
      for(const span of spans){
       const c=span.clip,v=c?.versions.find(v=>v.id===c.soundId)
       if(v&&!c.silent39)tracks.push({url:v.mediaId,name:c.name,start:span.start+origin,duration:span.end-span.start,in:c.offset+Math.max(0,origin+span.start-c.start)*(c.speed||1),speed:c.speed,gain:c.gain39})
      }
      let blob = tracks.length||spans.some(s=>s.clip?.silent39||s.clip?.gain39!=null)?null:await encodeAlphaWebm(spans, update, signal);
      if (!blob) {
        const format =
          typeof MediaRecorder !== "undefined" &&
          formats.find((type) => MediaRecorder.isTypeSupported(type));
        if (!format || typeof AudioContext === "undefined")
          throw new Error(
            "This browser has no supported timeline video encoder.",
          );
        audio ??= new AudioContext();
        await untilCanceled(audio.resume(), signal);
        blob = await encode(spans, audio, format, update, signal,tracks,origin);
      }
      const label = clip?.versions.length
        ? `${name}-${index + 1}-v${clip.versions.findIndex((v) => v.id === clip.active) + 1}`
        : clip
          ? `${name}-${index + 1}`
          : range ? name+"-range" : name;
      if(beforeDownload)await beforeDownload();
      signal.throwIfAborted();
      downloadMedia(
        blob,
        `${label}.${blob.type.includes("mp4") ? "mp4" : "webm"}`,
      );
    }
  } finally {
    await audio?.close();
  }
}
