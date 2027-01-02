import {otherShots51} from './mapLinks51'
import React,{useState,useEffect,useRef} from 'react'
import {createProductionLocation} from './writer/app/propLocations'
import {parseSceneHeading} from './writer/app/catalog'
const angleName49=n=>(n>=26?angleName49(Math.floor(n/26)-1):'')+String.fromCharCode(65+n%26)
const photos49=t=>[...new Set([t?.photo,...(t?.photos||[])].filter(Boolean))]
import * as Y from 'yjs'
function b64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  }
  return btoa(binary)
}

export function unb64(value: string): Uint8Array {
  const binary = atob(value)
  const result = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) result[i] = binary.charCodeAt(i)
  return result
}


export function cloud46(text){
 const ply=/^ply\s/.test(text),obj=/^v\s/m.test(text)
 if(ply&&!/format ascii/.test(text))throw Error('Export an ASCII PLY, OBJ or XYZ file.')
 const rows=(ply?text.split('end_header')[1]:text).trim().split(/\r?\n/),limit=ply?Number(text.match(/element vertex (\d+)/)?.[1]):rows.length
 const points=[]
 for(let i=0;i<limit&&i<rows.length;i++){
 const line=rows[i].trim()
 if(obj&&!line.startsWith('v '))continue
 const p=line.replace(/^v\s+/,'').split(/[ ,\t]+/,3).map(Number)
 if(p.length===3&&p.every(Number.isFinite))points.push(p)
 }
 if(!points.length)throw Error('No XYZ vertices found.')
 const stride=Math.ceil(points.length/18000),set=points.filter((_,i)=>i%stride===0)
 const min=[0,1,2].map(k=>Math.min(...set.map(p=>p[k]))),max=min.map((_,k)=>Math.max(...set.map(p=>p[k])))
 const scale=Math.max(...max.map((v,k)=>v-min[k]))||1
 return set.map(p=>p.map((v,k)=>(v-(min[k]+max[k])/2)/scale))
}
function Model({data,put,locked,choose,target}){
 const canvas=useRef(null),[pts,load]=useState([]),[cam,pose]=useState({yaw:.2,pitch:.1,lens:45}),[error,warn]=useState(''),motion=useRef(0)
 useEffect(()=>{let live=true;load([]);if(data.model46)fetch(data.model46).then(r=>r.text()).then(t=>{if(live)load(cloud46(t))}).catch(e=>warn(e.message));return()=>{live=false;cancelAnimationFrame(motion.current)}},[data.model46])
 useEffect(()=>{
 const ctx=canvas.current.getContext('2d'),{yaw:a,pitch:b,lens}=cam
 ctx.fillStyle='#19272c';ctx.fillRect(0,0,800,500)
 for(const [x,y,z] of pts){
 const u=x*Math.cos(a)+z*Math.sin(a),v=z*Math.cos(a)-x*Math.sin(a),w=y*Math.cos(b)-v*Math.sin(b),d=v*Math.cos(b)+y*Math.sin(b),k=lens*16/(1.65+d)
 ctx.fillStyle='rgba(174,232,225,'+Math.max(.15,.78-d)+')';ctx.fillRect(400+u*k,250-w*k,2,2)
 }
 },[pts,cam])
 function fly(t){cancelAnimationFrame(motion.current);const start=performance.now()
 function step(now){const r=Math.min(1,(now-start)/400),u=r*r*(3-2*r);pose(Object.fromEntries(Object.keys(cam).map(k=>[k,cam[k]+(t[k]-cam[k])*u])));if(r<1)motion.current=requestAnimationFrame(step)}
 motion.current=requestAnimationFrame(step)}
 return <div>{!locked&&<label>Upload 3D file <input type="file" accept=".obj,.xyz,.ply" onChange={async e=>{const f=e.target.files[0];if(!f)return;try{warn('Loading…');if(f.size>32000000)throw Error('Use a scan under 32 MB');cloud46(await f.text());put({model46:process.env.KHP_AUTH?await parent.qStudio.uploadModel(f):await parent.qStudio.upload(new Blob([f],{type:'application/octet-stream'}))});warn('')}catch(err){warn(err.message)}}}/></label>}
 <small>OBJ vertices, XYZ or ASCII PLY · Drag to orbit</small>{error}
 <canvas ref={canvas} width={800} height={500} style={{width:'100%',touchAction:'none',cursor:'grab'}} onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))pose({...cam,yaw:cam.yaw+e.movementX*.01,pitch:cam.pitch+e.movementY*.01})}}/>
 <label>{cam.lens.toFixed(0)} mm<input type="range" min={10} max={180} value={cam.lens} onChange={e=>pose({...cam,lens:+e.target.value})}/></label>
 {!locked&&<button disabled={!pts.length} onClick={()=>canvas.current.toBlob(async blob=>{
 try{warn('Saving snapshot…');const photo=await parent.qStudio.upload(blob),list=data.angles||[]
 const existing=list.find(v=>v.id===target)
 const v={cam,photo,photos:[photo,...photos49(existing)]}
 put({angles:existing?list.map(a=>a===existing?{...a,...v}:a):[...list,{...v,id:crypto.randomUUID(),name:angleName49(list.length),x:50,y:50,rotation:0,width:55}]})
 warn('Snapshot saved')
 }catch(e){warn(e.message)}
 },'image/png')}>{data.angles?.some(a=>a.id===target)?'Attach snapshot':'Save camera snapshot'}</button>}
 {data.angles?.filter(a=>a.cam).map(a=><button key={a.id} onClick={()=>fly(a.cam)}>{a.name}</button>)}</div>
}
async function prepare53(file,base){
 const limit=base?4096:1440
 if(file.size<500000||typeof createImageBitmap!=='function'||file.type==='image/svg+xml')return file
 const bitmap=await createImageBitmap(file)
 try{
  const ratio=Math.min(1,limit/Math.max(bitmap.width,bitmap.height))
  if(ratio===1&&file.size<1500000)return file
  const canvas=document.createElement('canvas')
  canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio))
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height)
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',base ? .94 : .87))
  return blob&&blob.size<file.size?blob:file
 }finally{bitmap.close()}
}
export default function Map46({items,doc,initial,choose,locked=false,attached,source,world,scenePlan=null,putPlan,shots,currentShot}){
 const pan=useRef(null),root50=useRef(null),[zones,showZones]=useState(true)
 useEffect(()=>{function outside(e){if(!root50.current?.contains(e.target)){open('');over('')}}document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside)},[])
 const [form,open]=useState(''),[extra,more]=useState([]),[current,remember]=useState(initial||''),[drag,mark]=useState(''),[detail,card]=useState(null),[simple,compact]=useState(true)
 const q=parent.qStudio,locations=[...items,...extra.filter(v=>!items.some(i=>(i.assetKey||i.key)===v.key))].filter(i=>/^locations?$|^sets?$/i.test(i.category)&& (i.key||i.assetKey)).map(i=>({...i,key:i.assetKey||i.key}))
 const [key,visit]=useState(initial||'global46'),[selected,pick]=useState(attached||''),[zoom,scale]=useState(1),[angles,show]=useState(true),[model,dim]=useState(false),[error,warn]=useState(''),[draft,preview]=useState(null),[hover,over]=useState(''),[,refresh]=useState(0)
 const store=doc?.getMap('plans42'),[remote,update]=useState({}),queue=useRef(Promise.resolve()),area=useRef(null),gesture=useRef(null),clickTimer=useRef(null),moved=useRef(false)
 useEffect(()=>{pick(attached||"")},[attached])
 useEffect(()=>{const changed=()=>refresh(n=>n+1);store?.observe(changed);return()=>store?.unobserve(changed)},[store])
 const read=k=>scenePlan&&k===initial?scenePlan:store?.get(k)||remote[k]||locations.find(i=>i.key===k)?.plan42||(k==='global46'?(source?world:q.script?.()?.global46):null)||{}
 const data=read(key),global=key==='global46',loc=locations.find(i=>i.key===key)
 const disabled=locked||(!scenePlan&&!doc&&!(q.mapRights50?.(source)??q.editMap46))
 function save(v,k=key){
 if(disabled)return
 if(scenePlan){putPlan({...scenePlan,...v});return}
 const next={...read(k),...v}
 if(store){store.set(k,next);return}
 update(prev=>({...prev,[k]:next}));warn('Saving…')
 queue.current=queue.current.then(()=>q.writeMap46(k,v,(encoded,old)=>{
 const d=new Y.Doc();Y.applyUpdate(d,unb64(encoded));if(v.created49)createProductionLocation(d,v.created49);const m=d.getMap('plans42');m.set(k,{...m.get(k),...v})
 return b64(Y.encodeStateAsUpdate(d))
 },source)).then(()=>warn('')).catch(e=>{warn('Map not saved. '+e.message);update(prev=>{if(prev[k]!==next)return prev;const out={...prev};delete out[k];return out})})
 }
 function enter(id){draw62("Pan");clearTimeout(clickTimer.current);if(pane.current){pane.current.scrollTop=0;pane.current.scrollLeft=0}if(id!=='global46')remember(id);pick(id==='global46'?current:'');visit(id);open('');card(null);over('');scale(1);dim(false)}
 const pins=locations.filter(i=>global?!!read(i.key).point:read(i.key).parent===key).map(i=>({x:50,y:50,...read(i.key)[global?'point':'pin'],id:i.key,name:i.name,kind:'pin'}))
 const list=[...pins,...(zones?data.zones46||[]:[]).map(t=>({...t,kind:'zone'})),...(angles?data.angles||[]:[]).map(t=>({...t,kind:'angle'}))].map(a=>draft?.id===a.id?draft:a)
 const a=list.find(i=>i.id===selected)
 const field=t=>t.kind==='angle'?'angles':'zones46'
 function patch(t,v){
 if(t.kind==='angle'&&(!v||['x','y','rotation','width','name'].some(k=>k in v&&v[k]!==t[k]))){
 const refs=otherShots51(shots||q.story?.()?.shots||[],currentShot,t.id)
 if(refs.length&&!window.confirm('Angle '+t.name+' is used by '+refs.length+' other shot'+(refs.length===1?'':'s')+' ('+refs.slice(0,6).join(', ')+(refs.length>6?'…':'')+'). '+(v?'Change this angle for all of them?':'Delete the shared angle?')))return
 }

 if(t.kind==='pin')save(global?{point:v?{...read(t.id).point,x:t.x,y:t.y,...v}:null}:{pin:v?{...read(t.id).pin,x:t.x,y:t.y,...v}:null,parent:v?key:''},t.id)
 else save({[field(t)]:data[field(t)].flatMap(u=>u.id!==t.id?[u]:v?[{...u,...v}]:[])})
 }
 function add(kind,label='',location50=''){
 if(kind==='zone'&&!label)return open('Zone')
 const id=crypto.randomUUID(),k=field({kind}),all=data[k]||[]
 let n=all.length;while(all.some(a=>a.name===angleName49(n)))n++
 show(true);save({[k]:[...all,{id,location50:location50||'',name:label||angleName49(n),x:50,y:50,rotation:0,width:55}]});pick(id)
 }
 function create(name,meta){
 if(!name)return
 if(form==='Zone'){
 const target=locations.find(i=>i.key!==key&&i.name.toLowerCase()===name.toLowerCase())
 add('zone',name,target?.key)
 }
 if(form==='Rename'&&a)patch(a,{name,description:meta})
 if(form==='Address')save({address50:name})
 if(form==='Location'){
 const title=parseSceneHeading(name).location
 if(!title||locations.some(i=>i.name.toLowerCase()===title.toLowerCase()))return warn('Choose an existing location or use a unique name.')
 const id=createProductionLocation(doc||new Y.Doc(),name)
 if(!id)return warn('Enter a shorter location name.')
 more(old=>[...old,{key:id,name:title,category:'Locations'}])
 save({...global?{point:{x:50,y:50}}:{parent:key,pin:{x:50,y:50}},created49:title},id);pick(id)
 }
 open('')
 }
 const [busy53,busy]=useState(false),latest53=useRef(null)
 latest53.current={key,list,patch,save}
 async function upload(f,t){
  if(!f||disabled||busy53)return
  if(!f.type.startsWith('image/'))return warn('Choose an image file.')
  busy(true);mark(t?.id||'map');over('')
  try{
   warn('Preparing image…')
   const image=await prepare53(f,!t)
   warn('Uploading '+(t?.name||'map')+'…')
   const url=await q.upload(image),now=latest53.current
   if(now.key!==key)throw Error('Map changed. Please drop the image again.')
   if(t){
    const point=now.list.find(i=>i.id===t.id)
    if(!point)throw Error('Select a visible point and try again.')
    now.patch(point,{photo:url,photos:[url,...photos49(point)]});pick(point.id)
   }else now.save(global?{map:url}:{blueprint:url})
   warn('Uploaded to '+(t?.name||'map'))
  }catch(e){warn(e.message||'Could not upload image.')}finally{busy(false);mark('')}
 }
 function file53(e,t){const f=e.currentTarget.files[0];e.currentTarget.value='';upload(f,t)}
 const [index53,indexPhoto]=useState(0)
 const pane=useRef(null)
 useEffect(()=>()=>clearTimeout(clickTimer.current),[])
 useEffect(()=>{const el=pane.current;if(!el)return
 function wheel(e){e.preventDefault();const r=el.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,v=Math.min(12,Math.max(1,zoom*Math.exp(-e.deltaY*.002))),ratio=v/zoom
 const l=(el.scrollLeft+x)*ratio-x,t=(el.scrollTop+y)*ratio-y;scale(v);requestAnimationFrame(()=>{el.scrollLeft=l;el.scrollTop=t})}
 el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel)
 },[model,zoom,detail])
 function info(t){const row=locations.find(i=>i.key===t.id)
 return {...t,photo:photos49(t)[0]||row?.pictures?.[0]?.url,description:row?.description||t.description||''}}
 const src=global?data.map||(!data.blank62&&locations.map(i=>read(i.key).map).find(Boolean)):data.blueprint||data.zoneMap
 const [markTool,draw62]=useState('Pan'),[temp62,temp]=useState(null),[color62,color]=useState('#185d59'),line62=useRef(null)
 const marks=data.marks62||[]
 function pos62(e){
 const r=area.current.getBoundingClientRect()
 return [Math.min(100,Math.max(0,(e.clientX-r.left)*100/r.width)),Math.min(100,Math.max(0,(e.clientY-r.top)*100/r.height))]
 }
 function end62(){const g=gesture.current;gesture.current=null;if(g?.next)patch(g.t,g.next);preview(null)}
 function send(t){compact(true);choose?.({...t,owner:scenePlan?'Scene map':loc?.name||'Global map',mapKey:key})}
 function down(e,t,mode){if(busy53)return;clearTimeout(clickTimer.current);moved.current=false;e.stopPropagation();pick(t.id);if(t.id!==selected)open('');if(disabled||simple)return
 gesture.current={t,mode,x:e.clientX,y:e.clientY};e.currentTarget.setPointerCapture(e.pointerId)}
 const adjust=e=>{const g=gesture.current;if(!g)return
 if(Math.hypot(e.clientX-g.x,e.clientY-g.y)<3)return;over('');const {t,mode}=g,r=area.current.getBoundingClientRect(),clamp=x=>Math.max(0,Math.min(100,x))
 const dx=e.clientX-r.left-t.x*r.width/100,dy=e.clientY-r.top-t.y*r.height/100
 const angle=Math.atan2(dx,-dy)*180/Math.PI
 const next=mode==='move'?{x:clamp(t.x+(e.clientX-g.x)*100/r.width),y:clamp(t.y+(e.clientY-g.y)*100/r.height)}:mode==='rotate'?{rotation:angle}:{width:Math.max(10,Math.min(150,Math.abs((angle-(t.rotation||0)+540)%360-180)*2))}
 moved.current=true;g.next=next;preview({...t,...next})}
 return <div ref={root50} className="map46" aria-busy={busy53}><style>{'.map46{font:13px system-ui;min-width:0;padding:5px}.map46 nav{display:flex;gap:4px;flex-wrap:wrap;margin:6px 0}.map46 :is(button,select,input){max-width:100%;width:auto;padding:5px;border-radius:6px;background:#f3f6f6;color:#315654;border:1px solid #cbded9}.map46 button[aria-pressed=true]{background:#206758;color:white}.map46 label:focus-within{outline:2px solid #68b6a0}.map46 .pin46{position:absolute;transform:translate(-50%,-50%);cursor:grab;touch-action:none;padding:3px 5px;font-size:11px;white-space:nowrap;max-width:50%;overflow:hidden;text-overflow:ellipsis}.pin46:hover{z-index:6}.map46 .drop49{cursor:pointer;background:#e2f2ed;padding:6px;border-radius:6px}.map46 input[hidden]{display:none!important}'}</style>
 <style>{'.map46 button[data-camera50]{transform:translate(-13px,-12px);background:transparent!important;border:none!important;color:#16486c!important;padding:0 0 0 26px!important;min-height:24px;min-width:26px;line-height:24px;font-weight:800;overflow:visible;text-shadow:0 0 3px white;box-shadow:none!important}.map46 button[data-camera50][aria-pressed=true]{color:#c34d12!important}.map46 [data-camera50] svg{filter:drop-shadow(0 0 1px white)}.map46 form{display:flex;gap:4px;flex-wrap:wrap}'}</style>
 {detail&&<div role="dialog" aria-label="Point details" style={{position:'fixed',inset:0,background:'#0b211e66',display:'grid',placeItems:'center',zIndex:9999}} onClick={()=>card(null)}>
 <section onClick={e=>e.stopPropagation()} style={{padding:16,borderRadius:10,background:'white',maxHeight:'88vh',overflow:'auto',width:'min(520px,88vw)'}}>
 <button style={{float:'right'}} aria-label="Close details" onClick={()=>card(null)}>×</button>
 <h3>{detail.name}</h3><p>{detail.description}</p>
 {detail.photo&&<img style={{maxHeight:'58vh',width:'100%',objectFit:'contain'}} src={photos49(detail)[index53]||detail.photo}/>}
 {photos49(detail).length>1&&<nav><button disabled={!index53} onClick={()=>indexPhoto(index53-1)}>‹</button>{index53+1} / {photos49(detail).length}<button disabled={index53+1>=photos49(detail).length} onClick={()=>indexPhoto(index53+1)}>›</button></nav>}
 {detail.kind==='pin'&&<button onClick={()=>enter(detail.id)}>Open local map</button>}
 </section></div>}
 <>
 <button onClick={()=>{draw62("Pan");compact(!simple);dim(false);card(null);open('')}}>{simple?disabled?'Explore map':'Edit map':'Hide tools'}</button>
 <button type="button" title="Toggle full screen" onClick={()=>document.fullscreenElement?document.exitFullscreen():root50.current.requestFullscreen().catch(()=>warn('Full screen unavailable'))}>⛶ Full screen</button>
 <style>{'.map46{border:1px solid #dbe4e3;border-radius:9px;background:white;margin:6px 0 12px}.map46:fullscreen{overflow:auto;padding:16px 5vw}.map46:fullscreen .pan62{max-height:77vh!important}.map46 nav select{max-width:140px!important;min-width:0}.map46 nav{align-items:center}.map46 nav button{flex:none;font-size:12px}.map46 nav button[aria-pressed=true]{background:#d6ece7;color:#165c4c}'}</style>
 {!simple&&!disabled&&!model&&<nav>
 {['Pan','Sketch','Box','Oval','Text'].map(m=><button type="button" key={m} aria-pressed={markTool===m} onClick={()=>draw62(m)}>{m}</button>)}
 <input aria-label="Ink" type="color" value={color62} onChange={e=>color(e.target.value)}/>
 <button type="button" disabled={!marks.length} onClick={()=>save({marks62:marks.slice(0,-1)})}>Undo mark</button>
 <label className="drop49">Camera<input hidden type="file" accept="image/*" capture="environment" onChange={e=>file53(e,null)}/></label>
 <button type="button" onClick={()=>{if(confirm('Clear the image and sketches? Zones and camera angles will stay.'))save(global?{map:'',blank62:true,marks62:[]}:{blueprint:'',zoneMap:'',marks62:[]})}}>Clear map</button>
 </nav>}
 {disabled&&!locked&&<small>Editing requires Cutroom editor access.</small>}
 {data.address50&&<a target="_blank" rel="noopener" href={'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(data.address50)}> Google Maps ↗</a>}
 {!simple&&!disabled&&<button onClick={()=>open('Address')}>{data.address50?'Edit address':'+ Google Maps address'}</button>}
 {!simple&&!scenePlan&&<nav><button aria-pressed={global} onClick={()=>enter('global46')}>Global</button>{global&&current&&<button onClick={()=>enter(current)}>Local</button>}{!global&&<button onClick={()=>enter(data.parent||'global46')}>‹ Back</button>}
 <select aria-label="Local map" value={global?'':key} onChange={e=>enter(e.target.value||'global46')}><option value="">Local maps</option>{locations.map(i=><option key={i.key} value={i.key}>{i.name}</option>)}</select>
 <button onClick={()=>dim(!model)}>{model?'Map':'3D'}</button></nav>}
 {model?<Model target={selected} key={key} data={data} put={save} locked={disabled} choose={send}/>:<>
  {!simple&&<nav>{!disabled&&<><label className="drop49">{busy53?'Uploading…':src?'Replace map':scenePlan?'↑ Upload scene map':'↑ Upload map'}<input hidden  type="file" accept="image/*" disabled={busy53} onChange={e=>file53(e,null)}/></label>
 {!scenePlan&&<><select value="" aria-label="Place location" onChange={e=>{const id=e.target.value;if(!id)return;save(global?{point:{x:50,y:50}}:{parent:key,pin:{x:50,y:50}},id);pick(id)}}><option value="">+ Location</option>{locations.filter(i=>{if(pins.some(t=>t.id===i.key))return false;if(global)return true;if(read(i.key).parent)return false;const seen=new Set();for(let k=key;k&&!seen.has(k);k=read(k).parent){if(k===i.key)return false;seen.add(k)}return true}).map(i=><option key={i.key} value={i.key}>{i.name}</option>)}</select>
 <button onClick={()=>open('Location')}>New location</button></>}<button onClick={()=>add('zone')}>+ Zone</button><button onClick={()=>add('angle')}>+ Angle</button></>}
 <button aria-pressed={zones} onClick={()=>showZones(!zones)}>Zones</button><button aria-pressed={angles} onClick={()=>show(!angles)}>Angles</button>
 <span style={{display:'inline-flex',gap:4,alignItems:'center',marginLeft:'auto'}}>{[-1,1].map(n=><button type="button" key={n} title={n<0?'Zoom out':'Zoom in'} aria-label={n<0?'Zoom out':'Zoom in'} disabled={n<0?zoom<=1:zoom>=12} onClick={()=>scale(Math.max(1,Math.min(12,zoom+n*.5)))}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6M6 10h8"/>{n>0&&<path d="M10 6v8"/>}</svg></button>)}<small>{Math.round(zoom*100)}%</small></span></nav>}
 <datalist id="loc50">{locations.map(i=><option key={i.key} value={i.name}/>)}</datalist>
 {form&&<form key={form+selected} onSubmit={e=>{e.preventDefault();e.stopPropagation();create(e.currentTarget.elements.title49.value.trim(),e.currentTarget.elements.meta50?.value.trim())}}><input autoFocus onFocus={e=>e.target.select()} name="title49" list={form==='Zone'?'loc50':undefined} placeholder={form==='Address'?'Address or coordinates':form+' name'} defaultValue={form==='Rename'?a?.name:form==='Address'?data.address50:''} maxLength={180} required/>{form==='Rename'&&a&&<><input name="meta50" aria-label="Angle notes" placeholder="Angle notes" defaultValue={a.description}/></>}<button>{['Rename','Address'].includes(form)?'Save':'Add'}</button><button type="button" onClick={()=>open('')}>×</button></form>}
 <div ref={pane} className="pan62" onPointerDown={e=>{
 if(e.target.closest('button,input,select')||e.button!==0)return
 open('');over('');pick('');const el=e.currentTarget
 pan.current=[e.clientX+el.scrollLeft,e.clientY+el.scrollTop];el.setPointerCapture(e.pointerId)
 }} onPointerMove={e=>{if(!pan.current)return;const el=e.currentTarget;el.scrollLeft=pan.current[0]-e.clientX;el.scrollTop=pan.current[1]-e.clientY}} onLostPointerCapture={()=>pan.current=null} onPointerUp={()=>pan.current=null} style={{touchAction:'none',cursor:'grab',overflow:'auto',maxHeight:'55vh',outline:drag==='map'?'3px solid #1cb790':''}}><div ref={area} onPointerMove={adjust} onPointerCancel={()=>{gesture.current=null;preview(null)}} onPointerUp={end62} onLostPointerCapture={end62}
 onDragOver={e=>{e.preventDefault();e.stopPropagation();mark(e.target.closest('[data-point]')?.dataset.point||'map')}} onDragLeave={()=>mark('')} onDrop={e=>{mark('');e.preventDefault();e.stopPropagation();const t=list.find(i=>i.id===e.target.closest('[data-point]')?.dataset.point);upload(e.dataTransfer.files[0],t)}}
 style={{position:'relative',width:zoom*100+'%',background:'#e6efed',minHeight:src?0:165,overflow:'hidden'}}>
 {src?<img style={{display:'block',width:'100%',height:'auto'}} decoding="async" src={src} draggable={false}/>:<div style={{aspectRatio:'4/3',background:'repeating-linear-gradient(0deg,#ccdad8 0 1px,transparent 1px 24px)'}}/>}
 <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:simple||disabled||markTool==='Pan'?'none':'auto',cursor:'crosshair',touchAction:'none'}}
 onPointerDown={e=>{e.stopPropagation();const pt=pos62(e)
 if(markTool==='Text'){const label=prompt('Map label')?.trim();if(label)save({marks62:[...marks,{pts:[pt],label,c:color62}]});return}
 e.currentTarget.setPointerCapture(e.pointerId);line62.current={kind:markTool,c:color62,pts:[pt]}}}
 onPointerMove={e=>{const a=line62.current;if(!a)return;a.pts=a.kind==='Sketch'?[...a.pts,pos62(e)]:[a.pts[0],pos62(e)];temp({...a})}}
 onLostPointerCapture={()=>{const a=line62.current;if(a?.pts.length>1)save({marks62:[...marks,a]});line62.current=null;temp(null)}}>
 {[...marks,...temp62?[temp62]:[]].map(({pts,kind,label,c},i)=>{const [x,y]=pts[0],[u,v]=pts.at(-1)
 return <g key={i} stroke={c} strokeWidth=".38" fill="none">{label?<text x={x} y={y} stroke="none" fill={c} style={{fontSize:3}}>{label}</text>:kind==='Box'?<rect x={Math.min(x,u)} y={Math.min(y,v)} width={Math.abs(x-u)} height={Math.abs(y-v)}/>:kind==='Oval'?<ellipse cx={(x+u)/2} cy={(y+v)/2} rx={Math.abs(u-x)/2} ry={Math.abs(v-y)/2}/>:<polyline points={pts.join(' ')} />}</g>})}</svg>
 {list.map(t=><React.Fragment key={t.id}>{t.kind==='angle'&&<div style={{position:'absolute',left:t.x+'%',top:t.y+'%',transform:'rotate('+t.rotation+'deg)',pointerEvents:'none'}}><svg width="160" height="160" viewBox="-80 -80 160 160" style={{position:'absolute',left:-80,top:-80}}><path d={'M0 0 L'+(-70*Math.sin(t.width*Math.PI/360))+' '+(-70*Math.cos(t.width*Math.PI/360))+' A70 70 0 0 1 '+(70*Math.sin(t.width*Math.PI/360))+' '+(-70*Math.cos(t.width*Math.PI/360))+' Z'} fill="#348bcc50" stroke="#367999"/></svg>
 {selected===t.id&&!disabled&&!simple&&['rotate','width'].map(m=><button key={m} title={m==='rotate'?'Drag to rotate':'Drag to change field of view'} onPointerDown={e=>down(e,t,m)} style={{position:'absolute',top:-70,left:0,background:'white',padding:1,width:20,height:20,borderRadius:4,color:'#176487',transformOrigin:'0 70px',transform:'rotate('+(m==='rotate'?0:t.width/2)+'deg) translate(-50%,-50%)',pointerEvents:'auto',touchAction:'none',cursor:'grab',zIndex:4}}>{m==='rotate'?'↻':'↔'}</button>)}</div>}
 <button className="pin46" data-camera50={t.kind==='angle'||undefined} data-point={t.id} aria-pressed={t.id===selected} style={{left:t.x+'%',top:t.y+'%',borderRadius:t.kind==='zone'?20:5,background:t.id===selected?'#155b51':t.kind==='zone'?'#ffe9bf':'#fff',outline:drag===t.id?'4px solid #16d4a0':global&&current===t.id?'3px solid #fca432':''}} onPointerDown={e=>down(e,t,'move')} onMouseEnter={e=>{if(choose||!info(t).description&&!info(t).photo)return;const r=e.currentTarget.getBoundingClientRect();over({...info(t),left:r.x>innerWidth/2?r.left-184:r.right+12,top:Math.max(4,Math.min(innerHeight-185,r.top-45))})}} onMouseLeave={()=>over('')} onClick={()=>{if(moved.current||busy53)return
 if(t.kind!=='pin'){pick(t.id);return}
 if(simple)return
 const plan=read(t.id);if(plan.blueprint||plan.zoneMap||plan.model46||plan.zones46?.length||plan.angles?.length)clickTimer.current=setTimeout(()=>enter(t.id),350)
 }} onDoubleClick={()=>{clearTimeout(clickTimer.current);over('');if(simple)return;if(t.kind==='angle'||t.kind==='zone'&&!disabled){if(!disabled){pick(t.id);compact(false);open('Rename')}}else if(t.kind==='zone'){
 const match=locations.find(i=>i.key!==key&&(i.key===t.location50||i.name.toLowerCase()===t.name.toLowerCase()))
 if(match&&!scenePlan)enter(match.key);else {indexPhoto(0);card(info(t))}
 }else {indexPhoto(0);card(info(t))}}}>
 {t.kind==='angle'?<svg style={{transform:'rotate('+((t.rotation||0)-90)+'deg)',position:'absolute',left:3,top:5}} width="20" height="14" viewBox="0 0 20 14" fill="currentColor"><rect width="13" height="14" rx="3"/><path d="M14 5L20 1V13L14 9Z"/></svg>:t.kind==='zone'?'◇ ':'● '}{t.name}</button></React.Fragment>)}
 {hover&&<div style={{position:'fixed',left:hover.left,top:hover.top,width:172,background:'white',padding:7,borderRadius:7,boxShadow:'0 3px 16px #10282233',pointerEvents:'none',zIndex:9999}}><strong>{hover.name}</strong>{hover.photo&&<img style={{width:'100%',height:95,objectFit:'contain'}} src={hover.photo}/>}<small>{hover.description.slice(0,64)}</small></div>}
 </div></div>

 {a&&info(a).photo&&<button type="button" title={'View '+a.name} style={{display:'block',width:'100%',padding:0}} onClick={()=>{indexPhoto(0);card(info(a))}}><img alt={a.name} src={info(a).photo} style={{display:'block',width:'100%',height:105,objectFit:'contain'}}/></button>}
 {a&&simple&&choose&&a.kind!=='pin'&&<button onClick={()=>send(a)}>Select {a.kind} {a.name}</button>}
 {a&&!simple&&<nav style={{alignItems:'center'}}>
 <strong>{a.name}</strong>
 {a.kind==='pin'?<button onClick={()=>enter(a.id)}>Open local map</button>:choose&&<button onClick={()=>send(a)}>Select {a.kind}</button>}
 <button onClick={()=>{indexPhoto(0);card(info(a));over('')}}>Details</button>
 {!disabled&&<><label className="drop49">+ Photo<input hidden type="file" accept="image/*" disabled={busy53} onChange={e=>file53(e,a)}/></label>
 <button title="Remove point" onClick={()=>patch(a,null)}>Remove</button></>}
 </nav>}
 </>}</>{error&&<p role="status">{error}</p>}</div>
}
