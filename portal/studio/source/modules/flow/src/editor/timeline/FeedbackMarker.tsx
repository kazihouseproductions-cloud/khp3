import {markerFields} from "./MarkerFields"
import { Check, Circle, MessageSquare, Star, ThumbsUp, X } from "lucide-react";
import {
  type CSSProperties,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  type Clip,
  type Feedback,
  type Project,
  type ReviewStatus,
  timecode,
} from "../project/types";
import {
  feedbackStatusLabel,
  feedbackTimelineTime,
  personColor,
  personInitials,
} from "../project/workflow";
import { useMediaUrl } from "../review/reviewCommon";
import {
  feedbackDepartmentStyle,
  departmentTextColor,
} from "../review/feedbackDepartments";
import {
  feedbackPeople,
  type FeedbackMarkerMode,
  type TimelinePerson,
} from "./timelinePresentation";
import "./timelineReview.css";

const statusColor = (status: Feedback["status"]) =>
  ({
    draft: "#7e8998",
    pending: "#d58a25",
    done: "#3980c8",
    approved: "#aa88ed",
    complete: "#68b985",
  })[status];
function StatusMark({
  status,
  ongoing = false,
}: {
  status: Feedback["status"];
  ongoing?: boolean;
}) {
  if (status === "done") return <Check size={17} strokeWidth={3.5} />;
  if (status === "approved") return <ThumbsUp size={17} strokeWidth={2.6} />;
  if (status === "complete")
    return <Star size={17} fill="currentColor" strokeWidth={1.5} />;
  return ongoing ? <Circle size={17} fill="none" strokeWidth={2.5} /> : null;
}
function FeedbackContents({
  item,
  open,
}: {
  item: Feedback;
  open: () => void;
}) {
  const audio = useMediaUrl(item.audio);
  return (
    <>
      <button type="button" className="sft-feedback-card-open" onClick={open}>
        <p>
          {item.text ||
            (item.kind === "voice"
              ? "Voice feedback"
              : item.kind === "drawing"
                ? "Drawing feedback"
                : "Feedback")}
        </p>
      </button>
      {audio && (
        <audio
          controls
          preload="metadata"
          src={audio}
          aria-label="Voice feedback"
        />
      )}
    </>
  );
}

