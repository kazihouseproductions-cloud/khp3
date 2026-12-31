import {useEffect,useId,useState} from 'react'
import type * as Y from 'yjs'

type XY={x:number;y:number}
type Box=XY&{width:number;height:number}
type Edge={from:string;to:string}
type Drag={from:string;old?:string;point:XY}
const center=(b:Box)=>({x:b.x+b.width/2,y:b.y+b.height/2})
function port(b:Box,p:XY){
 const c=center(b),dx=p.x-c.x,dy=p.y-c.y
 if(Math.abs(dx)*b.height>Math.abs(dy)*b.width)return {...c,x:c.x+Math.sign(dx)*b.width/2}
 return {...c,y:c.y+(dy>=0?1:-1)*b.height/2}
}
function curve(a:XY,b:XY,box:Box){
 const horizontal=a.y===center(box).y
 const x=(a.x+b.x)/2,y=(a.y+b.y)/2
 return 'M'+a.x+','+a.y+' C'+(horizontal?[x,a.y,x,b.y]:[a.x,y,b.x,y]).join(' ')+' '+b.x+','+b.y
}
export function BoardLinks({doc,boxes,scale,readOnly,canvas}:{doc:Y.Doc;boxes:Map<string,Box>;scale:number;readOnly:boolean;canvas:any}){
 const links=doc.getMap<Edge>('moodConnections')
 const [,refresh]=useState(0)
 const [drag,set]=useState<Drag|null>(null)
 const [active,pick]=useState('')
 const marker=useId().replace(/:/g,'')
 useEffect(()=>{const update=()=>refresh(n=>n+1);links.observe(update);return()=>links.unobserve(update)},[links])
 useEffect(()=>{
  const clear=(e:KeyboardEvent)=>{if(e.key==='Escape'){set(null);pick('')}}
  const away=(e:PointerEvent)=>{if(!(e.target as Element)?.closest?.('.pm-links'))pick('')}
  document.addEventListener('keydown',clear);document.addEventListener('pointerdown',away)
  return()=>{document.removeEventListener('keydown',clear);document.removeEventListener('pointerdown',away)}
 },[])
 function coords(e:PointerEvent){
  const rect=canvas.current.getBoundingClientRect()
  return {x:(e.clientX-rect.left)/scale,y:(e.clientY-rect.top)/scale}
 }
 useEffect(()=>{
  const el=canvas.current
  if(!el||readOnly)return
  function start(e:PointerEvent){
   const node=(e.target as Element)?.closest?.('[data-connect]')
   if(!node||e.button!==0)return
   e.preventDefault();e.stopPropagation()
   const from=node.getAttribute('data-connect')!,old=node.getAttribute('data-rewire')||undefined
   set({from,old,point:coords(e)})
  }
  el.addEventListener('pointerdown',start,true)
  return()=>el.removeEventListener('pointerdown',start,true)
 },[canvas,readOnly,scale])
 useEffect(()=>{
  if(readOnly){if(drag)set(null);return}
  if(!drag)return
  function move(e:PointerEvent){const point=coords(e);set(v=>v?{...v,point}:null)}
  function finish(e:PointerEvent){
   const direct=document.elementsFromPoint(e.clientX,e.clientY)
    .map(el=>el.closest('.pm-card[data-board-entry]'))
    .find(el=>el&&el.getAttribute('data-board-entry')!==drag!.from&&canvas.current.contains(el))
   const target=direct||Array.from(canvas.current.querySelectorAll('.pm-card[data-board-entry]')).find((card:Element)=>{
    if(card.getAttribute('data-board-entry')===drag!.from)return false
    const r=card.getBoundingClientRect()
    return e.clientX>=r.left-8&&e.clientX<=r.right+8&&e.clientY>=r.top-8&&e.clientY<=r.bottom+8
   }) as Element|undefined
   const to=target?.getAttribute('data-board-entry'),from=drag!.from
   if(to&&to!==from&&boxes.has(to)&&boxes.has(from)&&canvas.current.contains(target)){
    const store=doc.getMap<Y.Map<unknown>>('projectMoodPlacements')
    const kind=store.get(from)?.get('kind')
    if(kind==='generator'||(store.get(to)?.get('kind')==='generator'&&kind!=='note')){set(null);return}
    const id=JSON.stringify([from,to].sort())
    doc.transact(()=>{if(drag!.old)links.delete(drag!.old);links.set(id,{from,to})})
    pick(id)
   }
   set(null)
  }
  function cancel(){set(null)}
  window.addEventListener('pointermove',move);window.addEventListener('pointerup',finish);window.addEventListener('pointercancel',cancel)
  return()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',finish);window.removeEventListener('pointercancel',cancel)}
 },[!!drag,readOnly,boxes,scale])
 const origin=drag&&boxes.get(drag.from)
 return <svg className="pm-links" onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
  <defs><marker orient="auto" id={marker} refX="6" refY="4" markerWidth="7" markerHeight="8"><path d="M0 0L6 4L0 8" fill="#548879"/></marker></defs>
  <g transform={'scale('+scale+')'}>
  {[...links].map(([id,{from,to}])=>{
   const source=boxes.get(from),target=boxes.get(to)
   if(!source||!target||drag?.old===id)return null
   const a=port(source,center(target)),b=port(target,center(source)),d=curve(a,b,source)
   return <g key={id}>
    <path d={d} stroke={active===id?'#1c745a':'#689486'} strokeWidth={2} fill="none" markerEnd={'url(#'+marker+')'}/>
    {!readOnly&&<path d={d} stroke="transparent" strokeWidth={14} fill="none" pointerEvents="stroke" cursor="pointer" onClick={()=>pick(id===active?'':id)}><title>Select connection</title></path>}
    {!readOnly&&active===id&&<>
     <circle cx={a.x} cy={a.y} r={7} data-connect={to} data-rewire={id}/>
     <circle cx={b.x} cy={b.y} r={7} data-connect={from} data-rewire={id}/>
     <g transform={'translate('+(a.x+b.x)/2+' '+(a.y+b.y)/2+')'} pointerEvents="all" cursor="pointer" onClick={()=>{links.delete(id);pick('')}}>
      <title>Disconnect</title><circle r="11" fill="white" stroke="#80998e"/><path d="M-4 -4L4 4M4 -4L-4 4" stroke="#425b54" strokeWidth={2}/>
     </g>
    </>}
   </g>
  })}
  {drag&&origin&&<path d={curve(port(origin,drag.point),drag.point,origin)} stroke="#3e806d" fill="none" strokeWidth="2" strokeDasharray="6 4"/>}
  </g>
 </svg>
}
