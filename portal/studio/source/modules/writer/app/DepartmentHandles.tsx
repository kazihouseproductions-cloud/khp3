'use client'
import {useRef,type KeyboardEvent,type PointerEvent} from 'react'
import {departmentLabel} from './departmentLayout'

type SizeProps={axis:'width'|'height';label:string;measure:()=>number;resize:(value:number|null,commit:boolean)=>void}
export function SizeHandle({axis,label,measure,resize}:SizeProps){
  const drag=useRef<{start:number;size:number;last:number}|null>(null)
  const col=axis==='width',coord=(e:PointerEvent)=>col?e.clientX:e.clientY
  const limit=(v:number)=>Math.round(Math.max(col?100:72,Math.min(col?940:2600,v)))
  function key(e:KeyboardEvent){
    const direction=e.key===(col?'ArrowLeft':'ArrowUp')?-1:e.key===(col?'ArrowRight':'ArrowDown')?1:0
    if(direction){e.preventDefault();e.stopPropagation();resize(limit(measure()+direction*(e.shiftKey?48:12)),true)}
    if(e.key==='Enter'||e.key==='Home'){e.preventDefault();resize(null,true)}
  }
  return <span contentEditable={false} data-board-ui="" className={'dept-grip '+axis} role="separator" tabIndex={0} aria-label={'Resize '+label} aria-orientation={col?'vertical':'horizontal'} title={'Drag to resize '+label+'. Double-click to fit.'}
    onDragStart={e=>{e.preventDefault();e.stopPropagation()}} onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();const size=measure();drag.current={start:coord(e),size,last:size};e.currentTarget.setPointerCapture(e.pointerId)}}
    onPointerMove={e=>{const d=drag.current;if(!d)return;d.last=limit(d.size+coord(e)-d.start);resize(d.last,false)}}
    onPointerUp={e=>{if(!drag.current)return;const {last,start}=drag.current;drag.current=null;if(coord(e)!==start)resize(last,true)}}
    onLostPointerCapture={()=>{if(drag.current){resize(drag.current.last,true);drag.current=null}}}
    onDoubleClick={e=>{e.preventDefault();e.stopPropagation();resize(null,true)}} onKeyDown={key}/>
}
export function HiddenSeam({names,restore}:{names:string[];restore:()=>void}){
  const text=names.map(departmentLabel).join(', ')
  return <button type="button" className="dept-hidden-seam" aria-label={'Show hidden columns: '+text} title={'Show '+text} onClick={restore}><i/><i/></button>
}
