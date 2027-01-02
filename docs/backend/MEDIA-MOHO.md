# Moho exports and video compatibility

[Media decisions](MEDIA.md) · [SceneFlow composition](MEDIA-PLAYBACK.md) · [Upload and download contract](MEDIA-TRANSFERS.md)

**Primary acceptance case.** A team member uploads an animation exported from Moho, including a transparent MOV. An overseas reviewer sees that animation over the correct background, hears the intended audio, can seek to an exact frame and can obtain the unchanged original if permitted. Opaque MOV and MP4 are equally required. Support files from mixed Moho versions and platforms. Do not force a particular export preset.

## What compatibility means

1. **Storage.** Any file extension can be uploaded within the size and access limits. Store the original bytes, name, size and digest as an immutable version. Never reject a file solely because a browser cannot play it. A native Moho project file is a project asset. Do not execute it or assume it is a rendered movie.
2. **Playback.** Inspect the actual contents. An MOV or MP4 filename identifies a container convention. The codec, profile, pixel format, alpha, timestamps and audio determine how it can be played. [MDN's container guide](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Containers) describes the distinction. Prefer direct, verified playback when compatible. Otherwise prepare a faithful, compatible derivative on the NAS automatically.
3. **Fidelity.** Preserve transparency through layering, timing, orientation, aspect ratio, sound and the final frame. A video that starts but loses its alpha channel fails the release check.
4. **Failure.** Unknown, proprietary, encrypted, damaged or unsupported streams may have no safe decoder. Keep an otherwise permitted original downloadable. Explain the unavailable preview and offer a retry after a decoder update. A security hold has a separate status. Do not promise universal decoding.

[Lost Marble's Moho 14.5 export notes](https://moho.lostmarble.com/blogs/news/moho-14-5-showtime-design-rig-and-animate-characters-live-all-the-power-of-moho-now-live) describe H.264 MP4 and PNG/EXR color options. Its [earlier export manual](https://www.lostmarble.com/moho/manual/export.html) documents QuickTime with alpha-capable codecs and still sequences. The matrix below defines KHP3 test inputs across versions and external finishing tools. Individual Moho versions need not offer every listed preset.

## Compatibility matrix

| Priority | Input family | Expected behavior |
| --- | --- | --- |
| Primary | Transparent MOV containing PNG frames, QuickTime Animation/RLE or raw RGBA | Detect and decode alpha. Verify a partly transparent edge and a fully transparent pixel over moving footage. Use the NAS if the browser loses alpha. |
| Primary | Opaque MOV and MP4 including H.264, older MPEG-4 video and different audio encodings | Direct playback, lossless repackaging where compatible, otherwise automatic local transcoding. Preserve original duration and audio offsets. |
| Primary | Accompanying production MOV with ProRes 4444 or 4444 XQ, with or without alpha, and opaque ProRes 422 | Respect actual pixel data and flag missing alpha when expected. [Apple's ProRes guide](https://support.apple.com/en-us/102207) distinguishes formats supporting alpha. |
| Primary | Moho numbered PNG sequences including transparent PNG, JPEG sequences and high-depth EXR sequences | Upload selected files as an ordered sequence with a frame-rate choice. Preserve source frames, detect gaps and duplicates and prepare a timed preview. Validate color transforms. |
| Broader video | MOV/MP4 with HEVC, 10-bit video, variable frame rate, multiple tracks, silent video, unusual timebases or rotation | Probe, decode and preserve timestamps. Validate any separate alpha plane explicitly. An opaque hardware decode is insufficient when transparency is expected. |
| Broader video | AVI, MKV, WebM, M4V, MPEG, transport streams and other recognized containers, including VP8/VP9, AV1 and legacy codecs | Attempt a bounded local probe and decode independent of extension. Apply the same verification. Preserve originals where the installed decoder cannot produce a faithful preview. |
| Other assets | WAV, AAC, MP3, AIFF, images, layered source art, native projects, archives, documents and arbitrary binary files | Provide a safe preview only for a recognized supported type. Other permitted assets remain available as attachments. Never install a codec supplied inside an upload. |

The exact [FFmpeg format and codec list](https://ffmpeg.org/general.html) depends on the selected build. Record the NAS image version, enabled demuxers, decoders, filters and encoders in the release evidence. Check a representative original from each real studio preset. A listed decoder alone is insufficient evidence of a correct conversion.

## SceneFlow import path

The [existing importer](../../portal/studio/source/modules/flow/src/editor/media/media.ts#L83) has separate server and local-probing paths. The [browser probe](../../portal/studio/source/modules/flow/src/editor/media/mediaDom.ts#L103) and [MOV error](../../portal/studio/source/modules/flow/src/editor/media/mediaDom.ts#L75) can direct artists to export another file. The [current still-image path](../../portal/studio/source/modules/flow/src/editor/media/prepareSource.ts#L1) treats each image as a five-second source. Those behaviors cannot establish compatibility with the studio's Moho exports.

* Apply the same NAS inspection path to drag-and-drop, file picker, bulk clips, [take replacements](../../portal/studio/source/modules/flow/src/editor/workspace/Workspace.tsx#L1991), project-file selection and shared-drive changes. A browser type hint, blank MIME type or failed local probe must never veto an otherwise permitted upload.
* Send the original untouched. Browser metadata and thumbnails are optional hints. Hold the target placement as a pending action while the NAS returns verified duration, stream details and preview status. Display **Uploaded · Checking animation** followed by **Preparing transparent preview** when relevant.
* Place the asset only after authoritative metadata is available and the target still passes its version and access checks. If the target moved or disappeared, retain the file and offer placement again. If only playback needs more time, show a pending source with known duration and block an incomplete composition.
* Allow still-image sequences to bypass the single-image hold conversion. Group only when the artist confirms the frame list. Preserve original frames, timing and transparent edges. Never replace an original with a browser-made proxy before uploading.
* On a [viewer decoding failure](../../portal/studio/source/modules/flow/src/editor/viewer/Viewer.tsx#L619), request the compatible NAS path for the same source version. Deduplicate the request and prevent endless conversion or retry loops. Offer a helpful failure reason and the permitted original if recovery fails.

## NAS processing and transparency

1. After safe ingest, inspect the version with [ffprobe](https://ffmpeg.org/ffprobe.html). Record container, stream IDs, codecs, profiles, timebases, start times, frame timestamps, dimensions, pixel aspect ratio, rotation, pixel format, bit depth, available alpha evidence, color metadata and audio tracks. Keep sensitive source metadata out of public responses and logs.
2. Use a pinned local FFmpeg build with a network-isolated worker, restricted read-only source access, a private scratch area and CPU, RAM, output size, frame and time limits. Restrict media input protocols and external references. Never follow arbitrary playlist URLs or external file paths. Run no user scripts or plugins. Keep scanner failures distinct from codec failures.
3. Verify actual frames near the beginning, middle and end plus known transparency test positions. Metadata alone may be incomplete. A first opaque frame does not prove every frame is opaque. Treat alpha-capable or uncertain media as requiring preservation until proven otherwise. Inspect the intended decoder's output as well as the source. A successful browser capability check cannot prove correct alpha.
4. For a compatible opaque file use the original or move metadata for fast start in a **new** object. Repackage compatible streams without transcoding when the resulting timing is equivalent. Otherwise create a browser-compatible video with its audio. Preserve the source separately. For unusual audio handle silent clips, delay, channel mapping, sample rate and track selection explicitly. Never mix every alternate track by default.
5. For transparent layers preserve full color and alpha until composition. Use a verified RGBA decoding path on the NAS or a verified alpha-capable browser representation. If necessary prepare color and synchronized opacity data together internally. Never send the color plane alone as a valid transparent take. Match straight versus premultiplied alpha and convert exactly once. Validate anti-aliased edges, halos and shadows using [FFmpeg's compositing filters](https://ffmpeg.org/ffmpeg-filters.html#overlay-1) or an equivalent tested renderer.
6. Composite over the actual lower layers in the approved working color space. Preserve source color information and use an explicit display transform for wide-gamut or linear inputs. A reduced-resolution opaque MP4 is appropriate **after** composition for a finished display picture. For a final transparent canvas, use an explicit viewer-only transparency background and retain alpha in the underlying render and any alpha-capable export. A checkerboard must never become part of the original or editable layer.
7. A browser that cannot correctly decode a transparent MOV requests a NAS-prepared combined preview. Do not ask the animator to manually convert a supported source. Original inspection uses the exact source or a verified full-fidelity decode path. If unavailable, identify the preview quality and keep the original downloadable. Keep full-resolution, alpha and frame inspection available to the extent verified by that path.
8. Verify the derivative's duration, first/last timestamps, frame mapping, audio alignment and alpha requirements before marking it ready. Tie it to the exact input version, composition recipe and profile. A failed conversion must produce a clear status and diagnostic code. Never replace the original with its preview.

### Image sequences and batch exports

A batch of exported movies becomes independently versioned files. For a numbered still sequence, preview the grouping and confirm frame rate and order. Sort by the numeric frame number. Preserve leading zeros, gaps, color profiles and original frame names. Flag duplicates, mixed resolutions, missing images or inconsistent alpha. Require a deliberate decision to hold a previous frame, insert a blank or correct the source. A missing frame cannot silently shorten an animation.

Apply the 2 GB limit per uploaded file. Reserve the aggregate bytes for the batch as capacity permits. The optional sequence groups immutable member versions with unique frame numbers. Never unpack an arbitrary ZIP, execute embedded files or guess a playlist from a folder. A corrected frame creates a new sequence revision. Keep old notes pinned to the version actually viewed.

## Moho acceptance fixtures

**Deferred on 31 December 2026.** The studio has no test exports available. Per the user's instruction, skip V01–V08 with actual Moho exports for now. The [offline Linux codec exercise](../../backend/tests/container_probe.py) and [playback checks](../../backend/tests/test_playback.py) use synthetic fixtures. They do not certify a Moho installation, audio timing or a production preset.

For later qualification, create or obtain short, nonconfidential exports with known frame numbers, sound cues and reference frames from the studio's actual Moho installations. Preserve each original and its export settings in a private fixture collection on the NAS. These tests require real exports.

| ID | Fixture | Required result |
| --- | --- | --- |
| V01 | Transparent four-second MOV over a five-second colored clip | Composite both until second four and show the lower clip alone for the final second. No black fill, freeze or cutoff. |
| V02 | Straight and premultiplied alpha, soft edges and translucent shadows | Check against light, dark and saturated moving backgrounds. No fringes, reversed opacity or double multiplication. |
| V03 | Opaque MOV, MP4 and silent exports with identical content | Verify start, seek, loop, duration and last frame in the supported browser matrix. Confirm direct and prepared paths agree. |
| V04 | Numbered PNG and EXR exports at 12 and 24 fps with a missing frame | Detect the gap. Honor the confirmed timing, colors and alpha. No accidental frame skipping or alphabetical misordering. |
| V05 | Uncommon codec or legacy Moho export rejected by a browser | Show **Preparing compatible preview**. Decode locally when supported. Expose a truthful unavailable state otherwise. No infinite waiting. |
| V06 | Audio cue, offset, speed change, alpha overlap and quality switch | Verify the source frame and cue before, during and after transition. Pin feedback to the displayed source version. |
| V07 | Renamed extension, malformed video and an ordinary non-media project file | Inspect content safely. Never run or render unknown active payloads. Independent permitted downloads retain identical bytes. |
| V08 | Download an earlier approved version after a later upload | Original checksum matches exactly. Earlier frame notes still resolve to the earlier take. |

Compare frame positions exactly and validate preview pixel differences within documented codec and color tolerances. Use lossless reference frames for alpha and compositing tests. Exercise actual supported office and overseas browsers, including a device that cannot play a source natively.
