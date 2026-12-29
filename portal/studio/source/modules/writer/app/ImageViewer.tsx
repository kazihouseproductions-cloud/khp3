import {Picture59} from './Picture59'
'use client'
import {useCallback,useContext,useEffect,useId,useLayoutEffect,useReducer,useRef,useState,type CSSProperties,type SyntheticEvent,type PointerEvent as ReactPointerEvent,type KeyboardEvent} from 'react'
import {createPortal} from 'react-dom'
import {ArrowUpRight,Expand,Info,MessageSquare,Minimize2,Minus,Plus,RotateCcw,X} from 'lucide-react'
import {artworkById,readImageCaption,visualInventory,type ImageRef} from './visualAssets'
import {writeBoardDrag} from './projectBoardDrag'
import {inspectBoardArtwork} from './boardArtworkInspector'
import {ArtworkTextFields} from './ArtCaption'
import {photoId} from './photoFrame'
import {SavePicture} from './MessageReferences'
import {WriterContext} from './RevisionSwitch'
import {ArtworkBindingHandle} from './ArtworkBindingHandle'
import {imageMessageThread} from './threadBoardData'
import {ImageFeedback,ImageViewerScope,imageNotes} from './ArtFeedback'
import type * as Y from 'yjs'
import {FramedPhoto,PhotoFrameControl,usePhotoFrame} from './PhotoPresentation'
import {dreamReferenceText} from './dreamReferences'
import './imageViewer.css'

type Size={width:number;height:number}
type Point={x:number;y:number}
type ViewProps={image:ImageRef;allowFeedback?:boolean;initialFeedback?:'new'|'list';initialSize?:Size;initialExpanded?:boolean;close:(restoreFocus?:boolean)=>void}
const emptySize:Size={width:0,height:0}
const limit=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n))
const stop=(event:SyntheticEvent)=>event.stopPropagation()

