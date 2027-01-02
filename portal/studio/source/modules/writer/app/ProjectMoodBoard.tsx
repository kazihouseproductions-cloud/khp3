import {GenerateButton} from './BoardCreator'
import {placeGenerator} from './projectBoard'
import {ImageGenerator,useImagePolicy} from './ImageGenerator'
import {StoryView36} from './StoryView36'
'use client'
import {useEffect,useLayoutEffect,useMemo,useRef,useState,type PointerEvent as ReactPointerEvent} from 'react'
import type * as Y from 'yjs'
import {TaskChooser,TaskCollection} from './BoardTaskTools'
import {BoardNoteTools} from './BoardNoteTools'
import {Share2,GitFork,BoxSelect,Hand,FolderTree} from 'lucide-react'
import './mood36.css'
import {BoardLinks} from './BoardLinks'
import {ListTodo,AlignVerticalJustifyStart,Copy,Expand,FolderInput,FolderOpen,Frame,Info,Magnet,Pencil,ImagePlus,Minus,Plus,Trash2,X} from 'lucide-react'
import {BoardCreatorButton,BoardCreatorSettings,initialCreatorSettings,readCreatorDrag,boardCreatorEvent,boardCreatorType,type CreatorKind,type CreatorDrop} from './BoardCreator'
import {ItemSymbolButton} from './ItemSymbolButton'
import {boardSource,isOverviewRoot,entersOwnBoard,initialCanvasPlacements,syncDepartmentCanvas,departmentCanvasId} from './projectBoard'
import {overviewRoot,overviewProjection,syncOverview,boardDepartmentScope,arrangeOverview,shownOverviewPlacement,type CanonicalMode} from './canonicalBoards'
import {departmentBoardSources} from './departmentBoardSources'
import {frozenCard,type PreviewMember} from './boardShortcuts'
import {boardCutout} from './boardCutout'
import {BoardShortcutControls,ExplodedBoard,FrozenContents,ShortcutMark} from './BoardShortcutControls'
import {MoodBoardList} from './MoodBoardList'
import {dropOutsideArtworkBoard} from './artworkTargets'
import {ArtworkBindingHandle} from './ArtworkBindingHandle'
import {ArtReaction,BoardImageText} from './ArtCaption'
import {ImageViewer} from './ImageViewer'
import {FramedPhoto,PhotoFrameControl} from './PhotoPresentation'
import {inspectBoardArtwork} from './boardArtworkInspector'
import {activeDepartments,departmentName} from './departments'
import {BoardCardFeedback} from './BoardCardFeedback'
import {BoardNoteDescription} from './BoardNoteDescription'
import {BoardSlotLabel} from './BoardSlotLabel'
import {BoardAssetIdentity} from './BoardAssetIdentity'
import {BoardTextSticker} from './BoardTextSticker'
import {ArrangementFields,BoardUndoControls,DepartmentDropOptions} from './BoardPopulationControls'
import {compactGrid,type BoardArrangement} from './boardArrangement'
import {snapBoardDelta,type BoardSnapLock} from './boardSnap'
import {addDreamReference,dreamReferencesFor} from './dreamReferences'
import {editorOrigin} from './model'
import {studioMedia} from './studioMedia'
import {projectReference,storeRaster} from './referenceImage'
import {imageAccept,useOpenAsset} from './VisualDetails'
import {bindArtwork} from './artworkBindings'
import {artworkById,assetCover,imageOrigin,imagesFor,storeImage,visualInventory,type ImageRef} from './visualAssets'
import {displayAssetName,presentationName} from './assetNames'
import {boardDelta,boardDragTarget,clipboardImages,inBoardRow,useBoardSelection} from './boardGesture'
import {ClipPreview} from './DocumentReferenceAssets'
import {boardDocumentDrop,importBoardDocuments} from './boardDocumentDrop'
import {clipPresentation,documentBoardKey,linkClip} from './documentReferenceClips'
import {boardDragType,readBoardDrag,writeBoardDrag,type BoardLink} from './projectBoardDrag'
import {addBoardListEntries,createBoardTool,setListArrangement,framePlacements,withFrameMembers,boardImageOwner,boardLinkExists,groupMembers,createBoardFolder,duplicatePlacements,folderChain,folderTitle,movePlacements,nextBoardSlot,placeCard,placements,projectPlacements,propagateSceneFolders,receiveBoardLink,arrangeBoardCards,clearBoard,deleteBoardPlacements,toggleReleasedFolder,sceneFolderTitles,updateBoardText,updatePositions,type BoardPopulation,type BoardPlacement,type Point} from './projectBoard'
import {SummaryColumnSource} from './ProjectProduction'
import {StoryBeatBoard} from './StoryBeatBoard'
import {BoardTabs,boardFromURL,firstBoard} from './BoardTabs'
import {CrewCard} from './BoardTeam'
import {OverviewTools,OverviewScene,LiveSceneFace,type SceneBoardDepth,type LiveItemsView,type BoardNavigation,type MoodBoardMode} from './LiveMoodBoard'
import {screenplayLayout} from './sceneLayout'
import {sceneCover} from './sceneCover'
import './projectMoodBoard.css'

const departmentInitialization=Symbol('Initialize department board')
type Props=BoardNavigation&{initialMode?:MoodBoardMode;directory?:boolean;sceneFace?:(scene:string)=>import("react").ReactNode;overview?:CanonicalMode;doc:Y.Doc;activeScene?:string;scopeDepartment?:string;scopeScene?:string;readOnly:boolean;undoManager?:Y.UndoManager|null;incoming?:BoardLink;incomingAnchor?:Point;consumedIncoming?:()=>void;initialFolderId?:string;baseFolder?:string;projection?:BoardPlacement[];backLabel?:string;back?:()=>void}
type Gesture={pointer:number;start:Point;scroll:Point;initial:Map<string,Point>;id:string;width:number;height?:number;lock:BoardSnapLock;boxes:{id:string;x:number;y:number;width:number;height:number}[];resize:boolean;active:boolean}
const limit=(value:number,min:number,max:number)=>Math.min(max,Math.max(min,value))
const copyType='application/x-cutroom-mood-placements'
const isEditing=(el:EventTarget|null)=>!!(el as Element|null)?.closest?.('input,textarea,select,[contenteditable=true]')
const coords=(e:{clientX:number;clientY:number}):Point=>({x:e.clientX,y:e.clientY})

