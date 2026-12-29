'use client'
import {useCallback,useContext,useEffect,useId,useLayoutEffect,useRef,useState,useSyncExternalStore,type ImgHTMLAttributes,type PointerEvent} from 'react'
import {createPortal} from 'react-dom'
import {Crop,RotateCw,Undo2,X} from 'lucide-react'
import type * as Y from 'yjs'
import {ImageViewerScope} from './ArtFeedback'
import type {ImageRef} from './visualAssets'
import {dragPhotoFrame,fullPhoto,isFullPhoto,photoFrame,photoFrames,photoId,paintPhoto,presentedSize,retainedPhoto,rotatedSize,savePhotoFrame,setCrop,turnPhoto,type CropHandle,type PhotoFrame,type PhotoSource} from './photoFrame'
import './photoPresentation.css'

export function usePhotoFrame(doc:Y.Doc|null|undefined,image:PhotoSource){
  const id=photoId(image)
  const subscribe=useCallback((notify:()=>void)=>{
    if(!doc)return ()=>{}
    const store=photoFrames(doc),changed=(event:Y.YMapEvent<PhotoFrame>)=>{if(event.keysChanged.has(id))notify()}
    store.observe(changed);return ()=>store.unobserve(changed)
  },[doc,id])
  const read=()=>photoFrame(doc,image)
  return useSyncExternalStore(subscribe,read,read)
}
function loadPhoto(src:string){
  return new Promise<HTMLImageElement>((resolve,reject)=>{
    const image=new Image()
    image.onload=()=>resolve(image);image.onerror=()=>reject(Error('Image unavailable'));image.src=src
  })
}
type RenderedPhoto={src:string;users:number;url:string;ready:Promise<string>}
const rendered=new WeakMap<PhotoFrame,RenderedPhoto>()
function previewSize(frame:PhotoFrame){
  const size=presentedSize(frame),scale=Math.min(1,4096/Math.max(size.width,size.height))
  return {width:Math.max(1,Math.round(size.width*scale)),height:Math.max(1,Math.round(size.height*scale))}
}
function renderPhoto(f:PhotoFrame,src:string){
  const existing=rendered.get(f)
  if(existing?.src===src){existing.users++;return existing}
  const entry:RenderedPhoto={src,users:1,url:'',ready:Promise.resolve('')}
  entry.ready=loadPhoto(src).then(source=>{
    const size=previewSize(f),canvas=document.createElement('canvas')
    canvas.width=size.width;canvas.height=size.height
    const ctx=canvas.getContext('2d')
    if(!ctx)throw Error('Image canvas unavailable')
    paintPhoto(ctx,source,f,canvas.width,canvas.height)
    return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Image unavailable')),'image/png'))
  }).then(blob=>{if(entry.users)entry.url=URL.createObjectURL(blob);return entry.url})
  rendered.set(f,entry);return entry
}
function releasePhoto(f:PhotoFrame,entry:RenderedPhoto){
  if(--entry.users)return
  if(entry.url)URL.revokeObjectURL(entry.url)
  if(rendered.get(f)===entry)rendered.delete(f)
}
type PictureProps=Omit<ImgHTMLAttributes<HTMLImageElement>,'src'|'alt'>&{doc?:Y.Doc|null;image:PhotoSource;alt:string;fit?:'cover'|'contain';original?:boolean}
/** The shared record stores coordinates. Mounted pictures share a native PNG preview and release it together. */
export function FramedPhoto({doc:given,image,fit,original=false,style,alt,...props}:PictureProps){
  const scope=useContext(ImageViewerScope),saved=usePhotoFrame(given===undefined?scope.doc:given,image),frame=original?null:saved
  const [view,setView]=useState<{frame:PhotoFrame;source:string;url:string}|null>(null),source=image.src
  useEffect(()=>{
    if(!frame)return
    let live=true
    const entry=renderPhoto(frame,source)
    const show=(url:string)=>{if(live)setView({frame,source,url})}
    entry.ready.then(show).catch(()=>show(source))
    return ()=>{live=false;releasePhoto(frame,entry)}
  },[frame,source])
  const ready=frame&&view?.frame===frame&&view.source===source?view.url:''
  // Reserve the correct intrinsic aspect without hard-coding width/height on responsive thumbnails.
  const pending=frame&&!ready?previewSize(frame):null
  const src=pending?'data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${pending.width}" height="${pending.height}"/>`):ready||source
  // Native sizing and load events feed the zoom canvas and board measurements.
  // eslint-disable-next-line @next/next/no-img-element
  return <img {...props} alt={alt} style={fit?{...style,objectFit:fit}:style} src={src}/>
}