export function ImageViewer({image,initialSize,initialExpanded=false,initialFeedback,allowFeedback=true,close}:ViewProps){
  const [break60,show60]=useState(false)
  const {doc,readOnly,scene:activeScene}=useContext(ImageViewerScope),writer=useContext(WriterContext)
  const [feedback,showFeedback]=useState<'new'|'list'|''>(initialFeedback||''),[info,showInfo]=useState(false)
  const [,refresh]=useReducer((n:number)=>n+1,0)
  useEffect(()=>{if(!doc)return;doc.on('update',refresh);return ()=>doc.off('update',refresh)},[doc])
  const owner=doc&&image.owner && image.owner!=='feedback' ? visualInventory(doc).items.get(image.owner) : undefined
  const savedFrame=usePhotoFrame(doc,image),[original,showOriginal]=useState(false)
  const caption=doc&&(readImageCaption(doc,image.id)||dreamReferenceText(doc,image.id,'caption'))
  const record=doc&&image.owner!=='feedback'?artworkById(doc).get(photoId(image)):undefined
  const title=(record?.title||record?.name||image.title||image.name)?.trim(), threadCount=doc&&allowFeedback ? imageNotes(doc,image.id).length+Number(!!imageMessageThread(doc,image.id)) : 0
  const feedbackAvailable=!!doc && allowFeedback && (!readOnly || threadCount>0)
  const scene=doc?.getMap<{scene:string}>('artMarginAnchors').get(image.id)?.scene || (owner?.category==='Scene' ? owner.id : '') || (owner?.scenes.has(activeScene||'') ? activeScene : owner?.scenes.values().next().value) || activeScene || ''
  const details=[owner&&['Item',owner.name],image.stage&&['Stage',image.stage],image.assignedTo&&['Assigned to',image.assignedTo],image.dueDate&&['Due',image.dueDate]].filter((pair):pair is string[]=>Array.isArray(pair)&&!!pair[1])
  const hasInfo=!!(title||caption||details.length)
  const clickTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),moved=useRef(false)
  useEffect(()=>()=>clearTimeout(clickTimer.current),[])
  function openComments(mode:'new'|'list'){showInfo(false);showFeedback(mode)}
  function imageClick(){
    if(!feedbackAvailable||moved.current)return
    clearTimeout(clickTimer.current)
    clickTimer.current=setTimeout(()=>openComments(readOnly||threadCount?'list':'new'),250)
  }
  const panel=useRef<HTMLElement>(null),frame=useRef<HTMLDivElement>(null),viewport=useRef<HTMLDivElement>(null)
  const [size,setSize]=useState<Size>(emptySize),[natural,setNatural]=useState(initialSize||emptySize)
  const [zoom,setZoom]=useState(1),[expanded,expand]=useState(initialExpanded),[dragging,drag]=useState(false)
  const [bounds,setBounds]=useState<CSSProperties>({})
  const focal=useRef<{fx:number;fy:number;point?:Point}|null>(null)
  const gesture=useRef<{id:number;start:Point;left:number;top:number}|null>(null)
  const onClose=useRef(close)
  useLayoutEffect(()=>{onClose.current=close},[close])
  const measured=natural.width>0&&natural.height>0&&size.width>0&&size.height>0
  const fit=measured?Math.min(size.width/natural.width,size.height/natural.height):1
  const width=Math.max(1,Math.min(Math.round(natural.width*fit*zoom),Math.floor(size.width*zoom))),height=Math.max(1,Math.min(Math.round(natural.height*fit*zoom),Math.floor(size.height*zoom)))

  // Observe the fixed frame around the scrollport. Native scrollbars can resize
  // the scrollport, but must never feed back into the fitted image dimensions.
  useLayoutEffect(()=>{
    const el=frame.current!
    function measure(){
      const {width,height}=el.getBoundingClientRect()
      setSize(prev=>prev.width===width&&prev.height===height?prev:{width,height})
    }
    measure()
    const obs=new ResizeObserver(measure);obs.observe(el)
    return()=>obs.disconnect()
  },[expanded])
  useLayoutEffect(()=>{
    if(expanded)return
    const workspace=document.querySelector<HTMLElement>('.studio .workspace')
    if(!workspace)return
    const dock=workspace.querySelector<HTMLElement>('.workspace-dock.right')
    function measure(){
      const rect=workspace!.getBoundingClientRect(),rightDock=dock?.getBoundingClientRect()
      const next={top:Math.max(0,rect.top),right:Math.max(0,window.innerWidth-rect.right),height:Math.min(rect.height,window.innerHeight-rect.top),
        width:Math.min(rect.width,Math.max(rightDock?.width||0,Math.min(410,rect.width*.45),Math.min(310,rect.width)))}
      setBounds(prev=>prev.top===next.top&&prev.right===next.right&&prev.height===next.height&&prev.width===next.width?prev:next)
    }
    measure()
    const obs=new ResizeObserver(measure);obs.observe(workspace);if(dock)obs.observe(dock)
    window.addEventListener('resize',measure)
    return()=>{obs.disconnect();window.removeEventListener('resize',measure)}
  },[expanded])
  useLayoutEffect(()=>{
    viewport.current?.focus({preventScroll:true})
    const outside=(event:PointerEvent)=>{
      if(!panel.current?.contains(event.target as Node)&&!(event.target as Element)?.closest?.('.art-binding-dialog,.art-binding-status,.photo-framing-dialog,.pic59'))onClose.current(false)
    }
    document.addEventListener('pointerdown',outside,true)
    return()=>document.removeEventListener('pointerdown',outside,true)
  },[])

  const rememberFocus=useCallback((point?:Point)=>{
    const el=viewport.current
    if(!el||!measured)return
    const x=point?.x??el.clientWidth/2,y=point?.y??el.clientHeight/2
    focal.current={fx:limit((el.scrollLeft+x-Math.max(0,(el.clientWidth-width)/2))/width,0,1),
      fy:limit((el.scrollTop+y-Math.max(0,(el.clientHeight-height)/2))/height,0,1),point}
  },[width,height,measured])
  const changeZoom=useCallback((value:number,point?:Point)=>{
    const next=limit(Number(value.toFixed(3)),.25,16)
    if(zoom===next)return
    rememberFocus(point);setZoom(next)
  },[zoom,rememberFocus])
  useLayoutEffect(()=>{
    const el=viewport.current,a=focal.current
    if(!a||!el)return
    el.scrollLeft=a.fx*width+Math.max(0,(el.clientWidth-width)/2)-(a.point?.x??el.clientWidth/2)
    el.scrollTop=a.fy*height+Math.max(0,(el.clientHeight-height)/2)-(a.point?.y??el.clientHeight/2)
    focal.current=null
  },[width,height,zoom])
  useEffect(()=>{
    const el=viewport.current!
    const wheel=(event:WheelEvent)=>{
      event.preventDefault();event.stopPropagation()
      const units=event.deltaMode===1?16:event.deltaMode===2?el.clientHeight:1
      if(!event.ctrlKey&&(event.shiftKey||Math.abs(event.deltaX)>Math.abs(event.deltaY))){
        el.scrollLeft+=(event.deltaX||event.deltaY)*units;return
      }
      const r=el.getBoundingClientRect()
      changeZoom(zoom*Math.exp(-limit(event.deltaY*units,-160,160)*.0035),{x:event.clientX-r.left,y:event.clientY-r.top})
    }
    el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel)
  },[zoom,changeZoom])
  function stopDrag(){gesture.current=null;drag(false)}
  const toggleExpanded=()=>{rememberFocus();expand(value=>!value)}

  return createPortal(<section role={expanded?'dialog':'region'} aria-modal={expanded||undefined} aria-label={'Image viewer · '+image.name}
    className="art-viewer" ref={panel} style={expanded?undefined:bounds} data-expanded={expanded||undefined}
    onClick={stop} onDoubleClick={stop} onPointerDown={stop} onPointerMove={stop} onPointerUp={stop} onMouseDown={stop} onMouseUp={stop} onKeyUp={stop}
    onKeyDown={e=>{
      e.stopPropagation()
      if(e.key==='Escape'){e.preventDefault();if(feedback||info){showFeedback('');showInfo(false);viewport.current?.focus({preventScroll:true})}else close(true);return}
      const typing=(e.target as Element).closest?.('input,textarea,[contenteditable=true]')
      if(typing && e.key!=='Tab')return
      if(e.key==='+'||e.key==='='){e.preventDefault();changeZoom(zoom*1.5)}
      if(e.key==='-'){e.preventDefault();changeZoom(zoom/1.5)}
      if(e.key==='0'){e.preventDefault();changeZoom(1)}
      if(expanded&&e.key==='Tab'){
        const controls=panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled),textarea:not(:disabled),input:not(:disabled), [tabindex="0"]')
        if(!controls?.length)return
        const first=controls[0],last=controls[controls.length-1]
        if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
        if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
      }
    }}>
    <header className="art-viewer-tools"><div className="art-viewer-options">
      {doc&&writer.id&&(image.owner!=='feedback'||doc.getMap('feedbackAttachments').has(image.id))&&<SavePicture doc={doc} me={writer} imageId={image.id} readOnly={readOnly}/>}
      {doc&&artworkById(doc).has(photoId(image))&&<button type="button" aria-label="Open artwork details" title="Open artwork details" onClick={()=>{
        if(inspectBoardArtwork(doc,photoId(image),scene))close(false)
        else {showInfo(true);showFeedback('')}
      }}><ArrowUpRight size={15}/></button>}
      {doc&&<button style={{width:'auto',padding:'0 7px'}} title="Picture breakdown" onClick={()=>show60(true)}>{doc.getMap('crop62').has(image.id)?'Source breakdown':'Breakdown'}</button>}
      {break60&&doc&&<Picture59 doc={doc} owner={image.owner} scene={scene} image={image} readOnly={readOnly} close={()=>show60(false)}/>}
      {doc&&<PhotoFrameControl doc={doc} image={image} readOnly={readOnly}/>}
      {doc&&!readOnly&&<ArtworkBindingHandle doc={doc} image={image} scene={scene}/>}
      {hasInfo&&<button type="button" aria-label="Image information" aria-expanded={info} title="Image information" onClick={()=>{showInfo(!info);showFeedback('')}}><Info size={16}/></button>}
      {threadCount>0&&<button type="button" aria-label={'View '+threadCount+' image comments'} aria-expanded={feedback==='list'} onClick={()=>feedback==='list'?showFeedback(''):openComments('list')}><MessageSquare size={15}/>{threadCount}</button>}
      {feedbackAvailable&&!readOnly&&<button type="button" className="art-add-comment" aria-label="Add image comment" title="Add image comment" onClick={()=>openComments('new')}><MessageSquare size={15}/><span>Add comment</span></button>}
      <button type="button" title="Close image viewer" aria-label="Close image viewer" onClick={()=>close(true)}><X size={18}/></button>
    </div></header>
    {info&&hasInfo&&<section className="art-viewer-detail" aria-label="Image information"><div className="art-info-card">
      {expanded&&doc&&record?<ArtworkTextFields key={record.id} doc={doc} image={record} readOnly={readOnly}/>:!record&&<>{title&&<strong>{title}</strong>}{caption&&<p>{caption}</p>}</>}{details.length>0&&<dl>{details.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
    </div></section>}
    {feedback&&doc&&feedbackAvailable&&<div className="art-viewer-detail" aria-label="Viewer feedback"><ImageFeedback key={image.id} doc={doc} image={image} scene={scene} readOnly={readOnly} mode={feedback} setMode={showFeedback}/></div>}
    <div ref={frame} className="art-frame"><div ref={viewport} className="art-viewport" data-dragging={dragging} tabIndex={0} aria-label="Image canvas"
      onClick={e=>{if(!e.detail || e.detail===1)imageClick()}}
      onDoubleClick={e=>{clearTimeout(clickTimer.current);const rect=e.currentTarget.getBoundingClientRect();changeZoom(zoom===1?2:1,{x:e.clientX-rect.left,y:e.clientY-rect.top})}}
      onPointerDown={e=>{moved.current=false;const el=e.currentTarget;if(e.button!==0||gesture.current||el.scrollWidth<=el.clientWidth&&el.scrollHeight<=el.clientHeight)return
        el.focus({preventScroll:true});el.setPointerCapture(e.pointerId);gesture.current={id:e.pointerId,start:{x:e.clientX,y:e.clientY},left:el.scrollLeft,top:el.scrollTop};drag(true)}}
      onPointerMove={e=>{const g=gesture.current;if(g&&g.id===e.pointerId){if(Math.hypot(g.start.x-e.clientX,g.start.y-e.clientY)>4)moved.current=true;e.currentTarget.scrollLeft=g.left+g.start.x-e.clientX;e.currentTarget.scrollTop=g.top+g.start.y-e.clientY}}}
      onPointerUp={e=>{if(gesture.current?.id===e.pointerId)stopDrag()}} onLostPointerCapture={stopDrag} onPointerCancel={stopDrag}>
      <div className="art-plane" style={measured?{width,height}:undefined}><FramedPhoto doc={doc} image={image} original={original} draggable={false} alt={image.name}
        style={measured?{width,height}:undefined} onLoad={e=>{const img=e.currentTarget
          if(img.naturalWidth&&img.naturalHeight)setNatural(prev=>prev.width===img.naturalWidth&&prev.height===img.naturalHeight?prev:{width:img.naturalWidth,height:img.naturalHeight})}}/></div>
    </div></div>
    {!expanded&&doc&&record&&<div className="art-viewer-metadata"><ArtworkTextFields key={record.id} doc={doc} image={record} readOnly={readOnly}/></div>}
    <footer><button type="button" aria-label="Zoom out of artwork" title="Zoom out (−)" disabled={zoom<=.25} onClick={()=>changeZoom(zoom/1.5)}><Minus size={17}/></button>
      <output aria-label="Artwork zoom">{Math.round(zoom*100)}%</output><button type="button" aria-label="Zoom into artwork" title="Zoom in (+)" disabled={zoom>=16} onClick={()=>changeZoom(zoom*1.5)}><Plus size={17}/></button>
      <button className="art-fit" type="button" title="Fit image (0)" onClick={()=>changeZoom(1)}><RotateCcw size={13}/>Fit</button>
      {savedFrame&&<button type="button" className="art-fit" aria-pressed={original} title="View the uncropped original" onClick={()=>{showOriginal(!original);setZoom(1)}}>Original</button>}
      <button className="art-expand" type="button" title={expanded?'Return to side':'Expand image viewer'} aria-label={expanded?'Return to side':'Expand image viewer'} onClick={toggleExpanded}>{expanded?<Minimize2 size={17}/>:<Expand size={17}/>}</button>
    </footer>
  </section>,document.body)
}

