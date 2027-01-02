import * as Y from 'yjs'
import {createBoardTool,addBoardListEntries,placements} from './projectBoard'
import {useEffect} from 'react'
import {useState,useRef} from 'react'
import {createPortal} from 'react-dom'
import {addSheetItem} from './sheetData'
import {activeDepartments} from './departments'
import {visualInventory,storeImage} from './visualAssets'
import {setPropLocation} from './propLocations'
import {clamp,centered,leaders,samples} from './pictureGeometry.mjs'
import './picture61.css'
export function Picture59({doc,image,owner='',scene='',close,readOnly=false}){
 const q=parent.qStudio,store=doc.getMap('picture59'),crop=doc.getMap('crop62'),[key,setKey]=useState(()=>crop.get(image?.id||'')||image?.id||(process.env.KHP_AUTH?crop.get('standalone'):null)||'standalone'),old=store.get(key)||{}
 const [project62,project]=useState(old.project62||''),[projects]=useState(()=>q.projects62?.()||[]),photo=useRef(null)
 const [texts,labels]=useState(old.texts||[]),[title62,title]=useState(old.title62||image?.name||'Picture breakdown')
 const [options]=useState(()=>q.routes61()),[items]=useState(()=>[...visualInventory(doc).items.values()])
 const [src,source]=useState(old.src||doc.getMap('referenceGallery').get(key)?.get('src')||image?.src||''),[rows,set]=useState(old.rows||[]),[tool,choose]=useState('Box'),[lines,ink]=useState(old.lines||[]),[visible,show]=useState(true),[msg,status]=useState(''),[region,limit]=useState(null),[pending,busy]=useState(false)
 const [display,view]=useState('Boxes'),[individual,perRow]=useState(old.individual??true),[editing,edit]=useState(''),[paste,importing]=useState(false),[batch,undoBatch]=useState(null),[job,jobs]=useState(old.job||'Item tasks'),[target,mapping]=useState(old.target||owner),[past,remember]=useState([])
 const [common,settings]=useState(()=>old.common||{dept:old.dest||'Props',who:old.individual?'':old.rows?.[0]?.who||'',route:options.divisions.includes(options.default)?options.default:'',due:'',hours:old.rows?.[0]?.hours||'',cost:old.rows?.[0]?.cost||''})
 const [parentTask,group]=useState(old.parentTask||{name:image?.name||'Picture breakdown',who:'',route:'',due:''})
 const [ids,select]=useState([]),anchor=useRef(''),[areaMode,area]=useState('Lasso'),[size,scale]=useState('Medium')
 const savedCrops=useRef(new Map())
 const drag=useRef(null),form=useRef(null),origin=useRef({}),undo=useRef(null),blocked=readOnly||pending
 const point=e=>{const r=e.currentTarget.getBoundingClientRect();return [clamp((e.clientX-r.left)*100/r.width),clamp((e.clientY-r.top)*100/r.height)]}
 const markers=leaders(rows),tasks=job!=='Items only',record=job!=='Tasks only',grouped=job==='Grouped tasks'
 const departments=[...new Set(['Props','Cast','Locations',...activeDepartments(doc)])]
 const effective=r=>({...common,...(individual?r:{}),dept:individual&&r.dept||common.dept,route:individual&&r.route||common.route})
 function pick(id,e={}){
  if(e.shiftKey&&anchor.current){
   const a=rows.findIndex(r=>r.id===anchor.current),b=rows.findIndex(r=>r.id===id)
   if(a>=0&&b>=0){select(rows.slice(Math.min(a,b),Math.max(a,b)+1).map(r=>r.id));return}
  }
  anchor.current=id
  select(e.ctrlKey||e.metaKey?ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]:[id])
 }
 function update(id,patch){set(list=>list.map(r=>r.id===id?{...r,...patch}:r))}
 function change(id,patch){
  snapshot()
  if(id==='parent')return group({...parentTask,...patch})
  if(!id){
   settings({...common,...patch})
   if(individual)set(list=>list.map(r=>{
    const k=Object.keys(patch)[0]
    if(!(k in r)||r[k]!==common[k])return r
    const updated={...r};delete updated[k];return updated
   }))
   return
  }
  const chosen=ids.includes(id)?ids:[id]
  if(!ids.includes(id))pick(id)
  set(list=>list.map(r=>chosen.includes(r.id)?{...r,...patch}:r))
 }
 useEffect(()=>{const u=new Y.UndoManager(doc,{trackedOrigins:new Set([origin.current]),captureTimeout:0});undo.current=u;return()=>u.destroy()},[doc])
 function snapshot(){remember(v=>[...v.slice(-30),{rows,lines,common,parentTask,texts}])}
 function fresh(name,i){return {id:crypto.randomUUID(),name,x:6+i%4*21,y:8+Math.floor(i/4)%6*14,w:12,h:11}}
 function append(names){
 if(!names.length)return
 snapshot()
 const list=names.map((name,i)=>fresh(name,rows.length+i))
 set([...rows.filter(r=>r.name.trim()),...list])
 if(list.length===1){pick(list[0].id);requestAnimationFrame(()=>form.current?.querySelector('[data-row="'+list[0].id+'"]')?.focus())}
 }
 async function revert(event){
 event.preventDefault();event.stopPropagation()
 if(!batch||pending)return
 busy(true)
 try{
 if(batch.tasks&&!await q.undoItems60(batch.tasks))return status('Tasks have changed. Review them in KHP Portal before undoing.')
 undo.current.undo();set(batch.rows);remember([]);undoBatch(null)
 if(process.env.KHP_AUTH&&!await q.finish())return status('Check pending changes before closing.')
 status('Approval undone. Your boxes are still here.')
 }finally{busy(false)}
 }
 function card(){
 const id=createBoardTool(doc,'list','',{x:45+placements(doc).length%6*42,y:70},image?.name||'Picture breakdown')
 addBoardListEntries(doc,id,rows.filter(r=>r.name.trim()).map(r=>r.key?{key:r.key}:r.name))
 status('Added list to the main mood board.')
 }
 function start(e){
 if(blocked||e.button!==0)return
 const [x,y]=point(e),id=e.target.dataset.id,r=tool==='Box'&&rows.find(b=>b.id===id)
 e.currentTarget.setPointerCapture(e.pointerId)
 const d=drag.current={x,y,r,replace:!!region,kind:r?(e.target.dataset.size?'resize':'move'):tool,id:id||crypto.randomUUID()}
 if(tool==='Area'){
  const paint=areaMode==='Paint'
  limit({points:[[x,y],[x+.001,y]],paint,radius:4});return
 }
 if(r){pick(id,e);form.current?.querySelector('[data-row="'+id+'"]')?.scrollIntoView({block:'nearest',inline:'nearest'});return}
 snapshot()
 if(tool==='Text'){drag.current=null;const text=prompt('Label')?.trim();if(text){show(true);labels([...texts,{x,y,text}])}return}
 if(tool==='Sketch'){show(true);ink([...lines,[[x,y]]]);return}
 if(display==='Clean')view('Boxes')
 const w={Small:6,Medium:12,Large:22}[size]
 set([...rows,{id:d.id,name:'Item '+(rows.length+1),...centered(x,y,w,w*.92)}]);pick(d.id)
 }
 function move(e){
 const d=drag.current;if(!d)return
 const [x,y]=point(e),r=d.r
 if(!d.moved&&Math.abs(x-d.x)+Math.abs(y-d.y)<.5)return
 if(r&&!d.moved)snapshot()
 d.moved=true
 if(d.kind==='Sketch'){ink(a=>[...a.slice(0,-1),[...a.at(-1),[x,y]]]);return}
 if(d.kind==='Area')return limit(a=>({...a,points:areaMode==='Rectangle'?[[d.x,d.y],[x,d.y],[x,y],[d.x,y]]:[...a.points,[x,y]]}))
 if(d.kind==='move')return update(r.id,{x:Math.min(100-r.w,clamp(r.x+x-d.x)),y:Math.min(100-r.h,clamp(r.y+y-d.y))})
 if(d.kind==='resize')return update(r.id,{w:Math.max(1,x-r.x),h:Math.max(1,y-r.y)})
 update(d.id,{x:Math.min(d.x,x),y:Math.min(d.y,y),w:Math.abs(x-d.x),h:Math.abs(y-d.y)})
 }
 function generate(){
 const boxes=samples(region)
 if(!boxes.length)return status('Select a larger area.')
 snapshot()
 const created=boxes.map((b,i)=>({...fresh('Item '+(rows.length+i+1),i),...b}))
 set([...rows,...created]);select(created.map(r=>r.id));limit(null);choose('Box');view('Boxes');status('Demo boxes added. Check placement and names before approving.')
 }
 function budget(){
 const costs=r=>Number(effective(r).cost)||0
 const csv=['Item,Cost',...rows.map(r=>JSON.stringify(r.name.replace(/^[=+@-]/,"' $&")).replaceAll(String.fromCharCode(92,34),'""')+','+costs(r)),'Total,'+rows.reduce((t,r)=>t+costs(r),0)].join('\r\n')
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='breakdown-budget.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
 }
 function draft(list){
 const f=form.current.elements
 return {src,texts,owner:old.owner||owner,project62,title62,rows:list,lines,dest:common.dept,common,individual,job,parentTask,target,scene:f.scene?.value||'',loc:f.loc?.value||'',updated:Date.now()}
 }
 async function save(){
  store.set(key,draft(rows.filter(r=>r.name.trim())))
  if(process.env.KHP_AUTH&&!image)crop.set('standalone',key)
  if(process.env.KHP_AUTH&&!await q.finish())return status('Check pending changes before closing.')
  status('Breakdown saved')
 }
 async function approve(){
 const f=form.current.elements
 if(!rows.length||rows.some(r=>!r.name.trim()||!r.w||!r.h))return status('Name each box and give it an area.')
 const valid=v=>options.divisions.includes(v)||options.teams.some(t=>t.value===v)
 if(tasks&&rows.some(r=>!valid(effective(r).route)))return status('Choose a division or team for each task, or set a default above.')
 if(grouped&&(!parentTask.name.trim()||!valid(parentTask.route||common.route)))return status('Choose a name and division or team for the parent task.')
 busy(true)
 try{
 let next
 const crops=new Map()
 if(record&&photo.current){
 const img=photo.current
 await img.decode()
 for(const r of rows){
 const cropKey=JSON.stringify([src,r.id,r.x,r.y,r.w,r.h])
 if(process.env.KHP_AUTH&&savedCrops.current.has(cropKey)){crops.set(r.id,savedCrops.current.get(cropKey));continue}
 const w=img.naturalWidth*r.w/100,h=img.naturalHeight*r.h/100,z=Math.min(1,640/Math.max(w,h))
 const el=document.createElement('canvas')
 el.width=Math.max(1,Math.round(w*z));el.height=Math.max(1,Math.round(h*z))
 el.getContext('2d').drawImage(img,img.naturalWidth*r.x/100,img.naturalHeight*r.y/100,w,h,0,0,el.width,el.height)
 const blob=await new Promise(resolve=>el.toBlob(resolve,process.env.KHP_AUTH?'image/png':'image/webp',.85))
 if(!blob)throw Error('Unable to crop '+r.name)
 const cropName=process.env.KHP_AUTH?'crop-'+crypto.randomUUID()+'.png':'crop-'+r.id+'.webp'
 const saved=await q.upload(new File([blob],cropName,{type:blob.type}))
 crops.set(r.id,saved)
 if(process.env.KHP_AUTH)savedCrops.current.set(cropKey,saved)
 }
 }
 const depth=undo.current.undoStack.length
 try{
 doc.transact(()=>{
 next=rows.map(r=>{
 const plan=effective(r)
 return {...r,...plan,project62,taskOnly60:!record,key:record?addSheetItem(doc,plan.dept,r.name.trim(),f.scene.value):r.key}
 })
 if(job!=="Tasks only"&&next.some(r=>!r.key))throw Error('Check the item names.')
 if(job!=="Tasks only"&&f.loc.value)for(const r of next)if(r.dept==='Props')setPropLocation(doc,r.key,f.loc.value,'add')
 if(job!=="Tasks only"&&f.map?.checked&&target){
 const plans=doc.getMap('plans42'),plan=plans.get(target)||{}
 const zones=next.map(r=>({id:r.id,x:r.x+r.w/2,y:r.y+r.h/2,name:r.name,item59:r.key,kind:'zone'}))
 plans.set(target,{...plan,...(!plan.blueprint&&!plan.map&&!plan.zoneMap?{blueprint:src}:{}),zones46:[...(plan.zones46||[]).filter(z=>!zones.some(a=>a.id===z.id)),...zones]})
 }
 for(const r of next)if(crops.has(r.id)){
 const gallery=doc.getMap('referenceGallery'),existing=gallery.get(r.crop62)
 if(existing&&r.key===rows.find(a=>a.id===r.id)?.key)existing.set('src',crops.get(r.id))
 else r.crop62=storeImage(doc,r.key,crops.get(r.id),r.name,'Concept')
 crop.set(r.crop62,key)
 }
 if(process.env.KHP_AUTH&&tasks)for(const row of next)q.pinPictureTask(row)
 store.set(key,draft(next))
 if(process.env.KHP_AUTH&&!image)crop.set('standalone',key)
 },origin.current)
 const receipt=[]
 if(process.env.KHP_AUTH&&!tasks&&!await q.finish())throw Error('Check the picture and item fields before approving.')
 if(tasks&&!await q.make59(next,common.who,grouped?parentTask.name.trim():'',common.due,0,receipt,{...parentTask,route:parentTask.route||common.route,due:parentTask.due||common.due}))throw Error('Unable to create tasks. Check access and retry.')
 undoBatch({rows,tasks:receipt.length?receipt:null});set(next);status('Added '+next.length+' '+job.toLowerCase()+' to '+(projects.find(p=>p.id===project62)?.title||q.title)+(grouped?' under '+parentTask.name:''))
 }catch(e){if(undo.current.undoStack.length>depth)undo.current.undo();throw e}
 }catch(e){status(e.message)}finally{busy(false)}
 }
 const fields=[...record?['dept']:[],...tasks?['route','who','due']:[],'hours','cost']
 const titles={dept:'Item department',route:'Division / team',who:'Assignee',due:'Due date',hours:'Hours',cost:'Cost'}
 function field(id,k,obj){
 const attrs={'aria-label':titles[k]+' · '+(id?obj.name:'Default'),disabled:blocked,value:obj[k]??'',onChange:e=>change(id,{[k]:e.target.value})}
 if(k==='route')return <select {...attrs}><option value="">{id==='parent'?'Use default':'Choose team'}</option><optgroup label="Divisions">{options.divisions.map(v=><option key={v}>{v}</option>)}</optgroup><optgroup label="Teams">{options.teams.map(v=><option value={v.value} key={v.value}>{v.label}</option>)}</optgroup></select>
 if(k==='who'||k==='dept')return <select {...attrs}>{k==='who'&&<option value="">Unassigned</option>}{(k==='who'?q.people:departments).map(n=><option key={n}>{n}</option>)}</select>
 return k==='due'?<input {...attrs} type="date"/>:<input {...attrs} type="number" min="0" step="any"/>
 }
 function resetArea(){limit(null);choose('Box')}
 function undoLast(){
 const a=past.at(-1);if(!a)return
 set(a.rows);ink(a.lines);labels(a.texts||[]);settings(a.common);group(a.parentTask);select([]);remember(past.slice(0,-1))
 }
 return createPortal(<section className="pic59" role="dialog" aria-label="Picture breakdown" onPointerDownCapture={e=>{
 if(region&&!e.target.closest('[data-generate],.area61,.image61')){limit(null);if(!e.target.closest('header'))choose('Box')}
 }}>
 <header><b>Picture breakdown</b>
 {!readOnly&&<><div><button aria-pressed={tool==='Box'} onClick={resetArea}>Box</button>
 <select aria-label="Box size" value={size} onChange={e=>{scale(e.target.value);resetArea()}}>{['Small','Medium','Large'].map(k=><option key={k}>{k}</option>)}</select></div>
 <div className="area61"><button aria-pressed={tool==='Area'} onClick={()=>tool==='Area'?resetArea():choose('Area')}>Area</button>
 <select aria-label="Selection tool" value={areaMode} onClick={()=>choose('Area')} onChange={e=>{limit(null);choose('Area');area(e.target.value)}}>{['Lasso','Rectangle','Paint'].map(k=><option key={k}>{k}</option>)}</select></div>
 <button data-generate disabled={!src||blocked} onClick={generate}>Auto generate · demo</button></>}
 <div>{!readOnly&&<button aria-pressed={tool==='Text'} onClick={()=>choose('Text')}>Text</button>}{!readOnly&&<button aria-pressed={tool==='Sketch'} onClick={()=>choose('Sketch')}>Sketch</button>}<button onClick={()=>show(!visible)}>{visible?'Hide':'Show'} ink</button></div>
 {!readOnly&&<button disabled={!past.length||blocked} onClick={undoLast}>Undo</button>}
 <select aria-label="Annotation display" value={display} onChange={e=>view(e.target.value)}>{['Boxes','Small boxes','Leader lines','Names only','Clean'].map(v=><option key={v}>{v}</option>)}</select>
 <button onClick={()=>window.print()}>Print</button>{!readOnly&&<button disabled={blocked||!src&&!rows.length} onClick={save}>Save</button>}<button disabled={pending} onClick={close}>Close</button></header>
 <div className="stage61">{!src?<span>Choose a picture to place items</span>:<div className="image61" data-leader={display==='Leader lines'}><img ref={photo} draggable={false} src={src} alt="Breakdown"/>
 <svg onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const id=e.dataTransfer.getData('text/x-row');if(blocked||!id)return;const [x,y]=point(e),r=rows.find(r=>r.id===id);if(r){snapshot();pick(id);update(id,centered(x,y,r.w,r.h));resetArea();if(display==='Clean')view('Boxes')}}} viewBox="0 0 100 100" preserveAspectRatio="none"
 onPointerDown={start} onPointerMove={move} onLostPointerCapture={()=>{if(drag.current?.kind==='Area'&&!drag.current.moved&&(drag.current.replace||areaMode!=='Paint'))resetArea();drag.current=null;set(a=>a.filter(r=>r.w&&r.h))}}>
 {visible&&texts.map(({x,y,text},i)=><text pointerEvents="none" key={i} x={x} y={y} style={{fontSize:2.5,fill:'#fff',paintOrder:'stroke',stroke:'#26414b',strokeWidth:.5}}>{text}</text>)}
 {visible&&lines.map((a,i)=><polyline key={i} points={a.join(' ')} fill="none" stroke="#ff694e" strokeWidth=".4" pointerEvents="none"/>)}
 {display!=='Clean'&&rows.map(r=>{
 const on=ids.includes(r.id),cx=r.x+r.w/2,cy=r.y+r.h/2,m=markers[r.id],color=on?'#ffba38':'#2de0b4',f=display==='Small boxes'?.4:1
 return <g key={r.id} pointerEvents={tool==='Box'?'auto':'none'} stroke={color} strokeWidth={on?.65:.32}>
 {display==='Leader lines'?<><line x1={cx} y1={cy} x2={m.x} y2={m.y} strokeWidth={on?.35:.17} pointerEvents="none"/><circle data-id={r.id} cx={cx} cy={cy} r={on?1.15:.72} fill={on?color:'#18373b'}/></>:display!=='Names only'&&<>
 <rect data-id={r.id} x={cx-r.w*f/2} y={cy-r.h*f/2} width={r.w*f} height={r.h*f} fill={on?'#ffbd4040':'#0cb69918'}/>
 {f===1&&on&&<circle data-size="1" data-id={r.id} cx={r.x+r.w} cy={r.y+r.h} r="1" fill="white"/>}</>}
 </g>})}
 {region&&(region.paint?<polyline points={region.points.join(' ')} fill="none" stroke="#39c9ff77" strokeWidth={region.radius*2} strokeLinecap="round" strokeLinejoin="round"/>:<polygon points={region.points.join(' ')} stroke="white" strokeDasharray="1" strokeWidth=".3" fill="#30ccff40"/>)}
 </svg>
 {display!=='Clean'&&rows.map((r,i)=>{
 const m=markers[r.id],side=display==='Leader lines',center=display==='Names only',x=side?m.x:center?r.x+r.w/2:r.x+(display==='Small boxes'?r.w*.3:0),y=side?m.y:center?r.y+r.h/2:r.y+(display==='Small boxes'?r.h*.3:0)
 return <span key={r.id} className="label61" data-active={ids.includes(r.id)} title={r.name} onClick={e=>{if(!editing)pick(r.id,e)}} onDoubleClick={()=>!blocked&&edit(r.id)} style={{left:x+'%',top:y+'%',transform:'translate('+(side?m.left?'-100%':'0':center?'-50%':x>78?'-80%':'0')+','+(side||center?'-50%':y<5?'0':'-95%')+')',pointerEvents:tool==='Box'?'auto':'none'}}>{editing===r.id?<input autoFocus onFocus={e=>e.target.select()} value={r.name} onChange={e=>update(r.id,{name:e.target.value})} onKeyDown={e=>{if(e.key==='Enter')edit('')}} onBlur={()=>edit('')}/>:r.name}</span>})}
 </div>}</div>
 <form ref={form} onSubmit={e=>{e.preventDefault();e.stopPropagation();if(!batch&&!blocked)approve()}} onKeyDown={e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT')e.preventDefault()}}>
 {!image&&!readOnly&&<input type="file" accept="image/*" onChange={async e=>{try{const f=e.target.files[0];if(f){source(await q.upload(f));title(f.name);setKey(crypto.randomUUID());labels([]);if(src){set([]);ink([]);remember([]);undoBatch(null);select([]);status('')}resetArea();group({...parentTask,name:f.name.replace(/\.[^.]+$/,'')})}}catch(e){status(e.message)}}}/>}
 {tasks&&<label>Task project <select disabled={blocked} value={project62} onChange={e=>project(e.target.value)}><option value="">Current · {q.title}</option>{projects.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>}
 <div className="row61"><b>{rows.length} items</b>
 {!readOnly&&<><button type="button" onClick={()=>append([''])}>＋ Item</button><button type="button" onClick={()=>importing(!paste)}>Import list</button><button type="button" disabled={!rows.length} onClick={card}>Mood board list</button></>}
 <button type="button" disabled={!rows.length} onClick={budget}>Budget CSV</button></div>
 {paste&&<><textarea name="paste" placeholder="Paste names, one per line or spreadsheet rows"/><button type="button" onClick={()=>{append(form.current.elements.paste.value.split(/\r?\n/).map(v=>v.split('\t')[0].trim()).filter(Boolean));importing(false)}}>Add rows</button></>}
 {!readOnly&&<><div className="row61"><select aria-label="Create" value={job} onChange={e=>jobs(e.target.value)}><option>Item tasks</option><option>Grouped tasks</option><option>Tasks only</option><option>Items only</option></select>
 <button type="button" aria-pressed={individual} onClick={()=>perRow(!individual)}>{tasks?'Individual tasks':'Individual items'}</button></div>
 <small>{individual?'Defaults for new and unassigned items':'Apply to every item'}</small><div className="defaults61">{fields.map(k=><label key={k}>{titles[k]}{field('',k,common)}</label>)}</div>
 {grouped&&<fieldset><legend>Parent task</legend><div className="defaults61"><label>Picture title<input value={parentTask.name} onChange={e=>group({...parentTask,name:e.target.value})}/></label>{['route','who','due'].map(k=><label key={k}>{titles[k]}{field('parent',k,parentTask)}</label>)}</div></fieldset>}</>}
 <small>{ids.length>1?ids.length+' selected · Edit a column to update all selected rows':'Shift selects a range · ⌘ / Ctrl adds rows · Drag a number to place'}</small>
 <div className="sheet61"><table><thead><tr><th>Item</th>{individual&&fields.map(k=><th key={k}>{titles[k]}</th>)}</tr></thead><tbody>
 {rows.map((r,i)=><tr key={r.id} data-active={ids.includes(r.id)} onPointerDown={e=>{
 if(e.target.closest('button'))return
 if(e.shiftKey||e.ctrlKey||e.metaKey){e.preventDefault();pick(r.id,e)}
 else if(!ids.includes(r.id)||e.target.closest('[data-name]'))pick(r.id)
 }}>
 <td><div data-name><span draggable={!blocked} title="Drag onto picture" onDragStart={e=>{e.dataTransfer.setData('text/x-row',r.id);const ghost=document.createElement('span');ghost.textContent=(i+1)+' · '+r.name;ghost.className='ghost61';document.body.append(ghost);e.dataTransfer.setDragImage(ghost,0,0);requestAnimationFrame(()=>ghost.remove())}}>{i+1}</span>
 <input disabled={blocked} data-row={r.id} aria-label={'Item '+(i+1)} value={r.name} onFocus={e=>{snapshot();if(!ids.includes(r.id))pick(r.id);e.target.select()}} onBlur={()=>{if(!r.name.trim()){set(a=>a.filter(t=>t.id!==r.id));select(a=>a.filter(id=>id!==r.id))}}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(r.name.trim())append(['']);else e.target.blur()}}} onChange={e=>update(r.id,{name:e.target.value})}/>
 {!readOnly&&<button type="button" aria-label={'Remove '+r.name} onClick={()=>{snapshot();set(rows.filter(t=>t!==r));select(ids.filter(x=>x!==r.id))}}>×</button>}</div></td>
 {individual&&fields.map(k=><td key={k}>{field(r.id,k,effective(r))}</td>)}</tr>)}</tbody></table></div>
 {!readOnly&&<><details hidden={!record}><summary>Scene, location and map</summary>
 <select name="scene" defaultValue={old.scene||scene}><option value="">No scene</option>{items.filter(i=>i.category==='Scene').map(i=><option key={i.id} value={i.id}>{i.name}</option>)}</select>
 <select name="loc" defaultValue={old.loc||owner}><option value="">No location for props</option>{items.filter(i=>i.category==='Locations').map(i=><option key={i.key} value={i.key}>{i.name}</option>)}</select>
 <label><input type="checkbox" name="map" disabled={!target||!src||job==="Tasks only"}/> Add points to map</label><select value={target} onChange={e=>mapping(e.target.value)}><option value="">Choose map</option>{items.map(i=><option value={i.key} key={i.key}>{i.category} · {i.name}</option>)}</select>
 </details>
 <small>{q.title} · {record?'Create items in '+([...new Set(rows.map(r=>effective(r).dept))].join(', ')||common.dept):'No items will be created'}{tasks?(record?' + linked tasks':' · Tasks only')+(grouped?' under '+parentTask.name:''):''}</small>
 {batch?<button type="button" disabled={pending} onClick={revert}>Undo approval</button>:<button disabled={pending||!rows.length} className="primary59">Approve {rows.length} · {job}</button>}</>}
 <small role="status">{msg}</small></form></section>,document.body)
}
