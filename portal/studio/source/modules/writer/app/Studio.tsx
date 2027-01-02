import {Picture59} from './Picture59'
import {visualInventory} from './visualAssets'
"use client";
import {BoardTeam, PlanningTasks} from './BoardTeam'
import {sceneDisplayName} from './sceneNames'
import {StoryBeatBoard} from './StoryBeatBoard'
import {BoardListInspector} from './BoardListInspector'
import {ShootingTakesLog} from './ShootingTakesLog'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import * as Y from "yjs";
import {
  Clapperboard, Columns3, GalleryHorizontalEnd, PencilLine,
  ChevronDown,
  GripVertical, ArrowUp, ArrowDown,
  Trash2,
  ChevronRight,
  Plus,
  Minus,
  FileText,
  Rows3,
  LayoutGrid,
  PanelLeftClose,
  PanelLeftOpen,
  Users,
  Search,
  Undo2,
  Redo2,
  Bold, Highlighter,
  Italic,
  Underline,
  Maximize2,
  Minimize2,
  CloudCheck,
  MessageSquare,
  History,
  X,
  Download,
  Upload,
  BookOpen,
  List,
  Film,
  Check,
  Copy,
  MapPin,
  Sun,
  Moon,
  Clock3,
  LockKeyhole,
  FolderOpen,
  FilePlus2,
  Keyboard,
  PanelRightOpen,
  PanelRightClose,
  Share2,
  Menu,
  SquarePen,
  CloudUpload,
  Settings2,
  ListChecks,
  Bookmark,
  Headphones,
  ArrowUpRight,
  MoreHorizontal,
  NotebookPen,
  ArrowDownToLine,
  Library,
  Save,
  CloudOff,
  LogIn,
  ExternalLink,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Paper, { type PaperHandle } from "./Paper";
import { StyleEditor } from "./WritingTools";
import { sceneColor, sceneNumbers, returnElement } from "./writing";
import ToolsPanel, { watchLockedSceneNumbers } from "./ToolsPanel";
import {PageSetup} from "./PageSetup";
import VersionHistory, {useAutomaticCheckpoints} from "./VersionHistory";
import SceneNumberMenu from "./SceneNumberMenu";
import {screenplayLayout} from './sceneLayout'
import {alignScreenplayBlock,clearScreenplayAlignment} from './sceneNavigation'
import {permitted62,DockScript,WindowControl,WindowDivider,windowKinds,windowLabel,type WindowKind,type WindowState,type Side} from "./Dock";
import {ImageWindow} from "./MoodBoard";
import {writers,writerSetting,setWriter} from "./revisions";
import {SceneMini,OpenAsset,VisualDetails} from "./VisualDetails";
import {imageOrigin} from "./visualAssets";
import ScriptReferences,{referenceModes,type ReferenceMode} from "./ScriptReferences";
import {SceneCards,SceneFlow} from "./SceneCards";
import PageComments,{type Filter} from "./FeedbackSidebar";
import {ImageViewerScope} from "./ArtFeedback";
import {isScriptNote,applyHighlight,captureFeedbackAnchor,feedbackThreads,type FeedbackRequest,type FeedbackSelection,type FeedbackMode} from "./feedback";
import {applyDepartmentTags} from "./tagger";
import {TagTools,useTagTools} from "./TagTools";
import PassageActions,{makePopup,popupAssets,resolvePassages,selectedTargets,type PassagePopup} from "./PassageActions";
import RevisionSwitch,{setupNewRevision,WriterContext} from "./RevisionSwitch";
import OtherScript from "./OtherScript";
import "./workspace.css";
import { toggleBookmark, reviewBookmarks } from "./review";
import FindReplace from "./FindReplace";
import Readthrough from "./Readthrough";
import ProjectMoodBoard from './ProjectMoodBoard';
import {boardDragType,readBoardDrag,type BoardLink} from './projectBoardDrag';
import {boardLinkExists} from './projectBoard';
import {DepartmentsView} from "./DepartmentsView";
import {SceneTimeline,TimelineDockTarget,useTimelineDock} from "./SceneTimeline";
import {Doodle} from "./Doodle";
import {sceneCardHeading} from './scenePresentation';
import {ScreenplayStats} from "./ScreenplayStatus";
import "./navigator.css";
import {InspectorReturn} from './InspectorReturn'
import {ThreadBoard,ThreadNotifications,type BoardFocus} from './ThreadBoard'
import {boardActivity} from './threadBoardData'
import {MessageNavigation} from './ItemDiscussion'
import {ArtworkInspector} from './ArtworkInspector'
import {registerThreadActor} from './threadBoardData'
import {SceneInspector} from "./SceneInspector";
import {sceneCover} from "./sceneCover";
import { assetsOf } from "./assets";
import {parseSceneHeading,canonicalElementText,migrateLocationNames} from "./catalog";
import FileExport, { exportName, type ExportFile } from "./FileExport";
import {
  blocksOf, editorOrigin,
  getRows,
  orderedBlocks,
  moveScene,
  addScene, deleteScene,
  paragraphTypes,
  toggleDualDialogue,
} from "./model";
import { deviceFiles, loadDeviceFile, saveDeviceFile } from "./device";
import { sampleDoc, emptyDoc } from "./seed";
import {
  importFDX,
  exportFDX,
  importFountain,
  exportFountain,
} from "./formats";
import { api, b64, unb64, connectScript, createCloudCopy } from "./sync";
import { portableUpdate } from "./projectData";

import { Languages } from './Languages'
import { languageBlock, writingText, languageColor, languageOptions, originalLanguage } from './languageVersions'
import { Reports } from './Reports'
import { printLanguageScript } from './languagePrint'
import { ShootingCoverage } from './ShootingCoverage'
import { Languages as LanguageIcon, Mic, Sheet } from 'lucide-react'

type Pane = "write" | "outline" | "board" | "notes" | "production" | "title" | "review" | "documents" | "departments" | "mood" | "threads" | "languages" | "reports" | "coverage";
type Modal =
  | "scripts"
  | "new"
  | "share"
  | "history"
  | "pageSetup"
  | "styles"
  | "export"
  | "find"
  | "shortcuts"
  | "saveAs"
  | "rename"
  | null;
type Person = { email: string; name: string };
type Entry = { id: string; title: string; role: string; updatedAt: string };
type Conn = Awaited<ReturnType<typeof connectScript>>;
const tabs: { key: Pane; label: string; Icon: LucideIcon }[] = [
  { key: "write", label: "Script", Icon: FileText },
  { key: "outline", label: "Scene Cards", Icon: Rows3 },
  { key: "documents", label: "Resources", Icon: NotebookPen },

  { key: "mood", label: "Mood board", Icon: GalleryHorizontalEnd },
  { key: "review", label: "Review", Icon: ListChecks },
  { key: "production", label: "Departments", Icon: Clapperboard },
  { key: "departments", label: "Breakdown", Icon: Columns3 },
  { key: "languages", label: "Languages", Icon: LanguageIcon },
  { key: "reports", label: "Reports", Icon: Sheet },
  { key: "coverage", label: "Script coverage", Icon: Mic },
];
function ico(Icon: LucideIcon, size = 16) {
  return <Icon size={size} strokeWidth={1.65} aria-hidden />;
}
function IconButton({
  icon: Icon,
  label,
  onClick,
  disabled,
  selected,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  selected?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={selected}
      className={"ib " + (selected ? "chosen" : "")}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {ico(Icon)}
    </button>
  );
}
function initials(name: string) {
  return (
    name
      .trim()
      .split(/\s+|[.@]/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0])
      .join("")
      .toUpperCase() || "W"
  );
}
function workspaceTime(s: string) {
  return new Date(s).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
export default function Studio() {
  const enabled62=tabs.filter(t=>!parent.qStudio?.positionTabs||parent.qStudio.positionTabs.includes('writer/'+t.key))
  const allowed62=p=>enabled62.some(t=>t.key===p)
  function setPane(p){if(allowed62(p)||!parent.qStudio?.positionTabs)change62(p)}
  const [doc, setDoc] = useState<Y.Doc | null>(null),
    [, redraw] = useState(0),
    [pane, change62] = useState<Pane>(enabled62[0]?.key||"write"),
    [modal, setModal] = useState<Modal>(null);
  const [takeHost,setTakeHost]=useState<HTMLDivElement|null>(null)
  const [markingScript,markScript]=useState(false)
  const [scriptLanguage,setScriptLanguage]=useState<{language:string;view:'inline'|'side'|'replace'|'dual'}>({language:'',view:'replace'})
  const originalWriting=()=>markScript(false)
  const translatedWriting=!!doc&&!!scriptLanguage.language&&languageOptions(doc).some(l=>l.code===scriptLanguage.language&&l.code!==originalLanguage(doc))
  const [title, setTitle] = useState(process.env.KHP_AUTH ? parent.qStudio.title : "The Last Signal"),
    [role, setRole] = useState("owner"),
    [id, setId] = useState(""),
    [me, setMe] = useState<Person | null>(null);
  const [status, setStatus] = useState("Opening workspace"),
    [people, setPeople] = useState<
      { name: string; blockId?: string; clientId: string }[]
    >([]);
  const [newLocation, setNewLocation] = useState('Cloud'), [template, setTemplate] = useState('Screenplay');
  const [typewriter,setTypewriter] = useState(false), [spelling,setSpelling] = useState(true);
  useEffect(()=>{try{setTypewriter(localStorage.getItem("cutroom.typewriter")==="on");setSpelling(localStorage.getItem("cutroom.spelling")!=="off");}catch{}},[]);
  function changeWritingPreference(key:"typewriter"|"spelling", value:boolean) {
    if(key==="typewriter")setTypewriter(value);else setSpelling(value);
    try {localStorage.setItem("cutroom."+key,value?"on":"off");}catch{}
  }
  const [guessSpeaker, setGuessSpeaker] = useState(true);
  useEffect(() => {
    try { setGuessSpeaker(localStorage.getItem("cutroom.guessSpeaker") !== "off"); } catch {}
  }, []);
  function toggleSpeakerGuess() {
    const enabled = !guessSpeaker;
    setGuessSpeaker(enabled);
    try { localStorage.setItem("cutroom.guessSpeaker", enabled ? "on" : "off"); } catch {}
  }
  const tagTools=useTagTools(doc);
  const [popup,setPopup]=useState<(PassagePopup&{boardPane?:string})|null>(null), closePopup=useCallback(()=>setPopup(null),[]);
  const [feedbackMode,setFeedbackMode]=useState<FeedbackMode>('bubbles')
  const [feedbackSide,setFeedbackSide]=useState<Side>('right'),[imageSide,setImageSide]=useState<Side>('right')
  const [boardFocus,setBoardFocus]=useState<BoardFocus|null>(null);
  const [treatmentId,setTreatmentId]=useState('')
  useEffect(()=>{try{
    const m=localStorage.getItem('cutroom.feedback.mode')
    if(m==='threads'||m==='bubbles'||m==='hidden')setFeedbackMode(m)
    setFeedbackSide(localStorage.getItem('cutroom.feedback.side')==='left'?'left':'right')
    setImageSide(localStorage.getItem('cutroom.images.side')==='left'?'left':'right')
  }catch{}},[])
  const feedback=feedbackMode!=='hidden'
  function changeFeedbackMode(mode:FeedbackMode){
    setFeedbackMode(mode);setFeedbackRequest(null);setSelectedThread(null)
    try{localStorage.setItem('cutroom.feedback.mode',mode)}catch{}
  }
  function flipSide(which:'feedback'|'images'){
    const next=(which==='feedback'?feedbackSide:imageSide)==='right'?'left':'right'
    if(which==='feedback')setFeedbackSide(next);else setImageSide(next)
    try{localStorage.setItem('cutroom.'+which+'.side',next)}catch{}
  }
  const [boardFeedback,setBoardFeedback]=useState<{doc:Y.Doc,pane:string,request:FeedbackRequest}|null>(null);
  const [feedbackRequest,setFeedbackRequest]=useState<FeedbackRequest|null>(null),[selectedThread,setSelectedThread]=useState<string|null>(null);
  const [commentFilter,setCommentFilter]=useState<Filter>('Open');
  const lastHighlight=useRef<{doc:Y.Doc;popup:PassagePopup;boardPane?:string}|null>(null);
  const lastPassage=useRef<{doc:Y.Doc; selection:FeedbackSelection}|null>(null);
  const timelineDock=useTimelineDock()
  const [timeline,setTimeline]=useState(false),[noteRequest,setNoteRequest]=useState(0)
  const [doodle,setDoodle]=useState<{doc:Y.Doc;scene:string}|null>(null)
  function revealArtwork(){setReferenceMode('Full board');try{localStorage.setItem('cutroom.referenceMode','Full board')}catch{}}
  const [sheetVisit,visitSheet]=useState(0);
  const [productionTab,setProductionTab]=useState('Scene breakdown'),[productionScene,setProductionScene]=useState('');
  const [windows,setWindows]=useState<Record<Side,WindowState>>({left:{kind:'Navigator'},right:{kind:permitted62('Inspector')?'Inspector':'Navigator'}});
  const [widths,setWidths]=useState({left:218,right:285});
  const [boardDrop,setBoardDrop]=useState<{doc:Y.Doc;link:BoardLink;anchor:{x:number;y:number}}|null>(null);
  const [dockTab,setDockTab]=useState({left:'Scene breakdown',right:'Scene breakdown'});
  useEffect(()=>{try{
    const saved=JSON.parse(localStorage.getItem('cutroom.windows.v2')||'{}');
    setWidths({left:Math.max(145,Math.min(window.innerWidth-80,Number(saved.left)||218)),right:Math.max(145,Math.min(window.innerWidth-80,Number(saved.right)||285))});
    setWindows({left:{kind:windowKinds.includes(saved.leftKind)&&permitted62(saved.leftKind)?saved.leftKind:'Navigator'},right:{kind:permitted62('Inspector')?'Inspector':'Navigator'}});
    setLeft(saved.leftOpen??window.innerWidth>760);setRight(permitted62("Inspector")&&(saved.rightOpen??window.innerWidth>940));
  }catch{}},[]);
  type DockFrame={state:WindowState;open:boolean;otherOpen:boolean;activeScene:string;sheet:string;filter:string;scroll:number}
  const dockTrail=useRef<Record<Side,DockFrame[]>>({left:[],right:[]})
  const dockNavigation=useRef({left:0,right:0})
  function dockPane(side:Side){return document.querySelector<HTMLElement>('.workspace-dock.'+side)}
  function dockScroll(side:Side){
    const pane=dockPane(side)
    if(!pane)return null
    const elements=Array.from(pane.querySelectorAll<HTMLElement>('.dock-script .canvas,.dept-scroll,.td-scroll,.sheet-scroll,.inspector-inner,.asset-inspector,.tools-panel,.dock-content'))
    return elements.find(el=>el.scrollTop>0)||elements.find(el=>el.scrollHeight>el.clientHeight+1&&/auto|scroll/.test(getComputedStyle(el).overflowY))||elements[0]
  }
  function showWindow(side:Side,state:WindowState,remember=true){
    if(!permitted62(state.kind))return
    if(parent.qStudio.dockSide)parent.qStudio.closeDock()
    dockNavigation.current[side]++
    const previous=windows[side],open=side==='left'?left:right
    const sceneFor=(w:WindowState)=>w.scene||(w.kind==='Inspector'||w.kind==='Script'?selectedScene?.id:'')
    if(remember&&(!open||previous.kind!==state.kind||previous.listId!==state.listId||previous.threadId!==state.threadId||previous.asset!==state.asset||previous.imageId!==state.imageId||sceneFor(previous)!==sceneFor(state)||previous.fromAsset!==state.fromAsset)){
      const path=dockTrail.current[side]
      const frameState={...previous}
      if(previous.kind==='Script'){
        const preview=dockPane(side)?.querySelector('select[aria-label="Preview scene"]') as HTMLSelectElement|null
        if(preview?.value)frameState.scene=preview.value
      }
      path.push({state:frameState,activeScene:selectedScene?.id||'',sheet:dockTab[side],filter:productionScene,open,otherOpen:side==='left'?right:left,scroll:dockScroll(side)?.scrollTop||0})
      if(path.length>80)path.shift()
    }
    setWindows(prev=>({...prev,[side]:state.kind==='Script'?{
      ...state,scene:state.scene||selectedScene?.id,sceneRequest:(prev[side].sceneRequest||0)+1
    }:state}))
    if(side==='left'){setLeft(true);if(window.innerWidth<=760)setRight(false)}
    else{setRight(true);if(window.innerWidth<=760)setLeft(false)}
  }
  useEffect(()=>{
    function inspect(event:Event){
      const request=(event as CustomEvent<{doc:Y.Doc;imageId:string;sceneId?:string}>).detail
      if(!doc||request?.doc!==doc||!request.imageId)return
      event.preventDefault()
      const source=(event.target as Element)?.closest?.('.workspace-dock')
      const side=(source?source.classList.contains('right'):event.target===window&&windows.right.kind==='Mood board'&&pane!=='mood')?'left':'right'
      showWindow(side,{kind:'Images',imageId:request.imageId,scene:request.sceneId})
    }
    function boardScene(event:Event){
      const data=(event as CustomEvent<{doc:Y.Doc;id:string;script?:boolean}>).detail
      if(!doc||data?.doc!==doc||!data.id)return
      const side=(event.target as Element)?.closest?.('.workspace-dock.right')?'left':'right'
      setCurrent(data.id);showWindow(side,{kind:data.script?'Script':'Inspector',scene:data.id})
    }
    function boardList(e:Event){const d=(e as CustomEvent).detail;if(d?.doc===doc)showWindow('right',{kind:'Inspector',listId:d.id})}
    function beatTray(event:Event){if((event as CustomEvent).detail?.doc!==doc)return
      if((event.target as Element)?.closest?.('.workspace-dock.right')){setCenterBeat(true);setPane('mood')}
      showWindow('right',{kind:'Scene cards'})
    }
    window.addEventListener('cutroom-beat-tray',beatTray)
    window.addEventListener('cutroom-board-list',boardList)
    window.addEventListener('cutroom-board-scene',boardScene)
    window.addEventListener('cutroom-inspect-artwork',inspect)
    return ()=>{window.removeEventListener('cutroom-beat-tray',beatTray);window.removeEventListener('cutroom-board-list',boardList);window.removeEventListener('cutroom-inspect-artwork',inspect);window.removeEventListener('cutroom-board-scene',boardScene)}
  })
  function backInWindow(side:Side){
    const prev=dockTrail.current[side].pop();if(!prev)return
    setPopup(null)
    if(prev.state.kind==='Inspector'&&prev.activeScene)setCurrent(prev.activeScene)
    if(prev.state.kind==='Production'){setProductionScene(prev.filter);setDockTab(t=>({...t,[side]:prev.sheet}))}
    showWindow(side,prev.state,false)
    if(side==='left')setLeft(prev.open);else setRight(prev.open)
    if(window.innerWidth<=760){if(side==='left')setRight(prev.otherOpen);else setLeft(prev.otherOpen)}
    if(prev.open){
      const request=dockNavigation.current[side]
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        if(request!==dockNavigation.current[side])return
        const el=dockScroll(side);if(el)el.scrollTop=prev.scroll
      }))
    }
  }
  const locationEditRequest=useRef(0);
  function showAsset(side:Side,key:string,scene?:string,edit?:'locations'){setPopup(null);
    showWindow(side,{kind:'Asset details',asset:key,scene,locationEdit:edit==='locations'?++locationEditRequest.current:undefined});
  }
  useEffect(()=>{
   function inspect45(e){const v=e.detail;if(v.doc!==doc)return
    setLeft(true);if(v.key)showAsset('left',v.key,v.scene);else showWindow('left',{kind:'Navigator'})}
   const profile=(e:any)=>{showWindow('right',{kind:'Team'});requestAnimationFrame(()=>requestAnimationFrame(()=>window.dispatchEvent(new CustomEvent('crew45',{detail:e.detail}))))}
   window.addEventListener('profile45',profile);window.addEventListener('inspect45',inspect45);return()=>{window.removeEventListener('profile45',profile);window.removeEventListener('inspect45',inspect45)}
  },[doc,windows])
  const openAsset=(key:string,scene?:string,edit?:'locations')=>showAsset('right',key,scene,edit);
  const [marginActionsHost,setMarginActionsHost]=useState<HTMLDivElement|null>(null);
  const [referenceMode,setReferenceMode]=useState<ReferenceMode>('Hover only');
  useEffect(()=>{try{const m=localStorage.getItem('cutroom.referenceMode') as ReferenceMode;if(referenceModes.includes(m))setReferenceMode(m)}catch{}},[]);

  const [exportedFile, setExportedFile] = useState<ExportFile | null>(null);
  const [active, setActive] = useState(""),
    [zoom, setZoom] = useState(100),
    [left, setLeft] = useState(true),
    [right, setRight] = useState(true),
    [focus, setFocus] = useState(false);
  const [menu, setMenu] = useState(false),
    [toast, setToast] = useState(""),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false),
    [accountMenu, setAccountMenu] = useState(false);
  const [entries, setEntries] = useState<Entry[]>([]),
    [input, setInput] = useState(""),
    [shareRole, setShareRole] = useState("editor"),
    [shares, setShares] = useState<{ email: string; role: string }[]>([]);
  const [authState, setAuthState] = useState<
      "loading" | "guest" | "signed" | "failed"
    >("loading"),
    [mobileScenes, setMobileScenes] = useState(false);

  const [draggedScene, setDraggedScene] = useState("");
  const [dropLine, setDropLine] = useState<{ id: string; side: "before" | "after" } | null>(null);
  const sceneGesture = useRef<{ id: string; x: number; y: number; dragging: boolean } | null>(null);
  const suppressSceneClick = useRef(false);
  const [undoManager, setUndoManager] = useState<Y.UndoManager | null>(null);
  useEffect(() => {
    if (!doc) {setUndoManager(null);return;}
    const manager = new Y.UndoManager(doc,{trackedOrigins:new Set([editorOrigin,imageOrigin,null]), captureTimeout:650});
    const changed = () => redraw(v=>v+1);
    manager.on("stack-item-added",changed); manager.on("stack-item-popped",changed); manager.on("stack-cleared",changed);
    const separateImageEdit=(tx:Y.Transaction)=>{if(tx.origin===imageOrigin)manager.stopCapturing()};
    doc.on("beforeTransaction",separateImageEdit);doc.on("afterTransaction",separateImageEdit);
    setUndoManager(manager);
    return () => {doc.off("beforeTransaction",separateImageEdit);doc.off("afterTransaction",separateImageEdit);manager.destroy()};

  }, [doc]);
  const paper = useRef<PaperHandle>(null),
    importFile = useRef<HTMLInputElement>(null),
    connection = useRef<Conn | null>(null),
    generation = useRef(0),
    toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const centerCanvas=useRef<HTMLDivElement>(null)
  const [centerAppearance,setCenterAppearance]=useState<{doc:Y.Doc;scene:string;asset?:string}|null>(null)
  const centerRequest=useRef<typeof centerAppearance>(null)
  useLayoutEffect(()=>{
    if(pane!=='write'||!doc||!centerAppearance||doc!==centerAppearance.doc||centerRequest.current===centerAppearance)return
    const frame=requestAnimationFrame(()=>{
      if(!centerCanvas.current)return
      alignScreenplayBlock(centerCanvas.current,centerAppearance.scene)
      centerRequest.current=centerAppearance
    })
    return()=>cancelAnimationFrame(frame)
  },[pane,doc,centerAppearance])
  const dialogRef = useRef<HTMLElement | null>(null);
  const notify = useCallback((s: string) => {
    setToast(s);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 4200);
  }, []);
  const showModal = useCallback((v: Modal) => {
    if (process.env.KHP_AUTH && (v === "history" || v === "share" || (v === "rename" && parent.qStudio.mode !== "script"))) {
      setMenu(false);
      parent.qStudio.revisions();
      return;
    }
    setExportedFile(null);

    if (v === "new") { setTemplate("Screenplay"); setNewLocation("Cloud"); }
    setErr("");
    setInput("");
    setMenu(false);
    setModal(v);
  }, []);
  const replaceDoc = useCallback((v: Y.Doc) => {
    setDoodle(null);dockTrail.current={left:[],right:[]};dockNavigation.current.left++;dockNavigation.current.right++;setPopup(null);setTreatmentId('');setFeedbackRequest(null);setSelectedThread(null);setProductionScene("");setWindows(v=>({left:{kind:v.left.kind==='Asset details'?'Navigator':v.left.kind},right:{kind:v.right.kind==='Asset details'?'Inspector':v.right.kind}}));lastPassage.current=null;
    setDraggedScene("");
    setDropLine(null);
    setDoc(v);
    setActive(getRows(v)[0]?.id || "");
    originalWriting();setPane("write");
    setMobileScenes(false);
  }, []);
  const [localEntries, setLocalEntries] = useState<Entry[]>([]);
  const localDraft = id.startsWith("device-");
  const localSave = useRef<Promise<void>>(Promise.resolve());
  const openDevice = useCallback(async (key: string, initial?: Y.Doc) => {
    if (process.env.KHP_AUTH && initial === window.boardDoc) {
      setId(key); setTitle(parent.qStudio.title); setRole(parent.qStudio.view ? "viewer" : "owner");
      replaceDoc(initial); setModal(null); setStatus(parent.qStudio.status);
      return;
    }
    if(!initial&&parent.qStudio.openScript){
       if(key==="device-"+parent.qStudio.documentKey){setModal(null);return}
       await parent.qStudio.openScript(key);return
    }
    if(initial&&initial!==window.boardDoc){
      await copy71(String(initial.getMap("meta").get("title")||"New screenplay"),initial);return
    }
    const d = initial || await loadDeviceFile(key);
    const name = String(d.getMap("meta").get("title") || "Untitled screenplay");
    if (initial && initial!==window.boardDoc) await saveDeviceFile(key, Y.encodeStateAsUpdate(d), name);
    if(initial && initial===window.boardDoc){
      localSave.current=saveDeviceFile(key,Y.encodeStateAsUpdate(d),name).catch(()=>{
        if(window.boardDoc===d)setStatus('Local backup unavailable. Check KHP Portal save status.')
      })
    }
    generation.current++;
    await connection.current?.flush();
    connection.current?.close(); connection.current = null;
    setPeople([]); setReading(false); setId(key); setTitle(name); setRole("owner");
    replaceDoc(d); setModal(null); setStatus(initial===window.boardDoc?"Opened in KHP Portal":"Device copy saved");
    
  }, [replaceDoc]);
  useEffect(() => {
    if (process.env.KHP_AUTH || !doc || !localDraft) return;
    let active = true, serial = 0;
    const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("cutroom:" + id) : null;
    if (channel) channel.onmessage = e => {
      if (e.data instanceof Uint8Array) Y.applyUpdate(doc, e.data, "device-peer");
    };
    let queued: Uint8Array[] = [];
    const save = (bytes: Uint8Array, origin: unknown) => {
      const name = String(doc.getMap("meta").get("title") || "Untitled screenplay");
      setTitle(name);
      if (origin === "device-peer") return;
      queued.push(bytes);
      if (queued.length > 1) return;
      const request = ++serial;
      setStatus("Saving in this browser…");
      const pending = Promise.resolve().then(async () => {
        const batch = queued;
        queued = [];
        await saveDeviceFile(id, Y.encodeStateAsUpdate(doc), String(doc.getMap("meta").get("title") || name));
        if (channel && active) for (const update of batch) channel.postMessage(update);
      });
      localSave.current = pending;
      pending.then(() => {
        if (request === serial && active) setStatus("Device copy saved");
      }).catch(() => { if (active) setStatus("Could not save on this device · export a copy"); });
    };
    doc.on("update", save);
    return () => { active = false; doc.off("update", save); channel?.close(); };
  }, [doc, id, localDraft]);
  const openCloud = useCallback(
    async (key: string, person: Person) => {
      const run = ++generation.current;
      const old = connection.current;
      connection.current = null;
      old?.close();
      setPeople([]);
      setReading(false);
      setRole("viewer");
      setStatus("Opening screenplay");
      setErr("");
      try {
        const c = await connectScript(key, person, {
          status: (s) => {
            if (run === generation.current) setStatus(s);
          },
          people: (p) => {
            if (run === generation.current) setPeople(p);
          },
          info: (m) => {
            if (run === generation.current) {
              setRole(m.role);
              setTitle(m.title);
            }
          },
          denied: (s) => {
            if (run === generation.current) {
              setRole("viewer");
              setErr(s);
              setStatus("Access changed");
              connection.current = null;
              setDoc(null);
              setId("");
              showModal("scripts");
              setErr(s);
            }
          },
        });
        if (run !== generation.current) {
          c.close();
          return;
        }
        connection.current = c;
        replaceDoc(c.doc);
        setRole(c.role);
        setId(key);
        setTitle(c.title);
        setModal(null);
        window.history.replaceState(
          {},
          "",
          "?script=" + encodeURIComponent(key),
        );
        try {
          localStorage.setItem("cutroom.last." + person.email, key);
        } catch {
          /* Preferences are optional. */
        }
      } catch (e) {
        if (run !== generation.current) return;
        setRole("viewer");
        setId("");
        showModal("scripts");
        setStatus("Could not open");
        setErr((e as Error).message);
        return false;
      }
      return true;
    },
    [replaceDoc, showModal],
  );
  useEffect(()=>{
    setAuthState("guest")
    openDevice("device-"+parent.qStudio.documentKey,window.boardDoc)
    if (process.env.KHP_AUTH) {
      const sync = () => { setStatus(parent.qStudio.status); redraw(v => v + 1) };
      window.addEventListener("khp:document", sync);
      return () => window.removeEventListener("khp:document", sync);
    }
  },[])
  const [external,setExternal]=useState(parent.qStudio.dockSide||'')
  useEffect(()=>{
    const q=parent.qStudio
    q.dock=setExternal
    setExternal(q.dockSide||'')
    return ()=>{if(q.dock===setExternal)delete q.dock}
  },[])
  useEffect(()=>{if(doc&&id){
 const q=parent.qStudio
 if(q.sheet){setProductionTab(q.sheet);setPane('production')}
 if(q.board)setPane('mood')
 const module42=process.env.KHP_AUTH? (q.requestedPane||q.mode) : new URLSearchParams(parent.location.search).get('mode')
 if(['outline','departments'].includes(module42)&&allowed62(module42))setPane(module42)
 if(module42==='script'){tagTools.master(false);originalWriting();setPane('write');setLeft(false);setRight(false)}
 if(['word','sheets','slides'].includes(module42))setPane('documents')
 if(module42==='shotlist'||module42==='coverage'){setPane('coverage');showWindow('right',{kind:'Takes'})}
 if(module42==='picture breakdown'&&allowed62('production'))setPicture59(true)
 if(module42==='organizer'||module42==='studio inventory'){setProductionTab('Props');setPane('production')}
 const item=process.env.KHP_AUTH?doc.getMap<{key:string}>("productionSources").get(parent.qStudio.requestedItem)?.key:new URLSearchParams(parent.location.search).get('item')
 if(item&&visualInventory(doc).items.has(item))showAsset('right',item)
 return window.boardOpen(doc)}},[doc,id])
  useEffect(()=>{if(doc&&parent.qStudio.anchor){
    const anchor=parent.qStudio.anchor
    setActive(anchor)
    setTimeout(()=>{if(centerCanvas.current)alignScreenplayBlock(centerCanvas.current,anchor)},450)
  }},[doc])
  useEffect(() => {
    if (!doc) return;
    const update = () => redraw((v) => v + 1);
    doc.on("update", update);
    return () => {
      doc.off("update", update);
    };
  }, [doc]);
  useEffect(() => {
    if (doc && id && role !== "viewer") return watchLockedSceneNumbers(doc);
  }, [doc, id, role]);
  const scriptNumbers = doc ? sceneNumbers(doc) : new Map<string, string>();
  useEffect(()=>{
    if(!doc)return
    const rows=getRows(doc),index=rows.findIndex(r=>r.id===active)
    if(index>=0)parent.qStudio.currentScene=rows.slice(0,index+1).findLast(r=>r.type==="Scene Heading")?.id
  },[doc,active])
  const rows = doc ? getRows(doc) : [],
    scenes = rows.filter((r) => r.type === "Scene Heading"),
    activeIndex = rows.findIndex((r) => r.id === active),
    current = rows[activeIndex];
  const selectedScene =
      rows
        .slice(0, Math.max(0, activeIndex) + 1)
        .reverse()
        .find((r) => r.type === "Scene Heading") || scenes[0];
  const visibleAppearance=centerAppearance?.doc===doc&&centerAppearance?.scene===selectedScene?.id?centerAppearance:null
  const notes = doc?.getArray<Y.Map<any>>("notes").toArray().filter(isScriptNote) || [],
    openNotes = notes.filter((n) => !n.get("resolved")).length;
  const [picture59,setPicture59]=useState(false)
  const viewed = parent.qStudio?.view || role === "viewer" || !id,
    isSigned = authState === "signed",
    sceneCode = scriptNumbers.get(selectedScene?.id) || '';
  const tagger=tagTools.active&&!viewed?{categories:tagTools.selected,notify,finish:tagTools.finish}:undefined;
  const isTagging=!!tagger;
  useEffect(()=>{if(isTagging)setDoodle(null)},[isTagging]);
  useEffect(()=>{if(isTagging)setPopup(null)},[isTagging]);
  useAutomaticCheckpoints({doc,id,email:me?.email,readOnly:process.env.KHP_AUTH || viewed});
  useEffect(()=>{if(doc&&!viewed)migrateLocationNames(doc)},[doc,viewed]);
  const sceneLabel=(text:string)=>canonicalElementText('Scene Heading',text)||'Untitled scene';
  const fallbackId=rows[0]?.id || '';
  useEffect(()=>{if(active && activeIndex<0) setActive(fallbackId)},[active,activeIndex,fallbackId]);
  const [localName,setLocalName]=useState('Writer');
  useEffect(()=>{
    function readName(){try{setLocalName(localStorage.getItem('cutroom.feedbackName')?.trim()||'Writer')}catch{}}
    readName();window.addEventListener('cutroom-writer',readName);window.addEventListener('storage',readName);
    return ()=>{window.removeEventListener('cutroom-writer',readName);window.removeEventListener('storage',readName)};
  },[]);
  const authorName=parent.qStudio?.actor||me?.name||localName;
  const writer={id:(process.env.KHP_AUTH && parent.qStudio.actorId)||me?.email?.toLowerCase()||'local:'+authorName.toLowerCase(),name:authorName};
  useLayoutEffect(()=>{if(doc)return registerThreadActor(doc,writer,viewed,id||'sample')},[doc,writer.id,writer.name,viewed,id]);
  const revisionSettings=doc?writerSetting(doc,writer):null;
  const currentRevision=revisionSettings?.on?revisionSettings:undefined;
  useEffect(()=>{
    if(doc&&!viewed&&revisionSettings?.on&&!writers(doc).has(writer.id))setWriter(doc,writer,{on:true});
  },[doc,viewed,revisionSettings?.on,writer.id,writer.name]);
  const setCurrent = useCallback((bid: string) => {
    setActive(bid);
    connection.current?.setActive(bid);
  }, []);
  const focusedPaper=()=>paper.current;
  function selectedPassage():FeedbackSelection|null{
    if(!doc)return null
    const sel=window.getSelection()
    if(!sel?.anchorNode?.parentElement?.closest('.working-paper .sp-pages,.dept-board-writer .sp-pages'))return null
    const parts=selectedTargets(doc).map(part=>{const block=languageBlock(doc,part.blockId);return {...part,text:block?writingText(block,part.language):undefined}})
    return parts.length?{...parts[0],parts}:null
  }
  useEffect(()=>{
    if(!doc || viewed || isTagging)return
    let starting:Element|null=null, frame=0
    const capture=()=>{const passage=selectedPassage();if(passage){
      lastPassage.current={doc,selection:passage}
      if(window.getSelection()?.isCollapsed)lastHighlight.current=null
    }}
    const down=(e:PointerEvent)=>{starting=e.button===0&&!(e.target as Element)?.closest('[data-board-ui]')?(e.target as Element)?.closest('.working-paper .sp-pages,.dept-board-writer .sp-pages')||null:null}
    const offer=(host:Element,x?:number,y?:number)=>{
      const sel=window.getSelection()
      if(!sel?.rangeCount || sel.isCollapsed || !host.contains(sel.anchorNode) || !host.contains(sel.focusNode))return
      const r=sel.getRangeAt(0).getBoundingClientRect()
      const next=makePopup(doc,'selection',x??r.right,y??r.bottom)
      if(next?.ranges.length){
        const boardPane=host.closest<HTMLElement>('[data-department-pane]')?.dataset.departmentPane
        lastHighlight.current={doc,popup:next,boardPane};setPopup({...next,boardPane})
      }
    }
    const up=(e:PointerEvent)=>{const host=starting;starting=null;if(!host||e.button!==0)return
      cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>offer(host,e.clientX,e.clientY))}
    const keys=(e:KeyboardEvent)=>{
      const host=(e.target as Element)?.closest('.working-paper .sp-pages,.dept-board-writer .sp-pages');if(!host||(e.target as Element)?.closest('[data-board-ui]'))return
      if(e.type==='keydown' && (e.ctrlKey||e.metaKey)&&e.altKey&&e.key.toLowerCase()==='m'){e.preventDefault();routeFeedback({kind:'compose',anchor:captureFeedbackAnchor(doc,feedbackSelection())},host.closest<HTMLElement>('[data-department-pane]')?.dataset.departmentPane)}
      else if(e.type==='keyup' && (e.key==='Shift' || (e.altKey===false && (e.shiftKey && e.key.startsWith('Arrow') || (e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a')))){cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>offer(host))}
    }
    document.addEventListener('selectionchange',capture);document.addEventListener('pointerdown',down);document.addEventListener('pointerup',up);document.addEventListener('keydown',keys);document.addEventListener('keyup',keys)
    return ()=>{cancelAnimationFrame(frame);document.removeEventListener('selectionchange',capture);document.removeEventListener('pointerdown',down);document.removeEventListener('pointerup',up);document.removeEventListener('keydown',keys);document.removeEventListener('keyup',keys)}
  },[doc,viewed,pane,isTagging]);
  function feedbackSelection():FeedbackSelection|null{
    return selectedPassage() || (lastPassage.current?.doc===doc?lastPassage.current?.selection:null) || (active?{blockId:active}:null)
  }
  function openFeedback(request:FeedbackRequest|null=null){
    setPopup(null);setFocus(false);setPane('write');setFeedbackMode(mode=>mode==='hidden'?'bubbles':mode);setFeedbackRequest(request);
    if(request?.kind==='compose' || request?.kind==='thread' && !doc?.getArray<Y.Map<unknown>>('notes').toArray().find(n=>n.get('id')===request.id)?.get('resolved') && commentFilter==='Resolved')setCommentFilter('Open')
  }
  function routeFeedback(request:FeedbackRequest,boardPane?:string){
    if(doc&&boardPane){setPopup(null);setBoardFeedback({doc,pane:boardPane,request})}
    else openFeedback(request)
  }
  function closeFeedback(){setSelectedThread(null);setFeedbackRequest(null)}
  function stepComment(direction:number){
    if(!doc)return
    const list=feedbackThreads(doc).filter(t=>commentFilter==='All' || (commentFilter==='Resolved')===t.resolved)
    if(!list.length)return
    const i=list.findIndex(t=>t.id===selectedThread), at=i<0 ? (direction>0?0:list.length-1) : (i+direction+list.length)%list.length
    const t=list[at]
    setFeedbackRequest({kind:'thread',id:t.id})
    requestAnimationFrame(()=>{
      const pane=document.querySelector('.working-paper.primary-pane')
      const bubble=pane?.querySelector<HTMLElement>(`[data-note="${CSS.escape(t.id)}"]`)
      bubble?.scrollIntoView({block:'center',inline:'nearest'})
    })
  }
  function showHighlighter(boardPane?:string) {
    if(!doc||viewed||isTagging)return
    const selection=window.getSelection(),node=selection?.anchorNode
    const host=(node instanceof Element?node:node?.parentElement)?.closest<HTMLElement>('.sp-paper-host')
    const pane=host?.closest<HTMLElement>('[data-department-pane]')?.dataset.departmentPane
    const range=selection?.rangeCount&&host?.dataset.artDocument===doc.guid&&pane===boardPane?selection.getRangeAt(0):null
    const rect=range?.getBoundingClientRect()
    let next=range&&makePopup(doc,'highlight',rect?.left??140,(rect?.bottom??150)+6)
    const remembered=lastHighlight.current
    if(!next?.ranges.length&&remembered?.doc===doc&&remembered.boardPane===boardPane&&resolvePassages(doc,remembered.popup.ranges).length)
      next={...remembered.popup,mode:'highlight'}
    if(!next?.ranges.length){notify('Select a word or passage to highlight.');return}
    setPopup({...next,boardPane})
  }
  function tagPassage(category:string,separate=false){
    if(!doc||!popup||viewed)return;
    const match=resolvePassages(doc,popup.ranges)[0], anchor=popup.ranges[0], index=assetsOf(doc);
    const scene=match && index.byBlock.get(match.blockId);closePopup();
    if(!scene || !match || match.text.toString().slice(match.start,match.end)!==anchor.quote){notify('The passage changed. Right-click it again.');return}
    const message=applyDepartmentTags(doc,[match],[category],viewed,separate);if(message)notify(message);
  }
  const split=right?({'Scene cards':'cards',Script:'script','Other screenplay':'other'} as Record<string,string>)[windows.right.kind]||'none':'none';
  function changeSplit(value:string){
    if(value==='none'){setRight(false);return}
    showWindow('right',{kind:value==='cards'?'Scene cards':value==='other'?'Other screenplay':'Script',scene:selectedScene?.id});
    if(window.innerWidth<1150)setLeft(false);
  }
  function chooseScene(bid:string){
    setProductionScene(bid);
    if(bid)setActive(bid);
    setWindows(w=>({left:w.left.kind==='Script'?{...w.left,scene:bid}:w.left,right:w.right.kind==='Script'?{...w.right,scene:bid}:w.right}));
  }
  const sheetVisible=pane==='production'||(left&&windows.left.kind==='Production')||(right&&windows.right.kind==='Production');
  function changeSheetTab(name:string,side?:Side){
    if(name==='Scene breakdown')chooseScene('');
    if(side)setDockTab(value=>({...value,[side]:name}));else setProductionTab(name);
  }
  function navigateScene(bid:string){
    if(pane==='coverage'||pane==='languages'||(pane==='write'&&(markingScript))){setCurrent(bid);return}
    if(pane==='departments'){chooseScene(bid);const row=document.querySelector<HTMLElement>('.main-area [data-dept-scene="'+CSS.escape(bid)+'"]');if(row){const scroller=row.closest<HTMLElement>('.dept-scroll');if(scroller)scroller.scrollTop+=row.getBoundingClientRect().top-scroller.getBoundingClientRect().top-36}}
    else if(sheetVisible)chooseScene(bid);
    else jump(bid);
  }
  function openSceneInCenter(bid:string,asset?:string){
    if(!doc||!bid)return
    const scene=screenplayLayout(doc).sceneFor.get(bid)||bid
    if(!asset&&scene!==bid){jump(bid);return}
    originalWriting();setPane('write');setActive(scene);setMobileScenes(false)
    if(window.innerWidth<=760){setLeft(false);setRight(false)}
    setCenterAppearance({doc,scene,asset})
  }
  function jump(bid: string, start=0, end=start) {
    clearScreenplayAlignment(centerCanvas.current);setCenterAppearance(null)
    originalWriting();setPane("write");
    setActive(bid);
    setMobileScenes(false);
    setTimeout(() => focusedPaper()?.focusBlock(bid,start,end), 40);
  }
  useEffect(() => {
    if (!modal) return;
    function esc(e: KeyboardEvent) {
      if (e.key === "Escape") setModal(null);
    }
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [modal]);
  useEffect(() => {
    const el = dialogRef.current;
    if (!modal || !el) return;
    const last = document.activeElement as HTMLElement | null;
    const items = () =>
      Array.from(
        el.querySelectorAll<HTMLElement>(
          "button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled])",
        ),
      );
    if (!el.contains(document.activeElement)) items()[0]?.focus();
    const tab = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const a = items();
      if (!a.length) return;
      if (e.shiftKey && document.activeElement === a[0]) {
        e.preventDefault();
        a.at(-1)?.focus();
      } else if (!e.shiftKey && document.activeElement === a.at(-1)) {
        e.preventDefault();
        a[0].focus();
      }
    };
    el.addEventListener("keydown", tab);
    return () => {
      el.removeEventListener("keydown", tab);
      if (last?.isConnected) last.focus();
    };
  }, [modal]);
  useEffect(() => {
    if (!accountMenu) return;
    const f = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest(".account-menu"))
        setAccountMenu(false);
    };
    document.addEventListener("mousedown", f);
    return () => document.removeEventListener("mousedown", f);
  }, [accountMenu]);
  useEffect(() => {
    if (!menu) return;
    const f = (e: MouseEvent) => {
      if (!(e.target as HTMLElement)?.closest(".menu-anchor")) setMenu(false);
    };
    document.addEventListener("mousedown", f);
    return () => document.removeEventListener("mousedown", f);
  }, [menu]);
  const saveAs=useCallback(()=>{
    if(!doc)return
    showModal("saveAs")
    setNewLocation(localDraft||!me?"Device":"Cloud")
    setInput((title||"Untitled screenplay").slice(0,170)+" copy")
  },[doc,showModal,localDraft,me,title])
  const saveNow=useCallback(async()=>{
    setMenu(false)
    if(!doc)return
    if(!id){saveAs();return}
    try{
      if(process.env.KHP_AUTH){
        await parent.qStudio.flush();
      }else if(localDraft){
        await saveDeviceFile(id,Y.encodeStateAsUpdate(doc),String(doc.getMap("meta").get("title")||title))
        notify("Device copy saved")
      }else if(connection.current){
        await connection.current.flush()
        notify("Changes saved")
      }
    }catch(e){notify(e instanceof Error?e.message:"Could not save the screenplay.")}
  },[doc,id,localDraft,saveAs,notify,title])
  useEffect(() => {
    function hot(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        showModal("find");
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if(e.shiftKey)saveAs()
        else void saveNow()
      }
      if (e.key === "Escape") {
        setFocus(false);
        setMobileScenes(false);
        setMenu(false);
      }
    }
    window.addEventListener("keydown", hot);
    return () => window.removeEventListener("keydown", hot);
  }, [saveNow, saveAs, showModal]);
  useEffect(() => {
    if (modal === "scripts") void deviceFiles().then(setLocalEntries).catch(() => setLocalEntries([]));
    if (!modal || !isSigned || (localDraft && modal !== "scripts")) return;
    let live = true;
    const action =
      modal === "scripts"
        ? "list"
        : modal === "share" && role === "owner"
          ? "shares"
          : "";
    if (!action) return;
    if (action === "shares") setShares([]);
    api(action, id ? { id } : {})
      .then((d) => {
        if (!live) return;
        if (action === "list") setEntries(d.docs);
        if (action === "shares") setShares(d.shares);
      })
      .catch((e) => live && setErr(e.message));
    return () => {
      live = false;
    };
  }, [modal, id, role, isSigned, localDraft]);
  async function act(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      await fn();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function makeCloud(title: string, v: Y.Doc) {
    if (!me) { await openDevice("device-" + crypto.randomUUID(), v); return; }
    await connection.current?.flush();
    const created = await createCloudCopy(title, v, me.email);
    await openCloud(created.id, me);
  }
  const chooser71=useRef<HTMLDialogElement>(null)
  function copy71(t:string,source:Y.Doc){
    if(process.env.KHP_AUTH && parent.qStudio.importScreenplay)return parent.qStudio.importScreenplay(t,source);
    const d=new Y.Doc()
    Y.applyUpdate(d,Y.encodeStateAsUpdate(source))
    d.getMap('meta').set('title',t)
    return parent.qStudio.copyStudio71(t,'writer',{update:b64(Y.encodeStateAsUpdate(d)),rows:getRows(d)})
  }
  async function onImport(f: File) {
    if (!f) return;
    await act(async () => {
      if (/\.cutroom$/i.test(f.name)) {
        if (f.size > 256 * 1024 * 1024) throw Error("Choose a Cutroom project up to 256 MB.");
      } else if (f.size > 12e6) throw Error("Choose a screenplay smaller than 12 MB.");
      const s = /\.pdf$/i.test(f.name)?await (await import('./pdfTranslation')).pdfTranslationText(f,true):
        /\.docx$/i.test(f.name)?(await (await import('./documentImport')).readWordSections(f)).map(r=>{
          const t=r.text.trim()
          if(!t)return ''
          if(/character/i.test(r.style)||r.left>2200&&r.right<1000&&t.length<60&&!t.startsWith('('))return '\n@'+t
          if(/dialog|parenthet/i.test(r.style)||r.right>=1200||r.left>=850||t.startsWith('('))return t
          if(/scene heading/i.test(r.style))return '\n.'+t
          return '\n'+t
        }).join('\n'):await f.text();
      let d: Y.Doc;
      if (/\.cutroom$/i.test(f.name)) {
        try {
          const stored = JSON.parse(s);
          if (stored.format !== "cutroom-project" || stored.version !== 1 || typeof stored.update !== "string") throw Error();
          d = new Y.Doc(); Y.applyUpdate(d, unb64(stored.update));
          if (!orderedBlocks(d).every(b=>typeof b.get("id")==="string" && typeof b.get("type")==="string" && b.get("text") instanceof Y.Text)) throw Error();
        } catch { throw Error("This file is not a readable Cutroom project."); }
      } else d = /\.fdx$/i.test(f.name) || s.trimStart().startsWith("<") ? importFDX(s) : importFountain(s);
      if (!getRows(d).length)
        throw Error("The file has no screenplay paragraphs.");
      const t = String(
        d.getMap("meta").get("title") ||
          f.name.replace(/\.[^.]+$/, "").replaceAll("_", " "),
      );
      if (!d.getMap("meta").get("title")) d.getMap("meta").set("title", t);
      await copy71(t,d);
      notify("Screenplay imported");
    });
  }
  const signHref = "/#/Projects/"+encodeURIComponent(parent.qStudio.scope.slice(2))+"/Creative";
  function clearSceneDrag() {
    sceneGesture.current = null;
    setDraggedScene("");
    setDropLine(null);
  }
  function sceneDropAt(event: React.PointerEvent<HTMLDivElement>) {
    const list = event.currentTarget.parentElement?.parentElement;
    if (!list) return null;
    const bounds = list.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom)
      return null;
    if (event.type === "pointermove") {
      if (event.clientY < bounds.top + 24) list.scrollTop -= 16;
      if (event.clientY > bounds.bottom - 24) list.scrollTop += 16;
    }
    const rows = Array.from(list.querySelectorAll<HTMLElement>("[data-scene-id]"));
    const target = rows.find(row => row.getBoundingClientRect().bottom > event.clientY) ?? rows.at(-1);
    if (!target) return null;
    const rect = target.getBoundingClientRect();
    const side = event.clientY < rect.top + rect.height / 2 ? "before" : "after";
    return { id: target.dataset.sceneId!, side } as const;
  }
  function changeSceneOrder(source: string, target: string, side: "before" | "after") {
    if (!doc || viewed || !moveScene(doc, source, target, side)) return;
    setCurrent(source);
    notify("Scene moved");
  }
  function insertSceneAt(anchor: string, side: "before" | "after") {
    if (!doc || viewed) return;
    undoManager?.stopCapturing()
    const added=addScene(doc,anchor,side)
    undoManager?.stopCapturing()
    if(pane==='departments'||pane==='production'){chooseScene(added)}else jump(added)
  }
  function removeNavigatorScene(sid:string){
    if(!doc||viewed)return
    undoManager?.stopCapturing()
    const next=deleteScene(doc,sid)
    undoManager?.stopCapturing()
    if(next===null)return
    if(selectedScene?.id===sid)setCurrent(next)
    if(productionScene===sid)setProductionScene('')
    setWindows(prev=>{
      function fix(w:WindowState){return w.scene===sid?{...w,scene:next??undefined,sceneRequest:(w.sceneRequest||0)+1}:w}
      return {left:fix(prev.left),right:fix(prev.right)}
    })
    notify('Scene deleted · Undo to restore')
  }
  function newScene() {
    if (!doc || viewed) return;
    insertSceneAt(active, "after");
  }
  function openTab(p: Pane) {
    if(!allowed62(p))return
    setDoodle(null);
    if(p==="notes"){openFeedback();return}
    if(p==='mood'&&pane!=='mood'&&window.innerWidth>760)showWindow('right',{kind:'Inspector',scene:selectedScene?.id})
    if(p==="coverage")showWindow("right",{kind:"Takes"})
    setPane(p);
    setMenu(false);
    setMobileScenes(false);
  }
  function exportFile(fmt: string) {
    if (!doc) return;
    if (fmt === "pdf") {
      setModal(null);
      if(translatedWriting){void printLanguageScript(doc,{...scriptLanguage,view:pane==='write'?'replace':scriptLanguage.view},title).catch(e=>notify(e instanceof Error?e.message:'Could not prepare the PDF'));return}
      originalWriting();setPane("write");
      setTimeout(() => window.print(), 250);
      return;
    }
    try {
      setExportedFile({ name: exportName(title, fmt), content: fmt === "cutroom" ? JSON.stringify({format:"cutroom-project",version:1,update:b64(portableUpdate(doc))}) : fmt === "fdx" ? exportFDX(doc, title) : exportFountain(doc, title) });
      setErr("");
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  const words = rows.reduce(
    (n, r) => n + (r.text.trim() ? r.text.trim().split(/\s+/).length : 0),
    0,
  );
  const menuLinks: [string, LucideIcon, () => void][] = [
    ["KHP Portal projects", FolderOpen, parent.qStudio.home],
    ["New screenplay", FilePlus2, () => showModal("new")],
    ["Save", Save, () => void saveNow()],
    ["Save as…", Copy, saveAs],
    ["Duplicate", Copy, ()=>{if(doc)void act(()=>copy71((title||'Untitled')+' copy',doc))}],
    [
      "Import screenplay",
      Upload,
      () => {
        setMenu(false);
        chooser71.current?.showModal();
      },
    ],
    [
      "Rename screenplay",
      SquarePen,
      () => {
        showModal("rename");
        setInput(title);
      },
    ],
    ["Format assistant", ListChecks, () => openTab("review")],
    ["Page setup", Settings2, () => {setPane("write");showModal("pageSetup");}],
    ["Resources", NotebookPen, () => openTab("documents")],
    ["Title page", BookOpen, () => openTab("title")],
    [
      "Dual dialogue",
      Users,
      () => {
        setMenu(false);
        if (doc && !viewed) {
          const ok = toggleDualDialogue(doc, active);
          notify(
            ok
              ? "Dual dialogue updated"
              : "Select one of two consecutive speeches first",
          );
        }
      },
    ],
    [
      "Table read",
      Headphones,
      () => {
        setMenu(false);
        setReading(true);
      },
    ],
    ["Version history", History, () => showModal("history")],
    ["Export screenplay", Download, () => showModal("export")],
    ["Keyboard shortcuts", Keyboard, () => showModal("shortcuts")],
  ];
  const [centerBeat,setCenterBeat]=useState(false)
  const navigatorBody=<>
          {sheetVisible&&<button className={'dock-master '+(!productionScene?'selected':'')} onClick={()=>chooseScene('')}>All scenes</button>}
          <div className="scene-nav-head">
            <label className="scene-jump-field" title="Jump to a scene">
              <span className="scene-current-count"><strong>{sceneCode||Math.max(0,scenes.findIndex(s=>s.id===selectedScene?.id)+1)}</strong><small> – {scenes.length}</small></span>
              <ChevronDown size={13}/>
              <select aria-label="Navigator scene" value={selectedScene?.id||''} disabled={!scenes.length} onChange={e=>navigateScene(e.target.value)}>
                {scenes.map((s,i)=><option key={s.id} value={s.id}>{scriptNumbers.get(s.id)||i+1} · {sceneLabel(s.text)}</option>)}
              </select>
            </label>
            {!viewed&&<IconButton icon={Plus} label="Add scene" onClick={newScene}/>}
          </div>
          <div className="scene-list">
            {scenes.map((s,i)=>(
                <div key={s.id} className="scene-item">
                  <div
                    className={"scene-target" + (draggedScene === s.id ? " dragging" : "") + (dropLine?.id === s.id ? " drop-" + dropLine.side : "")}
                    data-scene-id={s.id}
                    data-can-move={!viewed}
                    onPointerDown={e => {
                      if (viewed || !e.isPrimary || e.button !== 0 || (e.target as HTMLElement).closest(".nav-scene-action")) return;
                      // The scene number is the touch drag target so the title remains scrollable.
                      if (e.pointerType === "touch" && !(e.target as Element).closest(".seq")) return;
                      suppressSceneClick.current = false;
                      sceneGesture.current = { id: s.id, x: e.clientX, y: e.clientY, dragging: false };
                    }}
                    onPointerMove={e => {
                      const gesture = sceneGesture.current;
                      if (!gesture || viewed || !e.isPrimary || !e.buttons) return;
                      if (!gesture.dragging) {
                        if (Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) < 5) return;
                        gesture.dragging = true;
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setDraggedScene(gesture.id);
                                          }
                      setDropLine(sceneDropAt(e));
                    }}
                    onPointerUp={e => {
                      const gesture = sceneGesture.current;
                      if (!gesture || !e.isPrimary) return;
                      if (gesture.dragging) {
                        suppressSceneClick.current = true;
                        const drop = sceneDropAt(e);
                        if (drop) changeSceneOrder(gesture.id, drop.id, drop.side);
                      }
                      clearSceneDrag();
                    }}
                    onPointerCancel={clearSceneDrag}
                    onClickCapture={e => {
                      if (suppressSceneClick.current) {
                        suppressSceneClick.current = false;
                        e.preventDefault();
                        e.stopPropagation();
                      }
                    }}
                  >
                    <button
                      className={
                        "scene-row " + ((sheetVisible?productionScene:selectedScene?.id) === s.id ? "active" : "")
                      }
                      onKeyDown={e=>{const delta=e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0,other=scenes[i+delta];if(!viewed&&e.altKey&&delta&&other){e.preventDefault();changeSceneOrder(s.id,other.id,delta<0?'before':'after')}}} style={doc&&sceneColor(doc,s.id)?{boxShadow:'inset 5px 0 '+sceneColor(doc,s.id),background:'color-mix(in srgb,'+sceneColor(doc,s.id)+' 28%,transparent)'}:undefined} title={sceneLabel(s.text)} onClick={()=>navigateScene(s.id)} onDoubleClick={()=>jump(s.id)}
                    >
                      <span className="seq">
                        {scriptNumbers.get(s.id) || ""}
                      </span>
                      <span className="nav-scene-name"><strong>{(doc&&sceneDisplayName(doc,s.id))||parseSceneHeading(s.text).location.toLocaleUpperCase()||'Untitled location'}</strong></span>
                      {doc&&sceneColor(doc,s.id)&&<i className="scene-chip-color" aria-hidden style={{backgroundColor:sceneColor(doc,s.id)}}/>}
                    </button>
                    {!viewed&&<div className="nav-scene-tools">
                      <button type="button" className="nav-scene-action" aria-label={'Delete scene '+(i+1)} title="Delete scene" onClick={()=>removeNavigatorScene(s.id)}><Trash2 size={14}/></button>
                    </div>}
                  </div>
                </div>
              ))}
            {!scenes.length && (
              <p className="empty-mini">
                Scene headings appear here as you write.
              </p>
            )}
          </div>
          <div className="nav-bottom">
            <button onClick={() => showModal("history")}>
              {ico(History, 17)}Version history
            </button>
            <button onClick={() => showModal("scripts")}>
              {ico(FolderOpen, 17)}My screenplays
            </button>
          </div>
  </>;
  function openDiscussionBesideSource(eventId:string){
    const source=document.activeElement?.closest('.workspace-dock')
    const side=source?.classList.contains('right')?'left':'right'
    setFocus(false)
    showWindow(side,{kind:'Threads',threadId:eventId})
  }
  if(process.env.KHP_AUTH)parent.qStudio.jumpItem=(key:string,action:string)=>{
    const item=doc&&visualInventory(doc).items.get(key)
    if(!item)return
    if(action==='SceneFlow'){
      const linked=Array.from(item.scenes).flatMap(scene=>parent.qStudio.shotsFor(scene))[0]
      if(linked)window.open(linked.href,'_blank','noopener')
      else parent.qStudio.switchFlow('cut')
      return
    }
    parent.qStudio.itemRequest={key,action,serial:++locationEditRequest.current}
    showAsset('right',key)
    window.dispatchEvent(new Event('khp:item'))
  }
  parent.qStudio.inspectScene=(bid:string)=>{
    const kind=localStorage.scenePreview||'Inspector'
    setCurrent(bid);setPopup(null)
    showWindow('right',{kind:['Inspector','Script','SceneFlow','Storyboard'].includes(kind)?kind as WindowKind:'Inspector',scene:bid})
  }
  function inspectScene(bid:string){setCurrent(bid);setPopup(null);showWindow('right',{kind:'Inspector',scene:bid})}
  function openCardScene(id:string,source?:Side){
    const sides:Side[]=source?[source==='left'?'right':'left']:['right','left']
    const inspector=sides.find(side=>!focus&&(side==='left'?left:right)&&['Inspector','Asset details'].includes(windows[side].kind))
    if(inspector){setCurrent(id);setPopup(null);showWindow(inspector,{kind:'Inspector',scene:id});return}
    openSceneInCenter(id)
  }
  function previewBreakdownScene(id:string,fromAsset?:string,source?:Side){
    inspectScene(id)
  }
  function departments(side?:Side){
    if(!doc)return null
    const boardPane=side||'center',feedbackHere=boardFeedback?.doc===doc&&boardFeedback.pane===boardPane
    const feedbackPanel=feedbackHere?<aside className="dept-feedback-panel" aria-label="Department script feedback"><header>Feedback<button type="button" aria-label="Close feedback" onClick={()=>setBoardFeedback(null)}><X size={15}/></button></header>
      <PageComments single doc={doc} me={me} readOnly={viewed} mode="threads" filter="All" request={boardFeedback.request}
        onClose={()=>setBoardFeedback(null)} onOpen={req=>routeFeedback(req,boardPane)}/></aside>:null
    return <DepartmentsView writing={{pane:boardPane,activeId:active,onActive:setCurrent,spelling,undoManager,guessSpeaker,tagger,revision:currentRevision,people:people.filter(p=>p.clientId!==connection.current?.clientId),
      tools:<><TagTools doc={doc} tools={tagTools} readOnly={viewed} hasScene={!!selectedScene}/>{!viewed&&<RevisionSwitch doc={doc} readOnly={viewed}/>}</>,
      feedback:feedbackPanel,onFeedback:req=>routeFeedback(req,boardPane),onCompose:()=>routeFeedback({kind:'compose',anchor:captureFeedbackAnchor(doc,feedbackSelection())},boardPane),
      onHighlight:()=>showHighlighter(boardPane),onMenu:next=>setPopup({...next,boardPane})}} showTags={tagTools.showTags} key={id||'sample'} doc={doc} project={id||'sample'} readOnly={viewed} activeScene={selectedScene?.id} onSceneInfo={bid=>{if(side==='right'){setCurrent(bid);showWindow('left',{kind:'Inspector',scene:bid})}else inspectScene(bid)}} openScript={bid=>side?showWindow(side==='right'?'left':'right',{kind:'Script',scene:bid}):jump(bid)}/>
  }
  function threads(side?:Side){
    if(!doc)return null
    const target=side==='right'?'left':'right'
    const threadId=side?windows[side].threadId:undefined
    const docked=side&&threadId?{
      id:threadId,side,collapse:()=>side==='left'?setLeft(false):setRight(false),
      back:()=>dockTrail.current[side].length?backInWindow(side):showWindow(side,{kind:'Threads'},false)
    }:undefined
    return <ThreadBoard key={id||'sample'} doc={doc} docked={docked} onDock={(where,threadId)=>showWindow(where,{kind:'Threads',threadId})} me={writer} readOnly={viewed} focus={side?undefined:boardFocus}
      onItem={key=>showAsset(target,key)} onScene={scene=>{setCurrent(scene);showWindow(target,{kind:'Inspector',scene})}}
      onPassage={block=>showWindow(target,{kind:'Script',scene:block})}/>
  }
  const previousView=(side:Side)=>dockTrail.current[side].length?()=>backInWindow(side):undefined;
  const inspectorBody=(side:Side)=>doc&&selectedScene?<SceneInspector key={selectedScene.id} back={previousView(side)} close={()=>side==='right'?setRight(false):setLeft(false)} doc={doc} scene={selectedScene.id} heading={selectedScene.text} number={sceneCode} author={writer.name} readOnly={viewed} jump={jump}
    openSheet={()=>{chooseScene(selectedScene.id);setProductionTab('Scene breakdown');visitSheet(n=>n+1);openTab('production')}}
    manage={category=>{chooseScene(selectedScene.id);setProductionTab(category);visitSheet(n=>n+1);openTab('production')}}/>:<p className="dock-empty">Select a scene to inspect it.</p>;
  function resize(side:Side,n:number){setWidths(v=>({...v,[side]:Math.max(145,Math.min(innerWidth-90,Math.round(n)))}))}
  const layoutLoaded=useRef(false);
  useEffect(()=>{if(!layoutLoaded.current){layoutLoaded.current=true;return}try{
    localStorage.setItem('cutroom.windows.v2',JSON.stringify({...widths,leftKind:windows.left.kind,rightKind:windows.right.kind,leftOpen:left,rightOpen:right}))
  }catch{}},[widths,windows.left.kind,windows.right.kind,left,right]);
  function toggleWindow(side:Side){if(external){showWindow(side,windows[side],false);return}const opened=side==='left'?left:right;if(opened){if(side==='left')setLeft(false);else setRight(false)}else showWindow(side,windows[side],false)}
  if(process.env.KHP_AUTH)parent.qStudio.inspectScene=inspectScene
  parent.qStudio.team46=()=>showWindow('right',{kind:'Team'})
  parent.qStudio.planDocks=()=>{showWindow('left',{kind:'Tasks'});showWindow('right',{kind:'Team'})}
  function renderWindow(side:Side){
    if(external||!(side==='left'?left:right)||focus||!permitted62(windows[side].kind))return null;
    const w=windows[side],other=side==='left'?'right':'left';
    const currentScene=(pane==='write'?selectedScene?.id:productionScene||selectedScene?.id)||'';
    const sideJump=(id:string,fromAsset?:string)=>previewBreakdownScene(id,fromAsset,side);
    return <aside key={side} className={'workspace-dock '+side+' '+(w.kind==='Inspector'?'inspector-surface':'')} aria-label={(side==='left'?'Left':'Right')+' window · '+windowLabel(w.kind)}>
      <div className="dock-content"><OpenAsset.Provider value={(k,sc,edit)=>showAsset((w.kind==='Production'||w.kind==='Departments'||w.kind==='Scene cards'||w.kind==='Mood board')?other:side,k,sc,edit)}>
      {w.kind==='Team'&&doc?<BoardTeam doc={doc} readOnly={viewed}/>:w.kind==='Tasks'?<PlanningTasks/>:w.kind==='Navigator'?navigatorBody:w.kind==='Threads'?threads(side):w.kind==='Inspector'?(w.listId&&doc?<BoardListInspector doc={doc} id={w.listId} readOnly={viewed}/>:inspectorBody(side)):w.kind==='Departments'?departments(side):doc&&(
       w.kind==='Takes'?<div className="take-panel-host" ref={side==='right'?setTakeHost:undefined}>{(pane!=='coverage'&&!markingScript||side==='left')&&<ShootingTakesLog readOnly={viewed} doc={doc}/>}</div>:w.kind==='Translation'?<Languages key={doc.guid} value={scriptLanguage} onChange={setScriptLanguage} doc={doc} readOnly={viewed} activeId={active} onActive={setCurrent} revision={currentRevision}/>:
       w.kind==='Images'?w.imageId?<ArtworkInspector key={w.imageId} doc={doc} imageId={w.imageId} sceneId={w.scene} readOnly={viewed} back={previousView(side)}/>:<ImageWindow doc={doc} scene={currentScene} cover={sceneCover(doc,currentScene)} author={writer.name} readOnly={viewed}/>:
       (w.kind==='SceneFlow'||w.kind==='Storyboard')?((w.scene||currentScene)?<SceneMini key={w.kind+(w.scene||currentScene)} doc={doc} scene={w.scene||currentScene} asset={{key:''}} openCenter={openSceneInCenter} initial={w.kind}/>:<p>Choose a scene</p>):
       w.kind==='Asset details'?(w.asset?<VisualDetails key={w.asset} side={side} back={previousView(side)} doc={doc} target={{key:w.asset,scene:w.scene,locationEdit:w.locationEdit}} readOnly={viewed} openScene={(scene,asset)=>showWindow(other,{kind:'Script',scene,fromAsset:asset||w.asset})} close={()=>side==='left'?setLeft(false):setRight(false)} onRetarget={(key,mode?:'replace')=>showWindow(side,{kind:'Asset details',asset:key,scene:w.scene},mode!=='replace')} jump={openSceneInCenter}/>:<p className="dock-empty">Choose an item from a department sheet or gallery.</p>):
       w.kind==='Script'?<DockScript side={side} doc={doc} showTags={tagTools.showTags} tagger={tagger} spelling={spelling} onSceneInfo={inspectScene} onPassageMenu={setPopup} onOpenAsset={openAsset} fromAsset={w.fromAsset} scene={w.scene} sceneRequest={w.sceneRequest}  reading={pane!=='write'} readOnly={viewed} promote={openSceneInCenter} undo={undoManager} revision={currentRevision}/>:
       w.kind==='Other screenplay'?<OtherScript currentId={id} me={me}/>:
       w.kind==='Mood board'?<ProjectMoodBoard key={id||'sample'} doc={doc} readOnly={viewed} undoManager={undoManager} activeScene={currentScene} inspectScene={bid=>{setCurrent(bid);showWindow(other,{kind:'Inspector',scene:bid})}} openScript={bid=>showWindow(other,{kind:'Script',scene:bid})}/>:
       w.kind==='Scene cards'?<div className="dock-pad"><SceneCards continuous onOpenDocuments={documentId=>showWindow(other,{kind:'Documents',documentId})} doc={doc} activeId={active} undoManager={undoManager} readOnly={viewed} onJump={bid=>openSceneInCenter(bid)}/></div>:
       <ToolsPanel sheetWindow={{scene:productionScene,choose:chooseScene,preview:sideJump}} doc={doc} pane={w.kind==='Beat board'?'board':w.kind==='Review'?'review':w.kind==='Documents'?'documents':'production'} activeId={active} me={me||{name:writer.name,email:''}} readOnly={viewed} undoManager={undoManager} initialTreatmentId={w.documentId} onDocumentChange={documentId=>setWindows(prev=>prev[side].kind==='Documents'?{...prev,[side]:{...prev[side],documentId}}:prev)}
        onTreatmentCards={treatment=>{setTreatmentId(treatment);openTab('outline')}} productionTab={dockTab[side]} onProductionTab={name=>changeSheetTab(name,side)} onJump={sideJump} onClose={()=>jump(currentScene)}/>)}
      </OpenAsset.Provider></div>
      {dockTrail.current[side].length>0&&<InspectorReturn back={()=>backInWindow(side)} label={'Back at '+side+' panel edge'} className={'dock-edge-back '+side}/>}
      <WindowDivider side={side} width={widths[side]} resize={n=>resize(side,n)}/></aside>
  }
  const timelineContent=doc&&timeline?(<SceneTimeline undoManager={undoManager} dock={timelineDock} onInspect={inspectScene} doc={doc} active={selectedScene?.id} readOnly={viewed} close={()=>setTimeline(false)} move={changeSceneOrder}
            select={bid=>{if(pane==='departments'||pane==='production')navigateScene(bid);else if(pane==='outline')chooseScene(bid);else jump(bid)}}
            add={bid=>{if(!viewed){const added=addScene(doc,bid,'after');if(pane==='write')jump(added);else{chooseScene(added);inspectScene(added)}}}}/>):null
  return (
    <WriterContext.Provider value={writer}><ImageViewerScope.Provider value={{doc,readOnly:viewed,scene:selectedScene?.id}}><MessageNavigation.Provider value={{onConversation:(threadId,messageId)=>{if(doc){const rows=boardActivity(doc,writer).filter(row=>row.threadId===threadId),event=rows.find(row=>!row.taskId&&row.messageId===messageId)||rows.find(row=>!row.taskId)||rows[0];if(event)openDiscussionBesideSource(event.id)}},onThread:openDiscussionBesideSource,onItem:openAsset,onPassage:block=>showWindow('right',{kind:'Script',scene:block}),onTag:tag=>{if(doc){setBoardFocus(prev=>({doc,id:'',tag,serial:(prev?.serial||0)+1}));openTab('threads')}}}}><OpenAsset.Provider value={openAsset}><div
      className={
        "studio " +
        (focus ? "focus " : "") +
        (left&&!external ? "" : "no-left ") +
        (right&&!external ? "" : "no-right ") +
        "docked"
      }
    >
       {doc&&!picture59&&allowed62('production')&&new URLSearchParams(parent.location.search).get('mode')==='studio inventory'&&<button style={{position:'fixed',right:24,bottom:30,zIndex:101,background:'#185a4a',color:'white',padding:10,borderRadius:9}} onClick={()=>setPicture59(true)}>＋ Picture breakdown</button>}
      {picture59&&doc&&<Picture59 doc={doc} readOnly={viewed} close={()=>setPicture59(false)}/>}
      <dialog ref={chooser71} style={{border:'1px solid #d0dad4',borderRadius:14,padding:20,width:330,color:'#26483c'}} onClick={e=>{if(e.target===e.currentTarget)chooser71.current.close()}}>
        <div style={{display:'grid',gap:7}}><strong>Import screenplay</strong><small>Adds a screenplay to this project</small>
        {Object.entries({'.cutroom':'Cutroom project','.fdx':'Final Draft','.pdf':'PDF with selectable text','.docx':'Word document','.fountain,.txt':'Fountain or plain text'}).map(([ext,name])=><button className="line-btn" key={ext} onClick={()=>{chooser71.current.close();importFile.current.accept=ext;importFile.current.click()}}>{name} · {ext}</button>)}
        <button onClick={()=>chooser71.current.close()}>Cancel</button></div>
      </dialog>
      <input
        ref={importFile}
        type="file"
        accept=".fdx,.fountain,.txt,.cutroom"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void onImport(f);
          e.target.value = "";
        }}
      />

      <div className="window-controls"><WindowControl side="left" back={dockTrail.current.left.length?()=>backInWindow('left'):undefined} open={left&&!external} kind={windows.left.kind} toggle={()=>toggleWindow('left')} choose={kind=>showWindow('left',{kind})}/>      <header className="topbar">
        <div className="brand">
          <span className="brand-icon">{ico(Clapperboard, 24)}</span>
          <span>Cutroom</span>
        </div>
        <div className="top-trail">
          <span className="slash">/</span>
          <button onClick={() => showModal("scripts")}>Workspace</button>
          <span className="slash">/</span>
          <div className="menu-anchor">
            <button
              className="doc-name"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              File
              {ico(ChevronDown, 14)}
            </button>
            {menu && (
              <div className="dropmenu">
                {menuLinks
                  .filter(
                    ([label]) =>
                      (label !== "Rename screenplay" ||
                        (role === "owner" && id)) &&
                      (label !== "Dual dialogue" || !viewed) && (label !== "Save" || !viewed) && (label !== "Save as…" || !!doc),
                  )
                  .map(([label, I, fn]) => (
                    <button key={label} onClick={fn}>
                      {ico(I)}
                      {label}
                    </button>
                  ))}
                <label className="guess-option"><input type="checkbox" checked={typewriter} onChange={e=>changeWritingPreference("typewriter",e.target.checked)}/>Typewriter scrolling</label>
                <label className="guess-option"><input type="checkbox" checked={spelling} onChange={e=>changeWritingPreference("spelling",e.target.checked)}/>Check spelling as you type</label>
                <label className="guess-option"><input type="checkbox" checked={guessSpeaker} onChange={toggleSpeakerGuess}/>Auto-fill next speaker</label>
              </div>
            )}
          </div>
        </div>
        <div className="top-actions">
            <div className="doc-actions">
            {(authState === "guest" || authState === "failed") && !localDraft && <><button className="primary" disabled={!doc||busy} onClick={()=>void act(async()=>{if(!doc)return;const copy=new Y.Doc();Y.applyUpdate(copy,Y.encodeStateAsUpdate(doc));await openDevice('device-'+crypto.randomUUID(),copy);setPane(pane);setActive(active);setProductionScene(productionScene)})}>Edit a copy</button><button className="export-button" onClick={() => showModal("new")}>{ico(Plus,15)}New screenplay</button></>}
            <button
              className="export-button"
              onClick={() => showModal("export")}
            >
              {ico(ArrowDownToLine)}
              <span>Export</span>
              {ico(ChevronDown, 13)}
            </button>
            </div>

          {doc&&<ThreadNotifications key={id||'sample'} doc={doc} me={writer} onOpen={eventId=>{
            setBoardFocus(prev=>({doc,id:eventId,serial:(prev?.serial||0)+1}));openTab('threads')
          }}/>}
          {people
            .filter((p) => p.clientId !== connection.current?.clientId)
            .slice(0, 3)
            .map((p) => (
              <span className="avatar friend" title={p.name} key={p.clientId}>
                {initials(p.name)}
              </span>
            ))}
          {isSigned ? (
            <div className="account-menu">
              <button
                className="avatar"
                title={me?.name}
                aria-label="Account options"
                onClick={() => setAccountMenu(!accountMenu)}
              >
                {initials(me?.name || "You")}
              </button>
              {accountMenu && (
                <div className="account-pop">
                  <strong>{me?.name}</strong>
                  <small>{me?.email}</small>
                  <a target="_top" href="/signout-with-chatgpt?return_to=%2F">
                    Sign out
                  </a>
                </div>
              )}
            </div>
          ) : (
            <a className="signlink" href={signHref} target="_top">
              {parent.qStudio.actor}
            </a>
          )}
        </div>
      </header><h1 className="workspace-title" title={title}><button type="button" aria-label={"Open screenplays · "+title} title="Open screenplays" onClick={()=>showModal("scripts")}><span>{title}</span><ChevronDown size={13}/></button></h1><WindowControl side="right" back={dockTrail.current.right.length?()=>backInWindow('right'):undefined} open={right&&!external} kind={windows.right.kind} toggle={()=>toggleWindow('right')} choose={kind=>showWindow('right',{kind})}/></div>
      <div className="workspace" style={{'--left-pane':widths.left+'px','--right-pane':widths.right+'px'} as React.CSSProperties}>
        {renderWindow('left')}
        <main className="main-area">
          <nav className="tabs" aria-label="Workspace views">
            {enabled62.map(({ key, label, Icon }) => (
              <button
                key={key}
                className={pane === key ? "selected" : ""}
                onClick={() => openTab(key)}
                onDragOver={key==='mood'&&!viewed?e=>{if(e.dataTransfer.types.includes(boardDragType)){e.preventDefault();e.dataTransfer.dropEffect='copy'}}:undefined}
                onDrop={key==='mood'&&!viewed&&doc?e=>{
                  const link=readBoardDrag(e.dataTransfer,doc)
                  if(!link||!boardLinkExists(doc,link))return
                  e.preventDefault()
                  setBoardDrop({doc,link,anchor:{x:e.clientX,y:e.clientY}})
                  openTab('mood')
                }:undefined}
              >
                {ico(Icon)}
                {label}
              </button>
            ))}
          </nav>
          {pane==="write" && doc && <SceneFlow doc={doc} active={selectedScene?.id} onJump={bid=>{if(markingScript)setCurrent(bid);else jump(bid);inspectScene(bid)}}/>}
          {timeline&&<><TimelineDockTarget position="top" dock={timelineDock}/>{timelineDock.position==='top'&&timelineContent}</>}
          {pane === "write" && markingScript ? doc&&<ShootingCoverage finish={()=>markScript(false)} takeHost={takeHost} openTakes={()=>{if(!takeHost)showWindow("right",{kind:"Takes"})}} key={doc.guid} doc={doc} author={writer.name} initialScene={selectedScene?.id} readOnly={viewed} initialLanguage={scriptLanguage.language}/> : pane === "write" ? (
            <>
              {doc && <div className="script-commands">
                <select aria-label="Script language" value={translatedWriting?scriptLanguage.language:originalLanguage(doc)} onChange={e=>{setPopup(null);lastPassage.current=null;lastHighlight.current=null;setScriptLanguage(v=>({...v,language:e.target.value===originalLanguage(doc)?'':e.target.value}))}}>{languageOptions(doc).map(l=><option key={l.code} value={l.code}>{l.code==='bn'?'Bangla':l.name}</option>)}</select>
                <TagTools doc={doc} tools={tagTools} readOnly={viewed} hasScene={!!selectedScene}/><SceneNumberMenu doc={doc} sceneId={selectedScene?.id} readOnly={viewed}/>
                <div className="margin-control"><label className="split-select">Feedback<select aria-label="Feedback display" value={feedbackMode} onChange={e=>changeFeedbackMode(e.target.value as FeedbackMode)}>
                  <option value="threads">Comments</option><option value="bubbles">Bubbles</option><option value="hidden">Hidden</option></select></label>
                  {feedback&&<button type="button" className="margin-side" aria-label={'Move feedback to the '+(feedbackSide==='right'?'left':'right')} title={'Feedback on the '+feedbackSide+'. Click to switch sides.'} onClick={()=>flipSide('feedback')}>{ico(feedbackSide==='right'?PanelRightOpen:PanelLeftOpen,15)}</button>}</div>
                {feedback && (notes.length>0||feedbackRequest) && <div className="comment-navigation"><label className="comment-filter"><MessageSquare size={14}/><select aria-label="Filter feedback" value={commentFilter} onChange={e=>{setCommentFilter(e.target.value as Filter);setFeedbackRequest(null)}}>
                  <option value="Open">Open comments</option><option value="Resolved">Resolved comments</option><option value="All">All comments</option></select></label>
                  <IconButton icon={ArrowUp} label="Previous comment" onClick={()=>stepComment(-1)}/><IconButton icon={ArrowDown} label="Next comment" onClick={()=>stepComment(1)}/></div>}
                <RevisionSwitch doc={doc} readOnly={viewed}/><button type="button" title="Mark shooting takes" aria-label="Mark shooting takes" onClick={()=>{markScript(true);showWindow("right",{kind:"Takes"})}}><PencilLine size={14}/></button><div className="margin-control"><label className="split-select ref-mode">Images<select aria-label="Script reference images" value={referenceMode} onChange={e=>{const value=e.target.value as ReferenceMode;setReferenceMode(value);try{localStorage.setItem('cutroom.referenceMode',value)}catch{}}}>{referenceModes.map(m=><option key={m} value={m}>{m==='Full board'?'Moodboard':m==='Hover only'?'Hover':m}</option>)}</select></label>
                  {(referenceMode==='Thumbnails'||referenceMode==='Full board')&&<button type="button" className="margin-side" aria-label={'Move artwork to the '+(imageSide==='right'?'left':'right')} title={'Artwork on the '+imageSide+'. Click to switch sides.'} onClick={()=>flipSide('images')}>{ico(imageSide==='right'?PanelRightOpen:PanelLeftOpen,15)}</button>}{referenceMode==='Full board'&&!viewed&&<div className="margin-board-host" ref={setMarginActionsHost}/>}</div><button type="button" aria-label="Add note" disabled={viewed||!selectedScene} onMouseDown={e=>e.preventDefault()} onClick={()=>{revealArtwork();setNoteRequest(v=>v+1)}}><NotebookPen size={14}/></button>
            <button type="button" aria-label="Sketch on script" aria-pressed={!!doodle&&doodle.doc===doc} title="Draw on the page or its margin" disabled={viewed||!selectedScene} onClick={()=>{if(doodle?.doc===doc){setDoodle(null);return}if(selectedScene){tagTools.finish();setPopup(null);setDoodle({doc,scene:selectedScene.id})}}}><PencilLine size={14}/> Sketch</button><span data-doodle-tools=""/><label className="split-select"><span>View</span><select aria-label="Split view" value={split} onChange={e=>changeSplit(e.target.value as typeof split)}>
                <option value="none">Single script</option><option value="cards">Script + scene cards</option><option value="script">Script + same script</option><option value="other">Script + another script</option></select></label></div>}
              {<div className="toolbar">
                <IconButton
                  icon={Undo2}
                  label="Undo"
                  disabled={viewed || !undoManager?.canUndo()}
                  onClick={() => focusedPaper()?.undo()}
                />
                <IconButton
                  icon={Redo2}
                  label="Redo"
                  disabled={viewed || !undoManager?.canRedo()}
                  onClick={() => focusedPaper()?.redo()}
                />
                <b className="sep" />
                <label className="element-select">
                  <span className="sr-only">Screenplay element</span>
                  <select
                    disabled={viewed || !current}
                    value={current?.type || "Scene Heading"}
                    onChange={(e) => {
                      if (current) focusedPaper()?.changeType(current.id, e.target.value);
                    }}
                  >
                    {[
                      ...new Set([
                        ...paragraphTypes,
                        ...(current ? [current.type] : []),
                      ]),
                    ].map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                  {ico(ChevronDown, 13)}
                </label>
                <b className="sep" />
                <IconButton
                  icon={Bold}
                  label="Bold"
                  disabled={viewed}
                  onClick={() => focusedPaper()?.format("bold")}
                />
                <IconButton
                  icon={Italic}
                  label="Italic"
                  disabled={viewed}
                  onClick={() => focusedPaper()?.format("italic")}
                />
                <IconButton
                  icon={Underline}
                  label="Underline"
                  disabled={viewed}
                  onClick={() => focusedPaper()?.format("underline")}
                />
                <IconButton icon={MessageSquare} label="Comment on passage" disabled={!current} onClick={() => doc && openFeedback(viewed?{kind:'block',blockId:active}:{kind:'compose',anchor:captureFeedbackAnchor(doc,feedbackSelection())})}/>
                <IconButton icon={Highlighter} label="Highlight passage" disabled={viewed||isTagging} onClick={()=>showHighlighter()}/>
                <IconButton icon={Bookmark} label={doc && reviewBookmarks(doc).has(active) ? "Remove bookmark" : "Bookmark passage"}
                  selected={!!doc && reviewBookmarks(doc).has(active)} disabled={viewed || !current} onClick={() => { if (doc && !viewed) toggleBookmark(doc,active); }}/>
                <IconButton icon={Settings2} label="Element styles" onClick={() => showModal("styles")}/>
                <b className="sep optional" />
                <IconButton
                  icon={Search}
                  label="Find in screenplay"
                  onClick={() => showModal("find")}
                />
                <span className="tool-spacer" />
                <span className="zoom">
                  <IconButton
                    icon={Minus}
                    label="Zoom out"
                    onClick={() => setZoom((v) => Math.max(65, v - 10))}
                  />
                  <button title="Reset zoom" onClick={() => setZoom(100)}>
                    {zoom}%
                  </button>
                  <IconButton
                    icon={Plus}
                    label="Zoom in"
                    onClick={() => setZoom((v) => Math.min(150, v + 10))}
                  />
                </span>
                <b className="sep" />
                <IconButton
                  icon={focus ? Minimize2 : Maximize2}
                  label={focus ? "Exit focus mode" : "Focus mode"}
                  onClick={() => setFocus(!focus)}
                />
              </div>}
              {doc && (<div className="writing-panes" style={{'--script-original-ink':languageColor(doc,translatedWriting?scriptLanguage.language:originalLanguage(doc))} as React.CSSProperties}><section aria-label="Writing pane" className="working-paper primary-pane">
                    <div className="canvas" ref={centerCanvas} onContextMenu={e=>{
                      if(e.shiftKey)return;
                      const el=(e.target as Element).closest<HTMLElement>('.sp-editable[data-block]'); if(!el)return;
                      const result=makePopup(doc,'actions',e.clientX,e.clientY,{el,x:e.clientX,y:e.clientY});
                      if(!result||(viewed&&!popupAssets(doc,result).length))return;e.preventDefault();setCurrent(result.blockId);setPopup(result);
                    }}>
                      <div className="page-assembly" data-art-side={imageSide} data-feedback-side={feedbackSide} data-art-mode={referenceMode} data-feedback-mode={feedbackRequest||(commentFilter==='Resolved'?notes.length-openNotes:commentFilter==='All'?notes.length:openNotes)?feedbackMode:'hidden'}><Paper key={translatedWriting?scriptLanguage.language:"original"} language={translatedWriting?scriptLanguage.language:undefined} ref={paper} onSceneInfo={inspectScene} doc={doc} typewriter={typewriter} spelling={spelling} undoManager={undoManager}
                        onNote={(bid,tid)=>{setCurrent(bid);openFeedback(tid?{kind:'thread',id:tid}:{kind:'block',blockId:bid})}}
                        readOnly={viewed} activeId={active} onActive={setCurrent}
                        guessSpeaker={guessSpeaker} showTags={tagTools.showTags} tagger={tagger} selectedThread={feedback?selectedThread:null} draftAnchor={feedback && feedbackRequest?.kind==='compose'?feedbackRequest.anchor:null} zoom={zoom}
                        showNumbers={!!visibleAppearance||doc.getMap('meta').get('sceneNumbers')!==false} navigationNumbers={!!visibleAppearance} appearanceAssetKey={visibleAppearance?.asset} appearanceSceneId={visibleAppearance?.scene} people={people.filter(p=>p.clientId!==connection.current?.clientId)} revision={currentRevision} feedbackVisible={feedback} imageLinks={referenceMode!=='Off'}/>
                      {feedback && <PageComments key={id||'sample'} doc={doc} readOnly={viewed} me={me} mode={feedbackMode} side={feedbackSide}
                        request={feedback?feedbackRequest:null} filter={commentFilter} onSelectThread={setSelectedThread}
                        onOpen={request=>{openFeedback(request)}} onClose={closeFeedback}/>}
                      <Doodle me={me} key={doc.guid} doc={doc} readOnly={viewed} active={!viewed&&doodle?.doc===doc&&!isTagging} visible={referenceMode!=='Off'} close={()=>setDoodle(null)} showMargin={revealArtwork} notify={notify}/>
                      <ScriptReferences actionsHost={marginActionsHost} undoManager={undoManager} noteRequest={noteRequest} doc={doc} feedbackMode={feedbackMode} side={imageSide} mode={referenceMode} author={writer.name} readOnly={viewed} active={active} notify={notify} onShowImages={()=>{setReferenceMode('Thumbnails');try{localStorage.setItem('cutroom.referenceMode','Thumbnails')}catch{}}}/></div>
                    </div></section>
              </div>)}
            </>
          ) : pane==='languages' ? doc&&<Languages key={doc.guid} value={scriptLanguage} onChange={setScriptLanguage} doc={doc} readOnly={viewed} activeId={active} onActive={setCurrent} revision={currentRevision}/> : pane==='reports' ? doc&&<Reports key={doc.guid} doc={doc} projectId={id||'sample'} title={title} readOnly={viewed} me={me}/> : pane==='coverage' ? doc&&<ShootingCoverage takeHost={takeHost} openTakes={()=>{if(!takeHost)showWindow("right",{kind:"Takes"})}} key={doc.guid} doc={doc} author={writer.name} initialScene={selectedScene?.id} readOnly={viewed}/> : pane==='threads' ? threads() : pane==='mood' ? doc&&<ProjectMoodBoard initialMode={centerBeat?'Beat Board':undefined} key={id||'sample'} doc={doc} readOnly={viewed} undoManager={undoManager} inspectScene={inspectScene} activeScene={selectedScene?.id} openScript={bid=>showWindow('left',{kind:'Script',scene:bid})} incoming={boardDrop?.doc===doc?boardDrop.link:undefined} incomingAnchor={boardDrop?.doc===doc?boardDrop.anchor:undefined} consumedIncoming={()=>setBoardDrop(null)}/> : pane==='departments' ? departments() : (
            doc && (
              <ToolsPanel onOpenDocuments={documentId=>showWindow('right',{kind:'Documents',documentId})} sheetWindow={{scene:productionScene,choose:chooseScene,preview:(id,fromAsset)=>previewBreakdownScene(id,fromAsset)}} key={pane==='production'?sheetVisit:pane}
                pane={pane}
                doc={doc}
                activeId={active}
                readOnly={viewed}
                me={me || { name: localDraft ? "Writer" : "Reader", email: "" }}
                onJump={pane==='outline'?bid=>openCardScene(bid):jump}
                undoManager={undoManager}
                initialTreatmentId={treatmentId}
                onTreatmentCards={id=>{setTreatmentId(id);openTab('outline')}}
                productionTab={productionTab}
                onProductionTab={name=>changeSheetTab(name)}
                onClose={() => openTab("write")}
              />
            )
          )}
          {timeline&&<>{timelineDock.position==='bottom'&&timelineContent}<TimelineDockTarget position="bottom" dock={timelineDock}/></>}
        </main>
        {renderWindow('right')}
      </div>
      <footer className="statusbar">
        <span className="save-state">
          {ico(
            status === "Saved"
              ? CloudCheck
              : status.includes("Offline")
                ? CloudOff
                : CloudUpload,
            15,
          )}
          {status}
        </span>
        <ScreenplayStats doc={doc} words={words} scenes={scenes.length} active={active} script={pane==='write'}/>
        {pane === "write" && doc && current && !viewed && <span className="flow-hint"><kbd>Return</kbd> {returnElement(doc,current.type)} <b/> <kbd>Tab</kbd> {({Action:"Character",Character:current.text.trim() ? "Parenthetical" : "Transition",Parenthetical:"Dialogue",Dialogue:"Parenthetical",Transition:"Scene heading","Scene Heading":"Complete heading"} as Record<string,string>)[current.type] || "Next element"}</span>}
        <span className="foot-spacer" />
        {doc&&<button className="timeline-toggle" aria-label="Timeline" aria-pressed={timeline} onClick={()=>setTimeline(v=>!v)}>{ico(GalleryHorizontalEnd,14)} Timeline</button>}
        <button onClick={() => setFocus(!focus)}>
          {ico(focus ? Minimize2 : Maximize2, 13)} Focus mode
        </button>
        <b />
        <button onClick={() => showModal("shortcuts")}>
          {ico(Keyboard, 15)} Shortcuts
        </button>
      </footer>

      {popup && doc && <PassageActions readOnly={viewed} key={popup.blockId+popup.x+popup.y+popup.mode} doc={doc} spelling={spelling} revision={currentRevision} undoManager={undoManager} onCorrect={(bid,at)=>paper.current?.focusBlock(bid,at)} popup={popup} options={tagTools.categories} close={closePopup} canTag={popup.ranges.length===1 && !!assetsOf(doc).byBlock.get(popup.blockId) && popup.quote.length<=500}
        tag={tagPassage} note={()=>{const hits=resolvePassages(doc,popup.ranges);routeFeedback({kind:'compose',anchor:captureFeedbackAnchor(doc,hits.length?{...hits[0],parts:hits}:{blockId:popup.blockId})},popup.boardPane)}}
        highlight={color=>{const hits=resolvePassages(doc,popup.ranges);if(hits.length){undoManager?.stopCapturing();doc.transact(()=>{for(const hit of hits)applyHighlight(hit.text,hit.start,hit.end,color)},editorOrigin);undoManager?.stopCapturing()}closePopup();notify(hits.length?(color?'Passage highlighted':'Highlight cleared'):'The passage has changed.')}}/>}
      {toast && (
        <div role="status" className="toast">
          {ico(Check, 15)}
          {toast}
        </div>
      )}
      {err && !modal && (
        <div className="error-banner" role="alert">
          {err}
          <button aria-label="Dismiss error" onClick={() => setErr("")}>
            {ico(X)}
          </button>
        </div>
      )}
      {reading && doc && (
        <Readthrough
          doc={doc}
          activeId={active}
          onClose={() => setReading(false)}
        />
      )}
      {modal && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModal(null);
          }}
        >
          <section
            ref={dialogRef}
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-label={modal}
          >
            <div className="dlg-top">
              <span className="dlg-icon">
                {ico(
                  modal === "share"
                    ? Users
                    : modal === "history"
                      ? History
                      : modal === "export"
                        ? Download
                        : modal === "find"
                          ? Search
                          : modal === "shortcuts"
                            ? Keyboard
                            : FileText,
                  19,
                )}
              </span>
              <IconButton
                label="Close dialog"
                icon={X}
                onClick={() => setModal(null)}
              />
            </div>
            {modal !== "find" && (
              <h2>
                {
                  {
                    share: "Share screenplay",
                    history: "Version history",
                    pageSetup: "Page setup",
                    styles: "Element styles",
                    export: "Export screenplay",
                    find: "Find in screenplay",
                    shortcuts: "Keyboard shortcuts",
                    scripts: "My screenplays",
                    new: "New screenplay",
                    rename: "Rename screenplay",
                    saveAs: "Save screenplay as",
                  }[modal]
                }
              </h2>
            )}
            {err && (
              <p role="alert" className="form-error">
                {err}
              </p>
            )}
            {((modal==="share" && (!isSigned || localDraft)) || (modal==="history" && !id)) ? (
              <>
                <p>
                  {localDraft ? "Manage project members and access in KHP Portal." : "Create a screenplay to keep your own versions, or sign in to share a cloud screenplay."}
                </p>
                {isSigned && localDraft && doc ? <button className="primary" disabled={busy} onClick={() => void act(() => makeCloud(title, doc))}>Save a cloud copy</button> : <a className="primary sign-cta" target="_top" href={signHref}>
                  {ico(LogIn)} Open KHP Portal
                </a>}
                {authState === "failed" && (
                  <button className="quiet" onClick={() => location.reload()}>
                    Retry connection
                  </button>
                )}
              </>
            ) : (
              <>
                {modal === "share" && (
                  <>
                    <p>
                      {ico(LockKeyhole, 14)} Only the owner and invited people
                      can open this screenplay. Share the link with them after
                      adding their email.
                    </p>
                    {role === "owner" && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void act(async () => {
                            await api("share", {
                              id,
                              email: input.trim(),
                              role: shareRole,
                            });
                            setShares((await api("shares", { id })).shares);
                            setInput("");
                            notify("Access updated");
                          });
                        }}
                      >
                        <label>Invite by email</label>
                        <div className="form-row">
                          <input
                            autoFocus
                            type="email"
                            required
                            placeholder="writer@example.com"
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                          />
                          <select
                            aria-label="Permission"
                            value={shareRole}
                            onChange={(e) => setShareRole(e.target.value)}
                          >
                            <option value="editor">Can edit</option>
                            <option value="viewer">Can view</option>
                          </select>
                        </div>
                        <button
                          className="primary"
                          disabled={busy || !input.trim()}
                        >
                          Grant access
                        </button>
                      </form>
                    )}
                    {role === "owner" && (
                      <div className="share-rows">
                        {shares.map((g) => (
                          <div key={g.email}>
                            <span>
                              {g.email}
                              <small>{g.role}</small>
                            </span>
                            <button
                              className="quiet"
                              disabled={busy}
                              onClick={() =>
                                void act(async () => {
                                  await api("revoke", { id, email: g.email });
                                  setShares(
                                    (await api("shares", { id })).shares,
                                  );
                                })
                              }
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    <button
                      className="line-btn"
                      disabled={!id}
                      onClick={() =>
                        void act(async () => {
                          await navigator.clipboard.writeText(
                            location.origin +
                              "/?script=" +
                              encodeURIComponent(id),
                          );
                          notify("Screenplay link copied");
                        })
                      }
                    >
                      {ico(Copy)} Copy screenplay link
                    </button>
                  </>
                )}
                {modal === "scripts" && (
                  <>
                    <div className="library-buttons">
                      <button
                        className="primary"
                        onClick={() => showModal("new")}
                      >
                        {ico(Plus)}New screenplay
                      </button>
                      <button
                        className="line-btn"
                        disabled={busy}
                        onClick={() => chooser71.current?.showModal()}
                      >
                        {ico(Upload)}Import screenplay
                      </button>
                    </div>
                    <div className="doc-list">
                      {[...entries, ...localEntries].map((v) => (
                        <button
                          key={v.id}
                          onClick={() =>
                            void act(async () => {
                              if (v.id.startsWith("device-")) { await openDevice(v.id); return; }
                              if (me) {
                                await connection.current?.flush();
                                await openCloud(v.id, me);
                              }
                            })
                          }
                        >
                          {ico(FileText, 20)}
                          <span>
                            <strong>{v.title}</strong>
                            <small>
                              {v.role} · {workspaceTime(v.updatedAt)}
                            </small>
                          </span>
                          {v.id === id ? ico(Check) : ico(ChevronRight)}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {(modal === "new" || modal === "rename" || modal === "saveAs") && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void act(async () => {
                        const t = input.trim();
                        if (!t) return;
                        if (modal === "new") {
                          const created = emptyDoc(t,template); setupNewRevision(created);
                          if (newLocation === "Device" || !me) await openDevice("device-"+crypto.randomUUID(), created);
                          else await makeCloud(t, created);
                        }
                        else if(modal==="saveAs"&&doc){
                          await copy71(t,doc)
                        }
                        else {
                          if (process.env.KHP_AUTH) await parent.qStudio.renameScript(t);
                          else if (!localDraft) await api("rename", { id, title: t });
                          if (!process.env.KHP_AUTH || doc?.getMap("meta").get("title") === title)
                            doc?.getMap("meta").set("title", t);
                          setTitle(t);
                          setModal(null);
                        }
                      });
                    }}
                  >
                    {!isSigned && (modal === "new" || modal === "saveAs") && <p>Saves as a separate screenplay in this project.</p>}
                    <label htmlFor="script-title">Screenplay title</label>
                    <input
                      autoFocus
                      required
                      id="script-title" maxLength={process.env.KHP_AUTH ? 120 : 180}
                      value={input}
                      placeholder="Untitled screenplay"
                      onChange={(e) => setInput(e.target.value)}
                    />
                    {modal === "new" && <label>Template<select value={template} onChange={e=>setTemplate(e.target.value)}><option>Screenplay</option><option>Television episode</option></select></label>}
                    {(modal==="new"||modal==="saveAs")&&me&&<label>Save to<select value={newLocation} onChange={e=>setNewLocation(e.target.value)}><option value="Cloud">My cloud workspace</option><option value="Device">This browser</option></select></label>}
                    <button
                      className="primary"
                      disabled={busy || !input.trim()}
                    >
                      {modal === "new" ? "Create screenplay" : modal==="saveAs"?"Save copy":"Save title"}
                    </button>
                  </form>
                )}
                {modal==="history" && doc && id && <VersionHistory key={id} doc={doc} id={id} email={me?.email} readOnly={viewed}
                  flush={()=>connection.current?.flush()||localSave.current} openCopy={async(name,v)=>{if(localDraft)await openDevice('device-'+crypto.randomUUID(),v);else await makeCloud(name,v)}}/>}
              </>
            )}
            {modal === "pageSetup" && doc && <PageSetup doc={doc} activeId={active} readOnly={viewed} lock={() => focusedPaper()?.lockPages()}/>}
            {modal === "styles" && doc && <StyleEditor doc={doc} initial={current?.type} readOnly={viewed}/>}
            {modal === "export" && exportedFile && <>
              <FileExport file={exportedFile} scriptId={localDraft ? undefined : id}/>
              <button className="line-btn" onClick={() => setExportedFile(null)}>Choose another format</button>
            </>}
            {modal === "export" && !exportedFile && (
              <div className="doc-list">
                {[
                  ["fdx", "Final Draft", "Editable .fdx screenplay"],
                  ["fountain", "Fountain", "Plain-text .fountain screenplay"],
                  ["pdf", "Print or save PDF", "Print-ready script pages"],
                  ["cutroom", "Cutroom project", "Script, step board, notes, page locks and settings"],
                ].map(([key, label, hint]) => (
                  <button key={key} onClick={() => exportFile(key)}>
                    {ico(FileText, 21)}
                    <span>
                      <strong>{label}</strong>
                      <small>{hint}</small>
                    </span>
                    {ico(Download)}
                  </button>
                ))}
              </div>
            )}
            {modal === "find" && doc && (
              <FindReplace revision={currentRevision}
                doc={doc}
                readOnly={viewed}
                onJump={jump}
                onClose={() => setModal(null)}
              />
            )}
            {modal === "shortcuts" && (
              <div className="shortcut-list">
                {[
                  ["Complete INT or EXT as a scene heading", "Enter"],
                  ["Choose a heading suggestion", "↑ / ↓, then Enter"],
                  ["Accept first suggestion / dismiss list", "Tab / Esc"],
                  ["Next screenplay element", "Enter"],
                  ["Element chooser on a blank action line", "Return"],
                  ["Show character or transition suggestions", "↓"],
                  ["Insert scene before, at the start of a heading", "Enter"],
                  ["Stage directions from an empty character cue", "Enter"],
                  ["Character extension suggestions", "("],
                  ["Parenthetical from dialogue", "Tab"],
                  ["Continue dialogue from a parenthetical", "Return / Tab"],
                  ["Accept the selected next speaker", "Return / Tab"],
                  ["Clear the selected next speaker", "Delete / Backspace"],
                  ["Character cue after action", "Tab"],
                  ["Line break in the same paragraph", "Shift + Return"],
                  ["Scene / action / character / parenthetical / dialogue", "⌘ or Ctrl + 1 / 2 / 3 / 4 / 5"],
                  ["Transition / shot / cast / new act / general", "⌘ or Ctrl + 6 / 7 / 8 / 9 / 0"],
                  ["Cycle to previous element type", "Shift + Tab"],
                  ["Comment on the selected passage", "⌘ + Option + M / Ctrl + Alt + M"],
                  ["Select the manuscript", "⌘ or Ctrl + A"],
                  ["Bold / italic / underline", "⌘ or Ctrl + B / I / U"],
                  ["Undo", "⌘ or Ctrl + Z"],
                  ["Find in screenplay", "⌘ or Ctrl + F"],
                  ["Save now", "⌘ or Ctrl + S"],
                  ["Save as", "⌘ or Ctrl + Shift + S"],
                  ["Leave focus mode", "Esc"],
                ].map(([label, k]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <kbd>{k}</kbd>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div></OpenAsset.Provider></MessageNavigation.Provider></ImageViewerScope.Provider></WriterContext.Provider>
  );
}
