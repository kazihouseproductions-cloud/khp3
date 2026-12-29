'use client'
/* eslint-disable @next/next/no-img-element -- Reference thumbnails are stored in the screenplay as local data URLs. */
import {FramedPhoto} from './PhotoPresentation'
import {useCallback,useEffect,useId,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {itemDescription} from './itemDescription'
import {Images} from 'lucide-react'
import type * as Y from 'yjs'
import {presentationName} from './assetNames'
import {ImageViewer} from './ImageViewer'
import {imagesFor,type VisualAsset,type ImageRef} from './visualAssets'

type Kind='images'|'cast'
type Open={kind:Kind;anchor:HTMLButtonElement;left:number;top?:number;bottom?:number;height:number;width:number}
type Props={doc:Y.Doc;scene:string;number:string;images:ImageRef[];cast:VisualAsset[];onOpenAsset:(key:string)=>void}
function place(kind:Kind,anchor:HTMLButtonElement):Open {
  const box=anchor.getBoundingClientRect(),vh=window.innerHeight||720,vw=window.innerWidth||1000
  const width=Math.min(312,vw-16),above=box.top-14,below=vh-box.bottom-14
  const common={kind,anchor,width,left:Math.max(8,Math.min(box.left,vw-width-8))}
  return below>=Math.min(205,above)?{...common,top:box.bottom+5,height:Math.max(55,Math.min(270,below))}:
    {...common,bottom:vh-box.top+5,height:Math.max(55,Math.min(270,above))}
}
type IndicatorProps={kind:Kind;label:string;count:number;open:boolean;panel:string;
  enter:(kind:Kind,anchor:HTMLButtonElement)=>void;leave:()=>void;show:(kind:Kind,anchor:HTMLButtonElement)=>void;
  blur:(next:EventTarget|null)=>void;toggle:(kind:Kind,anchor:HTMLButtonElement,keyboard:boolean)=>void;first:(kind:Kind,anchor:HTMLButtonElement)=>void}
function Indicator({kind,label,count,open,panel,enter,leave,show,blur,toggle,first}:IndicatorProps){
  return <button type="button" className="sc-indicator" aria-label={label} aria-haspopup="dialog" aria-expanded={open} aria-controls={open?panel:undefined}
    onPointerEnter={e=>{if(e.pointerType!=='touch')enter(kind,e.currentTarget)}} onPointerLeave={leave}
    onFocus={e=>show(kind,e.currentTarget)} onBlur={e=>blur(e.relatedTarget)} onClick={e=>toggle(kind,e.currentTarget,!e.detail)}
    onKeyDown={e=>{if(e.key==='ArrowDown'){e.preventDefault();e.stopPropagation();first(kind,e.currentTarget)}}}>
    {kind==='cast'?<span>+{count}</span>:<><Images size={14}/><span>{count}</span></>}</button>
}
export function CardAssets({doc,number,images,cast,onOpenAsset}:Props) {
  const [open,setOpen]=useState<Open|null>(null),[viewer,setViewer]=useState<ImageRef|null>(null)
  const panel=useRef<HTMLDivElement>(null),buttons=useRef<HTMLDivElement>(null),restore=useRef<HTMLButtonElement|null>(null)
  const pinned=useRef(false),skipFocus=useRef(false),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
  const id=useId(),line=useRef<HTMLDivElement>(null),measure=useRef<HTMLSpanElement>(null)
  const [visible,setVisible]=useState(2)
  const names=cast.map(a=>presentationName(a.name)),namesKey=JSON.stringify(names)
  useLayoutEffect(()=>{
    const row=line.current,widths=measure.current
    if(!row||!widths)return
    const layout=()=>{
      const width=row.getBoundingClientRect().width,labels=Array.from(widths.children) as HTMLElement[]
      if(!width||!labels.length)return
      const more=labels.pop()!.getBoundingClientRect().width+5
      let n=0,used=0
      for(const label of labels){
        const next=used+label.getBoundingClientRect().width+(n?4:0)
        if(next+(n+1<labels.length?more:0)>width)break
        used=next;n++
      }
      setVisible(n||1)
    }
    layout()
    if(typeof ResizeObserver==='undefined')return
    const observer=new ResizeObserver(layout);observer.observe(row);observer.observe(widths);return()=>observer.disconnect()
  },[namesKey])
  const shown=Math.min(visible,cast.length),extra=cast.length-shown
  function clear(){clearTimeout(timer.current)}
  const hide=useCallback(()=>{clearTimeout(timer.current);pinned.current=false;setOpen(null)},[])
  function show(kind:Kind,anchor:HTMLButtonElement){clear();if(!skipFocus.current)setOpen(place(kind,anchor))}
  function enter(kind:Kind,anchor:HTMLButtonElement){clear();if(!pinned.current)timer.current=setTimeout(()=>show(kind,anchor),130)}
  function leave(){clear();if(!pinned.current)timer.current=setTimeout(()=>{if(!panel.current?.contains(document.activeElement))hide()},220)}
  function refocus(anchor?:HTMLButtonElement|null){if(anchor?.isConnected){skipFocus.current=true;anchor.focus({preventScroll:true});skipFocus.current=false}}
  useEffect(()=>()=>clearTimeout(timer.current),[])
  useEffect(()=>{
    if(!open)return
    const outside=(e:Event)=>{const target=e.target as Node;if(!buttons.current?.contains(target)&&!panel.current?.contains(target))hide()}
    const key=(e:globalThis.KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();hide();refocus(open.anchor)}}
    const shifted=(e:Event)=>{if(!panel.current?.contains(e.target as Node))hide()}
    document.addEventListener('pointerdown',outside,true);document.addEventListener('focusin',outside,true);document.addEventListener('keydown',key)
    document.addEventListener('scroll',shifted,true);window.addEventListener('resize',hide)
    return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('focusin',outside,true);document.removeEventListener('keydown',key);document.removeEventListener('scroll',shifted,true);window.removeEventListener('resize',hide)}
  },[open,hide])
  const triggerEvents={
    enter,leave,show,
    blur:(next:EventTarget|null)=>{if(!panel.current?.contains(next as Node))leave()},
    toggle:(kind:Kind,anchor:HTMLButtonElement,keyboard:boolean)=>{
      if(pinned.current&&open?.kind===kind){hide();return}
      pinned.current=true;show(kind,anchor)
      if(keyboard)requestAnimationFrame(()=>panel.current?.querySelector('button')?.focus())
    },
    first:(kind:Kind,anchor:HTMLButtonElement)=>{pinned.current=true;show(kind,anchor);requestAnimationFrame(()=>panel.current?.querySelector('button')?.focus())}
  }
  return <><div ref={buttons} className="sc-indicators">
    {cast.length>0&&<div ref={line} className="sc-castline" aria-label={'Cast for scene '+number}>
      {cast.slice(0,shown).map((a,i)=><button key={a.key} type="button" className="sc-cast-name" data-asset-key={a.key} aria-label={'Open '+names[i]+' details'}
        onPointerEnter={e=>{if(e.pointerType!=='touch')enter('cast',e.currentTarget)}} onPointerLeave={leave}
        onFocus={e=>show('cast',e.currentTarget)} onBlur={e=>triggerEvents.blur(e.relatedTarget)} onClick={()=>{hide();onOpenAsset(a.key)}}>{names[i]}{i<shown-1?',':''}</button>)}
      {extra>0&&<Indicator kind="cast" label={'Show all '+cast.length+' cast members for scene '+number} count={extra} open={open?.kind==='cast'} panel={id} {...triggerEvents}/>}
      <span className="sc-cast-measure" ref={measure} aria-hidden="true">{names.map((name,i)=><span key={cast[i].key}>{name}{i<names.length-1?',':''}</span>)}<b>+{cast.length}</b></span>
    </div>}
    {images.length>0&&<Indicator kind="images" label={images.length+(images.length===1?' image':' images')+' for scene '+number} count={images.length} open={open?.kind==='images'} panel={id} {...triggerEvents}/>}
  </div>
    {open&&createPortal(<div ref={panel} id={id} role="dialog" aria-label={(open.kind==='images'?'Images':'Cast')+' for scene '+number}
      className="sc-asset-preview" style={{left:open.left,top:open.top,bottom:open.bottom,width:open.width,maxHeight:open.height}}
      onPointerEnter={clear} onPointerLeave={leave} onFocus={clear} onClick={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()}>
      <strong>{open.kind==='images'?'Images':'Cast'}</strong>
      {open.kind==='images'?<div className="sc-preview-gallery">{images.map(image=><button type="button" key={image.id} aria-label={'View '+image.name}
        onClick={()=>{restore.current=open.anchor;hide();setViewer(image)}}>
        <FramedPhoto loading="lazy" decoding="async" doc={doc} image={image} alt="" draggable={false}/><span>{image.name}</span></button>)}</div>:
        <div className="sc-preview-cast">{cast.filter(p=>!open.anchor.dataset.assetKey||p.key===open.anchor.dataset.assetKey).map(p=>{
          const key=p.key,label=presentationName(p.name),photo=imagesFor(doc,key)[0]
          return <button type="button" key={key} onClick={()=>{hide();onOpenAsset(key)}} aria-label={'Open '+label+' details'}>
            {photo?<FramedPhoto doc={doc} image={photo} loading="lazy" decoding="async" alt="" draggable={false}/>:<i aria-hidden="true">{Array.from(label)[0]}</i>}<span>{label}{open.anchor.dataset.assetKey&&itemDescription(doc,key)&&<small>{itemDescription(doc,key)}</small>}</span></button>
        })}</div>}
    </div>,document.body)}
    {viewer&&<ImageViewer image={viewer} close={restoreFocus=>{setViewer(null);if(restoreFocus!==false)refocus(restore.current)}}/>}</>
}
