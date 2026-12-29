import {useState,useRef,useEffect} from 'react'
import {LabelMenu,Code46} from '../Labels46'
import {letterColor,shotColor,selected40,resize40,reorder40} from './layout40'
import {clock38,short38,frames37,shade37,Proxy39} from '../Board37'
const bladeCursor53=kind=>{
 const icon='<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><path d="M2 0V32" stroke="white" stroke-width="3"/><path d="M2 0V32" stroke="#113633"/><rect x="5" y="2" width="25" height="17" rx="4" fill="#175b52" stroke="white"/><text x="17" y="15" font-family="sans-serif" font-weight="bold" font-size="12" fill="white" text-anchor="middle">'+(kind==='shot'?'S':'P')+'</text></svg>'
 return 'url("data:image/svg+xml,'+encodeURIComponent(icon)+'") 2 14, crosshair'
}
const cursors53={shot:bladeCursor53('shot'),panel:bladeCursor53('panel')}
export function Rail40({shots,viewed,sel,choose,active,go,save,head,fps,timed,split,cut,letters,trash,undo,canUndo,merge,proxy,flip,assets,dropAsset,scrub,documentName,hideLabels=false,dashCode,mode46,change46}){
 const [snap,toggleSnap]=useState(true),[size,resize]=useState(154),tip=useRef(null)
 function align(n){if(!snap)return n;let nearest=n,d=6/zoom;for(const v of positions.values())if(Math.abs(n-v)<d){nearest=v;d=Math.abs(n-v)}return nearest}
 function at(e,start,n){const raw=Math.floor((e.clientX-e.currentTarget.getBoundingClientRect().left)/zoom)
 return Math.min(n-1,Math.max(cut?1:0,align(start+raw)-start))}
 const [dash,setDash]=useState(localStorage.shot45==='Code')
 const [loc42,locate]=useState(true)
 const [zoom,scale]=useState(2),[counts,count]=useState(false),[preview,draft]=useState(null)
 useEffect(()=>{const el=rail.current?.querySelector('[data-focused=true]');if(!el)return
 const a=el.getBoundingClientRect(),b=rail.current.getBoundingClientRect()
 if(a.right<b.left||a.left>b.right)rail.current.scrollLeft+=a.left-b.left-16
 },[active])
 const anchor=useRef(null),rail=useRef(null),drag=useRef(null),[target,hover]=useState('')
 const [camera,codes]=useState(true),[tone,color]=useState('Shots'),[rename,edit]=useState(null),[error,warn]=useState(false)
 const hint46=useRef(null)
 function unhint(){if(hint46.current)hint46.current.style.boxShadow='';hint46.current=null}
 const dragging=useRef(false), ruler=useRef(null)
 function scrubStart(e){
  if(!scrub||!length)return
  const el=e.currentTarget,box=rail.current.getBoundingClientRect()
  let x=e.clientX,raf,prev=-1
  dragging.current=true;el.setPointerCapture(e.pointerId)
  function tick(){
   if(x>box.right-22||x<box.left+22)rail.current.scrollLeft+=x>box.right-22?12:-12
   const n=Math.min(length-1,Math.max(0,Math.floor((x-box.left+rail.current.scrollLeft)/zoom)))
   const frame=align(n);if(frame!==prev){scrub(frame);prev=frame}
   raf=requestAnimationFrame(tick)
  }
  el.onpointermove=v=>x=v.clientX
  el.onlostpointercapture=()=>{cancelAnimationFrame(raf);dragging.current=false;el.onpointermove=null}
  tick()
 }
 const base=preview||shots,positions=new Map(),image=new Map(viewed.flatMap(s=>s.panels.map(p=>[p.id,p.image])))
 const groups=[],selected=new Set(selected40(shots,sel))
 let length=0
 for(const s of base){
  if(groups.at(-1)?.scene!==s.scene)groups.push({scene:s.scene,shots:[]})
  groups.at(-1).shots.push(s)
  for(const p of s.panels){positions.set(p.id,length);length+=frames37(p,fps)}
 }
 const flat=shots.flatMap(s=>s.panels),sh=shots.filter(s=>sel.ids.includes(s.id))
 useEffect(()=>{if(dragging.current)return;rail.current?.querySelector('[data-focused=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})},[active,timed])
 function pick(e,kind,s,p=s.panels[0],offset=0){
  const key=kind==='scene'?s.scene:kind==='shot'?s.id:p.id
  if(sel.kind!==kind&&sel.ids.length&&(e.shiftKey||e.metaKey||e.ctrlKey)){
   const next=new Set(selected),add=selected40(shots,{kind,ids:[key]})
   if(e.shiftKey&&anchor.current){
    const from=selected40(shots,{kind:anchor.current.kind,ids:[anchor.current.key]})
    const indices=[...from,...add].map(id=>flat.findIndex(v=>v.id===id)).filter(i=>i>=0)
    flat.slice(Math.min(...indices),Math.max(...indices)+1).forEach(v=>next.add(v.id))
   }else for(const id of add)next.add(id)
   choose({kind:'panel',ids:[...next],hasScene:sel.hasScene||sel.kind==='scene'||kind==='scene'})
   go(s.id,p.id,positions.get(p.id)+offset);return
  }
  let ids=[key]
  if(e.shiftKey&&anchor.current?.kind===kind){
   const keys=kind==='scene'?groups.map(t=>t.scene):(kind==='shot'?shots:flat).map(v=>v.id)
   const i=keys.indexOf(anchor.current.key),j=keys.indexOf(key)
   if(i>=0)ids=keys.slice(Math.min(i,j),Math.max(i,j)+1)
  }else{
   anchor.current={kind,key}
   if((e.metaKey||e.ctrlKey)&&sel.kind===kind)ids=sel.ids.includes(key)?sel.ids.filter(t=>t!==key):[...sel.ids,key]
  }
  choose({kind,ids});go(s.id,p.id,positions.get(p.id)+offset)
 }
 function handle(kind,parts){
  if(!timed||!save||cut)return null
  return <i title={'Resize '+kind} onClick={e=>e.stopPropagation()} onDragStart={e=>e.preventDefault()} onPointerDown={e=>{
   e.stopPropagation();e.preventDefault()
   const el=e.currentTarget,x=e.clientX;el.setPointerCapture(e.pointerId)
   let next
   el.onpointermove=ev=>{next=resize40(shots,parts.map(t=>t.id),Math.round((ev.clientX-x)/zoom),fps);draft(next)}
   el.onpointerup=()=>{if(next)save(next)}
   el.onlostpointercapture=()=>{draft(null);el.onpointermove=el.onpointerup=null}
  }}/>
 }
 function move(kind,key){
  return {draggable:!!save&&!cut,onDragStart:e=>{
   if(!save||cut||e.target.tagName==='I'){e.preventDefault();return}
   e.stopPropagation()
   drag.current=sel.kind===kind&&sel.ids.includes(key)?sel:{kind,ids:[key]}
   choose(drag.current)
   e.dataTransfer.setData('text/x-rail40',key);e.dataTransfer.setData('application/x-cue45',JSON.stringify(drag.current))
   const node=kind==='panel'?e.currentTarget:e.currentTarget.parentElement
   const rect=node.getBoundingClientRect()
   if(kind==='panel'){
    const ghost=node.cloneNode(true),s=shots.find(s=>s.panels.some(p=>p.id===key))
    const text=document.createElement('b')
    text.textContent=s.scene+'-'+s.shotCode+'-'+String.fromCharCode(65+s.panels.findIndex(p=>p.id===key))
    text.style.cssText='position:absolute;top:0;left:0;background:#244a45;color:white;padding:3px 6px;z-index:5'
    ghost.append(text);ghost.style.cssText='position:fixed;left:-9999px;top:0;overflow:hidden;width:'+Math.max(86,rect.width)+'px;height:'+rect.height+'px'
    document.body.append(ghost);e.dataTransfer.setDragImage(ghost,-15,-18);requestAnimationFrame(()=>ghost.remove())
   }else e.dataTransfer.setDragImage(node,-15,-18)
  },onDragEnd:()=>{unhint();drag.current=null;hover('')}}
 }
 function drop(s,p=null){
  return {onDragOver:e=>{e.preventDefault();e.stopPropagation();hover(s.scene);unhint()
   const kind=drag.current?.kind
   if(!kind)return
   const el=kind==='scene'?e.currentTarget.closest('.scene40'):kind==='shot'?e.currentTarget.closest('.shot40'):e.currentTarget
   if(!el)return
   const rect=el.getBoundingClientRect()
   hint46.current=el;el.style.boxShadow=kind==='panel'&&!p?'inset 0 0 0 3px #17946e':'inset '+(e.clientX>rect.left+rect.width/2?'-4':'4')+'px 0 #17946e'
  },onDrop:e=>{unhint();
   e.preventDefault();e.stopPropagation();hover('')
   if(!save)return
   if(e.dataTransfer.getData('text/x-story-tag'))return dropAsset(e,s,p||s.panels[0])
   if(!drag.current)return
   const node=drag.current.kind==='scene'?e.currentTarget.closest('.scene40'):drag.current.kind==='shot'?e.currentTarget.closest('.shot40')||e.currentTarget:e.currentTarget
   const rect=node.getBoundingClientRect()
   save(reorder40(shots,drag.current,s.id,p?.id,e.clientX>rect.x+rect.width/2));drag.current=null
  }}
 }
 function cutText(p,n){
 const s=shots.find(s=>s.panels.some(v=>v.id===p.id))
 let left=n,total=frames37(p,fps)
 if(cut==='shot'&&s){left+=s.panels.slice(0,s.panels.findIndex(v=>v.id===p.id)).reduce((a,t)=>a+frames37(t,fps),0);total=s.panels.reduce((a,t)=>a+frames37(t,fps),0)}
 const side=x=>clock38(x,fps)+' · '+x+'f'
 return side(left)+'  │  '+side(total-left)
 }
 const scroll=e=>{rail.current.scrollLeft+=Math.abs(e.deltaY)>Math.abs(e.deltaX)?e.deltaY:e.currentTarget===rail.current?0:e.deltaX
 if(cut&&timed&&tip.current){const x=e.clientX,y=e.clientY;requestAnimationFrame(()=>{
 const button=document.elementFromPoint(x,y)?.closest('.panel40')
 if(!button||!tip.current)return
 const p=flat.find(a=>a.id===button.dataset.pid);if(!p)return
 const start=positions.get(p.id),n=start+at({clientX:x,currentTarget:button},start,frames37(p,fps))
 tip.current.textContent=cutText(p,n-start)
 })}}
  return <div className="railBox40" style={{'--width43':size+'px','--height43':Math.round(size*9/16)+'px'} as any}>
 <output ref={tip} hidden style={{position:'fixed',pointerEvents:'none',background:'#1f3837',color:'white',padding:'4px 8px',borderRadius:5,zIndex:1000,font:'12px monospace'}}/>
 <div className="st-bar tools40" onWheel={scroll}>
 {timed&&<label>Zoom <input type="range" min=".25" max="32" step=".25" value={zoom} onChange={e=>scale(+e.target.value)}/></label>}
 <small style={{fontWeight:600}}>{documentName}</small>
 <select aria-label="Thumbnail size" value={size} onChange={e=>resize(+e.target.value)}><option value="108">Small</option><option value="154">Medium</option><option value="222">Large</option></select>
 {timed&&<button aria-pressed={snap} title="Snap to nearby panel, shot and scene boundaries" onClick={()=>toggleSnap(!snap)}>Snap</button>}<label>Color <select aria-label="Timeline color"  value={tone} onChange={e=>color(e.target.value)}>{['Shots','Scenes','Uniform'].map(t=><option key={t}>{t}</option>)}</select></label>
  {change46?<LabelMenu mode={mode46} set={change46}/>:dashCode==null&&<button aria-pressed={dash} onClick={()=>{localStorage.shot45=dash?'Shot':'Code';setDash(!dash)}}>Shot code</button>}
 <button aria-pressed={camera} onClick={()=>codes(!camera)}>Camera</button>
 <button aria-pressed={loc42} onClick={()=>locate(!loc42)}>Location</button><button aria-pressed={counts} onClick={()=>count(!counts)}>Frames</button>
 <button aria-pressed={proxy} onClick={()=>flip(!proxy)}>Proxies</button>
 {save&&<><button onClick={undo} disabled={!canUndo}>↶ Undo</button>
 <button disabled={!selected.size} onClick={trash}>Delete</button>
 {merge&&sel.kind==='shot'&&sh.length>1&&<button disabled={sh.some((s,i)=>s.scene!==sh[0].scene||shots.indexOf(s)!==shots.indexOf(sh[0])+i)} onClick={()=>merge(sh)}>Merge shots</button>}</>}
 </div>
 <div className="ruler41" style={{visibility:timed?'visible':'hidden',height:scrub?21:0,overflow:'hidden',touchAction:'none',cursor:'ew-resize'}} onPointerDown={scrubStart}><div ref={ruler} style={{position:'relative',height:21,width:length*zoom,background:'repeating-linear-gradient(to right,#50686288 0 1px,transparent 2px '+fps*zoom+'px)'+(zoom>=4?',repeating-linear-gradient(to right,#a4b6b9 0 1px,transparent 1px '+zoom+'px) left bottom/100% 5px no-repeat':'')}}>{timed&&Array.from({length:Math.ceil(length/fps/Math.ceil(46/(zoom*fps)))},(_,i)=>i*Math.ceil(46/(zoom*fps))).map(n=><small key={n} style={{position:'absolute',font:'11px system-ui',left:n*fps*zoom+4}}>{Math.floor(n/60)}:{String(n%60).padStart(2,'0')}</small>)}<b style={{position:'absolute',left:(head||0)*zoom,width:2,height:21,background:'#dc493f'}}>▾</b></div></div>
 <div className="rail40" onScroll={e=>{if(ruler.current)ruler.current.style.transform='translateX(-'+e.currentTarget.scrollLeft+'px)'}} tabIndex={0} ref={rail} onWheel={scroll}>
 {groups.map(({scene,shots:list},i)=><div key={scene+i} className="scene40" data-over={scene===target}>
 {rename===scene?<input autoFocus defaultValue={scene} aria-label="Rename scene" style={{position:'absolute',inset:'0 0 auto',height:21,width:'100%',outline:error?'2px solid red':''}} onFocus={e=>e.target.select()} onBlur={()=>edit(null)} onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape')edit(null);if(e.key==='Enter'){const val=e.currentTarget.value.trim();if(!val||shots.some(a=>a.scene!==scene&&String(a.scene).toLowerCase()===val.toLowerCase()))return warn(true);save(shots.map(a=>a.scene===scene?{...a,scene:val}:a));edit(null);choose({kind:'scene',ids:[val]})}}}/>:<button onDoubleClick={()=>{if(save){warn(false);edit(scene)}}} className="sceneTitle40" style={{background:shade37(scene),boxShadow:list.every(s=>s.panels.every(p=>selected.has(p.id)))?'inset 0 0 0 2px #102e2a':undefined}} {...move('scene',scene)} {...drop(list[0])} onClick={e=>pick(e,'scene',list[0])}>Scene {scene}　{loc42&&(list[0].heading||list[0].location)}{handle('scene',list.flatMap(s=>s.panels))}</button>}
 {list.map(s=><div key={s.id} className="shot40" style={{'--tone':tone==='Shots'?shotColor(base.indexOf(s)):tone==='Scenes'?shade37(scene):'#476674'}} data-all={s.panels.every(p=>selected.has(p.id))} {...drop(s)}>
 <button className="shotTitle40" {...move('shot',s.id)} onClick={e=>pick(e,'shot',s)}><Code46 mode={mode46||((dashCode??dash)?'Code':'Words')} s={s}/> {counts&&<small>{s.panels.reduce((a,b)=>a+frames37(b,fps),0)}f</small>}{handle('shot',s.panels)}</button>
 {s.panels.map((p,j)=>{
 const n=frames37(p,fps),start=positions.get(p.id)
 return <button key={p.id} data-review={p.review59?.some(r=>!r.done)||undefined} data-pid={p.id} className="panel40" data-focused={active===p.id} data-picked={selected.has(p.id)} style={{width:timed?n*zoom:size,cursor:cursors53[cut]||'grab'}} {...move('panel',p.id)} {...drop(s,p)} onPointerLeave={()=>tip.current.hidden=true} onPointerMove={e=>{
 if(!cut||!timed)return
 const t=tip.current,v=at(e,start,n);if(scrub&&start+v!==head&&!e.buttons)scrub(start+v)
 const bounds=rail.current.getBoundingClientRect()
 if(e.clientX<bounds.left+14||e.clientX>bounds.right-14)rail.current.scrollLeft+=e.clientX<bounds.left+14?-6:6
 t.hidden=false;t.textContent=cutText(p,v);t.style.left=Math.max(4,Math.min(innerWidth-t.offsetWidth-6,e.clientX-t.offsetWidth/2))+'px';t.style.top=e.clientY-32+'px'
 }} onClick={e=>{
 tip.current.hidden=true
 const offset=timed?at(e,start,n):0
  if(cut&&timed&&save)return split(s,p,offset)
 pick(e,'panel',s,p,offset)
 }}>
 <span>{!hideLabels&&<strong style={{color:letterColor(j)}}>{letters?String.fromCharCode(65+j):j+1}</strong>}{camera&&<small style={{fontWeight:700,overflow:'hidden',textOverflow:'ellipsis'}}>{short38(p.camera??s.camera)}</small>}{counts&&<small>{n}f</small>}</span>
 <div className="crop53"><div>{image.get(p.id)?<img draggable={false} src={image.get(p.id)}/>:proxy&&p.proxy39!==false&&<Proxy39 compact assets={assets} shot={{...s,camera:p.camera??s.camera}}/>}</div></div>
 {handle('panel',[p])}{timed&&head>=start&&head<start+n&&<em style={{left:(head-start)*zoom}}/>}</button>
 })}
 </div>)}</div>)}</div></div>
}
