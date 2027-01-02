import {useEffect,useState,type DragEvent} from 'react'
import type * as Y from 'yjs'
import {ArrowDownAZ, ArrowUpAZ,GripVertical,Pencil,Plus,Trash2,Users} from 'lucide-react'
import {editorOrigin} from './model'
import {activeDepartments,departmentName} from './departments'
import {placeCard,projectPlacements} from './projectBoard'
import {studioMedia} from './studioMedia'
import {JobList} from './ItemJobs'
import './boardTeam.css'

type Member={name:string;position:string;department:string;picture:string;id:string;profile?:string;project?:boolean}
function useTeam(doc:Y.Doc){
 const team=doc.getMap<Member>('projectCrew')
 const [,invalidate]=useState(0)
 useEffect(()=>{
   const repaint=()=>invalidate(n=>n+1)
   team.observe(repaint);return()=>team.unobserve(repaint)
 },[team])
 return team
}
export function crewDrag(e:DragEvent,ref:any){
 e.dataTransfer.effectAllowed='copy'
 e.dataTransfer.setData('application/x-desk',JSON.stringify({...ref,scope:parent.qStudio.scope}))
 e.dataTransfer.setData('text/plain',ref.name)
}
function Avatar({person}:{person:Member}){
 const initials=parent.qStudio.code45(person.profile||person.name)||person.name.trim().split(/\s+/).map(p=>p[0]).slice(0,2).join('')
 return person.picture&&(process.env.KHP_AUTH?studioMedia(person.picture):/^(\/media\/|data:image\/|https:\/\/)/.test(person.picture))?<img className="crewPic" draggable={false} src={person.picture} alt=""/>:<span className="crewPic">{initials.toUpperCase()}</span>
}
export function CrewCard({doc,item}){
 const team=useTeam(doc)
 const member=team.get(item.id)
 const link=member?member.profile:item.kind==='Person'?item.id:''
 const profile=link?parent.qStudio.members().find(p=>p.name===link):null
 const person=member||profile||item
 return <div className="crewCard">
  <Avatar person={{...person,picture:person.picture||profile?.picture}}/>
  <div><strong>{person.name}</strong><small>{[person.position||profile?.position,person.department&&departmentName(doc,person.department)].filter(Boolean).join(' · ')}</small>
   {link&&<button type="button" onClick={()=>window.dispatchEvent(new CustomEvent('profile45',{detail:link}))}>Profile ↗</button>}
  </div>
 </div>
}
import ProjectMoodBoard from './ProjectMoodBoard'
export function BoardTeam({doc,readOnly,department=''}:{doc:Y.Doc;readOnly:boolean;department?:string}){
 const [who,profile45]=useState(''),[org,tree]=useState(false)
 useEffect(()=>{const f=(e:any)=>profile45(e.detail);window.addEventListener('crew45',f);return()=>window.removeEventListener('crew45',f)},[])
 const team=useTeam(doc)
 const directory:Member[]=parent.qStudio.members()
 const [query,search]=useState(''),[choose,select]=useState(''),[draft,edit]=useState<Member|null>(null),[pending,setPending]=useState(false),[error,warn]=useState('')
 const depts=[...new Set([...activeDepartments(doc),...parent.qStudio.teams,...directory.map(p=>p.department),...[...team.values()].map(p=>p.department),department].filter(d=>d&&d!=='Overall'))]
 const dept=department&&department!=='Overall'?department:choose
 const matches=(p:Member)=>[p.name,p.department,p.position].join(' ').toLowerCase().includes(query.trim().toLowerCase())
 const matchDept=(p:Member)=>!dept||p.department===dept
 const linked=directory.filter(p=>p.project&&!Array.from(team.values()).some(t=>t.profile===p.name&&t.department===p.department)).map(p=>({...p,id:JSON.stringify([p.name,p.department]),profile:p.name}))
 const members=[...team.values(),...linked].filter(p=>matchDept(p)&&matches(p)).sort((a,b)=>a.department.localeCompare(b.department)||a.name.localeCompare(b.name))
 const [browse,show]=useState(false)
 const candidates=directory.filter(p=>matches(p)&&!(p.project&&(!dept||dept===p.department))&&![...team.values()].some(t=>t.profile===p.name&&t.department===(dept||p.department)))
 function add(p?:Member){
  const record={id:crypto.randomUUID(),name:p?.name||'',profile:p?.name,position:p?.position||'',department:dept||p?.department||depts[0]||'Production',picture:''}
  if(p)doc.transact(()=>team.set(record.id,record),editorOrigin)
  else edit(record)
 }
 const person=directory.find(p=>p.name===draft?.profile)
 const [created,created45]=useState('')
 function toBoard(){
   if(readOnly)return
   const {name,boss,parts}=parent.qStudio.org45(true),id=crypto.randomUUID(),folder='desk/'+id,edges=doc.getMap('moodConnections')
   const title='Org chart · '+name
   const existing=Array.from(doc.getMap('boardTabs').entries()).find(([k,v])=>v.name===title&&!v.removed&&!v.hidden)
   if(existing){created45(existing[0]);return}
   doc.transact(()=>{
     doc.getMap('boardTabs').set(id,{name:title})
     function add(text,x,y,from='',person=false,fill='#e5f3ec'){
       const key=placeCard(doc,{x,y},undefined,text,215,folder)
       const row=projectPlacements(doc).get(key)
       row.set('fill',fill)
       if(person)row.set('deskRef',{kind:'Person',name:text,id:text,scope:parent.qStudio.scope})
       if(from)edges.set(JSON.stringify([from,key].sort()),{from,to:key})
       return key
     }
     const root=add(boss||name,40+Math.max(0,parts.length-1)*134,28,'',!!boss)
     parts.forEach((team,i)=>{
       const x=40+i*268,fill=['#cee9dc','#dbe5fa','#fae2c5','#e9dafa','#f8d6de'][i%5]
       const dept=add(team.name||team.title||'Team',x,210,root,false,fill)
       const lead=team.lead?add(team.lead,x,365,dept,true,fill):dept
       ;(team.members||[]).filter(n=>n!==team.lead).forEach((n,j)=>add(n,x,(team.lead?530:365)+j*165,lead,true,fill))
     })
   },editorOrigin)
   created45(id)
 }
 const selected=directory.find(p=>p.name===who)
 if(selected)return <section className="crewPanel"><button onClick={()=>profile45('')}>‹ Team</button><Avatar person={selected}/><h3>{who} · {parent.qStudio.code45(who)}</h3><p>{selected.position}</p><p>{directory.filter(p=>p.name===who).map(p=>p.department).join(', ')}</p>{parent.qStudio.boardJobs('',true).filter(t=>t.owner===who).map(t=><p key={t.id}>{t.title} · {t.progress}%</p>)}</section>
 if(org&&created)return <div style={{height:'100%',display:'flex',flexDirection:'column',minHeight:0}}><div><button onClick={()=>tree(false)}>‹ Team list</button> <button onClick={()=>parent.qStudio.team46?.()}>Team members</button></div><div style={{flex:1,minHeight:0}}><ProjectMoodBoard key={created} doc={doc} directory readOnly={readOnly} initialMode={created}/></div></div>
 if(org)return <section className="crewPanel"><div><button onClick={()=>tree(false)}>‹ Team list</button> <button onClick={()=>parent.qStudio.shareOrg45()}>Copy chart link</button>{!readOnly&&<button disabled={!!created} onClick={toBoard}>Create editable mood board</button>}{created&&<p>Saved in Moodboard · {created}</p>}</div><div dangerouslySetInnerHTML={{__html:parent.qStudio.org45()}}/></section>
 return <section className="crewPanel">{(!department||department==='Overall')&&<button onClick={()=>{tree(true);if(!readOnly){toBoard();parent.qStudio.team46?.()}}}>Org chart</button>}
  <header><strong><Users size={16}/> {dept?departmentName(doc,dept):'Project team'} · {members.length}</strong></header>
  {!department||department==='Overall'?<select aria-label="Filter team by department" value={choose} onChange={e=>select(e.target.value)}><option value="">All departments</option>{depts.map(d=><option key={d} value={d}>{departmentName(doc,d)}</option>)}</select>:null}
  <input type="search" placeholder="Find a name, position or department" value={query} onChange={e=>search(e.target.value)}/>
  {!readOnly&&<div className="crewActions"><button aria-pressed={browse} onClick={()=>show(!browse)}><Plus size={13}/>KHP Portal</button><button onClick={()=>add()}><Plus size={13}/>Freelancer</button></div>}
  {draft&&!readOnly&&<form onSubmit={e=>{e.preventDefault();if(!draft.name.trim()||pending)return;doc.transact(()=>team.set(draft.id,{...draft,name:draft.name.trim()}),editorOrigin);edit(null);warn('')}}>
   <label>Name<input autoFocus required maxLength={100} readOnly={!!draft.profile} value={draft.name} onChange={e=>edit({...draft,name:e.target.value})}/></label>
   <label>Position<input value={draft.position} maxLength={100} placeholder="e.g. Art director" onChange={e=>edit({...draft,position:e.target.value})}/></label>
   <label>Department<select value={draft.department} onChange={e=>edit({...draft,department:e.target.value})}>{depts.map(d=><option key={d} value={d}>{departmentName(doc,d)}</option>)}</select></label>
   <Avatar person={{...draft,picture:draft.picture||person?.picture}}/>
   <label>Cover photo<input type="file" accept="image/*" disabled={pending} onChange={async e=>{
    const file=e.target.files?.[0];if(!file||!file.type.startsWith('image/'))return
    setPending(true);warn('')
    try{const picture=await parent.qStudio.upload(file);edit(prev=>prev?.id===draft.id?{...prev,picture}:prev)}
    catch{warn('Could not upload this photo. Try a smaller image.')}finally{setPending(false)}
   }}/></label>
   {error&&<small role="alert">{error}</small>}
   <div className="crewActions"><button disabled={pending||!draft.name.trim()} type="submit">{pending?'Uploading…':'Save'}</button><button type="button" onClick={()=>edit(null)}>Cancel</button>
    {team.has(draft.id)&&<button type="button" title="Remove local team entry" onClick={()=>{doc.transact(()=>team.delete(draft.id),editorOrigin);edit(null)}}><Trash2 size={14}/></button>}
   </div>
  </form>}
  {!readOnly&&(browse||(!team.size&&!linked.length)||query)&&<div className="crewDirectory"><small>KHP Portal directory</small>
   {candidates.map((p,index)=><button type="button" key={p.name+index} draggable onDragStart={e=>crewDrag(e,{kind:'Person',name:p.name,id:p.name})} onClick={()=>add(p)} title={'Add '+p.name+' to '+(dept||p.department||'the project')}>
    <Avatar person={p}/><span>{p.name}<small>{[p.position,p.department].filter(Boolean).join(' · ')}</small></span><Plus size={14}/>
   </button>)}
   {!candidates.length&&<small>No other matches</small>}
  </div>}
  {members.length>0&&<small>Drag a member onto the board</small>}
  <div className="crewGrid">{members.map(p=>{
   const profile=directory.find(v=>v.name===p.profile)
   return <article style={{borderLeft:"3px solid hsl("+((depts.indexOf(p.department)*49+161)%360)+" 43% 66%)"}} key={p.id} draggable onDragStart={e=>crewDrag(e,team.has(p.id)?{kind:'Crew',name:p.name,id:p.id}:{kind:'Person',name:p.name,id:p.name})}>
    <Avatar person={{...p,picture:p.picture||profile?.picture}}/>
    <div><strong>{p.name}</strong><small>{p.position||profile?.position||(!p.profile?'Freelancer':'')}</small><small>{departmentName(doc,p.department)}</small></div>
    {!readOnly&&<button title="Edit team member" onClick={e=>{edit(p);e.currentTarget.closest('.crewPanel')?.scrollTo({top:0})}}><Pencil size={13}/></button>}
   </article>
  })}</div>
  {!members.length&&<p>No members in this view.</p>}
 </section>
}

