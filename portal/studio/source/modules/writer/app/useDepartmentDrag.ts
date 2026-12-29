'use client'
import {useEffect,useRef,type PointerEvent as ReactPointer, type RefObject} from 'react'

type Track={name:string;index:number;left:number;width:number}
type Gesture={pointer:number;from:Track;tracks:Track[];scroller:HTMLElement;scroll:number;start:number;x:number;y:number;on:boolean;lastDelta?:number;frame:number;to:Track;after:boolean}
export function useDepartmentDrag(grid:RefObject<HTMLDivElement|null>,reorder:(from:string,to:string,after:boolean)=>void){
  const current=useRef<Gesture|null>(null),finish=useRef(reorder)
  finish.current=reorder
  useEffect(()=>{
    function step(){
      const g=current.current,el=grid.current;if(!g||!g.on||!el)return
      const bounds=g.scroller.getBoundingClientRect(),sticky=el.querySelector<HTMLElement>('.is-script')?.offsetWidth||0
      const start=bounds.left+sticky,end=bounds.right,edge=Math.min(48,(end-start)/4)
      if(g.x>end-edge)g.scroller.scrollLeft+=Math.min(16,Math.ceil((g.x-end+edge)/3))
      else if(g.x<start+edge)g.scroller.scrollLeft-=Math.min(16,Math.ceil((start+edge-g.x)/3))
      const delta=g.x-g.start+g.scroller.scrollLeft-g.scroll,center=g.from.left+g.from.width/2+delta
      if(g.lastDelta===delta){g.frame=requestAnimationFrame(step);return}
      g.lastDelta=delta
      const next=g.tracks.filter(t=>t.name!==g.from.name)
      const before=next.find(t=>center<t.left+t.width/2)
      g.to=before||next.at(-1)||g.from;g.after=!before
      const targetIndex=before?next.indexOf(before):next.length,origin=g.tracks.indexOf(g.from)
      for(let i=0;i<g.tracks.length;i++){
        const t=g.tracks[i],shift=t===g.from?delta:i>origin&&i<=targetIndex?-g.from.width:i<origin&&i>=targetIndex?g.from.width:0
        el.style.setProperty('--dept-shift-'+t.index,'translateX('+Math.round(shift)+'px)')
      }
      g.frame=requestAnimationFrame(step)
    }
    function move(e:PointerEvent){
      const g=current.current,el=grid.current;if(!g||e.pointerId!==g.pointer||!el)return
      g.x=e.clientX;g.y=e.clientY
      if(!g.on&&Math.abs(g.x-g.start)>4){
        g.on=true;el.dataset.reordering='true'
        el.querySelectorAll<HTMLElement>('[data-dept-track="'+g.from.index+'"]').forEach(node=>{node.dataset.grabbed='true'})
        step()
      }
      if(g.on&&e.cancelable)e.preventDefault()
    }
    function end(commit:boolean){
      const g=current.current;if(!g)return;current.current=null;cancelAnimationFrame(g.frame)
      const el=grid.current
      if(el){delete el.dataset.reordering;el.querySelectorAll<HTMLElement>('[data-grabbed]').forEach(n=>delete n.dataset.grabbed)
        for(const track of g.tracks)el.style.removeProperty('--dept-shift-'+track.index)}
      if(commit&&g.on&&g.to.name!==g.from.name)finish.current(g.from.name,g.to.name,g.after)
    }
    const up=(e:PointerEvent)=>{const g=current.current;if(!g||g.pointer!==e.pointerId)return
      if(g.on){cancelAnimationFrame(g.frame);g.x=e.clientX;step()}end(true)}
    const cancel=()=>end(false),key=(e:KeyboardEvent)=>{if(e.key==='Escape')cancel()}
    window.addEventListener('pointermove',move,{passive:false});window.addEventListener('pointerup',up)
    window.addEventListener('pointercancel',cancel);window.addEventListener('blur',cancel);window.addEventListener('keydown',key)
    return()=>{cancel();window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',cancel);window.removeEventListener('blur',cancel);window.removeEventListener('keydown',key)}
  },[grid])
  return (e:ReactPointer<HTMLElement>,column:string)=>{
    if(e.button!==0||!e.isPrimary||current.current||!grid.current)return
    const scroller=grid.current.closest<HTMLElement>('.dept-scroll');if(!scroller)return
    const tracks=Array.from(grid.current.querySelectorAll<HTMLElement>('[data-column-name]')).map(node=>{
      const r=node.getBoundingClientRect();return {name:node.dataset.columnName!,index:Number(node.dataset.colIndex),left:r.left,width:r.width}
    })
    const from=tracks.find(t=>t.name===column);if(!from||tracks.length<2)return
    e.currentTarget.setPointerCapture(e.pointerId)
    current.current={pointer:e.pointerId,from,tracks,scroller,scroll:scroller.scrollLeft,start:e.clientX,x:e.clientX,y:e.clientY,on:false,frame:0,to:from,after:false}
  }
}