type ThumbMovement={
  onPointerDown:(e:ReactPointerEvent<HTMLButtonElement>)=>void;onPointerMove:(e:ReactPointerEvent<HTMLButtonElement>)=>void;
  onPointerUp:()=>void;onPointerCancel:()=>void;onLostPointerCapture:()=>void;onKeyDown:(e:KeyboardEvent<HTMLButtonElement>)=>void;
  consumeDrag:()=>boolean
}
type ThumbProps={allowFeedback?:boolean;fullscreenCorner?:boolean;movement?:ThumbMovement;image:ImageRef;label?:string;className?:string;onOpen?:()=>void;onSelect?:()=>boolean;selected?:boolean;hover?:boolean;hoverTitle?:string;hoverDetail?:string}
export function ImageThumb({image,label,className='',onOpen,onSelect,selected,hover=true,hoverTitle,hoverDetail,movement,fullscreenCorner=false,allowFeedback=true}:ThumbProps){
  const {doc:artDoc}=useContext(ImageViewerScope)
  const canDragProjectImage=!!artDoc&&!movement&&image.owner!=='feedback'&&!!image.owner
  const [view,setView]=useState<(Size&{expanded:boolean})|null>(null),[at,setAt]=useState<Point|null>(null)
  const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),trigger=useRef<HTMLButtonElement>(null),restore=useRef(false)
  const tooltip=useId(),previousFocus=useRef<HTMLButtonElement|null>(null)
  function hide(){clearTimeout(timer.current);setAt(null)}
  function preview(){
    if(!hover||view||restore.current)return
    clearTimeout(timer.current);timer.current=setTimeout(()=>{
      const el=trigger.current;if(!el||document.querySelector('.art-viewer'))return
      const r=el.getBoundingClientRect(),w=Math.min(238,window.innerWidth-12),h=208
      setAt({x:limit(r.left,6,window.innerWidth-w-6),y:r.bottom+h+6<window.innerHeight?r.bottom+5:Math.max(5,r.top-h-5)})
    },220)
  }
  useEffect(()=>()=>clearTimeout(timer.current),[])
  useEffect(()=>{
    if(!at)return
    window.addEventListener('scroll',hide,true);window.addEventListener('resize',hide)
    return()=>{window.removeEventListener('scroll',hide,true);window.removeEventListener('resize',hide)}
  },[at])
  function open(expanded=false,opener:HTMLButtonElement|null=trigger.current){
    hide();previousFocus.current=opener
    const img=trigger.current?.querySelector('img')
    setView({width:img?.naturalWidth||0,height:img?.naturalHeight||0,expanded})
    onOpen?.()
  }
  function close(returnFocus=true){
    if(returnFocus&&previousFocus.current?.isConnected){
      restore.current=true;previousFocus.current.focus({preventScroll:true});restore.current=false
    }
    setView(null)
  }
  const thumb=<button ref={trigger} type="button" draggable={canDragProjectImage||undefined} onDragStart={e=>{
    if(!canDragProjectImage||!artDoc)return
    hide();e.stopPropagation();writeBoardDrag(e.dataTransfer,{key:image.sourceOwner||image.owner,imageId:image.id},artDoc)
  }} className={'art-thumb '+className} aria-label={label||'Inspect '+image.name}
    aria-pressed={selected} aria-describedby={at&&!view?tooltip:undefined}
    onMouseEnter={preview} onMouseLeave={hide} onFocus={preview} onBlur={hide}
    title={movement?'Drag to move · click to inspect · arrow keys to position':undefined}
    onPointerDown={e=>{e.stopPropagation();movement?.onPointerDown(e);hide()}} onPointerMove={movement?.onPointerMove}
    onPointerUp={movement?.onPointerUp} onPointerCancel={movement?.onPointerCancel} onLostPointerCapture={movement?.onLostPointerCapture}
    onMouseDown={stop} onKeyDown={e=>{movement?.onKeyDown(e);if(e.key==='Enter'||e.key===' ')e.stopPropagation()}}
    onClick={e=>{e.stopPropagation();if(!e.detail||!movement?.consumeDrag()){hide();if(!onSelect?.())open()}}} onDoubleClick={stop}>
    <FramedPhoto doc={artDoc} image={image} loading="lazy" draggable={false} alt={image.name}/></button>
  return <>{fullscreenCorner?<span className="art-inspectable">{thumb}
    <button type="button" className="art-fullscreen-corner" title="Examine full screen" aria-label={'Examine '+(image.title||hoverTitle||image.name)+' full screen'}
      onMouseDown={e=>{e.stopPropagation();e.preventDefault()}} onPointerDown={stop}
      onKeyDown={e=>{if(e.key==='Enter'||e.key===' ')e.stopPropagation()}}
      onClick={e=>{e.stopPropagation();open(true,e.detail===0?e.currentTarget:null)}}><Expand size={15}/></button></span>:thumb}
    {at&&!view&&createPortal(<div id={tooltip} className="art-hover" role="tooltip" style={{left:at.x,top:at.y}}><FramedPhoto doc={artDoc} image={image} alt=""/>
      <span>{hoverTitle??image.name}</span>{(hoverDetail??image.stage)&&<small>{hoverDetail??image.stage}</small>}</div>,document.body)}
    {view&&<ImageViewer key={image.id} image={image} initialSize={view} initialExpanded={view.expanded} allowFeedback={allowFeedback} close={close}/>}</>
}