type EditorProps={doc:Y.Doc;image:ImageRef;initial:PhotoFrame|null;close:()=>void}
function FrameEditor({doc,image,initial,close}:EditorProps){
  const dialog=useRef<HTMLDialogElement>(null),canvas=useRef<HTMLCanvasElement>(null),heading=useId()
  const [draft,change]=useState<PhotoFrame|null>(initial),[error,setError]=useState('')
  const latest=usePhotoFrame(doc,image),conflict=latest!==initial
  const planeRef=useRef<HTMLDivElement>(null)
  const drag=useRef<{pointer:number;x:number;y:number;start:PhotoFrame;handle:CropHandle}|null>(null)
  const [history,setHistory]=useState<PhotoFrame[]>([])
  function remember(before:PhotoFrame){setHistory(values=>[...values.slice(-49),before])}
  function edit(next:PhotoFrame){if(draft){remember(draft);change(next)}}
  function undo(){const last=history.at(-1);if(last){change(last);setHistory(history.slice(0,-1))}}
  useLayoutEffect(()=>{const el=dialog.current!;if(el.showModal)el.showModal();else el.open=true;return ()=>{if(el.open)el.close?.()}},[])
  const [original,setOriginal]=useState<HTMLImageElement|null>(null)
  useEffect(()=>{
    let live=true
    loadPhoto(image.src).then(source=>{if(live){setOriginal(source);change(value=>value||fullPhoto(source.naturalWidth,source.naturalHeight))}}).catch(()=>{if(live)setError('The original image could not be opened.')})
    return ()=>{live=false}
  },[image.src])
  const plane=draft&&rotatedSize(draft),size=draft&&presentedSize(draft)
  useLayoutEffect(()=>{
    const el=canvas.current
    if(!el||!draft||!original)return
    const plane=rotatedSize(draft),scale=Math.min(1,960/Math.max(plane.width,plane.height))
    el.width=Math.max(1,Math.round(plane.width*scale));el.height=Math.max(1,Math.round(plane.height*scale))
    const ctx=el.getContext('2d')
    if(!ctx)return
    paintPhoto(ctx,original,{...draft,x:0,y:0,width:1,height:1},el.width,el.height)
  },[draft?.turn,original])
  function point(event:PointerEvent){
    const rect=planeRef.current?.getBoundingClientRect()
    if(!rect||!rect.width||!rect.height)return
    return {x:(event.clientX-rect.left)/rect.width,y:(event.clientY-rect.top)/rect.height}
  }
  function start(e:PointerEvent,handle:CropHandle){
    const p=point(e)
    if(!draft||!p||drag.current||e.button!==0)return
    e.preventDefault();e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId)
    drag.current={pointer:e.pointerId,...p,start:draft,handle}
  }
  function move(e:PointerEvent){
    const g=drag.current,p=point(e)
    if(g&&g.pointer===e.pointerId&&p)change(dragPhotoFrame(g.start,g.handle,p.x-g.x,p.y-g.y))
  }
  function finish(e:PointerEvent,cancel=false){
    const g=drag.current
    if(!g||g.pointer!==e.pointerId)return
    drag.current=null
    if(cancel){change(g.start);return}
    const p=point(e)
    if(p&&(p.x!==g.x||p.y!==g.y)){remember(g.start);change(dragPhotoFrame(g.start,g.handle,p.x-g.x,p.y-g.y))}
  }
  function percent(label:string,value:number,max:number,onChange:(n:number)=>void){
    return <label><span>{label}</span><input type="range" aria-label={label} min={label.startsWith('Crop')?3:0} max={Math.round(max*100)} step="1" value={Math.round(value*100)} disabled={max<.01} onChange={e=>onChange(Number(e.target.value)/100)}/><output>{Math.round(value*100)}%</output></label>
  }
  return createPortal(<dialog ref={dialog} className="photo-framing-dialog" aria-labelledby={heading} data-board-control="" onCancel={e=>{e.preventDefault();close()}} onPointerDown={e=>{e.stopPropagation();if(e.target===e.currentTarget){const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()}}} onClick={e=>e.stopPropagation()} onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();close()}}}>
    <header><h3 id={heading}>Frame photo</h3><button type="button" aria-label="Close photo framing" onClick={close}><X size={16}/></button></header>
    {draft&&plane?<><div className="photo-frame-preview"><div ref={planeRef} className="photo-frame-plane" style={{width:'min(100%, calc(clamp(130px, 32dvh, 280px) * '+(plane.width/plane.height)+'))',aspectRatio:plane.width+'/'+plane.height}}>
      <canvas ref={canvas} aria-label="Original photograph" role="img"/>
      <div className="photo-crop-region" aria-label="Move crop" style={{left:draft.x*100+'%',top:draft.y*100+'%',width:draft.width*100+'%',height:draft.height*100+'%'}}
        onPointerDown={e=>start(e,'move')} onPointerMove={move} onPointerUp={e=>finish(e)} onPointerCancel={e=>finish(e,true)} onLostPointerCapture={e=>finish(e,true)}>
        {(['nw','ne','sw','se'] as const).map(handle=><button type="button" key={handle} data-corner={handle} title="Drag crop corner" aria-label={'Resize crop '+({nw:'top left',ne:'top right',sw:'bottom left',se:'bottom right'}[handle])}
          onPointerDown={e=>start(e,handle)} onKeyDown={e=>{
            if(!e.key.startsWith('Arrow'))return
            e.preventDefault()
            const step=e.shiftKey ? .1 : .01
            edit(dragPhotoFrame(draft,handle,e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0,e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0))
          }}/>)}
      </div></div></div><div className="photo-frame-rotate"><button type="button" onClick={()=>edit(turnPhoto(draft))}><RotateCw size={14}/>Rotate 90°</button><button type="button" aria-label="Undo framing change" disabled={!history.length} onClick={undo}><Undo2 size={14}/>Undo</button><span>{size?.width} × {size?.height}</span></div>
    <div className="photo-frame-sliders">
      {percent('Crop width',draft.width,1,n=>edit(setCrop(draft,n)))}{percent('Crop height',draft.height,1,n=>edit(setCrop(draft,draft.width,n)))}
      {percent('Horizontal position',draft.x,1-draft.width,n=>edit(setCrop(draft,draft.width,draft.height,n,draft.y)))}{percent('Vertical position',draft.y,1-draft.height,n=>edit(setCrop(draft,draft.width,draft.height,draft.x,n)))}
    </div></>:!error&&<p role="status">Opening photo…</p>}
    {(error||conflict)&&<p role="status">{error||'The framing changed while you were editing. Reopen it to use the latest version.'}</p>}
    <footer><button type="button" disabled={!draft||isFullPhoto(draft)} onClick={()=>{if(draft)edit(fullPhoto(draft.originalWidth,draft.originalHeight))}}>Reset to original</button><button type="button" onClick={close}>Cancel</button>
      <button type="button" className="photo-frame-save" disabled={!draft||!!error||conflict} onClick={()=>{if(!draft)return;if(savePhotoFrame(doc,image,draft,initial))close();else setError('The original or your editing access changed. Reopen the photo to continue.')}}>Save framing</button></footer>
  </dialog>,document.body)
}
export function PhotoFrameControl({doc,image,readOnly=false,className='',label}:{doc:Y.Doc;image:ImageRef;readOnly?:boolean;className?:string;label?:string}){
  const [editing,open]=useState<{image:ImageRef;initial:PhotoFrame|null}|null>(null),trigger=useRef<HTMLButtonElement>(null)
  if(readOnly||!retainedPhoto(doc,image))return null
  return <><button ref={trigger} type="button" className={'photo-frame-control '+className} title="Crop, reposition or rotate" aria-label={label||'Frame '+image.name} aria-haspopup="dialog" data-board-control="" onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();open({image:{...image},initial:photoFrame(doc,image)})}}><Crop size={15}/>{label&&<span>{label}</span>}</button>
    {editing&&<FrameEditor doc={doc} {...editing} close={()=>{open(null);trigger.current?.focus({preventScroll:true})}}/>}</>
}
