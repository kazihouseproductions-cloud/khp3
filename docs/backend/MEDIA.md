# Media architecture for KHP3

[Backend decisions](README.md) · [Playback, preparation and caching](MEDIA-PLAYBACK.md) · [Moho exports](MEDIA-MOHO.md) · [Upload and download protocol](MEDIA-TRANSFERS.md) · [PostgreSQL storage](DATABASE-STORAGE.md#file-storage)

**31 December 2026 · Product decisions finalized for planning.** Run the media service, storage and video processing on the Synology. Prioritize the overseas playback experience for approximately ten concurrent users. This document describes future behavior. No transfer service, codec installation, production probe or NAS load test has been performed in this review.

## Decisions

| Question | Decision |
| --- | --- |
| What can users exchange? | Any file type. Plan for **2 GB per file**. Keep immutable originals, version history, author and checksum. Only safely supported formats open inline. |
| Which exports matter most? | Moho, especially **transparent MOV**, plus opaque MOV, MP4 and other video formats. Inspect the real codec and alpha. Prepare compatible previews on the NAS automatically. |
| How does SceneFlow display a stack? | Always show the **complete composition**. Include required layers, transparency, transitions, effects and audio through the full timeline. Never cut off a longer lower layer. |
| How does overseas viewing start? | Show the loading state immediately. Start after a short playable buffer, pause on a stall and resume automatically. Keep each viewer's playhead independent. |
| What happens on a slow link? | Auto selects a lighter faithful preview. Show the actual quality. Offer Original. The user's saved source and original download stay unchanged. |
| What does Prepare ahead cover? | **The entire pinned sequence**, even when invoked halfway through it. Prepare nearby intervals first. Distinguish server preparation from bytes buffered on the device. |
| Which caches are allowed? | Browser previews stay in tab memory only. Reuse verified preview files privately on the NAS. No persistent device media cache or external CDN. |
| Can a transfer recover? | Resume uploads from confirmed bytes. Support versioned, seekable downloads with ranges. Show progress, checking, saving, retry and cancellation. |
| What still needs measuring? | The actual office uplink, representative clip lengths, stack complexity, encoding speed and remote device decoding. Scenario estimates below are planning values. |

## Delivery architecture

```mermaid
flowchart TD
    U[Office and overseas users] <-->|HTTPS and WSS| D[DSM reverse proxy]
    D <-->|Same origin| A[FastAPI on Synology]
    A <-->|Authorization, versions and receipts| P[(PostgreSQL)]
    A -->|Resumable parts| I[Private staging]
    I -->|Verify and publish| O[Immutable originals]
    O -->|Authorized file reads| A
    P -->|Durable jobs| W[Local media worker]
    O -->|Read only| W
    W -->|Probe, render and verify| C[Private previews and prepared sections]
    C -->|Authorized stream| A
    W -->|Status and dependencies| P
```

The only public application origin is `https://portal.synology.me`. Use the same certificate and hostname inside the office, routing to the NAS locally through split DNS where available. Verify DNS control, TLS, LAN routing and overseas access before sharing the URL. Never expose a raw NAS file path, DSM management interface, database, rendering service or drive share through a media link.

**Initial delivery choice.** FastAPI handles authorization and streams bounded file reads behind DSM. Use ordinary HTTPS for file bytes. Use the [existing planned WebSocket connection](DATABASE-LIVE.md) for permitted progress and readiness events, with authenticated status reads after reconnect. A socket closure does not undo an accepted upload or a queued render. Keep one API process and a separate capped worker initially. A second API replica cannot increase the office's internet capacity. Reconsider internal file delivery only if measurements show an application bottleneck and the same authorization and cancellation rules can be met.

## What an overseas editor sees

1. Opening a 150-clip sequence loads the timeline, playhead, authorized poster and visible timeline thumbnails. The player identifies the pinned revision. Playback does not wait for 150 full media downloads.
2. Resolve the entire composition at the current frame. If the source is a Moho MOV that the browser cannot play, show **Preparing compatible preview** while the NAS generates it. A missing layer cannot be mistaken for a deliberate blank.
3. Show **Loading · 1.4 of 2 seconds ready** when the available time is known. Start once picture and sound are ready. If bandwidth drops, show **Buffering · Resuming automatically**. The viewer can choose Original or Auto. An intentional pause remains paused.
4. **Prepare ahead** prepares from start to finish. Show **Full sequence prepared on NAS** separately from **12 seconds ready on this device**. Only claim the entire sequence is in memory when that is true.
5. Closing the tab releases the preview cache. Reopening can reuse the prepared NAS representation after authorization. The user's next device still needs to receive bytes over the network.

**The five-second rule.** With A on the bottom for five seconds and B above it for four seconds, compose both while B exists. Show A's remaining second in full. The [frame-by-frame example](MEDIA-PLAYBACK.md#always-show-the-whole-composition) applies equally to local rendering and a prepared preview.

## Bandwidth and concurrency

Use **office upload speed** to budget remote playback, prefetch and downloads. Remote uploads use office inbound capacity and the sender's own upload speed. Both directions share the NAS, router, processing and storage. Geographic distance also adds round trips. Use actual connection performance instead of country-based rules.

For decimal MB, average bitrate in Mbps equals `8 × file size in MB ÷ seconds`. The original ten-user estimate includes users doing different things. Ten simultaneous viewers below form a deliberately demanding case.

| Scenario | Per viewer | Ten viewers | Example budget with 25% extra |
| --- | ---: | ---: | ---: |
| One 4 MB clip lasting 2 seconds | 16 Mbps | 160 Mbps | 200 Mbps |
| One 4 MB clip lasting 5 seconds | 6.4 Mbps | 64 Mbps | 80 Mbps |
| One 4 MB clip lasting 10 seconds | 3.2 Mbps | 32 Mbps | 40 Mbps |
| Three simultaneous visible 4 MB sources of 5 seconds each, composed locally | 19.2 Mbps | 192 Mbps | 240 Mbps |
| Combined preview averaging 1.6 Mbps with audio | 1.6 Mbps | 16 Mbps | 20 Mbps |

A busy stack may require more than the single-clip calculation. A combined preview can reduce network and decoding demand. Its rendering time is additional. Actual rates vary with motion, frame rate and image complexity.

| Example sustained office uplink | Ten equal viewers if 70% is available to video | Meaning |
| --- | ---: | --- |
| 10 Mbps | 0.7 Mbps each | Even a light preview may need preparation and buffering. |
| 25 Mbps | 1.75 Mbps each | A 1.6 Mbps preview can fit on average, with little margin for spikes. |
| 50 Mbps | 3.5 Mbps each | Some 1080p clips may fit individually. Multiple simultaneous sources can still exceed the budget. |
| 100 Mbps | 7 Mbps each | A five-second 4 MB clip per viewer could fit on average. Stacks and bulk downloads still compete. |

The 70% and 25% examples illustrate different calculations. Do not apply both as fixed limits. At 10 Mbps a single 2 GB transfer takes at least 26 minutes 40 seconds. At 50 Mbps it takes at least 5 minutes 20 seconds. Protocol overhead, retries, other users and waiting for storage add time. A slower path can still be usable if the user can see progress and resume.

### Protect playback and live work

* Reserve responsiveness for authentication, edits, attendance and interactive playback. Start with up to two active media fetches per viewer and prioritize the earliest missing dependency. A later range must not block another viewer's current frame. Deduplicate concurrent fetches for identical authorized data within a tab.
* Start with one active bulk download per user, three across the application, and up to two uploads per user with six simultaneous receiving slots. Queue excess fairly by user. Show waiting state. Regulate outgoing bytes throughout each transfer. Keep web requests bounded. Retry delayed starts with guidance instead of leaving them indefinitely open.
* Separate foreground playback, explicit downloads, Prepare ahead and speculative preload. Under pressure, cancel unnecessary speculation first, slow bulk transfers and avoid new expensive background jobs. Permit queued transfers to make progress. Do not infer a trusted LAN client from arbitrary forwarded headers.
* Schedule one CPU-heavy KHP3 media conversion or local inference job at a time initially. Yield between small sections. Prioritize a missing current section, then explicit preparation, then speculative or stale derivatives. Measure CPU, memory, free space, storage latency and other NAS workloads. Do not assume a hardware encoder.
* Start with one shared NAS derivative pool capped at the lesser of 50 GB or 5% of the measured free space at setup, subject to the protected storage floor. This is a tuning proposal. Reserve room for a complete requested tier before promising preparation. Evict unused, reproducible derivatives by last access first. Keep an active prepared sequence pinned during use. Report when the full job cannot fit and continue normal authorized playback.
* On revocation, invalidate relevant streams, queues and client buffers. Stop in-flight responses when the service observes the change and reject new ranges or resumes. Recheck authorization periodically during long responses and before publishing any upload. Bytes already received or explicitly saved cannot be taken back.

### Measurements before release

Measure the office's sustained upstream and downstream at ordinary and busy times, including competing NAS use. Compare a LAN baseline, constrained links at 100, 200 and 350 ms round-trip latency, loss and reconnect, then an actual overseas connection. Record action-to-first-complete-frame p50/p95, seconds stalled per minute, buffered time, decode drops, useful transfer speed, render queue wait, proxy preparation time and cancellation delay. Exclude filenames, user names, credentials, media contents and private URLs from telemetry.

Target a visible response within 250 ms of Play. For compatible or already prepared media on a sufficient link, target p95 first complete frame under two seconds and fewer than one second of stalls per minute. Report cold conversion and insufficient-bandwidth cases separately, including actual wait and progress states. These objectives are unmeasured. The release decision must include what happens on the slow path.

## Frontend changes required

| Reference in this checkout | Planned production change |
| --- | --- |
| [Transfer progress](../../portal/transfers.mjs#L45) and [small downloads](../../portal/transfers.mjs#L75) | Retain visible byte counts. Replace the single request and fixed ten-minute deadline with resumable parts, receipts, cancellation and a persistent transfer tray. |
| [Current Portal limit](../../portal/server.mjs#L365), [Studio restriction](../../portal/studio/source/src/suite.js#L244) and [General files](../../portal/module-store.jsx#L67) | Replace the historical 96–100 MiB media paths with one NAS service and a 2 GB limit. Avoid reading complete large files into memory or embedding them in JSON. |
| [Revision lookup](../../portal/studio/records.mjs#L219) and [byte-range helper](../../portal/http-media.mjs#L1) | Retain version-specific identity and seeking. Implement strong representation validators, matching If-Range and permission-aware streaming in Python. |
| [SceneFlow preload](../../portal/studio/source/modules/flow/src/editor/media/preload.ts#L1) and [upcoming clip selection](../../portal/studio/source/modules/flow/src/editor/workspace/Workspace.tsx#L1010) | Replace top-clip lookahead and all-version downloads with dependency-aware interval planning and whole-sequence preparation. |
| [Visible stack](../../portal/studio/source/modules/flow/src/editor/media/mediaPlan.ts#L353), [viewer](../../portal/studio/source/modules/flow/src/editor/viewer/Viewer.tsx#L275) and [playback clock](../../portal/studio/source/modules/flow/src/editor/workspace/Workspace.tsx#L752) | Include transitions, every contributing layer and audio when calculating readiness. Hold time through a stall and expose preparation, loading, retry and quality controls. |
| [Filmstrip](../../portal/studio/source/modules/flow/src/editor/timeline/Filmstrip.tsx#L5) | Use bounded authorized thumbnails for the visible region and prioritize playback over background decoding. |

## Release checks

| ID | Test | Required result |
| --- | --- | --- |
| M01 | One, 50, 150 and 500 clips with hidden tracks, alternate versions and overlapping media | Timeline opens without downloading every file. First complete frame and status appear. Active dependencies load first. |
| M02 | A for five seconds under B for four. Repeat with transparent Moho footage, fades and delayed audio | Exact five-second output. No missing bottom layer, frozen upper frame, missing sound or shortened tail. |
| M03 | Slow link, sudden drop, data saver, seek, deliberate pause, recovery | Truthful progress, uninterrupted time measured correctly, no skipped timeline position or unwanted automatic restart. |
| M04 | Prepare ahead from the middle, then close and reopen. Test a sequence exceeding tab memory | Whole pinned sequence covered on NAS. Only bounded memory on the device. Show the distinction. Reuse valid work after reauthorization. |
| M05 | Two viewers play independently while another edits a clip and starts a new render | Older pinned cut stays consistent. A late render cannot replace the new cut. Both reviewers can pin feedback to the correct frame. |
| M06 | Quality changes during motion, transparency, comparison and looping | Correct picture and audio at each boundary. Visible quality label. Original remains explicit. Download hash is unchanged. |
| M07 | Upload 4 MB, exactly 2 GB and one byte above. Drop a connection mid-part and after commit | Size boundary enforced. Resume from acknowledged position. One file version and no duplicate attached message or delivery. |
| M08 | Download a large original through managed and browser-native paths. Change the validator during resume | No partial-file corruption or fake completion. HEAD, 206, 416 and full 200 fallback behave correctly. |
| M09 | Lose permission during a range, upload, prepared section, cache reuse, background job and re-login | No newly authorized bytes or private metadata. Purge stale buffers. A different account cannot recover the first account's previews. |
| M10 | Kill a worker during assembly or conversion. Reach a storage threshold. Disconnect shared storage | Preserve originals and confirmed offsets. No incomplete publication, uncontrolled retry, accidental recycle or database starvation. |
| M11 | Ten mixed remote users plus collaboration, large transfers, conversion and ordinary NAS use | Track the measurements above. Interactive traffic remains responsive. Queued work reports its state. |
| M12 | Close tab, sign out, use back navigation and inspect browser-managed application storage | No application-persisted previews, stale object URLs or unintended cross-user reuse. Explicit downloads are separate. |

Run the [Moho fixtures V01–V08](MEDIA-MOHO.md#moho-acceptance-fixtures), [collaboration checks](COLLABORATION-PROTOCOL.md#release-checks) and [permissions checks](PERMISSIONS.md#acceptance-checks) with these cases. These are planned tests. Source review and documentation checks do not establish working playback or throughput.
