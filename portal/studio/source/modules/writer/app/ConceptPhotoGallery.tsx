'use client'
import {useContext,useEffect,useRef,useState,type KeyboardEvent,type PointerEvent} from 'react'
import type * as Y from 'yjs'
import {Share,Check,Grip,Info,Type,MoveDiagonal,Grid2X2,LayoutDashboard,Link2,Maximize,MessageCircle,Search,X} from 'lucide-react'
import {BoardImageText,useArtworkValue} from './ArtCaption'
import {ImageThumb} from './ImageViewer'
import {FramedPhoto} from './PhotoPresentation'
import {MessageImageLinks} from './MessageReferences'
import {MessageNavigation} from './ItemDiscussion'
import {messageAssetId} from './messageReferenceData'
import {linkMessagePhoto,messagePhotoRefs} from './messageArtwork'
import {referenceOptions,referenceRevision,resolveMessageRef} from './messageReferenceIndex'
import {discussionImageId} from './artFeedbackData'
import type {Writer} from './revisions'
import {bindArtwork} from './artworkBindings'
import {WriterContext} from './RevisionSwitch'
import {itemSearchKey} from './itemHashtags'
import {writableDiscussion} from './threadActors'
import {artworkById,imageOrigin,setPrimary,visualInventory,type ImageRef} from './visualAssets'
import {inspectBoardArtwork} from './boardArtworkInspector'
import './conceptGallery.css'