export default function FeedbackMarker({
  pins,
  clips,
  project,
  mode = "author",
  x,
  directory,
  expanded,
  highlighted,
  toggle,
  onStatus,
  canApprove,
  canComplete,
  open,
}: {
  pins: Feedback[];
  clips: Clip[];
  project?: Project;
  mode?: FeedbackMarkerMode;
  x: number;
  width: number;
  labels: boolean;
  highlighted?: boolean;
  directory?: readonly TimelinePerson[];
  visibleStart: number;
  visibleEnd: number;
  expanded: boolean;
  toggle: () => void;
  open: (feedback: Feedback) => void;
  onStatus?: (id: string, status: ReviewStatus) => void;
  canApprove?: boolean;
  canComplete?: boolean;
}) {
  const popup = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLButtonElement>(null);
  const delay = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hover, setHover] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  function stopHold() {
    if (hold.current) clearTimeout(hold.current);
  }
  useEffect(() => () => stopHold(), []);
  const first = pins[0];
  const people = feedbackPeople(first, clips, directory);
  const department = feedbackDepartmentStyle(first.department, project);
  const title =
    pins.length > 1
      ? `${pins.length} feedback items`
      : `${people.sender} · ${department.name} · ${feedbackStatusLabel(first.status)} · ${first.text || first.kind}`;
  const showing = expanded || hover;
  function cancelDelay() {
    if (delay.current) clearTimeout(delay.current);
  }
  function enter() {
    cancelDelay();
    setHover(true);
  }
  function leave() {
    cancelDelay();
    delay.current = setTimeout(() => setHover(false), 160);
  }
  useEffect(() => () => cancelDelay(), []);
  useLayoutEffect(() => {
    if (!showing) return;
    const locate = () => {
      const rect = anchor.current?.getBoundingClientRect();
      if (!rect) return;
      const w = popup.current?.offsetWidth ?? 180,
        h = popup.current?.offsetHeight ?? 60;
      const x = rect.left + rect.width / 2 - w / 2;
      const y = rect.top - h - 12 > 4 ? rect.top - h - 12 : rect.bottom + 12;
      setPosition({
        left: Math.max(6, Math.min(x, window.innerWidth - w - 6)),
        top: Math.max(6, Math.min(y, window.innerHeight - h - 6)),
      });
    };
    locate();
    window.addEventListener("resize", locate);
    window.addEventListener("scroll", locate, true);
    return () => {
      window.removeEventListener("resize", locate);
      window.removeEventListener("scroll", locate, true);
    };
  }, [showing, pins.length]);
  useEffect(() => {
    if (!expanded) return;
    const dismiss = (e: PointerEvent) => {
      if (
        !anchor.current?.contains(e.target as Node) &&
        !popup.current?.contains(e.target as Node)
      ) {
        setHover(false);
        toggle();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [expanded, toggle]);
  const fields=markerFields(mode)
  const sender = (
    <b
      className="sft-marker-author"
      aria-label={people.sender}
      style={{ background: personColor(first.authorId || people.sender) }}
    >
      {personInitials(people.sender)}
    </b>
  );
  const recipient = first.assigneeId ? (
    <b
      className="sft-marker-author"
      aria-label={people.recipient}
      style={{ background: personColor(first.assigneeId) }}
    >
      {personInitials(people.recipient)}
    </b>
  ) : (
    <b
      className="sft-marker-author is-department"
      aria-label={department.name}
      style={{
        background: department.color,
        color: departmentTextColor(department.color),
      }}
    >
      {department.code}
    </b>
  );
  const dept = (
    <b
      className="sft-marker-author is-department"
      aria-label={department.name}
      style={{
        background: department.color,
        color: departmentTextColor(department.color),
      }}
    >
      {department.code}
    </b>
  );
  const status = (
    <span
      className="sft-marker-state"
      aria-label={feedbackStatusLabel(first.status)}
    >
      <StatusMark
        status={first.status}
        ongoing={mode === "status" || mode === "all"}
      />
    </span>
  );
  return (
    <>
      <button
        ref={anchor}
        data-linked={highlighted || undefined}
        className="sft-feedback-marker sft-feedback-avatar"
        type="button"
        data-symbol-mode={mode}
        style={
          {
            left: x,
            "--feedback-color": statusColor(first.status),
            "--department-color": department.color,
          } as CSSProperties
        }
        aria-label={title}
        aria-expanded={showing}
        onPointerEnter={enter}
        onPointerLeave={() => {
          stopHold();
          leave();
        }}
        onFocus={enter}
        onBlur={leave}
        onPointerDown={(e) => {
          e.stopPropagation();
          held.current = false;
          stopHold();
          hold.current = setTimeout(() => {
            held.current = true;
            if (!expanded) toggle();
          }, 450);
        }}
        onPointerUp={stopHold}
        onPointerCancel={stopHold}
        onContextMenu={(e) => {
          e.preventDefault();
          stopHold();
          if (!expanded && !held.current) toggle();
        }}
        onClick={(e) => {
          e.stopPropagation();
          cancelDelay();
          if (held.current) {
            held.current = false;
            return;
          }
          setHover(false);
          open(first);
        }}
      >
        {mode === "all" ? (
          <>
            {fields.includes("author")&&sender}
            {fields.includes("recipient")&&first.assigneeId&&recipient}
            {fields.includes("department")&&dept}
            {fields.includes("status")&&status}
          </>
        ) : (
          <>
            {mode === "author"
              ? sender
              : mode === "recipient"
                ? recipient
                : mode === "department"
                  ? dept
                  : null}
            {status}
          </>
        )}
        {pins.length > 1 && <em>{pins.length}</em>}
        <i className="sft-marker-time-line" />
      </button>
      {showing &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="sft-feedback-card sft-feedback-hover-card"
            ref={popup}
            style={position}
            role={expanded ? "dialog" : "tooltip"}
            aria-label="Timeline feedback"
            onPointerEnter={enter}
            onPointerLeave={leave}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation();
                setHover(false);
                if (expanded) toggle();
              }
            }}
          >
            {pins.map((item) => (
              <article key={item.id}>
                <small
                  style={{
                    display: "block",
                    color: "inherit",
                    opacity: 0.8,
                    padding: "3px 7px",
                  }}
                >
                  {personInitials(item.author)} ·{" "}
                  {new Date(item.created).toLocaleString()}
                  {item.replies?.map((r, i) => (
                    <span style={{ display: "block" }} key={i}>
                      {personInitials(r.author)} ·{" "}
                      {r.createdAt
                        ? new Date(r.createdAt).toLocaleString()
                        : ""}
                    </span>
                  ))}
                </small>
                <FeedbackContents
                  item={item}
                  open={() => {
                    setHover(false);
                    open(item);
                  }}
                />
                {expanded &&
                  canApprove &&
                  (item.status === "done" ||
                    (canComplete && item.status === "approved")) && (
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      {(["pending", "done", "approved", "complete"] as const)
                        .filter((v) =>
                          item.status === "approved"
                            ? v === "complete"
                            : v === "pending" || v === "approved",
                        )
                        .map((v) => (
                          <button
                            type="button"
                            key={v}
                            style={{
                              padding: "5px 7px",
                              borderRadius: 5,
                              color: "#152236",
                              background:
                                v === item.status ? statusColor(v) : "#e5edf5",
                            }}
                            onClick={() => {
                              onStatus?.(item.id, v);
                              toggle();
                              setHover(false);
                            }}
                          >
                            {v === "pending"
                              ? "Return"
                              : v === "approved"
                                ? "Approve"
                                : "Complete"}
                          </button>
                        ))}
                    </div>
                  )}
              </article>
            ))}
            {expanded && (
              <button
                type="button"
                onClick={() => {
                  toggle();
                  setHover(false);
                }}
              >
                Close
              </button>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
