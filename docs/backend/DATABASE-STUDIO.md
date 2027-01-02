# Cutroom, SceneFlow and Canvas

[Database map and notation](DATABASE.md) · [Creative permissions](PERMISSIONS.md#creative-tools) · [Task and discussion links](DATABASE-WORK.md) · [Frontend envelopes](../context/SCHEMA.md#module-files-and-studio-envelopes) · [Integration contract](../qa/module-integration-spec.md#relational-requirements)

**Every creative surface supports live co-editing.** See [simultaneous editing](DATABASE-LIVE.md) for the update log, presence, conflicts, reconnection and security. A saved revision is a stable checkpoint of a live document. The [editor contracts](COLLABORATION-EDITORS.md) cover each tool. The [live protocol](COLLABORATION-PROTOCOL.md) covers contention and recovery.

## Documents and versions

[0058_mood](../../backend/migrations/versions/0058_mood.sql) adds a writer/mood project slot and mood/1 document. Moves and resizes leave the input revision unchanged. Input edits and ordered connections advance it. Removed identities cannot be reused. A generator cannot be a source. The [result transaction](../../backend/migrations/versions/0059_generation.sql) changes only the output pointer and rendered input list at the checked journal head. Older pictures retain independent protected identities.

A Cutroom group has one directory entry. Inside it the script and storyboard may be saved independently. Another Cutroom group in the same project has its own script and storyboard. A standalone storyboard opens in SceneFlow. An embedded storyboard opens through its parent and requires that parent's rights. Keep the existing group route and resolve its internal document IDs server-side. Writer is an editor identifier.

```mermaid
erDiagram
    SPACES ||--o{ DOCUMENT_GROUPS : stores
    SPACES ||--o{ DOCUMENTS : stores
    DOCUMENT_GROUPS o|--o{ DOCUMENTS : contains
    DOCUMENTS ||--o{ DOCUMENT_REVISIONS : versions
    DOCUMENTS ||--o{ SOURCES : identifies
    SOURCES ||--o{ SOURCE_ALIASES : recognizes
    SOURCES ||--o{ SOURCE_VERSIONS : appears
    DOCUMENT_REVISIONS ||--o{ SOURCE_VERSIONS : contains
    DOCUMENT_REVISIONS ||--o{ PUBLICATIONS : releases
    SOURCE_VERSIONS o|--o{ PUBLICATIONS : locates
    DOCUMENT_REVISIONS ||--o{ MEDIA_BINDINGS : pins
    FILE_VERSIONS ||--o{ MEDIA_BINDINGS : supplies
```

| Relation | Keys and important values | Rule |
| --- | --- | --- |
| `studio.document_groups` | Space, kind Cutroom or SceneFlow, owner, title, directory identity | Multiple groups per space. No lookup by title or project alone. Group parent and child share a space. |
| [0044_groups](../../backend/migrations/versions/0044_groups.sql) | Project writer and flow group IDs, same-space unique slots, personal owner or project parent and canonical entries for new groups and standalone Sheets | Resolve space.tab_level from current membership, enabled switch and each exact tab. Restrict creator, revision, grant, journal and directory reads to the current scope. Personal sharing stays independent. Preexisting General sheets have no automatic directory backfill. |
| `studio.documents` | Space, optional group, slot, engine, type, owner, title, current checkpoint, live sequence, generation, lifecycle, optional copy source revision | Unique group/slot for single-instance tools. Repeated individual files get new IDs. [0082](../../backend/migrations/versions/0082_personal_document_links.py) adds an owner’s optional project link for a General document. The project has no rights to that document. Empty starts at revision and sequence zero. Live head includes committed edits since the checkpoint. |
| `studio.document_revisions` | Document, number, previous revision, author, format version, content, hash, covered sequence, generation | Unique document/number. Both prior and current pointers must belong to this document. Restore as copy begins a new document with its own history and provenance. The original head never moves. |
| `studio.document_updates` | Document, generation, sequence, client change ID, author, validated operation or binary update | Common live journal for every tool. Checkpoints preserve the complete state and covered sequence. |
| `studio.value_history` | Document, generation, sequence, target, property, actor, previous and new typed values or version references, prior sequence | Unique change/target/property. Last accepted replacement wins. Preserve earlier values after compaction. Restrict history by current access. |
| `studio.edit_leases` | Document, generation, stable target, property group, gesture, holder, connection, token digest, server epoch, expiry | One short reservation per target/property group. Release on drop, cancel, disconnect or timeout. No permanent object lock. |
| `studio.edit_drafts` | Person, document, client draft ID, base revision, payload, last saved time | Keep independent uncommitted edits private and tied to their base. Never advance the public head from a draft alone. |
| `studio.sources`, `studio.source_aliases` | Document, entity kind, stable external ID, internal source ID, retirement revision. Aliases scoped to document and kind | Unique document/kind/external ID. Old IDs and current IDs share a collision check. This is the editor ID map. A rename or reorder retains identity. |
| `studio.source_versions` | Unique document/revision/source, typed data or pointer into that immutable revision | Both composite parents include document. A pin identifies the exact occurrence even if the source later disappears. |
| [0046_sources](../../backend/migrations/versions/0046_sources.sql) | For new SceneFlow stories each shot and panel UUID is both editor ID and document-local source identity | Store all versioned occurrences and their parent, ordinal, caption, frame interval and rate alongside the immutable checkpoint. Selection records require an exact source occurrence and current document access. Copies have fresh identities. Legacy aliases remain open. |
| `studio.publications` | Document, pinned revision, optional source occurrence from that revision, publication type, audience, actor, release and withdrawal times | One current release per subject and audience. The [assistant](AI-CHAT.md#which-sources-are-eligible) can use eligible published scripts, shot notes and storyboard captions. Auto-saves never publish. Withdrawals invalidate access immediately. |
| [0045_publications](../../backend/migrations/versions/0045_publications.sql) | Project release, exact saved document revision, publishing actor, observed policy, reviewed recipients and withdrawal reason | One active release per document. A release does not grant access. Replacement withdraws the previous pin atomically. Sheet content stays outside the assistant. |
| `studio.media_bindings` | Document revision, optional source occurrence, slot, file version, usage and order | Unique occurrence/slot/order. Pin only verified media. A material imported from another location needs a reviewed authorized copy or a specifically supported reference with both access checks. |

**One checkpoint path.** Keep the complete reopenable editor envelope, including unknown compatible extension data, in versioned JSONB. Store bytes in the [media store](DATABASE-STORAGE.md#file-storage) and script state in binary checkpoints plus updates. Translate legacy Base64 at the client boundary. Strip temporary URLs, view permissions and upload tokens. Keep separate record versions for the editor, each Portal task and each review.

Typed rows below index the saved content for placement, timeline and source lookups. Reference stable source IDs for identity. Key revision-specific rows by document, revision and source with real FKs to the same revision's parents. For a cross-document reference use an explicit pair of versioned endpoints in the authorized space. Actor-owned assignments, discussions, schedules, review and dispatch live in their own tables. Merge their current permitted state into editor reads. Never replay stale workflow values from an old document. Validate payload, typed projections, file bindings and revision head in one transaction at checkpoint. A share, call, review or dispatch first pins all relevant changes at an exact sequence. Ordinary edits use the live journal.

## Cutroom and visual boards

| Relation or saved content | Relationships and behavior |
| --- | --- |
| `studio.scenes`, `studio.assets`, `studio.scene_assets` | Ordered scene sources, cast, inventory, breakdown items and tags. Many scenes can reference one asset. Keep department, quantity and notes on the appropriate link. A label change preserves all links. |
| Script, scene cards, coverage, language and review views | Script checkpoint plus structured scene identities. Cards and reports derive from the same revision. A review links the exact version. Store comments separately using the permitted discussion audience. |
| Sheets, Word, Slides, Organizer and Resources | Independent slots or individual documents. Preserve formulas, cells, text, page order, formatting, organizer structure and internal references in their format. Assign a source only to externally addressable items. Keep PDF originals and attachments as file versions. |
| `studio.boards`, `studio.placements`, `studio.connections` | Distinguish Canvas, Mood board, maps, zones and shot layouts by type and parent. A placement belongs to a board with position, layer, drawing or card data, optional asset, versioned image or typed task pin. Both connector ends must exist on the same board. |
| `studio.reference_links` | A [project reference](API-STUDIO.md#creative-sources-and-linked-work) stores two typed source, task or file occurrences, category, caption, order and revision. Check both ends independently and deduplicate links. Board geometry stays on the board. |
| [0048_references](../../backend/migrations/versions/0048_references.sql) | One active directed link per pinned source, target and category. Same-space foreign keys, recorded task version and caption history | Check current access to both ends under row policies. Removal preserves source, target and audit records. |
| `studio.pictures`, `studio.picture_areas` | A picture pins one file version. Groups, labels and normalized geometry belong to that version. New image versions require an explicit area transfer. Keep linked work and estimates separately. |
| `studio.shots`, `studio.panels` | Story document → ordered shot → ordered panels. Preserve shot code, optional scene or angle source, duration, drawing, camera motion, animation and audio bindings. Use stable IDs independently of display number and order. |
| `studio.selections` | Pin revision, subject, optional take, first frame and exclusive end frame, frame rate and selection type. |

Sharing an angle, photo or asset creates a reference, preserving each placement. A Canvas to-do is local to the document until someone creates a task or explicitly links one. Resolve live task titles and state on read. References to visible project images and concept art pin versions. Board-only discussions never publish automatically. Preserve whole shot, panel, exact frame range and loop intent on a storyboard or animatic link. A shoot call uses the subject ID and the [calendar contract](DATABASE-WORK.md#calendars-personal-boards-and-production-views).

## SceneFlow

[0051_bindings](../../backend/migrations/versions/0051_bindings.sql) pins verified project stills on a panel occurrence when saving a storyboard. The live working state retains the placement sequence and two immutable file identifiers. Replacing an image adds history without rewriting previous occurrences. Read policies require current document and asset visibility.

[0053_cuts](../../backend/migrations/versions/0053_cuts.sql) introduces cut/1 checkpoints with stable sequence and clip IDs and a separate immutable studio.takes table. Each accepted take points to an inspected file version in the same project. The clip version is the sequence of its latest edit. Only explicit selection changes the active take. Keep previous trims and chosen alpha interpretation through recuts.

```mermaid
erDiagram
    SEQUENCES ||--o{ LAYERS : contains
    LAYERS ||--o{ CLIPS : orders
    CLIPS ||--o{ TAKES : offers
    FILE_VERSIONS ||--o{ TAKES : supplies
    TAKES o|--o{ FEEDBACK : anchors
    FEEDBACK ||--o{ FEEDBACK_REPLIES : receives
    FEEDBACK ||--o{ DISPATCH_JOBS : schedules
    SOURCES ||--o{ TASK_SOURCES : links
```

| Relation | Keys and important values | Rule |
| --- | --- | --- |
| `studio.sequences`, `studio.layers` | Timeline revision, rational frame rate, duration, layer type and order | Positive numerator and denominator. Audio, video and blank intervals use declared time units. Preserve edit metadata, trims and extras. |
| `studio.clips` | Sequence, layer, start frame, end frame, source trim, speed, kind, active take | Layer belongs to sequence. Nonnegative ordered interval. A blank can have no take. The active take FK includes its own clip. |
| `studio.takes` | Clip, take ID, file version, source range, original placement and compare order | The clip and version are explicit. Switching active takes cannot change earlier feedback. Preserve exact source timing and validate bounds against inspected media. |
| `studio.feedback`, `studio.feedback_replies` | Stable feedback source, author, revision, draft/published state, category, selection, drawing, text, optional assignee, first published time. Stable reply ID, parent feedback, actor, body | Require a clip and matching take for clip-bound published notes. Unbound notes are explicit. A frame share creates no task by itself. Keep ordered feedback revisions and stable replies. Allow only defined selection tags. |
| `studio.dispatch_policies` | Unique person/document, mode, revision | Immediate, manual or one hour. Capture the applied mode and due instant on publication. |
| `studio.dispatch_jobs` | Feedback, published revision, initiating actor, reviewed destination, due time, status, lease, attempt count, receipt | At most one live job per feedback. Unique feedback/revision/action result. Supersede obsolete jobs. Index runnable jobs by status and due time. |

Use integer frame positions with a declared timebase. Preserve the original source frame, version and timeline position. Example with speed 1 and matching frame rates, a clip starting at timeline frame 100 with a source trim of 20 places source frame 35 at 115. Moving its start to 150 places it at 165. A trim that removes frame 35 leaves the note attached to its old take with an unavailable current location. Never jump to a different take by filename.

## Saving work and dispatching corrections

[0055_feedback](../../backend/migrations/versions/0055_feedback.sql) pins the revision and optional clip/take, appends feedback_versions, checks the audience for replies and keeps per-person dispatch settings. One job per note retains its original due instant across ordinary edits. A short Python task supervised by the API claims one due ID in a database transaction and runs the same authorization and delivery service as manual dispatch. The claim rolls back with the effects on interruption. The media worker needs no access to note text. Lost authority and restored pending jobs become blocked. The initial implementation covers individual corrections, text replies and one delivery intent per publication.

1. Use the live changes protocol for concurrent editing. Serialize publication against the expected live head. Reject stale destructive replacements. Allocate stable IDs for new sources. Use complete revisions for export and test reopening every supported editor. An older revision can only be [restored to a separate copy](COLLABORATION-PROTOCOL.md#history-and-restore-as-copy). Keep pinned versions during compaction.
2. Publishing a correction captures author, desired action, source and intended audience. Default timed work is due one hour from publication. Manual stays idle until chosen. Drafts queue nothing. Keep the scheduled instant on ordinary edits and supersede the obsolete revision atomically. An audience or ownership change needs a fresh review.
3. The worker and manual command lock the same feedback and use the same creation key. Recheck author, source, revision, target, project, tab, actor permissions, assignee and existing links. Use the correction's existing task first, then an eligible shot relationship. Never replace a different controlling source. When a correction needs its own task, attach one child to the authorized parent and retain a unique primary link to the correction. Preserve explicit unassignment and completed durations. Update only fields still matching the last source snapshot.
4. If delivery to Messages was requested, resolve an eligible direct pair, feedback department or studio destination according to the reviewed selection. A missing named recipient blocks that delivery. Never widen it on retry. Save task links, receipts and pending events in one transaction. A task, shared frame and discussion each have independent intent.
5. Retiring a source cancels outstanding work, preserves existing tasks and decisions, and marks links unavailable. Index document heads by space/group, aliases by document/kind/key, source occurrences by source/revision, clips by sequence/layer/start and feedback by source/assignee/status. Test both directions of each link after a recut, restore, permission change and restart with all tabs closed.

[0077_screenplay_sources](../../backend/migrations/versions/0077_screenplay_sources.py) reuses the existing source identity and occurrences for saved project screenplay headings. Scene occurrences have no parent, carry a zero-length frame range at 1 fps, and never contribute footage. A heading that becomes action disappears only from subsequent revisions. The backfill excludes personal files.
