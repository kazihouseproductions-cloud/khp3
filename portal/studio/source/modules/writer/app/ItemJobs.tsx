import {useEffect,useState} from 'react'
import {Circle,Diamond,Check,ThumbsUp,Star,Undo2,DiamondPlus} from 'lucide-react'

export function JobList({jobs}){
 return jobs.map(t=>{
  const Icon=t.status==="Assigned"?DiamondPlus:({revert:Undo2,check:Check,circle:Circle,thumb:ThumbsUp,star:Star,diamond:Diamond})[t.symbol]||Diamond
  return <button key={t.id} className="dsJob" onClick={()=>parent.qStudio.showJob(t.id)}>
   <span data-state={t.symbol} title={t.status}><Icon size={16} strokeWidth={2.4}/></span>
   <span><strong>{t.title}</strong><small>{[t.role,t.owner||'Unassigned',t.status,t.due].filter(Boolean).join(' · ')}</small></span>
   <small>{t.progress}%</small><progress max="100" value={t.progress}/>
  </button>
 })
}

export function ItemJobs({request,department,departments=[],itemKey,name,readOnly}){
 const q=parent.qStudio
 const [jobs,set]=useState(()=>q.related(itemKey))
 useEffect(()=>{const sync=()=>set(q.related(itemKey));sync();const t=setInterval(sync,1200);return()=>clearInterval(t)},[itemKey])
 const [mode,toggle]=useState(''),[error,report]=useState('')
 const [saving,setSaving]=useState(false)
 const primary=jobs.find(t=>t.role==='Primary')
 useEffect(()=>{if(request)toggle(request.mode)},[request])
 return <div className="dsMini dsJobs">
 {!readOnly&&!department&&<nav><button onClick={()=>toggle(mode==='make'?'':'make')}>Make task</button><button onClick={()=>toggle(mode==='link'?'':'link')}>Connect</button><button title="Open full task planner" onClick={()=>q.addRelated(itemKey,name)}>↗</button></nav>}
 {jobs.length>0&&<small>{primary?'Only the primary task syncs item fields.':'Related tasks keep their own plans.'}</small>}
 {!readOnly&&mode==='make'&&<form style={{display:'grid',gap:6}} onSubmit={async e=>{
 e.preventDefault();e.stopPropagation()
 if(saving)return
 const f=e.currentTarget,x=f.elements
 const rows=x.names.value.split('\n').map(v=>v.trim()).filter(Boolean).map(name=>({key:itemKey,name,dept:x.dept.value}))
 setSaving(true)
 try{const saved=await q.make59(rows,x.who.value,x.group.checked?name:'',x.due.value,process.env.KHP_AUTH?x.hours.value:+x.hours.value)
 if(process.env.KHP_AUTH&&saved===null)return
 if(saved){toggle('');report('');set(q.related(itemKey))}else report('Could not save. Try again.')}catch(e){report(e.message)}finally{setSaving(false)}
 }}>
 <small>{primary?'New tasks will be related.':'The first task will be primary. Additional tasks will be related.'}</small>
 <div style={{display:'flex',justifyContent:'space-between'}}><strong>New tasks</strong><button type="button" onClick={()=>toggle('')}>×</button></div><textarea required placeholder="One task per line" name="names" aria-label="Tasks, one per line" defaultValue={name} rows={3}/><label><input type="checkbox" name="group"/> Group under {name}</label>
 <label>Department <select name="dept" defaultValue={department||''}><option value="">Project default</option>{[...new Set([department,...departments].filter(Boolean))].map(d=><option key={d}>{d}</option>)}</select></label>
 <label>Assign to <select name="who" disabled={process.env.KHP_AUTH&&!q.sceneSchedule}>{(!process.env.KHP_AUTH||q.sceneSchedule)&&<option value="">Unassigned</option>}{process.env.KHP_AUTH?(q.sceneOwners||[]).map(p=><option key={p.id} value={p.id}>{p.name}</option>):q.people.map(n=><option key={n}>{n}</option>)}</select></label><label>Due <input type="date" name="due" disabled={process.env.KHP_AUTH&&!q.sceneSchedule}/></label><label>Hours per task <input type="number" min="0" step=".25" name="hours"/></label>
 <button type="submit" disabled={saving}>Create tasks</button></form>}
 {!readOnly&&mode==='link'&&<form onSubmit={async e=>{
   e.preventDefault();e.stopPropagation()
   if(saving)return
   const fields=new FormData(e.currentTarget)
   setSaving(true)
   try{
     const saved=await q.linkTask([itemKey],fields.get('task'),fields.has('primary'))
     if(process.env.KHP_AUTH&&saved===null)return
     if(saved){toggle('');report('');set(q.related(itemKey))}
     else report('Check task access and primary links.')
   }catch(e){report(e.message)}finally{setSaving(false)}
 }}>
   <select style={{width:'100%'}} name="task" aria-label="Connect to an existing task" required defaultValue=""><option value="">Connect to an existing task</option>{q.available59(itemKey).map(t=><option key={t.id} value={t.id} disabled={primary?.id===t.id}>{t.title}{t.bound?' · Related only':''}</option>)}</select>
   {!primary&&<label><input type="checkbox" name="primary"/> Make primary and sync item fields</label>}
   <button type="submit" disabled={saving}>Link task</button>
 </form>}
 {mode&&error&&<small role="alert">{error}</small>}
 <JobList jobs={jobs}/>
 </div>
}