export function PhotoFeedbackButton({doc,image,readOnly,scene}:{doc:Y.Doc;image:ImageRef;readOnly:boolean;scene?:string}){
  const scope=useContext(ImageViewerScope)
  const [mode,open]=useState<'list'|'new'|''>(''),trigger=useRef<HTMLButtonElement>(null)
  const [,refresh]=useReducer((n:number)=>n+1,0)
  useEffect(()=>{const store=doc.getMap('artBoardNotes');store.observe(refresh);return ()=>store.unobserve(refresh)},[doc])
  const count=imageNotes(doc,image.id).length+Number(!!imageMessageThread(doc,image.id))
  if(readOnly&&!count)return null
  return <><button ref={trigger} type="button" className="photo-feedback-button board-hover-action" title={count?'Picture feedback ('+count+')':'Add picture feedback'} aria-label={'Picture feedback for '+(image.title||image.name)} aria-expanded={!!mode} data-board-control="" onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();open(count?'list':'new')}}><MessageSquare size={14}/>{count>0&&<span>{count}</span>}</button>
    {mode&&<ImageViewerScope.Provider value={{doc,readOnly,scene:scene||scope.scene}}><ImageViewer image={image} initialFeedback={mode} close={restore=>{open('');if(restore!==false)trigger.current?.focus({preventScroll:true})}}/></ImageViewerScope.Provider>}</>
}
