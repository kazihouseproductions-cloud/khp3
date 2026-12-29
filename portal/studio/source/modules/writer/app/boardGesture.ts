'use client'
import {useRef,useState,type PointerEvent} from 'react'

export function boardDragTarget(target:EventTarget|null,card:HTMLElement){
  if(!(target instanceof Element)||!card.contains(target))return false
  const action=target.closest('input,textarea,select,button,a,summary,[contenteditable="true"],[data-board-control]')
  return !action||action.matches('button.art-title,button.art-caption-value,button.art-note-text')
}
export function clipboardImages(data:DataTransfer|null){
  if(!data)return []
  const image=(f:File)=>f.type.startsWith('image/')||(!f.type&&/\.(png|jpe?g|webp)$/i.test(f.name))
  const files=Array.from(data.files||[]).filter(image)
  if(files.length)return files
  return Array.from(data.items||[]).flatMap(item=>{
    const file=item.kind==='file'?item.getAsFile():null
    return file&&image(file)?[file]:[]
  })
}
type Point={x:number;y:number}
export function inBoardRow(start:Point,index:number,width:number,gap=12):Point{
  return {x:start.x+index*(width+gap),y:start.y}
}
// Clip the whole group once, so cards keep their spacing at the board edges.
export function boardDelta(points:Iterable<Point>,dx:number,dy:number):Point{
  let minX=Infinity,minY=Infinity
  for(const point of points){minX=Math.min(minX,point.x);minY=Math.min(minY,point.y)}
  return {x:Math.max(-minX,dx),y:Math.max(-minY,dy)}
}
type Rect={left:number;top:number;width:number;height:number}
type Marquee={pointer:number;origin:Point;initial:Set<string>;active:boolean}
export function useBoardSelection(){
  const ids=useRef(new Set<string>()),draft=useRef<Marquee|null>(null)
  const [selected,setSelected]=useState(ids.current),[marquee,setMarquee]=useState<Rect|null>(null)
  function replace(next:Iterable<string>){
    const values=new Set(next)
    if(values.size!==ids.current.size||[...values].some(id=>!ids.current.has(id))){ids.current=values;setSelected(values)}
    return ids.current
  }
  function group(id:string,toggle=false){
    if(!toggle)return ids.current.has(id)?ids.current:replace([id])
    const next=new Set(ids.current)
    if(next.has(id))next.delete(id);else next.add(id)
    return replace(next)
  }
  function point(e:PointerEvent<HTMLElement>){
    const r=e.currentTarget.getBoundingClientRect()
    return {x:e.clientX-r.left,y:e.clientY-r.top}
  }
  function finish(e:PointerEvent<HTMLElement>,cancel=false){
    const g=draft.current
    if(!g||g.pointer!==e.pointerId)return
    if(cancel)replace(g.initial)
    else if(!g.active&&!e.shiftKey&&!e.metaKey&&!e.ctrlKey)replace([])
    draft.current=null;setMarquee(null)
  }
  const handlers={
    onPointerDown(e:PointerEvent<HTMLElement>){
      const el=e.target as HTMLElement
      if(draft.current||e.button!==0||e.altKey||e.pointerType==='touch'||(el!==e.currentTarget&&!el.hasAttribute('data-board-background')))return
      e.preventDefault();e.currentTarget.focus({preventScroll:true})
      e.currentTarget.setPointerCapture?.(e.pointerId)
      draft.current={pointer:e.pointerId,origin:point(e),initial:new Set(ids.current),active:false}
    },
    onPointerMove(e:PointerEvent<HTMLElement>){
      const g=draft.current
      if(!g||g.pointer!==e.pointerId)return
      const at=point(e),dx=at.x-g.origin.x,dy=at.y-g.origin.y
      if(!g.active&&Math.hypot(dx,dy)<3)return
      g.active=true
      const rect={left:Math.min(at.x,g.origin.x),top:Math.min(at.y,g.origin.y),width:Math.abs(dx),height:Math.abs(dy)}
      const board=e.currentTarget.getBoundingClientRect(),next=new Set<string>(e.shiftKey||e.ctrlKey||e.metaKey?g.initial:[])
      for(const card of e.currentTarget.querySelectorAll<HTMLElement>(':scope > [data-board-entry],:scope > [data-entry],:scope > .beat-stage > [data-board-entry]')){
        const r=card.getBoundingClientRect(),id=card.dataset.boardEntry||card.dataset.entry
        if(id&&r.right>=board.left+rect.left&&r.left<=board.left+rect.left+rect.width&&r.bottom>=board.top+rect.top&&r.top<=board.top+rect.top+rect.height)next.add(id)
      }
      replace(next);setMarquee(rect)
    },
    onPointerUp:(e:PointerEvent<HTMLElement>)=>finish(e),
    onPointerCancel:(e:PointerEvent<HTMLElement>)=>finish(e,true),
    onLostPointerCapture:(e:PointerEvent<HTMLElement>)=>finish(e,true)
  }
  return {selected,group,replace,clear:()=>replace([]),marquee,handlers}
}
