import {
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Tag,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Settings2,
  User,
  Shrink as ZoomIn,
  Expand as ZoomOut,
} from "lucide-react";
import {
  assignedTagShortcut,
  isTagShortcutTarget,
  shortcutFromKey,
  tagGesture,
  updateTagShortcut,
  orderedTags,
  moveTag,
  directionNote,
  type DirectionNote,
  type TagShortcuts,
} from "./tagShortcuts";
import {
  frameCanvasSize,
  frameCapture,
  frameSourcePoint,
  clipForFrameCapture,
} from "../media/frameCapture";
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
  time,
  videoRef,
  post,
  onTextTag,
  notify,
}: {
  ownerId: string;
  clip?: Clip;
  time?: number;
  videoRef: RefObject<HTMLVideoElement | null>;
  post: (stamp: TaggedFrame) => void;
  onTextTag?: (label: string) => void;
  notify: (message: string) => void;
}) {
  const [display, setDisplay] = useState("hover");
  const [open, setOpen] = useState(false),
    [spread, setSpread] = useState(true),
    [hotkeys, setHotkeys] = useState(true);
  const [customTags, setCustomTags] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [tagError, setTagError] = useState("");
  const [shortcuts, setShortcuts] = useState<TagShortcuts>({});
  const [editShortcuts, setEditShortcuts] = useState(false);
  const [tagOrder, setTagOrder] = useState<string[]>([]);
  const [reordering, setReordering] = useState<string | null>(null);
  const [subject, setSubject] = useState<"camera" | "character">("camera");
  const [withAmount, setWithAmount] = useState(false);
  const [amount, setAmount] = useState(10);
  const [directionsOpen, setDirectionsOpen] = useState(false);
  const [aliases, setAliases] = useState<Record<string, string>>({});
  const tags = orderedTags(
    [
      ...new Set(
        [...customTags, ...builtInTags]
          .map((t) => aliases[t] ?? t)
          .filter(Boolean),
      ),
    ],
    tagOrder,
  );
  function renameTag(tag: string, remove = false) {
    const next = remove ? "" : window.prompt("Rename tag", tag)?.trim();
    if (next === undefined || next === tag || (!remove && !next)) return;
    if (remove && !window.confirm("Remove " + tag + " from your tags?")) return;
    if (
      next.length > 48 ||
      tags.some((t) => t.toLowerCase() === next.toLowerCase())
    ) {
      setTagError("Use a unique tag up to 48 characters.");
      return;
    }
    const original =
      [...customTags, ...builtInTags].find((t) => (aliases[t] ?? t) === tag) ??
      tag;
    const a = { ...aliases, [original]: next },
      keys = { ...shortcuts },
      order = tags.map((t) => (t === tag ? next : t)).filter(Boolean);
    if (next && keys[tag]) keys[next] = keys[tag];
    delete keys[tag];
    try {
      for (const [field, value] of [
        ["aliases", a],
        ["shortcuts", keys],
        ["order", order],
      ])
        localStorage.setItem(
          "sceneflow.tag-" + field + "." + ownerId,
          JSON.stringify(value),
        );
      setAliases(a);
      setShortcuts(keys);
      setTagOrder(order);
      setTagError("");
    } catch {
      setTagError("Unable to save tag settings.");
    }
  }
  const [chosen, choose] = useState("");
  const [ghost, setGhost] = useState<Point | null>(null);
  const drag = useRef<{ id: number; start: Point; moved: boolean } | null>(
    null,
  );
  const surface = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useId();
  useEffect(() => {
    const el = surface.current?.closest(".sf-studio");
    if (!el) return;
    function sync() {
      const mode =
        el?.getAttribute("data-mode") === "review" ? "always" : "hover";
      setDisplay(mode);
      setOpen(mode === "always");
    }
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(el, { attributes: true, attributeFilter: ["data-mode"] });
    return () => observer.disconnect();
  }, []);
  const close = useCallback(() => {
    drag.current = null;
    setEditShortcuts(false);
    setName("");
    setTagError("");
    setGhost(null);
    choose("");
  }, []);
  useEffect(() => {
    let active = true;
    setCustomTags([]);
    const defaults = Object.fromEntries(
      builtInTags
        .slice(0, 10)
        .map((tag, index) => [tag, String((index + 1) % 10)]),
    );
    try {
      setAliases(
        JSON.parse(
          localStorage.getItem("sceneflow.tag-aliases." + ownerId) || "{}",
        ),
      );
      const stored = JSON.parse(
        localStorage.getItem("sceneflow.tag-shortcuts." + ownerId) ?? "null",
      );
      const order = JSON.parse(
        localStorage.getItem("sceneflow.tag-order." + ownerId) ?? "[]",
      );
      setTagOrder(
        Array.isArray(order)
          ? order.filter((tag): tag is string => typeof tag === "string")
          : [],
      );
      setShortcuts(
        stored && typeof stored === "object" && !Array.isArray(stored)
          ? Object.fromEntries(
              Object.entries(stored).filter(
                (entry): entry is [string, string] =>
                  typeof entry[1] === "string",
              ),
            )
          : defaults,
      );
    } catch {
      setShortcuts(defaults);
    }
    listWandTags(ownerId)
      .then((labels) => {
        if (active) setCustomTags(labels);
      })
      .catch(() => {
        if (active) setTagError("Could not load your saved tags.");
      });
    return () => {
      active = false;
    };
  }, [ownerId]);
  async function addTag(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    const label = name.normalize("NFKC").trim().replace(/\s+/g, " ");
    if (!label || label.length > 48) {
      setTagError("Enter a tag name of 1 to 48 characters.");
      return;
    }
    if (aliases[label] !== undefined) {
      const a = { ...aliases };
      delete a[label];
      setAliases(a);
      localStorage.setItem(
        "sceneflow.tag-aliases." + ownerId,
        JSON.stringify(a),
      );
      setName("");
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
        if (display !== "always") setOpen(false);
        close();
        trigger.current?.focus();
      }
    }
    function outside(e: PointerEvent) {
      if (e.target instanceof Node && !surface.current?.contains(e.target)) {
        if (display !== "always") setOpen(false);
        close();
      }
    }
    window.addEventListener("keydown", key);
    window.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointerdown", outside);
    };
  }, [open, close, display]);
  function textTag(tag: string) {
    if (!clip) {
      notify("Move the playhead onto a shot or gap to add a tag.");
      return;
    }
    if (!onTextTag) {
      notify("Text tags are unavailable in this view.");
      return;
    }
    onTextTag(tag);
    close();
  }
  const textTagRef = useRef(textTag);
  useEffect(() => {
    textTagRef.current = textTag;
  });
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (
        event.repeat ||
        event.isComposing ||
        event.defaultPrevented ||
        isTagShortcutTarget(event.target) ||
        document.querySelector("dialog[open], [aria-modal=true]")
      )
        return;
      if (
        !hotkeys ||
        surface.current?.closest(".sf-studio")?.getAttribute("data-mode") !==
          "review"
      )
        return;
      const shortcut = shortcutFromKey(event);
      if (!shortcut) return;
      const tag = assignedTagShortcut(tags, shortcuts, shortcut);
      if (!tag) return;
      event.preventDefault();
      textTagRef.current(tag);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [tags.join("\n"), shortcuts, hotkeys]);
  function setShortcut(tag: string, value: string) {
    const existing = value && assignedTagShortcut(tags, shortcuts, value);
    const keys = { ...shortcuts };
    if (existing && existing !== tag) {
      if (
        !window.confirm(
          value +
            " is assigned to " +
            existing +
            ". Replace it with " +
            tag +
            "?",
        )
      )
        return;
      delete keys[existing];
    }
    const result = updateTagShortcut(keys, tags, tag, value);
    if (result.error) {
      setTagError(result.error);
      return;
    }
    try {
      localStorage.setItem(
        "sceneflow.tag-shortcuts." + ownerId,
        JSON.stringify(result.shortcuts),
      );
      setShortcuts(result.shortcuts!);
      setTagError("");
    } catch {
      setTagError(
        "Could not save this shortcut. Check browser storage and try again.",
      );
    }
  }
  function reorder(tag: string, index: number) {
    const order = moveTag(tags, tag, index);
    try {
      localStorage.setItem(
        "sceneflow.tag-order." + ownerId,
        JSON.stringify(order),
      );
      setTagOrder(order);
      setTagError("");
    } catch {
      setTagError("Could not save the tag order. Try again.");
    }
  }

  function place(tag: string, point: Point) {
    const host = surface.current,
      primaryVideo = videoRef.current;
    if (!host || !primaryVideo || !clip) return;
    let video = primaryVideo;
    let versionId = clip.active;
    const viewer = host.closest(".sf-viewer");
    if (viewer?.querySelector(".sf-comparison")) {
      const panes = document
        .elementsFromPoint(point.x, point.y)
        .map((element) =>
          element.closest<HTMLElement>("[data-feedback-version]"),
        )
        .filter((pane): pane is HTMLElement => !!pane && viewer.contains(pane));
      const pane = panes.find(
        (candidate) => Number(getComputedStyle(candidate).opacity) > 0,
      );
      const source = pane?.querySelector<HTMLVideoElement>("video");
      if (
        !pane ||
        !source ||
        !clip.versions.some(
          (version) => version.id === pane.dataset.feedbackVersion,
        )
      )
        return;
      video = source;
      versionId = pane.dataset.feedbackVersion!;
    }
    const view = host.getBoundingClientRect(),
      box = (
        video.closest(".sf-compare-pane") ??
        video.closest(".sf-picture") ??
        video
      ).getBoundingClientRect(),
      canvasSize = frameCanvasSize(video);
    if (video.seeking || video.readyState < 2 || !video.videoWidth) {
      notify("Wait for the video frame to load.");
      return;
    }
    const fit = Math.min(
      box.width / canvasSize.width,
      box.height / canvasSize.height,
    );
    const { x, y } = point;
    const sourcePoint = frameSourcePoint(video, x, y);
    if (
      !fit ||
      sourcePoint.x < 0 ||
      sourcePoint.x > 1 ||
      sourcePoint.y < 0 ||
      sourcePoint.y > 1 ||
      x < view.left ||
      x > view.right ||
      y < view.top ||
      y > view.bottom
    )
      return;
    try {
      const sourceTime = video.currentTime;
      const captureClip = clipForFrameCapture(
        clip,
        versionId,
        sourceTime,
        time ?? clip.start + primaryVideo.currentTime - clip.offset,
      );
      if (!captureClip) return;
      const frameTag = {
        label: tag,
        x: sourcePoint.x,
        y: sourcePoint.y,
        sourcePixelsPerUnit: view.width / host.offsetWidth / fit,
      };
      const canvas = frameCapture(video);
      post({ clip: captureClip, frameTag, canvas, sourceTime });
      close();
      trigger.current?.focus();
    } catch {
      notify("Could not capture the tagged frame.");
    }
  }
  return (
    <div className="sf-wand-surface" ref={surface}>
      <div
        onMouseEnter={() => {
          if (display === "hover") setOpen(true);
        }}
        onMouseLeave={() => {
          if (display === "hover" && !editShortcuts && !ghost) setOpen(false);
        }}
        className="sf-wand-menu"
        data-display={display}
        data-dragging={!!ghost || undefined}
      >
        <div className="sf-wand-header">
          <span className="sf-wand-title" title="Drag tags" style={{cursor:"grab",touchAction:"none"}} onPointerDown={e=>{
            const grip=e.currentTarget,el=grip.parentElement!.parentElement!,r=el.getBoundingClientRect(),dx=e.clientX-r.left,dy=e.clientY-r.top
            grip.setPointerCapture(e.pointerId)
            grip.onpointermove=ev=>{
              if(!ev.buttons)return
              const host=el.offsetParent?.getBoundingClientRect()
              Object.assign(el.style,{position:"absolute",transform:"none",bottom:"auto",right:"auto",left:(Math.max(0,Math.min(innerWidth-r.width,ev.clientX-dx))-(host?.left||0))+"px",top:(Math.max(0,Math.min(innerHeight-40,ev.clientY-dy))-(host?.top||0))+"px"})
            }
            grip.onlostpointercapture=()=>grip.onpointermove=null
          }}>⠿ Tags</span>
          <select
            aria-label="Tag visibility"
            title="Tag visibility"
            value={display}
            onChange={(e) => {
              setDisplay(e.target.value);
              setOpen(e.target.value !== "off");
            }}
          >
            <option value="always">On</option>
            <option value="hover">Hover</option>
            <option value="off">Off</option>
          </select>
          <button
            type="button"
            className="sf-wand-settings"
            aria-label="Quick direction notes"
            title="Camera and character notes"
            aria-pressed={directionsOpen}
            onClick={() => {
              setDirectionsOpen(!directionsOpen);
              setOpen(true);
            }}
          >
            <Tag size={14} />
          </button>
          {
            <button
              style={{ visibility: open ? "visible" : "hidden" }}
              type="button"
              className="sf-wand-settings"
              aria-label="Edit tags and shortcuts"
              title="Edit tags and shortcuts"
              aria-pressed={editShortcuts}
              onClick={() => setEditShortcuts(!editShortcuts)}
            >
              <Settings2 size={14} />
            </button>
          }
          <button
            type="button"
            ref={trigger}
            className="sf-wand-trigger"
            aria-label={open ? "Hide feedback tags" : "Show feedback tags"}
            title={open ? "Hide feedback tags" : "Show feedback tags"}
            aria-expanded={open}
            aria-controls={menu}
            onClick={() => {
              close();
              setDisplay(open ? "off" : "always");
              setOpen(!open);
            }}
          >
            {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
        </div>
        {open && tagError && (
          <span className="sf-wand-error" role="alert">
            {tagError}
          </span>
        )}
        {open && (
          <div
            className="sf-wand-content"
            style={
              spread
                ? { width: "min(460px,65vw)", maxWidth: "none" }
                : undefined
            }
          >
            {directionsOpen && (
              <div
                className="sf-direction-notes"
                aria-label="Quick movement feedback"
              >
                <div className="sf-direction-subject">
                  <button
                    type="button"
                    aria-pressed={subject === "camera"}
                    onClick={() => setSubject("camera")}
                  >
                    <Camera size={12} />
                    Camera
                  </button>
                  <button
                    type="button"
                    aria-pressed={subject === "character"}
                    onClick={() => setSubject("character")}
                  >
                    <User size={12} />
                    Character
                  </button>
                </div>
                <div className="sf-direction-buttons">
                  {(
                    [
                      ["left", ArrowLeft, "Move left"],
                      ["up", ArrowUp, "Move up"],
                      ["right", ArrowRight, "Move right"],
                      [
                        "in",
                        ZoomIn,
                        subject === "camera" ? "Zoom in" : "Move closer",
                      ],
                      ["down", ArrowDown, "Move down"],
                      [
                        "out",
                        ZoomOut,
                        subject === "camera" ? "Zoom out" : "Move farther away",
                      ],
                    ] as const
                  ).map(([direction, Icon, label]) => (
                    <button
                      type="button"
                      key={direction}
                      title={label}
                      aria-label={label}
                      disabled={!clip}
                      onClick={() =>
                        textTag(
                          directionNote(
                            subject,
                            direction as DirectionNote,
                            withAmount ? amount : undefined,
                          ),
                        )
                      }
                    >
                      {direction === "in" || direction === "out" ? (
                        <svg
                          width="22"
                          height="22"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth="2"
                          fill="none"
                        >
                          {[0, 90, 180, 270].map((a) => (
                            <path
                              key={a}
                              transform={"rotate(" + a + " 12 12)"}
                              d={
                                direction === "in"
                                  ? "M2 2L9 9M3 9H9V3"
                                  : "M10 10L3 3M3 9V3H9"
                              }
                            />
                          ))}
                        </svg>
                      ) : (
                        <Icon size={17} />
                      )}
                    </button>
                  ))}
                </div>
                <label className="sf-direction-amount">
                  <input
                    type="checkbox"
                    checked={withAmount}
                    onChange={(e) => setWithAmount(e.target.checked)}
                  />{" "}
                  Amount{" "}
                  {withAmount && (
                    <input
                      type="number"
                      min={1}
                      max={100}
                      aria-label="Movement amount percent"
                      value={amount}
                      onChange={(event) =>
                        setAmount(
                          Math.max(
                            1,
                            Math.min(100, Number(event.target.value) || 1),
                          ),
                        )
                      }
                    />
                  )}
                  {withAmount && <span>%</span>}
                </label>
              </div>
            )}
            {editShortcuts && (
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
                  Add
                </button>
              </form>
            )}
            <div
              className="sf-wand-tags"
              style={
                spread && !editShortcuts
                  ? {
                      display: "grid",
                      gridTemplateColumns:
                        tags.length > 14
                          ? "repeat(3,minmax(0,1fr))"
                          : "repeat(2,minmax(0,1fr))",
                      gap: 4,
                    }
                  : undefined
              }
              id={menu}
            >
              {tags.map((tag, index) => (
                <div
                  className={
                    "sf-wand-tag-row" +
                    (reordering === tag ? " is-reordering" : "")
                  }
                  key={tag}
                  onDragOver={(event) => {
                    if (reordering) {
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                    }
                  }}
                  onDrop={(event) => {
                    if (reordering) {
                      event.preventDefault();
                      reorder(reordering, index);
                      setReordering(null);
                    }
                  }}
                >
                  {editShortcuts && (
                    <button
                      type="button"
                      className="sf-tag-order-grip"
                      draggable
                      aria-label={"Reorder " + tag}
                      title="Drag to reorder; use up and down arrow keys"
                      onDragStart={(event) => {
                        setReordering(tag);
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData(
                          "application/x-sceneflow-tag-order",
                          tag,
                        );
                      }}
                      onDragEnd={() => setReordering(null)}
                      onKeyDown={(event) => {
                        if (
                          event.key === "ArrowUp" ||
                          event.key === "ArrowDown"
                        ) {
                          event.preventDefault();
                          event.stopPropagation();
                          reorder(
                            tag,
                            index + (event.key === "ArrowUp" ? -1 : 1),
                          );
                        }
                      }}
                    >
                      <GripVertical size={13} />
                    </button>
                  )}
                  {editShortcuts ? (
                    <>
                      <button
                        type="button"
                        className="sf-feedback-tag"
                        title="Rename tag"
                        onClick={() => renameTag(tag)}
                      >
                        {tag} ✎
                      </button>
                      <button
                        type="button"
                        title="Delete tag"
                        onClick={() => renameTag(tag, true)}
                      >
                        ×
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="sf-feedback-tag"
                      disabled={!clip}
                      aria-keyshortcuts={shortcuts[tag] || undefined}
                      title={
                        "Click to add “" +
                        tag +
                        "” as text feedback" +
                        (shortcuts[tag] ? " (" + shortcuts[tag] + ")" : "")
                      }
                      onClick={(e) => {
                        if (!e.detail) textTag(tag);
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
                        if (!gesture || gesture.id !== e.pointerId || !host)
                          return;
                        if (
                          !gesture.moved &&
                          Math.hypot(
                            e.clientX - gesture.start.x,
                            e.clientY - gesture.start.y,
                          ) < 5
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
                        const gesture = tagGesture(drag.current.moved);
                        drag.current = null;
                        setGhost(null);
                        choose("");
                        if (gesture === "image")
                          place(tag, { x: e.clientX, y: e.clientY });
                        else textTag(tag);
                      }}
                      onLostPointerCapture={() => {
                        if (drag.current) {
                          drag.current = null;
                          setGhost(null);
                          choose("");
                        }
                      }}
                    >
                      <b aria-hidden="true">
                        {(
                          {
                            Center: "◎",
                            Unbalanced: "⚖︎",
                            "Rule of Third": "＃",
                            Tangent: "⊥",
                            "Cleaner BG": "◇",
                            "Color Contrast": "◐",
                            Obscured: "◒",
                            Gesture: "✋",
                            Squash: "↕",
                            Anticipation: "◀",
                            "Follow Through": "↝",
                            Shadow: "◩",
                          } as Record<string, string>
                        )[tag] || "◆"}
                      </b>
                      <span>{tag}</span>
                      {!editShortcuts && shortcuts[tag] && (
                        <kbd>{shortcuts[tag]}</kbd>
                      )}
                    </button>
                  )}
                  {editShortcuts && (
                    <input
                      className="sf-tag-shortcut"
                      aria-label={"Shortcut for " + tag}
                      title="Press 0–9 or Alt plus a letter/number. Backspace clears."
                      placeholder="Set key"
                      value={shortcuts[tag] ?? ""}
                      readOnly
                      onKeyDown={(event) => {
                        if (event.key === "Tab") return;
                        event.preventDefault();
                        event.stopPropagation();
                        if (event.key === "Escape" || event.key === "Enter") {
                          event.currentTarget.blur();
                          return;
                        }
                        if (
                          event.key === "Backspace" ||
                          event.key === "Delete"
                        ) {
                          setShortcut(tag, "");
                          return;
                        }
                        const shortcut = shortcutFromKey(event.nativeEvent);
                        if (shortcut) setShortcut(tag, shortcut);
                        else if (
                          !["Alt", "Control", "Meta", "Shift"].includes(
                            event.key,
                          )
                        )
                          setTagError(
                            "Use a number (0–9) or Alt plus a letter or number. Playback keys are reserved.",
                          );
                      }}
                    />
                  )}
                </div>
              ))}
            </div>
            <div className="sf-wand-help">
              {editShortcuts
                ? "Drag grips to reorder. Press a new key to swap it. Backspace clears."
                : "Click to post · drag to picture"}
            </div>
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
