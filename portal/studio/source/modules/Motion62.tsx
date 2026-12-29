import {Play} from 'lucide-react'
import React,{useState,useEffect} from 'react'
const cameraHome={x:0,y:0,zoom:1}
export function Motion({panel,patch,readOnly}){
 const [end,pick]=useState('A'),[progress,setProgress]=useState<number|null>(null)
 const A=panel.cameraA||cameraHome,B=panel.cameraB||cameraHome
 const point=end==='A'?A:B
 const at=progress!=null?Math.min(1,progress*(panel.speed||1)):(end==='A'?0:1)
 const mix=k=>A[k]+(B[k]-A[k])*at
 const change=(values)=>{setProgress(null);patch({cameraA:A,cameraB:B,['camera'+end]:{...point,...values}})}
 useEffect(()=>{
  if(progress==null)return
  const start=performance.now()
  let id
  function tick(now){
   const t=(now-start)/(1000*(+panel.duration||2))
   if(t<1){setProgress(t);id=requestAnimationFrame(tick)}
   else{pick('B');setProgress(null)}
  }
  id=requestAnimationFrame(tick)
  return ()=>cancelAnimationFrame(id)
 },[progress!=null,panel.id])
 return <div className="st-motion">
  <div className="st-line">{['A','B'].map((k,i)=><button key={k} aria-pressed={end===k} onClick={()=>{setProgress(null);pick(k)}}>{k} · {i?'End':'Start'}</button>)}<button onClick={()=>setProgress(progress===null?0:null)}><Play size={14}/>{progress===null?'Test':'Stop'}</button></div>
  <div className="st-frame">{panel.image?<img src={panel.image} style={{transform:'scale('+mix('zoom')+') translate('+(-mix('x'))+'%,'+(-mix('y'))+'%)'}}/>:<small>Draw a panel to preview the move</small>}</div>
  <fieldset disabled={readOnly}><label>Speed<select value={panel.speed||1} onChange={e=>patch({speed:+e.target.value})}>{[.5,1,1.5,2,3].map(v=><option key={v} value={v}>{v}×</option>)}</select></label>{['x','y','zoom'].map(k=><label key={k}>{k==='x'?'Pan':k==='y'?'Tilt':'Zoom'}<input type="range" min={k==='zoom'?1:-50} max={k==='zoom'?4:50} step={k==='zoom'?.05:1} value={point[k]} onChange={e=>change({[k]:+e.target.value})}/><span>{+point[k].toFixed(2)}{k==='zoom'?'×':'%'}</span></label>)}
  <div className="st-line"><button onClick={()=>patch({cameraA:B,cameraB:A})}>Reverse</button><button onClick={()=>change(cameraHome)}>Reset {end}</button></div></fieldset>
 </div>
}
