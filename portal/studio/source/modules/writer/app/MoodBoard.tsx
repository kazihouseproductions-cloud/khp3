'use client'
import {photoFrame,framePoint} from './photoFrame'
import {PictureFitControl} from './PictureFitControl'
import {FramedPhoto} from './PhotoPresentation'
import {useContext,useEffect,useLayoutEffect,useReducer,useRef,useState,type CSSProperties,type PointerEvent} from 'react'
import {createPortal} from 'react-dom'
import * as Y from 'yjs'
import {Check,Expand,Info,Maximize2,MessageCircle,Plus,Trash2,X} from 'lucide-react'
import {BoardCardFeedback} from './BoardCardFeedback'
import {ArtReaction,BoardImageText,ArtFormatting,useArtworkValue,artFormat,artTextStyle,saveArtFormat,textStyle,type ArtFormat} from './ArtCaption'
import {dropArtworkOnComment} from './artworkTargets'
import {writeBoardDrag} from './projectBoardDrag'
import {ImageThumb,ImageViewer} from './ImageViewer'
import {ImageAssignment} from './ImageAssignment'
import {sceneArt as artworkForScene} from './sceneCover'
import {ArtworkBindingHandle} from './ArtworkBindingHandle'
import {ArtByline,ImageConversation,artNotes,type ArtNote as Memo,type ArtReply} from './ArtFeedback'
import {attachFiles,imageAccept,useOpenAsset} from './VisualDetails'
import {imagesFor,readImageCaption,removeImage,sceneKey,stagesFor,visualInventory,type ImageRef} from './visualAssets'
import {screenplayLayout} from './sceneLayout'
import {editorOrigin} from './model'
import {WriterContext} from './RevisionSwitch'
import {boardDelta,boardDragTarget,clipboardImages,useBoardSelection} from './boardGesture'
import {arrangeCards,feedbackOffsets,stableBoardSnap,type SnapLatch,type Arrange,type CardRect,type Guide,type MarginObstacle} from './marginBoardLayout'
import {MarginBoardActions} from './MarginBoardActions'
import {marginCardKey,removedMarginCards,removeMarginCards,restoreMarginCards,undoMarginRemoval,type MarginRemoval} from './marginBoardVisibility'
import './marginArt.css'

export type BoardImage={key:string;name:string;ref:ImageRef;scene:string;anchor?:string;passage?:{blockId:string;start:number;end:number}}
export type Box={x:number;y:number;w:number;thumbnailWidth?:number}

export type ArtFeedbackMode='threads'|'bubbles'|'hidden'
export type MarginGeometry={blocks:Map<string,number>;scenes:Map<string,number>;side?:'left'|'right';inset?:number;paperWidth?:number;obstacles?:MarginObstacle[]}
type Common={doc:Y.Doc;scene:string;readOnly:boolean;author:string}
type Props=Common&{actionsHost?:HTMLElement|null;undoManager?:Y.UndoManager|null;images:BoardImage[];onPasteImages?:(files:File[],scene:string,at:{x:number;y:number},owner?:string)=>Promise<string[]>;margin?:MarginGeometry;compact?:boolean;feedbackMode?:ArtFeedbackMode;noteRequest?:number;onNoteOpened?:()=>void}
const savedX=(x:number,compact:boolean)=>compact&&x>0?Math.round(x/.2):x
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n))
export const positionKey=marginCardKey

type Entry={id:string;scene:string;image?:BoardImage;memo?:Memo}
type Placed=Entry&{box:Box;homeX?:number}
type Measured={w:number;h:number}
function cardHeight(entry:Entry,width:number,heights:Map<string,Measured>,compact:boolean){
  const measured=heights.get(entry.id)
  if(measured&&Math.abs(measured.w-width)<2)return measured.h
  return compact?50:entry.memo?88:width*.74+38
}
function arrange(entries:Entry[],positions:Y.Map<Box>,margin:MarginGeometry,compact:boolean,heights:Map<string,Measured>){
  const output:Placed[]=[]
  // Place saved cards first so bringing fresh artwork into the script does not cover the existing arrangement.
  const manual=entries.filter(entry=>positions.has(positionKey(entry.scene,entry.id)))
  for(const entry of [...manual,...entries.filter(e=>!positions.has(positionKey(e.scene,e.id)))]){
    const origin=margin.scenes.get(entry.scene)||0, saved=positions.get(positionKey(entry.scene,entry.id))
    const width=Math.max(1,saved?.w||(entry.memo?180:260))
    const w=compact?clamp(saved?.thumbnailWidth??Math.round(width*.2),24,280):width
    const homeX=saved?(compact&&saved.x>0?Math.round(saved.x*.2):compact?0:saved.x):6
    const box:Box={x:homeX,y:Math.max(0,saved?origin+saved.y:(margin.blocks.get(entry.image?.anchor||'')??origin)+4),w}
    const height=cardHeight(entry,w,heights,compact)
    if(!saved){
      const anchorY=box.y
      // A second image at the same passage sits below the first if still near its anchor.
      for(const other of [...output].sort((a,b)=>a.box.y-b.box.y)){
        const r=other.box,bottom=r.y+cardHeight(other,r.w,heights,compact)
        if(r.x<box.x+w+8&&r.x+r.w+8>box.x&&r.y<box.y+height+8&&bottom+8>box.y&&bottom+8-anchorY<=(compact?64:260)){
          box.y=bottom+8
        }
      }
      const neighbors=output.filter(o=>o.box.y<box.y+height+8&&o.box.y+cardHeight(o,o.box.w,heights,compact)+8>box.y).sort((a,b)=>a.box.x-b.box.x)
      for(const {box:r} of neighbors){if(box.x+w+8<=r.x)break;if(box.x<r.x+r.w+8)box.x=r.x+r.w+8}
    }
    output.push({...entry,box,homeX:box.x})
  }
  const offsets=feedbackOffsets(output.map(e=>({id:e.id,...e.box,h:cardHeight(e,e.box.w,heights,compact)})),margin.obstacles||[])
  for(const item of output)if(compact||!positions.has(positionKey(item.scene,item.id)))item.box.x+=offsets.get(item.id)||0
  return output
}

