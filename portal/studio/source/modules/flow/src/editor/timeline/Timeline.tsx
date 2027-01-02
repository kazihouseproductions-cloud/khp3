import {MarkerFields,markerFields} from "./MarkerFields"
import {Title59} from '../../../Title59'
import {rangeBoundary,type TimelineRange} from "./range"
import {lower} from "./connections"
import { toolKeys } from "../project/toolKeys";
import {
  Eye,
  EyeOff,
  Film,
  LockKeyhole,
  LockKeyholeOpen,
  Plus,
  Upload,
  MousePointer2,
  Slice,
  Hand, Link2, X,
  ScanLine,
  BetweenVerticalEnd,
  Volume2,
  VolumeX,
  RectangleHorizontal,
  MoveHorizontal,
  Magnet,
  MoreHorizontal,
  Columns2,
} from "lucide-react";
import {
  type CSSProperties,
  type DragEvent,
  Fragment,
  type PointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { readClipSpec, writeClipSpec } from "../project/clipSpecs";
import {
  stageColor,
  stageLabel,
  shotCode,
  stageDefinitions,
  feedbackTimelineTime,
} from "../project/workflow";
import Filmstrip from "./Filmstrip";
import TransitionHandles from "./TransitionHandles";
import { stackVersions } from "./timelinePresentation";
import { SequenceDialog } from "./SequenceDialog";
import VersionLanes from "./VersionLanes";
import FeedbackMarker from "./FeedbackMarker";
import {
  horizontalTimelineWheel,
  timelineHighlight,
  type HighlightStyle,
  type TimelinePerson,
  type FeedbackMarkerMode,
  type VersionDisplay,
} from "./timelinePresentation";
import { sceneColor } from "./sceneColors";
import { departmentTextColor } from "../review/feedbackDepartments";
import {
  deleteTimelineSelection,
  freeDragTarget,
  snappedCutTime,
  magneticDragTarget,
  mediaDragTarget,
  mediaDragType,
  liftClip, moveTimelineSelection,
  readMediaDragPayload,
  selectFromPlayhead,
  timelineActionAllowed,
  type TimelineTool,
} from "./timelineInteraction";
import { intakePosition } from "../media/mediaPlan";
import { activateVersion } from "../project/activateVersion";
import {
  type Clip,
  type Command,
  currentVersion,
  type DropTarget,
  type Edit,
  type Feedback,
  type Layer,
  type Project,
  type ReviewStatus,
  timecode,
} from "../project/types";
import { timelinePins } from "../review/reviewCommon";
import { DesignIcon, editTools } from "../ui/DesignIcon";
import InlineName from "../ui/InlineName";
import ClipTrimHandles from "./ClipTrimHandles";
import LayerMenu from "./LayerMenu";
import Overview from "./Overview";
import SlipClip, { type SlipPreview } from "./SlipClip";
import {
  type ClipDrag,
  checkTracks,
  clipDragTarget,
  clipRange,
  closeTimelineGap,
  moveGap,
  resizeEmptyGap,
  commandReason,
  deleteClips,
  editRange,
  end,
  fitBlocks,
  fps,
  frame,
  insertEmptyCell,
  insertGapAt,
  makeRoom,
  maxSlipFrames,
  rearrange,
  shotColumns,
  slip,
  snapAll,
  swapWithNeighbor,
} from "./timelineEdits";
import { previewTrim, trimTimelineClip } from "./trim";
import { pointerDrag, type DragPointer } from "./pointerDrag";
import "./timeline.css";
import { uploaderLabel, useOverviewPalette } from "./useOverviewPalette";
import { useTimelineNavigation } from "./useTimelineNavigation";

export type TimelineProps = {
  range:TimelineRange|null;
  onRange:(range:TimelineRange|null)=>void;
  onShareRange:(range:TimelineRange)=>void;
  onStoryClip?:(filename:string)=>boolean;
  project: Project;
  pendingPins: Feedback[];
  filteredIds?: string[] | null;
  hoverNote?: string | null;
  paletteScope?: { projectId: string; actorId: string };
  edit: Edit;
  selected: string[];
  select: (ids: string[]) => void;
  time: number;
  seek: (t: number) => void;
  playing: boolean;
  play: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onImport: (files: File[], target: DropTarget) => void;
  pick: (target: DropTarget) => void;
  notify: (s: string) => void;
  author: string;
  onPin: (id: string) => void;
  commandRef: RefObject<((cmd: Command) => void) | null>;
  revealTimeRef: RefObject<((time: number) => void) | null>;
  snap: boolean;
  setSnap: (v: boolean) => void;
  handTool: boolean;
  toggleHandTool: () => void;
  onSlipPreview: (preview: SlipPreview | null) => void;
  onToggleClipVisibility: (clip: Clip) => void;
  onActiveLayer?: (layerId: string) => void;
  readOnly?: boolean;
  tool?: TimelineTool;
  onToolChange?: (tool: TimelineTool) => void;
  magnetic?: boolean;
  onMagneticChange?: (value: boolean) => void;
  highlightClipIds?: string[];
  dimUnhighlighted?: boolean;
  information?: "minimal" | "standard" | "detailed";
  showFeedbackLabels?: boolean;
  onCompareClip?: (id: string) => void;
  onInsertMedia?: (
    mediaId: string,
    target: DropTarget,
    sourceRange?: { in: number; out: number },
  ) => void;
  reviewMode?: boolean;
  versionDisplay?: VersionDisplay;
  hiddenVersions?: string[];
  stackMethod?: VersionDisplay;
  onNavigateClip?: (direction: number) => void;
  onTrimFrame?: (
    data: {
      id?: string;
      poster?: string;
      at: number;
      amount: number;
      length: number;
      side: string;
    } | null,
  ) => void;
  onAddNote?: () => void;
  onVersionDisplayChange?: (display: VersionDisplay) => void;
  versionStage?: string;
  onVersionStageChange?: (stage: string) => void;
  feedbackMarkerMode?: FeedbackMarkerMode;
  onFeedbackMarkerModeChange?: (mode: FeedbackMarkerMode) => void;
  showFeedbackMarkers?: boolean;
  onShowFeedbackMarkersChange?: (show: boolean) => void;
  onInformationChange?: (level: "minimal" | "standard" | "detailed") => void;
  onPreviewVersion?: (clipId: string, versionId: string) => void;
  previewVersionId?: string;
  onVersionVisibility?: (
    clipId: string,
    versionId: string,
    visible: boolean,
  ) => void;
  highlightStyles?: HighlightStyle[];
  directory?: readonly TimelinePerson[];
  onFeedbackStatusChange?: (id: string, status: ReviewStatus) => void;
  canApproveFeedback?: boolean;
  canCompleteFeedback?: boolean;
};

const mainTools: Command[] = [
  "delete",
  "undo",
  "redo",
  "split",
  "trim-left",
  "trim-right",
  "add-left",
  "add-right",
  "rearrange",
];
const zoomSteps = [0.125, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8];
type Rect = { x: number; y: number; w: number; h: number };
type PinGroup = { x: number; pins: Feedback[] };
const styleVar = (name: string, value: string | number) =>
  ({ [name]: value }) as CSSProperties;

function pinGroups(
  clips: Clip[],
  feedback: Feedback[],
  scale: number,
  minimumGap = 15,
): PinGroup[] {
  const groups: PinGroup[] = [];
  for (const { time, item } of timelinePins(clips, feedback)) {
    const x = time * scale;
    const last = groups.at(-1);
    if (last && Math.abs(last.x - x) < minimumGap) last.pins.push(item);
    else groups.push({ x, pins: [item] });
  }
  return groups;
}

export default function Timeline(props: TimelineProps) {
  const {
    project,
    pendingPins,
    edit: applyEdit,
    selected,
    select,
    time,
    seek,
    playing,
    undo,
    redo,
    canUndo,
    canRedo,
    onImport,
    pick,
    notify,
    author,
    onPin,
    commandRef,
    revealTimeRef,
    snap,
    setSnap,
    handTool,
    onActiveLayer,
    onSlipPreview,
    onToggleClipVisibility,
    readOnly: requestedReadOnly = false,
    reviewMode = false,
    versionDisplay = "off",
    information = "standard",
    showFeedbackLabels = true,
  } = props;
  const readOnly = requestedReadOnly || reviewMode;
  const [localMarkerMode, setLocalMarkerMode] =
    useState<FeedbackMarkerMode>("author");
  const [title59,showTitle]=useState(null)
  const [localShowMarkers, setLocalShowMarkers] = useState(true);
  const markerMode = props.feedbackMarkerMode ?? localMarkerMode;
  const fields=markerFields(markerMode)
  const showMarkers = props.showFeedbackMarkers ?? localShowMarkers;
  const [localTool, setLocalTool] = useState<TimelineTool>("select");
  const [localMagnetic, setLocalMagnetic] = useState(true);
  const activeTool = readOnly ? "select" : (props.tool ?? localTool);
  const magnetic = true;
  const highlights = new Set(props.highlightClipIds ?? []);
  const highlightStyles = props.highlightStyles ?? ["color"];
  function changeTool(tool: TimelineTool) {
    if (handTool) props.toggleHandTool();
    setLocalTool(tool);
    props.onToolChange?.(tool);
  }
  const rangeOrigin=useRef<number|null>(null)
  const range=props.range
  const ranging=activeTool==="range"&&!handTool
  useEffect(()=>{
    if(!range&&!ranging)return
    function escape(e:KeyboardEvent){
      if(e.key==="Escape"&&!(e.target as Element)?.closest?.("input,textarea,select,[contenteditable=true]")){
        props.onRange(null)
        if(ranging)changeTool("select")
      }
    }
    function outside(e:globalThis.PointerEvent){
      if(process.env.KHP_AUTH && (e.target as Element).closest(".sf36export,.sf-header button"))return
      if(range&&!(e.target as Element).closest(".sf-range-bar,.sf-range-input,.sf-range-export,.deskLink,.deskMoment,.sft-tool-button"))props.onRange(null)
    }
    window.addEventListener("keydown",escape)
    document.addEventListener("pointerdown",outside,true)
    return ()=>{window.removeEventListener("keydown",escape);document.removeEventListener("pointerdown",outside,true)}
  })
  const pinTime=useRef<number|null>(null)
  function groupClips(clear=false){
    const id=crypto.randomUUID()
    edit("Clip group",clear?"Ungroup clips":"Group clips",p=>{
      const groups=new Set(p.clips.filter(c=>selected.includes(c.id)&&c.groupId).map(c=>c.groupId))
      for(const c of p.clips)if(selected.includes(c.id)||groups.has(c.groupId)){
        if(p.layers.find(l=>l.id===c.layerId)?.locked)throw Error("Unlock this track first.")
        if(clear)delete c.groupId;else c.groupId=id
      }
    })
  }
  useEffect(()=>{
    function shortcut(e:KeyboardEvent){
      if(readOnly||e.repeat||!selected.length||(e.target as Element)?.closest?.("input,textarea,select,[contenteditable=true]"))return
      const key=e.key.toLowerCase()
      if(key==="g"&&(e.metaKey||e.ctrlKey)){e.preventDefault();e.stopImmediatePropagation();if(selected.length>1||e.shiftKey)groupClips(e.shiftKey)}
      if(key==="l"&&e.shiftKey&&magnetic){
        e.preventDefault();e.stopImmediatePropagation()
        const at=time
        edit("Move pin","Changed clip connection",p=>{
          for(const c of p.clips)if(c.layerId!=="parent"&&selected.includes(c.id)&&at>=c.start&&at<c.start+c.length&&!p.layers.find(l=>l.id===c.layerId)?.locked){
            c.anchorOffset=at-c.start
            if(!lower(p,c))throw Error("Choose a point over Timeline 1.")
          }
        })
      }
    }
    window.addEventListener("keydown",shortcut,true)
    return ()=>window.removeEventListener("keydown",shortcut,true)
  })
  function changeMagnetic(value: boolean) {
    setLocalMagnetic(value);
    props.onMagneticChange?.(value);
  }
  function edit(...args: Parameters<Edit>) {
    if (!timelineActionAllowed(readOnly, "command")) {
      notify("Switch to Edit mode to change the timeline.");
      return false;
    }
    try {
      return applyEdit(...args);
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "The timeline edit could not be applied.",
      );
      return false;
    }
  }
  const [layerId, chooseLayer] = useState("parent");
  const [numbering, setNumbering] = useState<{
    ids: string[];
    rename: boolean;
  } | null>(null);
  const [above, setAbove] = useState(false),
    [currentOnly, setCurrentOnly] = useState(false),
    [linked, setLinked] = useState(true);
  const [stackMode, setStackMode] = useState(""),
    [days, setDays] = useState(2);
  const [fades, setFades] = useState(true);
  const [large, setLarge] = useState(false);
  const [customScale, setCustomScale] = useState<number | null>(null);
  const [zoom, setZoom] = useState(4);
  const [fitToView, setFitToView] = useState(false);
  const [dropScale, setDropScale] = useState<{
    duration: number;
    sequence?: string;
    span: number;
  } | null>(null);
  const [viewport, setViewport] = useState(760);
  const [scroll, setScroll] = useState(0);
  const palette = useOverviewPalette(
    props.paletteScope?.projectId,
    props.paletteScope?.actorId,
  );
  const [layerMenu, setLayerMenu] = useState<{
    id: string;
    trigger: HTMLButtonElement;
  } | null>(null);
  const [pinMenu, setPinMenu] = useState("");
  const [slipClip, setSlipClip] = useState("");
  const [slipDock, setSlipDock] = useState<HTMLDivElement | null>(null);
  const [dragTarget, setDragTarget] = useState<DropTarget | null>(null);
  const [dragging, setDragging] = useState(false);
  const [incomingMedia, setIncomingMedia] = useState(false);
  const incomingMediaRef = useRef(false);
  const [fileCount, setFileCount] = useState(1);
  const [rect, setRect] = useState<Rect | null>(null);
  const [bladeGuide, setBladeGuide] = useState<{
    id: string;
    time: number;
  } | null>(null);
  const movingHole = useRef(false);
  const [selectedGap, setSelectedGap] = useState<{
    layerId: string;
    start: number;
    end: number;
  } | null>(null);
  const [trimPreview, setTrimPreview] = useState<{
    id: string;
    clips: Clip[];
  } | null>(null);
  const timeline = useRef<HTMLElement>(null);
  const board = useRef<HTMLElement>(null);
  const followPlayhead = useRef(true);
  const sheet = useRef<HTMLDivElement>(null);
  const anchor = useRef("");
  const dragged = useRef<ClipDrag | null>(null);
  const clipPointer = useRef<{
    pointer: number;
    x: number;
    y: number;
    capture: HTMLElement;
    clipId: string;
    shiftKey: boolean;
    ctrlKey: boolean;
    metaKey: boolean;
  } | null>(null);
  const pointerTracker = useRef<ReturnType<typeof pointerDrag> | null>(null);
  const pointerCallbacks = useRef<Parameters<typeof pointerDrag>[2]>(() => ({
    start() {},
    move() {},
    drop() {},
    click() {},
    cancel() {},
  }));
  const suppressClipClick = useRef(false);
  const centerFootprint = useRef<Clip | null>(null);
  const lastHover = useRef<{
    layer: string;
    newLayer: boolean;
    time: number;
    target: DropTarget | null;
  } | null>(null);
  const selection = useRef<{
    pointer: number;
    x: number;
    y: number;
    ids: string[];
    moved: boolean;
    layer: string;
  } | null>(null);
  const uid = useId();
  const current =
    project.clips.find(
      (c) => c.layerId === layerId && selected.includes(c.id),
    ) ?? project.clips.find((c) => selected.includes(c.id));
  const activeLayer =
    current?.layerId ??
    (project.layers.some((l) => l.id === layerId) ? layerId : "parent");
  useEffect(() => {
    onActiveLayer?.(activeLayer);
  }, [activeLayer, onActiveLayer]);
  const layers = [...project.layers].reverse();
  const parents = useMemo(() => shotColumns(project.clips), [project.clips]);
  const shortcuts = toolKeys(project);
  const gesture = dragged.current;
  const dragId = gesture?.id;
  const groupDrag = !!gesture && gesture.ids.length > 1;
  const duration = project.clips.reduce((sum, c) => Math.max(sum, end(c)), 0);
  const trailingSpace = Math.max(0.25, Math.min(15, duration * 0.18));
  const [clipHeight,setClipHeight]=useState(()=>+localStorage.sfHeight36||0)
  const copies=useRef(new Map<string,{width:number;height:number;x:number;y:number}>())
  const grip=useRef({x:0,y:0})
  const ghostPosition=useRef("")
  const ghostRef = useRef<HTMLDivElement>(null);
  const [showVersion, setShowVersion] = useState(true);
  const [bare, setBare] = useState(false);
  const [codes, setCodes] = useState(localStorage.codes46!=='no');
  useEffect(()=>{localStorage.codes46=codes?'yes':'no';window.dispatchEvent(new Event('codes46'))},[codes])
  const committedSpan = duration
    ? frame(duration + (fitToView ? 0.25 : Math.max(2, trailingSpace)))
    : 12;
  const labelWidth = Math.round(Math.max(112, Math.min(148, viewport * 0.13)));
  const gutter = labelWidth;
  const usableWidth = Math.max(150, viewport - gutter - 1);
  const scaleSpan =
    dropScale?.duration === duration &&
    dropScale.sequence === project.activeSequenceId
      ? dropScale.span
      : committedSpan;
  const fitScale = usableWidth / scaleSpan;
  const scale = fitToView
    ? fitScale
    : Math.max(fitScale, customScale ?? 80 * zoomSteps[zoom]);
  const cursorX = useRef<number | null>(null);
  const zoomAnchor = useRef<{ at: number; x: number } | null>(null);
  function anchorZoom() {
    const el = board.current;
    if (!el) return;
    const px = time * scale - el.scrollLeft;
    const x =
      cursorX.current ?? (px >= 0 && px <= usableWidth ? px : usableWidth / 2);
    zoomAnchor.current = { at: (el.scrollLeft + x) / scale, x };
    followPlayhead.current = false;
  }
  useLayoutEffect(() => {
    const a = zoomAnchor.current;
    if (a && board.current) {
      board.current.scrollLeft = Math.max(0, a.at * scale - a.x);
      zoomAnchor.current = null;
    }
  }, [scale]);
  function resizeWindow(e: React.PointerEvent, side: string) {
    e.stopPropagation();
    e.preventDefault();
    const el = e.currentTarget as HTMLElement,
      track = el.closest(".sft-scroll-strip")!;
    const start = e.clientX,
      perPixel = scaleSpan / track.getBoundingClientRect().width;
    const a = scroll / scale,
      b = Math.min(scaleSpan, a + usableWidth / scale),
      min = Math.min(scaleSpan, usableWidth / Math.max(640, fitScale));
    followPlayhead.current = false;
    el.setPointerCapture(e.pointerId);
    el.onpointermove = (ev) => {
      const delta = (ev.clientX - start) * perPixel;
      const lo =
        side === "left"
          ? Math.max(0, Math.min(a + delta, b - min))
          : side === "pan"
            ? Math.max(0, Math.min(a + delta, scaleSpan - (b - a)))
            : a;
      const hi =
        side === "right"
          ? Math.min(scaleSpan, Math.max(b + delta, a + min))
          : side === "pan"
            ? lo + b - a
            : b;
      const next = usableWidth / (hi - lo);
      setCustomScale(next);
      setFitToView(hi - lo >= scaleSpan - 0.00001);
      requestAnimationFrame(() => {
        if (board.current) board.current.scrollLeft = lo * next;
      });
    };
    el.onlostpointercapture = () => {
      el.onpointermove = null;
    };
  }
  const dropPreview = useMemo(() => {
    if (!dragTarget || dragTarget.kind === "new-layer" || !project.clips.length)
      return null;
    if (!gesture && dragTarget.kind === "version") return null;
    const clips = project.clips.map((clip) => ({ ...clip }));
    const draft = { ...project, clips };
    try {
      // Keep the committed edit visible until pointer release.
      if (gesture) return null;
      const length = Math.max(1 / fps, frame(80 / scale));
      const placement = intakePosition(draft, dragTarget);
      const start = magnetic && !readOnly ? placement.start : dragTarget.time;
      const block = placement.block;
      const child = dragTarget.layerId !== "parent";
      if (child && !block) return null;
      const slot: Clip = {
        ...clips[0],
        id: "file-preview",
        layerId: dragTarget.layerId,
        parentId: child ? (block?.parent.id ?? null) : null,
        start,
        length,
      };
      if (magnetic && !readOnly && !incomingMedia)
        makeRoom(
          draft,
          dragTarget.layerId,
          start,
          length,
          author,
          block?.parent.id,
        );
      draft.clips = [...clips, slot];
      if (incomingMedia && magnetic && !child) {
        slot.start = Math.max(0, ...clips.map(end));
        moveTimelineSelection(
          draft,
          slot.id,
          dragTarget,
          author,
          [slot.id],
          true,
        );
        return {
          clips: draft.clips.filter((clip) => clip.id !== slot.id),
          fileSlot: draft.clips.find((clip) => clip.id === slot.id) ?? slot,
        };
      }
      if (!magnetic || readOnly || incomingMedia) draft.allowOverlap = true;
      if (!draft.allowOverlap) fitBlocks(draft, author);
      checkTracks(draft);
      return {
        clips,
        fileSlot: slot,
      };
    } catch {
      return null;
    }
  }, [
    project,
    dragTarget,
    gesture,
    author,
    scale,
    magnetic,
    readOnly,
    incomingMedia,
  ]);
  const layoutClips = dropPreview?.clips ?? trimPreview?.clips ?? project.clips;
  const fileSlot = dropPreview?.fileSlot;
  const layoutColumns = useMemo(
    () => shotColumns(fileSlot ? [...layoutClips, fileSlot] : layoutClips),
    [fileSlot, layoutClips],
  );
  const previewClip =
    dragId && dropPreview
      ? layoutClips.find((c) => c.id === dragId)
      : undefined;
  const sourceClip = previewClip && project.clips.find((c) => c.id === dragId);
  const span =
    (dropPreview?.clips ?? trimPreview?.clips)?.reduce(
      (last, clip) => Math.max(last, end(clip)),
      Math.max(committedSpan, scaleSpan, fileSlot ? end(fileSlot) : 0),
    ) ?? Math.max(committedSpan, scaleSpan);
  const width = Math.max(usableWidth, Math.round(span * scale));
  const tick =
    [
      1 / 24,
      1 / 12,
      0.25,
      0.5,
      1,
      2,
      5,
      10,
      15,
      30,
      60,
      120,
      300,
      600,
      1800,
      3600,
    ].find((s) => s * scale >= 65) ?? Math.max(3600, Math.ceil(span / 10));
  const firstTick = Math.max(0, Math.floor(scroll / scale / tick) - 1);
  const lastTick = Math.min(
    Math.ceil(span / tick),
    Math.ceil((scroll + usableWidth) / scale / tick) + 1,
  );
  const ticks = Array.from(
    { length: Math.max(0, lastTick - firstTick + 1) },
    (_, i) => (i + firstTick) * tick,
  );
  const selectedSlip =
    !readOnly &&
    activeTool === "slip" &&
    current &&
    selected.length === 1 &&
    !project.layers.find((layer) => layer.id === current.layerId)?.locked &&
    maxSlipFrames(current) > 0
      ? current
      : undefined;
  useEffect(() => {
    if (slipClip && !selectedSlip) setSlipClip("");
  }, [selectedSlip, slipClip]);
  const menuLayer = project.layers.find((l) => l.id === layerMenu?.id);
  const scrollMax = Math.max(0, width - usableWidth);

  useEffect(() => {
    const el = board.current;
    if (!el) return;
    const resize = new ResizeObserver(() => setViewport(el.clientWidth));
    resize.observe(el);
    return () => resize.disconnect();
  }, []);
  useEffect(() => {
    const root = timeline.current;
    const tracks = board.current;
    if (!root || !tracks) return;
    function pan(event: WheelEvent) {
      if (
        (event.ctrlKey || event.metaKey) &&
        tracks?.contains(event.target as Node)
      ) {
        event.preventDefault();
        return;
      }
      if (
        !tracks ||
        event.defaultPrevented ||
        !event.cancelable ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        (event.target instanceof Element &&
          event.target.closest(
            "dialog, [popover], .sft-slip-controls, .sft-pin-list, .sft-feedback-card, select, textarea, input:focus:not([type=range])",
          )) ||
        tracks.scrollWidth <= tracks.clientWidth + 1
      )
        return;
      const mode = event.deltaMode;
      if (
        !horizontalTimelineWheel(
          event.deltaX,
          event.deltaY,
          event.shiftKey,
          tracks.scrollHeight > tracks.clientHeight + 1,
        )
      )
        return;
      const delta =
        Math.abs(event.deltaX) > Math.abs(event.deltaY)
          ? event.deltaX
          : event.deltaY;
      if (!delta) return;
      event.preventDefault();
      let step = 1;
      if (mode === WheelEvent.DOM_DELTA_LINE)
        step = parseFloat(getComputedStyle(tracks).lineHeight) || 16;
      else if (mode === WheelEvent.DOM_DELTA_PAGE) step = tracks.clientWidth;
      else step = tracks.offsetWidth / tracks.getBoundingClientRect().width;
      const before = tracks.scrollLeft;
      tracks.scrollLeft += delta * step;
      if (tracks.scrollLeft !== before) followPlayhead.current = false;
    }
    root.addEventListener("wheel", pan, { passive: false });
    return () => root.removeEventListener("wheel", pan);
  }, []);
  useEffect(() => {
    if (playing) followPlayhead.current = true;
  }, [playing]);
  const revealTime = useCallback(
    (at: number) => {
      const el = board.current;
      if (!el) return;
      const x = at * scale;
      if (x < el.scrollLeft || x > el.scrollLeft + usableWidth - 12)
        el.scrollLeft = Math.max(0, x - usableWidth * 0.22);
    },
    [scale, usableWidth],
  );
  useImperativeHandle(revealTimeRef, () => revealTime, [revealTime]);
  useEffect(() => {
    if (playing && followPlayhead.current) revealTime(time);
  }, [playing, time, revealTime]);

  function command(cmd: Command) {
    if (readOnly) {
      notify("Switch to Edit mode to change the timeline.");
      return;
    }
    if (cmd === "delete" && selectedGap) {
      edit("Close gap", "Closed an empty timeline gap", (p) =>
        closeTimelineGap(
          p,
          selectedGap.layerId,
          selectedGap.start,
          selectedGap.end,
          author,
        ),
      );
      setSelectedGap(null);
      return;
    }
    const reason = commandReason(
      cmd,
      project,
      selected,
      time,
      canUndo,
      canRedo,
      activeLayer,
    );
    if (reason) {
      notify(reason);
      return;
    }
    if (cmd === "undo") return undo();
    if (cmd === "redo") return redo();
    if (cmd === "snap") return setSnap(!snap);
    if ((cmd === "swap-left" || cmd === "swap-right") && current) {
      const shot =
        project.clips.find((c) => c.id === current.parentId) ?? current;
      const side = cmd === "swap-left" ? "left" : "right";
      return edit(
        "Move clip",
        selected.length > 1
          ? `Swapped the selection to the ${side}`
          : `Swapped ${shot.name} with the shot on its ${side}`,
        (p) => swapWithNeighbor(p, selected, cmd, author),
        false,
        current.id,
      );
    }
    if (cmd === "add-left" || cmd === "add-right") {
      const side = cmd === "add-left" ? "left" : "right";
      return edit(
        "Insert cell",
        `Inserted an empty cell on the ${side}`,
        (draft) => {
          const cell = insertEmptyCell(
            draft,
            current?.id,
            side,
            time,
            author,
            activeLayer,
          );
          chooseLayer(cell.layerId);
          select([cell.id]);
        },
      );
    }
    if (cmd === "slip" && current) {
      setSlipClip(selectedSlip ? "" : current.id);
      changeTool(selectedSlip ? "select" : "slip");
      return;
    }
    if (cmd === "delete") {
      const count = project.clips.filter(
        (c) =>
          selected.includes(c.id) ||
          (c.parentId && selected.includes(c.parentId)),
      ).length;
      return edit(
        "Delete",
        `Deleted ${count} clip${count === 1 ? "" : "s"}`,
        (p) => deleteTimelineSelection(p, selected, author, magnetic, readOnly),
        count > 1,
      );
    }
    if (cmd === "magnet")
      return edit("Snap All", "Closed gaps between selected clips", (p) =>
        snapAll(p, selected, author),
      );
    if (cmd === "rearrange")
      return edit(
        "Rearrange",
        "Rearranged shot blocks by parent filename",
        (p) => rearrange(p, selected, author),
      );
    if (
      (cmd === "split" || cmd === "trim-left" || cmd === "trim-right") &&
      current
    )
      edit(
        editTools[cmd][1],
        `${editTools[cmd][1]} · ${current.name}`,
        (p) =>
          cmd === "split"
            ? editRange(p, current.id, cmd, time, author)
            : trimTimelineClip(
                p,
                current.id,
                cmd === "trim-left" ? "left" : "right",
                time - (cmd === "trim-left" ? current.start : end(current)),
                author,
                magnetic,
              ),
        false,
        current.id,
      );
  }
  useEffect(() => {
    commandRef.current = command;
    return () => {
      commandRef.current = null;
    };
  });
  function commandButton(cmd: Command, showLabel = false) {
    const [icon, name] = editTools[cmd];
    const reason = readOnly
      ? "Switch to Edit mode to change the timeline."
      : cmd === "delete" && selectedGap
        ? ""
        : commandReason(
            cmd,
            project,
            selected,
            time,
            canUndo,
            canRedo,
            activeLayer,
          );
    const isSnap = cmd === "snap";
    return (
      <span
        key={cmd}
        className="sft-command-wrap"
        title={reason ? `${name} · ${reason}` : name}
      >
        <button
          type="button"
          className={`sft-icon sft-cmd-${cmd} ${(isSnap && snap) || (cmd === "slip" && selectedSlip) ? "sft-toggled" : ""}`}
          aria-label={name}
          aria-pressed={
            isSnap ? snap : cmd === "slip" ? !!selectedSlip : undefined
          }
          disabled={!!reason}
          onClick={(event) => {
            command(cmd);
            event.currentTarget.closest("details")?.removeAttribute("open");
          }}
        >
          <DesignIcon name={icon} />
          {showLabel && <span>{name}</span>}
        </button>
      </span>
    );
  }
  function selectionForClip(
    c: Clip,
    mod: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean },
    forDrag = false,
  ) {
    if(forDrag){
      const ids=selected.includes(c.id)?selected:[c.id]
      const groups=new Set(project.clips.filter(x=>ids.includes(x.id)&&x.groupId).map(x=>x.groupId))
      if(groups.size)return project.clips.filter(x=>ids.includes(x.id)||groups.has(x.groupId)).map(x=>x.id)
    }
    if (forDrag && selected.includes(c.id)) return selected;
    const additive = mod.ctrlKey || mod.metaKey;
    const fromId = selected.includes(anchor.current)
      ? anchor.current
      : selected[0];
    const from = project.clips.find((item) => item.id === fromId);
    if (mod.shiftKey && from) {
      anchor.current = from.id;
      const ids = clipRange(project, from, c);
      return additive ? [...new Set([...selected, ...ids])] : ids;
    }
    if (
      forDrag &&
      !additive &&
      selected.length > 1 &&
      project.clips.some(
        (item) =>
          selected.includes(item.id) &&
          (item.parentId ?? item.id) === (c.parentId ?? c.id),
      )
    )
      return selected;
    if (additive && selected.includes(c.id)) {
      const ids = selected.filter((id) => id !== c.id);
      anchor.current = ids.at(-1) ?? "";
      return ids;
    }
    anchor.current = c.id;
    return additive ? [...selected, c.id] : [c.id];
  }
  function selectClip(
    c: Clip,
    mod: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean },
  ) {
    chooseLayer(c.layerId);
    select(selectionForClip(c, mod));
    setSelectedGap(null);
  }
  function addLayerAbove(layerId: string) {
    if (readOnly) return;
    const id = crypto.randomUUID();
    edit("Layer", "Added a new layer", (p) => {
      const i = p.layers.findIndex((l) => l.id === layerId);
      if (i < 0) throw Error("The destination layer no longer exists.");
      p.layers.splice(i + 1, 0, {
        id,
        name: "Timeline " + (p.layers.length + 1),
        independent: true,
        visible: true,
        locked: false,
      });
    });
    select([]);
    chooseLayer(id);
  }
  function toggleLayer(l: Layer, key: "visible" | "locked") {
    edit(
      "Layer",
      `${key === "locked" ? (l.locked ? "Unlocked" : "Locked") : l.visible ? "Hid" : "Showed"} ${l.name}`,
      (p) => {
        const layer = p.layers.find((item) => item.id === l.id);
        if (layer) layer[key] = !layer[key];
      },
    );
  }
  function point(clientX: number, clientY: number) {
    const el = sheet.current;
    if (!el) return { x: 0, y: 0 };
    const bounds = el.getBoundingClientRect();
    const toLayout = bounds.width ? el.offsetWidth / bounds.width : 1;
    return {
      x: (clientX - bounds.left) * toLayout,
      y: (clientY - bounds.top) * toLayout,
    };
  }
  function timeAt(clientX: number) {
    return Math.min(
      span,
      Math.max(0, frame((point(clientX, 0).x - gutter) / scale)),
    );
  }
  useTimelineNavigation(board, handTool, gutter, followPlayhead, (clientX) => {
    let at = Math.min(duration, timeAt(clientX));
    if (snap) {
      let distance = 16;
      for (const c of project.clips)
        for (const edge of [c.start, end(c)]) {
          const d = Math.abs(edge - timeAt(clientX)) * scale;
          if (d < distance) {
            at = edge;
            distance = d;
          }
        }
    }
    seek(at);
    return at >= duration;
  });
  function keyboardSeek(e: React.KeyboardEvent) {
    if (reviewMode && (e.key === "ArrowLeft" || e.key === "ArrowRight")) return
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      e.stopPropagation();
      seek(
        Math.max(
          0,
          Math.min(
            duration,
            frame(
              time +
                (e.key === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 1 : 1 / fps),
            ),
          ),
        ),
      );
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      e.stopPropagation();
      seek(e.key === "Home" ? 0 : duration);
    }
  }
  function selectSide(side: "left" | "right") {
    select(selectFromPlayhead(project.clips, time, side));
  }
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (
        !event.shiftKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        (event.target instanceof Element &&
          event.target.closest(
            "input,textarea,select,[contenteditable=true],dialog",
          ))
      )
        return;
      const side =
        event.code === "BracketLeft"
          ? "left"
          : event.code === "BracketRight"
            ? "right"
            : null;
      if (side) {
        event.preventDefault();
        select(selectFromPlayhead(project.clips, time, side));
      }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [project.clips, time, select]);
  function destination(
    pointer: number,
    layerId: string,
    newLayer = false,
  ): DropTarget | null {
    if (incomingMediaRef.current && (readOnly || !props.onInsertMedia))
      return null;
    if (!project.clips.length)
      return {
        kind: "cell",
        layerId: "parent",
        time: magnetic && !readOnly ? 0 : pointer,
      };
    if (newLayer)
      return {
        kind: "new-layer",
        layerId,
        time: dragged.current
          ? freeDragTarget(
              project.clips,
              dragged.current,
              layerId,
              pointer,
              scale,
              snap,
              time,
            ).time
          : Math.max(0, frame(pointer)),
      };
    if (incomingMediaRef.current)
      return mediaDragTarget(
        project.clips,
        layerId,
        pointer,
        magnetic,
        readOnly,
      );
    if (dragged.current) {
      if (readOnly) return null;
      return magnetic &&
        layerId === "parent" &&
        dragged.current &&
        project.clips.find((c) => c.id === dragged.current?.id)?.layerId ===
          "parent"
        ? magneticDragTarget(project.clips, dragged.current, layerId, pointer)
        : freeDragTarget(
            project.clips,
            dragged.current,
            layerId,
            pointer,
            scale,
            snap,
            time,
          );
    }
    // Incoming files preview insertion room and keep the slot open under the pointer.
    const containsPointer = (c: Pick<Clip, "start" | "length" | "layerId">) =>
      c.layerId === layerId && pointer >= c.start && pointer < end(c);
    if (dragTarget?.kind === "insert" && fileSlot && containsPointer(fileSlot))
      return dragTarget;
    // Closing an insertion gap can move the file's version target under the pointer.
    const held =
      dragTarget?.kind === "version" ? centerFootprint.current : null;
    const visible =
      held && containsPointer(held)
        ? held
        : layoutClips.findLast(containsPointer);
    if (visible) {
      const anchor = dropPreview
        ? (project.clips.find((c) => c.id === visible.id) ?? visible)
        : visible;
      const x = (pointer - visible.start) * scale,
        zone = Math.min(17, visible.length * scale * 0.22);
      if (x < zone || visible.length * scale - x < zone) {
        const side = x < zone ? "left" : "right";
        const at = side === "left" ? anchor.start : end(anchor);
        return {
          kind: "insert",
          layerId,
          time: at,
          clipId: visible.id,
          side,
          parentId:
            layerId === "parent"
              ? undefined
              : parents.find((c) => c.start <= at && at < end(c))?.id,
        };
      }
      centerFootprint.current = visible;
      return {
        kind: "version",
        layerId,
        time: anchor.start,
        clipId: visible.id,
      };
    }
    const parent = parents.find((c) => pointer >= c.start && pointer < end(c));
    return {
      kind: "cell",
      layerId,
      time:
        magnetic && !readOnly && layerId !== "parent" && parent
          ? parent.start
          : pointer,
      parentId: layerId === "parent" ? undefined : parent?.id,
    };
  }
  function targetAtPointer(
    e: { clientX: number },
    layer: string,
    newLayer: boolean,
  ) {
    const time =
      dragged.current && magnetic
        ? Math.max(0, Math.min(span, (point(e.clientX, 0).x - gutter) / scale))
        : timeAt(e.clientX);
    const last = dragged.current ? null : lastHover.current;
    if (
      last &&
      last.layer === layer &&
      last.newLayer === newLayer &&
      last.time === time
    )
      return last.target;
    const target = destination(time, layer, newLayer);
    lastHover.current = { layer, newLayer, time, target };
    return target;
  }
  function dragOver(e: DragEvent, l: Layer, newLayer = false) {
    const media = e.dataTransfer.types.includes(mediaDragType);
    if (!dragged.current && !media && !e.dataTransfer.types.includes("Files"))
      return;
    e.preventDefault();
    e.stopPropagation();
    if (incomingMediaRef.current !== media) lastHover.current = null;
    incomingMediaRef.current = media;
    setIncomingMedia(media);
    setDragging(true);
    if (media && (readOnly || !props.onInsertMedia)) {
      e.dataTransfer.dropEffect = "none";
      clearDragTarget();
      return;
    }
    if (!dragged.current)
      setFileCount(
        Math.max(
          1,
          Array.from(e.dataTransfer.items).filter(
            (item) => item.kind === "file",
          ).length,
        ),
      );
    if (l.locked && !newLayer) {
      e.dataTransfer.dropEffect = "none";
      clearDragTarget();
      return;
    }
    const target = targetAtPointer(e, l.id, newLayer);
    e.dataTransfer.dropEffect = target
      ? dragged.current
        ? "move"
        : "copy"
      : "none";
    setDragTarget(target);
    scrollDrag(e);
  }
  function scrollDrag(e: { clientX: number; clientY: number }) {
    const container = board.current;
    if (container) {
      const bounds = container.getBoundingClientRect();
      const ratio = bounds.width / container.offsetWidth;
      if (e.clientX > bounds.right - 26 * ratio) container.scrollLeft += 10;
      else if (e.clientX < bounds.left + (gutter + 14) * ratio)
        container.scrollLeft -= 10;
      if (e.clientY > bounds.bottom - 22 * ratio) container.scrollTop += 10;
      else if (e.clientY < bounds.top + 34 * ratio) container.scrollTop -= 10;
    }
  }
  const clearDragTarget = useCallback(() => {
    lastHover.current = null;
    centerFootprint.current = null;
    setDragTarget(null);
  }, []);
  useEffect(() => {
    if (!dragging || dragId) return;
    // An OS drag has no dragend on this page. Ordinary pointer input resumes when it ends.
    const reset = () => {
      clearDragTarget();
      setDragging(false);
      incomingMediaRef.current = false;
      setIncomingMedia(false);
    };
    const cancel = (e: KeyboardEvent) => {
      if (e.key === "Escape") reset();
    };
    window.addEventListener("pointermove", reset);
    window.addEventListener("pointerdown", reset);
    window.addEventListener("blur", reset);
    window.addEventListener("dragend", reset);
    window.addEventListener("keydown", cancel);
    return () => {
      window.removeEventListener("pointermove", reset);
      window.removeEventListener("pointerdown", reset);
      window.removeEventListener("blur", reset);
      window.removeEventListener("dragend", reset);
      window.removeEventListener("keydown", cancel);
    };
  }, [dragging, dragId, clearDragTarget]);
  const finishDrag = useCallback(() => {
    clearDragTarget();
    const pointer = clipPointer.current;
    clipPointer.current = null;
    pointerTracker.current?.cancel();
    if (pointer?.capture.hasPointerCapture(pointer.pointer))
      pointer.capture.releasePointerCapture(pointer.pointer);
    dragged.current = null;
    incomingMediaRef.current = false;
    setIncomingMedia(false);
    setDragging(false);
  }, [clearDragTarget]);
  useEffect(() => {
    if (!dragging || !clipPointer.current) return;
    function cancelOnEscape(e: KeyboardEvent) {
      if (e.key === "Escape") finishDrag();
    }
    window.addEventListener("keydown", cancelOnEscape);
    window.addEventListener("blur", finishDrag);
    return () => {
      window.removeEventListener("keydown", cancelOnEscape);
      window.removeEventListener("blur", finishDrag);
    };
  }, [dragging, finishDrag]);
  useEffect(() => {
    if (readOnly || activeTool !== "select") {
      finishDrag();
      setTrimPreview(null);
      props.onTrimFrame?.(null);
    }
  }, [readOnly, activeTool, finishDrag]);
  function beginClipDrag(
    c: Clip,
    mod: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean },
    x: number,
  ) {
    if (readOnly || activeTool !== "select") return;
    const ids = selectionForClip(c, mod, true);
    copies.current.clear()
    for(const el of sheet.current?.querySelectorAll<HTMLElement>('[data-clip-id]')||[]){
     const rect=el.getBoundingClientRect(),pos=point(rect.left,rect.top),bottom=point(rect.right,rect.bottom)
     copies.current.set(el.dataset.clipId!,{...pos,width:bottom.x-pos.x,height:bottom.y-pos.y})
    }
    const rect=copies.current.get(c.id),pointer=point(x,clipPointer.current?.y||0)
    grip.current={x:rect?pointer.x-rect.x:(timeAt(x)-c.start)*scale,y:rect?pointer.y-rect.y:19}
    const shots = new Set(
      project.clips
        .filter((clip) => ids.includes(clip.id))
        .map((clip) => clip.parentId ?? clip.id),
    );
    dragged.current = {
      id: c.id,
      ids,
      shots,
      offset: Math.max(0, timeAt(x) - c.start),
    };
    setDragging(true);
    if (ids !== selected) select(ids);
    chooseLayer(c.layerId);
  }
  function commitMove(target: DropTarget) {
    const internal = dragged.current;
    if (readOnly || !internal || target.clipId === internal.id) return;
    const name =
      project.clips.find((c) => c.id === internal.id)?.name ?? "clip";
    const count = internal.shots.size;
    edit(
      "Move clip",
      count > 1
        ? `Moved ${count} selected shots`
        : target.kind === "version"
          ? `Swapped ${name} with another clip`
          : `Moved ${name}`,
      (p) => {
        moveTimelineSelection(
          p,
          internal.id,
          target,
          author,
          internal.ids,
          magnetic,
          readOnly,
        );
        setDropScale({
          duration: p.clips.reduce((n, c) => Math.max(n, end(c)), 0),
          sequence: project.activeSequenceId,
          span: scaleSpan,
        });
      },
      false,
      internal.id,
    );
  }
  function drop(e: DragEvent, l: Layer, newLayer = false) {
    e.preventDefault();
    e.stopPropagation();
    const media = e.dataTransfer.types.includes(mediaDragType);
    if (incomingMediaRef.current !== media) lastHover.current = null;
    incomingMediaRef.current = media;
    const target = targetAtPointer(e, l.id, newLayer);
    if (l.locked && !newLayer) notify(`Unlock ${l.name} to drop here.`);
    else if (target && dragged.current) commitMove(target);
    else if (media) {
      const mediaId = readMediaDragPayload(
        e.dataTransfer.getData(mediaDragType),
        readOnly,
      );
      if (readOnly) notify("Switch to Edit mode to insert media from the bin.");
      else if (target && mediaId) {
        let sourceRange: { in: number; out: number } | undefined;
        try {
          const parsed = JSON.parse(
            e.dataTransfer.getData("application/x-sceneflow-source-range"),
          );
          if (
            Number.isFinite(parsed?.in) &&
            Number.isFinite(parsed?.out) &&
            parsed.in >= 0 &&
            parsed.out > parsed.in
          )
            sourceRange = { in: parsed.in, out: parsed.out };
        } catch {
          /* Full source when no marks were dragged. */
        }
        props.onInsertMedia?.(mediaId, target, sourceRange);
      } else if (!mediaId)
        notify(
          "This media could not be inserted. Drag it from the media bin again.",
        );
    } else if (target && e.dataTransfer.files.length)
      onImport(Array.from(e.dataTransfer.files), target);
    finishDrag();
  }
  function pointerDestination(e: { clientX: number; clientY: number }) {
    // Pointer capture stays on the board. Hit testing chooses the actual lane
    // underneath the pointer, independently of the animated preview's DOM.
    const row = document
      .elementsFromPoint(e.clientX, e.clientY)
      .map((element) =>
        element.closest<HTMLElement>("[data-layer], [data-layer-above]"),
      )
      .find((element) => element && board.current?.contains(element));
    const layer = project.layers.find(
      (l) => l.id === (row?.dataset.layer ?? row?.dataset.layerAbove),
    );
    const newLayer = !!row?.dataset.layerAbove;
    if (!row && dragged.current && board.current) {
      const rect = board.current.getBoundingClientRect();
      if (
        e.clientX > rect.left + gutter &&
        e.clientX < rect.right &&
        e.clientY >= rect.top - 22 &&
        e.clientY <= rect.top + 32
      )
        return targetAtPointer(e, layers[0].id, true);
    }
    return layer && (newLayer || !layer.locked)
      ? targetAtPointer(e, layer.id, newLayer)
      : null;
  }
  function moveClipPointer(e: DragPointer) {
    if (readOnly || activeTool !== "select") return;
    const origin = clipPointer.current;
    if (origin?.pointer !== e.pointerId) return;
    const c = project.clips.find((clip) => clip.id === origin.clipId);
    if (!c) {
      finishDrag();
      return;
    }
    if (!dragged.current) {
      if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) < 5) return;
      suppressClipClick.current = true;
      beginClipDrag(
        project.clips.find((clip) => clip.id === c.id) ?? c,
        origin,
        origin.x,
      );
    }
    const pos=point(e.clientX,e.clientY)
    ghostPosition.current="translate("+(pos.x-grip.current.x)+"px,"+(pos.y-grip.current.y)+"px)"
    if(ghostRef.current)ghostRef.current.style.transform=ghostPosition.current
    const target = pointerDestination(e);
    if (target) {
      setDragTarget(target);
      scrollDrag(e);
    } else clearDragTarget();
  }
  pointerCallbacks.current = () => ({
    start() {
      suppressClipClick.current = true;
    },
    move: moveClipPointer,
    drop(pointer) {
      const target = pointerDestination(pointer);
      if (target) commitMove(target);
      else notify("Drop the clip onto a timeline lane.");
      finishDrag();
    },
    click() {
      const origin = clipPointer.current;
      const clip =
        origin && project.clips.find((item) => item.id === origin.clipId);
      if (clip && origin) selectClip(clip, origin);
      suppressClipClick.current = true;
      finishDrag();
    },
    cancel: finishDrag,
  });
  useEffect(() => () => pointerTracker.current?.cancel(), []);
  function startMarquee(e: PointerEvent<HTMLElement>) {
    if (
      e.button !== 0 ||
      !e.isPrimary ||
      !(e.target instanceof Element) ||
      e.target.closest(
        "button,input,select,textarea,.sft-head,.sft-layer,.sft-insert-gutter,.sft-pin-list,.sft-feedback-card",
      )
    )
      return;
    const pos = point(e.clientX, e.clientY);
    const row = e.target.closest<HTMLElement>(
      "[data-layer], [data-layer-above]",
    );
    selection.current = {
      pointer: e.pointerId,
      ...pos,
      ids: e.ctrlKey || e.metaKey || e.shiftKey ? selected : [],
      moved: false,
      layer: row?.dataset.layer ?? row?.dataset.layerAbove ?? activeLayer,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function moveMarquee(e: PointerEvent) {
    const origin = selection.current;
    if (!origin || origin.pointer !== e.pointerId || !sheet.current) return;
    const pos = point(e.clientX, e.clientY);
    if (
      !origin.moved &&
      Math.abs(pos.x - origin.x) + Math.abs(pos.y - origin.y) < 5
    )
      return;
    origin.moved = true;
    const r = {
      x: Math.min(origin.x, pos.x),
      y: Math.min(origin.y, pos.y),
      w: Math.abs(origin.x - pos.x),
      h: Math.abs(origin.y - pos.y),
    };
    const ids = [...origin.ids],
      base = sheet.current.getBoundingClientRect(),
      ratio = base.width / sheet.current.offsetWidth;
    for (const el of sheet.current.querySelectorAll<HTMLElement>(
      "[data-clip-id]",
    )) {
      const b = el.getBoundingClientRect(),
        x = b.left - base.left,
        y = b.top - base.top;
      if (
        x <= (r.x + r.w) * ratio &&
        x + b.width >= r.x * ratio &&
        y <= (r.y + r.h) * ratio &&
        y + b.height >= r.y * ratio &&
        el.dataset.clipId
      )
        ids.push(el.dataset.clipId);
    }
    setRect(r);
    select([...new Set(ids)]);
  }
  function finishMarquee(e: PointerEvent) {
    const origin = selection.current;
    if (!origin || origin.pointer !== e.pointerId) return;
    if (!origin.moved) {
      chooseLayer(origin.layer);
      select(origin.ids);
      setSelectedGap(null);
    }
    selection.current = null;
    setRect(null);
  }
  function seekOverview(t: number) {
    seek(t);
    if (board.current && scrollMax)
      board.current.scrollLeft = Math.max(0, t * scale - usableWidth / 2);
  }
  function openPin(f: Feedback) {
    const c = project.clips.find((c) => c.id === f.clipId);
    if (c) {
      select([c.id]);
      seek(frame(feedbackTimelineTime(f, c)));
    }
    if (!pendingPins.some((pin) => pin.id === f.id)) onPin(f.id);
    setPinMenu("");
  }
  function stacked(c: Clip) {
    const v = c.versions.at(-1);
    return (
      !!v &&
      versionDisplay !== "off" &&
      (stackMode === "done"
        ? v.reviewStatus === "done"
        : stackMode
          ? v.created >=
            Date.now() - 86400000 * (stackMode === "recent" ? 2 : days)
          : true)
    );
  }
  function renderLayer(l: Layer) {
    const items = layoutClips.filter((c) => c.layerId === l.id);
    const base = l.id === "parent";
    const target = dragTarget?.layerId === l.id ? dragTarget : null;
    const groups = !showMarkers
      ? []
      : pinGroups(
          items,
          [
            ...project.feedback.filter(
              (f) =>
                (!linked ||
                  !props.filteredIds ||
                  props.filteredIds.includes(f.id)) &&
                (!currentOnly ||
                  !f.versionId ||
                  items.some(
                    (c) => c.id === f.clipId && c.active === f.versionId,
                  )),
            ),
            ...pendingPins,
          ],
          scale,
          0.01,
        );
    // Native dragend must still reach the original element after a cross-layer hover.

    const targetClip = items.find((c) => target?.clipId === c.id);
    const dragText =
      target?.kind === "version"
        ? dragged.current
          ? "Swap"
          : `v${(targetClip?.versions.length ?? 0) + 1}`
        : target?.kind === "insert"
          ? "Insert"
          : "";
    return (
      <Fragment key={l.id}>
        {!reviewMode && (
          <section
            aria-label={`New layer drop area above ${l.name}`}
            data-layer-above={l.id}
            className={`sft-new-row ${target?.kind === "new-layer" ? "sft-new-active" : ""}`}
            onDragEnter={(e) => dragOver(e, l, true)}
            onDragOver={(e) => dragOver(e, l, true)}
            onDrop={(e) => drop(e, l, true)}
          >
            <span className="sft-insert-gutter" />
            {!gesture && target?.kind === "new-layer" && (
              <span
                className="sf-drop-shadow"
                style={{
                  position: "absolute",
                  left: gutter + target.time * scale,
                  width: Math.max(
                    40,
                    (project.clips.find((c) => c.id === dragId)?.length ?? 1) *
                      scale,
                  ),
                }}
              ></span>
            )}
            <span className="sft-new-preview">
              <button
                type="button"
                aria-label={`Create an empty layer above ${l.name}`}
                disabled={readOnly}
                onClick={() => addLayerAbove(l.id)}
              >
                <Plus size={10} />
                Add track
              </button>
            </span>
          </section>
        )}
        <VersionLanes
          key={`${l.id}:${versionDisplay}`}
          clips={items.filter(stacked)}
          project={project}
          stage={props.versionStage ?? "all"}
          display={versionDisplay}
          scale={scale}
          label={l.name}
          previewVersionId={props.previewVersionId}
          hiddenVersions={props.hiddenVersions}
          visibility={props.onVersionVisibility}
          preview={
            props.onPreviewVersion
              ? (clipId, versionId) => {
                  select([clipId]);
                  props.onPreviewVersion?.(clipId, versionId);
                }
              : undefined
          }
        />
        <div
          className={`sft-row ${base ? "sft-base" : ""} ${!l.visible ? "sft-hidden" : ""}`}
          data-feedback={groups.length > 0 || undefined}
          style={
            groups.length && markerMode === "all"
              ? styleVar(
                  "--stack-space",
                  `${fields.length*20+6}px`,
                )
              : undefined
          }
        >
          <div
            className={`sft-layer ${activeLayer === l.id ? "sft-layer-active" : ""}`}
          >
            <InlineName
              id={`${uid}-name-${l.id}`}
              className="sft-layer-name"
              label={`Layer name: ${l.name}`}
              maxLength={80}
              value={l.name === "Storyboard" ? "Timeline 1" : l.name}
              readOnly={readOnly || l.locked}
              onActivate={() => {
                chooseLayer(l.id);
                select([]);
              }}
              onSave={(name) =>
                edit("Layer", `Renamed ${l.name} to ${name}`, (p) => {
                  const layer = p.layers.find((item) => item.id === l.id);
                  if (layer && !layer.locked) layer.name = name;
                })
              }
            />
            {!reviewMode && (
              <div className="sft-layer-tools">
                <button
                  type="button"
                  className="sft-mini"
                  title={l.muted ? "Unmute track" : "Mute track"}
                  aria-pressed={!!l.muted}
                  onClick={() =>
                    edit("Track audio", "Changed audio on " + l.name, (d) => {
                      const lane = d.layers.find((o) => o.id === l.id);
                      if (lane) lane.muted = !lane.muted;
                    })
                  }
                >
                  {l.muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                </button>
                <button
                  type="button"
                  className="sft-mini sft-lock"
                  aria-pressed={l.locked}
                  aria-label={`${l.locked ? "Unlock" : "Lock"} ${l.name}`}
                  title={l.locked ? "Unlock layer" : "Lock layer"}
                  disabled={readOnly}
                  onClick={() => toggleLayer(l, "locked")}
                >
                  {l.locked ? (
                    <LockKeyhole size={16} strokeWidth={2.5} />
                  ) : (
                    <LockKeyholeOpen size={16} strokeWidth={2.25} />
                  )}
                </button>
                <button
                  type="button"
                  className="sft-mini"
                  title={l.visible ? "Hide layer" : "Show layer"}
                  aria-label={`${l.visible ? "Hide" : "Show"} ${l.name}`}
                  disabled={readOnly}
                  onClick={() => toggleLayer(l, "visible")}
                >
                  {l.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                </button>
                <button
                  type="button"
                  className="sft-mini"
                  aria-label={`Options for ${l.name}`}
                  title="Layer options"
                  disabled={readOnly}
                  popoverTarget={`${uid}-layer-menu`}
                  onClick={(e) =>
                    setLayerMenu({ id: l.id, trigger: e.currentTarget })
                  }
                >
                  <DesignIcon name="imgUnion5" />
                </button>
              </div>
            )}
          </div>
          <section
            className="sft-lane"
            aria-label={`${l.name} timeline clips`}
            data-layer={l.id}
            onDragEnter={(e) => dragOver(e, l)}
            onDragOver={(e) => dragOver(e, l)}
            onDrop={(e) => drop(e, l)}
          >
            {!base &&
              !l.independent &&
              layoutColumns.map((p) => (
                <div
                  key={p.id}
                  className={`sft-cell ${target?.kind === "cell" && target.parentId === p.id ? "sft-cell-target" : ""}`}
                  style={{ left: p.start * scale, width: p.length * scale }}
                />
              ))}
            {base && !items.length && (
              <button
                type="button"
                className={`sft-empty ${target?.kind === "cell" ? "sft-empty-target" : ""}`}
                onClick={() => pick({ kind: "cell", layerId: l.id, time: 0 })}
                disabled={l.locked}
              >
                <Upload size={19} />
                <span>Drop videos here</span>
                <small>or browse files</small>
              </button>
            )}
            {items.map((c) => {
              const origin = c === sourceClip;
              const preview = c === previewClip;
              const movingPreview =
                preview ||
                (!!dropPreview &&
                  groupDrag &&
                  gesture.shots.has(c.parentId ?? c.id) &&
                  !origin);
              const v = stacked(c)
                  ? stackVersions(c, versionDisplay)[0]
                  : currentVersion(c),
                pos = c.versions.findIndex((o) => o.id === v?.id) + 1;
              const uploader = uploaderLabel(v);
              const code = shotCode(c.name);
              const scene = code.shot ? code.scene : code.label;
              const highlight = timelineHighlight(
                c.id,
                highlights,
                highlightStyles,
                props.dimUnhighlighted,
              );
              const sceneInk =
                palette.colors[`scene:Scene ${scene}`] ??
                palette.colors[`scene:${scene}`] ??
                sceneColor(scene, {});
              const description = v ? `v${pos}` : c.placeholder59?"Awaiting media":"Blank";
              const label = `${l.name}, ${c.name}, ${description}, starts at ${timecode(c.start)}`;
              const placement = c;
              const originalClip =
                project.clips.find((item) => item.id === c.id) ?? c;
              const cellStyle = {
                ...styleVar(
                  "--clip-stage",
                  stageColor(v?.stage ?? "Not Set", project),
                ),
                left: placement.start * scale,
                width: Math.max(2, placement.length * scale - 2),
                borderColor: stageColor(v?.stage ?? "Not Set", project),
              };
              const swapPreview =
                !!gesture && target?.kind === "version" && !!dropPreview;
              const onTarget =
                target?.kind === "version" &&
                (gesture ? swapPreview && preview : target.clipId === c.id);
              return (
                <div className="sft-unit" key={c.id}>
                  {selectedSlip?.id === c.id && v ? (
                    <SlipClip
                      key={`${c.id}:${v.id}:${c.length}`}
                      clip={c}
                      version={v}
                      scale={scale}
                      gutter={gutter}
                      dock={slipDock}
                      cellStyle={cellStyle}
                      label={label}
                      onModifiedClick={(e) => selectClip(c, e)}
                      onPreview={onSlipPreview}
                      onClose={() => {
                        setSlipClip("");
                        changeTool("select");
                      }}
                      onCommit={(seconds) =>
                        edit(
                          "Slip",
                          `Adjusted the source interval for ${c.name}`,
                          (p) => slip(p, c.id, seconds, author),
                          false,
                          c.id,
                        )
                      }
                    />
                  ) : (
                    <button
                      type="button"
                      data-clip-id={
                        preview && sourceClip?.layerId !== l.id
                          ? undefined
                          : c.id
                      }
                      data-insert-preview={
                        (!swapPreview && movingPreview) || undefined
                      }
                      data-swap-preview={
                        (swapPreview &&
                          (movingPreview || target?.clipId === c.id)) ||
                        undefined
                      }
                      data-drag-origin={origin || undefined}
                      data-locked={l.locked || undefined}
                      data-hidden={
                        c.hidden ||
                        (stacked(c) &&
                          props.hiddenVersions?.includes(c.id + ":" + v?.id)) ||
                        undefined
                      }
                      data-gap={!v || undefined}
                      data-highlighted={highlight.color || undefined}
                      data-dimmed={
                        highlight.dim ||
                        !!(
                          props.versionStage &&
                          props.versionStage !== "all" &&
                          v?.stage !== props.versionStage
                        ) ||
                        undefined
                      }
                      data-highlight-pop={highlight.pop || undefined}
                      data-spacer={(!v && !c.placeholder59) || c.spacer || undefined}
                      className={`sft-clip ${selected.includes(c.id) ? "sft-selected" : ""} ${onTarget ? "sft-drop-clip" : ""}`}
                      aria-label={label}
                      aria-pressed={selected.includes(c.id)}
                      style={cellStyle}
                      title={`${c.name} · ${description} · ${timecode(placement.length)}${base ? "" : ` · Uploaded by ${uploader}`}`}
                      onClick={(e) => {
                        if (e.detail && (suppressClipClick.current || handTool))
                          return;
                        selectClip(c, e);
                        if (
                          activeTool === "blade" &&
                          !readOnly &&
                          !e.shiftKey &&
                          !e.metaKey &&
                          !e.ctrlKey
                        ) {
                          const cut = snappedCutTime(
                            c,
                            e.detail ? timeAt(e.clientX) : time,
                            time,
                            scale,
                            snap,
                          );
                          edit(
                            "Split",
                            `Split ${c.name}`,
                            (p) => editRange(p, c.id, "split", cut, author),
                            false,
                            c.id,
                          );
                        }
                      }}
                      onDoubleClick={(e) => {
                        if (!readOnly && !l.locked && activeTool === "select") {
                          e.stopPropagation();
                          if(v?.filename&&props.onStoryClip?.(v.filename))return
                          setNumbering({ ids: [c.id], rename: true });
                        }
                      }}
                      draggable={false}
                      onContextMenu={e=>{
                        if(readOnly||l.locked||!v||c.layerId!=="parent")return
                        e.preventDefault();e.stopPropagation()
                        parent.qStudio.liftMenu(e.clientX,e.clientY,()=>edit("Lift from timeline","Lifted "+c.name,p=>liftClip(p,c.id,author),false,c.id))
                      }}
                      onPointerDown={(e) => {
                        suppressClipClick.current = false;
                        if (
                          readOnly ||
                          activeTool !== "select" ||
                          handTool ||
                          l.locked ||
                          e.button !== 0 ||
                          !e.isPrimary
                        )
                          return;
                        e.preventDefault();
                        e.stopPropagation();
                        e.currentTarget.focus({ preventScroll: true });
                        pointerTracker.current?.cancel();
                        clipPointer.current = {
                          pointer: e.pointerId,
                          x: e.clientX,
                          y: e.clientY,
                          capture: board.current ?? e.currentTarget,
                          clipId: c.id,
                          shiftKey: e.shiftKey,
                          ctrlKey: e.ctrlKey,
                          metaKey: e.metaKey,
                        };
                        if (board.current) {
                          pointerTracker.current ??= pointerDrag(
                            board.current,
                            window,
                            () => pointerCallbacks.current(),
                          );
                          pointerTracker.current.begin({
                            pointerId: e.pointerId,
                            clientX: e.clientX,
                            clientY: e.clientY,
                          });
                        }
                      }}
                      onPointerMove={(e) => {
                        if (activeTool === "blade" && !readOnly)
                          setBladeGuide({
                            id: c.id,
                            time: snappedCutTime(
                              c,
                              timeAt(e.clientX),
                              time,
                              scale,
                              snap,
                            ),
                          });
                      }}
                      onPointerLeave={() => setBladeGuide(null)}
                      onDragStart={(e) => {
                        e.preventDefault();
                      }}
                      onDragEnd={finishDrag}
                    >
                      {v?.mediaId ? (
                        <Filmstrip
                          mediaId={v.mediaId}
                          offset={c.offset}
                          length={placement.length}
                          width={cellStyle.width}
                          thumbnail={v.thumbnail}
                        />
                      ) : (
                        <span className="sft-no-thumb">
                          {c.placeholder59?'Upload media':<RectangleHorizontal size={20} />}
                        </span>
                      )}
                      {magnetic&&lower(project,c)&&<i className="qPin" title={"Connected to "+lower(project,c)?.name+" · Shift L moves pin"} style={{left:(Math.min(c.anchorOffset||0,c.length)/c.length*100)+"%",transform:"translateX(-50%)"}}/>}
                      {c.groupId&&<small className="qGrouped">∞</small>}
                      <span
                        className="sft-clip-caption"
                        style={
                          codes && (v||c.placeholder59) && !c.spacer ? undefined : { display: "none" }
                        }
                      >
                        <span
                          className="sft-scene-badge"
                          style={{
                            backgroundColor: sceneInk,
                            color: departmentTextColor(sceneInk),
                          }}
                        >
                          {scene}
                        </span>
                        {code.shot && (
                          <span className="sft-shot-badge">- {code.shot}</span>
                        )}
                        {v &&
                          showVersion &&
                          versionDisplay === "off" &&
                          information !== "minimal" && (
                            <span className="sft-version">v{pos}</span>
                          )}
                      </span>
                      {v &&
                        showVersion &&
                        versionDisplay !== "off" &&
                        !bare && <b className="sf-stack-number">V{pos}</b>}
                      {information !== "minimal" && v && (
                        <span className="sft-clip-detail">
                          <span>{stageLabel(v.stage, project)}</span>
                        </span>
                      )}
                      {information === "detailed" && v && (
                        <span className="sft-clip-extra">{uploader}</span>
                      )}
                      {onTarget && (
                        <span className="sft-drop-tag">{dragText}</span>
                      )}
                    </button>
                  )}
                  {stacked(c) && v && (
                    <button
                      className="sf-base-eye"
                      type="button"
                      style={{ left: cellStyle.left + 3 }}
                      title="Toggle this stack version"
                      onClick={() =>
                        props.onVersionVisibility?.(
                          c.id,
                          v.id,
                          !!props.hiddenVersions?.includes(c.id + ":" + v.id),
                        )
                      }
                    >
                      {props.hiddenVersions?.includes(c.id + ":" + v.id) ? (
                        <EyeOff size={13} />
                      ) : (
                        <Eye size={13} />
                      )}
                    </button>
                  )}
                  {!readOnly && !origin && (
                    <button
                      type="button"
                      className="sft-clip-action sft-upload-version"
                      aria-label={`Upload a new version of ${c.name}`}
                      title="Upload new version"
                      disabled={l.locked}
                      style={{
                        left:
                          cellStyle.left + Math.max(4, cellStyle.width - 29),
                      }}
                      onClick={() =>
                        pick({
                          kind: "version",
                          layerId: c.layerId,
                          time: c.start,
                          clipId: c.id,
                        })
                      }
                    >
                      <Plus size={14} />
                    </button>
                  )}
                  {reviewMode &&
                    !origin &&
                    props.onCompareClip &&
                    cellStyle.width > 76 && (
                      <button
                        type="button"
                        className="sft-clip-action sft-compare-clip"
                        aria-label={`Compare versions of ${c.name}`}
                        title="Compare versions"
                        style={{ left: cellStyle.left + cellStyle.width - 54 }}
                        onClick={() => props.onCompareClip?.(c.id)}
                      >
                        <Columns2 size={13} />
                      </button>
                    )}
                  {!readOnly &&
                    !l.locked &&
                    !origin &&
                    v &&
                    selected.includes(c.id) &&
                    !dragging &&
                    fades && (
                      <TransitionHandles
                        clip={c}
                        spec={readClipSpec(project, c.id)}
                        left={cellStyle.left}
                        width={cellStyle.width}
                        scale={scale}
                        onCommit={(key, value) =>
                          edit(
                            "Transition",
                            `Adjusted ${key === "fadeIn" ? "fade in" : "fade out"} on ${c.name}`,
                            (draft) =>
                              writeClipSpec(draft, c.id, {
                                ...readClipSpec(draft, c.id),
                                [key]: value,
                              }),
                            false,
                            c.id,
                          )
                        }
                      />
                    )}
                  {bladeGuide?.id === c.id && activeTool === "blade" && (
                    <span
                      className="sft-blade-guide"
                      style={{ left: bladeGuide.time * scale }}
                    >
                      <Slice size={15} />
                      <small>{timecode(bladeGuide.time)}</small>
                    </span>
                  )}
                  {!readOnly &&
                    activeTool === "select" &&
                    !l.locked &&
                    !origin &&
                    !dragging &&
                    selectedSlip?.id !== c.id && (
                      <ClipTrimHandles
                        clip={originalClip}
                        left={cellStyle.left}
                        width={cellStyle.width}
                        scale={scale}
                        snapTo={
                          snap
                            ? [
                                time,
                                ...project.clips
                                  .filter((item) => item.id !== c.id)
                                  .flatMap((item) => [item.start, end(item)]),
                              ]
                            : []
                        }
                        preview={(side, delta) => {
                          try {
                            const result = previewTrim(
                              project,
                              c.id,
                              side,
                              delta,
                              author,
                              magnetic,
                            );
                            const v = currentVersion(originalClip);
                            setTrimPreview({ id: c.id, clips: result.clips });
                            props.onTrimFrame?.({
                              id: v?.mediaId,
                              poster: v?.thumbnail,
                              at: result.source,
                              side,
                              amount: result.amount,
                              length: result.length,
                            });
                          } catch {
                            setTrimPreview(null);
                            props.onTrimFrame?.(null);
                          }
                        }}
                        cancel={() => {
                          setTrimPreview(null);
                          props.onTrimFrame?.(null);
                        }}
                        commit={(side, delta) => {
                          setTrimPreview(null);
                          props.onTrimFrame?.(null);
                          edit(
                            "Trim",
                            `Trimmed the ${side} edge of ${c.name}`,
                            (draft) => {
                              trimTimelineClip(
                                draft,
                                c.id,
                                side,
                                delta,
                                author,
                                magnetic,
                              );
                              setDropScale({
                                duration: draft.clips.reduce(
                                  (n, c) => Math.max(n, end(c)),
                                  0,
                                ),
                                sequence: project.activeSequenceId,
                                span: scaleSpan,
                              });
                            },
                            false,
                            c.id,
                          );
                        }}
                      />
                    )}
                </div>
              );
            })}
            {fileSlot?.layerId === l.id && (
              <output
                className="sft-file-slot"
                style={{
                  left: fileSlot.start * scale,
                  width: fileSlot.length * scale,
                }}
                aria-label="Estimated file insertion space"
              >
                <Film size={16} />
                <span>
                  {fileCount > 1 ? `${fileCount} videos` : "Insert video"}
                </span>
              </output>
            )}
            {groups.map(({ x, pins }) => (
              <FeedbackMarker
                key={pins[0].id}
                pins={pins}
                project={project}
                mode={markerMode}
                clips={project.clips}
                x={x}
                width={width}
                highlighted={pins.some((f) => f.id === props.hoverNote)}
                labels={showFeedbackLabels}
                visibleStart={scroll}
                visibleEnd={scroll + usableWidth}
                directory={props.directory}
                expanded={pinMenu === pins[0].id}
                toggle={() => {
                  const item = pins[0];
                  setPinMenu(pinMenu === item.id ? "" : item.id);
                }}
                open={openPin}
                onStatus={props.onFeedbackStatusChange}
                canApprove={props.canApproveFeedback}
                canComplete={props.canCompleteFeedback}
              />
            ))}
            {target &&
              !fileSlot &&
              ((target.kind === "insert") ||
                target.kind === "cell") && (
                <div
                  className="sft-drop-line"
                  style={{
                    left:
                      (gesture && magnetic && previewClip
                        ? (layoutColumns.find(
                            (column) =>
                              column.id ===
                              (previewClip.parentId ?? previewClip.id),
                          )?.start ?? previewClip.start)
                        : (previewClip?.start ?? target.time)) * scale,
                  }}
                ></div>
              )}
          </section>
        </div>
      </Fragment>
    );
  }
  return (
    <section
      ref={timeline}
      className={`sft-timeline sft-compact${reviewMode ? " sft-review" : ""}`}
      style={clipHeight&&!readOnly?{"--height36":clipHeight+"px"} as React.CSSProperties:undefined}
      data-customheight={!!clipHeight&&!readOnly||undefined}
      data-read-only={readOnly || undefined}
      data-tool={activeTool}
      data-version-label={showVersion ? "yes" : "no"}
      data-information={information}
      data-bare={bare || undefined}
      data-trimming={!!trimPreview || undefined}
      data-large={large || undefined}
      data-above={above || undefined}
      data-feedback-labels={showFeedbackLabels || undefined}
      data-feedback-symbols={markerMode}
      data-dragging={dragging || undefined}
      data-previewing-drop={dropPreview ? true : undefined}
      aria-label="Timeline editor"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setSlipClip("");
          if (activeTool === "slip") changeTool("select");
          setPinMenu("");
        }
      }}
    >
      <div className="sft-toolbar">
        <div className="sft-primary-tools">
          <fieldset className="sft-edit-tools" aria-label="Editing tools">
            {(
              [
                ["select", MousePointer2, "Select", "A"],
                ["blade", Slice, "Blade", "B"],
                ["slip", MoveHorizontal, "Slip", "S"],
              ] as const
            ).map(([tool, Icon, label, key]) => (
              <button
                key={tool}
                type="button"
                className={`sft-tool-button ${!handTool && activeTool === tool ? "sft-toggled" : ""}`}
                aria-label={`${label} tool`}
                aria-pressed={!handTool && activeTool === tool}
                aria-keyshortcuts={shortcuts[tool]}
                title={`${label} (${shortcuts[tool]})`}
                disabled={readOnly && tool !== "select"}
                onClick={() => {
                  setSlipClip("");
                  changeTool(tool);
                }}
              >
                <Icon size={16} />
                <span>{label}</span>
              </button>
            ))}
            <button
              type="button"
              className={`sft-tool-button ${handTool ? "sft-toggled" : ""}`}
              aria-label="Hand tool"
              aria-pressed={handTool}
              aria-keyshortcuts={shortcuts.hand}
              title={"Hand (" + shortcuts.hand + ")"}
              onClick={props.toggleHandTool}
            >
              <Hand size={16} />
              <span>Hand</span>
            </button>
            <button type="button" className={"sft-tool-button"+(ranging?" sft-toggled":"")}
              disabled={readOnly} aria-label="Range tool" aria-pressed={ranging}
              title={"Range ("+shortcuts.range+") · drag across shots"} aria-keyshortcuts={shortcuts.range}
              onClick={()=>changeTool(ranging?"select":"range")}>
              <RectangleHorizontal size={16}/><span>Range ({shortcuts.range})</span>
            </button>
          </fieldset>
          <span className="sft-tool-divider" />
          <button type="button" className="sft-tool-button" disabled={readOnly} title="Insert a title above the current shot or edit the selected title" onClick={()=>{
           const title=project.clips.find(c=>selected.includes(c.id)&&c.title59)
           const base=project.clips.find(c=>c.layerId==='parent'&&!c.spacer&&c.start<=time&&time<c.start+c.length)
           if(!title&&!base)return notify('Place the playhead on a shot first')
           showTitle({title,base,time})
          }}>T · {project.clips.some(c=>selected.includes(c.id)&&c.title59)?'Edit title':'Title'}</button>
          {title59&&<Title59 target={title59.title} close={()=>showTitle(null)} apply={(style,url,thumbnail)=>{
           const id=title59.title?.id||crypto.randomUUID()
           edit('Title','Saved title',draft=>{
            let c=draft.clips.find(t=>t.id===id)
            if(!c){
             const base=draft.clips.find(t=>t.id===title59.base?.id)
             if(!base)throw Error('Choose a shot first')
             const layerId=crypto.randomUUID()
             draft.layers.push({id:layerId,name:'Title',visible:true,locked:false})
             const start=Math.max(base.start,Math.min(title59.time,base.start+base.length-1/24))
             c={id,layerId,name:'Title '+id.slice(0,6),parentId:base.id,start,length:Math.min(3,base.start+base.length-start),offset:0,versions:[],active:'',editor:author,edited:Date.now()}
             draft.clips.push(c);draft.shots[c.name]={}
            }
            if(draft.layers.find(l=>l.id===c.layerId)?.locked)throw Error('Unlock the title layer first')
            c.title59=style;c.active=crypto.randomUUID()
            c.versions.push({id:c.active,filename:'Title.webm',mediaId:url,duration:5,stage:'Not Set',author,created:Date.now(),thumbnail})
            select([id]);chooseLayer(c.layerId)
           })
          }}/>}
          <button
            type="button"
            className="sft-tool-button"
            disabled={readOnly}
            title="Insert a 2 second blank shot at the playhead"
            onClick={() =>
              edit("Insert blank", "Inserted a 2 second blank", (draft) => {
                const gap = insertGapAt(draft, time, 2, author, "parent");
                draft.clips.find(c=>c.id===gap.id)!.spacer=true;
                select([gap.id]);
                chooseLayer(gap.layerId);
              })
            }
          >
            <RectangleHorizontal size={16} />
            <span>Blank</span>
          </button>
          {['Shot','Scene'].map((label,i)=><button key={label} type="button" className="sft-tool-button" disabled={readOnly} title={'Insert a four-second '+label.toLowerCase()+' at the playhead'} onClick={()=>edit('Insert '+label,'Inserted '+label,draft=>{
            const list=draft.clips.filter(c=>c.layerId==='parent'&&!c.spacer).sort((a,b)=>a.start-b.start).map(c=>({t:c.start,s:c.name?.split('_')[0],n:Number(c.name?.split('_')[1])||0}))
            const scene=i?String(Math.max(0,...list.map(c=>Number(c.s)||0))+1):list.filter(c=>c.t<=time&&c.n).at(-1)?.s||'1'
            const name=scene+'_'+(1+Math.max(0,...list.filter(c=>c.s===scene).map(c=>c.n)))
            const gap=insertGapAt(draft,time,4,author,'parent')
            const target=draft.clips.find(c=>c.id===gap.id)!
            if(target.name!==name){draft.shots[name]=draft.shots[target.name]||{};delete draft.shots[target.name]}
            target.spacer=false;target.placeholder59=true;target.name=name;select([target.id]);chooseLayer('parent')
          })}><Plus size={14}/>{label}</button>)}
          <button
            type="button"
            className="sft-tool-button"
            disabled={readOnly || !project.clips.length}
            onClick={() => setNumbering({ ids: [...selected], rename: false })}
          >
            Sequence
          </button>

          {numbering && (
            <SequenceDialog
              playhead={time}
              {...numbering}
              project={project}
              edit={edit}
              close={() => setNumbering(null)}
            />
          )}
          <div
            className="sft-range-tools"
            aria-label="Select clips from playhead"
          >
            <button
              type="button"
              title="Select everything left of the playhead (Shift+[)"
              aria-label="Select all clips to the left of the playhead"
              aria-keyshortcuts="Shift+["
              onClick={() => selectSide("left")}
            >
              <span aria-hidden="true">[</span> Left
            </button>
            <button
              type="button"
              title="Select everything right of the playhead (Shift+])"
              aria-label="Select all clips to the right of the playhead"
              aria-keyshortcuts="Shift+]"
              onClick={() => selectSide("right")}
            >
              Right <span aria-hidden="true">]</span>
            </button>
          </div>
        </div>
        <div className="sft-view-tools">
          {!readOnly&&<label className="sf36height">Height<input type="range" aria-label="Clip height" min={42} max={170} value={clipHeight||78} onChange={e=>{setClipHeight(+e.target.value);localStorage.sfHeight36=e.target.value}}/></label>}
          <button type="button" className="sft-tool-button" disabled={selected.length<2} title="Group clips · Ctrl / Cmd G" onClick={()=>groupClips()}>Group</button>
          <button type="button" className="sft-tool-button" disabled={!project.clips.some(c=>selected.includes(c.id)&&c.groupId)} title="Ungroup · Ctrl / Cmd Shift G" onClick={()=>groupClips(true)}>Ungroup</button>
          <button
            type="button"
            className={`sft-tool-button sft-snap-toggle ${snap ? "sft-toggled" : ""}`}
            aria-pressed={snap}
            aria-label="Snap"
            title={"Snap to edges and playhead (" + shortcuts.snap + ")"}
            onClick={() => setSnap(!snap)}
          >
            <svg
              width="19"
              height="18"
              viewBox="0 0 20 18"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
            >
              <path d="M10 1v16M0 9h7M4 6l3 3-3 3M20 9h-7m3-3-3 3 3 3" />
            </svg>
          </button>
          <div className="sft-zoom-tools">
            <button
              type="button"
              className="sft-fit"
              aria-pressed={fitToView}
              title="Fit the timeline"
              onClick={() => {
                setCustomScale(null);
                setDropScale(null);
                setFitToView(true);
                setZoom(0);
                if (board.current) board.current.scrollLeft = 0;
              }}
            >
              Fit
            </button>
            <button
              className="sft-mini"
              type="button"
              disabled={scale <= fitScale}
              aria-label="Decrease timeline zoom"
              title="Zoom out"
              onClick={() => {
                anchorZoom();
                setFitToView(scale / 1.5 <= fitScale);
                setCustomScale(scale / 1.5);
              }}
            >
              <DesignIcon name="imgUnion2" />
            </button>
            <input
              type="range"
              aria-label="Timeline zoom"
              min="0"
              max={zoomSteps.length - 1}
              value={
                scale <= fitScale
                  ? 0
                  : Math.max(
                      1,
                      zoomSteps.findIndex((z) => z * 80 >= scale),
                    )
              }
              onChange={(event) => {
                setCustomScale(null);
                anchorZoom();
                setFitToView(Number(event.target.value) === 0);
                setZoom(Number(event.target.value));
              }}
            />
            <button
              className="sft-mini"
              type="button"
              disabled={scale >= Math.max(640, fitScale)}
              aria-label="Increase timeline zoom"
              title="Zoom in"
              onClick={() => {
                setFitToView(false);
                anchorZoom();
                setCustomScale(Math.min(640, scale * 1.5));
              }}
            >
              <DesignIcon name="imgUnion3" />
            </button>
          </div>
        </div>
      </div>
      {selectedSlip && <div className="sft-slip-dock" ref={setSlipDock} />}
      <Overview
        clips={project.clips}
        layers={project.layers}
        time={time}
        palette={palette}
        project={project}
        onSeek={seekOverview}
      />
      <div
        className="sft-scroll-strip"
        style={{
          position: "relative",
          height: 12,
          marginLeft: gutter,
          background: "#e0e7ee",
          padding: 0,
        }}
      >
        <div
          style={{
            position: "absolute",
            height: "100%",
            left: (100 * scroll) / width + "%",
            width: (100 * usableWidth) / width + "%",
            background: "#96aec0",
            borderRadius: 5,
            cursor: "grab",
            touchAction: "none",
          }}
          onPointerDown={(e) => resizeWindow(e, "pan")}
          onDoubleClick={() => setFitToView(true)}
        >
          {(["left", "right"] as const).map((side) => (
            <button
              type="button"
              aria-label={"Resize timeline " + side}
              key={side}
              style={{
                position: "absolute",
                [side]: 0,
                top: 0,
                height: 12,
                width: 9,
                padding: 0,
                border: "1px solid #fff",
                borderRadius: 3,
                background: "#405d76",
                cursor: "ew-resize",
                touchAction: "none",
              }}
              onPointerDown={(e) => resizeWindow(e, side)}
            />
          ))}
        </div>
      </div>
      <section
        className="sft-board"
        onPointerMoveCapture={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          pinTime.current=timeAt(e.clientX)
          cursorX.current = Math.max(
            0,
            Math.min(usableWidth, e.clientX - r.left - gutter),
          );
        }}
        onWheel={(e) => {
          if (!e.ctrlKey && !e.metaKey) return;
          anchorZoom();
          const n = Math.min(
            640,
            Math.max(fitScale, scale * Math.exp(-e.deltaY * 0.003)),
          );
          setCustomScale(n);
          setFitToView(n <= fitScale);
        }}
        data-hand-tool={handTool || undefined}
        aria-label="Timeline tracks"
        ref={board}
        onScroll={(e) => setScroll(e.currentTarget.scrollLeft)}
        onDragEnter={(e) => {
          if (
            e.dataTransfer.types.includes("Files") ||
            (e.dataTransfer.types.includes(mediaDragType) && !readOnly)
          )
            setDragging(true);
          if (
            e.target instanceof Element &&
            !e.target.closest(".sft-lane, .sft-new-row")
          )
            clearDragTarget();
        }}
        onDragOver={clearDragTarget}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            clearDragTarget();
            if (!dragged.current) setDragging(false);
          }
        }}
      >
        <div
          className="sft-sheet"
          ref={sheet}
          onPointerDown={startMarquee}
          onPointerMove={moveMarquee}
          onPointerUp={finishMarquee}
          onLostPointerCapture={(e) => {
            if (selection.current?.pointer === e.pointerId) {
              selection.current = null;
              setRect(null);
            }
          }}
          style={{
            width: gutter + width,
            ...styleVar("--sft-gutter", `${gutter}px`),
            ...styleVar("--sft-label-width", `${labelWidth}px`),
          }}
        >
          {dragging &&
            gesture &&
            (() => {
              const c = project.clips.find((c) => c.id === gesture.id);
              if (!c) return null;
              const moving=new Set(gesture.ids)
              const clips=project.clips.filter(clip=>moving.has(clip.id)||moving.has(lower(project,clip)?.id??""))
              const row=(clip:Clip)=>layers.findIndex(l=>l.id===clip.layerId)
              return (
                <div ref={ghostRef} className="sf-moving-set" style={{transform:ghostPosition.current}}>
                  {clips.map(clip=>{
                    const version=currentVersion(clip),rect=copies.current.get(clip.id),anchorRect=copies.current.get(c.id)
                    return <div key={clip.id} className="sf-drag-copy"
                      style={{width:rect?.width||Math.max(2,clip.length*scale),height:rect?.height||clipHeight||78,
                        left:rect&&anchorRect?rect.x-anchorRect.x:(clip.start-c.start)*scale,top:rect&&anchorRect?rect.y-anchorRect.y:(row(clip)-row(c))*(clipHeight||78),
                        backgroundColor:clip.spacer?"#636974":stageColor(version?.stage,project)}}>
                      {version?.thumbnail&&<img src={version.thumbnail} alt=""/>}

                    </div>
                  })}
                </div>
              );
            })()}
          {dragging && previewClip && !magnetic && (
            <div
              className="sf-grab-line"
              style={{
                left:
                  gutter + (previewClip.start + (gesture?.offset ?? 0)) * scale,
              }}
            />
          )}
          <div className="sft-head">
            <div className="sft-heading">
              <span>
                {reviewMode
                  ? "Shot timeline"
                  : readOnly
                    ? "View · protected"
                    : ""}
              </span>
              <button
                type="button"
                className="sft-mini"
                title="Add layer"
                aria-label="Add layer"
                disabled={readOnly}
                onClick={() => addLayerAbove(activeLayer)}
              >
                <Plus size={13} />
              </button>
            </div>
            <div
              className="sft-ruler"
              style={styleVar("--sft-tick", `${(tick * scale) / 4}px`)}
              role="slider"
              aria-label="Timeline playhead"
              tabIndex={0}
              aria-valuemin={0}
              aria-valuemax={duration}
              aria-valuenow={Math.min(duration, time)}
              aria-valuetext={timecode(time)}
              onKeyDown={keyboardSeek}
            >
              {ticks.map((t) => (
                <span key={t} style={{ left: t * scale }}>
                  {tick < 1
                    ? timecode(t)
                    : `${Math.floor(t / 60)}:${String(Math.floor(t) % 60).padStart(2, "0")}`}
                </span>
              ))}
              <i
                className="sft-head-marker"
                style={{ left: Math.min(width - 1, time * scale) }}
              />
            </div>
          </div>
          {layers.map(renderLayer)}
          {ranging&&<div className="sf-range-input" style={{left:gutter}}
            onPointerDown={e=>{
              if(e.button!==0||!e.isPrimary)return
              e.preventDefault();e.stopPropagation()
              e.currentTarget.setPointerCapture(e.pointerId)
              rangeOrigin.current=rangeBoundary(timeAt(e.clientX),project.clips,scale,snap,duration)
              props.onRange(null)
            }}
            onPointerMove={e=>{
              const anchor=rangeOrigin.current
              if(anchor===null||!e.currentTarget.hasPointerCapture(e.pointerId))return
              scrollDrag(e)
              const at=rangeBoundary(timeAt(e.clientX),project.clips,scale,snap,duration)
              props.onRange(at===anchor?null:{start:Math.min(at,anchor),end:Math.max(at,anchor)})
            }}
            onLostPointerCapture={()=>{rangeOrigin.current=null}}
            onClick={e=>e.stopPropagation()}/>}
          {range&&<div className="sf-range-bar" style={{left:gutter+range.start*scale,width:(range.end-range.start)*scale}}>
            <div style={styleVar("--rangeOffset",Math.min(width-range.start*scale-112,Math.max(scroll+3-range.start*scale,Math.min((range.end-range.start)*scale/2-55,scroll+usableWidth-range.start*scale-112)))+"px")}>
              <button type="button" aria-label="Link range" title={timecode(range.start)+" – "+timecode(range.end)}
                onClick={()=>props.onShareRange(range)}><Link2 size={14}/>{(range.end-range.start).toFixed(2)}s</button>
              <button type="button" aria-label="Clear range" onClick={()=>{props.onRange(null);changeTool("select")}}><X size={13}/></button>
            </div>
          </div>}
          <div
            className="sft-playhead"
            aria-hidden="true"
            style={{
              left: Math.min(gutter + width - 1, gutter + time * scale),
            }}
          />
          {rect && (
            <div
              className="sft-marquee"
              style={{
                left: rect.x,
                top: rect.y,
                width: rect.w,
                height: rect.h,
              }}
            />
          )}
        </div>
      </section>
      <div className="sft-display-controls" aria-label="Timeline display">
        <button
          type="button"
          title="Previous visible clip"
          onClick={() => props.onNavigateClip?.(-1)}
        >
          ‹
        </button>
        <button
          type="button"
          title="Next visible clip"
          onClick={() => props.onNavigateClip?.(1)}
        >
          ›
        </button>
        <button
          type="button"
          aria-pressed={versionDisplay !== "off"}
          title="Expand or collapse all stacks"
          onClick={() =>
            props.onVersionDisplayChange?.(
              versionDisplay === "off" ? props.stackMethod || "all" : "off",
            )
          }
        >
          Stack {versionDisplay === "off" ? "off" : "on"}
        </button>
        <details className="sft-marker-controls">
          <summary title="Stack method">
            {
              {
                all: "Versions",
                both: "Stages + versions",
                stages: "Stages",
                latest: "Latest",
                off: "Versions",
              }[
                versionDisplay === "off"
                  ? props.stackMethod || "all"
                  : versionDisplay
              ]
            }
            {stackMode ? " · " + stackMode : ""}
          </summary>
          <div>
            {(["all", "stages"] as const).map((key) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={versionDisplay === key || versionDisplay === "both"}
                  onChange={(e) => {
                    const other = key === "all" ? "stages" : "all";
                    props.onVersionDisplayChange?.(
                      e.target.checked
                        ? versionDisplay === other
                          ? "both"
                          : key
                        : versionDisplay === "both"
                          ? other
                          : "off",
                    );
                  }}
                />
                {key === "all" ? "All versions" : "All stages"}
              </label>
            ))}
            <select
              aria-label="Stack filter"
              value={stackMode}
              onChange={(e) => {
                setStackMode(e.target.value);
                if (versionDisplay === "off")
                  props.onVersionDisplayChange?.("all");
              }}
            >
              <option value="">All uploads</option>
              <option value="recent">Recent uploads</option>
              <option value="done">Done only</option>
              <option value="custom">Custom range</option>
            </select>
            {stackMode === "custom" && (
              <label>
                Last days
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={days}
                  onChange={(e) => setDays(Math.max(1, +e.target.value))}
                />
              </label>
            )}
          </div>
        </details>
        <label>
          Stage
          <select
            aria-label="Visible stage"
            value={props.versionStage ?? "all"}
            onChange={(e) => props.onVersionStageChange?.(e.target.value)}
          >
            <option value="all">All stages</option>
            {stageDefinitions(project).map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          title="Toggle timeline feedback"
          aria-label="Show timeline feedback"
          aria-pressed={showMarkers}
          onClick={() => {
            setLocalShowMarkers(!showMarkers);
            props.onShowFeedbackMarkersChange?.(!showMarkers);
          }}
        >
          {showMarkers ? <Eye size={15} /> : <EyeOff size={15} />} Feedback markers
        </button>
        {!readOnly && (
          <button
            type="button"
            draggable
            onDragStart={(e) =>
              e.dataTransfer.setData("application/x-new-picture-note", "1")
            }
            aria-label="Add feedback"
            title="Add feedback or drag onto the picture"
            onClick={props.onAddNote}
          >
            ＋
          </button>
        )}
        <details
          className="sft-marker-controls sf-marker-view"
          onToggle={(e) => {
            const d = e.currentTarget;
            if (!d.open) return;
            const r = d.getBoundingClientRect(),
              panel = d.querySelector("div");
            if (panel) {
              panel.style.left =
                Math.max(
                  6,
                  Math.min(r.left, window.innerWidth - panel.offsetWidth - 8),
                ) + "px";
              panel.style.bottom =
                Math.max(0, window.innerHeight - r.top + 5) + "px";
              panel.style.maxHeight = Math.max(80, r.top - 12) + "px";
            }
          }}
        >
          <summary title="Marker mode">
            <Eye size={14} />
          </summary>
          <div>
            <label>
              <input
                type="checkbox"
                checked={above}
                onChange={(e) => setAbove(e.target.checked)}
              />
              Above clips
            </label>
            <label>
              <input
                type="checkbox"
                checked={currentOnly}
                onChange={(e) => setCurrentOnly(e.target.checked)}
              />
              Current version only
            </label>
            <label>
              <input
                type="checkbox"
                checked={linked}
                onChange={(e) => setLinked(e.target.checked)}
              />
              Link sidebar filters
            </label>
            <MarkerFields visible={showMarkers} mode={markerMode} change={(mode,visible)=>{
              setLocalMarkerMode(mode)
              props.onFeedbackMarkerModeChange?.(mode)
              setLocalShowMarkers(visible)
              props.onShowFeedbackMarkersChange?.(visible)
            }}/>
          </div>
        </details>
        <button
          type="button"
          className="sft-tool-button"
          aria-pressed={codes}
          title="Show scene and shot codes"
          onClick={() => setCodes(!codes)}
        >
          #
        </button>
        <details className="sft-marker-controls">
          <summary title="Timeline statistics">▥ Stats</summary>
          <div>
            <b>
              {project.clips.length} clips · {project.layers.length} tracks
            </b>
            <span>
              {timecode(duration)} ·{" "}
              {project.feedback.filter((f) => f.status !== "draft").length}{" "}
              notes
            </span>
            <span>
              {project.clips.filter((c) => !c.versions.length).length} empty
              shots
            </span>
          </div>
        </details>
        <button
          type="button"
          title="Thumbnails only"
          aria-pressed={bare}
          onClick={() => setBare(!bare)}
        >
          <Film size={14} />
        </button>

        {!readOnly && (
          <label>
            <input
              type="checkbox"
              checked={fades}
              onChange={(e) => setFades(e.target.checked)}
            />
            Transitions
          </label>
        )}
        <label>
          <input
            type="checkbox"
            checked={large}
            onChange={(e) => setLarge(e.target.checked)}
          />
          Large thumbnails
        </label>
        <label>
          <input
            type="checkbox"
            checked={showVersion}
            onChange={(e) => setShowVersion(e.target.checked)}
          />
          Versions
        </label>
        {props.onInformationChange && (
          <label>
            Clip details
            <select
              aria-label="Information on timeline clips"
              value={information}
              onChange={(event) =>
                props.onInformationChange?.(
                  event.target.value as "minimal" | "standard" | "detailed",
                )
              }
            >
              <option value="minimal">Less</option>
              <option value="standard">Stage</option>
              <option value="detailed">Stage and uploader</option>
            </select>
          </label>
        )}
      </div>
      <LayerMenu
        id={`${uid}-layer-menu`}
        layer={menuLayer}
        readOnly={readOnly}
        trigger={layerMenu?.trigger}
        clipCount={
          menuLayer
            ? project.clips.filter((c) => c.layerId === menuLayer.id).length
            : 0
        }
        onRename={(layer) => {
          const field = document.getElementById(`${uid}-name-${layer.id}`);
          if (field instanceof HTMLInputElement) {
            field.focus();
            field.select();
          }
        }}
        onDelete={(layer) => {
          edit(
            "Delete layer",
            `Deleted ${layer.name}`,
            (p) => {
              const current = p.layers.find((l) => l.id === layer.id);
              if (!current || current.id === "parent" || current.locked)
                throw Error("This layer cannot be deleted.");
              const ids = p.clips
                .filter((c) => c.layerId === layer.id)
                .map((c) => c.id);
              if (ids.length) deleteClips(p, ids);
              p.layers = p.layers.filter((l) => l.id !== layer.id);
            },
            true,
          );
        }}
      />
    </section>
  );
}
