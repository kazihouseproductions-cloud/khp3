# SceneFlow playback, preparation and caching

**Local implementation.** [Preview](../../portal/connected/preview.jsx) checks each combined section before presenting it. Native media elements share a single audio and picture clock per section. The buffer indicator counts contiguous prepared ranges only. At startup the target is two seconds or the remainder of this section. After a stall it grows to three then four seconds. Speculative preparation uses at most the next two available sections within 32 MiB of compressed bytes, reduced to 16 MiB on low-memory browsers. Data saver, offline state or starvation stops speculative fetching. Hiding the tab tears down playback. The [offline worker check](../../backend/tests/codec_check.py) measures synthetic sync clicks including trim, overlap and a section boundary. This does not establish gapless playback on remote devices. Adaptive renditions, local Original, cache pressure and [actual export checks](MEDIA-MOHO.md) remain unverified.

**Prepared tab copy.** Once the pinned preparation is ready, [tab memory](../../portal/connected/preview-memory.mjs) checks full ordered coverage, unique section IDs and declared sizes. The compressed budget is 16 MiB on devices reporting at most 2 GiB, 128 MiB at 4 GiB and above, and 32 MiB otherwise. Reserve space for the three largest simultaneous section copies and media elements. These estimates exclude decoded frame surfaces and browser overhead. Data saver, incomplete manifests or an oversized sequence leave the player streaming.

Fetch each eligible section into the current player using a no-store request, checking representation, length and strong validator. Check authorization and validator again with HEAD before giving retained bytes to a decoder. A version mismatch discards the copy. A denied replay stops playback. The tab-copy count covers compressed bytes. The time next to the displayed frame covers contiguous buffered ranges. Clear tab copy stops the extra download and discards stored buffers without canceling the NAS job. Already active decoders continue until released. Closing the viewer or hiding the page also clears those decoders.

