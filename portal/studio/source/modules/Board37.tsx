import {clock41,minutes41} from './schedule41'
import {downloadSheet} from './sheet40'
import {sceneColor} from './flow/src/editor/timeline/sceneColors'
import React,{useState,useRef,useEffect} from 'react'
import './Board37.css'
export const frames37=(p,f)=>Math.max(1,Math.round(p.duration*f))
export function duration37(n,f,mode){
 const t=Math.floor(n/f),pad=x=>String(x).padStart(2,'0')
 return mode==='Timecode'?[Math.floor(t/3600),Math.floor(t/60)%60,t%60,n%f].map(pad).join(':'):mode==='Seconds'?+(n/f).toFixed(3)+'s':n+'f'
}
export function sequence37(shots){
 const counts=new Map()
 return shots.map(s=>{
  const scene=String(s.scene||1),n=(counts.get(scene)||0)+1;counts.set(scene,n)
  const code='S'+scene.padStart(2,'0')+' · SH'+String(n).padStart(3,'0')
  const old=s.name&&!/^S.+ · (?:Shot |SH)\d+$|^\d+_\d+$/.test(s.name)?s.name:''
  return {...s,scene,shotCode:String(n),originalName:s.originalName||old,name:code}
 })
}
export const shade37=s=>sceneColor(String(s))
export const clock38=(n,f)=>Math.floor(n/f/60)+':'+String(Math.floor(n/f)%60).padStart(2,'0')+';'+String(n%f).padStart(2,'0')
export function Code38({s,p=''}){
 return <span style={{whiteSpace:'nowrap'}}><b style={{background:shade37(s.scene),color:'white',borderRadius:4,padding:'3px 6px'}}>Scene {s.scene}</b>　Shot {+s.shotCode||s.shotCode||1}{p?' - '+p:''}</span>
}
 const modes=[['W','Wide'],['M','Medium'],['CU','Close-up'],['2S','Two-shot'],['HI','High angle'],['LO','Low angle'],['OTS','Over the shoulder'],['POV','POV'],['HH','Handheld'],['TRK','Tracking'],['IN','Track in'],['OUT','Track out'],['←','Track left'],['→','Track right'],['Z+','Zoom in'],['Z−','Zoom out'],['↑','Crane up'],['↓','Crane down'],['MW','Medium-wide'],['W→M','Wide → Medium'],['M→W','Medium → Wide'],['M→CU','Medium → Close-up'],['CU→M','Close-up → Medium'],['ECU','Extreme close-up'],['OTS','Over the shoulder right']]
