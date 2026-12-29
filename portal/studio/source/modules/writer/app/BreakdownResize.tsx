import {useRef} from 'react'
export function BreakdownResize({label,width,save}:{label:string;width:number;save:(width:number)=>void}){
 const start=useRef<{x:number;w:number}|null>(null)
 const bound=(n:number)=>Math.max(150,Math.min(640,Math.round(n)))
 return <button className="breakdown-resize" aria-label={'Resize '+label+' card'} title="Resize card" onPointerDown={e=>{e.preventDefault();e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);start.current={x:e.clientX,w:e.currentTarget.closest('.dept-cell')!.getBoundingClientRect().width}}} onPointerMove={e=>{if(start.current)save(bound(start.current.w+e.clientX-start.current.x))}} onPointerUp={()=>{start.current=null}} onLostPointerCapture={()=>{start.current=null}} onKeyDown={e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();save(bound(width+(e.key==='ArrowRight'?12:-12)))}}}/>
}