[Media decisions](MEDIA.md) · [Transfers and ranges](MEDIA-TRANSFERS.md) · [Live editing and timing](COLLABORATION-EDITORS.md#time-and-playback-rules) · [NAS storage](DATABASE-STORAGE.md#file-storage)

## Always show the whole composition

A SceneFlow sequence can have tens, fifty or hundreds of clips. Every displayed timeline frame must represent the complete scene at that time. This applies while paused, seeking, scrubbing, looping, switching playback quality, comparing complete cuts and playing a prepared preview. A user can explicitly inspect a single source outside the sequence viewer. Label that view clearly.

**Five-second example.** A is the lower five-second clip. B is the upper four-second clip. Both start together. At 24 frames per second there are 120 sequence frames.

| Timeline | Required result |
| --- | --- |
| 0 through just before 4 seconds, frames 0–95 | Composite B over A according to the actual layer settings. A remains visible wherever B is transparent, cropped or faded. A fully opaque B can cover the whole picture. |
| 4 through just before 5 seconds, frames 96–119 | Only A remains. Show its last second starting at its own four-second position. Never restart A or freeze B. |
| At 5 seconds, frame 120 | End this pair or show the next active content. Do not invent a trailing frame. |

Use half-open intervals. If B starts at one second, A appears alone for the first second and they end together at five. The duration follows the last included timeline endpoint, including intended gaps and audio tails. A clip's source duration alone cannot set the sequence length.

**Completeness.** Resolve visible layers from bottom to top, selected take, transforms, opacity, alpha, masks, effects, titles, transitions, speed, trims, connected footage and required audio. Include transition handles beyond a normal clip boundary. Respect deliberate layer visibility, mute, solo and blank regions. Skip an underlying input only with proven full occlusion and no other dependency such as audio. Optional thumbnails, inactive versions and other people's overlays do not block playback.

A missing or unauthorized input is different from an intentional blank. Never silently omit a required layer, reveal hidden underlying content, reuse an old version under a new label or show private information about an inaccessible source. Hold the last still-authorized complete frame with its real timecode or show a neutral placeholder. If access was lost, remove the affected picture immediately.

## Two ways to display the same edit

| Path | Use | Required behavior |
| --- | --- | --- |
| Local composition | Newly edited sections, ordinary timelines and Original quality | Fetch the active source versions or verified, time-mapped lighter renditions. Decode and composite all required inputs at one sequence time in the browser. Publish a completed frame together. Use a single audio clock. |
| NAS-prepared composition | Stable sections, complicated stacks, constrained devices, repeated viewing or a user-requested range | Render the identical edit in bounded sections on the NAS. Each section contains the combined picture and its corresponding audio. Stream only the requested version and location. This is a disposable preview. |

Both paths must agree on geometry, blending, color handling, transitions, layer order, timebase, audio and visible end frames. Build one versioned composition description from accepted timeline data. Reuse its rules in each renderer and validate against known frames. A pre-rendered preview is eligible only when it reproduces all required effects. If a feature cannot be reproduced, use faithful local composition. If neither path is ready, show the reason and offer retry or a compatible quality. Never approximate by showing the top clip alone.

**When editing live.** Display uncommitted local edits using the local compositor. Do not submit private drafts to a shared render queue. Pin playback to the revision and media versions the user started watching. Incoming changes update the timeline and mark a newer cut available. Switch cuts when the viewer chooses, pauses or finishes. Recheck access continuously. Other users' playback positions, loops, volume, buffering and quality choices stay independent.

### Small sections and invalidation

1. Build an authorized interval index from the pinned sequence. For each interval resolve the required video, audio and overlays, their source time ranges, transition handles and stable identities. Send an initial plan around the requested playhead. Page remaining metadata and filmstrip thumbnails by visible timeline region. Avoid one request per clip before first paint.
2. Start with approximately four-second combined sections aligned to sequence frames. Split long spans predictably and preserve exact final partial sections. Include enough neighboring source frames and audio context for fades and effects, then trim output to the exact requested interval. Make video entry points independently decodable and align timestamps and audio across boundaries.
3. Identify a section by workspace, space, document, sequence, covered interval, ordered dependency fingerprint, render profile and renderer version. Store its verified dependency manifest and immutable object ID. The playback plan references an exact revision. Reuse across later revisions only after proving that the required inputs, timing, permissions and rendering result remain valid. Never reuse by title or timestamp alone.
4. A recut, new take, changed transform, visibility, audio, speed or effect invalidates affected intervals and neighboring handles. A ripple can invalidate the remainder. A comment or unrelated panel change leaves clean render inputs alone. Keep the pinned earlier revision usable only while authorized. A job finishing late cannot update the head of a newer cut.
5. Deduplicate equal render requests. Give the active playhead precedence over future sections. On the 8 GB NAS start with one heavy render or model job across the host's KHP3 workloads. Prioritize playback, reduce optional jobs under pressure and avoid one transcode per viewer. Share identical authorized results while checking each recipient independently.
6. Store a frame map from each combined interval to the exact contributing clip IDs, file versions, source timestamps and speed. At feedback time use the actual displayed revision and [presented frame time where available](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback). For an ambiguous stack let the reviewer select the intended underlying clip or create a sequence-level note. Preserve the original reference through later recuts. A preview object never becomes a delivered master or the identity of a take.

## Adaptive quality

**Auto** is the default. Show the active representation, for example **Auto · 720p preview**. Offer **Original** at any time for visual inspection, as well as manual preview levels when available. Lower quality can reduce resolution and bitrate. It cannot drop a visible layer, skip an edit or change timing.

| Choice | Initial behavior |
| --- | --- |
| Original | Compose from the actual source versions at their available source quality, preserving the sequence's intended output dimensions and timing. Wait for the needed data. Never silently downshift. Explain when the browser cannot decode an original. Offer a compatible preview and an authorized original download. |
| Auto | Prefer a ready, faithful representation that both the connection and device can sustain. Start conservatively on an unknown path, then adjust from observed delivery and decoding. |
| Manual preview | Lock to a chosen available tier such as 720p or 480p. A 1080p preview remains labeled as a preview. Do not upscale a smaller source merely to advertise a higher tier. |

Use local processing to inspect originals and prepare compatible H.264/AAC MP4 previews with [fast start for progressive files](https://ffmpeg.org/ffmpeg-formats.html#mov_002c-mp4_002c-ismv). Preserve alpha and other composition requirements in the source path. Never flatten transparency into black before layering. Prefer a combined representation where per-layer conversion would alter the result.

For short individual files use [HTTP ranges](MEDIA-TRANSFERS.md#authenticated-downloads-and-seeking). For long prepared timelines use a versioned section manifest and aligned [fragmented MP4 initialization and media segments](https://www.w3.org/TR/mse-byte-stream-format-isobmff/) via Media Source Extensions where supported. Check [format capability](https://developer.mozilla.org/en-US/docs/Web/API/MediaSource/isTypeSupported_static) and actual decoding. Fall back to compatible progressive combined MP4 sections with a prepared next player or faithful local composition. If seamless handoff is unavailable, hold the complete frame and indicate buffering.

**Selection policy, starting values.** Measure end-to-end useful throughput from recently completed uncached transfers, excluding concurrent double-counting. Estimate demand from upcoming bytes over playback time, including audio and all simultaneously needed sources. At double speed the same timeline time is consumed twice as fast. A combined section counts once. Treat a network label or location only as a hint.

* Select a tier requiring at most 70% of recent sustainable throughput when possible. Include aggregate NAS pressure and decoder health. Track dropped frames and decode readiness independently from network speed.
* On a stalled or shrinking buffer, select the next ready lower Auto tier. Avoid waiting for a transcode when an existing representation can play sooner. Upgrade only after at least ten seconds of stable headroom and two upcoming ready sections at the better quality. Use aligned boundaries or a fully prepared replacement at the same frame. Avoid repeated quality oscillations.
* If the lowest tier is still too demanding, increase the buffer and offer **Prepare ahead**. If Original was selected, show the expected delay and offer Auto. Never switch an explicit Original choice without permission.
* Keep one validator and decoder initialization per representation. Switching tiers cannot concatenate incompatible bytes, reset position, duplicate audio or alter clip selection. Downloads and final exports use their selected source or deliverable independently of playback quality.

## Loading and buffering

The viewer must say what is happening. Show a stable player area with a poster or last complete frame, readable status text and an animated loading indicator that respects reduced motion. Keep the timeline, cancel and diagnostic controls responsive. Do not rely on a spinner alone.

| Condition | Visible message example | Player behavior |
| --- | --- | --- |
| Opening | **Opening sequence · 124 clips** | Resolve access, timeline and poster. Begin at the actual playhead. Count only known authorized clips. |
| Loading sources | **Loading video · 1.4 of 3 seconds ready** | Show actual contiguous playable time. Identify a pending layer count only when authorized. |
| NAS preparation | **Preparing preview · 6 of 10 sections ready** | Distinguish queued work, rendering, verified progress and transfer. A section ready on the NAS may still be missing on the device. |
| Playing | **Auto · 720p preview** | Keep quality and a subtle playable-range indicator visible. No blocking overlay. |
| Starved | **Buffering · Playback will resume automatically** | Hold picture and audio together. Show progress and prepare the needed interval first. |
| Extended wait | **Still loading · Slow connection** or **Waiting for the NAS to prepare this section** | Show a verified reason when known. Offer retry, Prepare ahead or lower quality. No fabricated estimate. |
| Offline or unavailable | **Connection lost · Retrying** or **Media unavailable** | Retry temporary problems only. A permanent error has a clear recovery action. Never leave an endless spinner. |

### Calculate readiness for the whole sequence

Map each source's [buffered time ranges](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Audio_and_video_delivery/buffering_seeking_time_ranges) into timeline time using trim, rate and speed. Within each interval take the intersection of the available spans for all required input tracks, or use the verified combined span. Join adjacent ready intervals across clip boundaries. Starting at the current time, stop at the first gap. Check decoded frame and audio readiness before showing a frame. A [preload hint](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/preload) cannot establish readiness.

Example at time zero, A is ready through second 5 and B is ready through second 2 of its required four seconds. Show **2 seconds ready**. Once B is ready through second 4, the combined buffer can extend to 5 because B is no longer needed for the last second. Computing the maximum or minimum over whole files gives the wrong answer.

* Start when the current frame and approximately two seconds of contiguous playing time are ready, or the remainder if shorter. On a stall aim for three seconds before automatic resume. Adjust upward after repeated stalls. A very short fully ready clip can play immediately when it is the entire selection.
* Keep a moving target of about 8–12 seconds ahead when bandwidth and memory permit. Load the current interval and necessary next dependencies first. Stop optional prefetch on a seek, current stall, offline state, data saver, hidden tab or memory pressure. Intentional Prepare ahead work is separately cancelable.
* On a stall freeze the playback clock and preserve play intent. Resume from the same frame when ready, unless the user paused, sought, left the file or lost access. Handle a [browser refusal to start playback](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/play) with a visible Resume control.
* On seek, cancel obsolete speculative requests and use a new playback request ID. Late results cannot move the playhead. While scrubbing, use authorized, correctly composited thumbnails labeled as previews. Resolve the exact target frame before permitting frame feedback.
* Explain a delay immediately. After about three seconds show detail and a recovery action. After ten seconds without measurable progress check connectivity and job state. Use bounded retries, then a visible error with Retry. A progressing render can continue without being declared broken.

## Prepare ahead covers the entire sequence

The button always targets the **complete pinned sequence**, including every visible or audible interval through the true end. A selected clip, current loop or playhead position changes priority only. It must never limit the requested coverage. Playback may begin after the normal short buffer without waiting for the full preparation job.

1. On opening, load the sequence plan, current composition and nearby intervals first. Queue the next useful intervals automatically without waiting for the button. Pressing **Prepare ahead** creates or joins a durable, idempotent full-sequence preparation job on the NAS. Keep the timeline usable throughout.
2. Process the current playhead first, then the path to the end, then earlier uncovered intervals. Reuse verified matching outputs. Include the beginning even when preparation started in the middle. Never fetch every alternate take. For Auto, prepare one sustainable complete preview tier first. Do not make completion depend on rendering every quality.
3. Maintain a manifest with all required intervals, stable dependencies and exact timebase. Record separately the intervals prepared on the NAS, the bytes actually held in device memory and the contiguous playable time at the playhead. For Original, validate all inputs and prepare any necessary lossless decoding aids. Never label a lossy proxy as Original.
4. While the tab is open, prefetch the complete prepared sequence into RAM if the selected representation fits. Otherwise keep a rolling memory window around playback and continue preparing the entire sequence on the NAS. Keep the next working set available and evict distant spans first. Never silently spill to disk. If even a low tier cannot fit or the remote connection cannot keep up, show that buffering may still occur.
5. Display **Preparing sequence · 82% on NAS** using covered timeline duration, with a separate **12 seconds ready on this device**. Only show **Entire sequence in memory** if all required bytes are actually resident and validated. If only the server job is complete, show **Full sequence prepared on NAS · Streaming to this device**. These describe different guarantees.
6. Let the user cancel their request. Stop unneeded work unless other authorized participants are using it. After a disconnect or tab close the NAS can finish the authorized job. Reattach after checking the same user, permissions and revision. Edits produce a new plan that reuses unchanged sections. Show an older prepared cut as such. Never let a late job replace it with a different cut.

**Example.** One hundred source clips of 4 MB each amount to 400 MB before alternate takes or duplicate removal. A two-minute combined preview averaging 1.6 Mbps including audio is about 24 MB. Whether the preview fits depends on its actual length, bitrate, other memory usage and available device capacity. An entire short preview may fit even when its source clips do not.

## Cache policy

| Location | Keep | Limits and invalidation |
| --- | --- | --- |
| Browser tab memory | Current authorized portions, decoded frames, upcoming sections, thumbnails and bounded waveforms | Start with 32 MiB of compressed media in normal playback. An explicit Prepare ahead may grow that to 128 MiB on a capable device, less on constrained devices. Track decoder and canvas memory separately. These are ceilings, never allocation targets. |
| Browser disk and other tabs | No Portal-managed persistent preview cache | No Cache API, service-worker media caching, IndexedDB media, saved blob URLs or automatic offline media downloads. The sealed journal for unsent editor actions contains references only. No sharing decoded content across tabs. |
| NAS derivative storage | Verified posters, thumbnails, filmstrips, waveforms, per-version proxies and prepared combined sections | Share only identical results, with independent access checks. Use a bounded pool, usage-based eviction and protection for active jobs and readers. Derived data can be regenerated. |
| NAS immutable object storage | Uploaded original, verified published exports and their immutable versions | These are authoritative records. Never evict them as a cache. Links and approvals keep their exact version. |
| DSM, shared proxies and public networks | Fingerprinted static application assets only | No shared media cache, public bucket, CDN, third-party processing or unauthenticated link. Revalidate the HTML shell. |

**Keys.** Scope client memory by account, session, policy version, workspace, space, document or permitted parent, pinned version, representation, interval and validator. Deduplicate in-flight requests for the same permitted key. Use reference counting. A canceled speculative request cannot abort a player already using the same data.

**Private responses.** Send [Cache-Control](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control) with `private, no-store` on protected originals, previews, metadata, manifests, thumbnails and errors. Keep the explicit playback working set in the active tab only. Reauthorize on open, subsequent range requests, restore from background and cache reuse. Batch entitlement checks for upcoming intervals to avoid one extra round trip per frame. A cached object cannot authorize itself.

**Cleanup.** On close, sign-out, user change, lost access, expired session or editor teardown, stop the affected decoders, clear media element sources, abort transfers, release buffers and [revoke object URLs](https://developer.mozilla.org/en-US/docs/Web/API/URL/revokeObjectURL_static). Clear stale memory on page hide or back-forward cache entry. Request a fresh plan when restored. Browser lifecycle notifications are best effort. The design avoids relying on a final cleanup event by creating no persistent application preview cache. Explicitly downloaded files are separate.

**Authorization.** A combined preview can expose every one of its inputs. Check the full dependency set before rendering, serving or reopening it. Invalidate manifests and live buffers on access changes. A person losing access to a single input cannot receive an old combined render containing it. Restrict cache administration to the service identities and NAS operators. Never put previews, filenames or sensitive playback links into metrics or logs.
