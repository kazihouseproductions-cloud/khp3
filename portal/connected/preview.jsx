import { useEffect, useRef, useState } from "react";
import { usePortalSession, accessProblem } from "../session-ui";
import { bufferedSeconds, canStart, prefetch } from "./buffering.mjs";
import { previewMemory, sectionUrl } from "./preview-memory.mjs";
import { allPages } from "./client.mjs";

// Pin a saved cut. The canvas changes only on a fully decoded combined picture.
function player(client, doc, checkpoint, canvas, update) {
  let plan,
    video,
    current,
    upcomingVideos = [],
    muted = true,
    stalls = 0,
    stalled = false,
    resume,
    retry,
    request,
    timer,
    check,
    closed = false,
    playing = true,
    preparation,
    prepared,
    frame = 0;
  let attempt = 0;
  const status = (patch) => {
    if (!closed) update((s) => ({ ...s, ...patch }));
  };
  const ctx = canvas.getContext("2d", { alpha: false });
  const memory = previewMemory((copy) => status({ copy }));
  const handles = new WeakMap();
  const release = (handle) => {
    if (!handle) return;
    const resource = handles.get(handle);
    resource?.controller.abort();
    handles.delete(handle);
    handle.oncanplay =
      handle.onprogress =
      handle.oncanplaythrough =
      handle.onended =
      handle.ontimeupdate =
      handle.onloadeddata =
      handle.onerror =
      handle.onseeked =
      handle.onwaiting =
      handle.onplaying =
        null;
    handle.pause();
    handle.removeAttribute("src");
    handle.load();
    if (resource?.url) URL.revokeObjectURL(resource.url);
  };
  function reset() {
    ++attempt;
    request?.abort();
    clearTimeout(timer);
    clearTimeout(check);
    release(video);
    for (const entry of upcomingVideos) release(entry.video);
    upcomingVideos = [];
    clearTimeout(retry);
    video = null;
    resume = null;
    stalled = false;
  }
  function stop(message) {
    memory.clear();
    reset();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    playing = false;
    status({
      problem: message,
      stage: "Stopped",
      playing: false,
      buffer: 0,
      frame: null,
    });
  }
  function media(part) {
    const v = document.createElement("video");
    const currentPlan = plan;
    const resource = { controller: new AbortController() };
    handles.set(v, resource);
    const signal = resource.controller.signal;
    v.muted = true;
    v.preload = "auto";
    v.playsInline = true;
    // Cancel each read with its decoder. Staged decoders can outlive their original poll.
    memory
      .read(currentPlan, part, signal)
      .then((blob) => {
        if (signal.aborted) return;
        if (blob) resource.url = URL.createObjectURL(blob);
        v.src = resource.url || sectionUrl(currentPlan, part);
        v.load();
      })
      .catch((e) => {
        if (!signal.aborted) stop(accessProblem(e));
      });
    return v;
  }
  function draw(v, time) {
    if (v !== video || v.readyState < 2 || v.seeking) return;
    if (canvas.width !== v.videoWidth || canvas.height !== v.videoHeight) {
      canvas.width = v.videoWidth;
      canvas.height = v.videoHeight;
    }
    ctx.drawImage(v, 0, 0);
    frame = Math.min(
      current.end - 1,
      current.first + Math.floor(time * 24 + 0.001),
    );
    let end = (current.end - current.first) / 24;
    let buffer = bufferedSeconds(v.buffered, time, end);
    let contiguous = buffer + time + 0.002 >= end;
    for (const entry of upcomingVideos) {
      if (!contiguous || entry.video.readyState < 2) break;
      end = (entry.part.end - entry.part.first) / 24;
      const extra = bufferedSeconds(entry.video.buffered, 0, end);
      buffer += extra;
      contiguous = extra + 0.002 >= end;
    }
    status({ frame, width: v.videoWidth, height: v.videoHeight, buffer });
  }
  function start(v, part, pos) {
    current = part;
    video = v;
    const token = attempt;
    let started = false;
    v.muted = muted;
    status({ muted, sound: part.renderer === "combined-720-aac-v1" });
    const onFrame = (_, meta) => {
      if (v !== video) return;
      if (started && meta.mediaTime * 24 + 0.001 >= pos - part.first)
        draw(v, meta.mediaTime);
      v.requestVideoFrameCallback(onFrame);
    };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(onFrame);
    else v.ontimeupdate = () => draw(v, v.currentTime);
    v.onwaiting = () => {
      if (video !== v || !playing || v.seeking || v.ended || v.paused) return;
      stalls++;
      stalled = true;
      last = -1;
      progress = performance.now();
      for (const entry of upcomingVideos) release(entry.video);
      upcomingVideos = [];
      v.pause();
      ready();
    };
    v.onplaying = () => {
      stalled = false;
      status({ stage: "Playing" });
    };
    v.onerror = () => {
      if (video === v)
        stop("This preview could not be decoded. Check access and retry.");
    };
    v.onended = () => {
      if (video !== v) return;
      draw(v, v.duration);
      if (part.end === plan.frames) {
        playing = false;
        status({ playing: false, stage: "Ended" });
      } else load(part.end, false);
    };
    let progress = performance.now(),
      last = -1;
    function ready() {
      if (video !== v) return;
      clearTimeout(retry);
      const decoded = started && !v.seeking && v.readyState >= 2;
      if (decoded) draw(v, v.currentTime);
      if (playing && v.paused && !v.ended) {
        const end = (part.end - part.first) / 24;
        const buffer = bufferedSeconds(v.buffered, v.currentTime, end);
        if (!decoded || !canStart(buffer, end - v.currentTime, stalls)) {
          if (buffer > last + 0.01) {
            progress = performance.now();
            last = buffer;
          }
          const delay = performance.now() - progress;
          if (delay > 20000) {
            playing = false;
            status({
              stage: "Loading stalled. Resume to retry",
              playing: false,
            });
            return;
          }
          status({
            stage:
              delay > 3000
                ? "Buffering · Waiting for a complete section"
                : "Buffering · Playback will resume automatically",
          });
          retry = setTimeout(ready, 250);
          return;
        }
        v.play().catch((e) => {
          if (
            video === v &&
            token === attempt &&
            playing &&
            e.name !== "AbortError"
          ) {
            playing = false;
            status({ stage: "Playback paused by browser", playing: false });
          }
        });
      } else if (!playing && !v.ended)
        status({ stage: decoded ? "Paused" : "Loading requested frame" });
    }
    resume = () => {
      last = -1;
      progress = performance.now();
      stalled = false;
      if (v.readyState < 2 && v.networkState === 1) {
        load(started ? Math.max(part.first, frame) : pos, true);
        return;
      }
      ready();
    };
    v.onseeked = ready;
    v.oncanplay = v.onprogress = () => {
      if (v.paused && playing) ready();
    };
    function seek() {
      started = true;
      v.onloadeddata = null;
      if (pos > part.first) v.currentTime = (pos - part.first + 0.1) / 24;
      ready();
    }
    if (v.error) v.onerror();
    else if (v.readyState >= 2) seek();
    else {
      v.onloadeddata = seek;
      ready();
    }
  }
  async function load(pos, fresh) {
    const staged =
      !fresh && upcomingVideos[0]?.part.first === pos
        ? upcomingVideos.splice(0)
        : [];
    reset();
    const token = attempt;
    request = new AbortController();
    const signal = request.signal;
    const dropStaged = () => staged.forEach((x) => release(x.video));
    signal.addEventListener("abort", dropStaged, { once: true });
    status({
      stage: "Checking saved cut",
      problem: "",
      buffer: 0,
      playing,
      ...(fresh ? { frame: null } : {}),
    });
    try {
      const open = () =>
        client.createPlaybackPlan(
          doc.id,
          {
            revision_id: checkpoint.id,
            sequence_id: checkpoint.content.id,
            playhead: pos,
            quality: "auto",
            h264: !!document.createElement("video").canPlayType("video/mp4"),
          },
          { signal },
        );
      if (fresh || !plan) {
        const p = await open();
        if (signal.aborted) return;
        plan = p;
        status({ frames: p.frames });
      }
      const poll = async () => {
        try {
          const {
            rows: [part, ...upcoming],
          } = await client.getPlaybackManifest(
            plan.id,
            { first: pos, limit: 3 },
            { signal },
          );
          if (signal.aborted) return;
          if (!part || part.first > pos || part.state === "failed")
            return stop(
              "The complete section is unavailable. Check every visible take.",
            );
          if (part.state === "idle") return load(pos, true);
          if (part.state !== "ready") {
            status({ stage: "Preparing section on NAS" });
            timer = setTimeout(poll, 1500);
            return;
          }
          if (!video) {
            const use =
              staged[0]?.part.id === part.id && !staged[0].video.error;
            signal.removeEventListener("abort", dropStaged);
            if (!use) dropStaged();
            else upcomingVideos = staged.slice(1);
            start(use ? staged[0].video : media(part), part, pos);
          }
          if (token !== attempt) return;
          const allowed = prefetch(upcoming, part, {
            hidden: document.hidden,
            online: navigator.onLine,
            constrained: navigator.deviceMemory <= 2,
            saveData: navigator.connection?.saveData,
            stalled,
          });
          const previous = upcomingVideos;
          upcomingVideos = allowed.map(
            (item) =>
              previous.find((x) => x.part.id === item.id) || {
                part: item,
                video: media(item),
              },
          );
          for (const entry of previous)
            if (!upcomingVideos.includes(entry)) release(entry.video);
          timer = setTimeout(poll, 2000);
        } catch (e) {
          if (!signal.aborted) stop(accessProblem(e));
        }
      };
      await poll();
      if (preparation && !signal.aborted) checkProgress();
    } catch (e) {
      if (!signal.aborted)
        stop(
          e.code === "unsupported_profile"
            ? "This browser needs H.264 preview support."
            : accessProblem(e),
        );
    }
  }
  function showJob(job) {
    status({ job });
    if (job.state !== "ready") {
      if (job.state !== "preparing") memory.clear();
      return;
    }
    if (prepared === job.id) return;
    prepared = job.id;
    const pinned = plan;
    const manifest = (signal) =>
      allPages(
        (query, options) =>
          client.getPlaybackManifest(pinned.id, query, options),
        {},
        signal,
      );
    memory
      .prepare(pinned, manifest, frame, {
        deviceMemory: navigator.deviceMemory,
        online: navigator.onLine,
        saveData: navigator.connection?.saveData,
        hidden: document.hidden,
      })
      .catch((e) => {
        if (!closed && prepared === job.id) stop(accessProblem(e));
      });
  }
  async function checkProgress() {
    const id = preparation,
      token = attempt;
    try {
      const job = await client.getPreparation(id, { signal: request.signal });
      if (token !== attempt || preparation !== id) return;
      showJob(job);
      if (job.state === "preparing") check = setTimeout(checkProgress, 2500);
    } catch (e) {
      if (token === attempt) stop(accessProblem(e));
    }
  }
  function hide(event) {
    if (document.hidden || event.type === "pagehide")
      stop("Preview cleared while the tab was hidden. Reopen to check access.");
  }
  document.addEventListener("visibilitychange", hide);
  window.addEventListener("pagehide", hide);
  load(0, true);
  return {
    seek(pos) {
      stalls = 0;
      load(pos, true);
    },
    mute() {
      muted = !muted;
      if (video) video.muted = muted;
      status({ muted });
    },
    toggle() {
      if (!video) {
        playing = !playing;
        status({ playing });
        return;
      }
      if (video.ended) {
        playing = true;
        load(0, true);
        return;
      }
      playing = !playing;
      status({ playing, stage: playing ? "Buffering" : "Paused" });
      if (playing) resume?.();
      else {
        clearTimeout(retry);
        video.pause();
      }
    },
    clearCopy() {
      memory.clear("Full sequence prepared on NAS · Streaming to this device");
    },
    async prepare(cancel) {
      if (!plan) return;
      const selected = plan,
        prior = preparation;
      const token = attempt,
        id = crypto.randomUUID();
      status({ working: true });
      try {
        const submit = () =>
          cancel
            ? client.cancelPreparation(prior, { requestId: id })
            : client.prepareSequence(
                selected.id,
                {
                  revision_id: selected.revision_id,
                  sequence_id: selected.sequence_id,
                  profile: selected.profile,
                },
                { requestId: id },
              );
        const job = await submit().catch((e) => {
          if (e.status && e.status < 500) throw e;
          return submit();
        });
        if (closed || document.hidden || request.signal.aborted) return;
        preparation = job.id;
        showJob(job);
        clearTimeout(check);
        if (job.state === "preparing") checkProgress();
      } catch (e) {
        if (token === attempt) stop(accessProblem(e));
      } finally {
        status({ working: false });
      }
    },
    close() {
      closed = true;
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", hide);
      memory.clear();
      reset();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}

function Viewer({ doc, checkpoint, close, reviewFrame }) {
  const { client } = usePortalSession();
  const canvas = useRef(),
    active = useRef();
  const [state, set] = useState({
    stage: "Opening preview",
    buffer: 0,
    frame: null,
  });
  useEffect(() => {
    const controller = player(client, doc, checkpoint, canvas.current, set);
    active.current = controller;
    return () => controller.close();
  }, [client, doc, checkpoint]);
  const job = state.job;
  return (
    <section className="stack">
      <h3>Saved revision {checkpoint.number} · Combined preview</h3>
      <canvas
        ref={canvas}
        aria-label="Combined preview"
        style={{
          width: "100%",
          maxHeight: "60vh",
          objectFit: "contain",
          background: "#000",
        }}
      />
      <p role="status">
        {state.stage}
        {state.frame !== null &&
          " · Frame " +
            state.frame +
            " · " +
            state.width +
            "×" +
            state.height +
            " · " +
            state.buffer.toFixed(1) +
            "s buffered"}
      </p>
      {state.problem && <p role="alert">{state.problem}</p>}
      {state.frames && !state.problem && (
        <>
          <div className="row wrap">
            <button onClick={() => active.current.toggle()}>
              {state.playing
                ? "Pause preview"
                : state.stage === "Ended"
                  ? "Replay preview"
                  : "Resume preview"}
            </button>
            {state.sound && (
              <button onClick={() => active.current.mute()}>
                {state.muted ? "Unmute preview" : "Mute preview"}
              </button>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                active.current.seek(
                  Number(new FormData(e.currentTarget).get("seek")),
                );
              }}
            >
              <input
                name="seek"
                aria-label="Go to frame"
                type="number"
                min={0}
                max={state.frames - 1}
                required
              />
              <button type="submit">Seek</button>
            </form>
          </div>
          {job && (
            <p>
              NAS · {job.ready_frames} of {job.total_frames} frames ·{" "}
              {job.state} ·{" "}
              {Math.floor((job.ready_frames * 100) / job.total_frames)}%
            </p>
          )}
          {state.copy?.message && <p role="status">{state.copy.message}</p>}
          {state.copy?.retained && (
            <button onClick={() => active.current.clearCopy()}>
              Clear tab copy
            </button>
          )}
          {job?.state !== "ready" && (
            <button
              disabled={state.working}
              onClick={() => active.current.prepare(job?.state === "preparing")}
            >
              {job?.state === "preparing"
                ? "Cancel preparation"
                : "Prepare ahead"}
            </button>
          )}
          {doc.review?.comment &&
            !state.playing &&
            state.frame !== null &&
            ["Paused", "Ended"].includes(state.stage) && (
              <button onClick={() => reviewFrame(state.frame)}>
                Review frame {state.frame}
              </button>
            )}
        </>
      )}
      <button onClick={close}>Close preview</button>
    </section>
  );
}

export function Preview({ doc, checkpoint, reviewFrame }) {
  const [open, show] = useState(false);
  if (!checkpoint.content.clips.length) return null;
  return open ? (
    <Viewer
      doc={doc}
      checkpoint={checkpoint}
      close={() => show(false)}
      reviewFrame={reviewFrame}
    />
  ) : (
    <button onClick={() => show(true)}>Preview saved cut</button>
  );
}
