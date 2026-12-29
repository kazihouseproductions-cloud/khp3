'use client'
import {FramedPhoto} from './PhotoPresentation'
import {useEffect,useId,useRef,useState,type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {GalleryHorizontalEnd} from 'lucide-react'
import {ImageViewer} from './ImageViewer'
import type {ImageRef} from './visualAssets'

type Props={images:ImageRef[];show:number;name:string;openGallery:()=>void;thumbnail:(image:ImageRef)=>ReactNode}
export function SheetPictureStack({images,show,name,openGallery,thumbnail}:Props){
  const trigger=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null),id=useId()
  const [pos,setPos]=useState<{x:number;y:number;width:number;maxHeight:number}|null>(null)
  const [viewer,inspect]=useState<ImageRef|null>(null)
  function cancel(){if(timer.current)clearTimeout(timer.current)}
  function open(){
    cancel();if(!trigger.current||viewer||images.length<2)return
    const r=trigger.current.getBoundingClientRect(),width=Math.min(window.innerWidth-12,350)
    const above=r.top-8,below=window.innerHeight-r.bottom-8,needed=Math.min(370,Math.ceil(images.length/3)*93+40)
    const useAbove=below<needed&&above>below,maxHeight=Math.max(80,Math.min(needed,useAbove?above:below))
    setPos({x:Math.max(6,Math.min(r.right-width,window.innerWidth-width-6)),y:useAbove?Math.max(5,r.top-maxHeight-4):r.bottom+3,width,maxHeight})
  }
  function later(){cancel();timer.current=setTimeout(()=>{if(!panel.current?.contains(document.activeElement))setPos(null)},190)}
  useEffect(()=>()=>cancel(),[])
  const showing=pos!==null
  useEffect(()=>{
    if(!showing)return
    const outside=(e:Event)=>{const node=e.target as Node;if(!panel.current?.contains(node)&&!trigger.current?.contains(node)){cancel();setPos(null)}}
    const scroll=(e:Event)=>{if(!panel.current?.contains(e.target as Node))setPos(null)}
    const key=(e:globalThis.KeyboardEvent)=>{if(e.key==='Escape'){setPos(null);trigger.current?.focus({preventScroll:true});setPos(null)}}
    const resize=()=>setPos(null)
    window.addEventListener('scroll',scroll,true);window.addEventListener('resize',resize);document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',key)
    return()=>{window.removeEventListener('scroll',scroll,true);window.removeEventListener('resize',resize);document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',key)}
  },[showing])
  const display=images.slice(0,Math.max(1,show)),hidden=images.length-display.length
  return <div className="sheet-image-cell" onClick={e=>e.stopPropagation()}><div className="grid-images" style={{gridTemplateColumns:'repeat('+display.length+',minmax(0,1fr))'}}>
    {display.map(image=><div className="sheet-image-tile" key={image.id}>{thumbnail(image)}</div>)}</div>
    <button type="button" ref={trigger} className={'sheet-gallery-link'+(images.length>1?' has-count':'')} title={'View artwork for '+name} aria-label={'View artwork for '+name}
      aria-expanded={images.length>1?!!pos:undefined} aria-controls={pos?id:undefined} onMouseEnter={open} onMouseLeave={later} onFocus={open} onBlur={later}
      onKeyDown={e=>{if(e.key==='ArrowDown'&&images.length>1){e.preventDefault();open();requestAnimationFrame(()=>panel.current?.querySelector('button')?.focus())}}}
      onClick={()=>{cancel();setPos(null);openGallery()}}>{hidden? '+'+hidden:<GalleryHorizontalEnd size={14}/>}</button>
    {pos&&createPortal(<div ref={panel} id={id} className="sheet-image-popup" role="region" aria-label={'Pictures for '+name}
      style={{left:pos.x,top:pos.y,width:pos.width,maxHeight:pos.maxHeight}} onMouseEnter={cancel} onMouseLeave={later} onFocus={cancel} onBlur={later}
      onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
      {images.map(image=><button type="button" key={image.id} aria-label={'Examine '+image.name} title={image.name}
        onClick={()=>{cancel();setPos(null);inspect(image)}}><FramedPhoto loading="lazy" image={image} alt={image.name}/></button>)}</div>,document.body)}
    {viewer&&<ImageViewer image={viewer} close={restore=>{inspect(null);if(restore!==false)trigger.current?.focus({preventScroll:true});setPos(null)}}/>}
  </div>
}