export function PlanningTasks(){
 const q=parent.qStudio
 const [studio,change]=useState(false),[filter,show]=useState('Immediate'),[dept,pick]=useState(''),[query,search]=useState(''),[sort,order]=useState('dueDate'),[asc,reverse]=useState(true),[project,choose]=useState('')
 const [,update]=useState(0)
 useEffect(()=>{const refresh=()=>update(v=>v+1),timer=setInterval(refresh,4500);parent.addEventListener('assign46',refresh);return()=>{clearInterval(timer);parent.removeEventListener('assign46',refresh)}},[])
 const data=q.boardJobs('',studio)
 const list=data.filter(t=>(!project||t.project===project)&&(!dept||t.team===dept)&&(filter==='All tasks'||(filter==='Completed')===(t.symbol==='star'))&&[t.title,t.owner,t.team,t.project].join(' ').toLowerCase().includes(query.toLowerCase()))
 list.sort((a,b)=>(asc?1:-1)*String(a[sort]||'~').localeCompare(String(b[sort]||'~')))
 return <section className="crewPanel">
   <div className="crewActions">{['Mine','Studio'].map((s,i)=><button key={s} aria-pressed={!!i===studio} onClick={()=>{change(!!i);pick('');choose('')}}>{s}</button>)}</div>
   <input type="search" placeholder="Find tasks or people" value={query} onChange={e=>search(e.target.value)}/>
   <select aria-label="Department" value={dept} onChange={e=>pick(e.target.value)}><option value="">All departments</option>{[...new Set(data.map(t=>t.team).filter(Boolean))].map(n=><option key={n}>{n}</option>)}</select>
   <select aria-label="Project" value={project} onChange={e=>choose(e.target.value)}><option value="">All projects</option>{[...new Set(data.map(t=>t.project).filter(Boolean))].map(n=><option key={n}>{n}</option>)}</select>
   <div className="crewActions">{['Immediate','Completed','All tasks'].map(s=><button key={s} aria-pressed={s===filter} onClick={()=>show(s)}>{s}</button>)}</div>
   <div className="crewActions">Sort by<select aria-label="Sort by" value={sort} onChange={e=>order(e.target.value)}>{Object.entries({dueDate:'Due date',title:'Name',owner:'Assignee',status:'Status'}).map(([k,n])=><option key={k} value={k}>{n}</option>)}</select><button title="Reverse sort" onClick={()=>reverse(!asc)}>{asc?<ArrowDownAZ size={14}/>:<ArrowUpAZ size={14}/>}</button></div>
   <div className="dsMini dsJobs">{list.map(t=><div key={t.id} className="crewJob" draggable onDragStart={e=>crewDrag(e,{kind:'Task',name:t.title,id:t.id})}><GripVertical size={14}/><JobList jobs={[t]}/></div>)}</div>
   {!list.length&&<small>No matching tasks</small>}
 </section>
}
