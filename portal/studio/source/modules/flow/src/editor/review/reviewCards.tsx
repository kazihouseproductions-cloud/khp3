import { backendEnabled } from "@khp/platform/server-api";
import {
  Check,
  Circle,
  Ellipsis,
  Eye,Info,
  Image as ImageIcon,
  ImagePlus,
  MessageSquare,
  ThumbsUp,
  Mic,
  Paperclip,
  Pencil,
  Send,
  Star,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  type FeedbackThread,
  type FeedbackThreadSource,
  type PlatformSnapshot,
  platform,
} from "../../lib/platform";
import { canReview, discussionReadAtOpen } from "../project/sharedReview";
import { saveReviewMedia as saveMedia } from "../project/storage";
import {
  type Clip,
  type Edit,
  type Feedback,
  type Project,
  timecode,
} from "../project/types";
import { DesignIcon } from "../ui/DesignIcon";
import { PublishedFeedbackEditor } from "./PublishedFeedbackEditor";
import {
  canApproveReview,
  canCompleteReview,
  feedbackStatusLabel,
  feedbackTimelineTime,
  feedbackShotTime,
  withFeedbackTimecodes,
} from "../project/workflow";
import { initials, reviewAuthorColor, useMediaUrl } from "./reviewCommon";
import type { useVoiceCapture } from "./reviewVoice";
import { useServerReplies } from "./useServerReplies";
import FeedbackAssignmentPicker from "./FeedbackAssignmentPicker";
import {
  defaultFeedbackCardDisplay,
  type FeedbackCardDisplay,
} from "./feedbackCardDisplay";
import {
  feedbackDepartmentStyle,
  departmentTextColor,
} from "./feedbackDepartments";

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
  project?: Project;
  display?: FeedbackCardDisplay;
  editRequest?: number;
  informationVisible?: boolean;
  actor: PlatformSnapshot["actor"];
  directory?: PlatformSnapshot["directory"];
  onHover?: (id: string | null) => void;
  canManage: boolean;
  drawingBase?: string;
  openDiscussion: boolean;
  thread?: FeedbackThread;
  sectionId?: string;
  getThreadSource: () => FeedbackThreadSource | undefined;
  flush: () => Promise<void>;
  item: Feedback;
  ordinal?: number;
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
  project,
  display = defaultFeedbackCardDisplay,
  editRequest,
  informationVisible = false,
  item,
  clip,
  draftImage,
  setDraftImage,
  actor,
  directory = [],
  onHover,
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
  const [statusMenu, setStatusMenu] = useState(false);
  const [details, setDetails] = useState(false);
  const [assignment, setAssignment] = useState(false);
  const [palette, setPalette] = useState(false);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (editRequest && canManage && item.status !== "draft") setEditing(true);
  }, [editRequest, canManage, item.status]);
  const canReply = !process.env.KHP_AUTH || (window.parent as any).qStudio.canComment;
  const [replies, setReplies] = useState(openDiscussion);
  const [replyComposer, setReplyComposer] = useState(openDiscussion);
  const replyInput = useRef<HTMLInputElement>(null);
  const remote = useServerReplies(
    item.id,
    actor.id,
    replies && item.status !== "draft",
    notify,
  );
  const opened = useRef<ReturnType<typeof discussionReadAtOpen> | null>(null);
  const requested = useRef(openDiscussion);
  useEffect(() => {
    if (openDiscussion && !requested.current) {
      setReplies(true);
      setReplyComposer(true);
    }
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
  const textComposer = composer && item.kind === "text";
  const canPlaceText =
    !item.image && canManage && (draft || item.status === "pending");
  useLayoutEffect(() => {
    if (textComposer && autoFocusComposer)
      textInput.current?.focus({ preventScroll: true });
  }, [textComposer, autoFocusComposer]);
  useEffect(() => {
    if (replyComposer && replies)
      replyInput.current?.focus({ preventScroll: true });
  }, [replyComposer, replies]);
  const session = voice.capture?.id === item.id ? voice.capture.state : null;
  const number = clip?.versions.findIndex((v) => v.id === item.versionId) ?? -1;
  const stamp = timecode(
    clip
      ? feedbackTimelineTime(item, clip)
      : (item.timelineTime ?? item.sourceTime),
  );
  const shotStamp = timecode(
    clip ? feedbackShotTime(item, clip) : (item.shotTime ?? item.sourceTime),
  );
  const receiver = directory.find((member) => member.id === item.assigneeId);
  const receiverName = receiver?.name ?? (item.department || "Unassigned");
  const departmentStyle = feedbackDepartmentStyle(item.department, project);
  const department = departmentStyle.code;
  const posted = new Date(item.created);
  const labels = labelsFor(item);
  const dateCaption =
    posted.toLocaleDateString(undefined, { month: "short", day: "numeric" }) +
    ", " +
    posted.toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
    });

  useEffect(() => {
    if (!menu && !palette && !statusMenu && !details) return;
    const pointer = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) {
        setMenu(false);
        setStatusMenu(false);
      }
      if (
        !(e.target instanceof Element) ||
        !e.target.closest(
          '.rv-feedback-details, [aria-label="Feedback details"]',
        )
      )
        setDetails(false);
      if (!paletteRef.current?.contains(e.target as Node)) setPalette(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenu(false);
        setStatusMenu(false);
        setDetails(false);
        setPalette(false);
      }
    };
    document.addEventListener("pointerdown", pointer);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", pointer);
      document.removeEventListener("keydown", key);
    };
  }, [menu, palette, statusMenu, details]);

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
        if (target) {
          if (clip) Object.assign(target, withFeedbackTimecodes(target, clip));
          transform(target);
        }
      },
      false,
      item.clipId,
      item.id,
    );
  }
  function status(next: "pending" | "done" | "approved" | "complete") {
    if (next === item.status) {
      setMenu(false);
      return;
    }
    if (item.status === "complete" && next !== "pending") return;
    if (item.status === "approved" && next !== "pending" && next !== "complete")
      return;
    if (next === "approved" && !canApproveReview(actor)) return;
    if (next === "complete" && !canCompleteReview(actor)) return;
    if (item.status === "approved" && !canApproveReview(actor)) return;
    if (item.status === "complete" && !canCompleteReview(actor)) return;
    setMenu(false);
    setStatusMenu(false);
    change(
      "Feedback " + feedbackStatusLabel(next).toLowerCase(),
      "Marked feedback on " +
        (clip?.name || "clip") +
        " as " +
        feedbackStatusLabel(next).toLowerCase(),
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
    if (!canManage) return;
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
      if (submitted) {
        setDraftImage();
        setMenu(false);
        setDetails(false);
        textInput.current?.blur();
      }
    } catch {
      notify("The image could not be saved. Submit again to retry.");
    } finally {
      setAttaching(false);
    }
  }
  async function sendReply() {
    const text = reply.trim();
    if (!canReply || !text || sending || draft) return;
    if (backendEnabled) {
      if (request.current?.text !== text)
        request.current = { id: crypto.randomUUID(), text };
      setSending(true);
      try {
        await flush();
        await remote.send(request.current.id, text);
        request.current = null;
        setReply("");
        setReplyComposer(false);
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
        setReplyComposer(false);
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
    const sent = change(
      "Feedback reply",
      `Replied to feedback on ${clip?.name || "clip"}`,
      (entry) => {
        entry.replies ||= [];
        entry.replies.push({
          id: crypto.randomUUID(),
          author: actor.name,
          authorId: actor.id,
          text: reply.trim(),
          createdAt: Date.now(),
        });
      },
    );
    if (sent) {
      setReply("");
      setReplyComposer(false);
    }
  }
  const stateName = feedbackStatusLabel(item.status);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: The card's timestamp button exposes the same jump to keyboard and screen reader users.
    <article
      title={[[item.author,"→",receiver?.name||"Unassigned",item.department,new Date(item.created).toLocaleString()].filter(Boolean).join(" "),...discussion.map(r=>initials(r.author)+" · "+(r.createdAt?new Date(r.createdAt).toLocaleString():""))].join("\n")} id={`review-item-${item.id}`}
      tabIndex={-1}
      data-feedback={draft?undefined:item.id} data-picked={parent.qStudio.picked.has(item.id)||undefined}
      onClickCapture={e=>{
       if(draft||(e.target as Element).closest('button,input,textarea,select,form,audio,a'))return
       const q=parent.qStudio,rows=Array.from(document.querySelectorAll<HTMLElement>('.rv-card[data-feedback]')),ids=rows.map(r=>r.dataset.feedback),a=ids.indexOf(q.rangeStart),b=ids.indexOf(item.id)
       if(!e.metaKey&&!e.ctrlKey)q.picked.clear()
       if(e.shiftKey&&a>=0){e.preventDefault();e.stopPropagation();ids.slice(Math.min(a,b),Math.max(a,b)+1).forEach(id=>q.picked.add(id))}
       else {q.rangeStart=item.id;q.pick(item.id,!q.picked.has(item.id))}
       rows.forEach(r=>r.toggleAttribute('data-picked',q.picked.has(r.dataset.feedback)))
      }}
      onContextMenu={e=>{if(!draft&&!(e.target as Element).closest("input,textarea")){e.preventDefault();parent.qStudio.feedbackMenu(item.id,e.clientX,e.clientY)}}}
      className={`rv-card${selected ? " is-focused" : ""}`}
      aria-label={`${stateName} ${feedbackType(item)} feedback by ${item.author}`}
      onMouseEnter={() => onHover?.(item.id)}
      onMouseLeave={() => onHover?.(null)}
      onFocusCapture={() => onHover?.(item.id)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node))
          onHover?.(null);
      }}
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
                aria-label="Attach image" title="Attach image" disabled={attaching}
                onClick={() => fileInput.current?.click()}
              >
                <ImagePlus size={13} />
                {attaching ? "Saving…" : ""}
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
          <p
            className={
              "rv-feedback-text" + (canPlaceText ? " is-draggable" : "")
            }
            draggable={canPlaceText}
            title={[new Date(item.created).toLocaleString(),...discussion.map(r=>initials(r.author)+" · "+(r.createdAt?new Date(r.createdAt).toLocaleString():"")),canPlaceText?"Drag onto the picture to attach a frame":""].filter(Boolean).join("\n")}
                        onDragStart={(event) => {
              if (item.image || !canManage) {
                event.preventDefault();
                return;
              }
              event.dataTransfer.effectAllowed = "copy";
              event.dataTransfer.setData(
                "application/x-sceneflow-feedback",
                JSON.stringify({ id: item.id }),
              );
              event.dataTransfer.setData("text/plain", item.text);
            }}
          >


            {item.text}
          </p>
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
      {display.previous && clip && item.versionId !== clip.active && (
        <span className="rv-previous-badge">
          Previous{number >= 0 ? ` · V${number + 1}` : ""}
        </span>
      )}
      <div className="rv-card-head">
        <div className="rv-card-person rv-card-from">
          {display.sender && (
            <span
              className="rv-person-circle"
              style={{ backgroundColor: reviewAuthorColor(item.author) }}
              title={item.author}
              aria-label={item.author}
            >
              {initials(item.author)}
            </span>
          )}
          {display.sender && (
            <span className="rv-sender-name">{item.author}</span>
          )}
          {display.date && (
            <time
              className="rv-message-date"
              dateTime={posted.toISOString()}
              title={dateCaption}
            >
              {posted.toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
              })}
            </time>
          )}
        </div>
        <div className="rv-card-actions">
          {display.timecode && (
            <button
              type="button"
              className="rv-card-time"
              onClick={open}
              title={
                "Timeline " +
                stamp +
                " · Shot " +
                shotStamp +
                " · Source " +
                timecode(item.sourceTime)
              }
            >
              <span>TC</span> {stamp}
            </button>
          )}
          {(canManage||item.difficulty)&&<select aria-label="Feedback difficulty" disabled={!canManage} className="sf-level" data-empty={!item.difficulty||undefined} title="Set feedback level" style={{color:(project?.workspaceSettings?.levelColors as string[])?.[(item.difficulty??0)-1]??["#708090","#238448","#8e8809","#c36d0a","#bf2a32"][item.difficulty??0],marginRight:5}} value={item.difficulty??0} onClick={e=>e.stopPropagation()} onChange={e=>{const n=+e.target.value;change("Feedback level","Changed difficulty",f=>{f.difficulty=n||undefined})}}><option value={0}>L</option>{[1,2,3,4].map(n=><option value={n} key={n}>L{n}</option>)}</select>}{!draft && (
            <button
              type="button"
              className="rv-reply-toggle"
              title={canReply ? "Reply" : "View replies"}
              aria-label={canReply ? "Reply to feedback" : "View replies"}
              aria-expanded={replies && (!canReply || replyComposer)}
              onClick={() => {
                if (!canReply) {
                  setReplies(value => !value);
                } else if (replies && replyComposer && !reply.trim()) {
                  setReplyComposer(false);
                  setReplies(false);
                } else {
                  setReplies(true);
                  setReplyComposer(true);
                }
              }}
            >
              <MessageSquare size={12} />
              <span className="rv-reply-label">{canReply ? "Reply" : "Replies"}</span>
              {discussion.length > 0 && " (" + discussion.length + ")"}
            </button>
          )}
          <div className="rv-labels" ref={paletteRef}>
            {!draft && (
              <button
                type="button"
                className="rv-add-label"
                title="Manage color labels"
                aria-label="Manage color labels"
                disabled={!canManage}
                aria-expanded={palette}
                onClick={() => setPalette(!palette)}
              >
                <DesignIcon name="imgFiRrPlus" size={9} />
              </button>
            )}

            {!draft &&
              labels.map((name) => {
                const color = feedbackColors.find((c) => c.name === name);
                return (
                  color && (
                    <button
                      type="button"
                      key={name}
                      className="rv-color-label"
                      disabled={!canManage}
                      style={{ backgroundColor: color.hex }}
                      aria-label={`Remove ${name.toLowerCase()} label`}
                      title={`Remove ${name.toLowerCase()} label`}
                      onClick={() => toggleLabel(name)}
                    />
                  )
                );
              })}
            {palette && (
              <fieldset
                className="rv-menu rv-palette"
                aria-label="Color labels"
              >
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
        {display.recipient && (
          <div className="rv-card-person rv-card-to">
            <span className="rv-person-label">To</span>
            {(!item.department || item.assigneeId) && (
              <button
                type="button"
                className="rv-person-circle rv-receiver"
                style={{ backgroundColor:receiver?reviewAuthorColor(receiverName):"transparent",border:receiver?undefined:"1px solid #9ba8b6" }}
                title={"Assigned to: " + receiverName}
                aria-label={"Assign feedback. Currently " + receiverName}
                aria-expanded={assignment}
                disabled={!canManage}
                onClick={() => setAssignment(!assignment)}
              >
                {receiver?initials(receiverName):""}
              </button>
            )}
            {item.department&&<button
              type="button"
              className="rv-department"
              style={{
                backgroundColor: departmentStyle.color,
                color: departmentTextColor(departmentStyle.color),
              }}
              title={item.department || "Assign department"}
              aria-label={"Department: " + (item.department || "General")}
              disabled={!canManage}
              aria-expanded={assignment}
              onClick={() => setAssignment(!assignment)}
            >
              {department}
            </button>}
          </div>
        )}
        <div className="rv-card-menu" ref={menuRef}>
        {canManage&&!draft&&<button className="rv-icon rv-hover-tool desk-remove" aria-label="Delete feedback" title="Delete feedback" type="button" onClick={remove}><Trash2 size={14}/></button>}
          <button
            type="button"
            className="rv-icon rv-hover-tool"
            aria-label="Feedback details"
            aria-expanded={details || informationVisible}
            onClick={() => setDetails(!details)}
            title="Feedback details"
          >
            <Info size={15} />
          </button>
          <button
            type="button"
            className="rv-icon rv-hover-tool"
            aria-label="Feedback options"
            disabled={!canManage}
            aria-expanded={menu}
            onClick={() => {
              setMenu(!menu);
              setStatusMenu(false);
            }}
            title="Feedback options"
          >
            <Ellipsis size={17} />
          </button>
          {draft ? (
            <span className="rv-draft-status">Draft</span>
          ) : (
            <button
              type="button"
              className={"rv-status is-" + item.status}
              disabled={process.env.KHP_AUTH && !parent.qStudio.canComment}
              aria-label={stateName + ". Change feedback status"}
              title={stateName}
              aria-expanded={statusMenu}
              onClick={() => {
                setStatusMenu(!statusMenu);
                setMenu(false);
              }}
            >
              <FeedbackStatusIcon status={item.status} size={25} />
              {item.reverted&&item.status==="pending"&&<span className="sf-return-dot" title="Returned for changes"/>}
            </button>
          )}
          {statusMenu && !draft && (
            <div className="rv-menu rv-state-menu">
              {
                <div className="rv-status-choices" aria-label="Feedback status">
                  {(["pending", "done", "approved", "complete"] as const).map(
                    (value) => (
                      <button
                        key={value}
                        type="button"
                        className={"is-" + value}
                        aria-pressed={item.status === value}
                        disabled={
                          (item.status === "complete" &&
                            value !== "pending" &&
                            value !== "complete") ||
                          (item.status === "approved" &&
                            !["pending", "approved", "complete"].includes(
                              value,
                            )) ||
                          (value === "approved" && !canApproveReview(actor)) ||
                          (value === "complete" && !canCompleteReview(actor)) ||
                          (item.status === "approved" &&
                            !canApproveReview(actor)) ||
                          (item.status === "complete" &&
                            !canCompleteReview(actor))
                        }
                        onClick={() => status(value)}
                      >
                        <FeedbackStatusIcon status={value} />
                        <span>{feedbackStatusLabel(value)}</span>
                      </button>
                    ),
                  )}
                </div>
              }
            </div>
          )}
          {menu && canManage && (
            <div className="rv-menu">
              {canManage && (!draft || allowFeedback) && (
                <button
                  type="button"
                  onClick={() => {
                    setMenu(false);
                    if (draft) open();
                    else setEditing(true);
                  }}
                >
                  <Pencil />
                  Edit feedback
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
      </div>
      {assignment && (
        <FeedbackAssignmentPicker
          value={{ assigneeId: item.assigneeId, department: item.department }}
          directory={directory}
          project={project}
          close={() => setAssignment(false)}
          change={(value) =>
            change(
              "Feedback assigned",
              "Updated feedback assignment",
              (entry) => {
                entry.assigneeId = value.assigneeId;
                entry.department = value.department;
              },
            )
          }
        />
      )}
      {(details || informationVisible) && (
        <div className="rv-feedback-details">
          <dl>
            <div>
              <dt>Shot</dt>
              <dd>
                {clip?.name ?? "Removed clip"}
                {number >= 0 ? ` · V${number + 1}` : " · Gap"}
              </dd>
            </div>
            <div>
              <dt>TC</dt>
              <dd>{stamp}</dd>
            </div>
            <div>
              <dt>Shot time</dt>
              <dd>{shotStamp}</dd>
            </div>
            <div>
              <dt>Source</dt>
              <dd>{timecode(item.sourceTime)}</dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>{dateCaption}</dd>
            </div>
            <div>
              <dt>Sender</dt>
              <dd>{item.author}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>{stateName}</dd>
            </div>
            <div>
              <dt>Version</dt>
              <dd>
                {number >= 0
                  ? `V${number + 1}${clip && item.versionId !== clip.active ? " · Previous" : ""}`
                  : "Gap"}
              </dd>
            </div>
            {(item.revertCount ?? 0) > 0 && (
              <div>
                <dt>Returned</dt>
                <dd>{item.revertCount} times</dd>
              </div>
            )}
          </dl>
          <label>
            Assigned to
            <select
              aria-label="Assign feedback"
              value={item.assigneeId ?? ""}
              disabled={!canManage}
              onChange={(event) =>
                change(
                  "Feedback assigned",
                  "Updated feedback assignment",
                  (entry) => {
                    entry.assigneeId = event.target.value || undefined;
                  },
                )
              }
            >
              <option value="">
                {item.department ? "Department only" : "Unassigned"}
              </option>
              {directory.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Department
            <input
              aria-label="Feedback department"
              placeholder="e.g. Animation"
              maxLength={36}
              value={item.department ?? ""}
              disabled={!canManage}
              onChange={(event) =>
                change(
                  "Feedback department changed",
                  "Updated feedback department",
                  (entry) => {
                    entry.department = event.target.value;
                  },
                )
              }
            />
          </label>
          {item.timelineTime !== undefined && (
            <small>
              Captured at timeline {timecode(item.timelineTime)} · shot{" "}
              {timecode(item.shotTime ?? 0)}
            </small>
          )}
        </div>
      )}
      {replies && !draft && (
        <div className="rv-replies">
          {backendEnabled && remote.hasMore && (
            <button type="button" onClick={remote.older}>
              Earlier replies
            </button>
          )}
          {discussion.map((entry) => (
            <p key={entry.key}>
              <strong title={entry.author}>{initials(entry.author)}</strong> {entry.createdAt>0&&<time style={{fontSize:10,color:"#526776"}}>{new Date(entry.createdAt).toLocaleString()}</time>}
              {process.env.KHP_AUTH ? <span> {entry.text}</span> : entry.text}
              {remote.items
                .find((r) => r.id === entry.key)
                ?.attachments?.map((file) => (
                  <a key={file.id} href={file.downloadUrl}>
                    {file.fileName}
                  </a>
                ))}
            </p>
          ))}
          {(replyComposer || !canReply) && !backendEnabled && !sectionId && (
            <small role="status">{(window.parent as any).qStudio?.feedbackAudience?.(item)}</small>
          )}
          {canReply && replyComposer && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendReply();
              }}
            >
              <input
                ref={replyInput}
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
                <Send size={15} />
              </button>
              <button
                type="button"
                className="rv-icon"
                aria-label="Close reply box"
                title="Close reply box"
                disabled={sending}
                onClick={() => setReplyComposer(false)}
              >
                <X size={14} />
              </button>
            </form>
          )}
        </div>
      )}
    </article>
  );
}

export { feedbackStatusLabel } from "../project/workflow";

export function FeedbackStatusIcon({
  status,
  size = 19,
}: {
  status: Feedback["status"];
  size?: number;
}) {
  if (status === "complete")
    return (
      <Star
        size={size}
        fill="currentColor"
        strokeWidth={2.6}
        aria-hidden="true"
      />
    );
  if (status === "approved")
    return (
      <ThumbsUp
        size={size}
        fill="currentColor"
        strokeWidth={2.6}
        aria-hidden="true"
      />
    );
  if (status === "done")
    return <Check size={size} strokeWidth={3.5} aria-hidden="true" />;
  return (
    <Circle size={size - 1} fill="none" strokeWidth={2.5} aria-hidden="true" />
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