export function short38(v){
 let result='',camera=false
 for(const part of String(v||'').split(/\s*[|,:]\s*/).filter(Boolean)){
 const mode=modes.find(m=>m[1]===part||m[0]===part)
 result+=(result?(camera&&!mode?': ':', '):'')+(mode?.[0]||part)
 camera=!!mode
 }
 return result
}
export function cameraNotes45(old,next,text='',people=[]){
 const format=v=>String(v||'').split(' | ').filter(Boolean).map((t,i)=>i&&people.includes(t)?': '+t:t).join(', ').replaceAll(', : ',': ')
  const a=format(old),b=format(next),legacy=String(old||'').split(' | ').map(t=>{const c=modes.find(m=>m[1]===t)?.[0];return people.includes(t)?': '+t:c&&/^[A-Z0-9]+$/.test(c)&&c!==t?t+' '+c:t}).join(', ').replaceAll(', : ',': ')
 const prefix=[legacy,a].find(x=>x&&text.startsWith(x)),manual=prefix?text.slice(prefix.length).replace(/^,\s*/,''):text
 return [b,manual].filter(Boolean).join(', ')
}
export function Camera37({value='',set,people=[],inline=false}:any){
 const [icons,show]=useState(true)
 const list=String(value).split(/[,|]/).map(a=>a.trim()).filter(Boolean)
 function toggle(i,cycle=false){
 if(i===6){
 const rest=list.filter(n=>!n.startsWith('Over the shoulder'))
 if(list.includes(modes[6][1]))rest.push(modes[24][1]);else if(!list.includes(modes[24][1]))rest.push(modes[6][1])
 set(rest.join(' | '));return
 }
 const group=i<3?[0,1,2]:[[19,20],[21,22],[4,5],[10,11],[12,13],[14,15],[16,17]].find(a=>a.includes(i))||[i]
 const name=modes[i][1],next=list.filter(v=>!(cycle?group:[i]).some(k=>modes[k][1]===v))
 if(cycle)next.push(modes[group[(group.indexOf(i)+1)%group.length]][1])
 else if(!list.includes(name))next.push(name)
 set(next.join(' | '))
 }
 return <details open={inline||localStorage.camera46!=="closed"} onToggle={e=>!inline&&(localStorage.camera46=e.currentTarget.open?"open":"closed")} className="camera45"><summary hidden={inline} style={{cursor:"pointer",fontSize:12}}>Camera tools</summary><div className="camera37"><style>{'.camera37 button[aria-pressed=true]{background:#d8eee5!important;color:#103f31!important;box-shadow:inset 0 0 0 1px #7cb59f!important}'}</style><button title="Clear camera selections" disabled={!list.length} onClick={()=>set('')}>Clear all</button><button title="Camera illustrations" aria-pressed={icons} onClick={()=>show(!icons)}><svg width="15" height="13" viewBox="0 0 20 14" fill="none" stroke="currentColor"><path d="M1 7Q10 -5 19 7Q10 19 1 7Z"/><circle cx="10" cy="7" r="3"/></svg></button>{[23,2,1,18,0,3,4,5,6,7,8,9,10,11,12,13,16,17,14,15,19,20,21,22].map(i=>{const [c,n]=modes[i];return <button key={c} title={n} aria-label={n} aria-pressed={list.includes(n)||i===6&&list.includes(modes[24][1])} onClick={e=>{if(e.detail<2)toggle(i)}} onDoubleClick={()=>toggle(i,true)}>{icons&&[10,11].includes(i)?<svg width="23" height="17" viewBox="0 0 24 18" stroke="currentColor" fill="none" strokeWidth="1.25">{[1,-1].flatMap(x=>[1,-1].map(y=><path key={x+':'+y} transform={'translate(12 9) scale('+x+' '+y+')'} d={i===10?'M10 8L5 3H9M5 3V7':'M5 3L10 8V4M10 8H6'}/>))}</svg>:icons&&[14,15].includes(i)?<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="8" cy="8" r="6"/><path d="M12 12L18 18M5 8H11"/>{i===14&&<path d="M8 5V11"/>}</svg>:icons&&[12,13,16,17].includes(i)?<span style={{fontSize:19,lineHeight:1}}>{c}</span>:<>{icons&&i!==8&&(i<19||i===23)&&<span style={{width:28,height:16,display:'block'}}><Proxy39 shot={{camera:i===6&&list.includes(modes[24][1])?modes[24][1]:n}} assets={[]} icon/></span>}{c}</>}</button>})}{[...new Set(people)].map((n:string)=><button key={n} aria-pressed={list.includes(n)} onClick={()=>set((list.includes(n)?list.filter(v=>v!==n):[...list,n]).join(' | '))}>{n}</button>)}</div></details>
}
export function Strip37({shots,active,panel,save,go,open,fps=24,mode='Frames',timed=false,cut,split,letters=true,focus,head,full,movePanel,undo40,dash=false}:any){
 const [proxy,flip]=useState(localStorage.proxy39!=='off')
 const [ids,select]=useState([]),anchor=useRef(''),[table,view]=useState(false),[scale,zoom]=useState(4),[draft,preview]=useState(null)
 const q=parent.qStudio
 const [revision62,refresh62]=useState(0)
 const tasks=new Map((full||table?q?.sheetJobs62?.()||[]:[]).map(t=>[t.source,t]))
 const planning=['Task','Status','Progress','Stage','Division','Assigned to','Date assigned','Start date','Due date']
 const keys={'Assigned to':'owner','Start date':'start','Due date':'due',Division:'route',Stage:'stage','Date assigned':'assigned',Status:'status',Progress:'progress'}
 const options=(table||full)&&q?.routes61?.()||{teams:[],divisions:[]}
 const info=s=>({...s.plan62,...tasks.get(s.id)})
 function send(s){
 const chosen=ids.includes(s.id)?shots.filter(v=>ids.includes(v.id)): [s]
 const rows=chosen.filter(v=>!tasks.has(v.id)).map(v=>({...v.plan62,key:v.id,scene:v.scene,shotCode:v.scene+'-'+v.shotCode,name:'Shot '+v.scene+'-'+v.shotCode,description:v.description||v.action,seconds:v.panels.reduce((n,p)=>n+Number(p.duration),0)}))
 if(rows.length)q.batch62(rows,true,()=>refresh62(n=>n+1))
 else if(tasks.has(s.id))q.openTask62(tasks.get(s.id).id)
 }
 function cell62(s,k){
 const t=tasks.get(s.id),field=keys[k],v=info(s)[field]??''
 if(k==='Task')return <button type="button" className="make62" disabled={!save&&!t} onClick={()=>send(s)}>{t?'Open task':'Make task'}</button>
 if(k==='Progress')return v===''?'':v+'%'
 if(t||!save||['Status','Date assigned'].includes(k))return k==='Division'?options.teams.find(t=>t.value===v)?.label||v:v
 const props={value:v,'aria-label':k+' '+s.scene+'-'+s.shotCode,onChange:e=>save(shots.map(a=>a===s?{...a,plan62:{...s.plan62,[field]:e.target.value}}:a))}
 if(k==='Assigned to'||k==='Division')return <select {...props}><option value="">Choose…</option>{(k==='Division'?options.divisions:q.people).map(n=><option key={n}>{n}</option>)}{k==='Division'&&options.teams.map(t=><option key={t.value} value={t.value}>{t.label}</option>)}</select>
 return <input {...props} type={k.endsWith('date')?'date':'text'}/>
 }
 const columns=['Scene','Shot','Shot code','Panels','Description',...planning,'Minutes','Camera','Camera notes','Order','Shoot day','Start','Duration','Angle','Characters','Action','Dialogue','Location','Assets']
  const [desc,reverse]=useState(false)
 const prefs=JSON.parse(localStorage.shotColumns62||'{}')
 const [widths,setWidths]=useState(prefs.widths||{})
 const col=k=>widths[k]||(['Shot','Scene','Duration'].includes(k)?64:k==='Shot code'?105:k==='Minutes'?115:k==='Panels'?88:k==='Description'?166:['Camera','Characters'].includes(k)?135:195)
 function resizeColumn(e,k){
  e.preventDefault();e.stopPropagation()
  const el=e.currentTarget,x=e.clientX,start=col(k)
  el.setPointerCapture(e.pointerId)
  el.onpointermove=ev=>setWidths(old=>({...old,[k]:Math.max(70,start+ev.clientX-x)}))
  el.onlostpointercapture=()=>el.onpointermove=null
 }
 const [order,arrange]=useState([...new Set([...(prefs.order||[]),...columns])].filter(k=>columns.includes(k))),[hide,omit]=useState(prefs.hide||[]),[wrap,fold]=useState(!!prefs.wrap),[by,sort]=useState(''),[menu,more]=useState(false)
 useEffect(()=>{if(full||table)localStorage.shotColumns62=JSON.stringify({widths,order,hide,wrap})},[widths,order,hide,wrap])
 const names={Scene:'scene',Shot:'shotCode',Camera:'camera','Camera notes':'cameraNotes',Characters:'characters',Description:'description',Action:'action',Dialogue:'dialogue',Location:'location',Assets:'tags'}
 const visible=order.filter(k=>!hide.includes(k))
 const get=(s,k)=>planning.includes(k)?info(s)[keys[k]]??'':k==='Angle'?s.angle42?.name||'':k==='Order'?s.shootOrder||shots.indexOf(s)+1:k==='Start'?s.shootStart!=null?clock41(s.shootStart):'':k==='Shoot day'?s.shootDay||'':k==='Minutes'?minutes41(s):k==='Camera'?[...new Set(s.panels.map(p=>p.camera??s.camera).filter(Boolean))].join(' / '):k==='Duration'?s.panels.reduce((n,p)=>n+frames37(p,fps),0):k==='Shot code'?s.scene+'-'+s.shotCode:k==='Panels'?s.panels.map((_,i)=>String.fromCharCode(65+i)).join(', '):Array.isArray(s[names[k]])?s[names[k]].join(', '):s[names[k]]||''
 function merge(){
 const list=shots.filter(t=>ids.includes(t.id)),a=list[0]
 if(!a||list.length<2)return
 const next={...a,panels:list.flatMap(t=>t.panels),passages:list.flatMap(s=>s.passages||[]),tagKeys:[...new Set(list.flatMap(t=>t.tagKeys||[]))],mergedIds:list.flatMap(t=>[t.id,...(t.mergedIds||[])]).slice(1),tags:[...new Set(list.flatMap(t=>t.tags||[]))],characters:[...new Set(list.flatMap(t=>t.characters||[]))]}
 for(const k of ['description','action','dialogue','cameraNotes'])next[k]=list.map(t=>t[k]).filter(Boolean).join('\n')
 save(shots.flatMap(t=>t===a?[next]:list.includes(t)?[]:[t]));go(next,next.panels[0]);select([])
 }
 const host=useRef(null),fmt=n=>duration37(n,fps,mode)
 useEffect(()=>{select(a=>a.filter(id=>shots.some(s=>s.id===id)))},[shots.length])
 const rows=draft||(!by?shots:[...shots].sort((a,b)=>(desc?-1:1)*String(get(a,by)).localeCompare(String(get(b,by)),undefined,{numeric:true})))
 useEffect(()=>{host.current?.querySelector('[data-live="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'})},[panel,active,table,timed])
 function choose(e,s,all=false){
 const a=shots.findIndex(v=>v.id===anchor.current),b=shots.indexOf(s)
 const list=all?shots.filter(t=>t.scene===s.scene).map(t=>t.id):[s.id]
 if(all){
 const sceneKeys=[...new Set(shots.map(t=>t.scene))],lo=sceneKeys.indexOf(shots[a]?.scene),hi=sceneKeys.indexOf(s.scene)
 if(e.shiftKey&&lo>=0)select(shots.filter(t=>sceneKeys.slice(Math.min(lo,hi),Math.max(lo,hi)+1).includes(t.scene)).map(t=>t.id))
 else select(list.every(id=>ids.includes(id))?ids.filter(id=>!list.includes(id)):[...new Set([...ids,...list])])
 go(s,s.panels[0])
 }else if(e.shiftKey&&a>=0)select(shots.slice(Math.min(a,b),Math.max(a,b)+1).map(t=>t.id))
 else if(e.metaKey||e.ctrlKey||all)select(list.every(id=>ids.includes(id))?ids.filter(id=>!list.includes(id)):[...new Set([...ids,...list])])
 else{select([s.id]);go(s,s.panels[0])}
 if(!e.shiftKey)anchor.current=s.id
 }
 function remove(key?){
 const targets=key&&typeof key==="string"&&!ids.includes(key)?[key]:ids.length?ids:[active]
 if(undo40||confirm('Delete '+targets.length+' shot(s) and their panels?')){save(shots.filter(s=>!targets.includes(s.id)));select([])}
 }
 function reorder(e,s,p=null){
 e.preventDefault();e.stopPropagation()
 if(!save)return
 if(e.dataTransfer.getData('text/x-story').includes('/')&&movePanel)return movePanel(e,s.id,p?.id)
 const id=e.dataTransfer.getData('text/x-shot37');if(!id)return
 const chosen=ids.includes(id)?ids:[id],rest=shots.filter(a=>!chosen.includes(a.id))
 if(!rest.includes(s))return
 rest.splice(rest.indexOf(s)+(shots.findIndex(a=>a.id===id)<shots.indexOf(s)?1:0),0,...shots.filter(a=>chosen.includes(a.id)));save(rest)
 }
 function trim(e,s,p?){
 e.stopPropagation();e.preventDefault()
 const start=e.clientX,el=e.currentTarget;el.setPointerCapture(e.pointerId)
 const base=s.panels.map(v=>frames37(v,fps)),total=base.reduce((a,b)=>a+b,0),i=s.panels.indexOf(p)
 let next
 el.onpointermove=ev=>{
 const delta=Math.round((ev.clientX-start)/scale),target=Math.max(base.length,total+delta)
 let remain=target
 next=shots.map(a=>a.id!==s.id?a:{...a,panels:a.panels.map((v,j)=>{
 const n=p?(j===i?Math.max(1,base[j]+delta):base[j]):j===base.length-1?remain:Math.min(remain-(base.length-j-1),Math.max(1,Math.round(base[j]*target/total)))
 remain-=n;return {...v,duration:n/fps}
 })});preview(next)
 }
 el.onpointerup=ev=>{if(next)save(next);el.onpointercancel()}
 el.onlostpointercapture=()=>el.onpointercancel?.();el.onpointercancel=()=>{preview(null);el.onpointermove=el.onpointerup=el.onpointercancel=null}
 }
 let cursor=0
 return <div data-sheet62={!!(full||table)} data-anim={timed} className="strip37" ref={host} tabIndex={0} onKeyDown={e=>{if(save&&e.key==='Delete'&&!e.target.closest('textarea,input,select'))remove()}}>
 <div className="tools37" onWheel={e=>{if(timed&&e.deltaY)host.current.querySelector('.rail37').scrollLeft+=e.deltaY}}><strong>{full?'Shot list':timed?'Animatic':'Panels'}</strong>
 {!full&&<button aria-pressed={proxy} onClick={()=>{localStorage.proxy39=proxy?'off':'on';flip(!proxy)}}>Auto comp</button>}
 {timed&&!table&&<label>Zoom <input type="range" min="1" max="16" value={scale} onChange={e=>zoom(+e.target.value)}/></label>}
  {full&&<><button disabled={!visible.length} onClick={()=>downloadSheet([visible,...rows.map(s=>visible.map(k=>k==='Duration'?fmt(get(s,k)):get(s,k)))])}>Excel ↓</button>{open&&<button disabled={!active} onClick={()=>{const a=shots.find(v=>v.id===active);if(a)open(a,a.panels.find(b=>b.id===panel)||a.panels[0])}}>Storyboard ↗</button>}<button onClick={()=>more(!menu)}>Columns</button><button aria-pressed={wrap} onClick={()=>fold(!wrap)}>Wrap</button></>}
 {save&&ids.length>1&&<button disabled={shots.filter(t=>ids.includes(t.id)).some((t,i,a)=>t.scene!==a[0].scene||shots.indexOf(t)!==shots.indexOf(a[0])+i)} title="Select neighboring shots in one scene" onClick={merge}>Merge {ids.length}</button>}
 {save&&<><button onClick={remove} disabled={!active&&!ids.length}>Delete</button>{ids.length>0&&<><button onClick={()=>select([])}>Clear selection</button><button onClick={()=>{const n=prompt('Scene number');if(n?.trim())save(shots.map(a=>ids.includes(a.id)?{...a,scene:n.trim(),sceneId:'',heading:''}:a))}}>Move to scene</button></>}</>}
 </div>
 {full&&menu&&<div style={{display:'flex',flexWrap:'wrap'}}><button onClick={()=>omit(planning.every(c=>hide.includes(c))?hide.filter(c=>!planning.includes(c)):[...new Set([...hide,...planning])])}>Task columns</button>{columns.map(k=><button key={k} aria-pressed={!hide.includes(k)} onClick={()=>omit(hide.includes(k)?hide.filter(t=>t!==k):[...hide,k])}>{k}</button>)}</div>}
 <div className="rail37" onWheel={e=>{if(!full&&Math.abs(e.deltaY)>Math.abs(e.deltaX)&&e.currentTarget.scrollWidth>e.currentTarget.clientWidth)e.currentTarget.scrollLeft+=e.deltaY}}>{table||full?<table style={{tableLayout:'fixed',width:visible.reduce((a,k)=>a+col(k),0)}}><colgroup>{visible.map(k=><col key={k} style={{width:col(k)}}/>)}</colgroup><thead><tr>{visible.map(k=><th key={k} style={{resize:"none"}} draggable onDragStart={e=>e.dataTransfer.setData('col39',k)} onDragOver={e=>e.preventDefault()} onDrop={e=>{const a=e.dataTransfer.getData('col39');if(!order.includes(a))return;const next=order.filter(n=>n!==a);next.splice(order.indexOf(k),0,a);arrange(next)}}><button onClick={()=>{reverse(by===k&&!desc);sort(by===k&&desc?'':k)}}>{k==='Minutes'?'Shoot (min)':k} {by===k?(desc?'↓':'↑'):''}</button><span onPointerDown={e=>resizeColumn(e,k)} title="Resize column" style={{position:"absolute",right:0,top:0,bottom:0,width:8,cursor:"col-resize",touchAction:"none"}}/></th>)}</tr></thead><tbody>{rows.map(s=><tr key={s.id} onContextMenu={e=>{if(save&&!e.target.closest('textarea')){e.preventDefault();remove(s.id)}}} data-live={s.id===active} data-multi={ids.includes(s.id)} draggable={!!save} onDragStart={e=>{e.dataTransfer.setData('text/x-shot37',s.id);e.dataTransfer.setData('application/x-cue45',JSON.stringify({kind:'shot',ids:ids.includes(s.id)?ids:[s.id]}))}} onDragOver={e=>e.preventDefault()} onDrop={e=>reorder(e,s)}>
 {visible.map(k=><td key={k} style={{background:'color-mix(in srgb,'+shade37(s.scene)+' 6%,white)'}}>{planning.includes(k)?cell62(s,k):k==='Minutes'?<input aria-label="Shooting time in minutes" style={{width:'100%',border:0,background:'transparent'}} type="number" min="1" max="1440" disabled={!save} key={minutes41(s)} defaultValue={minutes41(s)} onFocus={e=>e.target.select()} onClick={e=>e.target.select()} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}} onBlur={e=>{const n=Math.round(+e.target.value);if(n<1||n+(s.shootStart||0)>1440){e.target.value=minutes41(s);return}if(n!==minutes41(s))save(shots.map(t=>t===s?{...s,shootMinutes:n}:t))}}/>:k==='Panels'?s.panels.map((p,i)=><button key={p.id} draggable={!!save} title="Drag panel to calendar" onClick={()=>go(s,p)} onDragStart={e=>{e.stopPropagation();e.dataTransfer.setData('application/x-cue45',JSON.stringify({kind:'panel',ids:[p.id]}))}}>{String.fromCharCode(65+i)}</button>):['Shot','Shot code','Scene','Duration','Order','Start','Shoot day','Angle'].includes(k)?<button style={k==='Scene'?{background:shade37(s.scene),color:'white',borderRadius:4,fontWeight:650}:{}} title={k==='Scene'?'Select scene · Shift for a range':'Go to shot'} onClick={e=>choose(e,s,k==='Scene')}>{k==='Duration'?fmt(get(s,k)):get(s,k)}</button>:<textarea rows={1} title={get(s,k)} style={{whiteSpace:wrap?'pre-wrap':'pre',fieldSizing:wrap?'content':'fixed',height:wrap?'auto':30,overflow:wrap?'auto':'hidden',textOverflow:'ellipsis',minHeight:28,width:'100%'}} readOnly={!save||['Characters','Assets'].includes(k)} value={get(s,k)} onChange={e=>save(shots.map(a=>a.id===s.id?{...a,[names[k]]:e.target.value,...(k==='Camera'?{panels:a.panels.map(t=>({...t,camera:e.target.value}))}:{})}:a))}/>}</td>)}</tr>)}</tbody></table>:rows.map((s,i)=>{
 const first=!i||rows[i-1].scene!==s.scene,frames=s.panels.reduce((n,p)=>n+frames37(p,fps),0)
 return <section data-first={first} key={s.id} onContextMenu={e=>{if(save&&!e.target.closest('textarea')){e.preventDefault();remove(s.id)}}} data-multi={ids.includes(s.id)} style={{'--tone':shade37(s.scene)} as any} onDragOver={e=>e.preventDefault()} onDrop={e=>reorder(e,s)}>
 <button className="scene37" title={'Select scene '+s.scene+' · '+(s.heading||s.location||'')} onClick={e=>choose(e,s,true)}>{first?'Scene '+s.scene+'  '+(s.heading||s.location||''):''}</button>
 <input type="checkbox" aria-label={'Select shot '+s.shotCode} checked={ids.includes(s.id)} onChange={()=>{select(ids.includes(s.id)?ids.filter(v=>v!==s.id):[...ids,s.id]);anchor.current=s.id}}/>
 <button className="shot37"  draggable={!!save} onDragStart={e=>{e.dataTransfer.setData('text/x-shot37',s.id);e.dataTransfer.setData('application/x-cue45',JSON.stringify({kind:'shot',ids:ids.includes(s.id)?ids:[s.id]}))}} onClick={e=>choose(e,s)}>Shot {+s.shotCode||s.shotCode||i+1} · {fmt(frames)}{timed&&save&&<i title="Resize shot" onPointerDown={e=>trim(e,s)} onDragStart={e=>e.preventDefault()} onClick={e=>e.stopPropagation()}/>}</button>
 <div>{s.panels.map((p,j)=>{
 const n=frames37(p,fps),start=cursor;cursor+=n
 return <button key={p.id} data-live={panel?p.id===panel:active===s.id} style={{width:timed?n*scale:150,cursor:cut?'crosshair':undefined}} title={s.name+' · '+fmt(n)} draggable={!!movePanel&&!cut&&!!save} onDragStart={e=>e.dataTransfer.setData('text/x-story',s.id+'/'+p.id)} onDrop={e=>reorder(e,s,p)} onDoubleClick={()=>open?.(s,p)} onClick={e=>{
 if(e.shiftKey||e.ctrlKey||e.metaKey)return choose(e,s)
 select([s.id]);anchor.current=s.id
 const offset=Math.round((e.clientX-e.currentTarget.getBoundingClientRect().left)/scale)
 if(cut&&timed&&save)return split(s,p,offset)
 go(s,p,start+(timed?Math.min(n-1,Math.max(0,offset)):0))
 }}>{p.image?<img loading="lazy" draggable={false} src={p.image}/>:proxy&&p.proxy39!==false&&<Proxy39 shot={{...s,camera:p.camera??s.camera}}/>}<small>{letters?String.fromCharCode(65+j):j+1} · {fmt(n)} · {fps} fps</small>
 {timed&&save&&!cut&&<i title="Resize panel" onDragStart={e=>e.preventDefault()} onPointerDown={e=>trim(e,s,p)} onClick={e=>e.stopPropagation()}/>}
 {timed&&head>=start&&head<start+n&&<em style={{left:(head-start)*scale}}/>}</button>
 })}</div></section>})}</div></div>
}