function MemoText({doc,memo,readOnly,canReact,remove,hide,wasDragged}:{doc:Y.Doc;memo:Memo;readOnly:boolean;canReact:boolean;remove:()=>void;hide?:()=>void;wasDragged:()=>boolean}){
  const [editing,edit]=useState(false),[formatting,showFormatting]=useState(false),[expanded,expand]=useState(false)
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{if(expanded)dialog.current?.showModal?.()},[expanded])
  const field=useRef<HTMLTextAreaElement>(null)
  const body=useArtworkValue(doc,()=>artNotes(doc).get(memo.id)?.body??memo.body)
  function close(){edit(false);showFormatting(false)}
  function change(body:string){
    const latest=artNotes(doc).get(memo.id)
    if(latest&&!readOnly&&latest.body!==body)doc.transact(()=>artNotes(doc).set(memo.id,{...latest,body}),editorOrigin)
  }
  return <>
    <div className="memo-tools" data-board-control="">
      <ArtReaction doc={doc} imageId={memo.id} name="note" readOnly={!canReact}/>
      <button type="button" aria-label="Expand margin note" title="Expand note" onClick={()=>expand(true)}><Expand size={13}/></button>
      <BoardCardFeedback doc={doc} title={body||'Note'} threadId={'art:'+memo.id} readOnly={!canReact}/>
      {!readOnly&&!hide&&<button type="button" aria-label="Remove margin note" title="Delete note" onClick={remove}><Trash2 size={13}/></button>}
      {hide&&<button type="button" aria-label="Remove note from this board" title="Remove from this board" onClick={hide}><Trash2 size={13}/></button>}
    </div>
    {expanded&&createPortal(<dialog className="memo-dialog" data-board-control="" ref={dialog} aria-label="Expanded margin note"
      onClose={()=>expand(false)} onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close()}}>
      <div><header><ArtByline name={memo.author} time={memo.time}/>
        <button type="button" aria-label="Close expanded note" autoFocus onClick={()=>dialog.current?.close()}><X size={18}/></button>
      </header>{readOnly?<p style={artTextStyle(doc,memo.id)}>{body}</p>:
        <textarea aria-label="Expanded note text" value={body} style={artTextStyle(doc,memo.id)} onChange={e=>change(e.target.value)}/>}</div>
    </dialog>,document.body)}
    {readOnly?<p style={artTextStyle(doc,memo.id)}>{body}</p>:editing?<div className="memo-editor" data-board-control="" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))close()}}>
      <textarea ref={field} autoFocus aria-label="Margin note text" rows={2} value={body} style={artTextStyle(doc,memo.id)}
        onChange={e=>change(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'||(e.key==='Enter'&&(e.ctrlKey||e.metaKey))){e.preventDefault();close()}}}/>
      <button type="button" aria-expanded={formatting} onClick={()=>showFormatting(!formatting)}>Formatting</button>
      {formatting&&<ArtFormatting value={artFormat(doc,memo.id)} change={next=>doc.transact(()=>saveArtFormat(doc,memo.id,next),editorOrigin)}/>}
    </div>:<button type="button" aria-label="Edit note text" className="art-note-text" style={artTextStyle(doc,memo.id)} onClick={e=>{if(!e.detail||!wasDragged())edit(true)}}>{body||'Note'}</button>}
  </>
}

