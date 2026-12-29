import React from 'react'
import Map46 from './Map46'
export function Plan42({src,angles=[],pins=[],active='',pick,move}:any){
 function place(e){
  const b=e.currentTarget.getBoundingClientRect()
  move?.({x:Math.max(0,Math.min(100,100*(e.clientX-b.left)/b.width)),y:Math.max(0,Math.min(100,100*(e.clientY-b.top)/b.height))})
 }
 return <div style={{position:'relative',background:'#eaf0ed',overflow:'hidden',cursor:move?'crosshair':'default',touchAction:'none'}} onPointerDown={e=>{if(move){e.currentTarget.setPointerCapture(e.pointerId);place(e)}}} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))place(e)}}>
 {src?<img draggable={false} style={{width:'100%',display:'block'}} src={src}/>:<div style={{aspectRatio:'16/10',background:'repeating-linear-gradient(#dde7e4 0 1px,transparent 1px 20px),repeating-linear-gradient(90deg,#dde7e4 0 1px,transparent 1px 20px)'}}/>}
 {angles.map(a=><svg key={a.id} viewBox="-80 -80 160 160" style={{pointerEvents:'none',position:'absolute',width:'65%',left:a.x+'%',top:a.y+'%',transform:'translate(-50%,-50%) rotate('+a.rotation+'deg)',opacity:a.id===active?1:.4}}><path d={'M0 0 L-'+a.width+' -61 H'+a.width+'Z'} fill="#13a67c46" stroke="#058b73"/></svg>)}
 {[...angles,...pins].map(a=><button type="button" key={a.id} title={a.name} onPointerDown={e=>{if(a.id!==active)e.stopPropagation()}} onClick={()=>pick?.(a.id)} style={{position:'absolute',top:a.y+'%',left:a.x+'%',transform:'translate(-50%,-50%)',padding:'2px 5px',fontSize:11,borderRadius:7,background:a.id===active?'#005c50':'#375562',color:'white'}}>{a.name}</button>)}</div>
}
import {mapKey51} from './mapLinks51'
export default function Angle42({shot,items,change,doc,locked,source,world,data,putPlan,inline=false}){
 const [whole,scope]=React.useState(false)
 const locs=items.filter(i=>/^locations?$|^sets?$/i.test(i.category))
 const zone=shot.zone50||(shot.angle42?.kind==='zone'?shot.angle42:null)
 const angle=shot.angle42?.kind==='zone'?null:shot.angle42
 const scene=mapKey51(shot),plan=data?.scenePlans51?.[scene]
 const loc=location51(shot,locs)
 const key=shot.map50||(angle||zone)?.mapKey||(plan?scene:loc?.assetKey||loc?.key||scene)
 function attach(a,kind){
  const value=a?{id:a.id,name:a.name,owner:a.owner,mapKey:a.mapKey,kind:a.kind}:null
  change({[kind==='zone'?'zone50':'angle42']:value,...(a?{map50:a.mapKey}:{}),...(kind==='zone'&&shot.angle42?.kind==='zone'?{angle42:null}:{})},whole)
 }
 const content=<div className="mapSource51">
 <div style={{display:'flex',gap:5,alignItems:'center',flexWrap:'wrap'}}>
 <select aria-label="Apply map choices to" value={whole?'scene':'shot'} onChange={e=>scope(e.target.value==='scene')}><option value="shot">This shot</option><option value="scene">Whole scene</option></select>
 <select style={{flex:1,minWidth:92}} disabled={locked} aria-label="Map source" value={key} onChange={e=>change({map50:e.target.value,angle42:null,zone50:null},whole)}>
 <option value={scene}>Scene {shot.scene} map</option><option value="global46">Global map</option>
 {locs.map(i=><option key={i.assetKey||i.key} value={i.assetKey||i.key}>{i.name}</option>)}</select>
 </div>
 <Map46 key={[source,key].join('/')} source={source} world={world} attached={angle?.id||zone?.id} initial={key} items={items} doc={doc} locked={locked} choose={locked?undefined:a=>attach(a,a.kind)} scenePlan={key===scene?plan||{}:null} putPlan={v=>putPlan(scene,v)} shots={data?.shots} currentShot={shot.id}/>
 {angle&&<button disabled={locked} onClick={()=>attach(null,'angle')}>Angle {angle.name} ×</button>}
 {zone&&<button disabled={locked} onClick={()=>attach(null,'zone')}>Zone {zone.name} ×</button>}
 </div>
 return inline?content:<details key={shot.id}><summary>Map{angle?' · Angle '+angle.name:''}{zone?' · '+zone.name:''}</summary>{content}</details>
}

function location51(shot,locs){
 const text=String(shot.location||shot.heading||'').toLowerCase()
 const loc=locs.filter(i=>i.name).sort((a,b)=>b.name.length-a.name.length).find(i=>text.includes(i.name.toLowerCase()))||locs.find(i=>shot.tags?.includes(i.name)||(shot.sceneId&&i.anchors?.includes(shot.sceneId)))
 return loc
}
export function SceneMaps51({shots,data,script,current,go}){
 const locs=(script.items||[]).filter(i=>/^locations?$|^sets?$/i.test(i.category)&&!i.from42)
 const groups=new Map()
 for(const shot of shots){
  const id=mapKey51(shot)
  if(!groups.has(id)||shot.id===current?.id)groups.set(id,shot)
 }
 return <section className="sceneMaps51" aria-label="Scene maps">{[...groups].map(([id,shot])=>{
  const auto=location51(shot,locs)
  const ref=shot.map50||shot.angle42?.mapKey||shot.zone50?.mapKey||(data.scenePlans51?.[id]?id:auto?.assetKey||auto?.key)
  const item=locs.find(i=>(i.assetKey||i.key)===ref)
  const plan=(ref==='global46'?script.global46:item?.plan42||data.scenePlans51?.[id])||{}
  return <article key={id} onClick={()=>go(shot)} aria-current={shot.id===current?.id}>
   <button type="button">Scene {shot.scene} · {item?.name||(ref==='global46'?'Global map':'Scene map')}</button>
   <div style={{pointerEvents:'none'}} inert><Plan42 src={plan.blueprint||plan.zoneMap||plan.map} angles={plan.angles} active={shot.angle42?.id} pins={plan.zones46}/></div>
   <small>{plan.angles?.length||0} angles · {plan.zones46?.length||0} zones</small>
  </article>
 })}</section>
}
