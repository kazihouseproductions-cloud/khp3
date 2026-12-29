import { backendEnabled } from "../../../local";
import {
  Check,
  Link2,
  Circle,
  Ellipsis,
  Image as ImageIcon,
  ImagePlus,
  Mic,
  Paperclip,
  Pencil,
  Send,
  Star,
  Trash2,
  Undo2,
  UserRound,
  Volume2,
  X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  type FeedbackThread,
  type FeedbackThreadSource,
  type PlatformSnapshot,
  platform,
} from "../../../local";
import { canReview, discussionReadAtOpen } from "../project/sharedReview";
import { saveMedia } from "../project/storage";
import {
  type Clip,
  type Edit,
  type Feedback,
  timecode,
} from "../project/types";
import { DesignIcon } from "../ui/DesignIcon";
import { PublishedFeedbackEditor } from "./PublishedFeedbackEditor";
import { feedbackPinColor, useMediaUrl } from "./reviewCommon";
import type { useVoiceCapture } from "./reviewVoice";
import { useServerReplies } from "./useServerReplies";

export const feedbackColors = [
  { name: "Blue", hex: "#43618e" },
  { name: "Red", hex: "#eb3333" },
  { name: "Gold", hex: "#dfad40" },
  { name: "Green", hex: "#35875c" },
  { name: "Purple", hex: "#9265a8" },
] as const;

const kindIcons = {
  text: "imgFiRrText",
  voice: "imgFiRsMicrophone",
  drawing: "imgFiRrPencil",
} as const;

export const feedbackType = (item: Feedback) =>
  item.kind === "text" && item.image ? "image" : item.kind;

export function FeedbackTypeIcon({
  kind,
  size,
}: {
  kind: Feedback["kind"] | "image";
  size: number;
}) {
  return kind === "image" ? (
    <ImageIcon size={size} aria-hidden="true" />
  ) : (
    <DesignIcon name={kindIcons[kind]} size={size} />
  );
}

export const labelsFor = (item: Feedback) => item.colorLabels ?? [];

interface CardProps {
  actor: PlatformSnapshot["actor"];
  canManage: boolean;
  drawingBase?: string;
  openDiscussion: boolean;
  thread?: FeedbackThread;
  sectionId?: string;
  getThreadSource: () => FeedbackThreadSource | undefined;
  flush: () => Promise<void>;
  item: Feedback;
  ordinal: number;
  clip?: Clip;
  draftImage?: File;
  setDraftImage: (image?: File) => void;
  selected: boolean;
  autoFocusComposer: boolean;
  edit: Edit;
  notify: (message: string) => void;
  open: () => void;
  viewImage: (id: string) => void;
  voice: ReturnType<typeof useVoiceCapture>;
}