export function BoardSurface({doc,scene,readOnly,author,images,margin,actionsHost,undoManager,onPasteImages,compact=false,feedbackMode='bubbles',noteRequest,onNoteOpened}:Props){
  const writer=useContext(WriterContext),open=useOpenAsset()
  const positions=doc.getMap<Box>('artBoardPositions'),notes=artNotes(doc),hidden=removedMarginCards(doc)
  const manager=undoManager?.doc===doc?undoManager:undefined
  const [,refreshHidden]=useReducer(n=>n+1,0)
  const [snapEnabled,setSnapEnabled]=useState(false)
  useEffect(()=>{try{setSnapEnabled(localStorage.getItem('cutroom.marginSnap')==='on')}catch{}},[])
  function toggleSnap(){
    const next=!snapEnabled;setSnapEnabled(next);try{localStorage.setItem('cutroom.marginSnap',next?'on':'off')}catch{}
  }
  const [removal,setRemoval]=useState<MarginRemoval|null>(null)
  useLayoutEffect(()=>{
    if(!margin)return
    const redraw=()=>refreshHidden()
    hidden.observe(redraw);positions.observe(redraw);return()=>{hidden.unobserve(redraw);positions.unobserve(redraw)}
  },[hidden,positions,!!margin])
  const replies=doc.getMap<ArtReply>('artFeedbackReplies'),resolved=doc.getMap<boolean>('artFeedbackResolved')
  const [heights,setHeights]=useState(()=>new Map<string,Measured>())
  const [reach,setReach]=useState(0)
  const [panelSize,setPanelSize]=useState<{id:string;w:number;h:number}|null>(null)
  const [list,setList]=useState(''),[details,setDetails]=useState('')
  const [sizing,setSizing]=useState('')
  const sizingControl=useRef<HTMLButtonElement|null>(null)
  useEffect(()=>{
    if(!sizing)return
    if(!compact||readOnly){setSizing('');return}
    function outside(event:Event){
      const target=event.target as Element|null
      if(!target?.closest('[data-thumb-size]'))setSizing('')
    }
    function escape(event:KeyboardEvent){
      if(event.key==='Escape'){
        event.preventDefault();setSizing('');sizingControl.current?.focus({preventScroll:true})
      }
    }
    document.addEventListener('pointerdown',outside,true);document.addEventListener('focusin',outside);document.addEventListener('keydown',escape)
    return ()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('focusin',outside);document.removeEventListener('keydown',escape)}
  },[sizing,compact,readOnly])
  const [format,setFormat]=useState<ArtFormat>(()=>artFormat(doc,''))
  const selection=useBoardSelection()
  const pasteAt=useRef<{scene:string;x:number;y:number}|null>(null)
  const suppressThumbClick=useRef('')
  const pan=useRef<{x:number;y:number;left:number;top:number;pointer:number;canvas:HTMLElement}|null>(null)
  const [panning,setPanning]=useState(false),[arranging,setArranging]=useState(false),[guides,setGuides]=useState<Guide[]>([])
  const [draft,compose]=useState<Memo|null>(null),[thread,setThread]=useState('')
  const [hoverPreview,setHoverPreview]=useState('')
  const hoverOwner=useRef(''),dismissTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
  const savedComposers=useRef(new Map<string,Memo>())
  const [examine,setExamine]=useState<{ref:ImageRef;size:{width:number;height:number};trigger:HTMLButtonElement|null}|null>(null)
  const leftSide=margin?.side==='left', horizontalSign=leftSide?-1:1
  const [moving,setMoving]=useState<{id:string;box:Box}|null>(null)
  const drag=useRef<{entry:Placed;group:Map<string,Placed>;kind:'move'|'size';snap:boolean;latch:SnapLatch;others:CardRect[];bounds:CardRect[];startX:number;startY:number;scrollX:number;scrollY:number;canvas:HTMLElement|null;next:Box;pointer:number;frame:number;x:number;y:number;active:boolean}|null>(null)
  const area=useRef<HTMLDivElement>(null)
  const memos=[...notes.values()], marks=memos.filter(m=>m.image), standalone=memos.filter(m=>!m.image&&(margin?margin.scenes.has(m.scene):m.scene===scene))
  const boardEntries:Entry[]=[...images.map(image=>({id:image.ref.id,scene:image.scene,image})),...(compact?[]:standalone.map(memo=>({id:memo.id,scene:memo.scene,memo})))]
  const entries=margin?boardEntries.filter(e=>!hidden.has(positionKey(e.scene,e.id))):boardEntries
  const items:Placed[]=margin?arrange(entries,positions,margin,compact,heights):entries.map(e=>({...e,box:{x:0,y:0,w:228}}))
  const current=notes.get(thread)
  const openImage=draft?.image||current?.image||list
  const panelOwner=!hoverPreview&&panelSize&&panelSize.id===openImage&&items.find(i=>i.id===openImage)
  if(margin&&panelOwner&&panelSize){
    const x=panelOwner.box.x,y=panelOwner.box.y+cardHeight(panelOwner,panelOwner.box.w,heights,compact)+3
    const offsets=feedbackOffsets(items.map(bounds),[{start:x,extent:x+panelSize.w,y,bottom:y+panelSize.h,owner:panelOwner.id}])
    for(const item of items)if(item.id!==panelOwner.id)item.box.x+=offsets.get(item.id)||0
  }
  const panelKind=draft?.image?'compose':current?.image?'thread':list?'list':''
  useLayoutEffect(()=>{
    if(!margin||!openImage||!panelKind||hoverPreview)return
    const owner=Array.from(area.current?.children||[]).find(el=>(el as HTMLElement).dataset.entry===openImage)
    const panel=owner?.querySelector<HTMLElement>(':scope > .art-thread,:scope > .art-compose,:scope > .art-feedback-list')
    if(!panel)return
    const measure=()=>{const w=panel.offsetWidth,h=panel.offsetHeight
      if(w&&h)setPanelSize(p=>p?.id===openImage&&p.w===w&&p.h===h?p:{id:openImage,w,h})}
    measure();const watch=new ResizeObserver(measure);watch.observe(panel);return()=>watch.disconnect()
  },[!!margin,openImage,panelKind,hoverPreview])
  function hoverFeedback(id:string){hoverOwner.current=id;setHoverPreview(id)}
  function cancelDismiss(){clearTimeout(dismissTimer.current)}
  function rememberComposer(){
    if(draft?.image&&draft.body.trim())savedComposers.current.set(notes.has(draft.id)?draft.id:draft.image,draft)
  }
  useEffect(()=>{if(feedbackMode==='hidden'){hoverFeedback('');setThread('');setList('')}},[feedbackMode])
  useEffect(()=>()=>clearTimeout(dismissTimer.current),[])
  useEffect(()=>{
    if(!openImage||feedbackMode!=='bubbles')return
    const outside=(e:globalThis.PointerEvent)=>{
      const target=e.target as Element|null
      if(!target?.closest)return
      const figure=target.closest<HTMLElement>('.art-figure')
      if(area.current?.contains(figure)&&figure?.dataset.entry===openImage&&target.closest('.art-feedback-count,.art-pin,.art-thread,.art-feedback-list,.art-compose,.art-add-comment'))return
      rememberComposer();closeTransient()
    }
    document.addEventListener('pointerdown',outside,true)
    return()=>document.removeEventListener('pointerdown',outside,true)
  },[openImage,feedbackMode,draft])
  const owns=(n:Memo)=>n.writer?n.writer===writer.id:n.author===author
  useEffect(()=>()=>{if(drag.current){cancelAnimationFrame(drag.current.frame);drag.current=null}},[doc])
  const itemIds=JSON.stringify(entries.map(e=>e.id))
  useEffect(()=>{
    if(!margin||!area.current)return
    const observer=new ResizeObserver(entries=>{
      setHeights(current=>{
        let next=current
        for(const change of entries){
          const el=change.target as HTMLElement,id=el.dataset.entry
          if(!id)continue
          const w=el.offsetWidth,h=el.offsetHeight,last=next.get(id)
          if(h>0&&w>0&&(last?.w!==w||last?.h!==h)){
            if(next===current)next=new Map(current)
            next.set(id,{w,h})
          }
        }
        return next
      })
    })
    for(const el of area.current.querySelectorAll(':scope > [data-entry]'))observer.observe(el)
    return ()=>observer.disconnect()
  },[itemIds,!!margin,compact])
  useEffect(()=>{
    const canvas=area.current?.closest<HTMLElement>('.canvas')
    if(!margin||compact||!canvas)return
    let left=(canvas.scrollLeft||0)*horizontalSign
    function extend(){
      const next=canvas!.scrollLeft*horizontalSign,forward=next>left
      left=next
      if(!forward||next<1||next+canvas!.clientWidth<canvas!.scrollWidth-150)return
      const width=area.current?.offsetWidth||0
      setReach(old=>Math.max(old,width+Math.max(600,canvas!.clientWidth)))
    }
    canvas.addEventListener('scroll',extend,{passive:true})
    return ()=>canvas.removeEventListener('scroll',extend)
  },[!!margin,compact,horizontalSign])
  function persist(e:Placed,box:Box){
    if(readOnly||!margin)return
    const key=positionKey(e.scene,e.id)
    const x=savedX(compact?Math.max(0,box.x):box.x,compact)
    const previous=positions.get(key)
    const w=compact?previous?.w||260:clamp(Math.round(box.w),1,1400)
    const thumbnailWidth=compact&&box.w!==e.box.w?clamp(Math.round(box.w),24,280):previous?.thumbnailWidth
    positions.set(key,{x,y:box.y-(margin.scenes.get(e.scene)||0),w,...(thumbnailWidth?{thumbnailWidth}:{})})
  }
  function updateDrag(){
    const g=drag.current;if(!g)return
    const dx=(g.x-g.startX+(g.canvas?.scrollLeft??0)-g.scrollX)*horizontalSign,dy=g.y-g.startY+(g.canvas?.scrollTop??0)-g.scrollY
    const b=g.entry.box
    const snapped=g.kind==='move'&&g.snap?stableBoardSnap(g.bounds,g.others,dx,dy,g.latch):{x:dx,y:dy,guides:[]}
    const delta=clampMove(g.group.values(),snapped.x,snapped.y)
    setGuides(snapped.guides)
    g.next=g.kind==='size'?{...b,w:clamp(b.w+dx,compact?24:90,compact?280:1400)}:{...b,x:b.x+delta.x,y:b.y+delta.y}
    setMoving({id:g.entry.id,box:g.next})
  }
  function autoScroll(){
    const g=drag.current;if(!g||!g.canvas)return
    const r=g.canvas.getBoundingClientRect(), edge=32
    const speed=(position:number,near:number,far:number)=>position<near+edge?-Math.min(15,(near+edge-position)/2):position>far-edge?Math.min(15,(position-far+edge)/2):0
    const x=speed(g.x,r.left,r.right),y=speed(g.y,r.top,r.bottom)
    if(x||y){const l=g.canvas.scrollLeft,t=g.canvas.scrollTop;g.canvas.scrollBy(x,y);if(g.canvas.scrollLeft!==l||g.canvas.scrollTop!==t)updateDrag()}
    g.frame=requestAnimationFrame(autoScroll)
  }
  function bounds(e:Placed):CardRect{return {id:e.id,...e.box,h:cardHeight(e,e.box.w,heights,compact)}}
  function clampMove(group:Iterable<Placed>,dx:number,dy:number){
    // Inward is negative on either side; keep the far edge of the page reachable.
    const limit=compact?0:margin?.paperWidth||816
    return boardDelta([...group].map(e=>({x:Math.max(0,(e.homeX??e.box.x)+limit),y:e.box.y})),dx,dy)
  }
  function start(event:PointerEvent<HTMLElement>,entry:Placed,kind:'move'|'size',trigger:HTMLElement=event.currentTarget){
    if(event.button!==0||readOnly||!margin||drag.current)return
    const canvas=area.current?.closest<HTMLElement>('.canvas')||null
    const toggle=event.shiftKey||event.metaKey||event.ctrlKey
    const ids=kind==='size'?new Set([entry.id]):selection.group(entry.id,toggle)
    suppressThumbClick.current=toggle?entry.id:''
    if(!ids.has(entry.id))return
    const group=new Map(items.filter(e=>ids.has(e.id)).map(e=>[e.id,e]))
    event.preventDefault();trigger.focus({preventScroll:true});trigger.setPointerCapture?.(event.pointerId)
    drag.current={entry,group,kind,snap:snapEnabled!==!!event.altKey,latch:{},others:items.filter(e=>!group.has(e.id)).map(bounds),bounds:[...group.values()].map(bounds),startX:event.clientX,startY:event.clientY,x:event.clientX,y:event.clientY,scrollX:canvas?.scrollLeft??0,scrollY:canvas?.scrollTop??0,canvas,next:entry.box,pointer:event.pointerId,frame:0,active:false}
  }
  function finish(save:boolean,event?:{clientX:number;clientY:number}){
    const g=drag.current;if(!g)return;cancelAnimationFrame(g.frame)
    if(g.active)suppressThumbClick.current=g.entry.id
    const target=g.entry.image
    const attached=save&&!compact&&!readOnly&&g.active&&g.kind==='move'&&g.group.size===1&&target&&
      dropArtworkOnComment(doc,target.ref,event?.clientX??g.x,event?.clientY??g.y)
    if(save&&!attached&&g.active&&(g.next.x!==g.entry.box.x||g.next.y!==g.entry.box.y||g.next.w!==g.entry.box.w)){
      // A temporary feedback bubble may move the displayed image. Do not bake that displacement into the saved position.
      const dx=g.next.x-g.entry.box.x,dy=g.next.y-g.entry.box.y
      doc.transact(()=>{for(const item of g.group.values())persist(item,{x:(item.homeX??item.box.x)+dx,y:item.box.y+dy,w:item.id===g.entry.id?g.next.w:item.box.w})},editorOrigin)
    }
    drag.current=null;setMoving(null);setGuides([])
  }
  function movePicture(e:PointerEvent<HTMLElement>){
    const g=drag.current
    if(!g||g.pointer!==e.pointerId)return
    g.x=e.clientX;g.y=e.clientY;g.snap=snapEnabled!==!!e.altKey;if(!g.snap)g.latch={}
    if(!g.active){
      if(Math.hypot(g.x-g.startX,g.y-g.startY)<4)return
      g.active=true;autoScroll()
    }
    updateDrag()
  }
  function dragControls(entry:Placed,kind:'move'|'size',name:string){
    const label=(kind==='move'?'Move ':'Resize ')+name
    return {'aria-label':label,title:label+' · drag or use arrow keys'+(kind==='move'?(snapEnabled?' · hold Alt for free placement':' · hold Alt to snap'):''),
      onPointerDown:(e:PointerEvent<HTMLButtonElement>)=>start(e,entry,kind),
      onPointerMove:movePicture,
      onPointerUp:(e?:PointerEvent<HTMLElement>)=>finish(true,e),onPointerCancel:()=>finish(false),onLostPointerCapture:()=>finish(false),
      onKeyDown:(e:React.KeyboardEvent<HTMLElement>)=>{
        if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return
        e.preventDefault();e.stopPropagation()
        const step=e.shiftKey?40:8,b=entry.box,dx=(e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0)*horizontalSign,dy=e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0
        if(kind==='size')doc.transact(()=>persist(entry,{...b,x:entry.homeX??b.x,w:clamp(b.w+dx+dy,compact?24:90,compact?280:1400)}),editorOrigin)
        else{
          const ids=selection.group(entry.id),group=items.filter(i=>ids.has(i.id))
          const delta=clampMove(group,dx,dy)
          doc.transact(()=>{for(const i of group)persist(i,{...i.box,x:(i.homeX??i.box.x)+delta.x,y:i.box.y+delta.y})},editorOrigin)
        }
      }}
  }
  function resizeCorner(entry:Placed,name:string){
    if(!margin||readOnly)return null
    return <button type="button" className="art-grip size" {...dragControls(entry,'size',name)}
      {...(compact?{'data-thumb-size':'','aria-expanded':sizing===entry.id,title:'Resize thumbnail · click or drag',onClick:(event:React.MouseEvent<HTMLButtonElement>)=>{
        sizingControl.current=event.currentTarget;setSizing(current=>current===entry.id?'':entry.id)
      }}:{})}><Maximize2 size={12}/></button>
  }
  function cardGestures(entry:Placed){
    if(!margin||readOnly)return {}
    return {
      tabIndex:0,
      onPointerDownCapture:()=>{if(!drag.current)suppressThumbClick.current=''},
      onClickCapture:(e:React.MouseEvent<HTMLElement>)=>{
        if(e.detail&&suppressThumbClick.current===entry.id){suppressThumbClick.current='';e.preventDefault();e.stopPropagation()}
      },
      onPointerDown:(e:PointerEvent<HTMLElement>)=>{
        if(boardDragTarget(e.target,e.currentTarget))start(e,entry,'move',(e.target as Element).closest<HTMLElement>('button')||e.currentTarget)
      },
      onPointerMove:(e:PointerEvent<HTMLElement>)=>{if(e.target===e.currentTarget||!(e.target as HTMLElement).closest('.art-grip,.art-drag-picture'))movePicture(e)},
      onPointerUp:(e?:PointerEvent<HTMLElement>)=>finish(true,e),onPointerCancel:()=>finish(false),onLostPointerCapture:()=>finish(false),
      onKeyDown:(e:React.KeyboardEvent<HTMLElement>)=>{if(e.currentTarget===e.target)dragControls(entry,'move','').onKeyDown(e)}
    }
  }
  function openPicture(ref:ImageRef,button:HTMLButtonElement,keyboard=false){
    const img=button.closest('.art-picture')?.querySelector('img')
    setExamine({ref,size:{width:img?.naturalWidth||0,height:img?.naturalHeight||0},trigger:keyboard?button:null})
  }
  function makeNote(atScene:string,x:number,y:number,image?:string,whole=false){
    if(readOnly)return
    const id=crypto.randomUUID()
    cancelDismiss();hoverFeedback('');rememberComposer()
    setFormat(artFormat(doc,id));setList('')
    const saved=image?savedComposers.current.get(image):null
    compose(saved||{id,scene:atScene,x,y,author,writer:writer.id,time:'',body:'',...(image?{image,whole}:{})});setThread('')
  }
  function save(){
    if(!draft||readOnly||!draft.body.trim())return
    const memo={...draft,body:draft.body.trim(),time:notes.get(draft.id)?.time||new Date().toISOString()}
    doc.transact(()=>{notes.set(memo.id,memo);if(!memo.image)saveArtFormat(doc,memo.id,format);if(!memo.image&&!positions.has(positionKey(memo.scene,memo.id)))positions.set(positionKey(memo.scene,memo.id),{x:memo.x,y:memo.y,w:180})},editorOrigin)
    if(memo.image){savedComposers.current.delete(memo.image);savedComposers.current.delete(memo.id)}
    compose(null);setThread(memo.image?memo.id:'')
  }
  function remove(n:Memo){
    if(readOnly||!owns(n))return
    doc.transact(()=>{
      notes.delete(n.id);doc.getMap('artTextStyles').delete(n.id);positions.delete(positionKey(n.scene,n.id));hidden.delete(positionKey(n.scene,n.id));resolved.delete(n.id)
      for(const [key,val] of replies)if(val.thread===n.id)replies.delete(key)
      const likes=doc.getMap<string>('artReactions')
      for(const [key,id] of likes)if(id===n.id){likes.delete(key);doc.getMap('artReactionKinds').delete(key)}
    },editorOrigin);setThread('')
  }
  function composer(){
    if(!draft)return null
    function discard(){if(draft?.image){savedComposers.current.delete(draft.id);savedComposers.current.delete(draft.image)}compose(null)}
    return <form className="art-compose" onSubmit={e=>{e.preventDefault();save()}}><span>{author}</span><textarea rows={2} autoFocus aria-label={draft.image?'Image comment':'Board note'} placeholder={draft.image?'Write a comment…':'Write a note…'} style={!draft.image?textStyle(format):undefined} value={draft.body} onChange={e=>compose({...draft,body:e.target.value})} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();discard()}else if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();save()}}}/>{!draft.image&&<ArtFormatting value={format} change={setFormat}/>}<div><button type="button" onClick={discard}>Cancel</button><button className="art-submit" disabled={!draft.body.trim()}>Save</button></div></form>
  }
  function editMemo(n:Memo){
    const pos=positions.get(positionKey(n.scene,n.id))
    hoverFeedback('');cancelDismiss()
    setFormat(artFormat(doc,n.id));compose(savedComposers.current.get(n.id)||{...n,...(!n.image&&pos?{x:pos.x,y:pos.y}:{})})
    setList('');setThread('')
  }
  function closeTransient(){cancelDismiss();hoverFeedback('');compose(null);setThread('');setList('')}
  function showFeedback(id:string,messages:Memo[],hover:boolean,note?:Memo){
    if(hover&&(feedbackMode!=='bubbles'||draft||openImage&&!hoverOwner.current))return
    cancelDismiss()
    const single=note||(messages.length===1&&feedbackMode==='bubbles'?messages[0]:undefined)
    const same=single?thread===single.id:list===id
    if(!hover&&same&&!hoverOwner.current){closeTransient();return}
    if(draft)rememberComposer()
    hoverFeedback(hover?id:'')
    compose(null);setList(single?'':id);setThread(single?.id||'')
  }
  function leaveFeedback(id:string){
    if(hoverOwner.current!==id)return
    cancelDismiss()
    dismissTimer.current=setTimeout(()=>{if(hoverOwner.current===id)closeTransient()},180)
  }
  const shownItems=items.map(e=>{
    const g=drag.current,base=g?.group.get(e.id)
    if(!moving||!g||!base)return e
    return {...e,box:{...base.box,x:base.box.x+moving.box.x-g.entry.box.x,y:base.box.y+moving.box.y-g.entry.box.y,w:moving.id===e.id?moving.box.w:base.box.w}}
  })
  const selected=items.filter(i=>selection.selected.has(i.id))
  const canManage=!!margin&&!compact&&!readOnly
  const sceneCards=canManage?boardEntries.filter(e=>e.scene===scene):[]
  const sceneHidden=sceneCards.filter(e=>hidden.has(positionKey(e.scene,e.id)))
  const remainingUndo=removal?removal.keys.filter(key=>hidden.get(key)===removal.token).length:0
  function hideCards(cards:Entry[]){
    if(!margin||readOnly)return
    const action=removeMarginCards(doc,cards.map(e=>positionKey(e.scene,e.id)),manager)
    if(!action)return
    setRemoval(action);selection.clear();setArranging(false)
    if(cards.some(e=>e.id===openImage)){rememberComposer();closeTransient()}
  }
  function restore(keys:string[]){
    if(canManage)restoreMarginCards(doc,keys,manager)
  }
  function undoRemoval(){
    if(margin&&!readOnly&&removal){undoMarginRemoval(doc,removal,manager);setRemoval(null)}
  }
  const sceneInfo=canManage?screenplayLayout(doc).scenes.find(s=>s.id===scene):undefined
  const panel=compact&&remainingUndo>0&&!readOnly?<button type="button" className="margin-thumbnail-undo" onClick={undoRemoval}>Undo removal</button>:canManage&&scene&&<MarginBoardActions scene={scene} label={sceneInfo?[sceneInfo.number&&'Scene '+sceneInfo.number,sceneInfo.heading].filter(Boolean).join(' · '):'Scene moodboard'} snap={snapEnabled} toggleSnap={toggleSnap}
    count={sceneCards.length-sceneHidden.length} undoCount={remainingUndo}
    removed={sceneHidden.map(e=>({key:positionKey(e.scene,e.id),name:e.image?.ref.title||e.image?.name||e.memo?.body?.slice(0,64)||'Note'}))}
    clear={()=>hideCards(sceneCards)} restore={restore} undo={undoRemoval}/>
  function arrangeSelected(mode:Arrange){
    if(readOnly||selected.length<2)return
    const layout=arrangeCards(selected.map(i=>({...bounds(i),x:i.homeX??i.box.x})),mode)
    doc.transact(()=>{for(const i of selected)persist(i,{...i.box,...layout.get(i.id)!})},editorOrigin)
    setArranging(false)
  }
  const activeOrigin=margin?.scenes.get(scene)||0
  function makeFreeNote(){makeNote(scene,8,Math.max(18,...items.filter(i=>i.scene===scene).map(i=>i.box.y-activeOrigin+cardHeight(i,i.box.w,heights,false)+14)))}
  const loose=draft&&!draft.image
  const lastNoteRequest=useRef(0)
  useEffect(()=>{
    if(!noteRequest||noteRequest===lastNoteRequest.current||compact||readOnly||!scene||!margin?.scenes.has(scene))return
    lastNoteRequest.current=noteRequest;onNoteOpened?.()
    if(loose){
      const input=area.current?.querySelector<HTMLTextAreaElement>('.art-free-compose textarea')
      input?.focus({preventScroll:true});input?.scrollIntoView?.({block:'nearest',inline:'nearest'})
    }else makeFreeNote()
  },[noteRequest,!!margin?.scenes.has(scene),scene,compact,readOnly])
  useLayoutEffect(()=>{
    if(loose){const input=area.current?.querySelector<HTMLTextAreaElement>('.art-free-compose textarea')
      input?.focus({preventScroll:true});input?.scrollIntoView?.({block:'nearest',inline:'nearest'})}
  },[loose?draft.id:''])
  const horizontal=(x:number):CSSProperties=>leftSide?{right:x}:{left:x}
  const surfaceStyle:CSSProperties=margin?{
    ...horizontal(margin.inset||0),
    width:Math.max(compact?64:960,compact?0:reach,...shownItems.map(e=>e.box.x+e.box.w+(compact?10:450))),
    minHeight:Math.max(activeOrigin+40,...shownItems.map(e=>e.box.y+cardHeight(e,e.box.w,heights,compact)+
      (draft?.image===e.id||current?.image===e.id||list===e.id?260:24)),loose&&!compact?((margin.scenes.get(draft.scene)||0)+draft.y+180):0)
  }:{}
  return <div className={margin?'script-art-surface':'gallery-art-surface'} ref={area} style={surfaceStyle} data-compact={!!compact} data-panning={panning||undefined} aria-label={margin?'Script margin artwork':'Scene artwork'}
    tabIndex={margin?0:undefined}
    onPaste={e=>{
      if(!margin||readOnly||!onPasteImages||(e.target as Element).closest('input,textarea,[contenteditable=true],.art-compose,.art-thread,[data-feedback-drop],.art-viewer'))return
      const files=clipboardImages(e.clipboardData);if(!files.length)return
      const target=(e.target as Element).closest<HTMLElement>('[data-entry]'),item=items.find(i=>i.id===target?.dataset.entry)
      const at=item?{scene:item.scene,x:savedX(item.homeX??item.box.x,compact),y:item.box.y-(margin.scenes.get(item.scene)||0)+cardHeight(item,item.box.w,heights,compact)+12}:pasteAt.current||
        {scene,x:8,y:Math.max(12,...items.filter(i=>i.scene===scene).map(i=>i.box.y-activeOrigin+cardHeight(i,i.box.w,heights,compact)+12))}
      if(!at.scene)return
      e.preventDefault();e.stopPropagation()
      void onPasteImages(files,at.scene,at,target?.dataset.referenceKey).then(ids=>{if(ids.length)selection.replace(ids)})
    }}
    onKeyDown={e=>{
      if(canManage&&(e.key==='Delete'||e.key==='Backspace')&&selected.length&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
        const target=e.target as HTMLElement
        if(!target.closest('input,textarea,select,[contenteditable=true],[role=dialog],[data-board-control],.art-thread,.art-compose,.art-feedback-list,.art-caption-editor')&&
          (!target.closest('button')||target.closest('.art-thumb,.art-title,.art-drag-picture,.art-note-text,.art-caption-value'))){
          e.preventDefault();e.stopPropagation();hideCards(selected);area.current?.focus({preventScroll:true});return
        }
      }
      if(e.key==='Escape')selection.clear()
      if(!margin||e.target!==e.currentTarget)return
      if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();area.current?.closest('.canvas')?.scrollBy({left:(e.key==='ArrowRight'?1:-1)*(e.shiftKey?400:80)})}}}
    onPointerDown={e=>{
      if(!margin||e.target!==e.currentTarget||e.pointerType==='touch'||(e.button!==0&&e.button!==1))return
      const r=e.currentTarget.getBoundingClientRect(),y=e.clientY-r.top
      const [id,origin]=[...margin.scenes].filter(([,at])=>at<=y).at(-1)||[scene,activeOrigin]
      pasteAt.current={scene:id,x:savedX(leftSide?r.right-e.clientX:e.clientX-r.left,compact),y:y-origin}
      if(e.shiftKey&&!readOnly&&e.button===0){selection.handlers.onPointerDown(e);return}
      const canvas=e.currentTarget.closest<HTMLElement>('.canvas')
      setArranging(false);selection.clear()
      if(canvas){e.preventDefault();e.currentTarget.focus({preventScroll:true});pan.current={x:e.clientX,y:e.clientY,left:canvas.scrollLeft,top:canvas.scrollTop,pointer:e.pointerId,canvas};setPanning(true);e.currentTarget.setPointerCapture?.(e.pointerId)}
    }}
    onPointerMove={e=>{const g=pan.current
      if(g&&e.pointerId===g.pointer){g.canvas.scrollLeft=g.left+g.x-e.clientX;g.canvas.scrollTop=g.top+g.y-e.clientY}
      else selection.handlers.onPointerMove(e)}}
    onPointerUp={e=>{pan.current=null;setPanning(false);selection.handlers.onPointerUp(e)}}
    onPointerCancel={e=>{pan.current=null;setPanning(false);selection.handlers.onPointerCancel(e)}}
    onLostPointerCapture={e=>{pan.current=null;setPanning(false);selection.handlers.onLostPointerCapture(e)}}
    onDoubleClick={e=>{
      if(!margin||compact||readOnly||e.target!==e.currentTarget)return
      const r=e.currentTarget.getBoundingClientRect(),y=e.clientY-r.top
      const [id,origin]=[...margin.scenes].filter(([,at])=>at<=y).at(-1)||[scene,activeOrigin]
      makeNote(id,Math.max(0,leftSide?r.right-e.clientX:e.clientX-r.left),y-origin)
    }}>
    {margin&&scene&&!readOnly&&onPasteImages&&(actionsHost?createPortal(<button type="button" title="Sketch in script margin" onClick={()=>parent.quickSketch59(f=>onPasteImages([f],scene,pasteAt.current?.scene===scene?pasteAt.current:{x:8,y:12}))}>✎ Margin</button>,actionsHost):null)}
    {panel&&(actionsHost?createPortal(panel,actionsHost):<div className="margin-actions-fallback">{panel}</div>)}
    {selection.marquee&&<i className="board-marquee" aria-hidden="true" style={selection.marquee}/>}
    {guides.map(g=><i key={g.axis} aria-hidden="true" className={'art-snap-guide '+g.axis} style={g.axis==='x'?{...horizontal(g.at),top:g.from,height:g.to-g.from}:{...horizontal(g.from),top:g.at,width:g.to-g.from}}/>)}
    {margin&&selected.length>1&&!readOnly&&!moving&&!selection.marquee&&<div className="margin-arrange" data-board-control="" style={{...horizontal(Math.min(...selected.map(i=>i.box.x))),top:Math.max(0,Math.min(...selected.map(i=>i.box.y))-27)}}
      onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setArranging(false)}}>
      <button type="button" aria-expanded={arranging} onClick={()=>setArranging(!arranging)}>Arrange · {selected.length}</button>
      {canManage&&<button type="button" aria-label={'Remove '+selected.length+' selected cards from this board'} title="Remove selection from this board" onClick={()=>hideCards(selected)}><Trash2 size={13}/> Remove</button>}
      {arranging&&<div>{([['row','Row'],['column','Column'],['edge',leftSide?'Align right':'Align left'],['top','Align tops']] as const).map(([mode,label])=><button type="button" key={mode} onClick={()=>arrangeSelected(mode)}>{label}</button>)}</div>}
    </div>}
    {shownItems.map(entry=>{
      const {id,image,memo,box}=entry,style=margin?{...horizontal(box.x),top:box.y,width:box.w}:undefined
      const gesture=cardGestures(entry)
      if(memo)return <article className="art-memo" data-entry={id} key={id} style={style} {...gesture} data-selected={selection.selected.has(id)||undefined} data-moving={!!moving&&drag.current?.group.has(id)||undefined}>
        <header><ArtByline name={memo.author} time={memo.time}/></header>
        <MemoText doc={doc} memo={memo} readOnly={readOnly||!owns(memo)} canReact={!readOnly} hide={canManage?()=>hideCards([entry]):undefined} remove={()=>remove(memo)} wasDragged={()=>suppressThumbClick.current===id}/>
        {resizeCorner(entry,'margin note')}
      </article>
      if(!image)return null
      const {ref,key,name}=image,feedback=marks.filter(n=>n.image===id),pins=feedback.filter(n=>!n.whole).flatMap(n=>{const p=framePoint(photoFrame(doc,ref),n);return p?[{...n,...p}]:[]})
      const sceneArt=key===sceneKey(entry.scene),defaultTitle=sceneArt?'Scene artwork':name,title=ref.title||defaultTitle,caption=readImageCaption(doc,id)
      const expanded=draft?.image===id||current?.image===id||list===id
      const info=[ref.stage,caption,feedback.length&&feedbackMode!=='hidden'?feedback.length+' '+(feedback.length===1?'comment':'comments'):''].filter(Boolean).join(' · ')
      const badge=feedback.length>0&&<button className="art-feedback-count" aria-label={'Show '+feedback.length+' image comments'} title="Image comments" aria-expanded={expanded}
        onPointerEnter={e=>{if(e.pointerType!=='touch')showFeedback(id,feedback,true)}} onClick={()=>showFeedback(id,feedback,false)}><MessageCircle size={12}/>{feedback.length}</button>
      return <article key={id} data-entry={id} className="art-figure" data-has-feedback={feedbackMode!=='hidden'&&feedback.length>0||undefined} data-feedback-mode={feedbackMode} data-raised={expanded||moving?.id===id} data-selected={selection.selected.has(id)||undefined} data-moving={!!moving&&drag.current?.group.has(id)||undefined} {...gesture} data-reference-key={key} data-board-scene={entry.scene} style={style}
        onPointerEnter={()=>{if(hoverOwner.current===id)cancelDismiss()}} onPointerLeave={()=>leaveFeedback(id)}
        onPointerDown={e=>{if((e.target as Element).closest('.art-thread,.art-feedback-list,.art-compose')){hoverFeedback('');cancelDismiss()}else gesture.onPointerDown?.(e)}}
        onKeyDown={e=>{gesture.onKeyDown?.(e);if(!expanded)return
          if(e.key==='Tab'){hoverFeedback('');cancelDismiss()}
          if(e.key==='Escape'&&!draft&&!(e.target as Element).closest('textarea,input,select')){e.preventDefault();closeTransient()}
        }}>
        <div className="art-picture" onClickCapture={e=>{if(feedback.length&&!expanded&&!suppressThumbClick.current&&(e.target as Element).closest('img,.art-drag-picture,.art-read-picture,.art-move-thumb')){e.stopPropagation();e.preventDefault();showFeedback(id,feedback,false)}}}>
          {compact||!margin?<ImageThumb image={ref} fullscreenCorner={!margin&&!compact} label={'Zoom '+title} hoverTitle={title} hoverDetail={info} hover={compact}
            className={compact&&margin&&!readOnly?'art-move-thumb':''}
            movement={compact&&margin&&!readOnly?{...dragControls(entry,'move',title),consumeDrag:()=>{
              const moved=suppressThumbClick.current===id;suppressThumbClick.current='';return moved
            }}:undefined}/>:
            <>
              {readOnly?<button type="button" className="art-read-picture" aria-label={'View '+title} onClick={e=>openPicture(ref,e.currentTarget,e.detail===0)}>
                <FramedPhoto doc={doc} image={ref} alt={title} draggable={false}/></button>:
                <button type="button" className="art-drag-picture" {...dragControls(entry,'move',title)}
                  onPointerUp={e=>{const g=drag.current
                    const tapped=e.pointerType==='touch'&&g?.pointer===e.pointerId&&!g.active&&!suppressThumbClick.current&&Math.hypot(e.clientX-g.startX,e.clientY-g.startY)<4
                    finish(true,e);if(tapped)openPicture(ref,e.currentTarget)
                  }}>
                  <FramedPhoto doc={doc} image={ref} alt={title} draggable={false}/></button>}
              <button className="art-examine" type="button" aria-label={'Examine '+title} title="Examine full screen" onMouseDown={e=>e.preventDefault()} onClick={e=>openPicture(ref,e.currentTarget,e.detail===0)}><Expand size={15}/></button>
            </>}
          {!compact&&feedbackMode!=='hidden'&&pins.map((n,i)=><button key={n.id} className="art-pin" data-resolved={!!resolved.get(n.id)} style={{left:n.x*100+'%',top:n.y*100+'%'}}
            title={n.author+' · '+n.body} aria-label={(resolved.get(n.id)?'Resolved image comment ':'Read image comment ')+(i+1)}
            onPointerEnter={e=>{if(e.pointerType!=='touch')showFeedback(id,feedback,true,n)}} onClick={()=>showFeedback(id,feedback,false,n)}>{resolved.get(n.id)?<Check size={11}/>:i+1}</button>)}
          {compact&&<div className="art-tools thumb-actions" data-sizing={sizing===id||undefined} role="group" aria-label={'Thumbnail actions for '+title} data-board-control="">
            <button type="button" aria-label={'Examine '+title+' full screen'} title="Examine full screen" onClick={e=>openPicture(ref,e.currentTarget,e.detail===0)}><Expand size={14}/></button>
            {!readOnly&&<>{resizeCorner(entry,name)}<ArtworkBindingHandle doc={doc} image={ref} scene={entry.scene}/>
              {feedbackMode!=='hidden'&&<button type="button" className="art-add-comment" aria-label={'Comment on '+name} title="Add picture feedback" onClick={()=>makeNote(entry.scene,.5,.5,id,true)}><MessageCircle size={14}/></button>}
              <button type="button" aria-label={'Remove '+title+' from this board'} title="Remove from this board" onClick={()=>hideCards([entry])}><Trash2 size={14}/></button></>}
            {!readOnly&&sizing===id&&<label className="thumb-size-menu" data-thumb-size="">
              <input type="range" min={24} max={280} step={1} value={Math.round(box.w)} aria-label="Thumbnail width" onChange={e=>{
                const width=Number(e.currentTarget.value)
                doc.transact(()=>persist(entry,{...box,x:entry.homeX??box.x,w:width}),editorOrigin)
              }}/><output>{Math.round(box.w)} px</output>
            </label>}
          </div>}
          {!compact&&!readOnly&&<div className="art-tools">
            <ArtworkBindingHandle doc={doc} image={ref} scene={entry.scene}/>
            {canManage?<button type="button" aria-label={'Remove '+title+' from this board'} title="Remove from this board" onClick={()=>hideCards([entry])}><Trash2 size={14}/></button>:
              <button aria-label={'Delete '+name+' image'} title="Delete image" onClick={()=>{closeTransient();removeImage(doc,ref)}}><Trash2 size={14}/></button>}
          </div>}
          {margin&&!compact&&<div className="art-resize">{resizeCorner(entry,name)}</div>}
        </div>
        {compact&&feedbackMode!=='hidden'&&badge}
        {!compact&&<>
          <BoardImageText pictureFeedback={false} doc={doc} image={ref} fallback={defaultTitle} readOnly={readOnly} wasDragged={()=>suppressThumbClick.current===id}>
            {margin?<button className="art-link" type="button" draggable onDragStart={e=>writeBoardDrag(e.dataTransfer,{key,imageId:id},doc)} title="Item information · drag to Project board" aria-label={'Information about '+name} onClick={()=>open(key,entry.scene)}><Info size={13}/></button>:
              <button type="button" className="board-hover-action" aria-label={'Artwork details for '+title} aria-expanded={details===id} title="Information" onClick={()=>setDetails(details===id?'':id)}><Info size={13}/></button>}
            {feedbackMode!=='hidden'&&badge}
            {feedbackMode!=='hidden'&&!readOnly&&<button type="button" aria-label={'Comment on '+name} title="Add picture feedback" className="art-add-comment board-hover-action" onClick={()=>makeNote(entry.scene,.5,.5,id,true)}>{badge?<Plus size={14}/>:<MessageCircle size={14}/>}</button>}
            <ArtReaction doc={doc} imageId={id} name={name} readOnly={readOnly}/>
          </BoardImageText>
          {!margin&&details===id&&<div className="gallery-art-assignment" data-board-control="">
            <ImageAssignment doc={doc} image={ref} readOnly={readOnly}/>
            <button type="button" onClick={()=>open(key,entry.scene)}>Open {sceneArt?'scene':name}</button>
          </div>}
          {margin&&feedbackMode==='threads'&&feedback.some(n=>!resolved.get(n.id))&&
            <div className="art-summaries" data-obscured={expanded||undefined} inert={!!expanded} aria-label="Image feedback">{feedback.filter(n=>!resolved.get(n.id)).slice(0,2).map(n=>
              <button type="button" key={n.id} title={n.author+' · '+n.body} onClick={()=>{closeTransient();setThread(n.id)}}>
                <MessageCircle size={12}/><span><strong>{n.author}</strong> {n.body}</span></button>)}</div>}
        </>}
          {list===id&&<div className="art-feedback-list" role="group" aria-label={'Comments on '+name}>
            {feedback.map(n=><button key={n.id} onClick={()=>{setList('');setThread(n.id)}}><ArtByline name={n.author} time={n.time}/><span>{n.body}</span>{resolved.get(n.id)&&<Check size={12} aria-label="Resolved"/>}</button>)}
          </div>}
          {draft?.image===id&&composer()}{current?.image===id&&<ImageConversation key={current.id} doc={doc} note={current} author={author} readOnly={readOnly} onClose={()=>setThread('')} onEdit={editMemo}/>}
      </article>
    })}
    {examine&&<ImageViewer key={examine.ref.id} image={examine.ref} initialExpanded initialSize={examine.size} close={restore=>{
      if(restore!==false&&examine.trigger?.isConnected)examine.trigger.focus({preventScroll:true})
      setExamine(null)
    }}/>}
    {loose&&!compact&&<div className="art-free-compose" style={margin?{...horizontal(draft.x),top:(margin.scenes.get(draft.scene)||0)+draft.y}:undefined}>{composer()}</div>}
  </div>
}

