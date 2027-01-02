import React,{useState} from 'react'
import {conflicts42,clock41,ordered41,minutes41,bookings45,book45} from '../../schedule41'
import {shade37} from '../../Board37'
import './schedule45.css'
const iso=d=>d.toLocaleDateString('sv-SE')
function shift(day,n){const d=new Date(day+'T12:00:00');d.setDate(d.getDate()+n);return iso(d)}
export default function Schedule41({shots,save,locked,dest,setDest,linked,jump,review,canSchedule}){
 const [day,date]=useState(()=>ordered41(shots).find(s=>s.shootDay)?.shootDay||iso(new Date())),[start,time]=useState('08:00'),[step,interval]=useState(60),[error,notice]=useState('')
 const [visual,pictures]=useState('Pictures'),[hover,over]=useState(null),[mode,view]=useState('Day'), [edit,pick]=useState('')
 const [saving,busy]=useState(false),[result,report]=useState('')
 async function check(){
  busy(true);report('')
  try{report(await review()||'')}finally{busy(false)}
 }
 const calls=bookings45(shots),month=mode==='Month',week=mode==='Week',count=month?42:week?7:1
 const first=+start.slice(0,2)*60 + +start.slice(3),base=month?day.slice(0,8)+'01':day
 const begin=count===1?base:shift(base,-new Date(base+'T12:00:00').getDay())
 const days=Array.from({length:count},(_,i)=>shift(begin,i))
 const current=calls.find(c=>c.id===edit)
 function walk(n){if(!month)return date(shift(day,n*count));const d=new Date(base+'T12:00:00');d.setMonth(d.getMonth()+n);date(iso(d))}
 function place(sel,d,t){
  if(locked)return
  const next=book45(shots,sel,d,t)
  if(!next)return notice('This selection runs past midnight. Choose an earlier start.')
  save(next);notice('');report('');pick('')
 }
 function drop(d,t){return {onDragOver:e=>{if(!locked)e.preventDefault()},onDrop:e=>{
  e.preventDefault();e.stopPropagation()
  let sel;try{sel=JSON.parse(e.dataTransfer.getData('application/x-cue45'))}catch{return}
  if(!Array.isArray(sel?.ids))return
  place(sel,d,t)
 }}}
 const code=c=>c.scene+'-'+c.shotCode+(c.letter?' '+c.letter:'')
 const single=c=>({kind:c.parent45?'panel':'shot',ids:[c.id]})
 const conflicts=calls.filter(c=>conflicts42(calls,c).length)
 function group(list){
 if(visual!=='Scenes')return list.map(chip)
 return Object.entries(Object.groupBy(list,c=>c.scene)).map(([id,rows])=>{const master=shots.find(s=>s.scene===id&&s.masterPanelId)||shots.find(s=>s.scene===id),src=(master?.panels.find(p=>p.id===master.masterPanelId)||master?.panels[0])?.image
 return <div key={id} style={{borderLeft:'2px solid '+shade37(id),padding:3}}>Scene {id}{src&&<img style={{width:'100%',maxHeight:80,objectFit:'contain'}} src={src}/>}{rows.map(chip)}</div>})
 }
 function chip(c){
 const pan=c.panels?.find(p=>p.id===(c.parent45?c.id:c.masterPanelId))||c.panels?.[0]
 const thumb=pan?.image

  return <button key={c.id} draggable={!locked} onDragStart={e=>e.dataTransfer.setData('application/x-cue45',JSON.stringify(single(c)))} onMouseEnter={e=>{if(thumb)over({src:thumb,x:Math.min(innerWidth-212,e.clientX+12),y:Math.min(innerHeight-130,e.clientY+12)})}} onMouseLeave={()=>over(null)} onClick={()=>{pick(c.id);jump(shots.find(s=>s.id===(c.parent45||c.id)),pan)}} className="call45" title={code(c)+' · '+clock41(c.shootStart)+' to '+clock41(c.shootStart+minutes41(c))+' · '+(c.description||c.action||'')} style={{borderLeftColor:shade37(c.scene),background:conflicts.includes(c)?'#ffe1d9':'color-mix(in srgb,'+shade37(c.scene)+' 12%, white)'}}>{visual==='Pictures'&&thumb&&<img draggable={false} src={thumb} style={{display:'block',width:'100%',maxHeight:74,objectFit:'contain'}}/>}<b>{code(c)}</b> {clock41(c.shootStart)}{month?'':' · '+minutes41(c)+'m'}</button>
 }
 return <section className="schedule45">
 {hover&&<img src={hover.src} style={{position:'fixed',pointerEvents:'none',width:200,height:113,objectFit:'contain',background:'#fff',boxShadow:'0 6px 24px #0003',zIndex:2000,left:hover.x,top:hover.y}}/>}
 <header><select aria-label="Calendar detail" value={visual} onChange={e=>pictures(e.target.value)}><option>Pictures</option><option>Codes</option><option>Scenes</option></select>{['Day','Week','Month'].map(n=><button key={n} aria-pressed={mode===n} onClick={()=>view(n)}>{n}</button>)}<button onClick={()=>walk(-1)}>‹</button><input aria-label="Shooting date" type="date" value={day} onChange={e=>e.target.value&&date(e.target.value)}/><button onClick={()=>walk(1)}>›</button>
 Start <input type="time" value={start} onChange={e=>e.target.value&&time(e.target.value)}/>
 {!month&&<select value={step} onChange={e=>interval(+e.target.value)}>{[15,30,60,120].map(n=><option key={n} value={n}>{n} min</option>)}</select>}
 {linked&&<select aria-label="KHP Portal calendar" value={dest} onChange={e=>{report("");setDest(e.target.value)}} disabled={locked}><option value="">Local schedule</option><option value="@">KHP Portal · Shooting calendar</option>{parent.qStudio.dest42?.().map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>}{linked&&review&&(canSchedule||(!locked&&dest))&&<button type="button" disabled={saving} onClick={check}>{canSchedule?'Review calls':'Save schedule'}</button>}</header>
 <small role="status" style={{color:error||conflicts.length?'#a34b29':'#58716b'}}>{error||result||(conflicts.length?conflicts.length+' overlapping calls. Drag to reschedule.':'Drag shots, scene headers or panels here. Shift selects a range.')}</small>
 {current&&<header><b>{code(current)}</b> {clock41(current.shootStart)} to {clock41(current.shootStart+minutes41(current))}<button onClick={()=>jump(shots.find(s=>s.id===(current.parent45||current.id)))}>Inspect</button><button disabled={locked} onClick={()=>place(single(current),'',null)}>Unschedule</button><button onClick={()=>pick('')}>×</button></header>}
 <div style={{overflow:'auto'}}><div className="week45" style={{gridTemplateColumns:'repeat('+Math.min(7,count)+',minmax('+(count===1?190:96)+'px,1fr))'}}>
 {days.map(d=>{
 const list=calls.filter(c=>c.shootDay===d).sort((a,b)=>a.shootStart-b.shootStart)
 return <section key={d} style={{background:month&&d.slice(0,7)!==base.slice(0,7)?'#f5f7f7':'white'}} {...drop(d,first)}>
 <strong onDoubleClick={()=>{date(d);view('Day')}}>{new Date(d+'T12:00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'})}</strong>
 {month?group(list):<>{list.filter(c=>c.shootStart<first).map(chip)}{Array.from({length:Math.ceil((1440-first)/step)},(_,i)=>first+i*step).map(n=><div className="slot45" key={n} {...drop(d,n)}><small>{clock41(n)}</small>{group(list.filter(c=>c.shootStart>=n&&c.shootStart<n+step))}</div>)}</>}
 </section>})}</div></div></section>
}