export function FeedbackCard({
  item,
  ordinal,
  clip,
  draftImage,
  setDraftImage,
  actor,
  canManage,
  drawingBase,
  openDiscussion,
  sectionId,
  thread,
  getThreadSource,
  flush,
  selected,
  autoFocusComposer,
  edit,
  open,
  notify,
  viewImage,
  voice,
}: CardProps) {
  const [menu, setMenu] = useState(false);
  const [palette, setPalette] = useState(false);
  const [editing, setEditing] = useState(false);
  const [replies, setReplies] = useState(openDiscussion);
  const remote = useServerReplies(
    item.id,
    actor.id,
    replies && item.status !== "draft",
    notify,
  );
  const opened = useRef<ReturnType<typeof discussionReadAtOpen> | null>(null);
  const requested = useRef(openDiscussion);
  useEffect(() => {
    if (openDiscussion && !requested.current) setReplies(true);
    requested.current = openDiscussion;
  }, [openDiscussion]);
  useEffect(() => {
    if (backendEnabled) return;
    if (!replies) {
      opened.current = null;
      return;
    }
    const atOpen = discussionReadAtOpen(
      opened.current,
      actor.id,
      item.id,
      thread,
    );
    if (atOpen === opened.current) return;
    opened.current = atOpen;
    if (atOpen.source && atOpen.lastReplyId && sectionId)
      void platform
        .readFeedbackThread(atOpen.source, atOpen.lastReplyId, actor.id)
        .catch(() =>
          notify(
            "Could not mark these replies as read. Reopen Comments to retry.",
          ),
        );
  }, [replies, actor.id, item.id, thread, sectionId, notify]);
  const [reply, setReply] = useState("");
  const discussion = [
    ...remote.items.map((item) => ({
      key: item.id,
      author: item.authorName,
      text: item.text,
      createdAt: Date.parse(item.createdAt),
      attachments: item.attachments,
    })),
    ...(item.replies ?? []).map((entry, index) => ({
      key: `local-${index}`,
      author: entry.author,
      text: entry.text,
      createdAt: entry.createdAt ?? 0,
    })),
    ...(thread?.replies ?? []).map((entry) => ({
      key: entry.id,
      author: entry.authorName,
      text: entry.text,
      createdAt: entry.createdAt,
    })),
  ].sort((a, b) => a.createdAt - b.createdAt);
  const [sending, setSending] = useState(false);
  const request = useRef<{ id: string; text: string } | null>(null);
  const [attaching, setAttaching] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const paletteRef = useRef<HTMLDivElement>(null);
  const image = useMediaUrl(item.image);
  const audio = useMediaUrl(item.audio);
  const [draftPreview, setDraftPreview] = useState<{
    file: File;
    url: string;
  }>();
  useEffect(() => {
    if (!draftImage) return;
    const url = URL.createObjectURL(draftImage);
    setDraftPreview({ file: draftImage, url });
    return () => URL.revokeObjectURL(url);
  }, [draftImage]);
  const fileInput = useRef<HTMLInputElement>(null);
  const textInput = useRef<HTMLTextAreaElement>(null);
  const draft = item.status === "draft";
  const allowFeedback = canReview(actor);
  const composer = draft && selected && allowFeedback && canManage;
  const canRevert =
    item.status === "done" || (item.status === "approved" && allowFeedback);
  const textComposer = composer && item.kind === "text";
  useLayoutEffect(() => {
    if (textComposer && autoFocusComposer)
      textInput.current?.focus({ preventScroll: true });
  }, [textComposer, autoFocusComposer]);
  const session = voice.capture?.id === item.id ? voice.capture.state : null;
  const number = clip?.versions.findIndex((v) => v.id === item.versionId) ?? -1;
  const localTime = clip ? item.sourceTime - clip.offset : -1;
  const inTimeline = !!clip && localTime >= 0 && localTime < clip.length;
  const stamp = timecode(inTimeline ? clip.start + localTime : item.sourceTime);
  const posted = new Date(item.created);
  const labels = labelsFor(item);
  const pinLabel = `${item.author} · ${draft ? "draft pin" : "pin color"} (fixed)`;
  const [scene, shot] = clip?.name.split("_") ?? [];
  const context = shot
    ? `Scene: ${scene} Shot: ${shot}`
    : (clip?.name ?? "Removed clip");
  const dateCaption =
    posted.toLocaleDateString(undefined, { month: "short", day: "numeric" }) +
    ", " +
    posted.toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
    });

  useEffect(() => {
    if (!menu && !palette) return;
    const pointer = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
      if (!paletteRef.current?.contains(e.target as Node)) setPalette(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenu(false);
        setPalette(false);
      }
    };
    document.addEventListener("pointerdown", pointer);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", pointer);
      document.removeEventListener("keydown", key);
    };
  }, [menu, palette]);

  function change(
    action: string,
    message: string,
    transform: (item: Feedback) => void,
  ) {
    return edit(
      action,
      message,
      (project) => {
        const target = project.feedback.find((f) => f.id === item.id);
        if (target) transform(target);
      },
      false,
      item.clipId,
      item.id,
    );
  }
  function status(next: "pending" | "done" | "approved") {
    if (next === "approved" && actor.role !== "Admin") return;
    if (item.status === "approved" && !allowFeedback) return;
    setMenu(false);
    change(
      "Feedback status changed",
      `Marked feedback on ${clip?.name || "clip"} as ${next}`,
      (entry) => {
        entry.revertCount ??= entry.reverted ? 1 : 0;
        if (next === "pending" && entry.status !== "pending")
          entry.revertCount++;
        entry.status = next;
        entry.reverted = next === "pending";
      },
    );
  }
  function toggleLabel(name: string) {
    change(
      "Feedback labels changed",
      `Updated feedback labels on ${clip?.name ?? "clip"}`,
      (entry) => {
        const current = labelsFor(entry);
        entry.colorLabels = current.includes(name)
          ? current.filter((label) => label !== name)
          : [...current, name];
      },
    );
  }
  function remove() {
    if (!canManage) return;
    if (session) voice.cancel();
    if (draft) setDraftImage();
    edit(
      draft ? "" : "Feedback deleted",
      `Deleted feedback on ${clip?.name || "clip"}`,
      (project) => {
        project.feedback = project.feedback.filter((f) => f.id !== item.id);
      },
      false,
      item.clipId,
      item.id,
    );
  }
  function attach(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      notify("Choose an image file.");
      return;
    }
    setDraftImage(file);
  }
  async function submit() {
    if (!allowFeedback || attaching) return;
    if (item.kind === "voice") {
      if (session) voice.finish();
      else if (!voice.currentId()) void voice.start(item.id);
      return;
    }
    if (!item.text.trim() && !item.image && !draftImage) return;
    setAttaching(true);
    try {
      const image = draftImage ? await saveMedia(draftImage) : undefined;
      const submitted = change(
        "Feedback posted",
        `Posted feedback on ${clip?.name || "clip"}`,
        (entry) => {
          if (image) entry.image = image;
          entry.status = "pending";
          entry.text = entry.text.trim();
        },
      );
      if (submitted) setDraftImage();
    } catch {
      notify("The image could not be saved. Submit again to retry.");
    } finally {
      setAttaching(false);
    }
  }
  async function sendReply() {
    const text = reply.trim();
    if (!text || sending || draft) return;
    if (backendEnabled) {
      if (request.current?.text !== text)
        request.current = { id: crypto.randomUUID(), text };
      setSending(true);
      try {
        await flush();
        await remote.send(request.current.id, text);
        request.current = null;
        setReply("");
      } catch (cause) {
        notify(
          cause instanceof Error ? cause.message : "Could not send the reply.",
        );
      } finally {
        setSending(false);
      }
      return;
    }
    if (sectionId) {
      const source = thread?.source ?? getThreadSource();
      if (!source) {
        notify("This feedback is unavailable. Your reply is still here.");
        return;
      }
      if (request.current?.text !== text)
        request.current = { id: crypto.randomUUID(), text };
      const replyId = request.current.id;
      setSending(true);
      try {
        await flush();
        const session = platform.getSnapshot();
        if (
          session?.actor.id !== actor.id ||
          !session.connections.some(
            (entry) =>
              entry.app === "sceneflow" &&
              entry.itemId === source.projectId &&
              entry.sectionId === sectionId,
          )
        )
          throw new Error(
            "Your Workspace access changed before this reply was sent.",
          );
        await platform.replyToFeedback({ source, replyId, text }, actor.id);
        request.current = null;
        setReply("");
      } catch (error) {
        notify(
          error instanceof Error
            ? error.message
            : "Could not send the reply. Try again.",
        );
      } finally {
        setSending(false);
      }
      return;
    }
    change(
      "Feedback reply",
      `Replied to feedback on ${clip?.name || "clip"}`,
      (entry) => {
        entry.replies ||= [];
        entry.replies.push({
          author: actor.name,
          authorId: actor.id,
          text: reply.trim(),
          createdAt: Date.now(),
        });
      },
    );
    setReply("");
  }
  const stateName = draft
    ? "Draft"
    : item.status === "approved"
      ? "Approved"
      : item.status === "done"
        ? "Done"
        : "Pending";
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: The card's timestamp button exposes the same jump to keyboard and screen reader users.
    <article
      id={`review-item-${item.id}`}
      className={`rv-card${selected ? " is-focused" : ""}`}
      aria-label={`${stateName} ${feedbackType(item)} feedback by ${item.author}`}
      onClick={(event) => {
        if (
          event.target instanceof Element &&
          !event.target.closest(
            "button, input, textarea, select, label, audio, a, form, .rv-menu, [contenteditable=true]",
          )
        )
          open();
      }}
    >
      <div className="rv-card-head">
        <span className="rv-number">#{String(ordinal).padStart(2, "0")}</span>
        <strong className="rv-author" title={`${item.author} · ${dateCaption}`}>
          {item.author}
        </strong>
        {(canManage || canRevert) && (
          <div className="rv-card-menu" ref={menuRef}>
            <button
              type="button"
              className="rv-icon"
              aria-label="Feedback options"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              <Ellipsis size={16} />
            </button>
            {menu && (
              <div className="rv-menu">
                {canManage && (!draft || allowFeedback) && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenu(false);
                      if (draft) open();
                      else {
                        setEditing(true);
                      }
                    }}
                  >
                    <Pencil />
                    Edit feedback
                  </button>
                )}
                {canRevert && (
                  <button type="button" onClick={() => status("pending")}>
                    <Undo2 />
                    Revert
                  </button>
                )}
                {canManage && (
                  <button type="button" className="rv-danger" onClick={remove}>
                    <Trash2 />
                    Delete feedback
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {draft ? (
          <span className="rv-draft-status" title="Draft">
            Draft
          </span>
        ) : item.status === "approved" ? (
          <span className="rv-status is-approved" title="Approved">
            <Star size={15} fill="currentColor" />
          </span>
        ) : (
          <button
            type="button"
            className={`rv-status is-${item.reverted ? "returned" : item.status}`}
            aria-label={
              item.status === "done" ? "Return to Pending" : "Mark Done"
            }
            title={item.status === "done" ? "Return to Pending" : "Mark Done"}
            onClick={() => status(item.status === "done" ? "pending" : "done")}
          >
            {item.status === "done" ? (
              <Check size={15} />
            ) : item.reverted ? (
              <Circle size={13} />
            ) : null}
          </button>
        )}
      </div>
      <div className="rv-card-body">
        {composer ? (
          <div className="rv-composer">
            {item.kind === "voice" && (
              <div
                className={`rv-record-indicator${session === "recording" ? " is-recording" : ""}`}
              >
                <Mic size={13} />
                {session === "recording"
                  ? "Recording"
                  : session === "requesting"
                    ? "Waiting for microphone…"
                    : session === "saving"
                      ? "Saving recording…"
                      : session === "retry"
                        ? "Ready to retry"
                        : "Voice draft"}
              </div>
            )}
            <textarea
              ref={textInput}
              aria-label={
                item.kind === "voice" ? "Voice feedback note" : "Feedback text"
              }
              placeholder={
                item.kind === "voice" ? "Add a note…" : "Write your feedback…"
              }
              value={item.text}
              onKeyDown={(event) => {
                if (
                  !textComposer ||
                  event.key !== "Enter" ||
                  event.shiftKey ||
                  event.altKey ||
                  event.ctrlKey ||
                  event.metaKey ||
                  event.nativeEvent.isComposing ||
                  event.nativeEvent.keyCode === 229
                )
                  return;
                event.preventDefault();
                if (!event.repeat) void submit();
              }}
              onChange={(e) => {
                const value = e.currentTarget.value;
                change("", "", (entry) => {
                  entry.text = value;
                });
              }}
              rows={3}
            />
            <input
              type="file"
              ref={fileInput}
              accept="image/*"
              hidden
              onChange={(e) => {
                attach(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <div className="rv-compose-actions">
              <button
                type="button"
                disabled={attaching}
                onClick={() => fileInput.current?.click()}
              >
                <ImagePlus size={13} />
                {attaching ? "Saving…" : "Attach Image"}
              </button>
              <button
                type="button"
                className="rv-primary"
                disabled={
                  attaching ||
                  (item.kind === "text" &&
                    !item.text.trim() &&
                    !item.image &&
                    !draftImage) ||
                  session === "saving" ||
                  (item.kind === "voice" && !!voice.currentId() && !session)
                }
                onClick={() => void submit()}
              >
                {item.kind === "voice" && !session ? "Record" : "Submit"}
              </button>
            </div>
            <button type="button" className="rv-discard" onClick={remove}>
              Discard draft
            </button>
          </div>
        ) : editing && canManage ? (
          <PublishedFeedbackEditor
            item={item}
            edit={edit}
            clipName={clip?.name ?? "clip"}
            base={drawingBase}
            close={() => setEditing(false)}
          />
        ) : item.text ? (
          <p className="rv-feedback-text">{item.text}</p>
        ) : draft && allowFeedback ? (
          <button type="button" className="rv-text-link" onClick={open}>
            Open {item.kind} draft
          </button>
        ) : null}
        {draft && draftImage && draftPreview?.file === draftImage ? (
          <div className="rv-thumbnail">
            {/* biome-ignore lint/performance/noImgElement: The attachment preview is a local object URL. */}
            <img src={draftPreview.url} alt="Attachment preview" />
            <span>
              <Paperclip size={11} />
              {draftImage.name}
            </span>
          </div>
        ) : (
          item.image &&
          (image ? (
            <button
              type="button"
              className="rv-thumbnail"
              onClick={() => item.image && viewImage(item.image)}
              aria-label={
                item.kind === "drawing"
                  ? "Open full annotated frame"
                  : "Open full attached image"
              }
            >
              {/* biome-ignore lint/performance/noImgElement: IndexedDB images use local object URLs. */}
              <img
                src={image}
                alt={
                  item.kind === "drawing" ? "Annotated frame" : "Attached image"
                }
              />
              <span>
                <Paperclip size={11} />
                {item.kind === "drawing" ? "Drawing" : "Image feedback"}
              </span>
            </button>
          ) : (
            <small className="rv-media-pending">Loading image…</small>
          ))
        )}
        {item.audio &&
          (audio ? (
            // biome-ignore lint/a11y/useMediaCaption: Voice messages are original reviewer recordings.
            <audio controls src={audio} aria-label="Voice feedback" />
          ) : (
            <small className="rv-media-pending">
              <Volume2 size={12} />
              Loading recording…
            </small>
          ))}
      </div>
      <div className="rv-card-foot">
        <button
          type="button"
          onClick={open}
          aria-label={`Go to ${item.author}’s feedback on ${clip?.name ?? "clip"} at ${stamp}`}
          title={`Open ${clip?.name || "clip"}, V${number + 1}, source ${timecode(item.sourceTime)}`}
          className="rv-anchor"
        >
          <span className="rv-context">
            <FeedbackTypeIcon kind={feedbackType(item)} size={18} />
            <span>{context}</span>
          </span>
          <span className="rv-stamp">
            <time>
              {!inTimeline && "Source "}
              {stamp}
            </time>
            <span>Reverted: {item.revertCount ?? (item.reverted ? 1 : 0)}</span>
          </span>
        </button>
        {item.status === "done" && actor.role === "Admin" && (
          <button
            type="button"
            className="rv-approve"
            onClick={() => status("approved")}
          >
            Approve
          </button>
        )}
      </div>
      <div className="rv-card-actions">
        {!draft && clip && (
          <button type="button" className="rv-reply-toggle portal-note-link"
            aria-label={`Project links for feedback ${ordinal}`}
            title="Make a task, link work or discuss this frame"
            onClick={async () => {
              try {
                await flush();
                window.parent.postMessage({type:"khp:project",feedback:item.id}, location.origin);
              } catch { notify("Save this feedback before linking it."); }
            }}>
            <Link2 size={13}/> Link
          </button>
        )}
        {!draft && (
          <button
            type="button"
            className="rv-reply-toggle"
            aria-expanded={replies}
            onClick={() => setReplies(!replies)}
          >
            <DesignIcon name="imgFiRrAngleSmallRight" size={12} />
            Comments
            {(!backendEnabled || replies || discussion.length > 0) &&
              " (" + discussion.length + ")"}
          </button>
        )}
        <div className="rv-labels" ref={paletteRef}>
          {!draft && (
            <button
              type="button"
              className="rv-add-label"
              title="Manage color labels"
              aria-label="Manage color labels"
              aria-expanded={palette}
              onClick={() => setPalette(!palette)}
            >
              <DesignIcon name="imgFiRrPlus" size={9} />
            </button>
          )}
          <span
            className="rv-color-label rv-pin-label"
            role="img"
            aria-label={pinLabel}
            title={pinLabel}
            style={{ backgroundColor: feedbackPinColor(item) }}
          >
            <UserRound size={10} aria-hidden="true" />
          </span>
          {!draft &&
            labels.map((name) => {
              const color = feedbackColors.find((c) => c.name === name);
              return (
                color && (
                  <button
                    type="button"
                    key={name}
                    className="rv-color-label"
                    style={{ backgroundColor: color.hex }}
                    aria-label={`Remove ${name.toLowerCase()} label`}
                    title={`Remove ${name.toLowerCase()} label`}
                    onClick={() => toggleLabel(name)}
                  />
                )
              );
            })}
          {palette && (
            <fieldset className="rv-menu rv-palette" aria-label="Color labels">
              {feedbackColors.map((color) => (
                <button
                  key={color.name}
                  type="button"
                  aria-pressed={labels.includes(color.name)}
                  onClick={() => toggleLabel(color.name)}
                >
                  <span style={{ backgroundColor: color.hex }} />
                  {color.name}
                  {labels.includes(color.name) && <Check size={12} />}
                </button>
              ))}
            </fieldset>
          )}
        </div>
      </div>
      {replies && !draft && (
        <div className="rv-replies">
          {backendEnabled && remote.hasMore && (
            <button type="button" onClick={remote.older}>
              Earlier replies
            </button>
          )}
          {discussion.map((entry) => (
            <p key={entry.key}>
              <strong>{entry.author}</strong>
              {entry.text}
              {remote.items
                .find((r) => r.id === entry.key)
                ?.attachments?.map((file) => (
                  <a key={file.id} href={file.downloadUrl}>
                    {file.fileName}
                  </a>
                ))}
            </p>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendReply();
            }}
          >
            <input
              disabled={sending}
              aria-label="Reply"
              value={reply}
              placeholder="Write a reply…"
              onChange={(e) => setReply(e.target.value)}
            />
            <button
              type="submit"
              className="rv-icon"
              disabled={sending || !reply.trim()}
              aria-label="Send reply"
            >
              <Send size={13} />
            </button>
          </form>
        </div>
      )}
    </article>
  );
}

export function ImageViewer({ id, close }: { id: string; close: () => void }) {
  const image = useMediaUrl(id);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const current = dialog.current;
    current?.showModal();
    return () => current?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="rv-image-dialog"
      aria-label="Full feedback image"
      onCancel={close}
    >
      <button type="button" onClick={close} aria-label="Close image">
        <X size={18} />
      </button>
      {image ? (
        // biome-ignore lint/performance/noImgElement: Feedback attachments are browser-local object URLs.
        <img src={image} alt="Full feedback attachment" />
      ) : (
        <p>Loading image…</p>
      )}
    </dialog>
  );
}
