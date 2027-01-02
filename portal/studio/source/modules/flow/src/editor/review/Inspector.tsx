import { backendEnabled } from "@khp/platform/server-api";
import {
  MessageSquare,
  PencilLine,
  RotateCcw,
  PanelsTopLeft,
  History,
  GripHorizontal,
  MessageSquarePlus,
  Mic,
  Eye,
  Pencil,
  Settings2,
  ArrowUpDown,
} from "lucide-react";
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { PlatformSnapshot } from "../../lib/platform";
import { bakedAnnotationBase } from "../project/frameFeedback";
import {
  canManageFeedback,
  canReview,
  clipInfoForViewer,
  feedbackThreadSource,
} from "../project/sharedReview";
import { saveReviewMedia as saveMedia } from "../project/storage";
import type {
  Clip,
  Command,
  DropTarget,
  Edit,
  Feedback,
  Project,
} from "../project/types";
import { frame } from "../timeline/timelineEdits";
import type {
  ComparisonMode,
  ComparisonSelection,
} from "../workspace/studioState";
import type { DrawnFrame } from "./frameAnnotations";
import { feedbackForView } from "./feedbackFilters";
import {
  FeedbackCard,
  FeedbackStatusIcon,
  FeedbackTypeIcon,
  feedbackColors,
  feedbackType,
  ImageViewer,
  labelsFor,
} from "./reviewCards";
import { reviewAuthorColor, sourceAt, timelinePins } from "./reviewCommon";
import { InfoPanel } from "./reviewDetails";
import VersionsPanel from "./VersionsPanel";
import ShotLabel from "./ShotLabel";
import { canEditTimeline, withFeedbackTimecodes } from "../project/workflow";
import { DrawingSurface } from "./reviewDrawing";
import { useVoiceCapture } from "./reviewVoice";
import FeedbackAssignmentPicker from "./FeedbackAssignmentPicker";
import {
  readFeedbackDefaults,
  effectiveFeedbackDefaults,
  saveFeedbackDefaults,
  type FeedbackDefaults,
} from "./feedbackDefaults";
import BrushControls from "./BrushControls";
import { defaultBrush } from "./brush";
import DepartmentSettings from "./DepartmentSettings";
import {
  defaultFeedbackCardDisplay,
  feedbackDisplayLabels,
  type FeedbackCardDisplay,
} from "./feedbackCardDisplay";
import { feedbackDepartmentDefinitions } from "./feedbackDepartments";
import "./review.css";
import "./reviewSplit.css";
import "./feedbackCompact.css";

interface Props {
  sidebarVisible?: boolean;
  shortcutPolicy?: "legacy" | "external";
  onJumpShot?: (clip: Clip) => void;
  onFocusFeedback?: (id: string) => void;
  composerRequest?: {
    kind: "text" | "voice" | "drawing";
    sequence: number;
    department?: string;
  } | null;
  composerControlsHost?: HTMLElement | null;
  infoContent?: ReactNode;
  controlsContent?: ReactNode;
  defaultPanel?: "Feedback" | "Versions" | "Info" | "Controls";
  onDrawingModeChange?: (active: boolean) => void;
  onComparisonChange?: (selection: ComparisonSelection) => void;
  actor: PlatformSnapshot["actor"];
  directory: PlatformSnapshot["directory"];
  aliasSeed: string;
  replyThread: string | null;
  threads?: PlatformSnapshot["threads"];
  sectionId?: string;
  projectId: string;
  flush: () => Promise<void>;
  project: Project;
  pendingAnnotations: Feedback[];
  edit: Edit;
  selected: string[];
  activeLayerId?: string;
  time: number;
  activeClip: Clip | undefined;
  author: string;
  command: (cmd: Command) => void;
  pick: (target: DropTarget) => void;
  notify: (s: string) => void;
  pause: (at?: number) => void;
  postStroke: (frame: DrawnFrame) => Promise<string | undefined>;
  seekFeedback: (id: string, panel?: "editor" | "inspector") => boolean;
  focusedFeedback: string | null;
  focusSeq: number;
  overlayHost: HTMLElement | null;
  videoRef: RefObject<HTMLVideoElement | null>;
  canUndo: boolean;
  canRedo: boolean;
  snap: boolean;
  handTool: boolean;
  toggleHandTool: () => void;
  onPinFilter?: (ids: string[] | null) => void;
  onVoiceBusy?: (busy: boolean) => void;
  onShowInspector: () => void;
  onVersionSelected?: () => void;
  readOnly?: boolean;
  onCompareVersions?: (clipId: string, a: string, b: string) => void;
  onPreviewVersion?: (clipId: string, versionId: string) => void;
  previewVersionId?: string;
  showPrevious?: boolean;
  onShowPrevious?: (value: boolean) => void;
  onHoverFeedback?: (id: string | null) => void;
  feedbackDisplay?: "side" | "overlay" | "below" | "timeline" | "off";
  comparisonMode?: ComparisonMode;
  comparisonSelection?: ComparisonSelection | null;
  onCompareMode?: (
    clipId: string,
    a: string,
    b: string,
    mode: ComparisonMode,
  ) => void;
  onClearPreview?: () => void;
  onVersionVisibility?: (
    clipId: string,
    versionId: string,
    visible: boolean,
  ) => void;
}
type Panel = "Feedback" | "Versions" | "Info" | "Controls";
type Status = "all" | "pending" | "done" | "approved" | "complete";
const statuses = [
  ["all", "All"],
  ["pending", "In progress"],
  ["done", "Done"],
  ["approved", "Approved"],
  ["complete", "Complete"],
] as const;

