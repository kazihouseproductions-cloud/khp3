import {Motion} from '../../Motion62'
import {apply51,inherit51,writePlan51} from '../../mapLinks51'
import {Code46,LabelMenu} from '../../Labels46'
import Angle42 from '../../Angle42'
import Schedule41 from './Schedule41'
import ScriptReferences from './ScriptReferences'
import {Rail40} from '../../flow/Rail40'

import {remapSound} from '../../anchor39'
import Bible39 from '../../Bible39'
import {Proxy39,Code38,cameraNotes45,short38,Camera37,Strip37,sequence37,shade37} from '../../Board37'
import {useState,useRef,useEffect,useLayoutEffect} from 'react'
import {createPortal} from 'react-dom'
import {ArrowRight,Film,ImagePlus,PencilLine,Plus,Highlighter,Trash2,Camera} from 'lucide-react'
import {screenplayLayout} from './sceneLayout'
import {languagePassage} from './languageVersions'
import {parseSceneHeading} from './catalog'
import {visualInventory} from './visualAssets'
import {shotTypes} from './shotTypes'
import {scriptMarks} from './scriptTags'

const uid=()=>crypto.randomUUID()
export function PlanMenu({choices,value,name,select,readOnly}){
 const [editing,edit]=useState(false)
 const names=new Map([['main',name+' 1'],...choices])
 return <div className="cvTabs">
  <select aria-label={'Saved '+name} value={value} onChange={e=>select(e.target.value)}>
   {Array.from(names).map(([id,n])=><option key={id} value={id}>{n}</option>)}
  </select>
  {!readOnly&&(!editing?<button title={'New '+name} aria-label={'New '+name} onClick={()=>edit(true)}><Plus size={15}/></button>:
  <form onSubmit={e=>{e.preventDefault();const n=e.currentTarget.elements.namedItem('scriptName').value.trim();if(!n)return;const id=uid();choices.set(id,n);edit(false);select(id)}}>
    <input name="scriptName" aria-label="Script name" autoFocus maxLength={60} defaultValue={name+' '+(names.size+1)} onFocus={e=>e.target.select()} onKeyDown={e=>{if(e.key==='Escape')edit(false)}}/>
    <button>Create</button><button type="button" onClick={()=>edit(false)}>Cancel</button>
  </form>)}
 </div>
}
function ShotSketch({save,close}){
 const ref=useRef(null),[color,ink]=useState('#243a31')
 return <div className="cvSketch"><canvas width={960} height={540} ref={ref}
  onPointerDown={e=>{const c=e.currentTarget,ctx=c.getContext('2d'),b=c.getBoundingClientRect();c.setPointerCapture(e.pointerId);ctx.strokeStyle=color;ctx.lineWidth=4;ctx.lineCap='round';ctx.beginPath();ctx.moveTo((e.clientX-b.left)*c.width/b.width,(e.clientY-b.top)*c.height/b.height)}}
  onPointerMove={e=>{const c=e.currentTarget;if(!c.hasPointerCapture(e.pointerId))return;const ctx=c.getContext('2d'),b=c.getBoundingClientRect();ctx.lineTo((e.clientX-b.left)*c.width/b.width,(e.clientY-b.top)*c.height/b.height);ctx.stroke()}}/>
  <div className="cvTabs"><input aria-label="Ink" type="color" value={color} onChange={e=>ink(e.target.value)}/>
  <button onClick={()=>ref.current.getContext('2d').clearRect(0,0,960,540)}>Clear</button>
  <button onClick={close}>Cancel</button>
  <button onClick={()=>{const ctx=ref.current.getContext('2d');ctx.globalCompositeOperation='destination-over';ctx.fillStyle='white';ctx.fillRect(0,0,960,540);ref.current.toBlob(save)}}>Save sketch</button></div>
 </div>
}
function shotFrom(doc,scene,sceneNumber,parts,sequence,language){
 let speaker='',action=[],dialogue=[]
 const inventory=visualInventory(doc),tags=new Set<string>(),tagKeys=new Set<string>(),characters=new Set<string>()
 const include=key=>{const asset=inventory.items.get(key);if(asset){tags.add(asset.name);tagKeys.add(key);if(asset.category==='Cast')characters.add(asset.name)}}
 for(const a of inventory.byScene?.get(scene.id)||[])include(a.key)
 for(const row of scene.rows){
  for(const entry of ('entry'in row?[row.entry]:row.columns.flat())){
   if(entry.type==='Character')speaker=(languagePassage(doc,entry.id,language)||String(entry.text)).replace(/\s*\((?:CONT['’]?D|CONTINU(?:ED|OUS)|MORE)\)/gi,'').trim()
   const m=parts.find(r=>r.id===entry.id)
   if(!m)continue
   for(const hit of inventory.byBlock.get(entry.id)||[])if(hit.start<m.end&&hit.end>m.start)include(hit.key)
   if(entry.type==='Dialogue'||entry.type==='Parenthetical'){
    if(speaker){characters.add(speaker);tags.add(speaker)}
    if(entry.type==='Dialogue')dialogue.push([speaker.replace(/\s*\((?:CONT['’]?D|CONTINU(?:ED|OUS)|MORE)\)/gi,'').trim(),m.text].filter(Boolean).join(': '))
   }else if(entry.type==='Action')action.push(m.text)
  }
 }
 const location=parseSceneHeading(scene.heading).location||''
 if(location)tags.add(location)
 return {id:uid(),name:'S'+sceneNumber+' · Shot '+sequence,shotCode:String(sequence),scene:sceneNumber,heading:scene.heading,sceneId:scene.id,passages:parts,description:'',action:action.join('\n'),dialogue:dialogue.join('\n'),camera:'',cameraNotes:'',location:scene.heading||location,characters:[...characters],tags:[...tags],tagKeys:[...tagKeys],panels:[{id:uid(),duration:4,image:''}]}
}
function CameraIcon({code}){
 const r=code==='W'?2.1:code==='CU'?6:3.5
 return <svg viewBox="0 0 28 18" width="28" height="18" fill="none" stroke="currentColor" aria-hidden="true">
  <rect x="1" y="1" width="26" height="16" rx="2"/>
  {(code==='2S'?[9,19]:[14]).map(x=><g key={x}><circle cx={x} cy={code==='W'?8:7} r={r}/><path d={'M'+(x-r*1.5)+' 16q'+r*1.5+' '+(code==='CU'?-5:-7)+' '+r*3+' 0'}/></g>)}
 </svg>
}
export function PlanningScript({doc,language,initialScene,tabs,takeHost,readOnly}){
 const q=parent.qStudio,layout=screenplayLayout(doc),scenes=layout.scenes
 const [sceneId,choose]=useState(initialScene),[current,pick]=useState(''),[line,draw]=useState(false),[parts,mark]=useState([]),[sketch,sketching]=useState(false)
 const [format,formatTo]=useState(localStorage.label46||'Scene'),[dock,dockTo]=useState(null),[timed,timeView]=useState(false),[head,seek]=useState(0),[playing,play]=useState(false)
 const dash=format!=='Words',code=(s,n)=>format==='Only'?'Shot '+n:dash?s+'-'+n:'Scene '+s+' · '+n
 const [labels46,labelsOn]=useState(true),[activePanel,selectPanel]=useState('')
 const [schedule,planning]=useState(false),[tags41,tagsOn]=useState(true),[sel,chooseSel]=useState({kind:'panel',ids:[]}),[proxy,flip]=useState(true),[past,remember]=useState(null)
 const [sheet,setSheet]=useState((process.env.KHP_AUTH?q.requestedPane:new URLSearchParams(parent.location.search).get('mode'))==='shotlist')
 const [all,showAll]=useState(true),[draft,write]=useState({}),[mood,showMood]=useState(false)
 const isolated=doc.getMap('isolatedCoverage38')
 const [linked,link]=useState(!isolated.has('draft')&&(!process.env.KHP_AUTH||q.hasStoryboard()))
 function liveBoard(){
  const story=q.story()||{shots:[]}
  if(!process.env.KHP_AUTH)return story
  const meta=doc.getMap('planningCurrent')
  return {...story,...Object.fromEntries(meta),
   defaultMaps51:{...Object.fromEntries(doc.getMap('defaultMaps51')),...story.defaultMaps51},
   scenePlans51:{...Object.fromEntries([...doc.getMap('plans42')].filter(([key])=>key.startsWith('scene51/'))),...story.scenePlans51}}
 }
 function persistPlanFields(next){
  if(!process.env.KHP_AUTH||readOnly||doc.isDestroyed)return
  const meta=doc.getMap('planningCurrent')
  doc.transact(()=>{
   for(const key of ['planId','calendar42'])if(next[key]!==undefined&&meta.get(key)!==next[key])meta.set(key,next[key])
   for(const [field,map] of [['scenePlans51','plans42'],['defaultMaps51','defaultMaps51']]){
    for(const [key,value] of Object.entries(next[field]||{})){
     if(JSON.stringify(doc.getMap(map).get(key))!==JSON.stringify(value))doc.getMap(map).set(key,value)
    }
   }
  })
 }

 const [status,say]=useState(''),[query,search]=useState(''),[workspace,place]=useState(null)
 const [remove,ask]=useState(''),[data,setData]=useState(()=>isolated.get('draft')||liveBoard())
 const scripts=doc.getMap('planningScripts'),copies=doc.getMap('planningDrafts')
 const scriptId=data.planId||'main',shots=data.shots||[],selected=shots.find(t=>t.id===current)||shots.find(t=>t.sceneId===sceneId)
 const scene=scenes.find(s=>s.id===sceneId)||scenes[0],number=scene?.number||String(scenes.indexOf(scene)+1)
 const origin=useRef(null),paper=useRef(null),local=useRef(data),queue=useRef(Promise.resolve()),pending=useRef(0)
 const locked=readOnly||((linked||!process.env.KHP_AUTH)&&q.storyReadOnly)
 useLayoutEffect(()=>{place(paper.current?.closest('.workspace'))},[])
 useEffect(()=>{
  function refresh(){if(!linked||pending.current)return;local.current=liveBoard();setData(local.current)}
  parent.addEventListener('storychange',refresh)
  return()=>parent.removeEventListener('storychange',refresh)
 },[linked])
 function update(next){
  if(locked)return
  if(next!==past)remember(null);next={...next,shots:sequence37(next.shots)};setData(next);local.current=next;if(!linked){isolated.set('draft',next);say('Local plan');return}say('Saving…');pending.current++
  queue.current=queue.current.then(async()=>{
   pending.current--
   if(pending.current)return
   pending.current++
   try{await q.saveStory(next);persistPlanFields(next);say('Saved')}catch(e){say(e.message||'Could not save. Try again.')}finally{pending.current--}
  })
 }
 async function changePlan(id){
  if(id===scriptId||locked)return
  if(process.env.KHP_AUTH)await queue.current
  copies.set(scriptId,data)
  if(process.env.KHP_AUTH&&!await q.finish()){say("Check your saved plan before switching.");return}
  const next=copies.get(id)||{shots:[]}
  update({...next,planId:id});pick('');mark([]);choose(next.shots[0]?.sceneId||sceneId)
 }
 function patch(changes,id=selected?.id){
  update({...local.current,shots:local.current.shots.map(t=>t.id===id?{...t,...changes}:t)})
 }
 function jump(t){write({});pick(t.id);choose(t.sceneId);mark([]);ask('');sketching(false);search('')}
 useEffect(()=>{if(current){const active=workspace?.querySelector('.cvReel [data-current="true"]');active?.scrollIntoView({inline:'nearest',block:'nearest'})}},[current,workspace])
 const rows=(all?scenes:[scene]).filter(Boolean).flatMap(sc=>sc.rows.flatMap(r=>'entry'in r?[r.entry]:r.columns.flat()).map(e=>({sc,id:e.id,type:e.type,text:languagePassage(doc,e.id,language)})))
 useEffect(()=>{
  if(!process.env.KHP_AUTH||!q.requestedShot)return
  const shot=!linked&&shots.find(s=>s.id===q.requestedShot)
  if(shot)jump(shot)
  else say('This shot is no longer in the active detached plan.')
 },[])
 function range38(list){
 const sc=rows.find(r=>r.id===list[0]?.id)?.sc
 if(!sc)return
 const spans=list.filter(a=>rows.some(r=>r.sc===sc&&r.id===a.id))
 const v=shotFrom(doc,sc,sc.number||scenes.indexOf(sc)+1,spans,1,language)
 choose(sc.id);mark(spans);write({action:v.action,location:v.location,dialogue:v.dialogue,description:''})
 }
  function inspect(name){
 if(!name)return
 const item=items.find(i=>i.name===name)
 if(item){planning(false);setSheet(false);window.dispatchEvent(new CustomEvent('inspect45',{detail:{doc,key:item.key,scene:scene?.id}}))}
 }
 useLayoutEffect(()=>{
 if(!sheet&&!schedule)return
 window.dispatchEvent(new CustomEvent('inspect45',{detail:{doc}}))
 const raf=requestAnimationFrame(()=>dockTo(document.querySelector('.workspace-dock.left .dock-content')))
 return()=>{cancelAnimationFrame(raf);dockTo(null)}
 },[sheet,schedule])
 const cast=(visualInventory(doc).byScene.get(scene?.id)||[]).filter(i=>i.category==='Cast').map(i=>i.name)
 function adjust(e,t,which){
 e.preventDefault();e.stopPropagation();if(locked)return
 const a=rows.filter(r=>r.sc.id===t.sceneId),nodes=Array.from(paper.current.querySelectorAll('[data-script-row]'))
 let len=0
 const lines=a.map(r=>{const start=len;len+=r.text.length+1;return {...r,start,end:len-1}})
 const abs=m=>lines.find(r=>r.id===m.id)?.start
 const l=t.passages[0],r=t.passages.at(-1),lo=abs(l)+l.start,hi=abs(r)+r.end
 function point(ev){
 const caret=document.caretPositionFromPoint?.(ev.clientX,ev.clientY),range=caret?null:document.caretRangeFromPoint?.(ev.clientX,ev.clientY)
 const node=caret?.offsetNode||range?.startContainer,off=caret?.offset??range?.startOffset,el=nodes.find(n=>n.contains(node))
 if(!el)return
 const row=lines.find(r=>r.id===el.dataset.scriptRow);if(!row)return
 const pre=document.createRange();pre.selectNodeContents(el);pre.setEnd(node,off)
 return row.start+pre.toString().length
 }
 let next=null
 const move=v=>{
 const x=point(v);if(x==null)return
 let left=which==='start'?Math.min(x,hi-1):lo,right=which==='end'?Math.max(x,lo+1):hi
 if(which==='move'){left=Math.min(x,len-1-(hi-lo));right=left+hi-lo}
 next=lines.filter(r=>r.end>left&&r.start<right).map(r=>{const start=Math.max(0,left-r.start),end=Math.min(r.text.length,right-r.start);return {id:r.id,start,end,text:r.text.slice(start,end)}}).filter(m=>m.text)
 if(next.length){const first=nodes.find(n=>n.dataset.scriptRow===next[0].id),last=nodes.find(n=>n.dataset.scriptRow===next.at(-1).id)
 const edge=(node,n)=>{const walker=document.createTreeWalker(node,4);let a;while(a=walker.nextNode()){if(n<=a.length)return [a,n];n-=a.length}return [node,node.childNodes.length]}
 const sel=getSelection();sel.setBaseAndExtent(...edge(first,next[0].start),...edge(last,next.at(-1).end))}
 }
 const up=()=>{window.removeEventListener('pointermove',move);getSelection()?.removeAllRanges();if(next?.length){
 const sc=a[0].sc,generate=parts=>shotFrom(doc,sc,t.scene,parts,t.shotCode,language),old=generate(t.passages),v=generate(next)
 const delta={passages:next}
 const refresh=(items=[],before=[],after=[])=>[...new Set([...items.filter(x=>!before.includes(x)),...after.filter(x=>!t.excluded?.includes(x))])]
 delta.tags=refresh(t.tags,old.tags,v.tags)
 delta.tagKeys=refresh(t.tagKeys,old.tagKeys,v.tagKeys)
 delta.characters=refresh(t.characters,old.characters,v.characters)
 const summary=(o,ps)=>(o.action||ps.map(a=>a.text).join(' ')).split('\n')[0].slice(0,180)

 for(const k of ['action','dialogue'])if(t[k]===old[k])delta[k]=v[k]
 patch(delta,t.id)}jump(t)}
 window.addEventListener('pointermove',move);window.addEventListener('pointerup',up,{once:true})
 }
 function highlight(){
  const range=getSelection()?.rangeCount?getSelection().getRangeAt(0):null
  if(!range||range.collapsed||!paper.current.contains(range.commonAncestorContainer))return
  const selected=[]
  paper.current.querySelectorAll('[data-script-row]').forEach(node=>{
   if(!range.intersectsNode(node))return
   const part=range.cloneRange()
   if(!node.contains(range.startContainer))part.setStart(node,0)
   if(!node.contains(range.endContainer))part.setEnd(node,node.childNodes.length)
   const before=document.createRange();before.selectNodeContents(node);before.setEnd(part.startContainer,part.startOffset)
   const start=before.toString().length,text=part.toString()
   if(text.trim())selected.push({id:node.dataset.scriptRow,start,end:start+text.length,text})
  })
  range38(selected)
 }
 const sequence=1+Math.max(0,...shots.filter(t=>t.sceneId===scene?.id).map((s,i)=>Number(s.shotCode)||i+1))
 function add(values={}){
  if(!scene||locked)return
  const shot={...shotFrom(doc,scene,number,parts,sequence,language),...draft,...values},list=shots.slice()
  let idx=list.findLastIndex(t=>t.sceneId===scene.id)
  if(idx===-1)idx=list.findLastIndex(t=>scenes.findIndex(s=>s.id===t.sceneId)<scenes.indexOf(scene))
  if(shot.motion62){Object.assign(shot.panels[0],shot.motion62);delete shot.motion62}
  list.splice(idx+1,0,shot)
  write({});  update(inherit51({...data,shots:list}));jump(shot);getSelection()?.removeAllRanges()
 }
 async function attach(file){
  const id=selected?.id
  if(!file||!id||locked)return
  say('Uploading…')
  try{
   const image=await q.upload(file),shot=local.current.shots.find(t=>t.id===id)
   if(!shot)return
   const panel={id:uid(),duration:2,image}
   if(!shot.panels[0]?.image&&!shot.panels[0]?.layers?.length)patch({panels:[{...shot.panels[0],image},...shot.panels.slice(1)]},id)
   else patch({panels:[...shot.panels,panel]},id)
   sketching(false)
  }catch(e){say(e.message)}
 }
 const items=[...visualInventory(doc).items.values(),...(q.inherited42||[]).map(i=>({...i,key:i.assetKey||i.id}))]
 function tag(name){
  if(locked)return
  name=name.trim().replace(/^!/,'')
  if(!name||!selected)return
  const asset=items.find(i=>i.name===name)
  patch({excluded:(selected.excluded||[]).filter(v=>v!==name),tags:[...new Set([...(selected.tags||[]),name])],tagKeys:[...new Set([...(selected.tagKeys||[]),...(asset?[asset.key]:[])])]});search('')
 }
 const cameraCodes=String(selected?.camera||'').split(/[,|]/).map(c=>c.trim()).filter(Boolean)
 const codes=[...shotTypes,['Track in','IN'],['Track out','OUT'],['Track left','←'],['Track right','→'],['Zoom in','Z+'],['Zoom out','Z−'],['Crane up','↑'],['Crane down','↓']]
 const badge45=n=>({background:shade37(n),color:'white',padding:'2px 5px',borderRadius:4})
 const [tab62,setTab62]=useState(''),[margin62,marginMode]=useState(false),[thumb62,thumbnails]=useState(false)
 const creating62=parts.length||!selected
 const row62=creating62?{...draft,id:'draft62',scene:number,sceneId:scene?.id,location:draft.location||scene?.heading}:selected
 const frame62=row62.panels?.find(p=>p.id===activePanel)||row62.panels?.[0]||{duration:4}
 const put62=v=>creating62?write({...draft,...v}):patch(v)
 const maps62=<Angle42 inline key={row62.id} doc={doc} locked={locked} shot={row62} items={items} data={data} change={(v,whole)=>creating62?put62(apply51({shots:[row62]},row62,v,false).shots.map(({id,scene,sceneId,...rest})=>rest)[0]):update(apply51(local.current,selected,v,whole))} putPlan={(key,v)=>update(writePlan51(local.current,key,v))}/>
 const cameras62=<div className="camera62"><div className="cameraTabs51">{['Camera tools','Camera movement','Map'].map(n=><button key={n} aria-expanded={tab62===n} onClick={()=>setTab62(tab62===n?'':n)}>{n}</button>)}</div>
 {tab62==='Camera tools'&&<Camera37 inline value={row62.camera||''} people={cast} set={camera=>put62({camera,cameraNotes:cameraNotes45(row62.camera,camera,row62.cameraNotes,cast),...(!creating62?{panels:selected.panels.map(p=>({...p,camera}))}:{})})}/>}
 {tab62==='Camera movement'&&<Motion panel={creating62?{...frame62,...draft.motion62}:frame62} readOnly={locked} patch={v=>put62(creating62?{motion62:{...draft.motion62,...v}}:{panels:selected.panels.map(p=>p===frame62?{...p,...v}:p)})}/>}
 {tab62==='Map'&&maps62}</div>
 useEffect(()=>{
 const onKey=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!e.repeat&&!locked&&parts.length&&!e.target.closest('input,button,textarea,select,[contenteditable=true]')){e.preventDefault();add()}}
 window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey)
 })
 const info=<aside className="cvInfo">
  <header><strong>Shot details</strong><small>{status}</small></header>
  {parts.length||!selected?<fieldset disabled={locked}><b>New shot · {code(number,sequence)}</b>{cameras62}{['cameraNotes','description','action','dialogue','location'].map(f=><label key={f}>{f==='cameraNotes'?'Camera notes':f[0].toUpperCase()+f.slice(1)}<textarea rows={2} value={draft[f]||''} onFocus={e=>{const t=e.currentTarget;requestAnimationFrame(()=>t.setSelectionRange(t.value.length,t.value.length))}} onChange={e=>write({...draft,[f]:e.target.value})}/></label>)}<button className="make45" onClick={()=>add()}>{format==='Only'?'Create':'Create shot'} {code(number,sequence)}</button>{!!parts.length&&<small>{Object.entries(Object.groupBy(shotFrom(doc,scene,number,parts,sequence,language).tags,n=>items.find(i=>i.name===n)?.category||'Other')).map(([k,v])=><div key={k}><b>{k}</b> {v.join(', ')}</div>)}</small>}<button onClick={()=>{mark([]);write({})}}>Cancel</button></fieldset>:selected?<fieldset disabled={locked}>
   <Code46 s={selected} mode={format}/>{cameras62}
   {['cameraNotes','description','action','dialogue','location'].map(f=><label key={f}>{f==='cameraNotes'?'Camera notes':f[0].toUpperCase()+f.slice(1)}<textarea data-field={f} data-description={f==='description'?'yes':undefined} value={selected[f]||''} onFocus={e=>{const field=e.currentTarget;requestAnimationFrame(()=>field.setSelectionRange(field.value.length,field.value.length))}} rows={['action','dialogue'].includes(f)?3:1} onChange={e=>patch({[f]:e.target.value})}/></label>)}
   <div className="cvTags"  onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();tag(e.dataTransfer.getData('text/plain'))}}>
     {[...new Set((selected.tags||[]).map(n=>items.find(i=>i.name===n)?.category||'Other'))].map(cat=><div key={cat}><b>{cat}</b> {(selected.tags||[]).filter(n=>(items.find(i=>i.name===n)?.category||'Other')===cat).map(t=><span key={t}><button onClick={()=>inspect(t)}>{t}</button><button title="Remove tag"  onClick={()=>patch({excluded:[...new Set([...(selected.excluded||[]),t])],tags:selected.tags.filter(n=>n!==t),tagKeys:(selected.tagKeys||[]).filter(k=>visualInventory(doc).items.get(k)?.name!==t)})}>×</button></span>)}</div>)}
    <input value={query} list="cvAssets" placeholder="! Tag a prop, cast or costume" onChange={e=>search(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();tag(query)}}}/>
    <datalist id="cvAssets">{items.map(i=><option key={i.key} value={(query.startsWith('!')?'!':'')+i.name}>{i.category}</option>)}</datalist><button onClick={()=>tag(query)}>Add</button>
   </div>
   <div className="cvTabs"><label className="cvFile"><ImagePlus size={15}/> Reference<input hidden type="file" accept="image/*" onChange={e=>{attach(e.target.files?.[0]);e.target.value=''}}/></label>
    <button onClick={()=>sketching(!sketch)}><PencilLine size={15}/> Sketch</button>
    {remove===selected.id?<><button onClick={()=>{update({...data,shots:shots.filter(t=>t!==selected)});ask('')}}>Remove shot and panels</button><button onClick={()=>ask('')}>Cancel</button></>:<button aria-label="Remove shot" onClick={()=>ask(selected.id)}><Trash2 size={14}/></button>}
   </div>
   {sketch&&<ShotSketch save={attach} close={()=>sketching(false)}/>}
  </fieldset>:<p>Select text in the script. Add a shot to prepare its storyboard panel.</p>}
 </aside>
 function saveList(list){update({...data,shots:list,sounds39:remapSound(data,list)});remember(data);if(!list.some(t=>t.id===current))pick('')}
 const fps=data.fps||24
 let length=0
 const frames=shots.flatMap(t=>t.panels.map(p=>{const start=length;length+=Math.max(1,Math.round(p.duration*fps));return {t,p,start,end:length}}))
 function scrub(n){const v=frames.find(f=>n<f.end);if(v){seek(n);selectPanel(v.p.id);pick(v.t.id);choose(v.t.sceneId)}}
 useEffect(()=>{if(!playing)return
 const time=performance.now(),start=head>=length-1?0:head
 let raf;function tick(now){const n=start+Math.floor((now-time)*fps/1000);if(n>=length){play(false);return}scrub(n);raf=requestAnimationFrame(tick)}
 raf=requestAnimationFrame(tick);return()=>cancelAnimationFrame(raf)},[playing,length,fps])
 const still=frames.find(f=>head>=f.start&&head<f.end)
 const timeline=<div className="cvStrip37 st-sequence" style={{'--rail':'clamp(110px,14vh,146px)'}}><div style={{display:'flex',gap:6,alignItems:'center'}}>{['Board','Animatic'].map(n=><button key={n} aria-pressed={timed===(n==='Animatic')} onClick={()=>{play(false);timeView(n==='Animatic')}}>{n}</button>)}{timed&&<><button disabled={!length} onClick={()=>play(!playing)}>{playing?'Pause':'Play'}</button><small>{(head/fps).toFixed(2)}s</small></>}</div><Rail40 mode46={format} change46={formatTo} dashCode={dash} timed={timed} head={head} scrub={n=>{play(false);scrub(n)}} shots={shots} viewed={shots} active={selected?.panels.find(p=>p.id===activePanel)?.id||selected?.panels[0]?.id} sel={sel} choose={chooseSel} save={locked?null:saveList} go={(id,b,n)=>{play(false);seek(n||0);selectPanel(b);const t=shots.find(a=>a.id===id);if(t){jump(t);requestAnimationFrame(()=>{const nodes=[...paper.current?.querySelectorAll('[data-script-row]')||[]],fallback=scenes.find(sc=>sc.id===s.sceneId)||scenes.find(sc=>String(sc.number)===String(s.scene))
 const node=nodes.find(n=>n.dataset.scriptRow===s.passages?.[0]?.id)||nodes.find(n=>n.dataset.scriptRow===fallback?.id||n.dataset.scriptRow===fallback?.rows[0]?.entry?.id||n.dataset.scene===String(s.scene))
 if(node){const scroller=node.closest('.script41');if(scroller)scroller.scrollTop+=node.getBoundingClientRect().top-scroller.getBoundingClientRect().top-16;node.scrollIntoView({block:'nearest',inline:'nearest'})}})}}} fps={data.fps||24} letters proxy={proxy} flip={flip} assets={q.script().items} dropAsset={()=>{}} undo={()=>{if(past){update(past);remember(null)}}} canUndo={!!past} trash={()=>{const has=(k,id)=>sel.kind===k&&sel.ids.includes(id);saveList(shots.filter(a=>!has('scene',a.scene)&&!has('shot',a.id)).map(a=>({...a,panels:a.panels.filter(p=>!has('panel',p.id))})).filter(a=>a.panels.length));chooseSel({kind:'panel',ids:[]})}}/></div>
 function locate46(s,p=s.panels[0]){
 play(false);selectPanel(p?.id||'');jump(s);seek(frames.find(f=>f.p===p)?.start||0)
 requestAnimationFrame(()=>{const nodes=[...paper.current?.querySelectorAll('[data-script-row]')||[]],fallback=scenes.find(sc=>sc.id===s.sceneId)||scenes.find(sc=>String(sc.number)===String(s.scene))
 const node=nodes.find(n=>n.dataset.scriptRow===s.passages?.[0]?.id)||nodes.find(n=>n.dataset.scriptRow===fallback?.id||n.dataset.scriptRow===fallback?.rows[0]?.entry?.id||n.dataset.scene===String(s.scene))
 if(node){const scroller=node.closest('.script41');if(scroller)scroller.scrollTop+=node.getBoundingClientRect().top-scroller.getBoundingClientRect().top-16;node.scrollIntoView({block:'nearest',inline:'nearest'})}})
 }
 async function import46(scope){
 if(!scope||locked)return
 try{const board=await q.fetch46(scope);if(!board?.shots?.length)return say('That SceneFlow has no storyboard yet.')
 if(!confirm('Append '+board.shots.length+' shots as an independent copy?'))return
 const extra=board.shots.map(t=>{const sc=scenes.find(v=>v.heading===t.heading),panels=t.panels.map(p=>({...p,id:uid(),call45:null}))
 return {...t,id:uid(),sceneId:sc?.id||'',passages:[],shootStart:null,shootDay:'',editClip:undefined,masterPanelId:panels[t.panels.findIndex(p=>p.id===t.masterPanelId)]?.id,panels}})
 saveList([...local.current.shots,...extra])
 }catch(err){say(err.message)}
 }
 const sheetView=<div className="left45"><div className="cvStrip37 full37"><Strip37 dash={dash} shots={shots} active={selected?.id} fps={data.fps} mode={data.timeMode} save={locked?null:saveList} panel={activePanel} go={locate46} open={(s,p)=>q.openStory(s.id,p.id)} full/></div></div>
 return <section className="shoot-work cvPlanning">
  <header className="shoot-head">{tabs}<PlanMenu name="Planning script" choices={scripts} value={scriptId} select={changePlan} readOnly={locked}/>
   <button disabled={locked} onClick={async()=>{if(linked){await queue.current;isolated.set('draft',structuredClone(local.current));link(false)}else if(process.env.KHP_AUTH&&!q.hasStoryboard()){q.openStory()}else if(confirm('Return to the live SceneFlow storyboard? This replaces the detached draft.')){isolated.delete('draft');local.current=liveBoard();setData(local.current);link(true);pick('')}}}>{linked?'Linked · Unlink':'Relink SceneFlow'}</button>
   <button disabled={locked} onClick={()=>{if(confirm('Clear all shots and panels from this '+(linked?'linked storyboard':'plan')+'?')){update({...data,shots:[]});pick('');mark([])}}}>Clear shots</button>   {selected&&<button onClick={()=>q.share({name:selected.name,shot:selected.id,detached:!linked})}>Share</button>}
   {!locked&&<select aria-label="Import storyboard" value="" onChange={e=>import46(e.target.value)}><option value="">Import storyboard</option>{q.sources46?.().map(([id,name])=><option value={id} key={id}>{name}</option>)}</select>}<button disabled={!linked} onClick={()=>q.openStory(selected?.id)}><Film size={15}/>Storyboard <ArrowRight size={14}/></button></header>
  <div className="cvTabs">
   <select aria-label="Scene" value={all?'':scene?.id} onChange={e=>{showAll(!e.target.value);choose(e.target.value);pick('');mark([]);ask('')}}><option value="">All scenes</option>{scenes.map((s,i)=><option key={s.id} value={s.id}>{s.number||i+1} · {s.heading}</option>)}</select>
   <button aria-pressed={!schedule} onClick={()=>planning(false)}>Script</button><button aria-pressed={schedule} onClick={()=>{planning(!schedule);setSheet(false)}}>Shooting schedule</button>
   <button aria-pressed={sheet} onClick={()=>{planning(false);setSheet(!sheet)}}>Shot list</button>
   <button aria-pressed={mood} onClick={()=>{planning(false);showMood(!mood)}}>Mood script</button>
   <LabelMenu mode={format} set={formatTo}/><button aria-pressed={labels46} onClick={()=>labelsOn(!labels46)}>Labels</button><button aria-pressed={margin62} onClick={()=>marginMode(!margin62)}>Margin bars</button><button aria-pressed={thumb62} onClick={()=>{if(!thumb62)marginMode(true);thumbnails(!thumb62)}}>Thumbnails</button><button aria-pressed={tags41} onClick={()=>tagsOn(!tags41)}>Tags</button>
   <button className="cvAdd" disabled={locked||!scene} onClick={()=>add()}><Plus size={14}/>{format==='Only'?'Create':'Create shot'} {code(number,sequence)}</button>
  </div>
  <div className="cvSplit">{(sheet||schedule)&&(dock?createPortal(sheetView,dock):<div style={{width:'35%',minWidth:0}}>{sheetView}</div>)}
   {playing&&timed&&<div style={{flex:1,display:'grid',placeItems:'center',background:'#243238'}}>{still?.p.image?<img style={{width:'100%',height:'100%',objectFit:'contain'}} src={still.p.image}/>:proxy&&still&&still.p.proxy39!==false?<div style={{width:'100%',aspectRatio:'16/9',background:'white',position:'relative'}}><Proxy39 assets={q.script().items} shot={{...still.t,camera:still.p.camera??still.t.camera}}/></div>:<b style={{color:'white'}}>{selected?.camera||'Undrawn panel'}</b>}</div>}
   {schedule&&!playing&&<Schedule41 canSchedule={q.canSchedule} review={q.reviewCalls&&(async()=>{await queue.current;return q.reviewCalls(local.current.calendar42||'')})} dest={data.calendar42||''} setDest={calendar42=>update({...data,calendar42})} linked={linked} shots={shots} save={saveList} jump={locate46} locked={locked}/>}
   <div style={{display:schedule||playing?'none':'flex',flex:1,minWidth:0,position:'relative',overflow:'auto',alignItems:'flex-start'}} className="script41">
   <style>{'.cvScript [data-script-row]{cursor:crosshair}.cvScript .handle45{position:absolute;left:0;bottom:98%;z-index:3;background:#38685b;color:white;font:10px system-ui;padding:1px 4px;border-radius:4px;white-space:nowrap;cursor:grab;user-select:none;touch-action:none}.handle45:before{content:attr(data-label);font-weight:bold;font-size:12px}.handle45:after{content:attr(data-camera);margin-left:4px;opacity:.85}.make45{white-space:nowrap}.cvScript .handle45.end45{left:100%;bottom:0;height:11px;padding:0 2px;cursor:ew-resize}.cvScript .handle45.move45{left:0;bottom:0;cursor:move;opacity:0}.cvScript span:hover>.move45{opacity:1}.cvScript ::selection{background:#ffe27b;color:#242111}'}</style><div ref={paper} className="cvScript sp-paper-host" style={{overflow:"visible",minHeight:"100%"}} data-line={line} onMouseUp={highlight} onTouchEnd={()=>{if(!line)highlight()}}
   >
    <small style={{display:'block',marginBottom:14,color:'#578071'}}>Highlight to start · Select a saved highlight to inspect its shot</small>{rows.map((r,i)=>{
      const runs=tags41?scriptMarks(doc,r.id,r.type,true).runs:[]
      const spans=shots.flatMap((t,k)=>(t.passages||[]).filter(m=>m.id===r.id).map(m=>({...m,t,k,first:m===t.passages[0]})))
      const active=parts.find(m=>m.id===r.id)
      const stops=[...new Set([0,r.text.length,...spans.flatMap(a=>[a.start,a.end]),...(active?[active.start,active.end]:[]),...runs.flatMap(a=>[a.start,a.end])])].sort((a,b)=>a-b)
      return <div key={r.id} className="cvLine" style={margin62?{position:'relative',marginRight:110}:undefined}>{margin62&&spans.map((m,index)=><button key={m.t.id} className="bar62" style={{right:-7-index*5,borderColor:shade37(m.t.shotCode)}} onClick={()=>locate46(m.t)}>{m.first&&labels46&&<b style={{top:index*22}}>{code(m.t.scene,m.t.shotCode)}{thumb62&&m.t.panels[0]?.image&&<img width="54" src={m.t.panels[0].image}/>}</b>}</button>)}<div data-covered={selected?.passages?.some(m=>m.id===r.id)} data-block={r.id} data-script-row={r.id} data-kind={r.type} data-scene={r.type==='Scene Heading'?r.sc.number||scenes.indexOf(r.sc)+1:undefined}>{stops.slice(1).map((end,j)=>{
       const start=stops[j],run=runs.find(a=>a.start<=start&&a.end>=end)
       const covers=spans.filter(m=>m.start<=start&&m.end>=end)
       const colors=covers.map(m=>'hsla('+((m.k*83+153)%360)+',65%,65%,'+(selected?.id===m.t.id?.toString()?0.55:0.3)+')')
       const preview=active&&active.start<=start&&active.end>=end
       return <span key={j} data-shot43={covers.filter(m=>m.first&&m.start===start).map(m=>m.t.shotCode+' '+(m.t.camera||'')).join(' / ')||undefined} title={covers.map(m=>m.t.name).join(' / ')} style={{position:'relative',background:preview?'#ffe495':margin62?'transparent':colors.length>1?'repeating-linear-gradient(135deg,'+colors.map((c,k)=>c+' '+k*6+'px '+(k+1)*6+'px').join(',')+')':colors[0],borderBottom:run?'2px solid '+run.color:undefined}} onClick={()=>{if(covers.length&&getSelection()?.isCollapsed&&!parts.length&&!run)jump(covers.at(-1).t);if(run&&getSelection()?.isCollapsed)inspect(visualInventory(doc).items.get(run.key)?.name)}}>{covers.map((m,index)=>m.first&&m.start===start&&<i key={m.t.id} className="handle45" style={{bottom:"calc(98% + "+(index*15)+"px)",background:shade37(format==='Shot'?m.t.shotCode:m.t.scene)}} hidden={!labels46||margin62} data-label={code(m.t.scene,m.t.shotCode)} data-camera={short38(m.t.camera)} title="Drag to adjust start · Shift-drag to move" onPointerDown={e=>adjust(e,m.t,e.shiftKey?'move':'start')} onClick={e=>{e.stopPropagation();jump(m.t)}}/>)}{r.text.slice(start,end)}{covers.map(m=>m.end===end&&m.t.passages.at(-1).id===r.id&&<i key={"end"+m.t.id} hidden={margin62} className="handle45 end45" title="Drag to adjust end" onPointerDown={e=>adjust(e,m.t,'end')}/>)}</span>
      })}</div></div>
    })}
   </div>
   {mood&&!schedule&&<ScriptReferences doc={doc} mode="Full board" author={q.actor||'Studio'} active={scene?.id} readOnly={locked} notify={say}/>}</div>
   {takeHost?createPortal(info,takeHost):info}
  </div>
  {workspace&&createPortal(timeline,workspace)}
 </section>
}