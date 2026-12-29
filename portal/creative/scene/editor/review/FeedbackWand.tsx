import {
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { frameCapture } from "../media/frameCapture";
import { listWandTags, saveWandTag } from "../project/storage";
import type { Clip } from "../project/types";
import type { TaggedFrame } from "./frameAnnotations";
import "./feedbackWand.css";

const builtInTags = [
  "Center",
  "Unbalanced",
  "Rule of Third",
  "Tangent",
  "Cleaner BG",
  "Color Contrast",
  "Obscured",
  "Gesture",
  "Squash",
  "Anticipation",
  "Follow Through",
  "Shadow",
];
type Point = { x: number; y: number };
export default function FeedbackWand({
  ownerId,
  clip,
  videoRef,
  post,
  notify,
}: {
  ownerId: string;
  clip?: Clip;
  videoRef: RefObject<HTMLVideoElement | null>;
  post: (stamp: TaggedFrame) => void;
  notify: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [customTags, setCustomTags] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [tagError, setTagError] = useState("");
  const tags = [...customTags, ...builtInTags];
  const [chosen, choose] = useState("");
  const [ghost, setGhost] = useState<Point | null>(null);
  const drag = useRef<{ id: number; start: Point; moved: boolean } | null>(
    null,
  );
  const surface = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const placement = useRef<HTMLButtonElement>(null);
  const menu = useId();
  const close = useCallback(() => {
    drag.current = null;
    setOpen(false);
    setName("");
    setTagError("");
    setGhost(null);
    choose("");
  }, []);
  useEffect(() => {
    if (!open) return;
    let active = true;
    listWandTags(ownerId)
      .then((labels) => {
        if (active) setCustomTags(labels);
      })
      .catch(() => {
        if (active)
          setTagError("Could not load saved tags. Reopen the wand to retry.");
      });
    return () => {
      active = false;
    };
  }, [open, ownerId]);
  async function addTag(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    const label = name.normalize("NFKC").trim().replace(/\s+/g, " ");
    if (!label || label.length > 48) {
      setTagError("Enter a tag name of 1 to 48 characters.");
      return;
    }
    if (tags.some((tag) => tag.toLowerCase() === label.toLowerCase())) {
      setTagError("That tag already exists.");
      return;
    }
    setSaving(true);
    try {
      await saveWandTag(ownerId, label);
      setCustomTags((previous) => [
        label,
        ...previous.filter((tag) => tag !== label),
      ]);
      setName("");
      setTagError("");
      notify(`Saved tag: ${label}`);
    } catch (error) {
      setTagError(
        error instanceof Error
          ? error.message
          : "Could not save the tag. Try again.",
      );
    } finally {
      setSaving(false);
    }
  }
  useEffect(() => {
    if (!open) return;
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        close();
        trigger.current?.focus();
      }
    }
    function outside(e: PointerEvent) {
      if (e.target instanceof Node && !surface.current?.contains(e.target))
        close();
    }
    window.addEventListener("keydown", key);
    window.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointerdown", outside);
    };
  }, [open, close]);
  useEffect(() => {
    if (chosen && !ghost && !drag.current) placement.current?.focus();
  }, [chosen, ghost]);

  function place(tag: string, point?: Point) {
    const host = surface.current,
      video = videoRef.current;
    if (!host || !video || !clip) return;
    const view = host.getBoundingClientRect(),
      box = video.getBoundingClientRect();
    if (video.seeking || video.readyState < 2 || !video.videoWidth) {
      notify("Wait for the video frame to load.");
      return;
    }
    const fit = Math.min(
      box.width / video.videoWidth,
      box.height / video.videoHeight,
    );
    const width = video.videoWidth * fit,
      height = video.videoHeight * fit;
    const x0 = box.left + (box.width - width) / 2,
      y0 = box.top + (box.height - height) / 2;
    const { x, y } = point ?? { x: x0 + width / 2, y: y0 + height / 2 };
    if (
      !fit ||
      x < Math.max(x0, view.left) ||
      x > Math.min(x0 + width, view.right) ||
      y < Math.max(y0, view.top) ||
      y > Math.min(y0 + height, view.bottom)
    )
      return;
    try {
      const frameTag = {
        label: tag,
        x: (x - x0) / width,
        y: (y - y0) / height,
        sourcePixelsPerUnit: view.width / host.offsetWidth / fit,
      };
      const canvas = frameCapture(video);
      post({ clip, frameTag, canvas, sourceTime: video.currentTime });
      close();
      trigger.current?.focus();
    } catch {
      notify("Could not capture the tagged frame.");
    }
  }
  return (
    <div className="sf-wand-surface" ref={surface}>
      {chosen && !ghost && (
        <button
          type="button"
          ref={placement}
          className="sf-tag-placement"
          aria-label={`Place ${chosen} on the frame (Enter for center)`}
          onClick={(e) =>
            place(chosen, e.detail ? { x: e.clientX, y: e.clientY } : undefined)
          }
        />
      )}
      <div className="sf-wand-menu" data-dragging={!!ghost || undefined}>
        <div className="sf-wand-header">
          {open && (
            <form className="sf-wand-create" onSubmit={addTag}>
              <input
                type="text"
                aria-label="New tag name"
                placeholder="New tag name"
                maxLength={48}
                value={name}
                disabled={saving}
                onChange={(e) => {
                  setName(e.target.value);
                  setTagError("");
                }}
              />
              <button type="submit" disabled={saving || !name.trim()}>
                Add tag
              </button>
            </form>
          )}
          <button
            type="button"
            ref={trigger}
            className="sf-wand-trigger"
            aria-label="Feedback tags"
            title="Feedback tags"
            aria-expanded={open}
            aria-controls={menu}
            onClick={() => (open ? close() : setOpen(true))}
          >
            {/* biome-ignore lint/performance/noImgElement: The Figma icon is a local SVG. */}
            <img src="/design/feedback-wand.svg" alt="" />
          </button>
        </div>
        {open && tagError && (
          <span className="sf-wand-error" role="alert">
            {tagError}
          </span>
        )}
        {open && (
          <div className="sf-wand-tags" id={menu}>
            {tags.map((tag) => (
              <button
                type="button"
                key={tag}
                className="sf-feedback-tag"
                disabled={!clip}
                aria-pressed={chosen === tag}
                onClick={(e) => {
                  if (!e.detail) choose(tag);
                }}
                onPointerDown={(e) => {
                  if (e.button !== 0 || !e.isPrimary) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = {
                    id: e.pointerId,
                    start: { x: e.clientX, y: e.clientY },
                    moved: false,
                  };
                }}
                onPointerMove={(e) => {
                  const gesture = drag.current,
                    host = surface.current;
                  if (!gesture || gesture.id !== e.pointerId || !host) return;
                  if (
                    !gesture.moved &&
                    Math.hypot(
                      e.clientX - gesture.start.x,
                      e.clientY - gesture.start.y,
                    ) < 4
                  )
                    return;
                  gesture.moved = true;
                  const box = host.getBoundingClientRect();
                  choose(tag);
                  setGhost({
                    x: ((e.clientX - box.left) * 100) / box.width,
                    y: ((e.clientY - box.top) * 100) / box.height,
                  });
                }}
                onPointerUp={(e) => {
                  if (drag.current?.id !== e.pointerId) return;
                  const moved = drag.current.moved;
                  drag.current = null;
                  setGhost(null);
                  choose(moved ? "" : tag);
                  if (moved) place(tag, { x: e.clientX, y: e.clientY });
                }}
                onLostPointerCapture={() => {
                  if (drag.current) {
                    drag.current = null;
                    setGhost(null);
                    choose("");
                  }
                }}
              >
                {tag}
              </button>
            ))}
          </div>
        )}
      </div>
      {ghost && (
        <span
          className="sf-feedback-tag sf-tag-ghost"
          aria-hidden="true"
          style={{ left: `${ghost.x}%`, top: `${ghost.y}%` }}
        >
          {chosen}
        </span>
      )}
    </div>
  );
}