export default function Inspector(props: Props) {
  const {
    project,
    edit,
    selected,
    time,
    activeClip,
    author,
    notify,
    seekFeedback,
    focusedFeedback,
    focusSeq,
    onPinFilter,
  } = props;
  const allowFeedback = canReview(props.actor) && (!process.env.KHP_AUTH || parent.qStudio.canComment);
  const selectedClip =
    project.clips.find((c) => c.id === selected[0]) ?? activeClip;
  const displayClip = backendEnabled
    ? selectedClip
    : selectedClip &&
      clipInfoForViewer(
        selectedClip,
        props.actor,
        props.directory,
        props.aliasSeed,
      );
  const sharedThreads = useMemo(
    () =>
      new Map(
        props.threads
          ?.filter(
            (t) =>
              t.source.projectId === props.projectId &&
              (!props.sectionId || t.source.sectionId === props.sectionId),
          )
          .map((t) => [t.source.feedbackId, t]),
      ),
    [props.projectId, props.sectionId, props.threads],
  );
  const [panel, setPanel] = useState<Panel>("Feedback");
  const [bottomPanel, setBottomPanel] = useState<Panel>("Versions");
  const [splitPanels, setSplitPanels] = useState(false);
  const [splitShare, setSplitShare] = useState(0.55);
  const [resizingPanels, setResizingPanels] = useState(false);
  const splitHost = useRef<HTMLDivElement>(null);
  const splitPointer = useRef<number | null>(null);
  const [panelPrefsReady, setPanelPrefsReady] = useState("");
  const [drawMode, setDrawMode] = useState(false);
  const [drawingId, setDrawingId] = useState("");
  const drawTarget = project.feedback.find(
    (f) =>
      f.id === drawingId &&
      f.clipId === activeClip?.id &&
      f.versionId === activeClip?.active &&
      f.authorId === props.actor.id &&
      f.status === "pending",
  );
  const frameKey = [
    activeClip?.id,
    activeClip?.active,
    Math.round(time * 1000),
  ].join("/");
  const drawingDraft = useRef({ key: "", text: "", dirty: false });
  const [caption, setCaption] = useState("");
  useEffect(() => {
    setDrawingId("");
    setCaption("");
    drawingDraft.current = { key: frameKey, text: "", dirty: false };
  }, [frameKey, drawMode]);
  function saveCaption(id: string, text: string) {
    edit(
      "Drawing caption",
      "Updated drawing text",
      (p) => {
        const f = p.feedback.find(
          (f) =>
            f.id === id &&
            f.authorId === props.actor.id &&
            f.status === "pending",
        );
        if (f) f.text = text;
      },
      false,
      activeClip?.id,
      id,
    );
  }
  const pending53=useRef<Promise<string|undefined>|null>(null)
  function submit53(){
    const pending=pending53.current
    if(!drawingId&&!pending)return notify('Draw on the picture first.')
    const draft=drawingDraft.current
    if(draft.dirty&&drawingId&&!pending)saveCaption(drawingId,draft.text)
    setDrawMode(false)
    if(pending){notify('Saving drawing…');void pending.then(id=>{if(id)notify('Drawing feedback posted')})}
    else notify('Drawing feedback posted')
  }
  function captionStroke(frame: DrawnFrame){
    const pending=store53(frame)
    pending53.current=pending
    void pending.finally(()=>{if(pending53.current===pending)pending53.current=null})
    return pending
  }
  async function store53(frame: DrawnFrame) {
    const draft = drawingDraft.current;
    const id = await props.postStroke(frame);
    if (id) {
      if (draft.dirty) {
        saveCaption(id, draft.text);
        draft.dirty = false;
      }
      if (drawingDraft.current === draft) setDrawingId(id);
    }
    return id;
  }
  const lastComposerRequest = useRef(props.composerRequest?.sequence ?? -1);
  const [brush, setBrush] = useState(() => {
    try {
      return {
        ...defaultBrush,
        color: localStorage.getItem("sf.brushColor") || defaultBrush.color,
      };
    } catch {
      return defaultBrush;
    }
  });
  const [allDetails, setAllDetails] = useState(false);
  const [displayOptionsOpen, setDisplayOptionsOpen] = useState(false);
  useEffect(() => {
    if (!displayOptionsOpen) return;
    function dismiss(e: PointerEvent) {
      if (
        !(e.target as Element).closest(
          '.rv-display-options,button[aria-label="Feedback display options"]',
        )
      )
        setDisplayOptionsOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [displayOptionsOpen]);
  const [cardDisplay, setCardDisplay] = useState<FeedbackCardDisplay>(
    defaultFeedbackCardDisplay,
  );
  const [editRequest, setEditRequest] = useState<{
    id: string;
    sequence: number;
    department?: string;
  } | null>(null);
  const [assignmentDefaults, setAssignmentDefaults] =
    useState<FeedbackDefaults>({});
  const [defaultAssignmentOpen, setDefaultAssignmentOpen] = useState(false);
  const panelPrefsKey = `sceneflow.inspector-panels.${props.projectId}.${props.actor.id}`;
  useEffect(() => {
    setAssignmentDefaults(
      readFeedbackDefaults(props.projectId, props.actor.id),
    );
    try {
      const saved = JSON.parse(localStorage.getItem(panelPrefsKey) ?? "null");
      if (saved && typeof saved === "object") {
        if (["Feedback", "Versions", "Info", "Controls"].includes(saved.panel))
          setPanel(saved.panel);
        if (
          ["Feedback", "Versions", "Info", "Controls"].includes(saved.bottom) &&
          saved.bottom !== saved.panel
        )
          setBottomPanel(saved.bottom);
        if (typeof saved.split === "boolean") setSplitPanels(saved.split);
        if (typeof saved.share === "number")
          setSplitShare(Math.max(0.2, Math.min(0.8, saved.share)));
        if (saved.cardDisplay && typeof saved.cardDisplay === "object")
          setCardDisplay(
            Object.fromEntries(
              Object.entries(defaultFeedbackCardDisplay).map(
                ([key, fallback]) => [
                  key,
                  typeof saved.cardDisplay[key] === "boolean"
                    ? saved.cardDisplay[key]
                    : fallback,
                ],
              ),
            ) as FeedbackCardDisplay,
          );
      }
    } catch {
      /* Keep the default layout if saved preferences are unavailable. */
    }
    setPanelPrefsReady(panelPrefsKey);
  }, [panelPrefsKey, props.projectId, props.actor.id]);
  useEffect(() => {
    if (panelPrefsReady !== panelPrefsKey) return;
    try {
      localStorage.setItem(
        panelPrefsKey,
        JSON.stringify({
          panel,
          bottom: bottomPanel,
          split: splitPanels,
          share: splitShare,
          cardDisplay,
        }),
      );
    } catch {
      /* Layout does not affect project saves. */
    }
  }, [
    panelPrefsReady,
    panelPrefsKey,
    panel,
    bottomPanel,
    splitPanels,
    splitShare,
    cardDisplay,
  ]);
  useEffect(() => {
    if (props.defaultPanel) {
      setDrawMode(false);
      setPanel(props.defaultPanel);
      setBottomPanel(
        props.defaultPanel === "Versions" ? "Feedback" : "Versions",
      );
    }
  }, [props.defaultPanel]);
  useEffect(() => {
    props.onDrawingModeChange?.(drawMode);
    return () => props.onDrawingModeChange?.(false);
  }, [drawMode, props.onDrawingModeChange]);
  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") setDrawMode(false);
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  function updateDefaults(value: FeedbackDefaults) {
    try {
      saveFeedbackDefaults(props.projectId, props.actor.id, value);
      setAssignmentDefaults(value);
    } catch {
      notify("Could not save your default feedback recipient.");
    }
  }
  function choosePanel(next: Panel) {
    if (next === bottomPanel) setBottomPanel(panel);
    setPanel(next);
  }
  const [localPrevious, setLocalPrevious] = useState(false);
  const showPrevious = props.showPrevious ?? localPrevious;
  function togglePrevious() {
    setLocalPrevious(!showPrevious);
    props.onShowPrevious?.(!showPrevious);
  }
  const [reverted, setReverted] = useState(false);
  const [shotFilter, setShotFilter] = useState<"all" | "active">("all");
  const [status, setStatus] = useState<Status>("all");
  const [colorFilter, setColorFilter] = useState("");
  const [recipientFilter, setRecipientFilter] = useState("");
  const pinAuthors = useMemo(
    () => [...new Set(project.feedback.map((item) => item.author))].sort(),
    [project.feedback],
  );
  const pinAuthor = colorFilter.startsWith("author:")
    ? colorFilter.slice(7)
    : null;
  const [kindFilter, setKindFilter] = useState<
    ReturnType<typeof feedbackType> | "all"
  >("all");
  const [focused, setFocused] = useState<{
    id: string;
    browsing: boolean;
  } | null>(null);
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const pendingScroll = useRef<string | null>(null);
  const [fullImage, setFullImage] = useState<string | null>(null);
  const [draftImages, setDraftImages] = useState<Record<string, File>>({});
  function setDraftImage(id: string, file?: File) {
    setDraftImages((images) => {
      if (file) return { ...images, [id]: file };
      if (!images[id]) return images;
      const next = { ...images };
      delete next[id];
      return next;
    });
  }
  // A selected note alone is quiet. Only an explicit focusSeq request reveals
  // the feedback panel, so posting a quick note does not rearrange the room.
  const clicked = useRef(focusSeq);
  const scroller = useRef<HTMLDivElement>(null);
  const clipsById = useMemo(
    () => new Map(project.clips.map((clip) => [clip.id, clip])),
    [project.clips],
  );
  const parentShotFor = useCallback(
    (id: string | undefined) => {
      const clip = id ? clipsById.get(id) : undefined;
      return clip?.parentId ? clipsById.get(clip.parentId) : clip;
    },
    [clipsById],
  );
  const currentShot =
    parentShotFor(activeClip?.id) ?? parentShotFor(selected[0]);
  const resetFilters = useCallback(() => {
    setReverted(false);
    setStatus("all");
    setColorFilter("");
    setKindFilter("all");
    setRecipientFilter("");
    setRevealedId(null);
  }, []);
  const focus = useCallback(
    (id: string, browsing = false) => {
      if (!(splitPanels && bottomPanel === "Feedback")) {
        setPanel("Feedback");
        setBottomPanel((current) =>
          current === "Feedback" ? "Versions" : current,
        );
      }
      setFocused({ id, browsing });
      if (!browsing) resetFilters();
      setRevealedId(id);
      pendingScroll.current = id;
    },
    [resetFilters, splitPanels, bottomPanel],
  );
  useLayoutEffect(() => {
    if (focusedFeedback && clicked.current !== focusSeq) {
      clicked.current = focusSeq;
      focus(focusedFeedback);
    }
  }, [focusedFeedback, focusSeq, focus]);
  const filtered = useMemo(
    () =>
      feedbackForView(project, {
        status,
        allShots: shotFilter === "all",
        currentShotId: currentShot?.id,
        showPrevious,
        previewClipId: selectedClip?.id,
        previewVersionId: props.previewVersionId,
        revealId: revealedId ?? undefined,
      }).filter((f) => {
        if (f.id === revealedId) return true;
        if (reverted && !(f.reverted && f.status === "pending")) return false;
        if (
          recipientFilter.startsWith("department:") &&
          f.department !== recipientFilter.slice(11)
        )
          return false;
        if (
          recipientFilter.startsWith("person:") &&
          f.assigneeId !== recipientFilter.slice(7)
        )
          return false;
        if (
          pinAuthor !== null
            ? f.author !== pinAuthor
            : colorFilter && !labelsFor(f).includes(colorFilter)
        )
          return false;
        if (kindFilter !== "all" && feedbackType(f) !== kindFilter)
          return false;
        return true;
      }),
    [
      project.feedback,
      reverted,
      clipsById,
      selectedClip?.id,
      props.previewVersionId,
      revealedId,
      showPrevious,
      status,
      pinAuthor,
      colorFilter,
      kindFilter,
      recipientFilter,
      shotFilter,
      currentShot,
      parentShotFor,
    ],
  );
  useLayoutEffect(() => {
    const id = pendingScroll.current;
    const area = scroller.current;
    const card = id ? document.getElementById(`review-item-${id}`) : null;
    if (!id || !card || !area || !area.contains(card)) return;
    const cardBox = card.getBoundingClientRect();
    const areaBox = area.getBoundingClientRect();
    if (cardBox.top < areaBox.top || cardBox.bottom > areaBox.bottom)
      area.scrollTop += cardBox.top - areaBox.top - 8;
    if (focused?.browsing) card.focus({ preventScroll: true });
    pendingScroll.current = null;
  }, [focused, filtered, panel, splitPanels]);
  function resizePanels(clientY: number) {
    const box = splitHost.current?.getBoundingClientRect();
    if (!box?.height) return;
    setSplitShare(
      Math.max(0.2, Math.min(0.8, (clientY - box.top) / box.height)),
    );
  }
  const shotGroups = useMemo(() => {
    const groups = new Map<Clip | undefined, Feedback[]>();
    for (const item of filtered) {
      const shot = parentShotFor(item.clipId);
      const group = groups.get(shot);
      if (group) group.push(item);
      else groups.set(shot, [item]);
    }
    return [...groups].sort(([a], [b]) => {
      if (!a || !b) return Number(!a) - Number(!b);
      return a.start - b.start || a.id.localeCompare(b.id);
    });
  }, [parentShotFor, filtered]);
  const noFilters =
    status === "all" &&
    !colorFilter &&
    kindFilter === "all" &&
    !recipientFilter;
  const signature =
    noFilters && !reverted && shotFilter === "all" && showPrevious
      ? null
      : filtered.map((f) => f.id).join("|");
  const ordinals = new Map(
    project.feedback.map((item, index) => [item.id, index + 1]),
  );
  useEffect(() => {
    onPinFilter?.(
      signature === null ? null : signature ? signature.split("|") : [],
    );
  }, [onPinFilter, signature]);
  const posted = async (id: string, audio: string) => {
    const item = project.feedback.find((f) => f.id === id);
    if (!item || !allowFeedback) return;
    const image = draftImages[id]
      ? await saveMedia(draftImages[id])
      : undefined;
    const name =
      project.clips.find((c) => c.id === item.clipId)?.name || "clip";
    const submitted = edit(
      "Feedback posted",
      `Posted voice feedback on ${name}`,
      (draft) => {
        const target = draft.feedback.find((f) => f.id === id);
        if (target && target.status === "draft") {
          target.audio = audio;
          if (image) target.image = image;
          target.status = "pending";
          target.text = target.text.trim();
        }
      },
      false,
      item.clipId,
      id,
    );
    if (submitted) setDraftImage(id);
  };
  const voice = useVoiceCapture(posted, notify);
  const captureId = voice.capture?.id;
  const onVoiceBusy = props.onVoiceBusy;
  useEffect(() => {
    onVoiceBusy?.(!!captureId);
    if (!captureId) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      onVoiceBusy?.(false);
    };
  }, [captureId, onVoiceBusy]);
  useEffect(() => {
    if (
      captureId &&
      (!allowFeedback ||
        !project.feedback.some(
          (f) => f.id === captureId && f.status === "draft",
        ))
    )
      voice.cancel();
  }, [allowFeedback, captureId, project.feedback, voice.cancel]);
  function create(kind: "text" | "voice", department?: string) {
    if (!allowFeedback) return;
    setDrawMode(false);
    if (kind === "voice" && voice.currentId()) {
      voice.finish();
      return;
    }
    if (!activeClip) {
      notify("Move the playhead onto a shot or gap to leave feedback.");
      return;
    }
    const item: Feedback = withFeedbackTimecodes(
      {
        id: crypto.randomUUID(),
        clipId: activeClip.id,
        versionId: activeClip.active,
        sourceTime: sourceAt(activeClip, time),
        author,
        authorId: props.actor.id,
        text: "",
        kind,
        status: "draft",
        created: Date.now(),
        ...effectiveFeedbackDefaults(
          project,
          activeClip,
          props.projectId,
          props.actor.id,
        ),
      },
      activeClip,
    );
    if (department) item.department = department;
    edit(
      "",
      "",
      (draft) => {
        draft.feedback.push(item);
      },
      false,
      activeClip.id,
      item.id,
    );
    props.onShowInspector();
    focus(item.id);
    if (kind === "voice") void voice.start(item.id);
  }
  useEffect(() => {
    const request = props.composerRequest;
    if (!request || request.sequence === lastComposerRequest.current) return;
    lastComposerRequest.current = request.sequence;
    if (!allowFeedback) return;
    if (request.kind === "drawing") {
      if (
        !activeClip?.versions.some(
          (version) => version.id === activeClip.active,
        )
      ) {
        notify(
          "This gap can take text or voice feedback. Choose footage to draw on a frame.",
        );
        return;
      }
      props.pause();
      setDrawMode((value) => !value);
    } else create(request.kind, request.department);
  }, [props.composerRequest?.sequence]);
  function handleShortcut(key: string) {
    if (key === "t" || key === "v") {
      create(key === "t" ? "text" : "voice");
      return;
    }
    const pins = timelinePins(project.clips, filtered);
    const at = frame(time);
    const current = pins.findIndex(
      (pin) => pin.time === at && pin.item.id === focused?.id,
    );
    const forward = key === "]";
    const target =
      current >= 0
        ? pins[current + (forward ? 1 : -1)]
        : forward
          ? pins.find((pin) => pin.time >= at)
          : pins.findLast((pin) => pin.time <= at);
    if (target && seekFeedback(target.item.id)) focus(target.item.id, true);
  }
  const shortcut = useRef(handleShortcut);
  useEffect(() => {
    shortcut.current = handleShortcut;
  });
  useEffect(() => {
    if (props.shortcutPolicy === "external") return;
    function keydown(e: KeyboardEvent) {
      const target = e.target;
      if (
        e.repeat ||
        e.isComposing ||
        e.keyCode === 229 ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.defaultPrevented ||
        document.querySelector("dialog[open], [aria-modal=true]")
      )
        return;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest("input,textarea,select,[role=textbox],[popover]"))
      )
        return;
      const key = e.key.toLowerCase();
      if (key !== "t" && key !== "v" && key !== "[" && key !== "]") return;
      e.preventDefault();
      shortcut.current(key);
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [props.shortcutPolicy]);
  return (
    <aside
      className="rv-inspector"
      aria-label="Clip inspector"
      data-feedback-display={props.feedbackDisplay}
    >
      <nav className="rv-tabs" aria-label="Inspector panels">
        {(["Feedback", "Versions", "Info", "Controls"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            className={panel === tab ? "is-current" : ""}
            aria-pressed={panel === tab}
            onClick={() => {
              choosePanel(tab);
            }}
          >
            {tab}
          </button>
        ))}
        <button
          type="button"
          className="rv-split-toggle"
          title="Open a second panel"
          aria-label="Split Feedback and Versions"
          aria-pressed={splitPanels}
          onClick={() => {
            setSplitPanels(!splitPanels);
          }}
        >
          <PanelsTopLeft size={16} />
        </button>
      </nav>
      <div
        ref={splitHost}
        className={
          "rv-panel-stack" +
          (splitPanels ? " is-split" : "") +
          (resizingPanels ? " is-resizing" : "")
        }
        style={
          splitPanels
            ? {
                gridTemplateRows: `minmax(0, ${splitShare}fr) 43px minmax(0, ${1 - splitShare}fr)`,
              }
            : undefined
        }
      >
        {(panel === "Feedback" ||
          (splitPanels && bottomPanel === "Feedback")) && (
          <section
            className="rv-panel-section rv-feedback-section"
            id="review-feedback-pane"
            aria-label="Feedback panel"
            style={
              splitPanels
                ? { gridRow: panel === "Feedback" ? 1 : 3 }
                : undefined
            }
          >
            {splitPanels && (
              <h2 className="rv-panel-heading">
                <MessageSquare size={14} />
                Feedback <span>{filtered.length}</span>
              </h2>
            )}
            <div className="rv-feedback-controls">
              <div className="rv-tools">
                <button
                  type="button"
                  title="Text feedback (T)"
                  aria-label="Text feedback (T)"
                  className="rv-new-feedback"
                  onClick={() => create("text")}
                  disabled={!allowFeedback || !activeClip}
                >
                  <MessageSquarePlus size={15} />
                  Text (T)
                </button>
                <button
                  type="button"
                  className={voice.capture ? "is-recording" : ""}
                  aria-label={
                    voice.capture
                      ? "Finish voice recording (V)"
                      : "Voice feedback (V)"
                  }
                  title={
                    voice.capture
                      ? "Finish voice recording (V)"
                      : "Voice feedback (V)"
                  }
                  onClick={() => create("voice")}
                  disabled={!allowFeedback || (!activeClip && !voice.capture)}
                >
                  <Mic size={16} />
                  <span>{voice.capture ? "Finish" : "Voice (V)"}</span>
                </button>
                <button
                  type="button"
                  aria-label={
                    drawMode ? "Finish drawing feedback" : "Draw feedback"
                  }
                  aria-pressed={drawMode}
                  disabled={
                    !allowFeedback ||
                    !activeClip?.versions.some(
                      (version) => version.id === activeClip.active,
                    )
                  }
                  title="Draw on the picture. Escape finishes."
                  onClick={() => {
                    props.pause();
                    setDrawMode(!drawMode);
                  }}
                >
                  <Pencil size={14} />
                  <span>{drawMode ? "Stop drawing" : "Draw (D)"}</span>
                </button>
                <button
                  type="button"
                  className="rv-tool-icon"
                  aria-label="Default feedback recipient"
                  title="Default feedback recipient"
                  aria-expanded={defaultAssignmentOpen}
                  onClick={() =>
                    setDefaultAssignmentOpen(!defaultAssignmentOpen)
                  }
                >
                  <Settings2 size={15} />
                </button>
                <button
                  type="button"
                  className="rv-tool-icon" style={{width:"auto"}}
                  aria-label={"Feedback display options"}
                  title="Choose feedback information"
                  aria-expanded={displayOptionsOpen}
                  onClick={() => setDisplayOptionsOpen(!displayOptionsOpen)}
                >
                  <span style={{fontSize:11}}>{!cardDisplay.sender?"Simple":cardDisplay.recipient?"Full":"Medium"} ▾</span>
                </button>
              </div>
              {displayOptionsOpen && (
                <div
                  className="rv-display-options"
                  role="group"
                  aria-label="Feedback display options"
                >
                  <div style={{ display: "flex", gap: 4, gridColumn: "1/-1" }}>
                    {(["Simple", "Medium", "Full"] as const).map((mode) => (
                      <button
                        key={mode}
                        aria-pressed={
                          mode === "Simple"
                            ? !cardDisplay.sender
                            : mode === "Full"
                              ? allDetails
                              : cardDisplay.sender && !allDetails
                        }
                        type="button"
                        onClick={() => {
                          setAllDetails(mode === "Full");
                          setCardDisplay({
                            sender: mode !== "Simple",
                            timecode: false,
                            image: true,
                            date: mode !== "Simple",
                            recipient: mode === "Full",
                            previous: mode === "Full",
                          });
                        }}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                  {(
                    Object.keys(
                      feedbackDisplayLabels,
                    ) as (keyof FeedbackCardDisplay)[]
                  ).map((key) => (
                    <label key={key}>
                      <input
                        type="checkbox"
                        checked={cardDisplay[key]}
                        onChange={(event) =>
                          setCardDisplay((value) => ({
                            ...value,
                            [key]: event.target.checked,
                          }))
                        }
                      />
                      {feedbackDisplayLabels[key]}
                    </label>
                  ))}
                  <label>
                    <input
                      type="checkbox"
                      checked={allDetails}
                      onChange={(event) => setAllDetails(event.target.checked)}
                    />
                    Expanded details
                  </label>
                  <button
                    type="button"
                    onClick={() => setDisplayOptionsOpen(false)}
                  >
                    Done
                  </button>
                </div>
              )}
              {defaultAssignmentOpen && (
                <FeedbackAssignmentPicker
                  title="Default for new feedback"
                  value={assignmentDefaults}
                  directory={props.directory}
                  project={project}
                  configuration={
                    canEditTimeline(props.actor) ? (
                      <DepartmentSettings
                        project={project}
                        edit={edit}
                        notify={notify}
                      />
                    ) : undefined
                  }
                  change={updateDefaults}
                  close={() => setDefaultAssignmentOpen(false)}
                />
              )}
              {(assignmentDefaults.department ||
                assignmentDefaults.assigneeId) && (
                <button
                  type="button"
                  className="rv-default-recipient"
                  onClick={() =>
                    setDefaultAssignmentOpen(!defaultAssignmentOpen)
                  }
                >
                  New notes to {assignmentDefaults.department || "uploader"}
                  {assignmentDefaults.assigneeId
                    ? " · " +
                      (props.directory.find(
                        (person) => person.id === assignmentDefaults.assigneeId,
                      )?.name || "Assigned person")
                    : ""}
                </button>
              )}
              {drawMode && (
                <>
                  <BrushControls brush={brush} change={setBrush} />
                  <textarea
                    className="sf-drawing-caption"
                    rows={2}
                    maxLength={2000}
                    aria-label="Drawing feedback text"
                    placeholder="Optional note · Enter to send"
                    onKeyDown={e=>{
                      if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){
                        e.stopPropagation();e.preventDefault();submit53()
                      }
                    }}
                    value={drawTarget?.text ?? caption}
                    onChange={(e) => {
                      const text = e.target.value;
                      setCaption(text);
                      drawingDraft.current.text = text;
                      drawingDraft.current.dirty = !drawTarget;
                      if (drawTarget) saveCaption(drawTarget.id, text);
                    }}
                  />
                </>
              )}
              {allowFeedback&&(!process.env.KHP_AUTH || !parent.qStudio.view)&&<button type="button" className="sendSelection" title="Click a note, then Shift-click another to select a range" onClick={()=>parent.qStudio.sendSelected()}>Turn into tasks</button>}
              <div
                data-filtered={
                  !noFilters || reverted || undefined
                }
                className="rv-scope"
                role="toolbar"
                aria-label="Feedback shots"
              >
                <small>
                  {!noFilters || reverted
                    ? "Filtered"
                    : "Filter"}
                </small>
                <button
                  type="button"
                  aria-pressed={shotFilter === "all"}
                  onClick={() => {
                    setRevealedId(null);
                    setShotFilter("all");
                  }}
                >
                  All Shots
                </button>
                <button
                  type="button"
                  aria-pressed={shotFilter === "active"}
                  onClick={() => {
                    setRevealedId(null);
                    setShotFilter("active");
                  }}
                >
                  Active Shot
                </button>
                <label
                  className="rv-filter-icon"
                  data-active={Boolean(colorFilter)}
                  title={
                    colorFilter
                      ? `Color label: ${pinAuthor ?? colorFilter}`
                      : "Filter by color label"
                  }
                >
                  <span
                    className="rv-filter-swatch"
                    style={{
                      backgroundColor:
                        pinAuthor !== null
                          ? reviewAuthorColor(pinAuthor)
                          : (feedbackColors.find((c) => c.name === colorFilter)
                              ?.hex ?? "#9baab8"),
                    }}
                  />
                  <select
                    aria-label="Filter by color label"
                    value={colorFilter}
                    onChange={(e) => {
                      setRevealedId(null);
                      setColorFilter(e.currentTarget.value);
                    }}
                  >
                    <option value="">All colors</option>
                    {pinAuthors.length > 0 && (
                      <optgroup label="Reviewer pin colors">
                        {pinAuthors.map((name) => (
                          <option value={`author:${name}`} key={name}>
                            {name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="Additional labels">
                      {feedbackColors.map((c) => (
                        <option key={c.name}>{c.name}</option>
                      ))}
                    </optgroup>
                  </select>
                </label>
                <select
                  className="rv-recipient-filter"
                  aria-label="Filter feedback recipient"
                  value={recipientFilter}
                  onChange={(event) => {
                    setRevealedId(null);
                    setRecipientFilter(event.target.value);
                  }}
                >
                  <option value="">All recipients</option>
                  <optgroup label="Departments">
                    {feedbackDepartmentDefinitions(project).map(
                      (department) => (
                        <option
                          key={department.name}
                          value={`department:${department.name}`}
                        >
                          {department.name}
                        </option>
                      ),
                    )}
                  </optgroup>
                  <optgroup label="People">
                    {props.directory.map((person) => (
                      <option key={person.id} value={`person:${person.id}`}>
                        {person.name}
                      </option>
                    ))}
                  </optgroup>
                </select>
                <button
                  type="button"
                  className="rv-previous-toggle"
                  aria-pressed={showPrevious}
                  onClick={() => {
                    setRevealedId(null);
                    togglePrevious();
                  }}
                  title="Include feedback from previous clip versions"
                >
                  <History size={13} />
                  <span>Previous versions</span>
                </button>
                <label
                  className="rv-filter-icon rv-kind-filter"
                  data-active={kindFilter !== "all"}
                  title={
                    kindFilter === "all"
                      ? "Filter by feedback type"
                      : `Type: ${kindFilter}`
                  }
                >
                  <FeedbackTypeIcon
                    kind={kindFilter === "all" ? "text" : kindFilter}
                    size={14}
                  />
                  <select
                    aria-label="Filter by feedback type"
                    value={kindFilter}
                    onChange={(e) => {
                      setRevealedId(null);
                      setKindFilter(e.currentTarget.value as typeof kindFilter);
                    }}
                  >
                    <option value="all">All types</option>
                    <option value="text">Text</option>
                    <option value="image">Image feedback</option>
                    <option value="voice">Voice</option>
                    <option value="drawing">Drawing</option>
                  </select>
                </label>
              </div>
              <div
                className="rv-filters"
                role="toolbar"
                aria-label="Feedback status"
              >
                <button
                  type="button"
                  aria-pressed={reverted}
                  title="Returned for changes"
                  onClick={() => {
                    setReverted(!reverted);
                    setRevealedId(null);
                    setStatus("all");
                    setShotFilter("all");
                  }}
                >
                  ↩ Reverted
                </button>
                {statuses.map(([value, label]) => (
                  <button
                    type="button"
                    key={value}
                    aria-pressed={status === value}
                    onClick={() => {
                      setRevealedId(null);
                      setReverted(false);
                      setStatus(value);
                    }}
                  >
                    {value !== "all" && (
                      <span className={"rv-filter-status is-" + value}>
                        <FeedbackStatusIcon status={value} size={16} />
                      </span>
                    )}
                    {value === "pending"
                      ? "Active"
                      : value === "complete"
                        ? "Final"
                        : label}
                  </button>
                ))}
              </div>
            </div>
            <section
              className="rv-scroll rv-cards"
              ref={scroller}
              aria-label="Feedback list"
            >
              {shotGroups.map(([shot, items]) => (
                <section key={shot?.id ?? ""} className="rv-shot-group">
                  <h3 className="rv-shot-heading">
                    {shot ? (
                      <button
                        className="sf-jump-shot"
                        type="button"
                        onClick={() => props.onJumpShot?.(shot)}
                        title="Jump to shot"
                      >
                        <ShotLabel name={shot.name} />
                      </button>
                    ) : (
                      "Unknown shot"
                    )}
                  </h3>
                  {items.map((item) => (
                    <FeedbackCard
                      key={item.id}
                      project={project}
                      display={cardDisplay}
                      editRequest={
                        editRequest?.id === item.id
                          ? editRequest.sequence
                          : undefined
                      }
                      informationVisible={allDetails}
                      item={item}
                      ordinal={ordinals.get(item.id) ?? 1}
                      clip={clipsById.get(item.clipId)}
                      draftImage={draftImages[item.id]}
                      setDraftImage={(image) => setDraftImage(item.id, image)}
                      actor={props.actor}
                      directory={props.directory}
                      onHover={item.image ? undefined : props.onHoverFeedback}
                      canManage={(!process.env.KHP_AUTH || allowFeedback) && canManageFeedback(
                        item,
                        props.actor,
                        props.directory,
                      )}
                      drawingBase={
                        item.frameImage ?? bakedAnnotationBase(item, project)
                      }
                      openDiscussion={props.replyThread === item.id}
                      thread={sharedThreads.get(item.id)}
                      sectionId={props.sectionId}
                      getThreadSource={() =>
                        props.sectionId
                          ? feedbackThreadSource(
                              project,
                              item,
                              props.projectId,
                              props.sectionId,
                            )
                          : undefined
                      }
                      flush={props.flush}
                      selected={focused?.id === item.id}
                      autoFocusComposer={!focused?.browsing}
                      edit={edit}
                      notify={notify}
                      open={() => {
                        focus(item.id);
                        seekFeedback(
                          item.id,
                          item.status === "draft" ? "inspector" : "editor",
                        );
                      }}
                      viewImage={setFullImage}
                      voice={voice}
                    />
                  ))}
                </section>
              ))}
              {!filtered.length && (
                <div className="rv-empty">
                  <div className="rv-empty-icon">
                    <MessageSquare />
                    <PencilLine size={11} />
                  </div>
                  <strong>
                    {noFilters ? "No feedback yet" : "No matching feedback"}
                  </strong>
                  <p>
                    {noFilters
                      ? !allowFeedback
                        ? "Feedback posted by reviewers appears here."
                        : project.clips.length
                          ? "Write with T, record with V, or choose Draw to annotate."
                          : "Add a clip to start reviewing."
                      : "Try another shot or status."}
                  </p>
                  {!noFilters && (
                    <button
                      type="button"
                      className="rv-text-link"
                      onClick={resetFilters}
                    >
                      <RotateCcw size={12} />
                      Reset filters
                    </button>
                  )}
                </div>
              )}
            </section>
          </section>
        )}
        {splitPanels && (
          <nav
            className="rv-tabs sf-bottom-tabs"
            style={{ gridRow: 2, gridColumn: 1, alignSelf: "end", zIndex: 3 }}
            aria-label="Lower panel"
          >
            {(["Feedback", "Versions", "Info", "Controls"] as const).map(
              (tab) => (
                <button
                  key={tab}
                  type="button"
                  aria-pressed={bottomPanel === tab}
                  className={bottomPanel === tab ? "is-current" : ""}
                  onClick={() => {
                    if (tab === panel) setPanel(bottomPanel);
                    setBottomPanel(tab);
                  }}
                >
                  {tab}
                </button>
              ),
            )}
          </nav>
        )}
        {splitPanels && (
          <div
            className="rv-panel-divider"
            style={{
              gridRow: 2,
              gridColumn: 1,
              height: 11,
              alignSelf: "start",
            }}
            role="separator"
            tabIndex={0}
            aria-label={`Resize ${panel} and ${bottomPanel} panels`}
            aria-orientation="horizontal"
            aria-controls="review-feedback-pane review-versions-pane"
            aria-valuemin={20}
            aria-valuemax={80}
            aria-valuenow={Math.round(splitShare * 100)}
            aria-valuetext={`${panel} ${Math.round(splitShare * 100)}%, ${bottomPanel} ${Math.round((1 - splitShare) * 100)}%`}
            title="Drag to resize. Arrow keys adjust; double-click resets."
            onPointerDown={(event) => {
              if (event.button !== 0 || !event.isPrimary) return;
              event.preventDefault();
              splitPointer.current = event.pointerId;
              event.currentTarget.setPointerCapture(event.pointerId);
              event.currentTarget.focus({ preventScroll: true });
              setResizingPanels(true);
            }}
            onPointerMove={(event) => {
              if (splitPointer.current === event.pointerId)
                resizePanels(event.clientY);
            }}
            onPointerUp={(event) => {
              if (splitPointer.current !== event.pointerId) return;
              splitPointer.current = null;
              setResizingPanels(false);
              event.currentTarget.releasePointerCapture(event.pointerId);
            }}
            onLostPointerCapture={() => {
              splitPointer.current = null;
              setResizingPanels(false);
            }}
            onDoubleClick={() => setSplitShare(0.55)}
            onKeyDown={(event) => {
              if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key))
                return;
              event.preventDefault();
              setSplitShare((value) =>
                event.key === "Home"
                  ? 0.2
                  : event.key === "End"
                    ? 0.8
                    : Math.max(
                        0.2,
                        Math.min(
                          0.8,
                          value + (event.key === "ArrowDown" ? 0.05 : -0.05),
                        ),
                      ),
              );
            }}
          >
            <GripHorizontal size={16} aria-hidden="true" />
          </div>
        )}
        {(panel === "Versions" ||
          (splitPanels && bottomPanel === "Versions")) && (
          <section
            className="rv-panel-section rv-versions-section"
            id="review-versions-pane"
            aria-label="Versions panel"
            style={
              splitPanels
                ? { gridRow: panel === "Versions" ? 1 : 3 }
                : undefined
            }
          >
            {splitPanels && (
              <h2 className="rv-panel-heading">
                <History size={14} />
                Versions <span>{selectedClip?.versions.length ?? 0}</span>
              </h2>
            )}
            <VersionsPanel
              project={project}
              clip={displayClip}
              edit={edit}
              author={author}
              actor={props.actor}
              pick={props.pick}
              readOnly={props.readOnly}
              onCompare={props.onCompareVersions}
              onVersionSelected={props.onVersionSelected}
              onPreview={props.onPreviewVersion}
              previewVersionId={props.previewVersionId}
              comparisonMode={props.comparisonMode}
              comparisonSelection={props.comparisonSelection}
              onCompareMode={props.onCompareMode}
              onClearPreview={props.onClearPreview}
              onVersionVisibility={props.onVersionVisibility}
              onComparisonChange={props.onComparisonChange}
              onFeedback={(id: string) => {
                setSplitPanels(true);
                setPanel("Versions");
                setBottomPanel("Feedback");
                resetFilters();
                setFocused({ id, browsing: true });
                setRevealedId(id);
                pendingScroll.current = id;
                setEditRequest({ id, sequence: Date.now() });
                props.onFocusFeedback?.(id);
                props.onShowInspector();
              }}
            />
          </section>
        )}
        {(panel === "Controls" ||
          (splitPanels && bottomPanel === "Controls")) && (
          <section
            className="rv-scroll"
            style={{
              gridRow: splitPanels ? (panel === "Controls" ? 1 : 3) : undefined,
              minHeight: 0,
              overflow: "auto",
            }}
          >
            {props.controlsContent}
          </section>
        )}
        {(panel === "Info" || (splitPanels && bottomPanel === "Info")) && (
          <section
            className="rv-panel-section rv-info-section"
            aria-label="Shot information and adjustments"
            style={
              splitPanels ? { gridRow: panel === "Info" ? 1 : 3 } : undefined
            }
          >
            {splitPanels && <h2 className="rv-panel-heading">Info</h2>}
            <div className="rv-info-unified">
              <InfoPanel
                project={project}
                clip={displayClip}
                multiple={selected.length > 1}
                edit={edit}
                author={author}
                pick={props.pick}
                onVersionSelected={props.onVersionSelected}
                readOnly={props.readOnly}
                actor={props.actor}
              />
              {props.infoContent}
            </div>
          </section>
        )}
      </div>
      {props.overlayHost &&
        createPortal(
          <DrawingSurface
            allowFeedback={allowFeedback && drawMode}
            brush={brush}
            authorId={props.actor.id}
            videoRef={props.videoRef}
            activeClip={activeClip}
            time={time}
            author={author}
            focused={project.feedback.find((f) => f.id === focused?.id)}
            project={project}
            pendingAnnotations={props.pendingAnnotations}
            postStroke={captionStroke}
            pause={props.pause}
            focus={focus}
            notify={notify}
          />,
          props.overlayHost,
        )}
      {drawMode &&
        (!props.sidebarVisible ||
          (panel !== "Feedback" &&
            (!splitPanels || bottomPanel !== "Feedback"))) &&
        props.composerControlsHost &&
        createPortal(
          <div
            className="rv-docked-drawing"
            role="group"
            aria-label="Draw feedback controls"
          >

            <BrushControls brush={brush} change={setBrush} />
                  <textarea
                    className="sf-drawing-caption"
                    rows={2}
                    maxLength={2000}
                    aria-label="Drawing feedback text"
                    placeholder="Optional note · Enter to send"
                    onKeyDown={e=>{
                      if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){
                        e.stopPropagation();e.preventDefault();submit53()
                      }
                    }}
                    value={drawTarget?.text ?? caption}
                    onChange={(e) => {
                      const text = e.target.value;
                      setCaption(text);
                      drawingDraft.current.text = text;
                      drawingDraft.current.dirty = !drawTarget;
                      if (drawTarget) saveCaption(drawTarget.id, text);
                    }}
                  />
            <button type="button" onClick={() => setDrawMode(false)}>
              Close tools
            </button>
          </div>,
          props.composerControlsHost,
        )}
      {fullImage && (
        <ImageViewer id={fullImage} close={() => setFullImage(null)} />
      )}
    </aside>
  );
}