export function ImageWindow({doc,scene,readOnly,author,cover,omitCover=false,onCover}:Common&{cover?:ImageRef;omitCover?:boolean;onCover?:(id:string)=>void}){
  const [stage,filter]=useState(''),[status,setStatus]=useState('')
  const {scenes,sceneFor}=screenplayLayout(doc)
  const current=scenes.find(s=>s.id===(sceneFor.get(scene)||scene))||scenes[0]
  if(!current)return <p className="dock-empty">Add a scene to attach artwork.</p>
  const inventory=visualInventory(doc).items
  const art=artworkForScene(doc,current.id).map(ref=>{
    const asset=inventory.get(ref.owner)
    return {key:ref.owner,name:asset&&asset.category!=='Scene'?asset.name:ref.name,ref,scene:current.id}
  })
  const hero=cover||imagesFor(doc,sceneKey(current.id))[0]
  const images=art.filter(i=>(!omitCover||!cover||i.ref.id!==cover.id)&&(!stage||i.ref.stage===stage)).sort((a,b)=>Number(b.ref.id===hero?.id)-Number(a.ref.id===hero?.id))
  async function add(files:File[],owner?:string){if(!current||readOnly||!files.length)return
    setStatus('Adding…');try{const result=await attachFiles(doc,owner||sceneKey(current.id),files);setStatus(result.failed.length?'Could not read '+result.failed.join(', '):'');filter('')}catch{setStatus('Could not attach these images.')}
  }
  return <section className="image-window scene-art-gallery" aria-label="Image gallery and moodboard" onDragOver={e=>{if(!readOnly&&e.dataTransfer.types.includes('Files'))e.preventDefault()}} onDrop={e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();e.stopPropagation();const owner=(e.target as Element).closest<HTMLElement>('[data-reference-key]')?.dataset.referenceKey;void add(Array.from(e.dataTransfer.files),owner)}}}>
    <div className="dock-fields">{art.length>0&&<PictureFitControl/>}{art.length>0&&<select aria-label="Artwork stage" value={stage} onChange={e=>filter(e.target.value)}><option value="">All stages</option>{stagesFor(doc).map(s=><option key={s}>{s}</option>)}</select>}
    {!readOnly&&<label className="ref-upload"><Plus size={13}/>Images<input aria-label="Add scene artwork" type="file" multiple accept={imageAccept} onChange={e=>{const f=Array.from(e.target.files||[]);e.target.value='';void add(f)}}/></label>}</div>
    {status&&<p role="status">{status}</p>}
    {images.length===0&&<p className="ref-empty">{stage?'No artwork at this stage.':!art.length?'No artwork attached to this scene.':''}</p>}
    {onCover ? <div className="scene-concept-tiles">{images.map(({ref})=><figure key={ref.id}><ImageThumb image={ref} label={ref.name}/>{!readOnly&&<button type="button" aria-pressed={cover?.id===ref.id} onClick={()=>onCover(ref.id)}>{cover?.id===ref.id?'Cover':'Make cover'}</button>}</figure>)}</div> : <BoardSurface key={current.id} doc={doc} scene={current.id} readOnly={readOnly} author={author} images={images}/>}
  </section>
}