export function Proxy39({shot,assets=null,icon=false,compact=false}){
 const cam=String(shot.camera||''),ots=cam.includes('Over the shoulder'),pair=cam.includes('Two-shot'),hi=cam.includes('High angle'),lo=cam.includes('Low angle')
 if(!icon&&!cam.trim())return null
 const names=shot.characters||[],items=assets||parent.qStudio.script()?.items||[],find=n=>items.find(i=>i.name===n)?.pictures?.[0]?.url
 const bg=items.find(i=>/location|background/i.test(i.category)&&(shot.tags||[]).includes(i.name))?.pictures?.[0]?.url
 const actors=names.filter(n=>cam.split(' | ').includes(n))
 const r=cam.includes('Extreme')?52:cam.includes('Close-up')?30:cam.includes('Medium-wide')?10:cam.includes('Medium')?16:cam.includes('Wide')?7:pair?17:14
 const arrow=/left/.test(cam)?'←':/right/.test(cam)?'→':/out/.test(cam)?'↙':/in\b/.test(cam)?'↗':/down/.test(cam)?'↓':/up$/.test(cam)&&cam.includes('Crane')?'↑':/Tracking/.test(cam)?'↔':''
 return <svg viewBox="0 0 160 90" style={{width:'100%',height:'100%',pointerEvents:'none'}}>{!icon&&<rect width={160} height={90} fill="#e7efef"/>}
 <g transform={cam.includes('shoulder right')?'translate(160 0) scale(-1 1)':undefined}>{!icon&&<path d={'M0 '+(hi?6:lo?76:52)+' H160 V90 H0Z'} fill="#ccdadd"/>}
 {bg&&<image href={bg} transform={'translate(80 45) scale('+(r>=50?1.75:r>=30?1.45:r>=16?1.18:1)+') translate(-80 -45)'} width={160} height={90} preserveAspectRatio="xMidYMid slice"/>}
 {!cam.includes("POV")&&!/^Track (in|out)$/.test(cam)&&!(icon&&/Track|Crane|Zoom/.test(cam))&&Array.from({length:pair?2:1},(_,i)=>{
 const n=actors[i]||names[i],size=pair?Math.min(19,r):r
 return <g key={i} transform={'translate('+(pair?49+i*62:ots?106:80)+' '+(size+7)+') scale('+size/10+')'}>
 {find(n)?<image href={find(n)} x="-25" y="-10" width="50" height="108" preserveAspectRatio="xMidYMin meet"/>:<g fill={i?'#996549':'#335c70'}>

 <path d="M-14 42 L-17 20 Q-16 10 0 10 Q16 10 17 20 L14 42 L10 57 H-10Z" transform={hi?'scale(.78 .72)':lo?'scale(1.22 1.2)':''}/>
 <ellipse rx={hi?13:lo?8:10} ry={hi?12:lo?8:11}/><path stroke="#eff7f5" strokeWidth="2" d={'M-5 '+(hi?6:lo?-4:0)+' h3 m4 0 h3'}/></g>}</g>
 })}
 {ots&&<g fill="#203a4b"><circle cx="19" cy="30" r="30"/><ellipse cx="9" cy="92" rx="64" ry="35"/></g>}
 {cam.includes('POV')&&<g transform="translate(24 13.5) scale(.7)" stroke="#155746" strokeWidth="5" fill="white"><path d="M10 45Q80 -24 150 45Q80 114 10 45Z"/><circle cx="80" cy="45" r="19" fill="#345c65"/></g>}
 </g>
 {/Track (in|out)/.test(cam)?[1,-1].flatMap(x=>[1,-1].map(y=><g key={x+','+y} transform={'translate(80 45) scale('+x+' '+y+')'}><path transform={cam.includes('Track in')?'translate(123 58) rotate(180)':undefined} d="M50 18L73 40M60 40H73V27" fill="none" stroke="#12675c" strokeLinecap="round" strokeLinejoin="round" strokeWidth={icon?5:2.4}/></g>)):cam.includes('Zoom')?<g transform={icon?undefined:'translate(94 3) scale(.42)'} stroke="#146156" strokeWidth="6"><circle cx="91" cy="35" r="28" fill="white"/><path d="M112 55L138 80M75 35H107"/>{cam.includes('Zoom in')&&<path d="M91 19V51"/>}</g>:arrow&&!ots&&<text x={icon?57:114} y="48" fontSize="48" fontWeight="900" stroke="white" strokeWidth="1" fill="#10564f">{arrow}</text>}
 {!icon&&!compact&&<text x="5" y="84" fontSize="12" fontWeight="bold" stroke="white" strokeWidth="3" paintOrder="stroke" fill="#253744">{short38(cam)}</text>}</svg>
}
