import {useState,useEffect,useRef,useMemo} from 'react'
import {Play,Pause,Share2,StepBack,StepForward,Clapperboard} from 'lucide-react'
import './animatic.css'

import {Camera37,duration37,sequence37} from '../../../../Board37'
const q=parent.qStudio
const seconds=p=>Math.max(1/30,Number(p.duration)||2)
const tc=t=>[Math.floor(t/60),Math.floor(t%60),Math.floor(t%1*24)].map(n=>String(n).padStart(2,'0')).join(':')
export function spans(shots){
 let cursor=0
 return shots.flatMap((shot,si)=>{
  const start=cursor
  const rows=(shot.panels?.length?shot.panels:[{id:'blank',duration:2}]).map((panel,pi)=>{
   const at=cursor
   cursor+=seconds(panel)
   return {shot,si,panel,pi,at,end:cursor,start}
  })
  return rows.map(row=>({...row,finish:cursor}))
 })
}
function camera(row,t){
 const a=row.panel.cameraA||{},b=row.panel.cameraB||a
 const k=Math.min(1,Math.max(0,(t-row.at)/(row.end-row.at)*(row.panel.speed||1)))
 const value=(name,fallback)=>(a[name]??fallback)*(1-k)+(b[name]??fallback)*k
 return [value('zoom',1),value('x',0),value('y',0)]
}
export async function renderShot(rows,first,last,name,report,signal){
 const story=q.story(),fps=story.fps||24,width=story.width||1280
 const {BufferTarget,CanvasSource,Output,WebMOutputFormat,QUALITY_HIGH}=await import('mediabunny')
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=width*9/16
 const ctx=canvas.getContext('2d')
 ctx.scale(width/1280,width/1280);const target=new BufferTarget(),output=new Output({format:new WebMOutputFormat(),target})
 const source=new CanvasSource(canvas,{codec:'vp9',quality:QUALITY_HIGH})
 output.addVideoTrack(source,{frameRate:fps})
 try{
  await output.start()
  let prev,image,index=0
  for(let n=0;n<Math.round((last-first)*fps);n++){
   signal.throwIfAborted()
   const t=first+n/fps
   while(rows[index+1]&&rows[index].end<=t+1e-7)index++
   const row=rows[index]
   if(row!==prev){
    image=null
    if(row.panel.image){image=new Image();image.src=row.panel.image;await image.decode()}
    prev=row
   }
   ctx.fillStyle='white';ctx.fillRect(0,0,1280,720)
   if(image){
    const [zoom,x,y]=camera(row,t),s=Math.min(1280/image.width,720/image.height)*zoom
    ctx.drawImage(image,640-image.width*s/2-12.8*zoom*x,360-image.height*s/2-7.2*zoom*y,image.width*s,image.height*s)
   }
   await source.add(n/fps,1/fps)
   if(n%12===0)report(Math.floor(100*(t-first)/(last-first)))
  }
  await output.finalize()
  return new File([target.buffer],name+'.webm',{type:'video/webm'})
 }finally{if(output.state==='started')await output.cancel()}
}
export default function Animatic({shotId,panelId,expanded,onExpand,onStory,onVideo}){
 const [data,set]=useState(()=>q.story()),[playing,play]=useState(false),[scale,zoom]=useState(80),[info,setInfo]=useState(true),[height,size]=useState(96)
 const fps=data.fps||24,fmt=t=>duration37(Math.round(t*fps),fps,data.timeMode||'Frames')
 const rows=useMemo(()=>spans(data.shots),[data]),duration=rows.at(-1)?.end||0
 const [time,seek]=useState(()=>rows.find(r=>r.shot.id===shotId&&(!panelId||r.panel.id===panelId))?.at??0)
 const [error,fail]=useState(''),[job,working]=useState(''),abort=useRef(null),strip=useRef(null),drag=useRef(null),moving=useRef(null)
 const [status,saved]=useState(''),saving=useRef(Promise.resolve(true))
 useEffect(()=>{
   const flush=()=>saving.current
   q.flushStory=flush
   return()=>{if(q.flushStory===flush)delete q.flushStory}
 },[])
 const row=rows.find(r=>r.end>time)||rows.at(-1)
 useEffect(()=>{const refresh=()=>{if(!drag.current)set(q.story())};parent.addEventListener('storychange',refresh);return()=>{parent.removeEventListener('storychange',refresh);abort.current?.abort()}},[])
 useEffect(()=>{if(row)q.storyFocus={shot:row.shot.id,panel:row.panel.id}},[row])
 useEffect(()=>{
  if(!playing)return
  let frame,start=performance.now()
  const tick=now=>{const next=time+(now-start)/1000;seek(Math.min(duration,next));if(next>=duration)play(false);else frame=requestAnimationFrame(tick)}
  frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame)
 },[playing,duration])
 useEffect(()=>{
  const s=strip.current
  if(!s||drag.current)return
  if(time*scale>s.scrollLeft+s.clientWidth-15||time*scale<s.scrollLeft)s.scrollLeft=Math.max(0,time*scale-s.clientWidth*.25)
 },[scale,time])
 const toggle=()=>{if(time>=duration)seek(0);play(!playing)}
 function jump(t){play(false);seek(Math.max(0,Math.min(duration,t)))}
 function step(dir){const a=rows.indexOf(row);jump(rows[a+dir]?.at??(dir<0?0:duration))}
 useEffect(()=>{
  function key(e){if(e.target.closest('input,textarea,button,select,[contenteditable]'))return
   if(e.code==='Space')toggle();else if(e.key==='ArrowLeft'||e.key==='ArrowRight')step(e.key==='ArrowLeft'?-1:1);else return
   e.preventDefault()
  }
  document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key)
 })
 function persist(next){
  next.shots=sequence37(next.shots)
  saved('Saving…');fail('');set(next)
  const promise=saving.current=saving.current.then(async()=>{try{
   await q.saveStory(next);if(promise===saving.current){if(!drag.current)set(next);saved('Saved')}return true
  }catch(err){fail(err.message);saved('Unsaved');return false}})
 }
 function resize(r,amount,whole,base=data){
  const next=structuredClone(base),shot=next.shots[r.si]
  if(!shot.panels?.length)shot.panels=[{id:crypto.randomUUID(),duration:2}]
  const ratio=Math.max(1/fps,amount)/(r.finish-r.start)
  for(const [i,p] of shot.panels.entries())if(whole||r.pi===i)p.duration=Math.max(1,Math.round((whole?seconds(p)*ratio:amount)*fps))/fps
  return next
 }
 async function output(kind){
  play(false);fail('');abort.current=new AbortController()
  try{
   working('Preparing…')
   if(kind==='edit'){
    const files=[]
    for(const r of rows.filter(r=>!r.pi)){
     files.push(await renderShot(rows,r.start,r.finish,'Storyboard-'+r.shot.id,v=>working('Shot '+(r.si+1)+' · '+v+'%'),abort.current.signal))
    }
    await onVideo(files)
   }else{
    const file=await renderShot(rows,kind==='shot'?row.start:0,kind==='shot'?row.finish:duration,kind==='shot'?row.shot.name:'Animatic',v=>working(v+'%'),abort.current.signal)
    const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
   }
  }catch(err){if(err.name!=='AbortError')fail('Export failed. '+err.message)}finally{working('')}
 }
 if(!row)return <div className="anim36"><button onClick={()=>onStory()}>Create shots in Storyboard</button></div>
 const {shot,panel}=row,[z,x,y]=camera(row,time)
 const shots=rows.filter(r=>!r.pi)
 function tile(r,whole){
  const from=whole?r.start:r.at,length=(whole?r.finish:r.end)-from
  const img=whole?r.shot.panels?.find(p=>p.image)?.image:r.panel.image
  return <div key={whole?r.shot.id:r.panel.id} className="an36clip" style={{width:length*scale,height:whole&&expanded?28:height}} data-selected={whole?r.shot.id===shot.id:r.panel.id===panel.id}
   draggable={!job} onDragStart={e=>{if(drag.current){e.preventDefault();return}moving.current={r,whole};e.dataTransfer.setData('text/plain',r.shot.id)}}
   onDragOver={e=>{if(moving.current?.whole===whole)e.preventDefault()}} onDragEnd={()=>moving.current=null}
   onDrop={e=>{
    e.preventDefault();const src=moving.current
    if(src?.whole!==whole||!whole&&src.r.si!==r.si)return
    const next=structuredClone(data),list=whole?next.shots:next.shots[r.si].panels
    if(!list?.length)return
    const [a,b]=whole?[src.r.si,r.si]:[src.r.pi,r.pi]
    list.splice(b,0,list.splice(a,1)[0]);persist(next);jump(from)
   }}
   onClick={e=>{if(!(e.target as HTMLElement).closest('i'))jump(from+length*(e.clientX-e.currentTarget.getBoundingClientRect().left)/e.currentTarget.getBoundingClientRect().width)}}
   onDoubleClick={()=>{q.animaticMode=true;onStory(r.shot.id,r.panel.id)}}>
   <b>{whole?r.shot.name:String.fromCharCode(65+r.pi)} · {fmt(length)}</b>
   {img&&(!whole||!expanded)&&<img src={img} draggable={false} alt=""/>}
   <i title="Drag to change duration" onPointerDown={e=>{
    if(job)return
    e.stopPropagation();e.preventDefault();play(false);e.currentTarget.setPointerCapture(e.pointerId)
    drag.current={x:e.clientX,base:data,ratio:length/e.currentTarget.parentElement.getBoundingClientRect().width}
   }} onPointerMove={e=>{
    const d=drag.current;if(!d)return
    d.next=resize(r,length+(e.clientX-d.x)*d.ratio,whole,d.base);set(d.next);seek(from)
   }} onLostPointerCapture={()=>{const d=drag.current;drag.current=null;if(d?.next)persist(d.next)}}/>
  </div>
 }
 return <div className="anim36">
 <div className="an36tools"><strong>Storyboard sequence</strong>
 <button aria-pressed={expanded} onClick={()=>{q.animaticMode=true;onStory(shot.id,panel.id)}}><Clapperboard size={15}/> Animatic</button>
 <button onClick={()=>{q.animaticMode=false;onStory(shot.id,panel.id)}}>Draw</button>
 <span>{status}</span><span style={{flex:1}}/>
 <button aria-pressed={info} onClick={()=>setInfo(!info)}>Shot info</button>
 <button onClick={()=>q.share({name:shot.name,shot:shot.id,panel:panel.id,animatic:true})}><Share2 size={14}/> Share</button>
 {job?<button onClick={()=>abort.current?.abort()}>{job} · Cancel</button>:<select aria-label="Export storyboard" value="" onChange={e=>void output(e.target.value)}>
 <option disabled value="">Export</option><option value="all">Full animatic · WebM</option><option value="shot">Current shot · WebM</option><option value="edit">Append shots to video timeline</option></select>}
 </div>
 {error&&<div role="alert">{error} {status==='Unsaved'&&<button onClick={()=>{const a=document.createElement('a');a.download='Storyboard-timing.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);saving.current=Promise.resolve(true)}}>Download unsaved timing</button>}</div>}
 <div className="an36body">
 <section><div><img hidden={!panel.image} alt="" src={panel.image||undefined} style={{transform:'scale('+z+') translate('+(-x)+'%,'+(-y)+'%)'}}/></div></section>
 {info&&<aside style={{resize:'horizontal',direction:'rtl',flex:'none',width:280,minWidth:190,maxWidth:'45%'}}><div dir="ltr"><h3>{shot.name}</h3><Camera37 value={shot.camera} set={camera=>persist({...data,shots:data.shots.map(a=>a.id===shot.id?{...a,camera}:a)})}/>{['cameraNotes','description','action','dialogue','location'].map(key=><label key={key}><small>{key==='cameraNotes'?'Camera notes':key}</small><textarea style={{width:'100%',marginBottom:10}} value={shot[key]||''} onChange={e=>persist({...data,shots:data.shots.map(a=>a.id===shot.id?{...a,[key]:e.target.value}:a)})}/></label>)}<details><summary>Assets</summary>{shot.tags?.join(' · ')}</details></div></aside>}
 </div>
 <div className="an36tools"><button aria-label="Previous panel" onClick={()=>step(-1)}><StepBack size={16}/></button>
 <button aria-label={playing?'Pause':'Play'} onClick={toggle}>{playing?<Pause size={18}/>:<Play size={18}/>}</button>
 <button aria-label="Next panel" onClick={()=>step(1)}><StepForward size={16}/></button>
 <output>{fmt(time)} / {fmt(duration)}</output>
 {['Shot',...(expanded?['Panel']:[])].map(k=><label key={k}>{k} <input key={k+(k==='Shot'?shot.id:panel.id)+row.end} type="number" min=".04" step=".01" disabled={!!job} defaultValue={(k==='Shot'?row.finish-row.start:row.end-row.at).toFixed(2)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}} onBlur={e=>{if(+e.target.value>0&&e.target.value!==e.target.defaultValue)persist(resize(row,+e.target.value,k==='Shot'))}}/> s</label>)}
 <span style={{flex:1}}/><label>Height<input type="range" min="54" max="170" value={height} onChange={e=>size(+e.target.value)}/></label><label>Zoom<input type="range" min="15" max="240" value={scale} onChange={e=>zoom(+e.target.value)}/></label></div>
 <div className="an36strip" ref={strip}><div style={{width:duration*scale,position:'relative'}}>
 <div className="an36ruler" style={{backgroundSize:scale+'px 100%'}} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);jump(duration*e.nativeEvent.offsetX/e.currentTarget.offsetWidth)}} onPointerMove={e=>{if(e.buttons===1)jump(duration*e.nativeEvent.offsetX/e.currentTarget.offsetWidth)}}/>
 <div style={{display:'flex'}}>{shots.map(r=>tile(r,true))}</div>
 {expanded&&<div style={{display:'flex'}}>{rows.map(r=>tile(r,false))}</div>}
 <div className="an36head" style={{left:time*scale}}/>
 </div></div></div>
}
