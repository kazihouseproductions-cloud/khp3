import { useEffect, useState, type CSSProperties } from "react";
import { Eye, Pencil, Trash2 } from "lucide-react";
import {
  timecode,
  type Clip,
  type Feedback,
  type Project,
} from "../project/types";
import {
  feedbackStatusLabel,
  feedbackTimelineTime,
  personColor,
  personInitials,
} from "../project/workflow";
import { ReviewSymbol } from "../workspace/StudioControls";
import type { FeedbackDetailField } from "../workspace/studioState";
import { feedbackAtMoment } from "./feedbackTiming";
export { feedbackAtMoment } from "./feedbackTiming";

function MomentCard({
  item,
  clip,
  previous,
  leaving,
  open,
  fields,
  remove,
  decision,
}: {
  item: Feedback;
  clip?: Clip;
  previous: boolean;
  leaving: boolean;
  open: () => void;
  fields: FeedbackDetailField[];
  remove?: () => void;
  decision?: (id: string, status: "approved" | "pending") => void;
}) {
  const shows = (field: FeedbackDetailField) => fields.includes(field);
  const version =
    clip?.versions.findIndex((version) => version.id === item.versionId) ?? -1;
  const date = new Date(item.created).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
  return (
    <article
      className={
        "sf-moment-card" +
        (previous ? " is-previous" : "") +
        (leaving ? " is-leaving" : " is-entering")
      }
      title={[
        item.author + " · " + new Date(item.created).toLocaleString(),
        ...(item.replies ?? []).map(
          (r) =>
            personInitials(r.author) +
            " · " +
            (r.createdAt ? new Date(r.createdAt).toLocaleString() : ""),
        ),
      ].join("\n")}
      aria-hidden={leaving || undefined}
      style={
        {
          "--author-color": personColor(item.authorId || item.author),
        } as CSSProperties
      }
    >
      {remove && !leaving && (
        <button
          type="button"
          className="sf-remove-note"
          title="Delete feedback"
          aria-label="Delete feedback"
          onClick={(e) => {
            e.stopPropagation();
            remove();
          }}
        >
          <Trash2 size={14} />
        </button>
      )}
      <button
        type="button"
        className="sf-moment-message"
        onClick={open}
        tabIndex={leaving ? -1 : undefined}
      >
        {item.text || (item.audio ? "Voice note" : "Drawing")}
      </button>
      {decision && item.status === "done" && (
        <div className="sf-note-actions">
          <button type="button" onClick={() => decision(item.id, "pending")}>
            ↩ Return
          </button>
          <button type="button" onClick={() => decision(item.id, "approved")}>
            ✓ Approve
          </button>
        </div>
      )}
      <footer className="sf-moment-meta">
        {shows("author") && (
          <span className="sf-moment-author" title={item.author}>
            <i className="sf-person-badge">{personInitials(item.author)}</i>
            {item.author}
          </span>
        )}
        {shows("date") && (
          <time dateTime={new Date(item.created).toISOString()}>{date}</time>
        )}
        {shows("timecode") && (
          <time title="Current movie timecode">
            TC{" "}
            {timecode(
              clip
                ? feedbackTimelineTime(item, clip)
                : (item.timelineTime ?? 0),
            )}
          </time>
        )}
        {shows("recipient") && item.department && (
          <span className="sf-moment-department" title={item.department}>
            {item.department.slice(0, 3).toUpperCase()}
          </span>
        )}
        {shows("status") && <ReviewSymbol status={item.status} size={16} />}
        {shows("previous") && previous && <small>Previous</small>}
        {shows("version") && (
          <small>{version >= 0 ? "V" + (version + 1) : "Gap"}</small>
        )}
        <details className="sf-moment-details">
          <summary title="Feedback details" aria-label="Feedback details">
            <Eye size={14} />
          </summary>
          <div>
            <strong>{item.author}</strong>
            <span>{new Date(item.created).toLocaleString()}</span>
            <span>
              {feedbackStatusLabel(
                item.status === "draft" ? "pending" : item.status,
              )}
              {item.department ? " · " + item.department : ""}
            </span>
            <span>
              {previous ? "Previous · " : ""}
              {version >= 0 ? "Version " + (version + 1) : "Gap shot"}
            </span>
            <span>
              TC{" "}
              {timecode(
                clip
                  ? feedbackTimelineTime(item, clip)
                  : (item.timelineTime ?? 0),
              )}{" "}
              · Shot {timecode(item.shotTime ?? 0)}
            </span>
            {!!item.revertCount && (
              <span>
                Returned {item.revertCount}{" "}
                {item.revertCount === 1 ? "time" : "times"}
              </span>
            )}
            <button type="button" onClick={open}>
              <Pencil size={13} /> Open feedback
            </button>
          </div>
        </details>
      </footer>
    </article>
  );
}

type VisibleFeedback = { item: Feedback; leaving: boolean };
export default function FeedbackPresentation({
  project,
  clip,
  time,
  showPrevious,
  hovered,
  position,
  open,
  windowSeconds,
  mayRemove,
  removeNote,
  decision,
  selected,
  alignment = "left",
  detailFields = ["author", "date", "timecode"],
}: {
  project: Project;
  clip?: Clip;
  time: number;
  showPrevious: boolean;
  hovered?: string | null;
  position: "overlay" | "below";
  open: (id: string) => void;
  windowSeconds?: number;
  mayRemove?: (item: Feedback) => boolean;
  removeNote?: (note: Feedback) => void;
  decision?: (id: string, status: "approved" | "pending") => void;
  selected?: string | null;
  alignment?: "left" | "center" | "right";
  detailFields?: FeedbackDetailField[];
}) {
  const items = feedbackAtMoment(
    project,
    clip,
    time,
    showPrevious,
    hovered,
    windowSeconds,
  ).slice(0, position === "overlay" ? 1 : 3);
  const signature = items.map((item) => item.id).join("|");
  const [visible, setVisible] = useState<VisibleFeedback[]>(() =>
    items.map((item) => ({ item, leaving: false })),
  );
  useEffect(() => {
    const active = new Set(items.map((item) => item.id));
    setVisible((previous) => [
      ...items.map((item) => ({ item, leaving: false })),
      ...previous
        .filter((entry) => !entry.leaving && position !== "overlay")
        .filter((entry) => !active.has(entry.item.id))
        .map((entry) => ({ ...entry, leaving: true })),
    ]);
    const timer = window.setTimeout(
      () =>
        setVisible((previous) =>
          previous.filter((entry) => active.has(entry.item.id)),
        ),
      240,
    );
    return () => window.clearTimeout(timer);
  }, [signature]);
  const current = new Map(project.feedback.map((item) => [item.id, item]));
  return (
    <div
      className={
        "sf-feedback-presentation is-" +
        position +
        " align-" +
        alignment +
        (visible.length ? " has-feedback" : "")
      }
      aria-live="polite"
    >
      {visible.map(({ item: saved, leaving }) => {
        const item = current.get(saved.id) ?? saved;
        const itemClip =
          project.clips.find((candidate) => candidate.id === item.clipId) ??
          clip;
        return (
          <MomentCard
            key={item.id}
            item={item}
            clip={itemClip}
            previous={!!itemClip?.active && item.versionId !== itemClip.active}
            leaving={leaving}
            open={() => open(item.id)}
            remove={
              removeNote && mayRemove?.(item)
                ? () => removeNote(item)
                : undefined
            }
            decision={selected === item.id ? decision : undefined}
            fields={detailFields}
          />
        );
      })}
    </div>
  );
}