function CardText({doc,card,readOnly,focused=false,done,dragged}:{doc:Y.Doc;card:BoardPlacement;readOnly:boolean;focused?:boolean;done:()=>void;dragged:()=>boolean}){
  const [edit,show]=useState(false),note=card.kind==='note'||card.kind==='snapshot'
  const typography=note?projectPlacements(doc).get(card.id)?.get('typography'):undefined
  const style=typography?{fontFamily:typography.fontFamily,fontWeight:typography.fontWeight,fontStyle:typography.fontStyle,color:typography.color,fontSize:typography.fontSize}:undefined
  function close(){show(false);done()}
  if((edit||focused)&&!readOnly)return <div className="pm-inline-edit" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))close()}}>
    <textarea style={style} autoFocus className="pm-text-edit" aria-label={note?'Board note':'Card caption'} value={card.text} onChange={e=>updateBoardText(doc,card.id,e.target.value)}
    onKeyDown={e=>{
      if(e.nativeEvent.isComposing)return
      if(e.key==='Escape'||(e.key==='Enter'&&(e.ctrlKey||e.metaKey||(!note&&!e.shiftKey)))){e.preventDefault();e.stopPropagation();close()}
      else if(e.key==='Enter'&&note&&!e.shiftKey){
        const el=e.currentTarget,at=el.selectionStart
        if(el.value.slice(0,at).split('\n').pop()?.startsWith('• ')){
          e.preventDefault();updateBoardText(doc,card.id,el.value.slice(0,at)+'\n• '+el.value.slice(el.selectionEnd))
          requestAnimationFrame(()=>el.setSelectionRange(at+3,at+3))
        }
      }
    }}/>
    {note&&<BoardNoteTools doc={doc} card={card} done={close}/>}</div>
  if(readOnly)return card.text?<p style={style} className="pm-text">{card.text}</p>:null
  return <button style={style} type="button" className={'art-note-text pm-text '+(!card.text&&!note?'pm-empty-caption':'')} aria-label={note?'Edit board note':card.text?'Edit card caption':'Add card caption'}
    onClick={e=>{if(!e.detail||!dragged())show(true)}}>{card.text||(note?'Write a note…':'Add caption')}</button>
}
export default function ProjectMoodBoard(props:Props){
  const {doc,readOnly,incoming}=props
  const [tab,setTab]=useState(()=>{
    const requested=!props.directory&&boardFromURL()
    const preferred=props.initialMode&&props.initialMode!=='Freeform'?props.initialMode:props.scopeDepartment?'Departments':'main'
    return requested&&!doc.getMap('boardTabs').get(requested)?.removed?requested:firstBoard(doc,preferred)
  })
  const [,refreshTabs]=useState(0)
  useEffect(()=>{
    const tabs=doc.getMap('boardTabs')
    const refresh=()=>refreshTabs(n=>n+1)
    tabs.observe(refresh)
    return()=>tabs.unobserve(refresh)
  },[doc])
  const mode:MoodBoardMode=tab==='Scenes'||tab==='Departments'||tab==='Beat Board'?tab:'Freeform'
  const selectMode=(m:string)=>setTab(m==='Freeform'?'main':m)
  const [boardLink,queue]=useState<BoardLink|null>(null)
  const root=useRef<HTMLDivElement>(null)
  useEffect(()=>{if(tab==='planning'&&!root.current?.closest('.workspace-dock'))parent.qStudio.planDocks?.()},[tab])
  useLayoutEffect(()=>{
    const host=root.current
    if(!host||readOnly)return
    function accept(event:Event){
      const data=(event as CustomEvent<{doc:Y.Doc;link:BoardLink}>).detail
      if(data?.doc!==doc||!boardLinkExists(doc,data.link))return
      event.preventDefault();queue(data.link);selectMode('Freeform')
    }
    host.addEventListener('cutroom-place-freeform',accept)
    return ()=>host.removeEventListener('cutroom-place-freeform',accept)
  },[doc,readOnly])
  const inspectScene=props.inspectScene||((id:string)=>root.current?.dispatchEvent(new CustomEvent('cutroom-board-scene',{bubbles:true,detail:{doc,id}})))
  useLayoutEffect(()=>{if(incoming)selectMode('Freeform')},[incoming])
  const scopedFreeform=props.scopeDepartment?'board-freeform:'+JSON.stringify([props.baseFolder]):''
  const deskRoot=mode==='Freeform'&&tab!=='main'?'desk/'+tab:''
  const freeformRoot=deskRoot||(mode==='Freeform'&&scopedFreeform?scopedFreeform:props.baseFolder)
  const freeformFolder:BoardPlacement|undefined=(deskRoot||freeformRoot===scopedFreeform&&scopedFreeform)?{id:freeformRoot,kind:'folder',folder:'',text:doc.getMap('boardTabs').get(tab)?.name||(tab==='planning'?'Planning':'Freeform'),department:'',key:'',imageId:'',width:212,sourceScene:'',fallback:'Freeform',seed:'',x:0,y:0}:undefined
  return <div className="live-board-shell"  ref={root}>
    <BoardTabs doc={doc} readOnly={readOnly} active={tab} department={props.scopeDepartment?departmentName(doc,props.scopeDepartment):undefined} change={next=>{selectMode(next);if(next==='planning'&&tab==='planning'&&!root.current?.closest('.workspace-dock'))parent.qStudio.planDocks?.();if(next==='Beat Board')root.current?.dispatchEvent(new CustomEvent('cutroom-beat-tray',{bubbles:true,detail:{doc}}))}} freeformDrop={readOnly?undefined:e=>{
      const link=readBoardDrag(e.dataTransfer,doc)
      if(!link||!boardLinkExists(doc,link))return
      e.preventDefault();e.stopPropagation();queue(link);selectMode('Freeform')
    }}/>

    <div className="live-board-layer" hidden={mode!=='Freeform'&&!(props.scopeDepartment&&mode==='Departments')}><FreeformBoard key={freeformRoot} {...props} baseFolder={freeformRoot} initialFolderId={freeformRoot} projection={freeformFolder?[freeformFolder]:props.projection} inspectScene={inspectScene} incoming={boardLink||incoming}
      consumedIncoming={()=>{if(boardLink)queue(null);else props.consumedIncoming?.()}}/></div>
    {tab==='storyboard'&&<div style={{display:'flex',gap:5,overflowX:'auto',flexShrink:0,padding:6,background:'#f5f7f8'}}>{(parent.qStudio.story()?.shots||[]).flatMap(s=>(s.panels||[]).map((p,i)=>{
      const name=s.scene+'-'+s.shotCode+'-'+String.fromCharCode(65+i)
      return <button style={{minWidth:104}} key={p.id} draggable onDragStart={e=>e.dataTransfer.setData('application/x-desk',JSON.stringify({kind:'Panel',id:p.id,name,scope:parent.qStudio.scope}))}>{p.image&&<img draggable={false} style={{display:'block',width:96,height:54,objectFit:'contain'}} src={p.image}/>}{name}</button>
    }))}</div>}
    {mode==='Beat Board'&&<StoryBeatBoard doc={doc} readOnly={readOnly} openScript={props.openScript}/>}
    {(mode==='Scenes'||mode==='Departments')&&!(props.scopeDepartment&&mode==='Departments')&&<div className="live-board-layer" aria-label={mode+' moodboard'}><FreeformBoard key={mode} {...props} overview={mode} inspectScene={inspectScene} incoming={undefined} initialFolderId={overviewRoot(mode,props.scopeDepartment,props.scopeScene)} baseFolder={overviewRoot(mode,props.scopeDepartment,props.scopeScene)}/></div>}
  </div>
}
export function SceneCardBoard(props:Props){
  const root=overviewRoot('Scenes')
  return <div className="live-board-shell"><div className="live-board-layer"><FreeformBoard {...props} overview="Scenes" baseFolder={root} initialFolderId={root}/></div></div>
}
function FreeformBoard({doc,directory,inspectScene,sceneFace,overview,scopeDepartment:departmentScope='',scopeScene:sceneScope='',readOnly,undoManager,incoming,incomingAnchor,consumedIncoming,initialFolderId='',baseFolder='',projection,backLabel,back}:Props){
  const scroll=useRef<HTMLDivElement>(null),canvas=useRef<HTMLDivElement>(null),input=useRef<HTMLInputElement>(null),picker=useRef<HTMLDivElement>(null)
  const [folderId,openFolder]=useState(initialFolderId),[folderForm,editFolder]=useState<string|null>(null),[folderName,nameFolder]=useState(''),[status,setStatus]=useState(''),[front,bringForward]=useState('')
  const [detail,setDetail]=useState<{depth:SceneBoardDepth;reset:number}>({depth:'frames',reset:0}),[itemView,setItemView]=useState<LiveItemsView>('cards')
  const [folderTrail,setFolderTrail]=useState<string[]>([])
  const [creator,configure]=useState<CreatorKind|null>(null),[settings,setSettings]=useState(initialCreatorSettings),[snap,setSnap]=useState(false)
  const pendingItem=useRef<Point|null>(null)
  const [deptDrop,setDeptDrop]=useState<{link:BoardLink;at:Point;anchor?:Point;folder:string}|null>(null)
  const [clearing,setClearing]=useState<string|null>(null),[arrangeSelection,showArrange]=useState(false),[arrangement,setArrangement]=useState(compactGrid)
  const [listTarget,setListTarget]=useState(''),[editingList,editList]=useState(''),[frameTool,chooseFrame]=useState(false)
  const [exploded,setExploded]=useState(''),[shortcutReturn,setShortcutReturn]=useState<{board:string;from:string}|null>(null)
  const [folderColor,setFolderColor]=useState('#e9ba65')
  const linkBoxes=new Map()
  const [nodes,toggleNodes]=useState(()=>!!doc.getMap('boardTabs').get(baseFolder.slice(5))?.name?.startsWith('Org chart')),[taskPicker,pickTask]=useState(false),[marquee,selectTool]=useState(false)
  const jumped=useRef(false)
  const widths=useRef(new Map<string,number>())
  const [heights,setHeights]=useState(()=>new Map<string,number>())
  const dropHint=useRef<HTMLElement|null>(null)
  const imageTarget=useRef(''),pane=useRef<HTMLElement>(null)
  const [scale,zoom]=useState(1),[library,setLibrary]=useState(false),[query,search]=useState(''),[error,report]=useState('')
  const [viewer,examine]=useState<ImageRef|null>(null),[focusNote,focus]=useState(''),[over,hover]=useState(false)
  const [preview,setPreview]=useState(new Map<string,Point>()),[resizing,resize]=useState<{id:string;width:number;height?:number}|null>(null)
  const [revision,refresh]=useState(0),selection=useBoardSelection(),open=useOpenAsset()
  const drag=useRef<Gesture|null>(null),pan=useRef<{pointer:number;start:Point;scroll:Point}|null>(null),dragged=useRef('')
  const lastPoint=useRef<Point|null>(null),uploadTicket=useRef({doc,readOnly})
  useLayoutEffect(()=>{uploadTicket.current={doc,readOnly};return()=>{uploadTicket.current={doc,readOnly:true}}},[doc,readOnly])
  useLayoutEffect(()=>{if(canvas.current?.closest('.main-area'))canvas.current.focus({preventScroll:true})},[doc])
  useLayoutEffect(()=>{const notify=()=>refresh(n=>n+1);doc.on('update',notify);return()=>{doc.off('update',notify)}},[doc])
  useEffect(()=>{
    if(!library)return
    function away(e:PointerEvent){if(!picker.current?.contains(e.target as Node)&&!(e.target as Element)?.closest?.('.pm-link-wrap'))setLibrary(false)}
    function key(e:KeyboardEvent){if(e.key==='Escape')setLibrary(false)}
    document.addEventListener('pointerdown',away);document.addEventListener('keydown',key)
    return()=>{document.removeEventListener('pointerdown',away);document.removeEventListener('keydown',key)}
  },[library])
  const backing=useMemo(()=>{
    const rows=placements(doc),overviewPlan=overview?overviewProjection(doc,overview,departmentScope,sceneScope,baseFolder):undefined
    const department=boardDepartmentScope(folderId)
    const sceneId=folderId.startsWith('board-scene:')?folderId.slice(12):overview&&department&&!projectPlacements(doc).has(folderId)?department.scene:''
    const scenePlan=sceneId&&screenplayLayout(doc).scenes.some(s=>s.id===sceneId)?overviewProjection(doc,'Departments',departmentScope,sceneId,'board-scene:'+sceneId):undefined
    const departmentPlan=department?initialCanvasPlacements(doc,folderId,department.mode,department.category,department.scene,departmentBoardSources(doc,department.mode,department.category,department.scene)):undefined
    const refs=new Map(rows.map(c=>[c.id,c]))
    for(const projected of [projection,overviewPlan?.rows,scenePlan?.rows,departmentPlan?.rows])for(const row of projected||[])if(!refs.has(row.id))refs.set(row.id,row)
    return {all:[...refs.values()],overviewPlan,scenePlan,department,departmentPlan}
  },[doc,revision,folderId,overview,departmentScope,sceneScope,baseFolder,projection])
  useLayoutEffect(()=>{
    if(readOnly||doc.isDestroyed)return
    if(backing.overviewPlan)syncOverview(doc,backing.overviewPlan)
    if(backing.scenePlan)syncOverview(doc,backing.scenePlan)
    const {department,departmentPlan}=backing
    if(department&&departmentPlan?.needsSync)doc.transact(()=>syncDepartmentCanvas(doc,folderId,department.mode,department.category,department.scene,departmentPlan),departmentInitialization)
  },[backing,readOnly,doc,folderId])
  const all=backing.all,titles=useMemo(()=>sceneFolderTitles(doc),[doc,revision]),folders=all.filter(c=>c.kind==='folder')

  const lastIncoming=useRef<BoardLink|undefined>(undefined)
  useEffect(()=>{
    if(!incoming){lastIncoming.current=undefined;return}
    if(readOnly||lastIncoming.current===incoming||!boardLinkExists(doc,incoming))return
    lastIncoming.current=incoming
    const destination=baseFolder||'',at=nextBoardSlot(all.filter(c=>c.folder===destination))
    openFolder(destination)
    if(incoming.key==='@department')setDeptDrop({link:incoming,at,anchor:incomingAnchor,folder:destination})
    else{const id=receiveBoardLink(doc,at,incoming,destination);if(id){selection.replace([id]);bringForward(id)}}
    consumedIncoming?.()
  },[incoming,readOnly])
  const base=folders.find(c=>c.id===baseFolder),currentFolder=folders.find(c=>c.id===folderId)||base,folder=currentFolder?.id||''
  const scopeDepartment=String(projectPlacements(doc).get(folder)?.get('canvasDepartment')||currentFolder?.department||''),scopeScene=currentFolder?.sourceScene||currentFolder?.scopeScene||''
  useLayoutEffect(()=>{
    setSettings(old=>({...old,category:scopeDepartment,scene:scopeScene,population:{...old.population,category:scopeDepartment,sceneId:scopeScene}}))
  },[doc,folder,scopeDepartment,scopeScene])
  const fullRoute=folderChain(all,folder),route=(base?fullRoute.slice(fullRoute.findIndex(c=>c.id===base.id)+1):fullRoute).filter(c=>!isOverviewRoot(c.id))
  const children=useMemo(()=>{
    const result=new Map<string,BoardPlacement[]>()
    for(const card of all){const list=result.get(card.folder)||[];list.push(card);result.set(card.folder,list)}
    return result
  },[all])
  const cards=(children.get(folder)||[]).filter(c=>shownOverviewPlacement(doc,c,all)),selected=cards.filter(c=>selection.selected.has(c.id)),inventory=visualInventory(doc).items
  const selectedWithMembers=withFrameMembers(cards,selection.selected)
  function shareCard(card='',name='Mood board'){
    parent.qStudio.share({board:baseFolder.startsWith('desk/')?baseFolder.slice(5):'main',mode:overview||'Freeform',folder,card,name})
  }
  useEffect(()=>{
    if(jumped.current||!canvas.current?.getClientRects().length)return
    const params=new URLSearchParams(process.env.KHP_AUTH?parent.qStudio.boardQuery:parent.location.search),id=params.get('card'),dest=params.get('folder')
    if(!id&&!dest)return
    const item=id&&all.find(c=>c.id===id)
    const target=item?item.folder:dest
    if(target&&target!==folder&&folders.some(c=>c.id===target)){navigate(target);return}
    if(id&&!cards.some(c=>c.id===id))return
    jumped.current=true
    if(id){
      bringForward(id);selection.replace([id])
      requestAnimationFrame(()=>{
        const el=canvas.current?.querySelector<HTMLElement>('[data-board-entry="'+CSS.escape(id)+'"]')
        el?.scrollIntoView({block:'center',inline:'center'})
        if(params.has('discussion'))el?.querySelector<HTMLButtonElement>('[data-board-discussion][aria-expanded="false"]')?.click()
      })
    }
  },[folder,all,baseFolder])
  const visibleKey=JSON.stringify(cards.map(c=>c.id))
  useLayoutEffect(()=>{
    if(!canvas.current)return
    const observer=new ResizeObserver(entries=>{
      setHeights(previous=>{
        let next=previous
        for(const entry of entries){
          const el=entry.target as HTMLElement,id=el.dataset.boardEntry,h=el.offsetHeight
          if(id&&h&&(previous.get(id)!==h||widths.current.get(id)!==el.offsetWidth)){if(next===previous)next=new Map(previous);next.set(id,h);widths.current.set(id,el.offsetWidth)}
        }
        return next
      })
    })
    canvas.current.querySelectorAll<HTMLElement>(':scope > [data-board-entry]:not([data-kind=frame])').forEach(el=>observer.observe(el))
    return()=>observer.disconnect()
  },[visibleKey,doc])
  function makeFrame(members:BoardPlacement[]){
    if(readOnly)return
    let id=''
    isolated(()=>{id=framePlacements(doc,folder,members)})
    if(id){selection.replace([id]);chooseFrame(false);setStatus('')}
    else{chooseFrame(!frameTool);setStatus(frameTool?'':'Drag around the cards to frame.')}
  }
  function navigate(id:string){
    setExploded('');openFolder(id);editList('');chooseFrame(false);setListTarget('');setClearing(null);showArrange(false);setDeptDrop(null);configure(null);pendingItem.current=null;setLibrary(false);editFolder(null);setStatus('');selection.clear();focus('');discard();lastPoint.current=null
    if(scroll.current){scroll.current.scrollLeft=0;scroll.current.scrollTop=0}
  }
  function enterLinkedFolder(id:string,fromShortcut=false){
    if(overview&&id!==folder)setFolderTrail(path=>[...path,folder])
    if(fromShortcut)setShortcutReturn({board:id,from:folder})
    navigate(id)
  }
  function openPreview(member:PreviewMember){
    if(member.folderId){enterLinkedFolder(member.folderId,true);return}
    if(member.link){const asset=inventory.get(member.link.key);if(asset?.category==='Scene'&&!member.link.imageId&&inspectScene){inspectScene(asset.id);return}const image=member.link.imageId&&artworkById(doc).get(member.link.imageId);if(image)inspectImage(image,member.link.sceneId);else if(inventory.has(member.link.key))open(member.link.key,member.link.sceneId);return}
    const card=all.find(c=>c.id===member.placementId)
    if(card){navigate(card.folder);bringForward(card.id);selection.replace([card.id]);requestAnimationFrame(()=>Array.from(canvas.current?.querySelectorAll<HTMLElement>('[data-board-entry]')||[]).find(el=>el.dataset.boardEntry===card.id)?.scrollIntoView?.({block:'nearest',inline:'nearest'}))}
  }
  function nameDialog(id:string){
    const c=all.find(f=>f.id===id)
    if(c?.kind==='list'){editList(id);return}
    if(readOnly||!c)return
    configure(null);editFolder(id);nameFolder(c.kind==='frame'?c.text||'Frame':folderTitle(c,titles,doc))
    setFolderColor(String(projectPlacements(doc).get(id)?.get('color')||'#e9ba65'))
  }
  function saveFolder(){
    const row=folderForm&&projectPlacements(doc).get(folderForm)
    if(!readOnly&&row&&folderForm&&folderName.trim())isolated(()=>doc.transact(()=>{
      updateBoardText(doc,folderForm,folderName.trim().slice(0,160))
      if(row.get('kind')==='folder')row.set('color',folderColor)
    },editorOrigin))
    editFolder(null)
  }
  function editName(kind:'folder'|'frame'){
    return <form className="pm-inline-board-name" aria-label={'Edit '+kind} onSubmit={e=>{e.preventDefault();saveFolder()}}
      onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))editFolder(null)}} onKeyDown={e=>{
        e.stopPropagation();if(e.key==='Escape'){e.preventDefault();editFolder(null)}
      }}>
      <input autoFocus onFocus={e=>e.currentTarget.select()} aria-label={kind==='folder'?'Folder name':'Frame name'} value={folderName}
        maxLength={160} onChange={e=>nameFolder(e.target.value)}/>
      {kind==='folder'&&<input type="color" title="Folder color" aria-label="Folder color" value={folderColor} onChange={e=>setFolderColor(e.target.value)}/>}
    </form>
  }
  function configureTool(kind:CreatorKind){
    pendingItem.current=null;setDeptDrop(null);showArrange(false);setLibrary(false);setClearing(null);editFolder(null);configure(kind)
  }
  function populate(options:BoardPopulation,origin?:Point){
    if(readOnly)return
    const result=propagateSceneFolders(doc,folder,options,origin)
    const changes=[]
    if(result.folders)changes.push(result.folders+' folders added')
    if(result.items)changes.push(result.items+' items added')
    if(result.removed)changes.push(result.removed+' unused links removed')
    setStatus(changes.length?changes.join(' · '):'The board is up to date.')
  }
  function markTarget(el:HTMLElement|null){
    if(dropHint.current===el)return
    if(dropHint.current)delete dropHint.current.dataset.folderHint
    dropHint.current=el
    if(el)el.dataset.folderHint='Drop into '+(el.getAttribute('aria-label')||'folder')
  }
  useLayoutEffect(()=>()=>{if(dropHint.current)delete dropHint.current.dataset.folderHint},[])
  function transfer(ids:Iterable<string>,dest:string,at?:Point){
    if(readOnly)return
    if(!projectPlacements(doc).has(dest)&&dest.startsWith('board-scene:')){
      const id=dest.slice(12)
      if(screenplayLayout(doc).scenes.some(s=>s.id===id))syncOverview(doc,overviewProjection(doc,'Departments',departmentScope,id,dest))
    }
    const moved=movePlacements(doc,ids,dest,at)
    if(moved.length){if(dest===folder)selection.replace(moved);else selection.clear()}
  }
  const dreams=new Map(dreamReferencesFor(doc).map(r=>[r.id,r]))
  function cardImage(c:BoardPlacement){
    const a=inventory.get(c.key)
    return c.kind==='asset'?(a?.category==='Scene'?sceneCover(doc,a.id):assetCover(doc,c.key)):c.kind!=='reference'?undefined:c.key==='@dream'?dreams.get(c.imageId):imagesFor(doc,c.key).find(i=>i.id===c.imageId)
  }
  function inspectImage(image:ImageRef,sceneId?:string){
    if(!inspectBoardArtwork(doc,image.id,sceneId,pane.current))examine(image)
  }
  function insertAt():Point{
    const s=scroll.current
    return s?{x:Math.round((s.scrollLeft+28)/scale),y:Math.round((s.scrollTop+28)/scale)}:{x:28,y:28}
  }
  const imagePolicy=useImagePolicy()
  function freeSpace(count=1):Point{
    const start=insertAt(),needed=count*224-12,viewport=Math.max(needed,(scroll.current?.clientWidth||800)/scale-40)
    const nodes=canvas.current?.querySelectorAll<HTMLElement>(':scope > [data-board-entry]')
    const heights=new Map([...nodes||[]].map(node=>[node.dataset.boardEntry,node.offsetHeight||140]))
    let y=start.y
    for(let band=0;band<=cards.length;band++){
      let x=start.x,nextY=Infinity
      for(const card of [...cards].sort((a,b)=>a.x-b.x)){
        const bottom=card.y+(heights.get(card.id)||140)
        if(bottom+12<=y||card.y>=y+160||card.x+card.width+12<=x)continue
        if(x+needed+12<=card.x)break
        x=card.x+card.width+12;nextY=Math.min(nextY,bottom+12)
      }
      if(x+needed<=start.x+viewport||!Number.isFinite(nextY))return {x,y}
      y=nextY
    }
    return {x:start.x,y}
  }
  function assign45(ref,el){
    if(!ref||!['Crew','Person'].includes(ref.kind)||!el)return false
    const t=projectPlacements(doc).get(el.dataset.boardEntry)?.get('deskRef')
    if(t?.kind!=='Task')return false
    parent.qStudio.assign45(t.id,doc.getMap('projectCrew').get(ref.id)?.profile||ref.name)
    return true
  }
  function point(e:{clientX:number;clientY:number}){
    const r=canvas.current!.getBoundingClientRect()
    return {x:Math.max(0,(e.clientX-r.left)/scale),y:Math.max(0,(e.clientY-r.top)/scale)}
  }
  function createAt({kind,settings:s}:CreatorDrop,at?:Point){
    if(readOnly||!canvas.current)return
    if(kind==='populate'){isolated(()=>populate(s.population,at));return}
    if(kind==='item'&&(!s.item||!boardLinkExists(doc,s.item))){
      configure('item');pendingItem.current=at||freeSpace();return
    }
    const destination=at||(kind==='item'?pendingItem.current:null)||freeSpace()
    pendingItem.current=null
    let id=''
    isolated(()=>doc.transact(()=>{
      if(kind==='slot'){
        id=createBoardTool(doc,'slot',folder,destination,s.slotTitle.trim(),{description:s.slotDescription.trim()})
        projectPlacements(doc).get(id)!.set('width',limit(s.slotWidth||212,112,1200))
      }else if(kind==='note')id=placeCard(doc,destination,undefined,s.note,212,folder)
      else if(kind==='folder'){
        id=createBoardFolder(doc,s.folder||'Folder',folder,destination)
        projectPlacements(doc).get(id)!.set('color',s.color)
      }else if(kind==='frame')id=createBoardTool(doc,'frame',folder,destination,s.frame||'Frame')
      else if(kind==='item')id=receiveBoardLink(doc,destination,s.item!,folder)
      else if(kind==='list'){
        const live=s.listSource==='production',title=s.list.trim()||(live?(s.category?departmentName(doc,s.category):'Production list'):'List')
        id=createBoardTool(doc,'list',folder,destination,title,live?{listSource:'production',department:s.category,scopeScene:s.scene,listStageFilter:s.stage,listContents:s.contents==='items'?'':s.contents}:{})
        setListArrangement(doc,id,s.arrangement)
      }
    },imageOrigin))
    if(!id)return
    selection.replace([id]);bringForward(id);report('');setStatus('')
    if(kind==='note'&&!s.note)focus(id)
    else if(kind==='list'&&!s.list&&s.listSource==='blank')editList(id)
    else canvas.current.focus({preventScroll:true})
  }
  const latestCreate=useRef(createAt)
  latestCreate.current=createAt
  useEffect(()=>{
    const target=scroll.current
    if(!target)return
    function touchDrop(event:Event){
      const data=(event as CustomEvent<CreatorDrop&{doc:Y.Doc;x:number;y:number}>).detail
      if(data?.doc!==doc||!canvas.current)return
      const el=canvas.current,rect=el.getBoundingClientRect(),zoom=Number(el.dataset.moodScale)||1
      latestCreate.current(data,{x:Math.max(0,(data.x-rect.left)/zoom),y:Math.max(0,(data.y-rect.top)/zoom)})
    }
    target.addEventListener(boardCreatorEvent,touchDrop)
    return ()=>target.removeEventListener(boardCreatorEvent,touchDrop)
  },[doc])
  useLayoutEffect(()=>{
    if(creator!=='populate'||!pane.current)return
    const host=pane.current,trigger=host.querySelector<HTMLElement>('button[aria-label="Add scene folders and contents"]'),form=host.querySelector<HTMLElement>('[aria-label="Propagation options"]')
    if(!trigger||!form)return
    function position(){const box=host.getBoundingClientRect(),button=trigger!.getBoundingClientRect()
      form!.style.left=Math.max(4,Math.min(host.clientWidth-form!.offsetWidth-4,button.right-box.left+5))+'px'
      form!.style.top=Math.max(4,Math.min(host.clientHeight-form!.offsetHeight-4,button.top-box.top))+'px'}
    function outside(e:Event){if(!form!.contains(e.target as Node)&&!trigger!.contains(e.target as Node))configure(null)}
    position();const observer=new ResizeObserver(position);observer.observe(form);observer.observe(host)
    document.addEventListener('pointerdown',outside,true)
    return()=>{observer.disconnect();document.removeEventListener('pointerdown',outside,true)}
  },[creator])
  function toolButton(kind:CreatorKind){
    return <BoardCreatorButton key={kind} doc={doc} kind={kind} active={creator===kind} settings={settings} configure={()=>configureTool(kind)} create={()=>createAt({kind,settings})}/>
  }
  function place(link?:BoardLink,at=freeSpace(),text='',targetFolder=folder,anchor?:Point){
    if(readOnly||link&&!boardLinkExists(doc,link))return
    if(link?.key==='@department'){setDeptDrop({link,at,folder:targetFolder,anchor});configure(null);return}
    const id=link?receiveBoardLink(doc,at,link,targetFolder):placeCard(doc,at,undefined,text,212,targetFolder)
    if(!id)return
    selection.replace(targetFolder===folder?(link?.key==='@placements'?link.ids||[id]:[id]):[]);setLibrary(false);report('');setStatus('')
    if(!link&&!text)focus(id);else canvas.current?.focus({preventScroll:true})
  }
  async function importImages(files:File[],start:Point,targetFolder=folder,assetCard=''){
    if(readOnly||!files.length)return
    const added:string[]=[],failed:string[]=[]
    for(const file of files){
      try{
        const src=await projectReference(file)
        if(uploadTicket.current.doc!==doc||uploadTicket.current.readOnly||doc.isDestroyed)return
        doc.transact(()=>{
          const row=assetCard?projectPlacements(doc).get(assetCard):undefined
          if(assetCard&&!row||targetFolder&&!projectPlacements(doc).has(targetFolder))return
          const forAsset=row?.get('kind')==='asset',slot=row?.get('kind')==='slot'
          const scope=folderChain(placements(doc),targetFolder).reverse().map(card=>projectPlacements(doc).get(card.id)).find(parent=>parent?.get('departmentCanvas'))
          const dream=!forAsset&&scope?.get('canvasMode')==='dream'
          const target=forAsset?String(row!.get('key')):dream?'@dream':boardImageOwner
          if(forAsset&&!visualInventory(doc).items.has(target))return
          const label=file.name.replace(/\.[^.]+$/,'')||'Reference'
          const id=dream?addDreamReference(doc,String(scope?.get('canvasDepartment')||''),String(scope?.get('scopeScene')||''),src,label):storeImage(doc,target,src,label,'Concept')
          if(forAsset){const refScene=String(row!.get('scopeScene')||currentFolder?.sourceScene||currentFolder?.scopeScene||'');if(refScene)bindArtwork(doc,id,target,refScene);added.push(assetCard)}
          else if(slot){row!.set('key',target);row!.set('imageId',id);row!.set('kind','reference');if(String(row!.get('text')||'').trim()||row!.get('description'))row!.set('slotLabelled',true);added.push(assetCard)}
          else added.push(placeCard(doc,inBoardRow(start,added.length,212),{key:target,imageId:id},'',212,targetFolder))
        },editorOrigin)
      }catch{failed.push(file.name)}
    }
    if(added.length){selection.replace(added);canvas.current?.focus({preventScroll:true})}
    report(failed.length?'Could not add '+failed.join(', '):'')
  }
  function attachLink(card:BoardPlacement,link:BoardLink){
    if(readOnly||!link.imageId||!boardLinkExists(doc,link))return false
    if(card.kind==='slot'){
      const row=projectPlacements(doc).get(card.id)
      if(!row||row.get('kind')!=='slot')return false
      doc.transact(()=>{row.set('kind','reference');row.set('key',link.key);row.set('imageId',link.imageId);if(card.text.trim()||row.get('description'))row.set('slotLabelled',true)},imageOrigin)
      return true
    }
    if(card.kind!=='asset')return false
    if(link.key===documentBoardKey)return linkClip(doc,link.imageId,card.key)
    const source=link.key==='@dream'?dreams.get(link.imageId):imagesFor(doc,link.key).find(i=>i.id===link.imageId)
    if(!source||!inventory.has(card.key))return false
    doc.transact(()=>{
      if((source.sourceOwner||source.owner)!==card.key)bindArtwork(doc,source.id,card.key,card.scopeScene||link.sceneId||'')
    },editorOrigin)
    return true
  }
  function moveSelected(points:Map<string,Point>,dx:number,dy:number){
    const delta=boardDelta(points.values(),dx,dy)
    return new Map([...points].map(([id,p])=>[id,{x:p.x+delta.x,y:p.y+delta.y}]))
  }
  function start(e:ReactPointerEvent<HTMLElement>,card:BoardPlacement,resizeCard=false){
    if(e.button!==0||e.altKey||readOnly||(!resizeCard&&!boardDragTarget(e.target,e.currentTarget)&&!(e.target as Element).closest('.pm-folder-name,.pm-asset-name,.live-scene-title')))return
    const group=selection.group(card.id,e.shiftKey||e.ctrlKey||e.metaKey)
    if(!group.has(card.id))return
    dragged.current='';bringForward(card.id)
    const movingIds=resizeCard?group:withFrameMembers(cards,group)
    const points=new Map(cards.filter(c=>movingIds.has(c.id)).map(c=>[c.id,{x:c.x,y:c.y}]))
    const s=scroll.current!,t=e.target as HTMLElement;t.setPointerCapture?.(e.pointerId)
    const elements=new Map([...canvas.current!.querySelectorAll<HTMLElement>(':scope > [data-board-entry]')].map(el=>[el.dataset.boardEntry,el]))
    const boxes=cards.map(c=>({id:c.id,x:c.x,y:c.y,width:c.width,height:c.height||elements.get(c.id)?.offsetHeight||120}))
    drag.current={pointer:e.pointerId,start:coords(e),scroll:{x:s.scrollLeft,y:s.scrollTop},initial:points,id:card.id,width:card.width,height:card.height||elements.get(card.id)?.offsetHeight||120,boxes,lock:{},resize:resizeCard,active:false}
    if(!t.closest('button,input,textarea'))canvas.current?.focus({preventScroll:true})
  }
  function motion(e:ReactPointerEvent<HTMLElement>,commit=false){
    const g=drag.current,s=scroll.current;if(!g||!s||g.pointer!==e.pointerId)return
    if(readOnly){discard();return}
    const dx=(e.clientX-g.start.x+s.scrollLeft-g.scroll.x)/scale,dy=(e.clientY-g.start.y+s.scrollTop-g.scroll.y)/scale
    if(!g.active&&Math.hypot(dx,dy)*scale<4){if(commit)drag.current=null;return}
    g.active=true;dragged.current=g.id;e.preventDefault()
    if(!g.resize){
      const hits=typeof document.elementsFromPoint==='function'?document.elementsFromPoint(e.clientX,e.clientY):[]
      if(commit&&g.initial.size===1&&assign45(projectPlacements(doc).get(g.id)?.get('deskRef'),hits.map(h=>h.closest('[data-desk="Task"]')).find(Boolean))){discard();return}
      const moving=cards.find(c=>c.id===g.id),source=moving&&boardSource(all,moving)
      const canonicalLink:BoardLink|undefined=overview&&g.initial.size===1&&source?(source.kind==='asset'?{key:source.key,sceneId:source.scopeScene}:source.kind==='folder'||source.kind==='list'?{key:'@shortcut',ids:[source.id]}:source.kind==='reference'?{key:source.key,imageId:source.imageId}:undefined):undefined
      const freeformTab=hits.map(h=>h.closest<HTMLElement>('[data-drop-freeform]')).find(Boolean)
      if(commit&&freeformTab&&canonicalLink&&!freeformTab.dispatchEvent(new CustomEvent('cutroom-place-freeform',{bubbles:true,cancelable:true,detail:{doc,link:canonicalLink}}))){discard();return}
      const dropEl=hits.map(h=>h.closest<HTMLElement>('[data-mood-folder-drop]')).find(el=>el&&el.closest('.project-mood-board')?.getAttribute('data-board-project')===doc.guid&&!g.initial.has(el.dataset.boardEntry||'')&&(el.dataset.moodFolderDrop!==folder||!pane.current?.contains(el)))
      const target=dropEl&&!entersOwnBoard(all,new Set(g.initial.keys()),dropEl.dataset.moodFolderDrop||'')?dropEl:null
      markTarget(target?.classList.contains('pm-card')?target:null)
      if(commit){
        if(g.initial.size===1&&!target){
          const card=Array.from(canvas.current?.querySelectorAll<HTMLElement>(':scope > [data-board-entry]')||[]).find(el=>el.dataset.boardEntry===g.id)
          if(dropOutsideArtworkBoard(card,canvas.current,e.clientX,e.clientY)){discard();return}
        }
        if(target){
          const other=target.closest('.project-mood-board')?.querySelector<HTMLElement>('.pm-canvas'),r=other?.getBoundingClientRect(),zoom=Number(other?.dataset.moodScale)||1
          const at=target.classList.contains('pm-scroll')&&r?{x:Math.max(0,(e.clientX-r.left)/zoom),y:Math.max(0,(e.clientY-r.top)/zoom)}:undefined
          const destination=target.dataset.moodFolderDrop||'',outside=target.closest('.project-mood-board')!==pane.current
          if(canonicalLink&&outside)receiveBoardLink(doc,at||nextBoardSlot(all.filter(c=>c.folder===destination)),canonicalLink,destination)
          else transfer(g.initial.keys(),destination,at)
          discard();return
        }
      }
    }
    if(g.resize){
      const width=limit(g.width+dx,112,1200)
      const height=g.height===undefined?undefined:limit(g.height+dy,82,1400)
      if(commit)updatePositions(doc,new Map([[g.id,g.initial.get(g.id)!]]),width,height);else resize({id:g.id,width,height})
    }else{
      const delta=snap&&!e.altKey?snapBoardDelta(g.boxes.filter(b=>g.initial.has(b.id)),g.boxes.filter(b=>!g.initial.has(b.id)),dx,dy,6/scale,g.lock):{x:dx,y:dy}
      if(!snap||e.altKey)g.lock={}
      const next=moveSelected(g.initial,delta.x,delta.y)
      if(commit)updatePositions(doc,next)
      else setPreview(prev=>{const last=prev.get(g.id),current=next.get(g.id);return last&&current&&last.x===current.x&&last.y===current.y?prev:next})
    }
    if(commit){markTarget(null);drag.current=null;setPreview(new Map());resize(null)}
  }
  function discard(){markTarget(null);drag.current=null;pan.current=null;setPreview(new Map());resize(null)}
  function isolated(change:()=>void){if(readOnly)return;undoManager?.stopCapturing();try{change()}finally{undoManager?.stopCapturing()}}
  function remove(ids=selected.map(c=>c.id)){isolated(()=>deleteBoardPlacements(doc,ids));selection.clear()}
  function duplicate(){if(!readOnly&&selected.length)selection.replace(duplicatePlacements(doc,selected))}
  function addLinkToList(id:string,link:BoardLink){
    if(readOnly)return
    if(link.key==='@department')addBoardListEntries(doc,id,groupMembers(doc,link.department,link.sceneId,link.stageFilter).map(a=>({key:a.key,sceneId:link.sceneId})))
    else if(link.key==='@placements'){
      const rows=all.filter(c=>link.ids?.includes(c.id))
      addBoardListEntries(doc,id,rows.flatMap<string|BoardLink>(c=>c.kind==='note'?[c.text]:c.kind==='asset'||c.kind==='reference'?[{key:c.key,imageId:c.imageId||undefined,sceneId:c.scopeScene}]:[]))
    }else addBoardListEntries(doc,id,[link])
  }
  function align(layout:BoardArrangement,group=selected){
    const measured=new Map<string,number>()
    for(const el of canvas.current?.querySelectorAll<HTMLElement>(':scope > [data-board-entry]')||[])if(el.offsetHeight)measured.set(el.dataset.boardEntry!,el.offsetHeight)
    isolated(()=>arrangeBoardCards(doc,group,layout,measured));showArrange(false)
  }
  function zoomAt(next:number,client?:Point){
    const s=scroll.current;if(!s)return
    const z=limit(Math.round(next*100)/100,.25,2),r=s.getBoundingClientRect(),x=client?client.x-r.left:s.clientWidth/2,y=client?client.y-r.top:s.clientHeight/2
    const px=(s.scrollLeft+x)/scale,py=(s.scrollTop+y)/scale
    zoom(z);requestAnimationFrame(()=>{s.scrollLeft=px*z-x;s.scrollTop=py*z-y})
  }
  useEffect(()=>{
    const el=scroll.current;if(!el)return
    function wheel(e:WheelEvent){
      if((e.target as Element).closest('.pm-job-results,.pm-list-body,.pm-job-list,.pm-inline-edit,.art-caption-editor,.pm-note,.board-exploded'))return
      if(!isEditing(e.target)&&!e.shiftKey){e.preventDefault();zoomAt(scale*(e.deltaY<0?1.12:1/1.12),coords(e))}}
    el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel)
  },[scale])
  const links:{title:string;category:string;link:BoardLink;image?:ImageRef}[]=[]
  if(library||creator==='item'){
    if(!listTarget)for(const c of all){if(c.kind==='folder'||c.kind==='list')links.push({title:folderTitle(c,titles,doc),category:c.kind==='folder'?'Folder shortcut':'List shortcut',link:{key:'@shortcut',ids:[c.id]}})}
    for(const item of inventory.values())links.push({title:item.category==='Cast'?presentationName(item.name):displayAssetName(item.category,item.name),category:item.category,link:{key:item.key},image:assetCover(doc,item.key)})
    for(const image of artworkById(doc).values())links.push({title:image.title||image.name,category:image.owner==='@dream'?'Dreamboard':'Artwork',link:{key:image.owner,imageId:image.id},image})
  }
  const filtered=links.filter(l=>(l.title+' '+l.category).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  const width=Math.max(1500,...cards.map(c=>(preview.get(c.id)?.x??c.x)+(resizing?.id===c.id?resizing.width:c.width)+520))
  const height=Math.max(1120,...cards.map(c=>(preview.get(c.id)?.y??c.y)+Math.max(650,(resizing?.id===c.id?resizing.height:heights.get(c.id)||c.height)||0,c.width*1.7)))
  return <section ref={pane} className="project-mood-board" data-board-project={doc.guid} data-board-mode={overview||'Freeform'} aria-label="Project moodboard">
    {overview==='Scenes'&&<SummaryColumnSource doc={doc} readOnly={readOnly}/>} {overview&&<OverviewTools mode={folder===baseFolder?overview:'Departments'} depth={detail.depth} changeDepth={depth=>setDetail(d=>({depth,reset:d.reset+1}))} view={itemView} changeView={setItemView} readOnly={readOnly} arrange={direction=>{
      const measured=new Map([...canvas.current?.querySelectorAll<HTMLElement>(':scope > [data-board-entry]')||[]].map(el=>[el.dataset.boardEntry||'',el.offsetHeight||180]))
      isolated(()=>arrangeOverview(doc,folder,cards,direction,Math.max(1,Math.min(8,Math.floor(((scroll.current?.clientWidth||960)/scale-30)/305))),measured))
    }}/>}
    <header className="pm-toolbar" role="toolbar" aria-label="Board tools" aria-orientation="vertical">
      {!readOnly&&<><div className="pm-tool-group" role="group" aria-label="Create on board">
        <button title="Pan board" aria-label="Pan board" aria-pressed={!marquee} onClick={()=>selectTool(false)}><Hand size={16}/></button>
        <button title="Select an area" aria-label="Select an area" aria-pressed={marquee} onClick={()=>selectTool(true)}><BoxSelect size={16}/></button>
        <button title="Connection nodes" aria-label="Connection nodes" aria-pressed={nodes} onClick={()=>toggleNodes(!nodes)}><GitFork size={16}/></button>
        {toolButton('slot')}
          {!overview&&imagePolicy&&<GenerateButton create={()=>{
            const id=placeGenerator(doc,freeSpace(2),folder)
            configure(null);selection.replace([id]);bringForward(id)
            requestAnimationFrame(()=>canvas.current?.querySelector('[data-board-entry="'+id+'"]')?.scrollIntoView({block:'nearest',inline:'nearest'}))
          }}/>}
          {(['note','list','folder','frame'] as const).map(toolButton)}
        <button type="button" className="pm-tasks-tool" aria-label="Task list" title="Task list" aria-expanded={taskPicker} onClick={()=>{configure(null);setLibrary(false);pickTask(!taskPicker)}}><ListTodo size={17}/></button></div>
        <input ref={input} hidden type="file" multiple accept={imageAccept} aria-label="Add images to project moodboard" onChange={e=>{const files=Array.from(e.currentTarget.files||[]);void importImages(files,freeSpace(files.length),folder,imageTarget.current);imageTarget.current='';e.currentTarget.value=''}}/>
        <div className="pm-tool-group" role="group" aria-label="Bring in items">{toolButton('item')}{toolButton('populate')}</div>
        {cards.length>1&&<button type="button" aria-label="Auto arrange board" title="Auto arrange board" onClick={()=>{
          const width=(scroll.current?.clientWidth||900)/scale
          const columns=Math.max(1,Math.min(Math.ceil(Math.sqrt(cards.length)),Math.floor(width/(Math.max(120,...cards.map(c=>c.width))+12))))
          align({direction:'grid',columns},cards)
        }}><AlignVerticalJustifyStart size={16}/></button>}
        {!!selected.length&&<div className="pm-selection-tools"><button type="button" title="Duplicate selection" aria-label="Duplicate selection" onClick={duplicate}><Copy size={15}/></button>
          {selected.length>1&&<button type="button" title="Arrange selection" aria-label="Arrange selection" aria-expanded={arrangeSelection} onClick={()=>showArrange(!arrangeSelection)}><AlignVerticalJustifyStart size={15}/></button>}
          <label className="pm-move" title="Move to folder"><FolderInput size={15}/><select aria-label="Move selection to folder" value="" onChange={e=>{if(e.target.value)transfer(selected.map(c=>c.id),e.target.value==='@root'?'':e.target.value)}}>
            <option value="">Move to…</option>{folder&&<option value="@root">Moodboard</option>}
            {folders.filter(f=>f.id!=='board-overview:sources'&&f.id!==folder&&!folderChain(all,f.id).some(p=>selection.selected.has(p.id))).map(f=><option value={f.id} key={f.id}>{folderChain(all,f.id).map(c=>folderTitle(c,titles,doc)).join(' / ')}</option>)}</select></label>
          <button type="button" title="Delete selected placements" aria-label="Delete selection" onClick={()=>remove()}><Trash2 size={15}/></button></div>}</>}
      {!readOnly&&<div className="pm-tool-group pm-board-controls" role="group" aria-label="Board controls"><BoardUndoControls manager={undoManager}/><button type="button" className="pm-snap" aria-label="Snap cards" title={snap?'Snap on · click for free movement':'Snap off · click to align near other cards'} aria-pressed={snap} onClick={()=>setSnap(!snap)}><Magnet size={17}/></button>
        <button type="button" className="pm-clear" title={currentFolder&&folder!==baseFolder?'Empty folder':'Clear board'} aria-label={currentFolder&&folder!==baseFolder?'Empty folder':'Clear board'} disabled={!cards.length} onClick={()=>setClearing(folder)}><Trash2 size={17}/></button></div>}
      <div className="pm-zoom"><button aria-label="Zoom out" disabled={scale<=.25} onClick={()=>zoomAt(scale-.25)}><Minus size={14}/></button>
        <button title="Reset zoom" onClick={()=>zoomAt(1)}>{Math.round(scale*100)}%</button><button aria-label="Zoom in" disabled={scale>=2} onClick={()=>zoomAt(scale+.25)}><Plus size={14}/></button></div>
    </header>
        {library&&!readOnly&&<div ref={picker} className="pm-picker"><input aria-label="Find an item or reference" autoFocus value={query} placeholder="Find an item or reference" onChange={e=>search(e.target.value)}/>
          <div>{filtered.map(({link,title,category,image})=><button type="button" key={JSON.stringify(link)} onClick={()=>{if(listTarget){addLinkToList(listTarget,link);setLibrary(false);setListTarget('')}else place(link)}}>
            {image&&<FramedPhoto doc={doc} image={image} fit="cover" alt=""/>}<span>{title}<small>{category}</small></span></button>)}
            {!filtered.length&&<p>No matching items</p>}</div></div>}
    {arrangeSelection&&selected.length>1&&!readOnly&&<form className="board-populate-form" onSubmit={e=>{e.preventDefault();align(arrangement)}}><ArrangementFields value={arrangement} change={setArrangement}/><button type="submit">Arrange selection</button><button type="button" onClick={()=>showArrange(false)}>Cancel</button></form>}
    {clearing!==null&&!readOnly&&<div className="board-clear-prompt" role="group" aria-label="Confirm clearing board"><span>{clearing?'Empty this folder and its subfolders?':'Clear all cards and folders from this board?'}</span><button type="button" onClick={()=>{isolated(()=>clearBoard(doc,clearing));selection.clear();setClearing(null);setStatus('Board cleared.')}}>Clear placements</button><button type="button" onClick={()=>setClearing(null)}>Cancel</button></div>}
    {creator&&!readOnly&&<BoardCreatorSettings key={creator} doc={doc} kind={creator} settings={settings} change={setSettings} titles={titles} items={links}
      create={()=>createAt({kind:creator,settings})} close={()=>configure(null)} frameSelection={selected.some(c=>c.kind!=='frame')?()=>makeFrame(selected):undefined}/>}
    {deptDrop&&!readOnly&&<DepartmentDropOptions anchor={deptDrop.anchor} name={departmentName(doc,deptDrop.link.department!)} count={groupMembers(doc,deptDrop.link.department,deptDrop.link.sceneId,deptDrop.link.stageFilter).length} scene={titles.get(deptDrop.link.sceneId||'')?.split(' · ')[0]}
      close={()=>setDeptDrop(null)} choose={(layout,order)=>{const result=receiveBoardLink(doc,deptDrop.at,deptDrop.link,deptDrop.folder,layout,order);if(result&&folder===deptDrop.folder){selection.replace([result]);bringForward(result)}setDeptDrop(null)}}/>}
    {taskPicker&&!readOnly&&<TaskChooser close={()=>pickTask(false)} add={item=>{
      isolated(()=>{
        const id=placeCard(doc,freeSpace(),undefined,item.name,item.kind==='Task'?230:292,folder)
        const row=projectPlacements(doc).get(id)
        row?.set('deskRef',item)
        if(item.kind==='Task list')row?.set('height',320)
        selection.replace([id]);bringForward(id)
        requestAnimationFrame(()=>canvas.current?.querySelector<HTMLElement>('[data-board-entry="'+CSS.escape(id)+'"]')?.scrollIntoView({block:'nearest',inline:'nearest'}))
      })
      pickTask(false)
    }}/>}
    <nav className="pm-path" aria-label="Board folders"><FolderTree size={16}/><button className="pm-search" onClick={()=>parent.qStudio.search()}>Search & drag</button><button title="Share board" aria-label="Share board" onClick={()=>shareCard('',currentFolder?.text||'Mood board')}><Share2 size={14}/></button>{directory&&<span className="pm-directory">{String(doc.getMap('meta').get('title')||'Screenplay')} › {sceneScope?(titles.get(sceneScope)||'Scene')+' › ':''}</span>}{overview&&folderTrail.length>0&&<button type="button" aria-label="Back to previous board" onClick={()=>{navigate(folderTrail[folderTrail.length-1]);setFolderTrail(path=>path.slice(0,-1))}}>‹ Back</button>}{back&&<button type="button" onClick={back}>‹ {backLabel||'Department board'}</button>}<button type="button" data-mood-folder-drop={base?.id||''} onDragOver={e=>{if(!readOnly&&e.dataTransfer.types.includes(boardDragType))e.preventDefault()}}
      onDrop={e=>{const link=readBoardDrag(e.dataTransfer,doc);if(!readOnly&&link){e.preventDefault();place(link,nextBoardSlot(all.filter(c=>c.folder===(base?.id||''))),'',base?.id||'',coords(e))}}} onClick={()=>{navigate(base?.id||'');setFolderTrail([])}}>{base?folderTitle(base,titles,doc):'Moodboard'}</button>
      {!overview&&shortcutReturn&&fullRoute.some(p=>p.id===shortcutReturn.board)&&<button type="button" title="Return to the board containing the shortcut" onClick={()=>{navigate(shortcutReturn.from);setShortcutReturn(null)}}>Back to shortcut</button>}
      {route.map(f=><span key={f.id}>› <button type="button" data-mood-folder-drop={f.id} aria-current={f.id===folder?'page':undefined}
        onDragOver={e=>{if(!readOnly&&e.dataTransfer.types.includes(boardDragType))e.preventDefault()}} onDrop={e=>{const link=readBoardDrag(e.dataTransfer,doc);if(!readOnly&&link){e.preventDefault();place(link,nextBoardSlot(all.filter(c=>c.folder===f.id)),'',f.id,coords(e))}}}
        onClick={()=>navigate(f.id)}>{folderTitle(f,titles,doc)}</button></span>)}
      {currentFolder&&folder!==baseFolder&&!readOnly&&!isOverviewRoot(folder)&&!boardDepartmentScope(folder)&&!currentFolder.sourceScene&&<button type="button" aria-label="Rename current folder" title="Rename folder" onClick={()=>nameDialog(folder)}><Pencil size={13}/></button>}{folderForm===folder&&folder&&!readOnly&&editName('folder')}</nav>
    {status&&<p className="pm-status" role="status">{status}<button aria-label="Dismiss status" onClick={()=>setStatus('')}><X size={12}/></button></p>}
    {error&&<p role="alert">{error} <button aria-label="Dismiss" onClick={()=>report('')}><X size={13}/></button></p>}
    <div onContextMenu={e=>{if(!(e.target as Element).closest('button,input,textarea,[data-board-entry]')){e.preventDefault();shareCard('',currentFolder?.text||'Mood board')}}} className="pm-scroll"  data-mood-folder-drop={folder} ref={scroll} data-over={over||undefined} onDragOver={e=>{if(!readOnly&&(e.dataTransfer.types.includes('application/x-desk')||e.dataTransfer.types.includes(boardCreatorType)||e.dataTransfer.types.includes(boardDragType)||e.dataTransfer.types.includes('Files')||e.dataTransfer.types.includes('text/uri-list')||e.dataTransfer.types.includes('text/plain'))){e.preventDefault();e.dataTransfer.dropEffect='copy';hover(true);markTarget((e.target as HTMLElement).closest<HTMLElement>('.pm-card[data-mood-folder-drop]'))}}}
      onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null)){markTarget(null);hover(false)}}}
      onDrop={e=>{markTarget(null);hover(false);if(readOnly)return
        const encoded=e.dataTransfer.getData('application/x-desk')
        if(encoded){
          e.preventDefault();e.stopPropagation()
          let ref;try{ref=JSON.parse(encoded)}catch{return}if(!ref?.kind)return
          if(assign45(ref,(e.target as HTMLElement).closest('[data-desk="Task"]')))return
          if(ref.assetKey&&ref.scope===parent.qStudio.scope){place({key:ref.assetKey},point(e));return}
          const at=point(e),id=placeCard(doc,{x:Math.max(0,at.x-114),y:Math.max(0,at.y-30)},undefined,ref.name,228,folder)
          projectPlacements(doc).get(id)?.set('deskRef',{name:ref.name,id:ref.id,kind:ref.kind,scope:ref.scope||''})
          return
        }
        const at=point(e),tool=readCreatorDrag(e.dataTransfer,doc)
        if(tool){e.preventDefault();e.stopPropagation();createAt(tool,at);return}
        const linked=readBoardDrag(e.dataTransfer,doc),files=clipboardImages(e.dataTransfer),documents=boardDocumentDrop(e.dataTransfer)
        if(!linked&&!files.length&&!documents.files.length&&!documents.addresses.length)return
        e.preventDefault();e.stopPropagation()
        const node=(e.target as HTMLElement).closest<HTMLElement>('[data-board-entry]'),placement=cards.find(c=>c.id===node?.dataset.boardEntry),hit=placement&&boardSource(all,placement)
        const dest=hit?.kind==='folder'?hit.id:folder,position=hit?.kind==='folder'?nextBoardSlot(all.filter(c=>c.folder===dest)):at
        if(linked){if(linked.key==='@shortcut'){place(linked,position,'',dest,coords(e));return}if(hit?.kind==='list'){addLinkToList(hit.id,linked);return}if(hit&&attachLink(hit,linked))return;place(linked,position,'',dest,coords(e))}
        else{
          if(files.length)void importImages(files,position,dest,hit?.kind==='asset'||hit?.kind==='slot'?hit.id:'')
          if(documents.files.length||documents.addresses.length){
            let n=files.length
            const canWrite=()=>uploadTicket.current.doc===doc&&!uploadTicket.current.readOnly&&!doc.isDestroyed
            void importBoardDocuments(doc,documents,canWrite,ref=>{
              if(hit&&attachLink(hit,ref)){setStatus('Reference linked.');return}
              if(hit?.kind==='list'){addLinkToList(hit.id,ref);return}
              place(ref,inBoardRow(position,n++,212),'',dest)
            }).then(failed=>{if(failed.length&&canWrite())report('Could not add '+failed.join(', '))})
          }
        }
      }}>
      <div className="pm-canvas" data-select-tool={marquee||undefined} data-mood-scale={scale} role="region" aria-label="Moodboard canvas" ref={canvas} tabIndex={0} style={{width:width*scale,height:height*scale,backgroundSize:20*scale+'px '+20*scale+'px'}}
        onPointerDown={e=>{if(!isEditing(e.target)&&!(e.target as Element).closest('.pm-note-tools,.art-caption-editor')&&isEditing(document.activeElement))(document.activeElement as HTMLElement).blur();if(e.altKey||e.button===1||e.button===0&&!e.shiftKey&&!marquee&&!frameTool&&!(e.target as Element).closest('[data-board-entry],button,input,textarea,select')){e.preventDefault();e.currentTarget.setPointerCapture?.(e.pointerId);pan.current={pointer:e.pointerId,start:coords(e),scroll:{x:scroll.current!.scrollLeft,y:scroll.current!.scrollTop}}}
          else selection.handlers.onPointerDown(e)}}
        onPointerMove={e=>{lastPoint.current=point(e);const p=pan.current
          if(p&&p.pointer===e.pointerId){scroll.current!.scrollLeft=p.scroll.x+p.start.x-e.clientX;scroll.current!.scrollTop=p.scroll.y+p.start.y-e.clientY}
          else if(drag.current)motion(e);else selection.handlers.onPointerMove(e)}}
        onPointerUp={e=>{if(pan.current){pan.current=null;return}if(drag.current)motion(e,true);else{selection.handlers.onPointerUp(e);if(frameTool&&selection.marquee)makeFrame(selected)}}}
        onPointerCancel={e=>{discard();selection.handlers.onPointerCancel(e)}} onLostPointerCapture={e=>{if(e.target===e.currentTarget)selection.handlers.onLostPointerCapture(e)}}
        onCopy={e=>{if(isEditing(e.target)||!selected.length)return;e.preventDefault();e.clipboardData.setData(copyType,JSON.stringify({project:doc.guid,ids:selected.map(c=>c.id)}));e.clipboardData.setData('text/plain',selected.map(c=>c.text||inventory.get(c.key)?.name||'Reference').join('\n'))}}
        onPaste={e=>{if(readOnly||isEditing(e.target))return
          const at=lastPoint.current||insertAt(),files=clipboardImages(e.clipboardData)
          if(files.length){e.preventDefault();void importImages(files,at);return}
          const data=e.clipboardData.getData(copyType)
          if(data){e.preventDefault();try{const saved=JSON.parse(data);if(saved.project===doc.guid&&Array.isArray(saved.ids)){const copies=all.filter(c=>saved.ids.includes(c.id));selection.replace(duplicatePlacements(doc,copies,at,folder))}}catch{};return}
          const docs=boardDocumentDrop(e.clipboardData)
          if(docs.files.length||docs.addresses.length){
            e.preventDefault();let n=0
            const writable=()=>uploadTicket.current.doc===doc&&!uploadTicket.current.readOnly&&!doc.isDestroyed
            void importBoardDocuments(doc,docs,writable,link=>place(link,inBoardRow(at,n++,212))).then(failed=>{if(failed.length&&writable())report('Could not add '+failed.join(', '))})
            return
          }
          const text=e.clipboardData.getData('text/plain');if(text.trim()){e.preventDefault();place(undefined,at,text)}
        }}
        onKeyDown={e=>{if(readOnly||isEditing(e.target))return
          const mod=e.ctrlKey||e.metaKey,key=e.key.toLowerCase()
          if(mod&&key==='z'&&undoManager){e.preventDefault();e.stopPropagation();if(e.shiftKey)undoManager?.redo();else undoManager?.undo()}
          else if(mod&&key==='y'&&undoManager){e.preventDefault();e.stopPropagation();undoManager.redo()}
          else if(mod&&key==='a'){e.preventDefault();selection.replace(cards.map(c=>c.id))}
          else if(mod&&key==='d'){e.preventDefault();duplicate()}
          else if(mod&&key==='g'){e.preventDefault();if(e.shiftKey)remove(selected.filter(c=>c.kind==='frame').map(c=>c.id));else makeFrame(selected)}
          else if(key==='delete'||key==='backspace'){e.preventDefault();remove()}
          else if(key==='escape'){setExploded('');selection.clear();chooseFrame(false);setStatus('')}
          else if(['arrowleft','arrowright','arrowup','arrowdown'].includes(key)&&selected.length){
            e.preventDefault();const n=e.shiftKey?20:2;updatePositions(doc,moveSelected(new Map(cards.filter(c=>selectedWithMembers.has(c.id)).map(c=>[c.id,c])),key==='arrowleft'?-n:key==='arrowright'?n:0,key==='arrowup'?-n:key==='arrowdown'?n:0))
          }
        }}>
        {!cards.length&&<div className="pm-empty" data-board-background="">{readOnly?'No moodboard items':'Drop artwork or drag an item from a production sheet or inspector.'}</div>}
        {cards.map(placement=>{
          const source=boardSource(all,placement),shortcut=placement.kind==='shortcut'
          const c=shortcut&&source?{...source,id:placement.id,folder:placement.folder,x:placement.x,y:placement.y,width:placement.width,height:placement.height}:placement
          const sourceId=source?.id||c.id
          const asset=inventory.get(c.key),image=cardImage(c),scriptScenes=asset?.category==='Scene'&&c.kind==='asset'?screenplayLayout(doc).scenes:[],sceneProxy=scriptScenes.find(s=>s.id===asset?.id),contents=c.kind==='folder'?children.get(sourceId)||[]:[]
          const covers:ImageRef[]=[]
          for(const item of contents){const ref=cardImage(item);if(ref&&!covers.some(i=>i.id===ref.id))covers.push(ref);if(covers.length===4)break}
          if(!covers.length&&c.kind==='folder'&&c.department){
            const scoped=c.scopeScene?(visualInventory(doc).byScene.get(c.scopeScene)||[]):inventory.values()
            for(const a of scoped)if(a.category===c.department){const art=assetCover(doc,a.key);if(art&&!covers.some(ref=>ref.id===art.id))covers.push(art);if(covers.length===4)break}
          }
          const name=c.kind==='generator'?'Generate image':c.key===documentBoardKey?(clipPresentation(doc,c.imageId)?.title||'Document reference'):c.kind==='snapshot'?c.text||'Snapshot':c.kind==='shortcut'?'Source unavailable':c.kind==='list'?c.text||(c.department?departmentName(doc,c.department):'List'):c.kind==='frame'?c.text||'Frame':c.kind==='slot'?c.text||'Image slot':c.kind==='folder'?(c.department?c.text||departmentName(doc,c.department):folderTitle(c,titles,doc)):c.kind==='reference'?c.text||image?.title||image?.name||c.fallback||'Unavailable image':asset?(asset.category==='Cast'?presentationName(asset.name):displayAssetName(asset.category,asset.name)):c.fallback||(c.kind==='note'?'Note':'Unavailable item')
          let pos=preview.get(c.id)||c,w=resizing?.id===c.id?resizing.width:c.width
          let h=resizing?.id===c.id?resizing.height:c.height
          if(c.kind==='frame'){
            const members=cards.filter(m=>m.frame===c.id)
            if(members.length){
              const boxes=members.map(m=>({...preview.get(m.id),x:preview.get(m.id)?.x??m.x,y:preview.get(m.id)?.y??m.y,width:resizing?.id===m.id?resizing.width:m.width,height:heights.get(m.id)||m.height||140}))
              const x=Math.max(0,Math.min(...boxes.map(b=>b.x))-12),y=Math.max(0,Math.min(...boxes.map(b=>b.y))-32)
              pos={x,y};w=Math.max(...boxes.map(b=>b.x+b.width))+12-x;h=Math.max(...boxes.map(b=>b.y+b.height))+12-y
            }else h=80
          }
          const stored=projectPlacements(doc).get(c.id),desk=stored?.get('deskRef'),fill=stored?.get('fill')
          const minOnly=c.kind==='generator'||c.kind==='reference'&&!!image||c.kind==='asset'&&!!image||c.kind==='note'&&!desk
          linkBoxes.set(c.id,{x:pos.x,y:pos.y,width:c.kind==='frame'?w:widths.current.get(c.id)||w,height:c.kind==='frame'?h:heights.get(c.id)||h||120})
          return <article key={c.id} data-desk={desk?.kind} data-edge={pos.y<44||undefined} onContextMenu={e=>{
            if(isEditing(e.target))return
            e.stopPropagation();e.preventDefault();shareCard(c.id,desk?.name||c.text||name)
          }} data-cutout={!!projectPlacements(doc).get(c.id)?.get("cutout")||undefined} data-board-entry={c.id} data-art-item={asset?.key} data-art-doc={doc.guid} aria-label={name} data-exploded={exploded===c.id||undefined} data-shortcut={shortcut||undefined} data-selected={selection.selected.has(c.id)||undefined} data-kind={c.kind} data-presentation={c.presentation} data-blank={c.kind==='asset'&&!image||undefined} data-folder-sized={c.kind==='folder'&&(resizing?.id===c.id||!!c.height)||undefined} data-mood-folder-drop={c.kind==='folder'?sourceId:sceneProxy&&overview?'board-scene:'+sceneProxy.id:undefined} data-front={front===c.id||undefined} data-moving={preview.has(c.id)||undefined}
            className="pm-card" style={{left:pos.x*scale,top:pos.y*scale,width:w,height:minOnly?undefined:h,minHeight:minOnly?h:undefined,backgroundColor:fill||(desk?.kind==="Task"?"#fff1b7":undefined),...(c.kind==='folder'?{'--folder-color':String(projectPlacements(doc).get(sourceId)?.get('color')||'#e9ba65')}:{}),transform:'scale('+scale+')'}}
            onPointerDown={e=>start(e,c)}
            onClick={e=>{if(e.shiftKey||e.ctrlKey||e.metaKey||(e.target as Element).closest('button,input,textarea,select'))return
              if(c.kind==='list')window.dispatchEvent(new CustomEvent('cutroom-board-list',{detail:{id:sourceId,doc}}));else if(sceneProxy)inspectScene?.(sceneProxy.id);else if(c.kind==='asset'&&asset)open(c.key,c.scopeScene||currentFolder?.sourceScene||currentFolder?.scopeScene);else if(c.kind==='reference'&&image){if(asset)open(asset.key,c.scopeScene);else inspectImage(image,c.scopeScene)}}}
            onDoubleClick={e=>{if(c.kind==='folder'&&!(e.target as Element).closest('button,input,textarea,select,[data-board-control]'))enterLinkedFolder(sourceId,shortcut)}}
            onClickCapture={e=>{if(e.detail&&dragged.current===c.id){e.preventDefault();e.stopPropagation();dragged.current=''}}}>
            {image&&c.presentation!=='sticker'&&<FramedPhoto doc={doc} image={image} className="pm-art" fit="cover" draggable={false} alt={name}/>}
            {shortcut&&<ShortcutMark/>}
            {nodes&&!readOnly&&['top','right','bottom','left'].map(side=><button type="button" key={side} data-connect={c.id} data-side={side} className="pm-node" data-board-control="" title="Drag to another card to connect" aria-label={'Connect '+name+' from '+side}/>)}
            {c.kind==='snapshot'&&frozenCard(doc,c.id)?.image&&<img className="board-frozen-image" src={frozenCard(doc,c.id)?.image} alt="" draggable={false}/>}
            <div className="pm-card-actions">
              {parent.qStudio?.portalMood&&projectPlacements(doc).get(c.id)?.has('portalSource')&&
                <button title="Open project source" onClick={()=>parent.qStudio.openProjectCard(c.id,null,'Open')}>Open source</button>}
              {parent.qStudio?.portalMood&&image?.src&&studioMedia(image.src)&&(!process.env.KHP_AUTH||parent.qStudio.openProjectCard)&&
                <button title="Picture breakdown" onClick={()=>parent.qStudio.openProjectCard(null,c.id,'Breakdown',image.src)}>Breakdown</button>}
              <button type="button" title="Share" aria-label={'Share '+name} onClick={()=>shareCard(c.id,desk?.name||c.text||name)}><Share2 size={14}/></button>
              {source&&['list','folder','asset','reference'].includes(c.kind)&&<BoardShortcutControls released={doc.getMap('releasedBoardContents').has(placement.id)} release={!readOnly&&c.kind==='folder'&&(contents.length||doc.getMap('releasedBoardContents').has(placement.id))?()=>isolated(()=>selection.replace(toggleReleasedFolder(doc,placement))):undefined}
                cutout={!readOnly&&image?async()=>{try{
                  const src=await storeRaster(await boardCutout(image.src))
                  if(uploadTicket.current.doc!==doc||uploadTicket.current.readOnly||doc.isDestroyed||!projectPlacements(doc).has(c.id))return
                  isolated(()=>{const target=projectPlacements(doc).get(c.id)!,dest=String(target.get('folder')||''),ref=storeImage(doc,boardImageOwner,src,name+' cutout','Concept')
                    const id=placeCard(doc,{x:Number(target.get('x')||0)+c.width+12,y:Number(target.get('y')||0)},{key:boardImageOwner,imageId:ref},'',c.width,dest)
                    projectPlacements(doc).get(id)?.set('cutout',true);selection.replace([id])})
                }catch{report('Could not separate the subject. Try an image with a plain background.')}}:undefined} doc={doc} card={placement} source={source} name={name} cards={all} titles={titles} readOnly={readOnly} expandable={c.kind==='list'||c.kind==='folder'||asset?.category==='Scene'||(c.kind==='asset'&&!!image)} expanded={exploded===c.id} toggle={()=>{bringForward(c.id);setExploded(exploded===c.id?'':c.id)}} select={id=>{selection.replace([id]);bringForward(id)}} isolate={isolated}/>}
              {image&&<button aria-label={'Expand '+name} onClick={()=>examine(image)}><Expand size={14}/></button>}
              {image&&!readOnly&&<ArtworkBindingHandle doc={doc} image={image} scene={c.scopeScene||currentFolder?.sourceScene||currentFolder?.scopeScene}/>}
              {image&&<PhotoFrameControl doc={doc} image={image} readOnly={readOnly}/>}

              {image&&<button title="Information"  aria-label={'Information about '+name} onClick={()=>inspectImage(image,c.scopeScene||currentFolder?.sourceScene||currentFolder?.scopeScene)}><Info size={14}/></button>}
              {!readOnly&&<button title={c.kind==='folder'&&!shortcut?'Remove folder from this board':c.kind==='frame'?'Remove frame and keep cards':'Remove from this board'} aria-label={'Remove '+name+' from board'} onClick={()=>remove([c.id])}><Trash2 size={14}/></button>}</div>
            <div className="pm-side-actions" data-board-control="">
              <ArtReaction doc={doc} imageId={c.presentation==='sticker'?(c.imageId||c.key||c.id):image?.id||c.id} name={name} readOnly={readOnly}/>
              <BoardCardFeedback doc={doc} title={c.kind==='note'?c.text||'Note':name} readOnly={readOnly}
                sourceCard={{shared36:true,card:c.id,imageId:image?.id||'',board:baseFolder.startsWith('desk/')?baseFolder.slice(5):'main',folder,boardMode:overview||'Freeform',name:name||'Mood board'}}
                scope={process.env.KHP_AUTH&&parent.qStudio.portalMood?{kind:'project',boardCardId:c.id}:image&&c.kind==='reference'?{kind:'image',imageId:image.id,sceneId:c.scopeScene}:asset?{kind:'asset',assetKey:asset.key}:{kind:'project',boardCardId:c.id}}/>
            </div>
            {c.kind==='reference'&&c.key===documentBoardKey?<ClipPreview doc={doc} id={c.imageId} readOnly={readOnly}/>:c.presentation==='sticker'?<BoardTextSticker doc={doc} asset={asset} image={c.kind==='reference'?image:undefined} name={name} scene={c.scopeScene} readOnly={readOnly}
              open={()=>{if(c.kind==='reference'&&image)inspectImage(image,c.scopeScene);else if(asset)open(asset.key,c.scopeScene)}}/>:
              sceneProxy&&sceneFace&&folder===baseFolder?sceneFace(sceneProxy.id):sceneProxy&&overview==='Scenes'&&folder===baseFolder?<OverviewScene doc={doc} scene={sceneProxy} number={sceneProxy.number||String(scriptScenes.indexOf(sceneProxy)+1)}
                categories={departmentScope?[departmentScope]:activeDepartments(doc)} view={itemView} depth={detail.depth} reset={detail.reset} inspect={()=>inspectScene?.(sceneProxy.id)} openImage={inspectImage}
                openFolder={(category,scene)=>enterLinkedFolder(departmentCanvasId('mood',category,scene||''))} openSceneFolder={()=>enterLinkedFolder('board-scene:'+sceneProxy.id)}/>:
              sceneProxy?<LiveSceneFace doc={doc} scene={sceneProxy} number={sceneProxy.number||String(scriptScenes.indexOf(sceneProxy)+1)} showCover={false} onInspect={()=>inspectScene?.(sceneProxy.id)}/>:c.kind==='frame'?folderForm===c.id&&!readOnly?editName('frame'):<button type="button" className="pm-frame-title pm-folder-name" aria-label={'Move frame '+name} title="Click to rename · drag to move frame" onClick={e=>{if(!readOnly&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey)nameDialog(c.id)}}><Frame size={13}/>{name}</button>:
              c.kind==='generator'?<ImageGenerator doc={doc} id={c.id} readOnly={readOnly||!!overview} policy={imagePolicy}/>:
              c.kind==='slot'?<><div className="pm-image-slot">{readOnly?<ImagePlus size={25} aria-label="Empty image slot"/>:<button type="button" aria-label="Choose image" title="Choose image" onClick={()=>{imageTarget.current=c.id;input.current?.click()}}><ImagePlus size={25} aria-hidden/></button>}</div><BoardSlotLabel doc={doc} card={c} readOnly={readOnly}/></>:
              c.kind==='snapshot'?<><CardText doc={doc} card={c} readOnly={readOnly} done={()=>{}} dragged={()=>dragged.current===c.id}/><FrozenContents doc={doc} card={c} readOnly={readOnly}/></>:
              c.kind==='list'?<MoodBoardList isolate={isolated} doc={doc} name={name} list={source||c} placement={c} all={all} titles={titles} children={children.get(sourceId)||[]} readOnly={readOnly}
                editingTitle={editingList===c.id} renameTitle={()=>editList(c.id)} finishTitle={()=>editList('')}
                chooseLink={()=>{setListTarget(sourceId);setLibrary(true);search('')}} placed={(n,mode)=>setStatus(n?n+(mode==='stickers'?' text stickers placed.':' cards placed.'):'These entries are already on that board.')}
                openRow={r=>{if(!r.link)return;const image=r.link.imageId&&artworkById(doc).get(r.link.imageId);if(image)inspectImage(image,r.link.sceneId);else if(inventory.has(r.link.key))open(r.link.key,r.link.sceneId)}}/>:
              c.kind==='folder'?<div className="pm-folder-card" title="Double-click to open folder">
              {covers.length>0?<div className="pm-folder-cover" data-count={covers.length}>{covers.map(ref=><FramedPhoto key={ref.id} doc={doc} image={ref} fit="cover" alt="" draggable={false}/>)}</div>:null}
              <div className="pm-folder-label"><ItemSymbolButton doc={doc} listId={sourceId} label={name} category={c.department||'Folders'} readOnly={readOnly}/>{folderForm===sourceId&&!readOnly?editName('folder'):<button className="pm-folder-name" type="button" title={readOnly||c.department?'Open folder':'Click to rename · drag to move folder'} aria-label={(readOnly||c.department?'Open folder ':'Rename folder ')+name} onClick={e=>{if(!e.shiftKey&&!e.ctrlKey&&!e.metaKey){if(readOnly||c.department)enterLinkedFolder(sourceId,shortcut);else nameDialog(sourceId)}}}>{name}</button>}
                {!readOnly&&!c.department&&folderForm!==sourceId&&<button type="button" className="pm-folder-enter" title="Open folder" aria-label={'Open folder '+name} onClick={()=>enterLinkedFolder(sourceId,shortcut)}><FolderOpen size={15}/></button>}</div>
              {contents.length>0&&!c.department&&<small>{contents.length} {contents.length===1?'item':'items'}</small>}</div>:projectPlacements(doc).get(c.id)?.get('deskRef')?<CardReference doc={doc} cardId={c.id} readOnly={readOnly} item={projectPlacements(doc).get(c.id)?.get('deskRef')}/>:c.kind==='note'?<div className="pm-note"><div className="pm-note-title"><CardText doc={doc} card={c} readOnly={readOnly} focused={focusNote===c.id} done={()=>focus('')} dragged={()=>dragged.current===c.id}/>
                </div><BoardNoteDescription doc={doc} id={c.id} readOnly={readOnly}/></div>:
              c.kind==='reference'&&projectPlacements(doc).get(c.id)?.get('slotLabelled')?<BoardSlotLabel doc={doc} card={c} readOnly={readOnly}/>:c.kind==='reference'&&image?<BoardImageText doc={doc} image={image} fallback={image.name} dream={c.key==='@dream'} readOnly={readOnly} wasDragged={()=>dragged.current===c.id} pictureFeedback={false}/>:
                <div className="pm-linked-card">{asset?<BoardAssetIdentity doc={doc} readOnly={readOnly} asset={asset} name={name} open={()=>open(c.key,c.scopeScene||currentFolder?.sourceScene||currentFolder?.scopeScene)} upload={!image&&!readOnly?()=>{imageTarget.current=c.id;input.current?.click()}:undefined}/>:<strong>{name}</strong>}
                  <CardText doc={doc} card={c} readOnly={readOnly} done={()=>{}} dragged={()=>dragged.current===c.id}/>
                  </div>}
            {!readOnly&&c.kind!=='frame'&&<button type="button" className="pm-size" aria-label={'Resize '+name} onPointerDown={e=>{e.stopPropagation();start(e,c,true)}}
              onKeyDown={e=>{const dx=e.key==='ArrowRight'?10:e.key==='ArrowLeft'?-10:0,dy=(e.key==='ArrowDown'?10:e.key==='ArrowUp'?-10:0)
                if(dx||dy){e.stopPropagation();e.preventDefault();updatePositions(doc,new Map([[c.id,c]]),c.width+dx,dy?(c.height||e.currentTarget.parentElement?.offsetHeight||120)+dy:c.height)}}}/>}
            {exploded===c.id&&source&&<ExplodedBoard doc={doc} placement={source} all={all} name={name} retract={()=>setExploded('')} open={openPreview}/>}
          </article>
        })}
        <BoardLinks doc={doc} boxes={linkBoxes} scale={scale} readOnly={readOnly||!nodes} canvas={canvas}/>
        {selection.marquee&&<div className="pm-marquee" style={selection.marquee}/>}
      </div>
    </div>
    {viewer&&<ImageViewer image={viewer} initialExpanded close={()=>examine(null)}/>}
  </section>
}

