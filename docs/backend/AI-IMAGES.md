# Mood Board image generation

[AI decisions](AI.md) · [Local runtime](AI-RUNTIME.md) · [Creative collaboration](COLLABORATION-EDITORS.md#canvas-and-mood-boards) · [File versions](DATABASE-STORAGE.md#file-storage)

## One rectangle and one action

In a project Mood Board, connect a text node to the image generator. Optionally connect **one image**. Click **Generate** at the top of the rectangle. The new picture fills that rectangle and the button becomes **Regenerate**. The node keeps its identity, dimensions, position and connectors. The result is visible to authorized board viewers through normal live collaboration. There is no second publication step.

```mermaid
flowchart LR
    T[Connected text instructions] --> G[Generate]
    I[One optional reference image] -.-> G
    G --> J[Local image job]
    J --> V[Check current inputs and access]
    V -->|Still current| R[Same node shows picture and Regenerate]
    V -->|Changed| S[Keep last valid picture]
    R -->|Explicit new click| J
```

**Example.** An artist connects a photo of a warm brass lamp and the text “A quiet bookshop in the rain. Use the lamp as the color reference.” The generator draws a new bookshop scene. Removing the photo makes the next run text-only. Changing “rain” to “early morning” leaves the last image visible until the artist chooses Regenerate. Moving the lamp card across the board leaves the result current.

| What happens | What the artist sees |
| --- | --- |
| Empty node | A plain square by default, resizable as a rectangle, with Generate at the top. No form, prompt field, note picker, sliders, model, size, quality, budget or preview dialog. |
| Missing text, too many images or unsynced changes | One short inline instruction such as “Connect a text note”, “Use one reference image” or “Waiting for changes to sync”. Disable the action until valid. |
| A click is accepted | The same button shows the current state and prevents another click. Show a small loading indicator and a short reason when queued. Only show real step counts if available. |
| First success | The image itself becomes the node's content. Preserve the full image inside the rectangle. The top action becomes Regenerate. |
| Text, reference version or wiring changes | Show “Inputs changed” and retain the previous authorized version. No generation on an edit, reload, reconnect, undo or node move. |
| Regeneration | Keep the prior image visible while working. On success replace the displayed version in place. Preserve previous published versions. A deliberate second run uses a fresh seed even when inputs match. |
| Failure or unavailable profile | Keep the graph and last valid image. Explain what the artist can do, for example “Reference generation needs more free NAS memory”. Restore the same action when available. Never discard a reference to make a job succeed. |

The action is keyboard accessible. Announce status changes without stealing focus. A viewer can see the permitted result without seeing a usable generation button. A status or error must not reveal private input names. Keep generated previews in [tab memory](MEDIA-PLAYBACK.md#cache-policy).

## What a click authorizes

The click explicitly requests generation **and placement on this board**. It grants no broader sharing rights. Panel controls in the [current generator](../../portal/studio/source/modules/writer/app/ImageGenerator.tsx#L274) and the [legacy external-provider permit](../../portal/ai-model.mjs#L81) are superseded. Adapt the existing Freeform Mood Board in both standalone project files and Cutroom groups. Standalone Canvas is a distinct surface.

1. Require a full session, active membership, project and parent access, the enabled Mood Board tab, `writer/mood` Edit, permission to create or revise the image and Upload in its protected destination. Apply the same rule to freelancers. An editor without Upload can edit text and links.
2. Flush the affected [collaborative edits](COLLABORATION-PROTOCOL.md) before accepting a click. Resolve the generator, its direct incoming edges and the current saved content on the server. Use the exact document, board, folder, node and revision keys. Never trust a browser prompt, path, client stamp or supplied image URL.
3. Take one or more directly connected, nonempty text notes in stored connection order. Preserve the [existing note order](../../portal/studio/ai-image.mjs#L34), with stable edge order for new links. Separate notes by newlines. The text supplies the entire instruction. A legacy note with merged comments needs a current explicitly selected clean excerpt or a new clean text note. Show the correction on the source note. Never ingest hidden older style fields.
4. Take zero or one connected image card pinned to an authorized, available still-image version. Never traverse the graph to gather other inputs. Reject cycles, duplicate references, missing versions, cross-board references, private links and unapproved records. Ignore neighboring cards, outgoing connectors, discussions, project retrieval, chat history, preferences and selection state. No linked image means text-only. An inaccessible linked image is an error.
5. Check permission to reuse every input for the destination. The board's effective file audience must fit the input disclosure rules. Scope the output to the board and its source restrictions, including future audience checks. Refuse a broader folder, public library or hidden private source. Recheck before rendering, publication and serving bytes. No copy to a wider project feed, search prompt index or chat.

## Rendering on the NAS

Use the [approved profiles and shared compute slot](AI-RUNTIME.md#model-choices). The chatbot and generator share a Portal API boundary. A text chat model does not produce the pixels. Keep the wording as supplied. Neither Qdrant nor a chat conversation participates in the render.

* **Text only.** Encode the text locally with the diffusion model's tokenizer and text encoder. Generate one square concept image from noise. Start with a 512 × 512 canvas, a fixed sampler and a qualified few-step text profile. Use the actual encoder limit including special tokens. Reject an overlong prompt with a count and ask for shorter connected notes. Never silently truncate instructions.
* **Text and reference.** Resolve the pinned original on the NAS. Use the sandboxed [media intake rules](MEDIA-TRANSFERS.md) for type, limits and decoding. Normalize orientation and color, fit the image without stretching, and composite transparency on the configured neutral background for the vision encoder only. Feed the actual pixels to CLIP Vision and use [IP-Adapter](https://github.com/leejet/stable-diffusion.cpp/blob/master/docs/models/ip_adapter.md) beside the text prompt in the SD 1.5 graph. Start from fresh noise with moderate fixed reference influence. The text directs the new composition. The reference can influence appearance, colors and content. Exact character replication, readable lettering and perfect style separation cannot be guaranteed.
* **Fixed settings.** Use a reviewed server template with typed inputs. Allow no scripts, adapter selection, user paths, model downloads, arbitrary URLs or graph code from notes. Treat prompt syntax as data, escaping or rejecting runtime directives. Apply the local content policy before generating and before display. Reject unsafe or invalid output without showing it to the board.
* **Output.** Decode and re-encode a validated still as a clean PNG, stripping metadata including embedded instructions, paths and seeds. The [runtime documents generation metadata](https://github.com/leejet/stable-diffusion.cpp). Keep internal provenance restricted. Deliver a protected file version and thumbnail through the normal media service. No base64 image in a live operation.

## Jobs and live replacement

1. **Accept once.** In a short transaction bind the actor, request ID, board generation, node ID, prior output version, relevant input revisions, ordered text and image references, normalized parameters, model profile and server seed. Store a server-calculated fingerprint and enqueue one leased job. Enforce a single active job per node. A double-click, lost response or two editors clicking together cannot create parallel jobs. Show the existing permitted status on collision.
2. **Validate again.** Resolve the saved revisions at dispatch. A stale source before start cancels this attempt. Job status survives tab closure. The [live connection](COLLABORATION-PROTOCOL.md) sends permitted progress events. Reconnect via the authorized job status and current node. A browser never uploads the reference again for generation.
3. **Commit conditionally.** Stage verified bytes privately. Under the normal policy and editor locks, recheck the initiating account and grants, source access, destination audience, node identity, input fingerprint, prior output and current worker lease. Commit the file version, generator result pointer, job outcome, change receipt and outbox event in one database transaction after the immutable object is durable. Only the server may issue the resulting document operation. Reconcile orphaned objects after a crash.
4. **Preserve collaborators' work.** An unrelated layout or caption edit can coexist. A changed note, wire, reference, node replacement, restored copy or conflicting output blocks attachment. Keep the old published picture. A completed stale output can remain briefly in protected staging for recovery while permitted. Never show it as the new shared result or apply it to another node. Discard unauthorized output. The next explicit click uses current inputs.
5. **Maintain history.** Successful regeneration adds a new version to the generator's logical file. Pin published versions used by other work. Removing the node cancels unfinished jobs and follows recycle rules. [Restore as copy](COLLABORATION-PROTOCOL.md#history-and-restore-as-copy) never reruns a model or replaces the shared board.
