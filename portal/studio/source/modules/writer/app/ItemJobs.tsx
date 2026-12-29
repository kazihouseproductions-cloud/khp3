import {useEffect,useState} from 'react'
import {Circle,Diamond,Check,ThumbsUp,Star,Undo2,DiamondPlus} from 'lucide-react'

export function JobList({jobs}){
 return jobs.map(t=>{
  const Icon=t.status==="Assigned"?DiamondPlus:({revert:Undo2,check:Check,circle:Circle,thumb:ThumbsUp,star:Star,diamond:Diamond})[t.symbol]||Diamond
  return <button key={t.id} className="dsJob" onClick={()=>parent.qStudio.showJob(t.id)}>
   <span data-state={t.symbol} title={t.status}><Icon size={16} strokeWidth={2.4}/></span>
   <span><strong>{t.title}</strong><small>{[t.owner,t.status,t.due].filter(Boolean).join(' · ')}</small></span>
   <small>{t.progress}%</small><progress max="100" value={t.progress}/>
  </button>
 })
}

export function ItemJobs({request,department,departments=[],itemKey,name,readOnly}){
 const q=parent.qStudio
 const [jobs,set]=useState(()=>q.related(itemKey))
 useEffect(()=>{const sync=()=>set(q.related(itemKey));sync();const t=setInterval(sync,1200);return()=>clearInterval(t)},[itemKey])
 const [mode,toggle]=useState(''),[error,report]=useState('')
 useEffect(()=>{if(request)toggle(request.mode)},[request])
 return <div className="dsMini dsJobs">
 {!readOnly&&!department&&<nav><button onClick={()=>toggle(mode==='make'?'':'make')}>Make task</button><button onClick={()=>toggle(mode==='link'?'':'link')}>Connect</button><button title="Open full task planner" onClick={()=>q.addRelated(itemKey,name)}>↗</button></nav>}
 {mode==='make'&&<form style={{display:'grid',gap:6}} onSubmit={async e=>{
 e.preventDefault();e.stopPropagation()
 const f=e.currentTarget,x=f.elements
 const rows=x.names.value.split('\n').map(v=>v.trim()).filter(Boolean).map(name=>({key:itemKey,name,dept:x.dept.value}))
 try{if(await q.make59(rows,x.who.value,x.group.checked?name:'',x.due.value,+x.hours.value)){toggle('');report('');set(q.related(itemKey))}else report('Could not save. Try again.')}catch(e){report(e.message)}
 }}>
 <div style={{display:'flex',justifyContent:'space-between'}}><strong>New tasks</strong><button type="button" onClick={()=>toggle('')}>×</button></div><textarea required placeholder="One task per line" name="names" aria-label="Tasks, one per line" defaultValue={name} rows={3}/><label><input type="checkbox" name="group"/> Group under {name}</label>
 <label>Department <select name="dept" defaultValue={department}>{[...new Set([department,...departments])].map(d=><option key={d}>{d}</option>)}</select></label>
 <label>Assign to <select name="who"><option value="">Unassigned</option>{q.people.map(n=><option key={n}>{n}</option>)}</select></label><label>Due <input type="date" name="due"/></label><label>Hours per task <input type="number" min="0" step=".25" name="hours"/></label>
 <button type="submit">Create tasks</button><small>{error}</small></form>}
 {mode==='link'&&<select style={{width:'100%'}} defaultValue="" onChange={e=>{if(e.target.value){q.linkTask([itemKey],e.target.value);toggle('')}}}><option value="">Connect to an existing task</option>{q.available59().map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select>}
 <JobList jobs={jobs}/>
 </div>
}