function CardReference(props){
 return ['Person','Crew'].includes(props.item?.kind)?<CrewCard {...props}/>:<DeskNote {...props}/>
}
function DeskNote({item,doc,cardId,readOnly}){
 const [,redraw]=useState(0)
 useEffect(()=>{const refresh=()=>redraw(v=>v+1),timer=setInterval(refresh,4500);parent.addEventListener('assign46',refresh);return()=>{clearInterval(timer);parent.removeEventListener('assign46',refresh)}},[])
 if(item.kind==='Panel'){const p=parent.qStudio.panel46?.(item.id);return <div className="deskNote"><b>{item.name}</b>{p?.image?<img draggable={false} width="100%" src={p.image}/>:<small>{p?'Blank panel':'Panel unavailable'}</small>}</div>}
 if(item.kind==='Task list')return <TaskCollection item={item} doc={doc} cardId={cardId} readOnly={readOnly}/>
 const task=parent.qStudio.card(item)
 return <div className="deskNote"><small>{task&&<ListTodo size={13}/>} {item.kind}</small><button onClick={()=>parent.qStudio.reference(item)}>{task?.name||item.name} ↗</button>{task&&<><span><b style={{color:task.symbol==='circle'?'#ab531e':task.symbol==='star'?'#257251':'#427296'}}>{{diamond:'◇',circle:'◯',check:'✓',thumb:'👍',star:'★'}[task.symbol]}</b> {task.owner} · {task.status}</span><progress max="100" value={task.progress}/>{task.children.map((c,n)=><div key={n}>{c.done?'✓':'○'} {c.title}</div>)}</>}</div>
}
