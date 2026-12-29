import {useEffect,useRef,useState} from 'react'
import {ListTodo,Plus,Search,X,CheckSquare} from 'lucide-react'
import {JobList} from './ItemJobs'
import {projectPlacements} from './projectBoard'

const views=['Immediate','Completed','All tasks']
const belongs=(t,view)=>view==='All tasks'||(view==='Completed'?t.symbol==='star':t.symbol!=='star'&&t.symbol!=='diamond')
export function TaskChooser({add,close}){
 const [q,search]=useState(''),[view,change]=useState(views[0]),[simple,compact]=useState(false)
 const ref=useRef<HTMLDivElement>(null)
 useEffect(()=>{
  function away(e){if(!e.target.closest('.pm-tasks-tool')&&!ref.current?.contains(e.target))close()}
  function esc(e){if(e.key==='Escape')close()}
  document.addEventListener('pointerdown',away);document.addEventListener('keydown',esc)
  return()=>{document.removeEventListener('pointerdown',away);document.removeEventListener('keydown',esc)}
 },[])
 const match=n=>n.toLowerCase().includes(q.trim().toLowerCase())
 const groups=[['','My tasks'],['@studio','Studio'],...parent.qStudio.teams.map(n=>[n,n])]
 return <div ref={ref} role="dialog" aria-label="Add tasks to board" className="pm-job-picker">
  <header><ListTodo size={16}/> Task list<button title="Close" onClick={close}><X size={15}/></button></header>
  <label><Search size={14}/><input autoFocus placeholder="Find tasks or departments" value={q} onChange={e=>search(e.target.value)}/></label>
  <div className="pm-views">{views.map(v=><button key={v} aria-pressed={v===view} onClick={()=>change(v)}>{v}</button>)}</div>
  <label><input type="checkbox" checked={simple} onChange={()=>compact(!simple)}/> Compact rows</label>
  <div className="pm-job-results"><small>Live lists</small>
  {groups.filter(([,n])=>match(n)).map(([id,name])=><button key={id} onClick={()=>add({kind:'Task list',id,name,view,simple})}><ListTodo size={15}/>{name}<Plus size={14}/></button>)}
  <small>Single tasks</small>
  {parent.qStudio.boardJobs('',true).filter(t=>match(t.title)&&belongs(t,view)).map(t=><button key={t.id} onClick={()=>add({kind:'Task',id:t.id,name:t.title})}><CheckSquare size={14}/>{t.title}<Plus size={14}/></button>)}
  </div>
 </div>
}
export function TaskCollection({item,doc,cardId,readOnly}){
 const [local,setLocal]=useState({})
 const options={...item,...local}
 const view=options.view||views[0],simple=options.simple
 const jobs=parent.qStudio.boardJobs(item.id==='@studio'?'':item.id,item.id==='@studio').filter(t=>belongs(t,view))
 function set(patch){
  if(readOnly)setLocal({...local,...patch})
  else projectPlacements(doc).get(cardId)?.set('deskRef',{...item,...patch})
 }
 return <div className="deskNote dsJobs dsMini pm-job-list">
  <strong><ListTodo size={16}/> {item.name}</strong>
  <div className="pm-views">{views.map(v=><button key={v} aria-pressed={v===view} onClick={()=>set({view:v})}>{v}</button>)}</div>
  <div className="pm-job-results" data-simple={!!simple}>
   {jobs.length?<JobList jobs={jobs}/>:<small>No matching tasks</small>}
  </div>
  <button className="pm-compact" onClick={()=>set({simple:!simple})}>{jobs.length} tasks · {simple?'Show details':'Compact rows'}</button>
 </div>
}
