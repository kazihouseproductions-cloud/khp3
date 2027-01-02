import {MarkerFields,markerFields} from '../timeline/MarkerFields'
import {Audio39,Media39} from '../../../Audio39'
import type {TimelineRange} from "../timeline/range";
"use client";
import SkimFrame from "../viewer/SkimFrame";
import { setFrameRate } from "../project/rate";
import { toolKeys } from "../project/toolKeys";
import { InformationMenu } from "./StudioControls";
import { copyShots, pasteShots } from "../timeline/clipboard";
import { deleteTimelineSelection as cutSelection } from "../timeline/timelineInteraction";
import {
  MediaProcessingPending,
  MediaUploadCancellationError,
  MediaUploadCancelled,
} from "@khp/platform/media-client";
import { backendEnabled, serverApi } from "@khp/platform/server-api";
import {
  Eye,
  EyeOff,
  StepBack,
  StepForward,
  Timer,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Copy,
  Film,
  FolderOpen,
  History,
  LoaderCircle,
  Maximize2,
  MessageSquarePlus,
  Mic,
  Pencil,
  Minimize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Table2,
  ThumbsUp,
  Trash2,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import type { PlatformSnapshot } from "../../lib/platform";
import { projectsUrl } from "../../lib/scene-server";
import { mediaScope } from "../../lib/scene-server";
import { frameCapture, png } from "../media/frameCapture";
import { probeVideo } from "../media/mediaDom";
import { prepareSourceFile } from "../media/prepareSource";
import { uploadSceneFile } from "../media/serverMedia";
import ExportHistory from "../media/ExportHistory";
import { insertBinMedia } from "../media/binInsert";
import { exportFeedback } from "../media/feedbackExport";
import {
  exportVideos,
  importClips,
  importTimelineKey,
  visibleAt,
} from "../media/media";
import { timelineCanvasVersion, visibleClipsAt } from "../media/mediaPlan";
import { PlaybackPreload } from "../media/preload";
import { exportSceneVideos } from "../media/sceneExports";
import { useReviewKeys } from "./useReviewKeys";
import { pendingAnnotationPins } from "../project/frameFeedback";
import {
  canManageFeedback,
  activityForViewer,
  canReview,
  projectNames,
} from "../project/sharedReview";
import type {
  Activity,
  Clip,
  Command,
  DropTarget,
  Project,
} from "../project/types";
import {
  currentVersion,
  timecode,
  type Feedback,
  type Version,
  type ReviewStatus,
} from "../project/types";
import {
  canApproveReview,
  canCompleteReview,
  canEditTimeline,
  createTimelineSequence,
  deleteTimelineSequence,
  feedbackTimelineTime,
  personColor,
  personInitials,
  stageLabel,
  stageColor,
  shotCode,
  switchTimelineSequence,
  withFeedbackTimecodes,
} from "../project/workflow";
import { discardMediaBatch, saveMediaBatch, saveReviewMediaBatch } from "../project/storage";
import { paintFrameTag } from "../review/paintFrameTag";
import type { TaggedFrame } from "../review/frameAnnotations";
import Inspector from "../review/Inspector";
import { useFrameAnnotationQueue } from "../review/useFrameAnnotationQueue";
import type { SlipPreview } from "../timeline/SlipClip";
import Timeline from "../timeline/Timeline";
import Viewer from "../viewer/Viewer";
import ComparisonView from "../viewer/ComparisonView";
import FeedbackPresentation from "../viewer/FeedbackPresentation";
import SourceMonitor from "../viewer/SourceMonitor";
import {
  comparisonInPoint,
  comparisonSourceTime,
} from "../viewer/comparisonTime";
import { comparisonFrame, comparisonOffset } from "../viewer/comparisonLayers";
import type { TimelineTool } from "../timeline/timelineInteraction";
import Header from "./Header";
import Updates from "./Updates";
import MediaBin from "./MediaBin";
import StudioControls, { ModeSwitcher, ReviewSymbol } from "./StudioControls";
import StageSettings from "./StageSettings";
import UploadOptions, { type UploadChoice } from "./UploadOptions";
import ReviewDecision from "./ReviewDecision";
import { useStudioPreferences, type ComparisonSelection } from "./studioState";
import type { ComparisonMode } from "./studioState";
import type { SourceRange } from "../media/binOrganization";
import PanelResizeHandle from "./PanelResizeHandle";
import ClipSpecs from "./ClipSpecs";
import ReviewPlaybackControls from "./ReviewPlaybackControls";
import ShotList from "./ShotList";
import ShotWorkflowControls from "./ShotWorkflowControls";
import TaskDeliveryControls from "./TaskDeliveryControls";
import {
  pendingFeedbackDispatch,
  releaseFeedbackDispatch,
} from "../project/taskDispatch";
import type { WorkspaceMode } from "./studioState";
import { uploadTargetForMode } from "./modeAccess";
import { completedFeedbackForUpload } from "./uploadReview";
import {
  effectiveFeedbackDefaults,
  type FeedbackDefaults,
} from "../review/feedbackDefaults";
import { appendTextTag } from "../review/textTagFeedback";
import {
  feedbackDepartmentDefinitions,
  feedbackDepartmentStyle,
} from "../review/feedbackDepartments";
import {
  filteredReviewProject,
  feedbackCanLoop,
} from "../viewer/reviewFilters";
import {
  canUploadToShot,
  visibleProjectForActor,
  shotReviewStatus,
} from "../project/shotWorkflow";
import { writeClipSpec, type ClipSpec } from "../project/clipSpecs";
import {
  adjacentFeedback, reviewLoopAt, comparisonForFeedback,
  feedbackReviewWindow,
  loopReviewTime,
  nearestReviewNote,
  reviewNotes,
} from "../viewer/reviewPlayback";
import { useServerWorkspace } from "./useServerWorkspace";
import { useWorkspace } from "./useWorkspace";
import "./studio.css";
import "./studioIteration.css";
import "./studioRefinement.css";
import "./studioEditingPass.css";
import "./workbench.css";
import Story from "../../../Story";
import {fromEdit,toEdit} from "./link38";

const useProjectWorkspace = backendEnabled ? useServerWorkspace : useWorkspace;
const savedStatus = backendEnabled ? "Saved to server" : "Saved to KHP Portal";

type Modal = { revision: number } | null;
type FailedImport =
  | {
      kind: "prepare";
      error: string;
      processing: boolean;
      files: File[];
      target: DropTarget;
      timeline: string;
    }
  | { kind: "save"; error: string };
const parentTarget: DropTarget = { kind: "cell", layerId: "parent", time: 0 };
export default function Workspace({
  projectId,
  connection,
  feedbackId,
  replyThread,
  session,
  onFiles,
}: {
  projectId: string;
  session: PlatformSnapshot;
  connection: PlatformSnapshot["connections"][number] | undefined;
  feedbackId: string | null;
  replyThread: string | null;
  onFiles: () => void;
}) {
  const author = session.actor.name;
  const [notice, setNotice] = useState("");
  const timer = useRef(0);
  const notify = useCallback((message: string) => {
    setNotice(message);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNotice(""), 6000);
  }, []);
  const ws = useProjectWorkspace(projectId, session, connection, notify);
  const [stored62, setPreferences] = useStudioPreferences(projectId);
  const permit62=k=>!parent.qStudio.positionTabs||parent.qStudio.positionTabs.includes('flow/'+k)
  const preferences=permit62(stored62.mode)?stored62:{...stored62,mode:['view','review','edit'].find(permit62)||'view'};
  const [deskDock,setDeskDock]=useState(parent.qStudio.dockSide||'')
  useEffect(()=>{parent.qStudio.dock=setDeskDock;setDeskDock(parent.qStudio.dockSide||'')},[])
  const [point,setDeskPoint]=useState<{x:number,y:number}|null>(null)
  const [link,setDeskLink]=useState<any>(null)
  const [linkText,setLinkText]=useState('')
  const [linkStatus,setLinkStatus]=useState('')
  const allowEdit = canEditTimeline(session.actor) && !parent.qStudio.view;
  useEffect(()=>{const mode=process.env.KHP_AUTH?parent.qStudio.requestedMode:new URLSearchParams(parent.location.search).get('mode');if(process.env.KHP_AUTH && mode==='upload' && permit62('upload') && parent.qStudio.canUpload){
    setUploadView(true);setPreferences(p=>({...p,mode:'review',leftCollapsed:false,leftTab:'shots',reviewTimelineVisible:true,rightCollapsed:false}));return
  }
  if(permit62(mode)&&((allowEdit&&mode==='edit')||mode==='view'||mode==='review'))setPreferences(p=>({...p,mode}))},[allowEdit])
  const allowApprove = canApproveReview(session.actor);
  const [cinema, setCinema] = useState(false);
  const [boardMode,setBoardMode]=useState(()=>parent.qStudio.storyMode?'story':'')
  const [boardFocus,setBoardFocus]=useState(()=>parent.qStudio.storyFocus||{})
  const [expanded,setExpanded]=useState(!!parent.qStudio.animaticMode)
  const [hasStory,setHasStory]=useState(()=>!!parent.qStudio.story?.()?.shots?.length)
  useEffect(()=>{
    const update=()=>setHasStory(!!parent.qStudio.story()?.shots?.length)
    parent.addEventListener('storychange',update)
    return ()=>parent.removeEventListener('storychange',update)
  },[])
  const [transfer,report]=useState(''),linking=useRef(false)
  async function switchBoard(mode:string,request='edit'){
    if(mode&&!permit62('story')||!mode&&!['view','edit','review','upload'].some(permit62))return false
    if(linking.current||voiceBusy||annotations.hasPending()||jobRef.current){notify('Finish the current operation first.');return false}
    linking.current=true
    try{
      if(await parent.qStudio.flushStory?.()===false)return false
      if(process.env.KHP_AUTH){
        if(!!mode!==!!boardMode)parent.qStudio.switchFlow(mode?'story':'cut',request)
        return false
      }
      pause()
      if(allowEdit&&!parent.qStudio.storyReadOnly){
       if(mode==='story'&&!boardMode)await fromEdit(ws.latest.current.project,report)
       if(!mode&&boardMode)await toEdit(ws,report)
      }
      setHasStory(!!parent.qStudio.story()?.shots?.length)
      setBoardMode(mode)
      return true
    }catch(e){if(confirm('Shot sync paused. '+e.message+' Continue without syncing?')){setBoardMode(mode);return true}return false}
    finally{linking.current=false;report('')}
  }
  useEffect(()=>{
    if(process.env.KHP_AUTH||!ws.ready||!allowEdit||parent.qStudio.storyReadOnly)return
    const sync=async()=>{
     if(linking.current||boardMode)return
     linking.current=true
     try{await toEdit(ws,report)}catch(e){notify('Storyboard sync paused. '+e.message)}finally{linking.current=false;report('')}
    }
    if(!ws.latest.current.project.clips.length)void sync()
    parent.addEventListener('storychange',sync)
    return()=>parent.removeEventListener('storychange',sync)
  },[ws.ready,boardMode])
  const syncNotice=transfer?<div style={{position:'absolute',inset:0,zIndex:5000,background:'#172d4266',display:'grid',placeItems:'center'}}><strong style={{padding:18,background:'white',color:'#163442',borderRadius:10}}>{transfer}</strong></div>:null
  const [uploadView, setUploadView] = useState(()=>permit62('upload')&&!['view','edit','review','story'].some(permit62));
  const access =
    (
      ws.state.project.workspaceSettings?.previewRoles as
        | Record<string, string>
        | undefined
    )?.[session.actor.id] ?? "member";
  const limited = !allowEdit && access !== "member";
  const commenting =
    (!process.env.KHP_AUTH || parent.qStudio.canComment) && canReview(session.actor) && (!limited || access === "comment");
  const cleanViewer = preferences.mode === "view" || limited;
  const hidePanels = cinema || cleanViewer;
  const markers = cleanViewer
    ? (preferences.viewerMarkers ?? true)
    : preferences.mode === "edit"
      ? (preferences.editMarkers ?? false)
      : preferences.showFeedbackMarkers;
  function setMarkers(value: boolean) {
    setPreferences((p) => ({
      ...p,
      [cleanViewer
        ? "viewerMarkers"
        : p.mode === "edit"
          ? "editMarkers"
          : "showFeedbackMarkers"]: value,
    }));
  }
  const markerChoices = (
    <MarkerFields visible={markers} mode={preferences.feedbackMarkerMode}
      change={(mode,visible)=>setPreferences(p=>({
        ...p,feedbackMarkerMode:mode,
        [cleanViewer?'viewerMarkers':p.mode==='edit'?'editMarkers':'showFeedbackMarkers']:visible
      }))}>
      {!cleanViewer && <label className="sf-review-checkbox" title="Include feedback from previous versions">
        <input type="checkbox" aria-label="Include previous versions" checked={preferences.showPrevious}
          onChange={()=>setPreferences(p=>({...p,showPrevious:!p.showPrevious}))}/>
        Prior versions
      </label>}
    </MarkerFields>
  )
  const showTimeline =
    !hidePanels &&
    (preferences.mode === "edit" || preferences.reviewTimelineVisible);
  const editing = preferences.mode === "edit" && allowEdit && !cinema;
  const [wide46,widen46]=useState(localStorage.wide46==='yes')
  const [tool, setTool] = useState<TimelineTool>("select");
  const [editPanel, setEditPanel] = useState<"specs" | "review">("specs");
  const [quickComment, setQuickComment] = useState("");
  const [trimFrame, setTrimFrame] = useState<{
    id?: string;
    poster?: string;
    at: number;
    amount: number;
    length: number;
    side: string;
  } | null>(null);
  const [scrubPreview, setScrubPreview] = useState<{
    fraction: number;
    name: string;
    thumbnail?: string;
    media?: string;
    source?: number;
    at: number;
  } | null>(null);
  const rateFps = Number(ws.state.project.workspaceSettings?.fps) || 24;
  useEffect(() => {
    setFrameRate(rateFps);
    return () => setFrameRate(24);
  }, [rateFps]);
  const [minimal, setMinimal] = useState(false);
  const [sideControls, setSideControls] = useState(false);
  const [viewerFeedback, setViewerFeedback] = useState(false);
  useEffect(() => {
    const dismiss = (e: PointerEvent) => {
      const el = e.target as HTMLElement;
      document
        .querySelectorAll<HTMLDetailsElement>(
          ".sf-studio details[open],.sft-marker-controls[open]",
        )
        .forEach((d) => {
          if (
            !d.contains(el) &&
            d.querySelector(":scope > summary") &&
            !d.matches(".rv-source-details,.sf-shot-upload-access")
          )
            d.open = false;
        });
      if (el instanceof HTMLDialogElement && el.open) {
        const r = el.getBoundingClientRect();
        if (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        )
          el.requestClose();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);
  useEffect(() => {
    function outside(e: PointerEvent) {
      if (!(e.target as Element).closest(".sf-cinema-comment"))
        setQuickCommentOpen(false);
    }
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, []);
  const [quickCommentOpen, setQuickCommentOpen] = useState(false);
  const [quickDepartments, setQuickDepartments] = useState<string[]>([]);
  const [quickAssignee, setQuickAssignee] = useState("");
  const [quickAnchor, setQuickAnchor] = useState<{
    clipId: string;
    versionId: string;
    sourceTime: number;
    timelineTime: number;
  } | null>(null);
  const [approvalFlash, setApprovalFlash] = useState(false);
  const [deleteSequenceId, setDeleteSequenceId] = useState<string | null>(null);
  const deleteSequenceDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (deleteSequenceId) deleteSequenceDialog.current?.showModal();
    else deleteSequenceDialog.current?.close();
  }, [deleteSequenceId]);
  useEffect(() => {
    if (!approvalFlash) return;
    const timer = window.setTimeout(() => setApprovalFlash(false), 950);
    return () => window.clearTimeout(timer);
  }, [approvalFlash]);
  const [barHost,setBarHost]=useState<HTMLDivElement|null>(null)
  const [viewerControlsHost, setViewerControlsHost] =
    useState<HTMLDivElement | null>(null);
  const [composerControlsHost, setComposerControlsHost] =
    useState<HTMLDivElement | null>(null);
  const [composerRequest, setComposerRequest] = useState<{
    kind: "text" | "voice" | "drawing";
    sequence: number;
    department?: string;
  } | null>(null);
  const [drawingActive, setDrawingActive] = useState(false);
  const [liveSpec, setLiveSpec] = useState<{
    clipId: string;
    value: ClipSpec;
  } | null>(null);
  const [manualInspection, setManualInspection] = useState(false);
  const [loopFeedbackId, setLoopFeedbackId] = useState<string | null>(null);
  const [skippedLoop,skipThrough]=useState<{clipId:string;through:number}|null>(null)
  const reviewLoopRef = useRef<{ start: number; end: number } | null>(null);
  const [sessionExit, setSessionExit] = useState<
    WorkspaceMode | "files" | null
  >(null);
  const [sendingSession, setSendingSession] = useState(false);
  const sessionExitDialog = useRef<HTMLDialogElement>(null);
  const magnetic=true;
  window.qMagnetic=magnetic
  const [stageSettings, setStageSettings] = useState(false);
  const [comparison, setComparison] = useState<ComparisonSelection | null>(
    null,
  );
  const [dismissedComparison, setDismissedComparison] = useState<string | null>(
    null,
  );
  const [previewVersion, setPreviewVersion] = useState<{
    clipId: string;
    versionId: string;
  } | null>(null);
  const [hoveredFeedback, setHoveredFeedback] = useState<string | null>(null);
  const [sourceVersion, setSourceVersion] = useState<Version | null>(null);
  const [reviewDecision, setReviewDecision] = useState<{
    clipId: string;
    versionId: string;
    decision: "approve" | "return";
  } | null>(null);
  const batch = useRef<{ file: File; target: DropTarget }[]>([]);
  const [pendingUpload, setPendingUpload] = useState<{
    files: File[];
    target: DropTarget;
    bin?: boolean;
  } | null>(null);
  const uploadToBin = useRef(false);
  const uploadReviewSelected = useRef<string[] | null>(null);
  const [uploadOptionsBusy, setUploadOptionsBusy] = useState(false);
  const [sequenceForm, setSequenceForm] = useState<"new" | "duplicate" | null>(
    null,
  );
  const [sequenceName, setSequenceName] = useState("");
  const sequenceDialog = useRef<HTMLDialogElement>(null);
  const timelineResize = useRef<{ y: number; height: number } | null>(null);
  useEffect(() => {
    if (sequenceForm) sequenceDialog.current?.showModal();
    else sequenceDialog.current?.close();
  }, [sequenceForm]);
  useEffect(() => {
    if (!allowEdit && preferences.mode === "edit")
      setPreferences((p) => ({ ...p, mode: "view" }));
  }, [allowEdit, preferences.mode, setPreferences]);
  const annotations = useFrameAnnotationQueue({
    session,
    current: () => ws.latest.current,
    edit: ws.edit,
    flush: ws.flush,
    notify,
    defaults: (clip) =>
      effectiveFeedbackDefaults(
        ws.latest.current.project,
        clip,
        projectId,
        session.actor.id,
      ),
  });
  const aliases = ws.state.project.workspaceSettings?.displayNames as
    | Record<string, string>
    | undefined;
  const team = useMemo(
    () =>
      session.directory.map((p) =>
        aliases?.[p.id]?.trim() ? { ...p, name: aliases[p.id].trim() } : p,
      ),
    [session.directory, aliases],
  );
  const project = useMemo(() => {
    const visible = visibleProjectForActor(
      backendEnabled ? ws.state.project : projectNames(ws.state.project, team),
      session.actor,
    );
    const policy = visible.workspaceSettings?.communication;
    if (!policy || policy === "open" || session.actor.role !== "Member")
      return visible;
    const leaders = new Set(
      session.directory
        .filter((p) => ["Admin", "Executive", "Supervisor"].includes(p.role))
        .map((p) => p.id),
    );
    const mine = session.actor.id;
    const feedback = visible.feedback
      .filter(
        (n) =>
          n.authorId === mine ||
          n.assigneeId === mine ||
          (policy === "supervisors" && leaders.has(n.authorId || "")),
      )
      .map((n) => ({
        ...n,
        replies: n.replies?.filter(
          (r) => r.authorId === mine || leaders.has(r.authorId || ""),
        ),
      }));
    return { ...visible, feedback };
  }, [ws.state.project, team, session.directory, session.actor]);
  const restricted =
    session.actor.role === "Member" &&
    !!project.workspaceSettings?.communication &&
    project.workspaceSettings.communication !== "open";
  const reviewProject = useMemo(
    () => filteredReviewProject(project, preferences),
    [
      project,
      preferences.feedbackStatuses,
      preferences.feedbackDepartment,
      preferences.feedbackAuthor,
      preferences.showPrevious,
    ],
  );
  const pictureProject = useMemo(() => {
    if (!liveSpec) return project;
    const next = {
      ...project,
      workspaceSettings: { ...project.workspaceSettings },
    };
    writeClipSpec(next, liveSpec.clipId, liveSpec.value);
    return next;
  }, [project, liveSpec]);
  parent.qStudio.flush=()=>ws.flushLocal()
  const queuedFeedback = useMemo(
    () =>
      [],
    [project, session.actor.id],
  );
  useEffect(() => {
    if (sessionExit) sessionExitDialog.current?.showModal();
    else sessionExitDialog.current?.close();
  }, [sessionExit]);
  useEffect(() => {
    if (!queuedFeedback.length) return;
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [queuedFeedback.length]);
  const activity = useMemo(
    () =>
      backendEnabled
        ? project.activity
        : activityForViewer(
            project.activity,
            session.actor,
            session.directory,
            ws.state.aliasSeed ?? projectId,
          ),
    [
      project.activity,
      ws.state.aliasSeed,
      session.actor,
      session.directory,
      projectId,
    ],
  );
  const [selection, setSelection] = useState<string[]>([]),
    [activeLayerId, setActiveLayerId] = useState("parent"),
    [time, setTime] = useState(0),
    [playing, setPlaying] = useState(false),
    [buffering, setBuffering] = useState(false),
    clock = useRef(0);
  const clipboard = useRef<ReturnType<typeof copyShots> | null>(null);
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function reveal() {
      clearTimeout(timer);
      setIdle(false);
      if (playing) timer = setTimeout(() => setIdle(true), 2000);
    }
    reveal();
    window.addEventListener("pointermove", reveal);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", reveal);
    };
  }, [playing]);
  const [rate, setRate] = useState(1),
    [viewerInfo, setViewerInfo] = useState(false);
  const [level, setLevel] = useState(0);
  const playbackFrame = useRef(0);
  const picture = useRef<HTMLDivElement>(null);
  const displayedTime = useRef(time);
  const [preload] = useState(() => new PlaybackPreload());
  const playbackUrl = useCallback((id: string) => preload.url(id), [preload]);
  useLayoutEffect(() => {
    displayedTime.current = time;
  }, [time]);
  const revealTimeRef = useRef<((time: number) => void) | null>(null);
  const [slipPreview, setSlipPreview] = useState<SlipPreview | null>(null);
  const selected = useMemo(
    () => selection.filter((id) => project.clips.some((c) => c.id === id)),
    [selection, project.clips],
  );
  const duration = useMemo(
    () => project.clips.reduce((n, c) => Math.max(n, c.start + c.length), 0),
    [project.clips],
  );
  const [snap, setSnap] = useState(true),
    [host, setHost] = useState<HTMLElement | null>(null),
    videoRef = useRef<HTMLVideoElement>(null);
  const { bindings, keyButton, legend } = useReviewKeys(
    project,
    "sf.reviewKeys." + projectId + "." + session.actor.id,
  );
  const [chosenNote, chooseNote] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null),
    [focusSeq, setFocusSeq] = useState(0),
    [reviewId, setReviewId] = useState<string | null>(null),
    [pinIds, setPinIds] = useState<string[] | null>(null);
  const [modal, setModal] = useState<Modal>(null),
    [mobile, setMobile] = useState("editor");
  const [range,setRange] = useState<TimelineRange|null>(null)
  useEffect(()=>setRange(null),[project.activeSequenceId,projectId,duration])
  async function shareMoment(selection?:TimelineRange){
    if (selection && !(selection.start >= 0 && selection.end > selection.start && selection.end <= duration))
      return notify("Choose a range within the current timeline.");
    try {
      if(await parent.qStudio.flush?.()===false)throw Error();
    } catch {
      return notify("Save the timeline before sharing this moment.");
    }
    const cursor = parent.qStudio.time;
    const at = selection && (cursor < selection.start || cursor >= selection.end) ? selection.start : cursor;
    const shot = parent.qStudio.moment(at);
    if(!shot)return notify('Move the playhead onto a shot')
    const ref=selection ? {...shot,rangeStart:selection.start,rangeEnd:selection.end} : shot
    pause();setQuickCommentOpen(false);setDeskLink(ref);setLinkText('');setLinkStatus('Copying…')
    try{await parent.qStudio.copyMoment(ref);setLinkStatus('Timecode copied');notify('Timecode copied')}catch{setLinkStatus('Copy again to allow clipboard access')}
  }
  useEffect(()=>{
   let timer
   const away=e=>{
    if(!link)return
    const on=e.target.closest?.('.deskMoment,.moment49')
    clearTimeout(timer)
    if(on||e.type==='pointermove'&&(linkText||document.activeElement?.closest('.deskMoment')))return
    if(e.type==='pointermove')timer=setTimeout(()=>setDeskLink(null),600)
    else setDeskLink(null)
   }
   const key=e=>{
    if(e.key==='Escape'&&link){setDeskLink(null);return}
    if(e.code!=='KeyL'||e.shiftKey||e.altKey||e.metaKey||e.ctrlKey||e.target.closest?.('input,select,textarea,[contenteditable]'))return
    e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)shareMoment(range??undefined)
   }
   window.addEventListener('keydown',key,true);document.addEventListener('pointerdown',away,true);document.addEventListener('pointermove',away);parent.document.addEventListener('pointerdown',away,true)
   return()=>{clearTimeout(timer);window.removeEventListener('keydown',key,true);document.removeEventListener('pointerdown',away,true);document.removeEventListener('pointermove',away);parent.document.removeEventListener('pointerdown',away,true)}
  },[range,link,linkText,duration])
  const [handTool, setHandTool] = useState(false);
  const toggleHandTool = useCallback(() => {
    setHandTool((active) => !active);
    setMobile("editor");
  }, []);
  const [job, setJob] = useState(""),
    jobRef = useRef<AbortController | null>(null),
    importing = useRef(false),
    picker = useRef<HTMLInputElement>(null),
    target = useRef(parentTarget),
    commandRef = useRef<((cmd: Command) => void) | null>(null);
  const [failedImport, setFailedImport] = useState<FailedImport | null>(null);
  const [savingTimeline, setSavingTimeline] = useState(false);
  const [showExports, setShowExports] = useState(false);
  const [exportWaiting, setExportWaiting] = useState(false);
  const staleImport = useMemo(
    () =>
      failedImport?.kind === "prepare" &&
      failedImport.timeline !== importTimelineKey(ws.state.project),
    [failedImport, ws.state.project],
  );
  useEffect(() => {
    if (failedImport?.kind === "save" && ws.status === savedStatus)
      setFailedImport(null);
  }, [ws.status, failedImport]);
  const timelineProject = project;
  const pendingPins = useMemo(
    () => pendingAnnotationPins(project, annotations.previews),
    [project, annotations.previews],
  );
  useEffect(() => {
    return () => {
      jobRef.current?.abort();
      preload.clear();
      clearTimeout(timer.current);
    };
  }, [preload]);
  const position = useCallback((t: number) => {
    clock.current = Math.max(0, t);
    setTime(clock.current);
  }, []);
  const seek = useCallback(
    (t: number) => {
      setReviewId(null);
      setManualInspection(false);
      chooseNote(null);
      skipThrough(null);
      setLoopFeedbackId(null);
      position(Math.min(t, duration));
    },
    [duration, position],
  );
  const pause = useCallback(
    (frameTime?: number) => {
      cancelAnimationFrame(playbackFrame.current);
      setPlaying(false);
      if (frameTime !== undefined) position(frameTime);
    },
    [position],
  );
  const play = useCallback(() => {
    if (!duration) return;
    setReviewId(null);
    setSourceVersion(null);
    if (clock.current >= duration) {skipThrough(null);position(0)}
    setPlaying((on) => !on);
  }, [duration, position]);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let waiting = false;
    const frame = (value: number) => Math.floor(value * rateFps + 0.000001);
    function tick(now: number) {
      const elapsed = Math.min((now - last) / 1000, 0.1) * rate;
      last = now;
      playbackFrame.current = requestAnimationFrame(tick);
      // Wait for React to install the players for this frame at a clip boundary.
      if (frame(displayedTime.current) !== frame(clock.current)) return;
      const videos =
        picture.current?.querySelectorAll<HTMLVideoElement>(
          "video[data-playback-clip]",
        ) ?? [];
      for (const video of Array.from(videos)) {
        const speed = Math.max(
          0.0625,
          Math.min(16, rate * Number(video.dataset.sfSpeed || 1)),
        );
        if (video.playbackRate !== speed) video.playbackRate = speed;
      }
      const pending = Array.from(videos).some((video) => {
        const src = video.getAttribute("src");
        return (
          !src ||
          video.currentSrc !== new URL(src, document.baseURI).href ||
          video.seeking ||
          (video.readyState < 3 && !(video.ended && video.readyState >= 2))
        );
      });
      if (pending !== waiting) {
        waiting = pending;
        setBuffering(waiting);
        return;
      }
      if (waiting) return;
      const t = Math.min(
        duration,
        loopReviewTime(clock.current + elapsed, reviewLoopRef.current),
      );
      clock.current = t;
      setTime(frame(t) / rateFps);
      if (t >= duration) {
        cancelAnimationFrame(playbackFrame.current);
        setPlaying(false);
      }
    }
    playbackFrame.current = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(playbackFrame.current);
      setBuffering(false);
    };
  }, [playing, duration, rate, rateFps]);
  useEffect(() => {
    if (clock.current > duration) position(duration);
  }, [duration, position]);
  const [hiddenVersions, setHiddenVersions] = useState<string[]>([]);
  const stacking = preferences.versionDisplay !== "off";
  const playbackProject = useMemo(
    () =>
      !stacking || !hiddenVersions.length
        ? project
        : {
            ...project,
            clips: project.clips.map((c) => {
              if (!hiddenVersions.includes(c.id + ":" + c.active)) return c;
              const next = [...c.versions]
                .reverse()
                .find((v) => !hiddenVersions.includes(c.id + ":" + v.id));
              return next
                ? {
                    ...c,
                    active: next.id,
                    offset: next.originalPlacement?.offset ?? c.offset,
                  }
                : { ...c, hidden: true };
            }),
          },
    [project, stacking, hiddenVersions],
  );
  function showVersion(id: string, v: string, show: boolean) {
    const key = id + ":" + v;
    setHiddenVersions((list) =>
      show ? list.filter((x) => x !== key) : [...new Set([...list, key])],
    );
    setPreviewVersion(null);
    setReviewId(null);
    if (effectiveComparison?.clipId === id) versionVisibility(id, v, show);
  }
  const masterStack = visibleClipsAt(playbackProject, time);
  const stack = masterStack;
  const canvasSource = useMemo(() => timelineCanvasVersion(project), [project]);
  const explicitSubject = project.clips.find(
    (c) =>
      c.id === (comparison?.clipId ?? previewVersion?.clipId) &&
      time >= c.start &&
      time < c.start + c.length,
  );
  const gapAtPlayhead = [...project.clips]
    .reverse()
    .find(
      (clip) =>
        !clip.versions.length &&
        !clip.hidden &&
        clip.start <= time &&
        time < clip.start + clip.length &&
        project.layers.some(
          (layer) => layer.id === clip.layerId && layer.visible,
        ),
    );
  const baseClip = explicitSubject ?? stack.at(-1) ?? gapAtPlayhead,
    review = project.feedback.find((f) => f.id === reviewId),
    historical = review && project.clips.find((c) => c.id === review.clipId);
  const highlightedClips = useMemo(
    () =>
      project.clips.filter((clip) => {
        if (
          preferences.stageView !== "current" &&
          currentVersion(clip)?.stage !== preferences.stageView
        )
          return false;
        if (preferences.highlight === "all") return true;
        const version = currentVersion(clip);
        if (preferences.highlight === "updated")
          return (
            clip.versions.length > 1 &&
            !!version &&
            Date.now() - version.created < 5 * 86400000
          );
        if (preferences.highlight === "new")
          return !!version && Date.now() - version.created < 5 * 86400000;
        return (
          shotReviewStatus(project, clip) === preferences.highlight ||
          project.feedback.some(
            (f) => f.clipId === clip.id && f.status === preferences.highlight,
          )
        );
      }),
    [project, preferences.highlight, preferences.stageView],
  );
  const highlightIds = highlightedClips.map((c) => c.id);
  const reviewing=preferences.mode==="review"&&!cleanViewer
  const activeLoop=reviewing && preferences.feedbackLoop
    ? reviewLoopAt(reviewProject,baseClip,time,preferences.feedbackWindow,preferences.feedbackLoopStatuses,loopFeedbackId,skippedLoop)
    : null
  const loopNote=activeLoop?reviewProject.feedback.find(note=>note.id===activeLoop.feedbackId):undefined
  const nearbyReviewNote =
    (preferences.feedbackLoop &&
    loopNote &&
    loopNote.clipId === baseClip?.id &&
    !!baseClip &&
    Math.abs(time - feedbackTimelineTime(loopNote, baseClip)) <=
      preferences.feedbackWindow
      ? loopNote
      : undefined) ??
    nearestReviewNote(
      reviewProject,
      baseClip,
      time,
      preferences.showPrevious,
      preferences.feedbackWindow,
    );
  const reviewable = !!baseClip && baseClip.versions.length > 1;
  const insideReviewWindow =
    preferences.comparisonWindow === "shot" || !!nearbyReviewNote;
  const automaticComparison: ComparisonSelection | null =
    baseClip &&
    reviewable &&
    insideReviewWindow &&
    !previewVersion &&
    !review &&
    preferences.mode === "review" &&
    dismissedComparison!==baseClip.id && preferences.autoCompare === "auto"
      ? {
          ...comparisonForFeedback(baseClip, nearbyReviewNote)!,
          automatic: true,
        }
      : null;
  const effectiveComparison =
    drawingActive || editing || cleanViewer || review
      ? null
      : comparison?.clipId === baseClip?.id &&
          (!comparison?.automatic ||
            (preferences.autoCompare === "auto" && insideReviewWindow))
        ? comparison
        : automaticComparison;
  reviewLoopRef.current=activeLoop
  useEffect(()=>{
    if(activeLoop && loopFeedbackId!==activeLoop.feedbackId)setLoopFeedbackId(activeLoop.feedbackId)
    if(!activeLoop&&loopFeedbackId)setLoopFeedbackId(null)
    if(skippedLoop&&(!reviewing||!preferences.feedbackLoop||skippedLoop.clipId!==baseClip?.id))skipThrough(null)
  },[activeLoop?.feedbackId,loopFeedbackId,skippedLoop,reviewing,preferences.feedbackLoop,baseClip?.id])
  function continuePastLoop(){
    if(!activeLoop)return
    skipThrough({clipId:activeLoop.clipId,through:activeLoop.point})
    reviewLoopRef.current=null
    setLoopFeedbackId(null)
    chooseNote(null)
    setReviewId(null)
    setSourceVersion(null)
    setPlaying(true)
  }
  useEffect(() => {
    if (!playing) return;
    if (
      comparison &&
      !project.clips.some(
        (c) =>
          c.id === comparison.clipId &&
          time >= c.start &&
          time < c.start + c.length,
      )
    )
      setComparison(null);
    if (
      previewVersion &&
      !project.clips.some(
        (c) =>
          c.id === previewVersion.clipId &&
          time >= c.start &&
          time < c.start + c.length,
      )
    )
      setPreviewVersion(null);
  }, [playing, time, comparison, previewVersion, project.clips]);
  let activeClip =
    review && historical
      ? {
          ...historical,
          active: review.versionId,
          start: time,
          offset: review.sourceTime,
        }
      : baseClip &&
          slipPreview?.id === baseClip.id &&
          slipPreview.version === baseClip.active
        ? { ...baseClip, offset: slipPreview.offset }
        : baseClip;
  if (activeClip && !review) {
    const versionId =
      effectiveComparison?.b ??
      (previewVersion?.clipId === activeClip.id
        ? previewVersion.versionId
        : undefined);
    const version = activeClip.versions.find((v) => v.id === versionId);
    if (version)
      activeClip = {
        ...activeClip,
        active: version.id,
        offset: effectiveComparison
          ? comparisonFrame(
              activeClip,
              version,
              time,
              comparisonOffset(effectiveComparison, version.id),
            ).time -
            (time - activeClip.start)
          : comparisonInPoint(activeClip, version),
      };
  }
  const activeMedia = activeClip && currentVersion(activeClip)?.mediaId;
  const boundary = activeClip ? activeClip.start + activeClip.length : undefined;
  const upcomingMedia = useMemo(() => {
    if (boundary === undefined || review || comparison) return;
    const next = visibleClipsAt(playbackProject, boundary).at(-1);
    return next && currentVersion(next)?.mediaId;
  }, [playbackProject, boundary, review, comparison]);
  useEffect(() => {
    if (!playing || buffering || !activeMedia || !upcomingMedia || !videoRef.current) return;
    return preload.watch(videoRef.current, activeMedia, upcomingMedia);
  }, [playing, buffering, activeMedia, upcomingMedia, preload]);
  parent.qStudio.time=time
  parent.qStudio.clip=activeClip?.id
  if(process.env.KHP_AUTH)parent.qStudio.moment=(at:number)=>{
    if(!Number.isFinite(at))return
    const clip=visibleClipsAt(playbackProject,at).filter(c=>!c.spacer).at(-1)
    return clip?{name:clip.name,id:clip.id,at}:undefined
  }
  const seekFeedback = useCallback(
    (id: string, panel?: "editor" | "inspector") => {
      const p = ws.latest.current.project,
        f = p.feedback.find((f) => f.id === id),
        c = f && p.clips.find((c) => c.id === f.clipId);
      if (!f || !c || (f.versionId && !c.versions.some((v) => v.id === f.versionId))) {
        notify("This feedback is unavailable.");
        return false;
      }
      setComparison(null);
      setPreviewVersion(null);
      setDismissedComparison(preferences.mode === "review" ? null : c.id);
      const t = feedbackTimelineTime(f, c),
        at = Math.min(Math.max(t, c.start), c.start + c.length);
      const timeline = visibleAt(p, at);
      setReviewId(
        t !== at ||
          timeline?.id !== c.id ||
          (f.versionId !== c.active && (id === feedbackId || preferences.mode !== "review"))
          ? id
          : null,
      );
      pause();
      position(at);
      revealTimeRef.current?.(at);
      setSelection([c.id]);
      skipThrough(null);setLoopFeedbackId(id);
      setManualInspection(false);
      if (panel) setMobile(panel);
      return true;
    },
    [ws.latest, pause, position, notify, preferences.mode, feedbackId],
  );
  const openFeedback = useCallback(
    (id: string) => {
      if (seekFeedback(id)) {
        chooseNote(id);
        setFocused(id);
        setFocusSeq((n) => n + 1);
      }
    },
    [seekFeedback, setPreferences],
  );
  const focusFeedback = useCallback(
    (id: string) => {
      const note = ws.latest.current.project.feedback.find(
        (item) => item.id === id,
      );
      if (!note) return;
      setSelection([note.clipId]);
      setManualInspection(true);
      setFocused(id);
      setFocusSeq((n) => n + 1);
      seekFeedback(id);
      chooseNote(id);
    },
    [ws.latest, setPreferences, seekFeedback],
  );
  const openedFeedback = useRef<string | null>(null);
  useEffect(() => {
    if (ws.ready && feedbackId && openedFeedback.current !== feedbackId) {
      openedFeedback.current = feedbackId;
      const current = ws.latest.current.project;
      const shot = current.clips.find((c) => c.id === feedbackId && !c.spacer);
      if(shot){
        const { at, sharedStart: start, sharedEnd: end } = parent.qStudio;
        const target = at ?? shot.start;
        if (!Number.isFinite(target) || target < shot.start || target >= shot.start + shot.length) {
          notify("This frame is no longer in the linked shot.");
          return;
        }
        seek(target);
        setSelection([shot.id]);
        if (Number.isFinite(start) && start >= 0 && end > start && end <= duration)
          setRange({start, end});
      } else {
        const note = current.feedback.find((f) => f.id === feedbackId && f.status !== "draft");
        if (!note) notify("This SceneFlow source is unavailable.");
        else if (!note.clipId && !note.versionId) parent.qStudio.jumpItem(note.id, "Tasks");
        else openFeedback(feedbackId);
      }
    }
  }, [ws.ready, feedbackId, openFeedback]);
  const command = useCallback(
    (cmd: Command) => {
      if (!editing) {
        notify("Switch to Edit mode to change the timeline.");
        return;
      }
      if (cmd === "slip") setMobile("editor");
      setReviewId(null);
      commandRef.current?.(cmd);
    },
    [editing, notify],
  );
  const [stamp, setStamp] = useState("");
  const stampTimer = useRef<number>(0);
  function flashStamp(text: string) {
    setStamp(text);
    window.clearTimeout(stampTimer.current);
    stampTimer.current = window.setTimeout(() => setStamp(""), 1450);
  }
  function postTag(frame: TaggedFrame) {
    flashStamp(frame.frameTag.label);
    pause(
      Math.min(
        duration,
        Math.max(
          0,
          frame.clip.start +
            (frame.sourceTime - frame.clip.offset) / (frame.clip.speed ?? 1),
        ),
      ),
    );
    void annotations.post({
      ...frame,
      frameTag: { ...frame.frameTag, id: crypto.randomUUID() },
    });
  }
  function beginQuickComment(department?: string, clipId?: string) {
    if (!commenting) return;
    const clip = clipId
      ? project.clips.find((item) => item.id === clipId)
      : activeClip;
    if (!clip) {
      notify("Move the playhead onto a shot or blank to leave feedback.");
      return;
    }
    const defaults = effectiveFeedbackDefaults(
      project,
      clip,
      projectId,
      session.actor.id,
    );
    const at =
      time >= clip.start && time < clip.start + clip.length ? time : clip.start;
    setLevel(1);setDeskPoint(null);setDeskLink(null);pause()
    setQuickAnchor({
      clipId: clip.id,
      versionId: clip.active,
      sourceTime: clip.offset + (at - clip.start) * (clip.speed ?? 1),
      timelineTime: at,
    });
    setQuickDepartments(
      department
        ? [department]
        : defaults.department
          ? [defaults.department]
          : [],
    );
    setQuickAssignee(defaults.assigneeId ?? "");
    setQuickCommentOpen(true);
  }
  function postTextTag(
    label: string,
    assignment?: FeedbackDefaults,
    anchor: typeof quickAnchor = null,
    departments?: string[],
    asTag = false,
  ) {
    const clip = anchor
      ? project.clips.find((item) => item.id === anchor.clipId)
      : activeClip;
    if (!clip || !commenting || !label.trim()) return false;
    const version = currentVersion(clip);
    const sourceTime =
      anchor?.sourceTime ??
      (version
        ? comparisonSourceTime(clip, version, time)
        : Math.max(0, clip.offset + (time - clip.start) * (clip.speed ?? 1)));
    const id = crypto.randomUUID();
    let savedId = id;
    const item: Feedback = withFeedbackTimecodes(
      {
        id,
        clipId: clip.id,
        versionId: anchor?.versionId ?? clip.active,
        sourceTime,
        timelineTime: anchor?.timelineTime ?? time,
        shotTime:
          sourceTime -
          (clip.versions.find(
            (version) => version.id === (anchor?.versionId ?? clip.active),
          )?.originalPlacement?.offset ?? clip.offset),
        author,
        authorId: session.actor.id,
        text: label.trim(),
        difficulty: anchor && level ? level : undefined,
        ...(anchor&&point?{frameTag:{...point,label:label.trim(),sourcePixelsPerUnit:1,id:crypto.randomUUID()}}:{}),
        kind: "text",
        status: "pending",
        ...(assignment ??
          effectiveFeedbackDefaults(
            project,
            clip,
            projectId,
            session.actor.id,
          )),
        created: Date.now(),
      },
      clip,
    );
    const accepted = ws.edit(
      "Feedback posted",
      "Added feedback to " + shotCode(clip.name).label,
      (draft) => {
        if (!draft.clips.some((current) => current.id === clip.id))
          throw new Error(
            "That shot was removed. Choose another feedback point.",
          );
        if (asTag) savedId = appendTextTag(draft, clip, item, label);
        else {
          const recipients = departments?.length
            ? departments
            : [item.department];
          recipients.forEach((department, index) =>
            draft.feedback.push({
              ...item,
              id: index ? crypto.randomUUID() : id,
              department,
            }),
          );
        }
      },
      false,
      clip.id,
      asTag ? undefined : id,
    );
    if (accepted) {
      chooseNote(savedId);
      setFocused(savedId);
      if (asTag) flashStamp(label);
    }
    return accepted;
  }
  async function placeFeedback(id: string, x: number, y: number) {
    const clip = activeClip,
      video = videoRef.current;
    const previous = project.feedback.find((f) => f.id === id);
    if (
      !clip ||
      !video ||
      !previous ||
      !["draft", "pending"].includes(previous.status)
    ) {
      notify("Only an open feedback note can be placed on a frame.");
      return;
    }
    if (
      previous.authorId !== session.actor.id &&
      previous.author !== author &&
      !allowEdit
    ) {
      notify("You can place your own feedback notes.");
      return;
    }
    if (!video.readyState || video.seeking) {
      notify("Wait for the frame to load.");
      return;
    }
    let ids: string[] = [];
    try {
      pause();
      const sourceTime = video.currentTime,
        movieTime = time;
      const canvas = frameCapture(video);
      const base = await png(canvas);
      const tag = {
        id: crypto.randomUUID(),
        label: previous.text || "Feedback",
        x,
        y,
        sourcePixelsPerUnit: Math.max(1, canvas.width / 900),
      };
      paintFrameTag(canvas.getContext("2d")!, tag);
      const painted = await png(canvas);
      ids = await saveReviewMediaBatch([painted, base]);
      const saved = ws.edit(
        "Feedback placed",
        `Placed feedback on ${shotCode(clip.name).label}`,
        (draft) => {
          const item = draft.feedback.find((f) => f.id === id);
          if (
            !item ||
            !["draft", "pending"].includes(item.status) ||
            item.sourceTime !== previous.sourceTime ||
            item.versionId !== previous.versionId ||
            item.image !== previous.image
          )
            throw new Error("This feedback changed. Try placing it again.");
          Object.assign(item, {
            clipId: clip.id,
            versionId: clip.active,
            sourceTime,
            timelineTime: movieTime,
            shotTime:
              sourceTime -
              (currentVersion(clip)?.originalPlacement?.offset ?? clip.offset),
            image: ids[0],
            frameImage: ids[1],
            frameTags: [tag],
            strokes: [],
            kind: "text",
          });
          delete item.frameTag;
        },
        false,
        clip.id,
        id,
      );
      if (!saved) throw new Error("The feedback could not be saved.");
      setFocused(id);
      setFocusSeq((n) => n + 1);
    } catch (cause) {
      if (ids.length) await discardMediaBatch(ids).catch(() => {});
      notify(
        cause instanceof Error
          ? cause.message
          : "Could not place this feedback.",
      );
    }
  }
  function compareVersions(clipId: string, a?: string, b?: string) {
    const clip = project.clips.find((c) => c.id === clipId);
    if (!clip || clip.versions.length < 2) {
      notify("Upload another version to compare this shot.");
      return;
    }
    const next = {
      clipId,
      a: a || clip.versions.filter((v) => v.id !== clip.active).at(-1)!.id,
      b: b || clip.active,
    };
    pause();
    setReviewId(null);
    setPreviewVersion(null);
    setComparison(next);
    setPreferences((p) => ({ ...p, autoCompare: "auto" }));
    if (loopNote?.clipId !== clipId) setLoopFeedbackId(null);
    setSourceVersion(null);
    setDismissedComparison(null);
    setSelection([clipId]);

    if (time < clip.start || time >= clip.start + clip.length)
      position(clip.start);
    revealTimeRef.current?.(clip.start);
  }
  function closeVersionView() {
    setComparison(null);
    setSourceVersion(null);
    setPreviewVersion(null);
    setReviewId(null);
    setDismissedComparison(baseClip?.id ?? null);
  }
  function compareWithMode(
    clipId: string,
    a: string,
    b: string,
    mode: ComparisonMode,
  ) {
    compareVersions(clipId, a, b);
    setPreferences((p) => ({ ...p, comparisonMode: mode }));
  }
  function versionVisibility(
    clipId: string,
    versionId: string,
    visible: boolean,
  ) {
    if (effectiveComparison?.clipId !== clipId) return;
    const hidden = effectiveComparison.hidden ?? [];
    setComparison({
      ...effectiveComparison,
      hidden: visible
        ? hidden.filter((id) => id !== versionId)
        : [...new Set([...hidden, versionId])],
    });
  }
  function changeFeedbackStatus(id: string, status: ReviewStatus) {
    const item = project.feedback.find((f) => f.id === id);
    if (
      !item ||
      !allowApprove ||
      item.status === "draft" ||
      ((item.status === "complete" || status === "complete") &&
        !canCompleteReview(session.actor))
    )
      return;
    ws.edit(
      "Feedback updated",
      `Updated feedback for ${shotCode(project.clips.find((c) => c.id === item.clipId)?.name ?? "").label}`,
      (draft) => {
        const note = draft.feedback.find((f) => f.id === id);
        if (!note) return;
        if (status === "pending" && note.status !== "pending") {
          note.reverted = true;
          note.revertCount = (note.revertCount ?? 0) + 1;
        }
        note.status = status;
      },
      false,
      item.clipId,
      id,
    );
  }
  function previewClipVersion(clipId: string, versionId: string) {
    const clip = project.clips.find((c) => c.id === clipId);
    if (!clip) return;
    if (loopNote?.clipId !== clipId) setLoopFeedbackId(null);
    pause();
    setReviewId(null);
    setComparison(null);
    setDismissedComparison(clipId);
    setSelection([clipId]);
    if (previewVersion?.versionId !== versionId)
      notify(
        "Previewing " +
          clip.name +
          " · V" +
          (clip.versions.findIndex((v) => v.id === versionId) + 1) +
          " · Esc to return",
      );
    setPreviewVersion(
      previewVersion?.clipId === clipId &&
        previewVersion.versionId === versionId
        ? null
        : { clipId, versionId },
    );
    setSourceVersion(null);

    if (time < clip.start || time >= clip.start + clip.length)
      position(clip.start);
    revealTimeRef.current?.(clip.start);
  }
  function jumpHighlight(direction: number) {
    const clips = [
      ...new Set(
        playbackProject.clips.flatMap((c) => [c.start, c.start + c.length]),
      ),
    ]
      .sort((a, b) => a - b)
      .flatMap((start) => {
        const top = visibleClipsAt(playbackProject, start).at(-1);
        return top &&
          top.id !==
            visibleClipsAt(playbackProject, start - 0.5 / rateFps).at(-1)?.id
          ? [{ ...top, start }]
          : [];
      });
    const candidate =
      direction > 0
        ? (clips.find((c) => c.start > time + 1 / 48) ?? clips[0])
        : ([...clips].reverse().find((c) => c.start < time - 1 / 48) ??
          clips.at(-1));
    if (!candidate) return;
    pause();
    seek(candidate.start);
    setSelection([candidate.id]);
    revealTimeRef.current?.(candidate.start);
  }
  function jumpFeedback(direction: number) {
    if (cleanViewer) return;
    const target=adjacentFeedback(reviewProject,time,direction,playing?activeLoop?.feedbackId:chosenNote??activeLoop?.feedbackId)
    if(!target)notify("No feedback matches the current filters.")
    if (target) {
      if (preferences.mode !== "review") {
        openFeedback(target.item.id);
        return;
      }
      const clip = project.clips.find((c) => c.id === target.item.clipId)!;
      const window = feedbackReviewWindow(
        clip,
        target.item,
        preferences.feedbackWindow,
      );
      if (
        !window ||
        target.time < clip.start ||
        target.time >= clip.start + clip.length
      ) {
        openFeedback(target.item.id);
        return;
      }
      pause();
      setReviewId(null);
      setComparison(null);
      setPreviewVersion(null);
      setDismissedComparison(null);
      skipThrough(null);setLoopFeedbackId(target.item.id);
      setSelection([clip.id]);
      setFocused(target.item.id);
      setFocusSeq((n) => n + 1);
      setManualInspection(false);
      chooseNote(target.item.id);
      const point = preferences.feedbackLoop && feedbackCanLoop(target.item,preferences.feedbackLoopStatuses) ? window.start : target.time;
      position(point);
      revealTimeRef.current?.(point);
    }
  }
  function beginDecision(
    clipId: string,
    decision: "approve" | "return",
    versionId?: string,
  ) {
    const clip = project.clips.find((c) => c.id === clipId);
    if (!clip || !allowApprove) return;
    pause();
    setReviewDecision({
      clipId,
      versionId: versionId || clip.active,
      decision,
    });
  }
  function saveDecision(status: ReviewStatus, comment: string) {
    if (!reviewDecision || !allowApprove) return;
    const { clipId, versionId } = reviewDecision;
    const clip = project.clips.find((c) => c.id === clipId);
    if (!clip) return;
    const succeeded = ws.edit(
      status === "approved" ? "Approved" : "Returned",
      `${status === "approved" ? "Approved" : "Returned"} shot ${shotCode(clip.name).label}`,
      (draft) => {
        const target = draft.clips.find((c) => c.id === clipId),
          version = target?.versions.find((v) => v.id === versionId);
        if (!target || !version)
          throw new Error("That version is no longer available.");
        if (
          version.reviewStatus === "complete" &&
          session.actor.role !== "Admin"
        )
          throw new Error(
            "Only an administrator can reopen a completed version.",
          );
        version.reviewStatus = status;
        if (comment)
          draft.feedback.push(
            withFeedbackTimecodes(
              {
                id: crypto.randomUUID(),
                clipId,
                versionId,
                sourceTime: comparisonSourceTime(
                  target,
                  version,
                  Math.max(
                    target.start,
                    Math.min(time, target.start + target.length),
                  ),
                ),
                author,
                authorId: session.actor.id,
                text: comment,
                kind: "text",
                status: "pending",
                created: Date.now(),
              },
              target,
            ),
          );
      },
      false,
      clipId,
    );
    if (succeeded) {
      setReviewDecision(null);
      if (status === "approved") setApprovalFlash(true);
    }
  }
  function insertBinVersion(
    version: Version,
    target?: DropTarget,
    sourceRange?: SourceRange,
    insertionMode?: "insert" | "overwrite" | "append" | "above",
  ) {
    if (!editing) {
      notify("Switch to Edit mode to insert media from the bin.");
      return;
    }
    const id = crypto.randomUUID();
    let placedId = id;
    const destination: DropTarget = target ?? {
      kind: "cell",
      layerId: project.layers.some((layer) => layer.id === activeLayerId)
        ? activeLayerId
        : "parent",
      time,
    };
    try {
      const saved = ws.edit(
        "Inserted",
        `Inserted ${shotCode(version.filename).label} from the media bin`,
        (draft) => {
          placedId = insertBinMedia(draft, version, {
            target: destination,
            author,
            authorId: session.actor.id,
            magnetic,
            clipId: id,
            sourceRange,
            insertionMode,
          });
        },
        false,
        id,
      );
      if (saved) {
        pause();
        setSelection([placedId]);
        setSourceVersion(null);
        setComparison(null);
        setPreviewVersion(null);
        const placed = ws.latest.current.project.clips.find(
          (clip) => clip.id === placedId,
        );
        if (placed) {
          position(placed.start);
          setActiveLayerId(placed.layerId);
          revealTimeRef.current?.(placed.start);
        }
      }
    } catch (cause) {
      notify(
        cause instanceof Error
          ? cause.message
          : "Could not insert this source clip.",
      );
    }
  }
  function select(ids: string[]) {
    setSelection(ids);
    setManualInspection(ids.length > 0);
    setLiveSpec(null);
    setReviewId(null);
    if (editing) {
      setComparison(null);
      setPreviewVersion(null);
      setDismissedComparison(baseClip?.id ?? null);
    }
  }
  const visibilityClip =
    project.clips.find((c) => c.id === selected[0]) ??
    baseClip ??
    project.clips.find((c) => c.start <= time && c.start + c.length > time);
  function toggleSelectionVisibility() {
    if (!editing) return;
    if (stacking && previewVersion) {
      showVersion(
        previewVersion.clipId,
        previewVersion.versionId,
        hiddenVersions.includes(
          previewVersion.clipId + ":" + previewVersion.versionId,
        ),
      );
      return;
    }
    const list = selected.length
      ? selected
      : visibilityClip
        ? [visibilityClip.id]
        : [];
    if (!list.length) return;
    ws.edit("Visibility", "Changed clip visibility", (d) => {
      const clips = d.clips.filter((c) => list.includes(c.id));
      if (clips.some((c) => d.layers.find((l) => l.id === c.layerId)?.locked))
        throw Error("Unlock the track to change visibility.");
      const hide = clips.some((c) => !c.hidden);
      for (const c of clips) c.hidden = hide;
    });
  }
  function toggleClipVisibility(clip: Clip) {
    if (!editing) return;
    setReviewId(null);
    ws.edit(
      "Edited",
      `${clip.hidden ? "Showed" : "Hid"} clip ${clip.name}`,
      (draft) => {
        const placement = draft.clips.find((item) => item.id === clip.id);
        if (!placement) return;
        placement.hidden = !placement.hidden;
        placement.editor = author;
        placement.edited = Date.now();
      },
      false,
      clip.id,
    );
  }
  function pick(t: DropTarget) {
    if (jobRef.current) {
      notify("Finish the current media operation first.");
      return;
    }
    try {
      if (!canUploadToShot(project, t.clipId, session.actor))
        throw new Error(
          "You can upload only to shots assigned to you. Ask a supervisor to assign this shot or grant upload access.",
        );
      target.current = uploadTargetForMode(
        project,
        t,
        preferences.mode,
        editing,
      );
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Switch to Edit mode to add footage.",
      );
      return;
    }
    uploadToBin.current = false;
    picker.current?.click();
  }
  const onImport = async (files: File[], target: DropTarget) => {
    if (!files.length || jobRef.current) return;
    if(!uploadView)return performImport(files,uploadTargetForMode(project,target,preferences.mode,editing),{stage:"Not Set",submitted:false})
    try {
      if (
        (files.length > 1 || (uploadView && target.kind !== "version")) &&
        project.clips.length
      ) {
        const key = (v: string) => {
          const codes = Array.from(
            v.matchAll(/(?:^|[^0-9])(\d+[a-z]?)_(\d+)(?!\d)/gi),
          );
          if (codes.length !== 1) return "";
          return (
            codes[0][1].replace(/^0+(?=\d)/, "").toUpperCase() +
            "_" +
            Number(codes[0][2])
          );
        };
        const matches = files.map((file) => {
          const code = key(file.name);
          const hits = project.clips.filter(
            (c) =>
              code &&
              key(c.name) === code &&
              !/\s[A-Z]+$/i.test(c.name) &&
              canUploadToShot(project, c.id, session.actor),
          );
          return { file, hits };
        });
        if (uploadView || matches.some((m) => m.hits.length)) {
          if (matches.some((m) => m.hits.length !== 1)) {
            notify(
              "Batch paused. Check unmatched or ambiguous filenames: " +
                matches
                  .filter((m) => m.hits.length !== 1)
                  .map((m) => m.file.name)
                  .join(", "),
            );
            return;
          }
          batch.current = matches.map(({ file, hits: [c] }) => ({
            file,
            target: {
              kind: "version",
              layerId: c.layerId,
              clipId: c.id,
              time: c.start,
            },
          }));
          const next = batch.current.shift()!;
          setPendingUpload({ files: [next.file], target: next.target });
          return;
        }
      }
      if (!canUploadToShot(project, target.clipId, session.actor))
        throw new Error(
          "You can upload only to shots assigned to you. Ask a supervisor for upload access.",
        );
      setPendingUpload({
        files,
        target: uploadTargetForMode(project, target, preferences.mode, editing),
      });
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Switch to Edit mode to add footage.",
      );
    }
  };
  const performImport = async (
    files: File[],
    target: DropTarget,
    choice: UploadChoice,
  ) => {
    if (!files.length || jobRef.current) return;
    const original = ws.latest.current.project;
    if (limited) return;
    if (!canUploadToShot(original, target.clipId, session.actor)) {
      notify("Your upload access to this shot changed. Ask a supervisor.");
      return;
    }
    const timeline = importTimelineKey(original);
    const t = { ...target };
    setFailedImport(null);
    const controller = new AbortController();
    jobRef.current = controller;
    importing.current = true;
    setJob(
      "Importing " +
        files.length +
        " " +
        (files.length === 1 ? "clip" : "clips") +
        "…",
    );
    let staged: Awaited<ReturnType<typeof importClips>> | undefined;
    let placed = false;
    try {
      const apply = await importClips(
        files,
        t,
        original,
        author,
        controller.signal,
        session.actor.id,
        setJob,
        {
          magnetic: editing ? magnetic : false,
          preserveTiming: !editing,
          resize: editing ? choice.resize : undefined,
          slip: choice.slip,
        },
      );
      staged = apply;
      controller.signal.throwIfAborted();
      if (timeline !== importTimelineKey(ws.latest.current.project))
        throw new Error(
          "The timeline changed during import. Drop the clips again.",
        );
      const oldIds = new Set(original.clips.map((c) => c.id));
      const oldVersions = new Set(
        original.clips.flatMap((c) => c.versions.map((v) => v.id)),
      );
      let ids: string[] = [],
        start = 0;
      const completedNotes = new Set(
        completedFeedbackForUpload(
          original,
          target.kind === "version" ? target.clipId : undefined,
          uploadReviewSelected.current ?? choice.completedFeedbackIds ?? [],
        ),
      );
      const accepted = ws.edit(
        "Uploaded",
        `uploaded ${files.map((f) => f.name).join(", ")}`,
        (p) => {
          apply(p);
          for (const note of p.feedback) {
            if (completedNotes.has(note.id) && note.status === "pending")
              note.status = "done";
          }
          for (const clip of p.clips)
            for (const version of clip.versions)
              if (!oldVersions.has(version.id)) {
                version.stage = choice.stage;
                if (
                  !editing &&
                  target.kind === "version" &&
                  Math.abs(clip.length - version.duration) > 1 / 48
                )
                  version.timingPending = true;
                version.reviewStatus = choice.submitted ? "done" : "pending";
                if (choice.submitted) version.submittedAt = Date.now();
                version.originalPlacement = {
                  start: clip.start,
                  length: clip.length,
                  offset: clip.offset,
                };
                p.mediaBin ??= [];
                if (
                  !p.mediaBin.some(
                    (entry) => entry.version.mediaId === version.mediaId,
                  )
                )
                  p.mediaBin.push({
                    id: crypto.randomUUID(),
                    version: structuredClone(version),
                    added: Date.now(),
                  });
              }
          ids =
            t.kind === "version" && t.clipId
              ? [t.clipId]
              : p.clips
                  .filter((c) => !oldIds.has(c.id))
                  .sort((a, b) => a.start - b.start)
                  .map((c) => c.id);
          start = p.clips.find((c) => c.id === ids[0])?.start ?? 0;
        },
        false,
        t.clipId,
      );
      placed = accepted;
      if (!accepted)
        throw new Error(
          "The upload could not be placed. Your access or the timeline changed.",
        );
      if (ids.length && !playing && target.kind !== "version") {
        pause();
        position(start);
        select(ids);
      }
      if (placed) {
        setSavingTimeline(true);
        setJob(
          backendEnabled
            ? "Saving the shared timeline…"
            : "Saving the timeline in this browser…",
        );
        await ws.flushLocal();
      }
    } catch (err) {
      if (
        err instanceof MediaUploadCancellationError ||
        (!controller.signal.aborted &&
          !(err instanceof DOMException && err.name === "AbortError"))
      ) {
        const error =
          err instanceof Error ? err.message : "Could not import the clips.";
        setFailedImport(
          placed
            ? { kind: "save", error }
            : {
                kind: "prepare",
                error,
                processing: err instanceof MediaProcessingPending,
                files,
                target: t,
                timeline,
              },
        );
      }
    } finally {
      try {
        if (placed) await staged?.discard();
        else await staged?.rollback();
      } catch {
        notify("Could not clean up unused import data.");
      }
      importing.current = false;
      jobRef.current = null;
      setSavingTimeline(false);
      setJob("");
    }
  };
  async function performBinImport(files: File[], choice: UploadChoice) {
    if (!files.length || jobRef.current) return;
    const controller = new AbortController();
    jobRef.current = controller;
    let ids: string[] = [],
      saved = false;
    try {
      const versions: Version[] = [];
      const sourceFiles: File[] = [];
      for (const [index, file] of files.entries()) {
        setJob(`Preparing source ${index + 1} of ${files.length}…`);
        const sourceFile = await prepareSourceFile(
          file,
          controller.signal,
          (fraction) =>
            setJob(
              `Preparing picture ${index + 1} · ${Math.round(fraction * 100)}%`,
            ),
        );
        sourceFiles.push(sourceFile);
        const metadata = backendEnabled
          ? await uploadSceneFile(sourceFile, {
              ...mediaScope(),
              kind: "clip",
              signal: controller.signal,
              progress: setJob,
            })
          : await probeVideo(sourceFile, controller.signal);
        versions.push({
          id: crypto.randomUUID(),
          mediaId: "",
          filename: file.name,
          ...metadata,
          stage: choice.stage,
          author,
          authorId: session.actor.id,
          created: Date.now(),
          reviewStatus: choice.submitted ? "done" : "pending",
          ...(choice.submitted ? { submittedAt: Date.now() } : {}),
        });
      }
      controller.signal.throwIfAborted();
      ids = backendEnabled
        ? versions.map((v) => v.mediaId)
        : await saveMediaBatch(sourceFiles, controller.signal);
      versions.forEach((v, i) => {
        v.mediaId = ids[i];
      });
      saved = ws.edit(
        "Media added",
        `Added ${files.length} source ${files.length === 1 ? "clip" : "clips"} to the bin`,
        (draft) => {
          draft.mediaBin ??= [];
          for (const version of versions)
            draft.mediaBin.push({
              id: crypto.randomUUID(),
              version,
              added: Date.now(),
            });
        },
      );
      if (!saved) throw new Error("The media could not be added to the bin.");
      await ws.flushLocal();
      setSourceVersion(versions[0]);
    } catch (cause) {
      if (!saved && ids.length) await discardMediaBatch(ids).catch(() => {});
      notify(
        controller.signal.aborted
          ? "Upload cancelled."
          : cause instanceof Error
            ? cause.message
            : "The source files could not be imported.",
      );
    } finally {
      jobRef.current = null;
      setJob("");
    }
  }
  function confirmUpload(choice: UploadChoice) {
    const upload = pendingUpload;
    if (!upload || uploadOptionsBusy || jobRef.current) return;
    uploadReviewSelected.current = choice.completedFeedbackIds ?? [];
    setPendingUpload(null);
    setUploadOptionsBusy(true);
    const importing = upload.bin
      ? performBinImport(upload.files, choice)
      : performImport(upload.files, upload.target, choice);
    void importing.finally(() => {
      const next = batch.current.shift();
      setPendingUpload(
        next ? { files: [next.file], target: next.target } : null,
      );
      setUploadOptionsBusy(false);
      uploadReviewSelected.current = null;
    });
  }
  function changeSequence(id: string) {
    if (annotations.hasPending() || voiceBusy || jobRef.current) {
      notify(
        "Finish the current feedback or media operation before switching timelines.",
      );
      return;
    }
    if (
      ws.edit("Timeline selected", "Opened another timeline", (draft) => {
        switchTimelineSequence(draft, id);
      })
    ) {
      pause();
      position(0);
      setSelection([]);
      setActiveLayerId("parent");
      setPreviewVersion(null);
      setComparison(null);
      setReviewId(null);
    }
  }
  function addSequence() {
    if (!editing || !sequenceForm || !sequenceName.trim()) return;
    if (
      ws.edit("Timeline created", `Created ${sequenceName.trim()}`, (draft) => {
        createTimelineSequence(draft, sequenceName, {
          duplicate: sequenceForm === "duplicate",
        });
      })
    ) {
      pause();
      position(0);
      setSelection([]);
      setActiveLayerId("parent");
      setPreviewVersion(null);
      setComparison(null);
      setReviewId(null);
      setSequenceForm(null);
      setSequenceName("");
    }
  }
  useEffect(()=>{
    const q=parent.qStudio;
    q.insertPortalFile=async (f,clip)=>{
      if(jobRef.current || !ws.ready)throw Error("Finish the current operation first.");
      const response=await fetch(f.url);
      if(!response.ok)throw Error("Reopen the project file.");
      const file=new File([await response.blob()],f.name,{type:f.type});
      Object.assign(file,{portalMedia:f.url});
      const list=ws.latest.current.project.clips;
      const current=list.find(c=>c.id===clip);
      if(clip&&!current)throw Error("Choose an available shot.");
      const destination:DropTarget=current?{kind:"version",layerId:current.layerId,clipId:current.id,time:current.start}:{...parentTarget,time:Math.max(0,...list.map(c=>c.start+c.length))};
      if(boardMode)await switchBoard("");
      await performImport([file],destination,{stage:"Not Set",submitted:false});
    };
    return ()=>{delete q.insertPortalFile};
  });
  async function retryImport() {
    if (!failedImport || jobRef.current) return;
    if (failedImport.kind === "prepare") {
      if (
        failedImport.timeline === importTimelineKey(ws.latest.current.project)
      )
        await onImport(failedImport.files, failedImport.target);
      return;
    }
    // File blobs and placements already exist. Retry only the failed project save.
    jobRef.current = new AbortController();
    setSavingTimeline(true);
    setJob(
      backendEnabled
        ? "Saving the shared timeline…"
        : "Saving the timeline in this browser…",
    );
    try {
      ws.retry();
      await ws.flushLocal();
      setFailedImport(null);
    } catch (cause) {
      setFailedImport({
        kind: "save",
        error:
          cause instanceof Error
            ? cause.message
            : "Could not save the project.",
      });
    } finally {
      jobRef.current = null;
      setSavingTimeline(false);
      setJob("");
    }
  }
  async function work(kind: "range" | "full" | "selected" | "preload" | "feedback") {
    if (kind === "feedback" && annotations.hasPending()) {
      notify("Finish saving feedback before exporting it.");
      return;
    }
    if (jobRef.current) return;
    const ctrl = new AbortController();
    jobRef.current = ctrl;
    const serverExport =
      backendEnabled && (kind === "full" || kind === "selected");
    setExportWaiting(serverExport);
    setJob(kind === "feedback" ? "Preparing feedback…" : "Preparing videos…");
    try {
      let prepared;
      if(process.env.KHP_AUTH && kind!=="preload"){
        await ws.flush();
        prepared=await parent.qStudio.prepareExport(kind,selected,ctrl.signal);
      }
      if (kind === "preload") {
        const layer = project.layers.some((layer) => layer.id === activeLayerId)
          ? activeLayerId
          : "parent";
        const { count, total } = await preload.prepareProject(
          project,
          layer,
          setJob,
          ctrl.signal,
        );
        notify(
          count === total
            ? `${count} ${count === 1 ? "video" : "videos"} preloaded.`
            : `${count} of ${total} videos preloaded. Remaining videos will stream on demand.`,
        );
      } else if (kind === "feedback") {
        await ws.flush();
        ctrl.signal.throwIfAborted();
        const snapshot = prepared
          ? {revision:prepared.sequence,project:{...ws.latest.current.project,feedback:prepared.feedback}}
          : backendEnabled
          ? await serverApi.request<{ revision: number; project: Project }>(
              `${projectsUrl}/${encodeURIComponent(projectId)}/timeline`,
              { signal: ctrl.signal },
            )
          : {
              revision: ws.latest.current.revision,
              project: projectNames(
                ws.latest.current.project,
                session.directory,
              ),
            };
        const count = await exportFeedback(
          snapshot.project,
          {
            projectId,
            revision: snapshot.revision,
            storage: prepared || backendEnabled ? "server" : "browser",
            exporterId: session.actor.id,
          },
          setJob,
          ctrl.signal,
          prepared?.check,
        );
        notify(`Exported ${count} feedback ${count === 1 ? "pin" : "pins"}.`);
      } else {
        if (serverExport) {
          await ws.flush();
          const result = await exportSceneVideos(
            projectId,
            ws.latest.current.revision,
            session.actor.id,
            kind === "selected" ? selected : null,
            setJob,
            ctrl.signal,
          );
          if (result.state === "failed") {
            setShowExports(true);
            return;
          }
        } else
          await exportVideos(
            project,
            kind === "selected" ? selected : null,
            setJob,
            ctrl.signal,
            preferences.burnOverlay ? preferences.informationFields : [],
            kind==="range" ? range??undefined : undefined,
            prepared?.check,
          );
        notify("Export finished.");
      }
    } catch (e) {
      notify(
        ctrl.signal.aborted
          ? serverExport
            ? "Stopped waiting. Check Export history for submitted jobs."
            : "Cancelled."
          : e instanceof Error
            ? e.message
            : "Media operation failed.",
      );
    } finally {
      jobRef.current = null;
      setJob("");
      setExportWaiting(false);
    }
  }
  async function exit(skipSessionPrompt = false) {
    if (annotations.hasPending()) {
      notify("Finish saving feedback before exiting.");
      return;
    }
    if (voiceBusy) {
      notify("Submit or discard the voice recording first.");
      return;
    }
    if (jobRef.current) {
      notify("Finish or cancel the media operation before exiting.");
      return;
    }
    if (!skipSessionPrompt && queuedFeedback.length) {
      setSessionExit("files");
      return;
    }
    try {
      await ws.flush();
      pause();
      onFiles();
    } catch (e) {
      notify(String(e instanceof Error ? e.message : e));
    }
  }
  function applyWorkspaceMode(mode: WorkspaceMode) {
    if(!permit62(mode))return
    chooseNote(null);
    setUploadView(false);
    setQuickCommentOpen(false);
    pause();
    setHandTool(false);
    setTool("select");
    setCinema(false);
    setManualInspection(false);
    setLoopFeedbackId(null);
    setLiveSpec(null);
    setSourceVersion(null);
    closeVersionView();
    setPreferences((p) => ({
      ...p,
      mode,
      ...(mode === "edit"
        ? { leftTab: "bin" as const, leftCollapsed:true, reviewControlsCollapsed: true }
        : {}),
      ...(mode === "review"
        ? {
            reviewTimelineVisible: false,
            feedbackDisplay: "overlay" as const,
            leftCollapsed: true,
            rightCollapsed: true,
          }
        : {}),
    }));
  }
  function requestWorkspaceMode(mode: WorkspaceMode) {
    if (voiceBusy || annotations.hasPending()) {
      notify("Finish saving your feedback before switching modes.");
      return;
    }
    if (
      preferences.mode === "review" &&
      mode !== "review" &&
      queuedFeedback.length
    ) {
      setSessionExit(mode);
      return;
    }
    applyWorkspaceMode(mode);
  }
  async function sendQueuedFeedback() {
    if (!connection) {
      notify(
        "Connect this project to Workspace before sending the queued feedback. Your notes remain saved in SceneFlow.",
      );
      return false;
    }
    setSendingSession(true);
    try {
      const count = pendingFeedbackDispatch(
        ws.latest.current.project,
        session.actor.id,
      ).length;
      if (!count) return true;
      if (
        !ws.edit(
          "Feedback released",
          `Released ${count} feedback notes to Tasks`,
          (draft) => {
            releaseFeedbackDispatch(draft, session.actor.id);
          },
        )
      )
        return false;
      await ws.flush();
      notify(`${count} feedback notes released for delivery to Tasks.`);
      return true;
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Feedback could not be sent. It remains saved.",
      );
      return false;
    } finally {
      setSendingSession(false);
    }
  }
  async function finishReviewSession(send: boolean) {
    if (send && !(await sendQueuedFeedback())) return;
    const next = sessionExit;
    setSessionExit(null);
    if (next === "files") await exit(true);
    else if (next) applyWorkspaceMode(next);
  }
  function openActivity(a: Activity) {
    if (a.feedbackId) {
      setUploadView(false)
      setPreferences(p=>({...p,mode:"review",rightCollapsed:false}))
      openFeedback(a.feedbackId)
      if(comparison||effectiveComparison){setComparison(comparison);setLoopFeedbackId(a.feedbackId);requestAnimationFrame(()=>play())}
      return;
    }
    const c = project.clips.find((c) => c.id === a.clipId);
    if (c) {
      pause();
      select([c.id]);
      seek(c.start);
      setMobile("editor");
    } else notify("This clip is no longer on the timeline.");
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if(boardMode)return
      if (e.key === "Escape" && cinema) {
        setCinema(false);
        return;
      }
      if (
        !e.defaultPrevented &&
        !e.isComposing &&
        !modal &&
        !showExports &&
        ws.ready &&
        !document.querySelector("dialog[open], [aria-modal=true]") &&
        e.key === "Escape" &&
        (sourceVersion || effectiveComparison || previewVersion || reviewId)
      ) {
        e.preventDefault();
        setSourceVersion(null);
        closeVersionView();
        if(effectiveComparison)setPreferences(p=>({...p,autoCompare:"off"}))
        return;
      }
      const target = e.target as HTMLElement;
      const typing =
        target.isContentEditable ||
        !!target.closest("textarea,[role=textbox]") ||
        (target instanceof HTMLInputElement &&
          !["range", "checkbox", "radio", "button"].includes(target.type));
      if (
        e.code === "Space" &&
        !e.defaultPrevented &&
        !e.repeat &&
        !e.isComposing &&
        !typing &&
        !modal &&
        !showExports &&
        ws.ready &&
        !document.querySelector("dialog[open], [aria-modal=true]")
      ) {
        e.preventDefault();
        play();
        return;
      }
      if (
        editing &&
        !typing &&
        !modal &&
        !showExports &&
        ws.ready &&
        !e.defaultPrevented &&
        !e.isComposing &&
        !e.repeat &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey &&
        !document.querySelector("dialog[open],[aria-modal=true]") &&
        !target.closest("select")
      ) {
        if (e.key.toLowerCase() === "v") {
          e.preventDefault();
          toggleSelectionVisibility();
          return;
        }
        const tool = Object.entries(toolKeys(project)).find(
          ([, key]) => key === e.key.toUpperCase(),
        )?.[0];
        if (tool) {
          e.preventDefault();
          if (tool === "snap") setSnap((v) => !v);
          else if (tool === "hand") toggleHandTool();
          else {
            setTool(tool as TimelineTool);
            setHandTool(false);
          }
          return;
        }
      }
      if (typing || defaultPrevented(e) || modal || showExports || !ws.ready)
        return;
      if (document.querySelector("dialog[open], [aria-modal=true]")) return;
      if (
        !editing &&
        !uploadView &&
        (!cleanViewer || e.key.toLowerCase() === "t") &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey
      ) {
        const binding = bindings.find((b) => b.key === e.key.toUpperCase());
        if (
          (cleanViewer
            ? e.key.toLowerCase() === "t"
            : binding?.id === "text") &&
          commenting
        ) {
          e.preventDefault();
          pause();
          beginQuickComment();
          return;
        }
        if (!cleanViewer && commenting && binding?.id === "draw") {
          e.preventDefault();
          pause();
          closeVersionView();
          setComposerRequest((r) => ({
            kind: "drawing",
            sequence: (r?.sequence ?? 0) + 1,
          }));
          return;
        }
        if (!cleanViewer && commenting && binding?.id === "voice") {
          e.preventDefault();
          setComposerRequest((r) => ({
            kind: "voice",
            sequence: (r?.sequence ?? 0) + 1,
          }));
          return;
        }
        const department =
          !cleanViewer && binding?.id.startsWith("dept/") && binding.name;
        if (department) {
          e.preventDefault();
          beginQuickComment(department);
          return;
        }
      }
      if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey &&
        (e.key === "[" || e.key === "]")
      ) {
        e.preventDefault();
        if (preferences.reviewNavigation === "shots")
          jumpHighlight(e.key === "[" ? -1 : 1);
        else jumpFeedback(e.key === "[" ? -1 : 1);
        return;
      }
      if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        (e.key === "ArrowLeft" || e.key === "ArrowRight")
      ) {
        e.preventDefault();
        if(reviewing&&!e.shiftKey&&!uploadView){
          jumpFeedback(e.key==="ArrowLeft"?-1:1)
          return
        }
        pause();
        seek(time + (e.key === "ArrowLeft" ? -1 : 1) / rateFps);
        return;
      }
      if (
        !editing &&
        e.key.toLowerCase() === "h" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey &&
        !document.querySelector("dialog[open], [aria-modal=true]")
      ) {
        e.preventDefault();
        toggleHandTool();
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        play();
        return;
      }
      if (
        editing &&
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "a" &&
        !typing
      ) {
        e.preventDefault();
        setSelection(project.clips.map((c) => c.id));
        return;
      }
      if (
        editing &&
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        !window.getSelection()?.toString()
      ) {
        const key = e.key.toLowerCase();
        if ((key === "x" || key === "c") && selected.length) {
          e.preventDefault();
          clipboard.current = copyShots(project, selected, key === "x");
          if (key === "x") {
            if (
              ws.edit("Cut shots", "Cut selected shots", (p) =>
                cutSelection(p, selected, author, magnetic),
              )
            )
              setSelection([]);
          } else notify("Shots copied");
          return;
        }
        if (key === "v" && clipboard.current) {
          e.preventDefault();
          let ids: string[] = [];
          if (
            ws.edit("Paste shots", "Pasted at the playhead", (p) => {
              ids = pasteShots(p, clipboard.current!, time, author, magnetic);
            })
          )
            setSelection(ids);
          return;
        }
      }
      let cmd: Command | undefined;
      if (e.key === "Delete" || e.key === "Backspace") cmd = "delete";
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === "z") cmd = e.shiftKey ? "redo" : "undo";
        if (e.key.toLowerCase() === "y") cmd = "redo";
      }
      if (cmd) {
        e.preventDefault();
        command(cmd);
      }
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [
    modal,
    showExports,
    ws.ready,
    play,
    command,
    toggleHandTool,
    editing,
    cinema,
    time,
    pause,
    seek,
    project,
    focused,
    preferences.showPrevious,
    preferences.feedbackStatuses,
    preferences.feedbackDepartment,
    preferences.feedbackAuthor,
    preferences.feedbackLoop,
    preferences.feedbackLoopStatuses,
    chosenNote,
    bindings,
    preferences.feedbackWindow,
    preferences.reviewNavigation,reviewing,playing,activeLoop?.feedbackId,
    quickCommentOpen,
    boardMode,
    uploadView,
    hiddenVersions,
    stacking,
    snap,
    selected,
    magnetic,
    commenting,
    hidePanels,
    preferences.rightCollapsed,
    cleanViewer,
    activeClip,
    sourceVersion,
    effectiveComparison,
    previewVersion,
    reviewId,
  ]);
  parent.qStudio.activity(String(activity[0]?.id||activity.length||""))
  parent.qStudio.updates=async()=>{if(!await switchBoard(""))return;setUploadView(false);setPreferences(p=>({...p,mode:'review',leftCollapsed:false,leftTab:'updates'}))}
  const [voiceBusy, setVoiceBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (modal) dialog.current?.showModal();
    else dialog.current?.close();
  }, [modal]);
  if (!ws.ready)
    return (
      <main className="sf-opening">
        <Clapperboard />
        <strong>SceneFlow</strong>
        <p>{ws.status}</p>
        {ws.status.startsWith("Could") && (
          <button type="button" onClick={onFiles}>
            Back to Files
          </button>
        )}
      </main>
    );
  if(boardMode){
    return <div className="sf-workspace sf-studio" data-mode="edit">
      <header className="sf-header">
        <div className="sf-header-left"><b>{boardMode==='story'?'Storyboard':'Edit'}</b></div>
        <ModeSwitcher mode="edit" storyActive={boardMode==='story'} story={()=>void switchBoard('story')}
          canEdit={allowEdit} canFeedback={commenting}
          setMode={async m=>{


            if(await switchBoard('',m))applyWorkspaceMode(m)
          }}
          upload={(process.env.KHP_AUTH?parent.qStudio.canUpload:commenting)?async()=>{if(await switchBoard('',process.env.KHP_AUTH?'upload':'review')){applyWorkspaceMode('review');setUploadView(true);setPreferences(p=>({...p,leftCollapsed:false,leftTab:'shots',reviewTimelineVisible:true,rightCollapsed:false}))}}:undefined}/>
      </header>
      <div style={{position:'relative',flex:1,minHeight:0}}><Story/>{syncNotice}</div>
    </div>
  }
  return (
    <div
      data-idle={(playing && idle) || undefined}
      data-full-timeline={showTimeline || undefined}
      className={`sf-workspace sf-studio${cinema ? " is-cinema" : ""}${cleanViewer ? " is-clean-viewer" : ""}${preferences.inspectorDock === "bottom" ? " inspector-bottom" : ""}`}
      data-upload={uploadView || undefined}
      data-mode={preferences.mode}
      data-playing={playing || undefined}
    >
      <Header
        controls={
          <>{syncNotice}<ModeSwitcher
            mode={preferences.mode}
            story={()=>void switchBoard('story')}
            canEdit={allowEdit}
            canFeedback={!limited && canReview(session.actor)}
            uploading={uploadView}
            upload={
              !limited && canReview(session.actor)
                ? () => {
                    if (annotations.hasPending() || voiceBusy) {
                      notify("Finish the current note first.");
                      return;
                    }
                    applyWorkspaceMode("review");
                    setUploadView(true);
                    setPreferences((p) => ({
                      ...p,
                      leftCollapsed: false,
                      leftTab: "shots",
                      reviewTimelineVisible: true,
                      rightCollapsed: false,
                      feedbackDisplay:"overlay",
                    }));
                  }
                : undefined
            }
            quick={commenting?()=>beginQuickComment():undefined}
            setMode={requestWorkspaceMode}
          /></>
        }
        readOnly={!editing}
        project={project}
        discardFailedFeedback={annotations.discardFailed}
        author={author}
        status={ws.status}
        backgroundSaving={
          annotations.previews.length > 0 ||
          ws.status.startsWith("Saving") ||
          ws.status.startsWith("Restoring")
        }
        backgroundError={
          annotations.error || (ws.status === "Save failed" ? ws.status : "")
        }
        selected={selected.length}
        job={job}
        busy={!!job}
        rename={(name) =>
          ws.edit("Edited", "renamed the project", (p) => {
            p.title = name;
          })
        }
        session={session}
        points={() => setModal({ revision: ws.state.revision })}
        render={(s) => void work(s ? "selected" : "full")}
        exportFeedback={() => void work("feedback")}
        exportHistory={backendEnabled ? () => setShowExports(true) : undefined}
        exportRange={range?()=>void work("range"):undefined}
        preload={() => void work("preload")}
        exit={() => void exit()}
        beforeOpen={async () => {
          if (annotations.hasPending())
            throw new Error(
              "Finish saving feedback before opening another project.",
            );
          if (voiceBusy)
            throw new Error("Submit or discard the voice recording first.");
          if (jobRef.current)
            throw new Error("Finish or cancel the media operation first.");
          await ws.flush();
        }}
        retry={() => {
          if (ws.status === "Save failed") ws.retry();
          void annotations.retry();
        }}
      />
      <StudioControls
        project={project}
        preferences={preferences}
        setPreferences={setPreferences}
        cinema={cinema}
        setCinema={setCinema}
        previous={() => jumpHighlight(-1)}
        next={() => jumpHighlight(1)}
        previousFeedback={() => jumpFeedback(-1)}
        nextFeedback={() => jumpFeedback(1)}
        openSettings={() => setStageSettings(true)}
        highlightCount={highlightedClips.length}
        canConfigure={allowEdit}
      />
      {showExports && (
        <ExportHistory
          projectId={projectId}
          actorId={session.actor.id}
          onClose={() => setShowExports(false)}
        />
      )}
      <nav className="sf-mobile-tabs" aria-label="Workspace panels">
        {["activity", "editor", "inspector"].map((view) => (
          <button
            key={view}
            type="button"
            aria-pressed={mobile === view}
            onClick={() => setMobile(view)}
          >
            {view === "inspector"
              ? "Clip panel"
              : view === "activity"
                ? "Updates"
                : "Timeline"}
          </button>
        ))}
      </nav>
      {failedImport && !job && (
        <div className="sf-import-failed" role="alert">
          <span>
            <strong>
              {failedImport.kind === "save"
                ? "Timeline save failed"
                : failedImport.processing
                  ? "Upload received"
                  : "Clip import failed"}
            </strong>
            {failedImport.error}
            {staleImport && (
              <small>
                The timeline changed. Choose the files and their placement
                again.
              </small>
            )}
          </span>
          <button
            type="button"
            disabled={staleImport}
            onClick={() => void retryImport()}
          >
            {failedImport.kind === "save"
              ? "Retry save"
              : failedImport.processing
                ? "Check processing"
                : "Retry import"}
          </button>
          <button
            type="button"
            aria-label="Dismiss import error"
            onClick={() => setFailedImport(null)}
          >
            <X size={15} />
          </button>
        </div>
      )}

      <main
        data-wide46={wide46?'yes':'no'}
        className={`sf-layout sf-studio-layout${(!!deskDock||preferences.leftCollapsed) ? " left-closed" : ""}${(!!deskDock||preferences.rightCollapsed) ? " right-closed" : ""}`}
        data-panel={mobile}
        style={
          {
            "--tl46": `clamp(160px,${preferences.timelineHeight}px,100dvh - 260px)`,
            "--sf-left-width": `${(!!deskDock||preferences.leftCollapsed) ? 0 : preferences.leftWidth}px`,
            "--sf-right-width": `${(!!deskDock||preferences.rightCollapsed) ? 0 : preferences.rightWidth}px`,
          } as CSSProperties
        }
      >
        <aside
          className="sf-left-panel"
          style={{
            display:
              (!!deskDock||preferences.leftCollapsed) || hidePanels ? "none" : undefined,
          }}
        >
          <nav className="sf-left-tabs" aria-label="Media and updates">
            <button
              type="button"
              aria-pressed={preferences.leftTab === "updates"}
              onClick={() =>
                setPreferences((p) => ({ ...p, leftTab: "updates" }))
              }
            >
              <History size={15} /> Activity
            </button>
            <button
              type="button"
              aria-pressed={preferences.leftTab === "bin"}
              onClick={() => setPreferences((p) => ({ ...p, leftTab: "bin" }))}
            >
              <FolderOpen size={15} /> Media bin
            </button>
            <button
              type="button"
              aria-pressed={preferences.leftTab === "shots"}
              onClick={() =>
                setPreferences((p) => ({ ...p, leftTab: "shots" }))
              }
            >
              <Table2 size={15} />
              Lists
            </button>
          </nav>
          {uploadView && (
            <label
              className="sf-batch-upload"
              title="Match files by scene and shot, e.g. 02_003.mp4"
            >
              ↑ Batch upload
              <input
                type="file"
                multiple
                accept="video/*"
                onChange={(e) => {
                  const files = Array.from(e.currentTarget.files ?? []);
                  e.currentTarget.value = "";
                  if (files.length)
                    void onImport(files, {
                      kind: "cell",
                      layerId: "parent",
                      time: 0,
                    });
                }}
              />
            </label>
          )}
          {preferences.leftTab === "updates" ? (
            <Updates
              items={activity}
              author={author}
              actorId={session.actor.id}
              open={openActivity}
              project={project}
              projectId={projectId}
              canApprove={allowApprove}
              onApproveClip={(id) => beginDecision(id, "approve")}
              onHighlight={(id) => {
                const clip = project.clips.find((c) => c.id === id);
                if (clip) {
                  pause();
                  seek(clip.start);
                  setSelection([id]);
                  revealTimeRef.current?.(clip.start);
                  setPreferences((p) => ({
                    ...p,
                    highlight: currentVersion(clip)?.reviewStatus || "new",
                    highlightStyles: [
                      ...new Set([...p.highlightStyles, "dim" as const]),
                    ],
                  }));
                }
              }}
              historyUrl={
                backendEnabled
                  ? `/api/v1/sceneflow/projects/${projectId}/activity`
                  : undefined
              }
            />
          ) : preferences.leftTab === "shots" ? (
            <ShotList
              upload={(c) =>
                pick({
                  kind: "version",
                  layerId: c.layerId,
                  clipId: c.id,
                  time: c.start,
                })
              }
              actor={session.actor}
              edit={ws.edit}
              notify={notify}
              onFeedback={focusFeedback}
              addFeedback={(id) => beginQuickComment(undefined, id)}
              project={project}
              directory={team}
              inspect={(id) => {
                select([id]);
                if (editing)
                  setPreferences((p) => ({ ...p, rightCollapsed: false }));
              }}
              jump={(id) => {
                const clip = project.clips.find((c) => c.id === id);
                if (clip) {
                  pause();
                  seek(clip.start);
                  revealTimeRef.current?.(clip.start);
                }
              }}
            />
          ) : (
            <MediaBin
              onFiles={(files) => {
                if (jobRef.current) notify("Finish the current import first.");
                else
                  void performBinImport(files, {
                    stage: "Not Set",
                    submitted: false,
                  });
              }}
              project={project}
              edit={ws.edit}
              author={author}
              canEdit={editing}
              onPreview={setSourceVersion}
              onInsert={insertBinVersion}
              onUpload={() => {
                uploadToBin.current = true;
                picker.current?.click();
              }}
            />
          )}
        </aside>
        {!(!!deskDock||preferences.leftCollapsed) && !hidePanels && (
          <PanelResizeHandle
            side="left"
            width={preferences.leftWidth}
            min={190}
            max={Math.max(520, window.innerWidth - 270)}
            onResize={(leftWidth) =>
              setPreferences((p) => ({
                ...p,
                leftWidth: Math.min(
                  leftWidth,
                  Math.max(
                    190,
                    window.innerWidth -
                      (p.rightCollapsed ? 0 : p.rightWidth) -
                      300,
                  ),
                ),
              }))
            }
          />
        )}
        <div className="sf-center sf-studio-center">
          <div className="sf-cinema-bar">
            <strong>
              SceneFlow <span>Review room</span>
            </strong>
            <label>
              <input
                type="checkbox"
                checked={preferences.showPrevious}
                onChange={(e) =>
                  setPreferences((p) => ({
                    ...p,
                    showPrevious: e.target.checked,
                  }))
                }
              />{" "}
              Previous feedback
            </label>
            <button type="button" onClick={() => setCinema(false)}>
              <X size={18} /> Back to workspace
            </button>
          </div>
          <div
            className={`sf-viewer-bay${sourceVersion && !cinema ? " has-source" : ""}`}
          >
            {sourceVersion && !cinema && (
              <SourceMonitor
                project={project}
                version={sourceVersion}
                close={() => setSourceVersion(null)}
                canEdit={editing}
                insert={(range, method) =>
                  insertBinVersion(sourceVersion, undefined, range, method)
                }
              />
            )}
            <div
              data-side={
                (sideControls &&
                  preferences.mode === "review" &&
                  !preferences.reviewControlsCollapsed) ||
                undefined
              }
              data-corner={preferences.overlayCorner ?? "tl"}
              data-pure={(cleanViewer && minimal) || undefined}
              className="sf-program-monitor"
              onPointerDownCapture={event=>{
                if(!quickCommentOpen||(event.target as Element).closest('form,button,select,input,textarea,details,.sf-player-transport,.sf-viewer-control-dock'))return
                const el=event.currentTarget.querySelector('video,canvas')||event.currentTarget,r=el.getBoundingClientRect()
                let w=r.width,h=r.height
                if(el instanceof HTMLVideoElement&&el.videoWidth){const fit=Math.min(w/el.videoWidth,h/el.videoHeight);w=fit*el.videoWidth;h=fit*el.videoHeight}
                const x=(event.clientX-r.left-(r.width-w)/2)/w,y=(event.clientY-r.top-(r.height-h)/2)/h
                if(x>=0&&x<=1&&y>=0&&y<=1){event.preventDefault();event.stopPropagation();setDeskPoint({x,y});event.currentTarget.querySelector('textarea')?.focus()}
              }}
              style={
                {
                  position: "relative",
                  "--slate-scale": (preferences.overlayScale ?? 100) / 100,
                } as CSSProperties
              }
            >
              {preferences.versionStage !== "all" && !cleanViewer ? (
                <span className="sf-lit">
                  Only {stageLabel(preferences.versionStage, project)}
                </span>
              ) : (
                preferences.highlightOn &&
                (preferences.highlight !== "all" ||
                  preferences.stageView !== "current") && (
                  <span
                    className="sf-lit"
                    title={[
                      preferences.highlight,
                      preferences.stageView,
                      ...preferences.highlightStyles,
                    ].join(" · ")}
                  >
                    {preferences.stageView !== "current"
                      ? "Only " + preferences.stageView
                      : "Highlight on"}
                  </span>
                )
              )}
              {trimFrame && (
                <div className="sf-trimming-frame">
                  <SkimFrame
                    id={trimFrame.id}
                    poster={trimFrame.poster}
                    at={trimFrame.at}
                  />
                  <output>
                    {trimFrame.side === "left" ? "IN" : "OUT"}{" "}
                    {timecode(trimFrame.at)} · {trimFrame.amount > 0 ? "+" : ""}
                    {Math.round(trimFrame.amount * rateFps)}f · Duration{" "}
                    {timecode(trimFrame.length)}
                  </output>
                </div>
              )}
              {stamp && <output className="sf-tag-flash">{stamp}</output>}
              <Viewer
                simpleView={cleanViewer}
                project={pictureProject}
                information={
                  cleanViewer && minimal ? "minimal" : preferences.information
                }
                informationFields={preferences.informationFields}
                controlsHost={viewerControlsHost}
                comparing={!!effectiveComparison}
                allowPointClick={false}
                desaturated={
                  !!preferences.highlightOn &&
                  preferences.highlightPicture !== false &&
                  !!activeClip &&
                  ((preferences.muteCompletedVideo &&
                    shotReviewStatus(project, activeClip) === "complete") ||
                    ((preferences.highlight !== "all" ||
                      preferences.stageView !== "current") &&
                      preferences.highlightStyles.includes("desaturate") &&
                      !highlightIds.includes(activeClip.id)))
                }
                pause={() => pause()}
                underlays={
                  (review && historical) || explicitSubject
                    ? []
                    : stack.slice(0, -1)
                }
                actorId={session.actor.id}
                clip={activeClip}
                canvasSource={review && historical ? undefined : canvasSource}
                slipPreview={slipPreview}
                time={time}
                playing={playing && !buffering}
                buffering={playing && buffering}
                empty={!project.clips.length}
                videoRef={videoRef}
                pictureRef={picture}
                playbackUrl={playbackUrl}
                setHost={setHost}
                notify={notify}
                postTag={
                  !cleanViewer && canReview(session.actor) ? postTag : undefined
                }
                onTextTag={(label) =>
                  postTextTag(label, undefined, null, undefined, true)
                }
                onQuickComment={commenting?()=>beginQuickComment():undefined}
                onPlaceFeedback={(id, x, y) => void placeFeedback(id, x, y)}
                pick={() =>
                  pick(
                    !editing && activeClip
                      ? {
                          kind: "version",
                          layerId: activeClip.layerId,
                          clipId: activeClip.id,
                          time: activeClip.start,
                        }
                      : { ...parentTarget, time: duration },
                  )
                }
                onFiles={(fs) =>
                  void onImport(
                    fs,
                    !editing && activeClip
                      ? {
                          kind: "version",
                          layerId: activeClip.layerId,
                          clipId: activeClip.id,
                          time: activeClip.start,
                        }
                      : { ...parentTarget, time: duration },
                  )
                }
                review={
                  historical && review
                    ? `Previous · ${shotCode(historical.name).label} · V${historical.versions.findIndex((v) => v.id === review.versionId) + 1}`
                    : previewVersion && previewVersion.clipId === activeClip?.id
                      ? "Previewing a version · Return to current cut"
                      : ""
                }
                closeReview={closeVersionView}
                overlay={
                  <>
                    {approvalFlash && (
                      <div className="sf-approval-flash" role="status">
                        <ThumbsUp size={48} />
                        <span>Approved</span>
                      </div>
                    )}
                    {!cleanViewer && effectiveComparison && baseClip && (
                      <ComparisonView
                        project={pictureProject}
                        clip={baseClip}
                        selection={effectiveComparison}
                        mode={preferences.comparisonMode}
                        setMode={(mode) =>
                          setPreferences((p) => ({
                            ...p,
                            comparisonMode: mode,
                          }))
                        }
                        onSelect={setComparison}
                        time={time}
                        playing={playing && !buffering}
                        playbackUrl={playbackUrl}
                        close={() => {
                          closeVersionView();
                          setPreferences((p) => ({ ...p, autoCompare: "off" }));
                        }}
                      />
                    )}
                    {((cleanViewer &&
                      !minimal &&
                      viewerFeedback &&
                      access !== "view") ||
                      (!cleanViewer &&
                        (
                          preferences.feedbackDisplay === "overlay" ||
                          hoveredFeedback ||
                          (cinema &&
                            preferences.feedbackDisplay !== "off")))) && (
                      <FeedbackPresentation
                        project={reviewProject}
                        clip={activeClip}
                        time={time}
                        alignment={
                          cleanViewer ? "center" : preferences.feedbackAlignment
                        }
                        detailFields={preferences.feedbackDetailFields}
                        showPrevious={preferences.showPrevious}
                        hovered={
                          hoveredFeedback ||
                          (!playing && chosenNote) ||
                          undefined
                        }
                        decision={
                          allowApprove && preferences.mode === "review"
                            ? changeFeedbackStatus
                            : undefined
                        }
                        selected={chosenNote}
                        mayRemove={(note) =>
                          canManageFeedback(note, session.actor, team)
                        }
                        removeNote={
                          commenting && !cleanViewer
                            ? (note) => {
                                if (
                                  !canManageFeedback(note, session.actor, team)
                                )
                                  return;
                                if (chosenNote === note.id) chooseNote(null);
                                ws.edit(
                                  "Feedback deleted",
                                  "Removed feedback",
                                  (p) => {
                                    p.feedback = p.feedback.filter(
                                      (f) => f.id !== note.id,
                                    );
                                  },
                                  false,
                                  note.clipId,
                                  note.id,
                                );
                              }
                            : undefined
                        }
                        position="overlay"
                        open={focusFeedback}
                        windowSeconds={preferences.feedbackWindow}
                      />
                    )}
                    {preferences.mode === "review" &&
                      activeClip &&
                      !effectiveComparison &&
                      reviewable &&
                      insideReviewWindow &&
                      preferences.autoCompare === "alert" && (
                        <div className="sf-review-alert">
                          <ReviewSymbol
                            status={currentVersion(activeClip)?.reviewStatus}
                          />
                          <span>
                            {currentVersion(activeClip)?.reviewStatus ===
                            "approved"
                              ? "Approved shot"
                              : "Done • ready for review"}
                          </span>
                          <button
                            type="button"
                            onClick={() => compareVersions(activeClip.id)}
                          >
                            <ArrowLeftRight size={14} /> Compare versions
                          </button>
                        </div>
                      )}
                  </>
                }
              />
              {!cleanViewer &&
                preferences.feedbackDisplay === "below" &&
                !cinema && (
                  <FeedbackPresentation
                    project={reviewProject}
                    clip={activeClip}
                    time={time}
                    alignment={
                      cleanViewer ? "center" : preferences.feedbackAlignment
                    }
                    detailFields={preferences.feedbackDetailFields}
                    showPrevious={preferences.showPrevious}
                    hovered={hoveredFeedback}
                    position="below"
                    open={focusFeedback}
                    windowSeconds={preferences.feedbackWindow}
                  />
                )}
              <div className="sf-player-transport">
                {editing&&commenting&&<button type="button" className="deskLink" title={'Comment ('+bindings[0].key+')'} aria-label='Comment' onClick={()=>beginQuickComment()}><svg width='16' height='16' viewBox='0 0 20 20'><path d='M3 3h14v11H9l-5 4v-4H3Z' fill='none' stroke='currentColor' strokeWidth='1.6'/></svg></button>}
                <div className="sf-frame-keys">
                  {!cleanViewer && (
                    <button
                      type="button"
                      title="Previous visible shot"
                      onClick={() => jumpHighlight(-1)}
                    >
                      ❮❮
                    </button>
                  )}
                  <button
                    type="button"
                    title={reviewing?"Previous frame (Shift + ←)":"Previous frame (←)"}
                    onClick={() => {
                      pause();
                      seek(Math.max(0, time - 1 / rateFps));
                    }}
                  >
                    <StepBack size={16} />
                  </button>
                  {reviewing&&<button type="button" className="sf-note-step70" aria-label="Previous feedback" title="Previous feedback (←)" disabled={!reviewProject.feedback.length} onClick={()=>jumpFeedback(-1)}>‹ Note</button>}
                  <button
                    type="button"
                    className="sf-play-button"
                    aria-label={playing ? "Pause playback" : "Play timeline"}
                    title="Play / pause (Space)"
                    disabled={!duration}
                    onClick={play}
                  >
                    {playing ? (
                      <Pause size={18} />
                    ) : (
                      <Play size={18} fill="currentColor" />
                    )}
                  </button>
                  {reviewing&&<button type="button" className="sf-note-step70" aria-label="Next feedback" title="Next feedback (→)" disabled={!reviewProject.feedback.length} onClick={()=>jumpFeedback(1)}>Note ›</button>}
                  {reviewing&&preferences.feedbackLoop&&<button type="button" className="sf-skip70" disabled={!activeLoop} title="Continue playing past this feedback and loop at the next matching note" onClick={continuePastLoop}>Skip loop</button>}
                  <button
                    type="button"
                    title={reviewing?"Next frame (Shift + →)":"Next frame (→)"}
                    onClick={() => {
                      pause();
                      seek(Math.min(duration, time + 1 / rateFps));
                    }}
                  >
                    <StepForward size={16} />
                  </button>
                  {!cleanViewer && (
                    <button
                      type="button"
                      title="Next visible shot"
                      onClick={() => jumpHighlight(1)}
                    >
                      ❯❯
                    </button>
                  )}
                <button type="button" className="deskLink moment49" aria-label="Make link" title="Copy link to this moment (L)" onClick={()=>shareMoment(range??undefined)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10 13a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-3 3M14 11a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l3-3"/></svg></button>
                  <details className="sf-speed">
                    <summary title={"Playback speed · " + rate + "×"}>
                      <Timer size={16} aria-label="Playback speed" />
                    </summary>
                    <select
                      title="Playback speed"
                      aria-label="Playback speed"
                      value={rate}
                      onChange={(e) => setRate(+e.target.value)}
                    >
                      {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map((n) => (
                        <option key={n} value={n}>
                          {n}×
                        </option>
                      ))}
                    </select>
                  </details>
                </div>
                <time>{timecode(time)}</time>
                <div
                  className="sf-player-scrub"
                  onPointerLeave={() => setScrubPreview(null)}
                  onPointerMove={(e) => {
                    if (
                      e.buttons ||
                      (e.target as HTMLElement).closest(
                        ".sf-player-feedback-dots button",
                      )
                    ) {
                      setScrubPreview(null);
                      return;
                    }
                    const rect = e.currentTarget.getBoundingClientRect(),
                      fraction = Math.max(
                        0,
                        Math.min(1, (e.clientX - rect.left) / rect.width),
                      ),
                      at = fraction * duration;
                    const c = visibleClipsAt(
                      playbackProject,
                      Math.min(at, Math.max(0, duration - 0.001)),
                    ).at(-1);
                    setScrubPreview({
                      at,
                      fraction,
                      name: c?.name || "Gap",
                      thumbnail: c && currentVersion(c)?.thumbnail,
                      media: c && currentVersion(c)?.mediaId,
                      source: c
                        ? c.offset + (at - c.start) * (c.speed ?? 1)
                        : 0,
                    });
                  }}
                >
                  {scrubPreview && !hoveredFeedback && (
                    <div
                      className="sf-scrub-preview"
                      style={{
                        left:
                          "clamp(68px," +
                          scrubPreview.fraction * 100 +
                          "%,100% - 68px)",
                      }}
                    >
                      <SkimFrame
                        id={scrubPreview.media}
                        at={scrubPreview.source ?? 0}
                        poster={scrubPreview.thumbnail}
                      />
                      {scrubPreview.name} · {timecode(scrubPreview.at)}
                    </div>
                  )}
                  <input
                    type="range"
                    aria-label="Playback position"
                    onPointerMove={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      e.currentTarget.title = timecode(
                        Math.max(
                          0,
                          Math.min(1, (e.clientX - r.left) / r.width),
                        ) * duration,
                      );
                    }}
                    min="0"
                    max={Math.max(duration, 0.001)}
                    step={1 / rateFps}
                    value={Math.min(time, duration)}
                    onChange={(e) => {
                      pause();
                      seek(Number(e.target.value));
                    }}
                  />
                  {!showTimeline && (
                    <div
                      className="sf-player-shot-strip"
                      aria-label="Shot progress overview"
                    >
                      {project.clips
                        .filter((clip) => clip.layerId === "parent")
                        .map((clip) => (
                          <button
                            key={clip.id}
                            type="button"
                            aria-label={`Go to shot ${shotCode(clip.name).label}`}
                            title={`${shotCode(clip.name).label} · ${shotReviewStatus(project, clip)}${currentVersion(clip)?.created ? " · " + new Date(currentVersion(clip)!.created).toLocaleDateString() : ""}`}
                            className={`${clip.id === baseClip?.id ? "is-active" : ""}${(preferences.highlight !== "all" || preferences.stageView !== "current") && preferences.highlightOn && preferences.highlightStrip !== false && !highlightIds.includes(clip.id) ? " is-muted" : ""}`}
                            style={{
                              left: `${(clip.start / Math.max(duration, 1)) * 100}%`,
                              width: `${(clip.length / Math.max(duration, 1)) * 100}%`,
                              background: stageColor(
                                currentVersion(clip)?.stage,
                                project,
                              ),
                            }}
                            onClick={() => {
                              pause();
                              seek(clip.start);
                            }}
                          />
                        ))}
                    </div>
                  )}
                  {!showTimeline &&
                    (!cleanViewer ||
                      (!minimal && viewerFeedback && access !== "view")) &&
                    markers &&
                    (cinema ||
                      cleanViewer ||
                      preferences.mode === "review") && (
                      <div
                        className="sf-player-feedback-dots"
                        aria-label="Feedback points"
                      >
                        {reviewProject.feedback
                          .filter(
                            (note) =>
                              ((!!deskDock||preferences.rightCollapsed) ||
                                !pinIds ||
                                pinIds.includes(note.id)) &&
                              note.status !== "draft" &&
                              (preferences.showPrevious ||
                                project.clips.find((c) => c.id === note.clipId)
                                  ?.active === note.versionId),
                          )
                          .map((note, index, items) => {
                            const overlap = items
                              .slice(0, index)
                              .filter(
                                (n) =>
                                  n.clipId === note.clipId &&
                                  Math.abs(n.sourceTime - note.sourceTime) <
                                    Math.max(0.03, duration * 0.018),
                              ).length;
                            const clip = project.clips.find(
                              (c) => c.id === note.clipId,
                            );
                            if (!clip || !duration) return null;
                            const at = feedbackTimelineTime(note, clip);
                            if (at < 0 || at > duration) return null;
                            return (
                              <button
                                type="button"
                                key={note.id}
                                title={`${note.text || "Feedback"} · ${note.author}`}
                                aria-label={`Open feedback: ${note.text || note.author}`}
                                style={
                                  {
                                    left: `${(at / duration) * 100}%`,
                                    translate:
                                      (overlap % 4) * 10 +
                                      "px " +
                                      -Math.floor(overlap / 4) * 5 +
                                      "px",
                                    color: personColor(
                                      note.authorId || note.author,
                                    ),
                                    "--department-color":
                                      feedbackDepartmentStyle(
                                        note.department,
                                        project,
                                      ).color,
                                    "--author-color": personColor(
                                      note.authorId || note.author,
                                    ),
                                  } as CSSProperties
                                }
                                onMouseEnter={() => {
                                  setScrubPreview(null);
                                  setHoveredFeedback(note.id);
                                }}
                                onMouseLeave={() => setHoveredFeedback(null)}
                                onClick={() => openFeedback(note.id)}
                              >
                                <MiniFeedbackMarker
                                  note={note}
                                  project={project}
                                  directory={team}
                                  mode={preferences.feedbackMarkerMode}
                                />
                              </button>
                            );
                          })}
                      </div>
                    )}
                </div>
                <time>{timecode(duration)}</time>
                <button type="button" hidden />
              </div>
              <div className="sf-viewer-control-dock">
                {activeClip?.versions?.length>0&&<strong className="activeShotLabel">{shotCode(activeClip.name).label}</strong>}
                {preferences.mode === "review" && !uploadView && (
                  <span className="sf-fixed-controls">
                    <button
                      type="button"
                      aria-expanded={!preferences.reviewControlsCollapsed}
                      onClick={()=>setPreferences(p=>({...p,reviewControlsCollapsed:!p.reviewControlsCollapsed}))}
                    >☷ {preferences.reviewControlsCollapsed?"Controls":"Hide controls"}</button>
                  </span>
                )}
                {!cleanViewer && (
                  <button
                    type="button"
                    aria-pressed={preferences.feedbackDisplay === "overlay"}
                    onClick={() =>
                      setPreferences((p) => ({
                        ...p,
                        feedbackDisplay:
                          p.feedbackDisplay === "overlay" ? "off" : "overlay",
                      }))
                    }
                  >
                    Feedback overlay
                  </button>
                )}
                {!cleanViewer && (
                  <details className="sf-information-menu sf-mark-menu">
                        <summary
                          title="Marker mode"
                          aria-label="Marker settings"
                        >
                          <Eye size={15} />
                        </summary>
                        <div>
                          {markerChoices}
                        </div>
                  </details>
                )}
                <InformationMenu
                  preferences={preferences}
                  setPreferences={setPreferences}
                />
                {cleanViewer && (
                  <>
                    <button
                      type="button"
                      className="sf-pure-toggle"
                      aria-pressed={minimal}
                      onClick={() => setMinimal(!minimal)}
                    >
                      {minimal ? "Show controls" : "Picture only"}
                    </button>
                    {access !== "view" && (
                      <>
                        <button
                          type="button"
                          aria-pressed={viewerFeedback}
                          onClick={() => {
                            setMarkers(!viewerFeedback);
                            setViewerFeedback(!viewerFeedback);
                          }}
                        >
                          Feedback {viewerFeedback ? "on" : "off"}
                        </button>
                        {viewerFeedback && (
                          <details className="sf-information-menu">
                            <summary>Details</summary>
                            <div>
                              {markerChoices}
                              <strong>Comment details</strong>
                              {(["Simple", "Medium", "Full"] as const).map(
                                (label) => (
                                  <button
                                    type="button"
                                    key={label}
                                    aria-pressed={preferences.feedbackDetailFields.length===(label==="Full"?7:label==="Medium"?2:0)}
                                    onClick={() =>
                                      setPreferences((p) => ({
                                        ...p,feedbackDisplay:"overlay",
                                        feedbackDetailFields:
                                          label === "Simple"
                                            ? []
                                            : label === "Medium"
                                              ? ["author", "timecode"]
                                              : [
                                                  "author",
                                                  "recipient",
                                                  "date",
                                                  "timecode",
                                                  "status",
                                                  "version","previous",
                                                ],
                                      }))
                                    }
                                  >
                                    {label}
                                  </button>
                                ),
                              )}
                            </div>
                          </details>
                        )}
                      </>
                    )}
                    {/* Moment sharing is in the player. */}

                  </>
                )}
                {preferences.mode === "review" && !uploadView && (
                  <>
                    <button
                      type="button"
                      aria-pressed={showTimeline}
                      onClick={() =>
                        setPreferences((p) => ({
                          ...p,
                          reviewTimelineVisible: !p.reviewTimelineVisible,
                        }))
                      }
                    >
                      ▤ {showTimeline ? "Hide timeline" : "Show timeline"}
                    </button>
                    <button
                      type="button"
                      aria-pressed={!(!!deskDock||preferences.rightCollapsed)}
                      onClick={() => {
                        if(deskDock)parent.qStudio.closeDock()
                        setPreferences(p=>({...p,rightCollapsed:deskDock?false:!p.rightCollapsed}))
                      }}
                    >
                      {(!!deskDock||preferences.rightCollapsed)
                        ? "Open sidebar"
                        : "Hide sidebar"}
                    </button>
                  </>
                )}
                {preferences.mode==="review"&&<div className="barTarget" ref={setBarHost}/>}
                <div ref={setViewerControlsHost} />
              </div>
              {preferences.mode === "review" && canReview(session.actor) && (
                <div className="sf-review-compose-dock">
                  <button
                    type="button"
                    title="Text feedback"
                    disabled={!activeClip}
                    onClick={() => beginQuickComment()}
                  >
                    <MessageSquarePlus size={15} />
                    Text ({bindings[0].key})
                  </button>
                  <button
                    type="button"
                    disabled={!activeClip}
                    onClick={() =>
                      setComposerRequest((request) => ({
                        kind: "voice",
                        sequence: (request?.sequence ?? 0) + 1,
                      }))
                    }
                  >
                    <Mic size={15} />
                    Voice ({bindings[1].key})
                  </button>
                  <button
                    type="button"
                    disabled={!activeClip}
                    aria-pressed={drawingActive}
                    onClick={() => {
                      closeVersionView();
                      setComposerRequest((request) => ({
                        kind: "drawing",
                        sequence: (request?.sequence ?? 0) + 1,
                      }));
                    }}
                  >
                    <Pencil size={15} />
                    {drawingActive ? "Stop drawing" : "Draw"} ({bindings[2].key})
                  </button>
                  {legend}
                  <div ref={setComposerControlsHost} />
                </div>
              )}
              {editing && (
                <button
                  type="button"
                  className="sf-review-toggle"
                  aria-pressed={!preferences.reviewControlsCollapsed}
                  onClick={() =>
                    setPreferences((p) => ({
                      ...p,
                      reviewControlsCollapsed: !p.reviewControlsCollapsed,
                    }))
                  }
                >
                  Review controls
                </button>
              )}
              {!cleanViewer &&
                (!editing || !preferences.reviewControlsCollapsed) && (
                  <ReviewPlaybackControls markerChoices={markerChoices} barHost={barHost}
                    preferences={preferences}
                    setPreferences={setPreferences}
                    project={project}
                    visibleFeedback={reviewProject.feedback.filter(
                      (f) =>
                        preferences.showPrevious ||
                        project.clips.find((c) => c.id === f.clipId)?.active ===
                          f.versionId,
                    )}
                    clip={baseClip}
                    selection={effectiveComparison}
                    onSelectionChange={setComparison}
                    compare={() => {
                      if(!baseClip||baseClip.versions.length<2){notify("Compare is ready. Move to a shot with at least two versions.");return}
                      if(drawingActive){notify("Finish drawing to see the comparison.");return}
                      const pair=comparisonForFeedback(baseClip,nearbyReviewNote)
                      if(!pair)return
                      setReviewId(null);setSourceVersion(null);setPreviewVersion(null)
                      setComparison({...pair,automatic:true})
                      setDismissedComparison(null)
                      if(preferences.comparisonWindow==="feedback"&&!nearbyReviewNote){
                        const note=nearestReviewNote(reviewProject,baseClip,time,preferences.showPrevious)
                        if(note){pause();skipThrough(null);setLoopFeedbackId(note.id);position(feedbackTimelineTime(note,baseClip))}
                        else notify("No visible feedback on this shot. Select Whole shot or include previous versions.")
                      }
                    }}
                    closeComparison={closeVersionView}
                    previous={() => jumpFeedback(-1)}
                    next={() => jumpFeedback(1)}
                    previousShot={() => jumpHighlight(-1)}
                    nextShot={() => jumpHighlight(1)}
                    onFeedback={(id) => {
                      if (seekFeedback(id)) {
                        chooseNote(id);
                        setFocused(id);
                        setFocusSeq((n) => n + 1);
                        const note = project.feedback.find(
                          (item) => item.id === id,
                        );
                        const clip = project.clips.find(
                          (item) => item.id === note?.clipId,
                        );
                        if (note && clip) {
                          const window = feedbackReviewWindow(
                            clip,
                            note,
                            preferences.feedbackWindow,
                          );
                          if (window && preferences.feedbackLoop && feedbackCanLoop(note,preferences.feedbackLoopStatuses)) position(window.start);
                        }
                      }
                    }}
                    onShot={(id) => {
                      const clip = project.clips.find((item) => item.id === id);
                      if (clip) {
                        pause();
                        seek(clip.start);
                        revealTimeRef.current?.(clip.start);
                      }
                    }}
                    selectedFeedback={activeLoop?.feedbackId ?? chosenNote ?? undefined}
                    feedbackCount={reviewProject.feedback.length}
                    focusLabel={loopNote?.text || undefined}
                    actions={
                      <>
                        {preferences.mode === "review" &&
                          activeClip &&
                          allowApprove &&
                          shotReviewStatus(project, activeClip) === "done" && (
                            <>
                              <strong className="sf-action-shot">
                                {shotCode(activeClip.name).label}
                              </strong>
                              <button
                                type="button"
                                title="Return shot with feedback"
                                aria-label="Return shot"
                                disabled={!activeClip}
                                onClick={() =>
                                  activeClip &&
                                  beginDecision(
                                    activeClip.id,
                                    "return",
                                    activeClip.active,
                                  )
                                }
                              >
                                <RotateCcw size={14} />
                                Return
                              </button>
                              <button
                                type="button"
                                className="sf-approve-button"
                                title="Approve this version"
                                disabled={!activeClip}
                                onClick={() =>
                                  activeClip &&
                                  beginDecision(
                                    activeClip.id,
                                    "approve",
                                    activeClip.active,
                                  )
                                }
                              >
                                <ThumbsUp size={15} />
                                Approve
                              </button>
                            </>
                          )}
                      </>
                    }
                    sessionControls={null}
                  />
                )}
              {link&&<form className="sf-cinema-comment deskMoment" onSubmit={async e=>{
                e.preventDefault()
                try{await parent.qStudio.sendMoment(link,linkText);setDeskLink(null)}catch(err){setLinkStatus(err.message)}
              }}><header><strong>{link.rangeEnd!=null?"Range":"Shot"} · {link.name}</strong><button type="button" onClick={()=>setDeskLink(null)}>×</button></header>
              <input list="moment-options" value={linkText} onChange={e=>setLinkText(e.target.value)} placeholder="Message · #thread" onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape')setDeskLink(null)}}/>
              <datalist id="moment-options">{parent.qStudio.destinations().map(v=><option key={v} value={v}/>)}</datalist>
              <select aria-label="Send to" value="" onChange={e=>setLinkText(v=>(v+' '+e.target.value).trim())}><option value="">#thread</option>{parent.qStudio.destinations().map(v=><option key={v}>{v}</option>)}</select>
              <footer><small>{linkStatus}</small><button>{/#/.test(linkText)?'Send link':'Copy with message'}</button></footer></form>}
              {quickCommentOpen&&point&&<i className="deskPoint" style={{left:point.x*100+'%',top:point.y*100+'%'}}/>}
              {quickCommentOpen && (
                <form
                  className="sf-cinema-comment"
                  style={{
                    background: "#14232bcc",
                    backdropFilter: "blur(5px)",
                    borderColor: feedbackDepartmentStyle(
                      quickDepartments[0],
                      project,
                    ).color,
                  }}
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!quickComment.trim()) return;
                    if (
                      postTextTag(
                        quickComment,
                        {
                          assigneeId: quickAssignee || undefined,
                          department: quickDepartments[0],
                        },
                        quickAnchor,
                        quickDepartments,
                      )
                    ) {
                      setQuickComment("");
                      setQuickCommentOpen(false);
                      const clip = activeClip;
                      if (clip)
                        setQuickAnchor({
                          clipId: clip.id,
                          versionId: clip.active,
                          sourceTime:
                            clip.offset +
                            (time - clip.start) * (clip.speed ?? 1),
                          timelineTime: time,
                        });
                    }
                  }}
                >
                  <header
                    style={{ cursor: "move", touchAction: "none" }}
                    onPointerDown={(e) => {
                      if ((e.target as HTMLElement).closest("button")) return;
                      const el = e.currentTarget.parentElement!,
                        host = el.offsetParent as HTMLElement;
                      const x = e.clientX - el.offsetLeft,
                        y = e.clientY - el.offsetTop;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      e.currentTarget.onpointermove = (ev) => {
                        if (!ev.buttons) return;
                        el.style.left =
                          Math.max(
                            0,
                            Math.min(
                              host.clientWidth - el.offsetWidth,
                              ev.clientX - x,
                            ),
                          ) + "px";
                        el.style.top =
                          Math.max(
                            0,
                            Math.min(host.clientHeight - 32, ev.clientY - y),
                          ) + "px";
                      };
                      e.currentTarget.onlostpointercapture = () => {
                        el.querySelector("header")!.onpointermove = null;
                      };
                    }}
                  >
                    <strong>{point?'Point feedback':'Feedback'}</strong>
                    {point&&<button type="button" onClick={()=>setDeskPoint(null)}>Clear point</button>}
                    <button
                      type="button"
                      aria-label="Close feedback composer"
                      onClick={() => setQuickCommentOpen(false)}
                    >
                      <X size={14} />
                    </button>
                  </header>
                  <textarea
                    aria-label="Review comment"
                    placeholder="Write feedback at this moment…"
                    value={quickComment}
                    autoFocus
                    rows={2}
                    maxLength={4000}
                    onChange={(event) => setQuickComment(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        event.stopPropagation();
                        setQuickCommentOpen(false);
                      }
                      if (
                        event.key === "Enter" &&
                        !event.shiftKey &&
                        !event.nativeEvent.isComposing
                      ) {
                        event.preventDefault();
                        event.currentTarget.form?.requestSubmit();
                      }
                    }}
                  />
                  <div>
                    <div className="sf-quick-departments">
                      {feedbackDepartmentDefinitions(project)
                        .slice(0, 8)
                        .map((department) => (
                          <button
                            type="button"
                            key={department.name}
                            title={
                              department.name +
                              (department.shortcut
                                ? " (" + department.shortcut + ")"
                                : "")
                            }
                            aria-pressed={quickDepartments.includes(
                              department.name,
                            )}
                            style={
                              {
                                "--department-color": department.color,
                              } as CSSProperties
                            }
                            onClick={() =>
                              setQuickDepartments((previous) =>
                                previous.includes(department.name)
                                  ? previous.filter(
                                      (value) => value !== department.name,
                                    )
                                  : [...previous, department.name],
                              )
                            }
                          >
                            {department.code}
                          </button>
                        ))}
                    </div>
                    <div className="deskLevels">{[1,2,3,4].map(n=><button type="button" key={n} aria-pressed={n===level} onClick={()=>setLevel(n)} style={{color:['#65d884','#e0ce58','#ffa243','#ff7575'][n-1]}}>L{n}</button>)}</div>
                    <select
                      aria-label="Assign feedback to person"
                      value={quickAssignee}
                      onChange={(event) => setQuickAssignee(event.target.value)}
                    >
                      <option value="">Unassigned</option>
                      {team
                        .filter(
                          (person) =>
                            !restricted ||
                            ["Admin", "Executive"].includes(person.role),
                        )
                        .map((person) => (
                          <option key={person.id} value={person.id}>
                            {person.name}
                          </option>
                        ))}
                    </select>
                    <button
                      type="submit"
                      disabled={!quickComment.trim() || !quickAnchor}
                    >
                      Send
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
          <div
            className="sf-timeline-resizer"
            style={{ display: showTimeline ? undefined : "none" }}
            role="separator"
            aria-label="Resize timeline"
            aria-orientation="horizontal"
            aria-valuemin={160}
            aria-valuemax={1600}
            aria-valuenow={preferences.timelineHeight}
            tabIndex={0}
            onPointerDown={(e) => {
              timelineResize.current = {
                y: e.clientY,
                height: preferences.timelineHeight,
              };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (timelineResize.current) {
                const height = Math.max(
                  160,
                  Math.min(
                    window.innerHeight - 190,
                    timelineResize.current.height +
                      timelineResize.current.y -
                      e.clientY,
                  ),
                );
                setPreferences((p) => ({ ...p, timelineHeight: height }));
              }
            }}
            onPointerUp={(e) => {
              timelineResize.current = null;
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                e.currentTarget.releasePointerCapture(e.pointerId);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                e.preventDefault();
                setPreferences((p) => ({
                  ...p,
                  timelineHeight: Math.max(
                    160,
                    Math.min(
                      window.innerHeight - 190,
                      p.timelineHeight + (e.key === "ArrowUp" ? 20 : -20),
                    ),
                  ),
                }));
              }
            }}
          >
            <span />
          </div>
          <section
            className="sf-timeline-region"
            onDoubleClick={(event) => {
              if (
                sourceVersion &&
                !(event.target as Element).closest(
                  "button,input,select,textarea",
                )
              )
                setSourceVersion(null);
            }}
            style={{
              display: showTimeline ? undefined : "none",
              height: preferences.timelineHeight,
            }}
            aria-label={
              preferences.mode === "review"
                ? "Review shot strip"
                : "Editing timeline"
            }
          >
            <div className="sf-sequence-bar"><button title="Extend timeline beneath side panels" aria-pressed={wide46} onClick={()=>{localStorage.wide46=wide46?'no':'yes';widen46(!wide46)}}>↔</button>
              <Film size={14} />
              <Audio39 time={time} playing={playing&&!buffering} shots={project.clips.filter(c=>c.layerId==='parent').sort((a,b)=>a.start-b.start)} rows={project.sounds39} allow={editing&&allowEdit} clip={activeClip} video={videoRef} write={fn=>ws.edit('Audio','Update tracks',d=>{d.sounds39=fn(d.sounds39||[])})}/>
              {editing&&hasStory&&<button title="Open storyboard sequence in Edit" onClick={()=>{parent.qStudio.animaticMode=true;switchBoard('story')}}>Animatic</button>}
              <select
                aria-label="Timeline sequence"
                value={project.activeSequenceId || "main"}
                onChange={(e) => changeSequence(e.target.value)}
                disabled={!editing || backendEnabled}
              >
                {project.sequences?.length ? (
                  project.sequences.map((sequence) => (
                    <option key={sequence.id} value={sequence.id}>
                      {sequence.name === "Main timeline"
                        ? "Timeline 1"
                        : sequence.name}
                    </option>
                  ))
                ) : (
                  <option value="main">Timeline 1</option>
                )}
              </select>
              {editing && !backendEnabled && (
                <>
                  <button
                    type="button"
                    title="New empty timeline"
                    aria-label="New timeline"
                    onClick={() => {
                      setSequenceName(
                        "Timeline " + ((project.sequences?.length || 1) + 1),
                      );
                      setSequenceForm("new");
                    }}
                  >
                    <Plus size={14} />
                  </button>
                  <button
                    type="button"
                    title="Delete timeline"
                    aria-label="Delete timeline"
                    disabled={(project.sequences?.length ?? 0) < 2}
                    onClick={() =>
                      setDeleteSequenceId(project.activeSequenceId ?? null)
                    }
                  >
                    <Trash2 size={14} />
                  </button>
                  <button
                    type="button"
                    title="Duplicate timeline"
                    aria-label="Duplicate timeline"
                    onClick={() => {
                      setSequenceName("Alternate cut");
                      setSequenceForm("duplicate");
                    }}
                  >
                    <Copy size={14} />
                  </button>
                </>
              )}
            </div>
            <Timeline
              range={range}
              onRange={setRange}
              onShareRange={shareMoment}
              onStoryClip={filename=>{
                const shot=parent.qStudio.story().shots.find(s=>filename==='Storyboard-'+s.id+'.webm')
                if(!shot)return false
                parent.qStudio.animaticMode=true;parent.qStudio.storyFocus={shot:shot.id,panel:shot.panels[0].id};void switchBoard('story')
                return true
              }}

              paletteScope={
                backendEnabled
                  ? { projectId, actorId: session.actor.id }
                  : undefined
              }
              readOnly={!editing}
              reviewMode={preferences.mode === "review"}
              tool={tool}
              onToolChange={(next) => {
                setTool(next);
                setHandTool(false);
              }}
              magnetic={magnetic}
              onInsertMedia={(mediaId, target, sourceRange) => {
                const version =
                  project.mediaBin?.find(
                    (entry) => entry.version.mediaId === mediaId,
                  )?.version ??
                  project.clips
                    .flatMap((c) => c.versions)
                    .find((v) => v.mediaId === mediaId) ??
                  project.sequences
                    ?.flatMap((s) => s.clips.flatMap((c) => c.versions))
                    .find((v) => v.mediaId === mediaId);
                if (version) insertBinVersion(version, target, sourceRange);
              }}
              highlightClipIds={
                !preferences.highlightOn ||
                preferences.highlightTimeline === false ||
                (preferences.highlight === "all" &&
                  preferences.stageView === "current")
                  ? undefined
                  : highlightIds
              }
              dimUnhighlighted={
                preferences.highlightOn &&
                preferences.highlightTimeline !== false &&
                (preferences.highlight !== "all" ||
                  preferences.stageView !== "current") &&
                preferences.highlightStyles.includes("dim")
              }
              highlightStyles={preferences.highlightStyles}
              versionDisplay={preferences.versionDisplay}
              onVersionDisplayChange={(versionDisplay) =>
                setPreferences((p) => ({
                  ...p,
                  versionDisplay,
                  stackMethod:
                    versionDisplay === "off" ? p.stackMethod : versionDisplay,
                }))
              }
              versionStage={preferences.versionStage}
              onVersionStageChange={(versionStage) =>
                setPreferences((p) => ({ ...p, versionStage }))
              }
              feedbackMarkerMode={preferences.feedbackMarkerMode}
              onFeedbackMarkerModeChange={(feedbackMarkerMode) =>
                setPreferences((p) => ({ ...p, feedbackMarkerMode }))
              }
              showFeedbackMarkers={markers}
              onShowFeedbackMarkersChange={setMarkers}
              onNavigateClip={jumpHighlight}
              onAddNote={() => beginQuickComment()}
              hiddenVersions={hiddenVersions}
              stackMethod={preferences.stackMethod}
              onVersionVisibility={showVersion}
              previewVersionId={previewVersion?.versionId}
              directory={team}
              canApproveFeedback={allowApprove}
              canCompleteFeedback={canCompleteReview(session.actor)}
              onFeedbackStatusChange={changeFeedbackStatus}
              information={preferences.clipInformation ?? "standard"}
              onInformationChange={(clipInformation) =>
                setPreferences((p) => ({ ...p, clipInformation }))
              }
              showFeedbackLabels={preferences.feedbackDisplay === "timeline"}
              onCompareClip={editing ? undefined : (id) => compareVersions(id)}
              revealTimeRef={revealTimeRef}
              onToggleClipVisibility={toggleClipVisibility}
              onTrimFrame={(v) => {
                if (v && playing) pause();
                setTrimFrame(v);
              }}
              onSlipPreview={setSlipPreview}
              onActiveLayer={setActiveLayerId}
              filteredIds={
                (!!deskDock||preferences.rightCollapsed) || editing ? null : pinIds
              }
              hoverNote={hoveredFeedback}
              project={timelineProject}
              pendingPins={pendingPins}
              edit={ws.edit}
              selected={selected}
              select={select}
              time={time}
              seek={(value) => {
                if (editing) {
                  setComparison(null);
                  setPreviewVersion(null);
                  setDismissedComparison(baseClip?.id ?? null);
                }
                seek(value);
              }}
              playing={playing}
              play={play}
              undo={ws.undo}
              redo={ws.redo}
              canUndo={editing && ws.canUndo}
              canRedo={editing && ws.canRedo}
              onImport={onImport}
              pick={pick}
              notify={notify}
              author={author}
              onPin={openFeedback}
              commandRef={commandRef}
              handTool={handTool}
              toggleHandTool={toggleHandTool}
              snap={snap}
              setSnap={setSnap}
            />
            {preferences.feedbackDisplay === "timeline" && (
              <div className="sf-timeline-feedback-tray">
                <FeedbackPresentation
                  project={reviewProject}
                  clip={activeClip}
                  time={time}
                  alignment={preferences.feedbackAlignment}
                  detailFields={preferences.feedbackDetailFields}
                  showPrevious={preferences.showPrevious}
                  hovered={hoveredFeedback}
                  position="below"
                  open={focusFeedback}
                  windowSeconds={preferences.feedbackWindow}
                />
              </div>
            )}
          </section>
        </div>
        {!(!!deskDock||preferences.rightCollapsed) &&
          !hidePanels &&
          preferences.inspectorDock !== "bottom" && (
            <PanelResizeHandle
              side="right"
              width={preferences.rightWidth}
              min={260}
              max={Math.max(620, window.innerWidth - 270)}
              onResize={(rightWidth) =>
                setPreferences((p) => ({
                  ...p,
                  rightWidth: Math.min(
                    rightWidth,
                    Math.max(
                      260,
                      window.innerWidth -
                        (p.leftCollapsed ? 0 : p.leftWidth) -
                        300,
                    ),
                  ),
                }))
              }
            />
          )}
        <div
          className="sf-inspector-shell"
          style={{
            display:
              (!!deskDock||preferences.rightCollapsed) || hidePanels ? "none" : undefined,
          }}
        >
          {!cleanViewer && (
            <Inspector
              sidebarVisible={!(!!deskDock||preferences.rightCollapsed)}
              shortcutPolicy="external"
              onJumpShot={(clip) => {
                pause();
                seek(clip.start);
                setSelection([clip.id]);
                revealTimeRef.current?.(clip.start);
              }}
              onFocusFeedback={focusFeedback}
              composerRequest={composerRequest}
              composerControlsHost={composerControlsHost}
              onDrawingModeChange={setDrawingActive}
              defaultPanel={
                uploadView ? "Info" : editing ? "Controls" : "Feedback"
              }
              infoContent={
                <>
                  <ShotWorkflowControls
                    project={project}
                    clipId={
                      manualInspection
                        ? (selected[0] ?? activeClip?.id)
                        : activeClip?.id
                    }
                    actor={session.actor}
                    directory={team}
                    edit={ws.edit}
                  />
                </>
              }
              controlsContent={
                <>
                  {activeClip&&<Media39 clip={activeClip} version={currentVersion(activeClip)} edit={ws.edit} allow={editing&&allowEdit}/> }
                  {!backendEnabled ? (
                    <ClipSpecs
                      playhead={time}
                      magnetic={magnetic}
                      visibility={
                        editing && visibilityClip ? (
                          <button
                            type="button"
                            title="Toggle visibility (V)"
                            aria-pressed={!visibilityClip.hidden}
                            onClick={toggleSelectionVisibility}
                          >
                            {visibilityClip.hidden ? (
                              <EyeOff size={16} />
                            ) : (
                              <Eye size={16} />
                            )}
                          </button>
                        ) : null
                      }
                      project={project}
                      clip={
                        manualInspection
                          ? (project.clips.find((c) => c.id === selected[0]) ??
                            activeClip)
                          : activeClip
                      }
                      edit={ws.edit}
                      author={author}
                      notify={notify}
                      readOnly={!editing}
                      onPreview={setLiveSpec}
                    />
                  ) : null}
                </>
              }
              directory={
                restricted
                  ? team.filter((p) => ["Admin", "Executive"].includes(p.role))
                  : team
              }
              aliasSeed={ws.state.aliasSeed ?? projectId}
              replyThread={replyThread}
              projectId={projectId}
              sectionId={connection?.sectionId}
              threads={
                restricted
                  ? []
                  : connection
                    ? session.threads
                    : session.detachedFeedbackThreads
              }
              flush={ws.flush}
              actor={session.actor}
              onShowInspector={() => {
                if (preferences.mode === "review" && (!!deskDock||preferences.rightCollapsed))
                  return;
                if (cinema) setCinema(false);
                setMobile("inspector");
                setEditPanel("review");
                setPreferences((p) => ({ ...p, rightCollapsed: false }));
              }}
              activeLayerId={activeLayerId}
              project={project}
              pendingAnnotations={annotations.previews}
              edit={ws.edit}
              selected={manualInspection ? selected : []}
              time={time}
              activeClip={activeClip}
              author={author}
              command={command}
              handTool={handTool}
              toggleHandTool={toggleHandTool}
              pick={pick}
              notify={notify}
              postStroke={annotations.post}
              pause={pause}
              seekFeedback={seekFeedback}
              focusedFeedback={focused}
              focusSeq={focusSeq}
              overlayHost={host}
              videoRef={videoRef}
              canUndo={editing && ws.canUndo}
              canRedo={editing && ws.canRedo}
              snap={snap}
              onPinFilter={setPinIds}
              onVoiceBusy={setVoiceBusy}
              onVersionSelected={() => {
                setReviewId(null);
                setPreviewVersion(null);
                setComparison(null);
              }}
              readOnly={!editing}
              onCompareVersions={compareVersions}
              onPreviewVersion={previewClipVersion}
              comparisonMode={preferences.comparisonMode}
              comparisonSelection={effectiveComparison ?? undefined}
              onComparisonChange={setComparison}
              onCompareMode={compareWithMode}
              onVersionVisibility={versionVisibility}
              onClearPreview={closeVersionView}
              previewVersionId={previewVersion?.versionId}
              showPrevious={preferences.showPrevious}
              onShowPrevious={(showPrevious) =>
                setPreferences((p) => ({ ...p, showPrevious }))
              }
              onHoverFeedback={setHoveredFeedback}
              feedbackDisplay={preferences.feedbackDisplay}
            />
          )}
        </div>
      </main>
      <dialog
        ref={deleteSequenceDialog}
        className="sf-studio-dialog"
        onCancel={() => setDeleteSequenceId(null)}
      >
        <header>
          <h2>Delete timeline?</h2>
          <button
            type="button"
            aria-label="Cancel timeline deletion"
            onClick={() => setDeleteSequenceId(null)}
          >
            <X size={18} />
          </button>
        </header>
        <p>
          Delete{" "}
          {project.sequences?.find(
            (sequence) => sequence.id === deleteSequenceId,
          )?.name || "this timeline"}{" "}
          and its placements? Your other timelines and source media remain
          available.
        </p>
        <footer>
          <button type="button" onClick={() => setDeleteSequenceId(null)}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              if (!deleteSequenceId || !editing) return;
              const id = deleteSequenceId;
              try {
                if (
                  ws.edit("Timeline deleted", "Deleted timeline", (draft) => {
                    if (!deleteTimelineSequence(draft, id))
                      throw new Error("Keep at least one timeline.");
                  })
                ) {
                  pause();
                  position(0);
                  setSelection([]);
                  setManualInspection(false);
                  closeVersionView();
                  setDeleteSequenceId(null);
                }
              } catch (error) {
                notify(
                  error instanceof Error
                    ? error.message
                    : "Could not delete timeline.",
                );
              }
            }}
          >
            Delete timeline
          </button>
        </footer>
      </dialog>
      <dialog
        ref={sessionExitDialog}
        className="sf-studio-dialog sf-session-send"
        onCancel={() => setSessionExit(null)}
      >
        <header>
          <h2>Send this session’s feedback?</h2>
          <button
            type="button"
            aria-label="Continue reviewing"
            onClick={() => setSessionExit(null)}
          >
            <X size={18} />
          </button>
        </header>
        <p>
          {queuedFeedback.length} notes are saved and waiting for task delivery.
        </p>
        <ul>
          {queuedFeedback.map((note) => (
            <li key={note.id}>
              {note.text ||
                (note.kind === "voice" ? "Voice feedback" : "Picture feedback")}
            </li>
          ))}
        </ul>
        <footer>
          <button
            type="button"
            disabled={sendingSession}
            onClick={() => void finishReviewSession(false)}
          >
            Keep queued and close
          </button>
          <button
            type="button"
            className="sf-primary"
            disabled={sendingSession || !connection}
            onClick={() => void finishReviewSession(true)}
          >
            {sendingSession ? "Sending…" : "Send feedback and close"}
          </button>
        </footer>
        {!connection && (
          <p>
            Connect this project to Workspace to send. Queued feedback stays
            saved here.
          </p>
        )}
      </dialog>
      <input
        ref={picker}
        type="file"
        className="sf-file"
        accept={
          backendEnabled
            ? "video/*,image/*,.mp4,.mov,.m4v,.webm,.mxf,.avi,.mkv,.mts,.m2ts"
            : "video/*,image/*,.mp4,.mov,.m4v,.webm,.mkv"
        }
        multiple
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (uploadToBin.current) {
            uploadToBin.current = false;
            if(uploadView)setPendingUpload({files,target:parentTarget,bin:true});else void performBinImport(files,{stage:"Not Set",submitted:false})
          } else void onImport(files, target.current);
        }}
      />
      {stageSettings && (
        <StageSettings
          admin={session.actor.role === "Admin"}
          directory={team}
          project={project}
          edit={ws.edit}
          close={() => setStageSettings(false)}
        />
      )}
      {pendingUpload && (
        <UploadOptions
          canResize={editing}
          remaining={batch.current.length}
          project={project}
          clipId={
            pendingUpload.target.kind === "version"
              ? pendingUpload.target.clipId
              : undefined
          }
          files={pendingUpload.files}
          isVersion={pendingUpload.target.kind === "version"}
          bin={pendingUpload.bin}
          initialStage={
            project.clips
              .find((c) => c.id === pendingUpload.target.clipId)
              ?.versions.find(
                (v) =>
                  v.id ===
                  project.clips.find(
                    (c) => c.id === pendingUpload.target.clipId,
                  )?.active,
              )?.stage ?? "Not Set"
          }
          onConfirm={confirmUpload}
          busy={uploadOptionsBusy}
          progress={job}
          onCompletedChange={(ids) => {
            uploadReviewSelected.current = ids;
          }}
          close={() => {
            if (uploadOptionsBusy) jobRef.current?.abort();
            else {
              batch.current = [];
              setPendingUpload(null);
            }
          }}
        />
      )}
      {reviewDecision &&
        project.clips.find((c) => c.id === reviewDecision.clipId) && (
          <ReviewDecision
            clip={project.clips.find((c) => c.id === reviewDecision.clipId)!}
            decision={reviewDecision.decision}
            close={() => setReviewDecision(null)}
            save={saveDecision}
          />
        )}
      <dialog
        ref={sequenceDialog}
        className="sf-studio-dialog"
        onCancel={() => setSequenceForm(null)}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addSequence();
          }}
        >
          <header>
            <h2>
              {sequenceForm === "duplicate"
                ? "Duplicate timeline"
                : "New timeline"}
            </h2>
            <button
              type="button"
              aria-label="Close timeline dialog"
              onClick={() => setSequenceForm(null)}
            >
              <X size={18} />
            </button>
          </header>
          <label className="sf-form-label">
            Timeline name
            <input
              autoFocus
              value={sequenceName}
              onChange={(e) => setSequenceName(e.target.value)}
              maxLength={70}
            />
          </label>
          <p className="sf-form-hint">
            {sequenceForm === "duplicate"
              ? "Start an alternate cut with the current shots and feedback."
              : "Start an empty cut. Your source files stay available in the media bin."}
          </p>
          <footer>
            <button type="button" onClick={() => setSequenceForm(null)}>
              Cancel
            </button>
            <button
              type="submit"
              className="sf-primary"
              disabled={!sequenceName.trim()}
            >
              Create timeline
            </button>
          </footer>
        </form>
      </dialog>
      {job && (
        <output className="sf-job" role="status">
          <progress />
          <LoaderCircle size={15} />
          {job}
          {!savingTimeline && (
            <button
              type="button"
              onClick={() =>
                jobRef.current?.abort(
                  backendEnabled && importing.current
                    ? new MediaUploadCancelled()
                    : undefined,
                )
              }
            >
              {exportWaiting ? "Stop waiting" : "Cancel"}
            </button>
          )}
        </output>
      )}
      {notice && (
        <output className="sf-toast">
          {notice}
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => setNotice("")}
          >
            <X size={14} />
          </button>
        </output>
      )}
      <dialog
        ref={dialog}
        className="sf-dialog"
        onCancel={() => setModal(null)}
      >
        <div className="sf-dialog-title">
          <h2>Checkpoints</h2>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={() => setModal(null)}
          >
            <X size={17} />
          </button>
        </div>
        {ws.state.checkpoints.length ? (
          <ul>
            {ws.state.checkpoints.map((point) => (
              <li key={point.id}>
                <History size={17} />
                <span>
                  {point.reason}
                  <small>{new Date(point.created).toLocaleString()}</small>
                </span>
                {editing && (
                  <button
                    type="button"
                    disabled={!modal || ws.status !== savedStatus}
                    onClick={async () => {
                      if (modal && (await ws.restore(point, modal.revision))) {
                        pause();
                        setReviewId(null);
                        select([]);
                        setModal(null);
                        notify("Checkpoint restored.");
                      }
                    }}
                  >
                    Restore
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p>
            Checkpoints appear here before a layer or multiple clips are
            deleted.
          </p>
        )}
      </dialog>
    </div>
  );
}
function MiniFeedbackMarker({
  note,
  project,
  directory,
  mode,
}: {
  note: Feedback;
  project: Project;
  directory: readonly { id: string; name: string }[];
  mode: "author" | "recipient" | "department" | "status" | "all";
}) {
  const department = feedbackDepartmentStyle(note.department, project);
  if (mode === "status") return <ReviewSymbol status={note.status} size={16} />;
  const author = (
    <span className="sf-mini-marker" title={note.author}>
      {personInitials(note.author)}
    </span>
  );
  const recipient = directory.find((person) => person.id === note.assigneeId);
  const departmentMarker = (
    <span className="sf-mini-marker is-department" title={department.name}>
      {department.code}
    </span>
  );
  if (mode === "department") return departmentMarker;
  if (mode === "recipient")
    return recipient ? (
      <span
        className="sf-mini-marker"
        style={{ background: personColor(recipient.id) }}
        title={recipient.name}
      >
        {personInitials(recipient.name)}
      </span>
    ) : (
      departmentMarker
    );
  const fields=markerFields(mode)
  const show=(key:typeof fields[number])=>fields.includes(key)
  if (mode === "all")
    return (
      <span className="sf-mini-marker-group">
        {show("author")&&author}
        {show("recipient")&&recipient && (
          <span className="sf-mini-marker" title={recipient.name}>
            {personInitials(recipient.name)}
          </span>
        )}
        {show("department")&&departmentMarker}
        {!show("author")&&!show("department")&&!show("status")&&!recipient&&departmentMarker}
        {show("status")&&<ReviewSymbol status={note.status} size={14} />}
      </span>
    );
  return (
    <>
      {author}
      {note.status !== "pending" && (
        <ReviewSymbol status={note.status} size={12} />
      )}
    </>
  );
}
function defaultPrevented(e: KeyboardEvent) {
  const el = e.target;
  return (
    e.defaultPrevented ||
    e.repeat ||
    e.isComposing ||
    e.keyCode === 229 ||
    (el instanceof HTMLElement &&
      (el.isContentEditable ||
        !!el.closest(
          "textarea,select,[role=textbox],dialog[open],[popover]:popover-open",
        ))) ||
    (el instanceof HTMLInputElement &&
      ((!["range", "checkbox", "radio", "button"].includes(el.type)) ||
       (process.env.KHP_AUTH && el.type==="range" && e.key.startsWith("Arrow")))) ||
    (e.code === "Space" && el instanceof HTMLElement && !!el.closest("button"))
  );
}