type Mode='fit'|'tiles'|'free'
const modes=[{mode:'fit',label:'Fit whole pictures',Icon:Maximize},{mode:'tiles',label:'Picture tiles',Icon:Grid2X2},{mode:'free',label:'Free arrangement',Icon:LayoutDashboard}] as const
type Point={x:number;y:number}
const bound=(n:number)=>Math.max(0,Math.min(24000,Math.round(n)))
const valid=(p:Point|undefined):p is Point=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)
const keyOf=(doc:Y.Doc,owner:string,image:string)=>JSON.stringify([messageAssetId(doc,owner),image])
export function saveConceptPoint(doc:Y.Doc,owner:string,image:string,point:Point,readOnly:boolean){
  if(readOnly||!valid(point)||!writableDiscussion(doc))return
  doc.transact(()=>doc.getMap<Point>('conceptPhotoPositions').set(keyOf(doc,owner,image),{x:bound(point.x),y:bound(point.y)}),imageOrigin)
}
export function useConceptMode(){
  const [mode,change]=useState<Mode>(()=>{try{const saved=localStorage.getItem('cutroom.conceptGallery.mode');return saved==='free'||saved==='tiles'?saved:'fit'}catch{return 'fit'}})
  return [mode,(next:Mode)=>{change(next);try{localStorage.setItem('cutroom.conceptGallery.mode',next)}catch{}}] as const
}
export function useConceptLabels(){
  const [visible,show]=useState(()=>{try{return localStorage.getItem('cutroom.conceptGallery.labels')!=='hidden'}catch{return true}})
  return [visible,()=>{show(!visible);try{localStorage.setItem('cutroom.conceptGallery.labels',visible?'hidden':'visible')}catch{}}] as const
}
export function ConceptMode({mode,change,labels,toggleLabels}:{mode:Mode;change:(mode:Mode)=>void;labels:boolean;toggleLabels:()=>void}){
  return <div className="concept-view-switch" role="group" aria-label="Concept art layout">{modes.map(({mode:id,label,Icon})=><button key={id} type="button" aria-label={label} title={label} aria-pressed={mode===id} onClick={()=>change(id)}><Icon size={14}/></button>)}<button type="button" className="concept-label-toggle" aria-label="Show picture names and captions" title={labels?'Hide names and captions':'Show names and captions'} aria-pressed={labels} onClick={toggleLabels}><Type size={14}/></button></div>
}
export function ConceptPhotoGrid({doc,owner,images,readOnly,mode,labels,choice,choose,counts,discuss}:{doc:Y.Doc;owner:string;images:ImageRef[];readOnly:boolean;mode:Mode;labels:boolean;choice:string;choose:(id:string)=>void;counts:number[];discuss:(image:ImageRef,count:number)=>void}){
  const viewport=useRef<HTMLDivElement>(null),moving=useRef<{id:string;pointer:number;origin:Point;start:Point;scroll:Point}|null>(null)
  const [draft,setDraft]=useState<{id:string;point:Point}|null>(null),last=useRef<Point|null>(null),dragged=useRef(false)
  const sizes=doc.getMap<number>('conceptPhotoWidths'),resize=useRef<{pointer:number;id:string;x:number;width:number}|null>(null)
  const [resizing,setResizing]=useState<{id:string;width:number}|null>(null)
  const ownerId=messageAssetId(doc,owner),positionKey=(id:string)=>JSON.stringify([ownerId,id])
  function widthFor(id:string){
    const raw=resizing?.id===id?resizing.width:sizes.get(positionKey(id))
    return typeof raw==='number'&&Number.isFinite(raw)?width(raw):152
  }
  function width(n:number){return Math.max(84,Math.min(800,Math.round(n)))}
  function saveWidth(id:string,value:number){
    if(!readOnly&&writableDiscussion(doc)&&Number.isFinite(value))doc.transact(()=>sizes.set(positionKey(id),width(value)),imageOrigin)
  }
  const positions=doc.getMap<Point>('conceptPhotoPositions')
  const slots=new Map([...images].sort((a,b)=>a.added-b.added||a.id.localeCompare(b.id)).map((ref,index)=>[ref.id,index]))
  const points=images.map(image=>{
    const saved=positions.get(positionKey(image.id)),slot=slots.get(image.id)!
    return draft?.id===image.id?draft.point:valid(saved)?{x:bound(saved.x),y:bound(saved.y)}:{x:(slot%2)*166+4,y:Math.floor(slot/2)*176+4}
  })
  function begin(event:PointerEvent<HTMLButtonElement>,id:string,origin:Point){
    if(readOnly||event.button!==0)return
    const view=viewport.current
    if(!view)return
    last.current=null;dragged.current=false
    event.stopPropagation();event.preventDefault();event.currentTarget.setPointerCapture?.(event.pointerId)
    moving.current={id,pointer:event.pointerId,origin,start:{x:event.clientX,y:event.clientY},scroll:{x:view.scrollLeft,y:view.scrollTop}}
  }
  function position(event:PointerEvent<HTMLButtonElement>,auto:boolean){
    const held=moving.current,view=viewport.current
    if(!held||event.pointerId!==held.pointer||!view)return
    if(!dragged.current&&Math.hypot(event.clientX-held.start.x,event.clientY-held.start.y)<4)return
    dragged.current=true
    const rect=view.getBoundingClientRect()
    if(auto){
      if(event.clientX>rect.right-20)view.scrollLeft+=16
      if(event.clientX<rect.left+20)view.scrollLeft-=16
      if(event.clientY>rect.bottom-20)view.scrollTop+=16
      if(event.clientY<rect.top+20)view.scrollTop-=16
    }
    return {x:bound(held.origin.x+event.clientX-held.start.x+view.scrollLeft-held.scroll.x),y:bound(held.origin.y+event.clientY-held.start.y+view.scrollTop-held.scroll.y)}
  }
  function cancel(){moving.current=null;last.current=null;setDraft(null)}
  function movePhoto(event:PointerEvent<HTMLButtonElement>){const p=position(event,true);if(p&&moving.current){last.current=p;setDraft({id:moving.current.id,point:p})}}
  function finish(){if(moving.current&&last.current)saveConceptPoint(doc,owner,moving.current.id,last.current,readOnly);cancel()}
  function cancelSize(){resize.current=null;setResizing(null)}
  function nudge(e:KeyboardEvent,id:string,point:Point){
    const step=e.shiftKey?24:8,directions:Record<string,Point>={ArrowUp:{x:0,y:-step},ArrowDown:{x:0,y:step},ArrowLeft:{x:-step,y:0},ArrowRight:{x:step,y:0}},delta=directions[e.key]
    if(!delta||readOnly)return
    e.preventDefault();e.stopPropagation();saveConceptPoint(doc,owner,id,{x:point.x+delta.x,y:point.y+delta.y},readOnly)
  }
  useEffect(()=>{if(mode!=='free'||readOnly){cancel();cancelSize()}},[mode,readOnly])
  const share=(image:ImageRef)=>parent.qStudio.share({item:owner,image:image.id,name:image.name})
  useEffect(()=>{
    const id=new URLSearchParams(parent.location.search).get('image')
    if(id&&images.some(ref=>ref.id===id)){
      choose(id);viewport.current?.querySelector('[data-image-id="'+CSS.escape(id)+'"]')?.scrollIntoView({block:'nearest'})
    }
  },[owner])
  return <div className="concept-photo-viewport"  data-mode={mode} data-image-only={!labels||undefined} ref={viewport} role="region" aria-label="Artwork variations" tabIndex={mode==='free'?0:undefined}>
    <div className="concept-photo-grid" style={mode==='free'?{minWidth:Math.max(240,...points.map((p,i)=>p.x+widthFor(images[i].id)+12)),minHeight:Math.max(200,...points.map(p=>p.y+180))}:undefined}>{images.map((image,i)=>{
      const count=counts[i]||0,point=points[i],active=choice===image.id,role=i===0?'Cover':'Variation '+i
      return <article onContextMenu={e=>{if((e.target as Element).closest('input,textarea'))return;e.preventDefault();e.stopPropagation();share(image)}} className="concept-photo-card"  key={image.id} data-selected={active||undefined} data-image-id={image.id} style={mode==='free'?{left:point.x,top:point.y,width:widthFor(image.id)}:undefined}>
        <ImageThumb className="concept-photo-select" image={image} label={'Show '+image.name+', '+image.stage} selected={active} fullscreenCorner hover={false}
          movement={mode==='free'&&!readOnly?{onPointerDown:e=>begin(e,image.id,point),onPointerMove:movePhoto,onPointerUp:finish,onPointerCancel:cancel,onLostPointerCapture:cancel,onKeyDown:e=>nudge(e,image.id,point),consumeDrag:()=>{const moved=dragged.current;dragged.current=false;return moved}}:undefined} onSelect={()=>{choose(image.id);return false}}/>
        {mode==='free'&&!readOnly&&<button type="button" className="concept-photo-grip" aria-label={'Move '+image.name} title="Drag or use arrow keys to move" onPointerDown={e=>begin(e,image.id,point)} onPointerMove={movePhoto} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel} onKeyDown={e=>nudge(e,image.id,point)}><Grip size={13}/></button>}
        {mode==='free'&&!readOnly&&<button className="concept-photo-resize" aria-label={'Resize '+image.name} title="Drag to resize or use left and right arrow keys" type="button"
          onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();resize.current={pointer:e.pointerId,id:image.id,x:e.clientX,width:widthFor(image.id)};e.currentTarget.setPointerCapture?.(e.pointerId)}}
          onPointerMove={e=>{const start=resize.current;if(start?.pointer===e.pointerId)setResizing({id:start.id,width:width(start.width+e.clientX-start.x)})}}
          onPointerUp={e=>{const start=resize.current;if(start?.pointer===e.pointerId)saveWidth(start.id,start.width+e.clientX-start.x);cancelSize()}}
          onPointerCancel={cancelSize} onLostPointerCapture={cancelSize} onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();e.stopPropagation();saveWidth(image.id,widthFor(image.id)+(e.key==='ArrowLeft'?-12:12))}}}><MoveDiagonal size={12}/></button>}
        {labels&&<BoardImageText doc={doc} image={image} fallback={image.name} readOnly={readOnly} linkItems pictureFeedback={false}/>}
        <div className="concept-photo-actions">
          <button type="button" title="Share artwork" aria-label={'Share '+image.name} onClick={()=>share(image)}><Share size={13}/></button>
          <button type="button" title={'Picture details · '+image.name} aria-label={'Picture details for '+image.name} aria-pressed={active} onClick={()=>choose(active?'':image.id)}><Info size={13}/></button>
          {i===0?<small>Cover</small>:!readOnly&&<button type="button" title="Use as cover" aria-label={'Use '+image.name+' as cover'} onClick={()=>setPrimary(doc,owner,image.id)}><Check size={13}/></button>}
          {(!readOnly||count>0)&&<button type="button" title={'Comment '+image.name} aria-label={'Discussion for '+role.toLowerCase()+' · '+image.name} onClick={()=>discuss(image,count)}><MessageCircle size={13}/>{count||''}</button>}
        </div>
      </article>
    })}</div></div>
}
export function linkConceptPhoto(doc:Y.Doc,owner:string,picture:string,me:Writer,parentImageId?:string){
  const id=discussionImageId(doc,picture)
  if(!writableDiscussion(doc,me)||parentImageId===id)return ''
  const asset=visualInventory(doc).items.get(owner)
  if(parentImageId||asset?.category==='Scene'){
    if(!artworkById(doc).has(id)||parentImageId&&!artworkById(doc).has(parentImageId))return ''
    return bindArtwork(doc,id,owner,'')?id:''
  }
  return asset&&linkMessagePhoto(doc,id,{kind:'asset',id:messageAssetId(doc,owner)},me)?id:''
}
export function ConceptSearch({doc,owner,parentImageId,readOnly,onPick}:{doc:Y.Doc;owner:string;parentImageId?:string;readOnly:boolean;onPick:(id:string)=>void}){
  const me=useContext(WriterContext),[open,show]=useState(false),[query,search]=useState(''),[status,report]=useState(''),[limit,more]=useState(20)
  const trigger=useRef<HTMLButtonElement>(null)
  useArtworkValue(doc,()=>referenceRevision(doc))
  if(readOnly)return null
  const normalized=itemSearchKey(query),hash=query.trim().startsWith('#'),pictures=open?referenceOptions(doc,'image').filter(row=>{
    if(row.ref.id===parentImageId)return false
    if((parentImageId||visualInventory(doc).items.get(owner)?.category==='Scene')&&!artworkById(doc).has(row.ref.id))return false
    const links=messagePhotoRefs(doc,row.target).filter(ref=>ref.kind==='asset').map(ref=>resolveMessageRef(doc,ref)?.label||'')
    const text=hash?links.join(' '):[row.label,row.context,...links].join(' ')
    return !normalized||itemSearchKey(text).includes(normalized)
  }):[]
  function close(){show(false);search('');more(20);trigger.current?.focus()}
  function pick(id:string){
    if(readOnly||!writableDiscussion(doc,me))return
    const linked=linkConceptPhoto(doc,owner,id,me,parentImageId)
    if(linked){onPick(linked);report('');close()}else report('This picture is no longer available.')
  }
  return <div className="concept-search"><button type="button" ref={trigger} title="Link an existing picture" aria-expanded={open} aria-label="Link an existing picture" onClick={()=>{if(open)close();else show(true)}}><Link2 size={15}/></button>
    {open&&<section aria-label="Link an existing picture" className="concept-search-panel" onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}}}>
      <label><Search size={14}/><input type="search" autoFocus aria-label="Search pictures or item hashtags" placeholder="Search pictures or #item" value={query} onChange={e=>{search(e.target.value);more(20)}}/><button aria-label="Close picture search" type="button" onClick={close}><X size={14}/></button></label>
      <div>{pictures.slice(0,limit).map(row=><button key={row.ref.id} type="button" onClick={()=>pick(row.target)}>{row.image&&<FramedPhoto doc={doc} image={row.image} fit="cover" alt=""/>}<span>{row.label}</span></button>)}
        {!pictures.length&&<small>No matching pictures</small>}{pictures.length>limit&&<button type="button" onClick={()=>more(n=>n+20)}>Show more</button>}</div>
      {status&&<p role="status">{status}</p>}</section>}
  </div>
}
export function ConceptPictureLinks({doc,image,readOnly}:{doc:Y.Doc;image:ImageRef;readOnly:boolean}){
  const me=useContext(WriterContext),navigation=useContext(MessageNavigation)
  return <MessageImageLinks doc={doc} imageId={image.id} me={me} readOnly={readOnly} onItem={navigation.onItem} onPassage={navigation.onPassage} onImage={id=>inspectBoardArtwork(doc,id)}/>
}
