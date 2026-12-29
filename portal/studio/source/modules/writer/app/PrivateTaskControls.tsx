'use client'
import {useEffect,useRef,useState} from 'react'
import type * as Y from 'yjs'
import {ListTodo} from 'lucide-react'
import type {PrivatePerson,PrivatePost} from '../lib/private-groups'
import {api} from './sync'
import {threadProjectId} from './threadActors'
import type {Writer} from './revisions'

type Project={doc:Y.Doc;me:Writer}
const event='cutroom-private-messages-updated'
function call<T>(project:Project,action:string,fields:object){return api<T>(action,{id:threadProjectId(project.doc),expectedEmail:project.me.id.toLowerCase(),...fields})}
function changed(){window.dispatchEvent(new Event(event))}
const errorText=(e:unknown)=>e instanceof Error?e.message:'Could not save the task.'
export function PrivatePostTask({group,post,members,canEdit,onUpdate}:{group:Project&{groupId:string};post:PrivatePost;members:PrivatePerson[];canEdit:boolean;onUpdate:()=>void}){
  const [open,show]=useState(false),[title,name]=useState(''),[person,assign]=useState(''),[due,date]=useState(''),[busy,working]=useState(false),[error,report]=useState('')
  const id=useRef(''),control=useRef<HTMLDivElement>(null)
  const task:{person:string;due:string;done:number}|null=post.taskJson?JSON.parse(post.taskJson):null
  function start(){
    const selection=window.getSelection(),message=control.current?.closest('article')?.querySelector('p')
    name(((selection&&message?.contains(selection.anchorNode)&&message.contains(selection.focusNode)?selection.toString():'')||post.body||post.photoName).slice(0,500))
    assign(members.find(p=>p.email===group.me.id)?.id||members[0]?.id||'');date('');id.current=crypto.randomUUID();show(true)
  }
  async function save(){
    if(busy||!title.trim()||!person)return
    working(true);report('')
    try{await call(group,'privateTask',{groupId:group.groupId,taskId:id.current,source:post.id,title,person,due});show(false);onUpdate();changed()}catch(e){report(errorText(e))}finally{working(false)}
  }
  async function toggle(){
    try{working(true);await call(group,'privateTaskDone',{groupId:group.groupId,taskId:post.id,done:!task?.done});onUpdate();changed()}catch(e){report(errorText(e))}finally{working(false)}
  }
  return <div className="private-task-control" ref={control}>
    {task?<label><input type="checkbox" disabled={busy||!canEdit} checked={!!task.done} onChange={()=>void toggle()}/>{members.find(p=>p.id===task.person)?.name||task.person} {task.due}</label>:canEdit&&<button type="button" aria-label="Turn message into task" title="Turn message into task" onMouseDown={e=>e.preventDefault()} onClick={start}><ListTodo size={15}/></button>}
    {open&&<form onSubmit={e=>{e.preventDefault();void save()}}><input autoFocus value={title} required maxLength={500} aria-label="Task title" onChange={e=>name(e.target.value)}/><select aria-label="Assign to" value={person} onChange={e=>assign(e.target.value)}>{members.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select><input type="date" aria-label="Due date" value={due} onChange={e=>date(e.target.value)}/><button disabled={busy}>Assign task</button><button type="button" onClick={()=>show(false)}>Cancel</button></form>}
    {error&&<small role="alert">{error}</small>}
  </div>
}
type Task={id:string;rootId:string;groupId:string;groupName:string;title:string;assignee:string;due:string;done:number}
export function PrivateTaskList({doc,me,readOnly,onOpen}:{doc:Y.Doc;me:Writer;readOnly:boolean;onOpen:(g:string,r:string)=>void}){
  const [tasks,setTasks]=useState<Task[]>([]),[error,report]=useState(''),[revision,refresh]=useState(0)
  useEffect(()=>{
    let active=true,seq=0
    setTasks([]);report('')
    const id=threadProjectId(doc)
    if(!me.id.includes('@')||!id||id==='sample'||id.startsWith('device-'))return
    async function load(){const n=++seq;try{const r=await call<{tasks:Task[]}>({doc,me},'privateTasks',{});if(active&&n===seq){setTasks(r.tasks);report('')}}catch(e){if(active&&n===seq){setTasks([]);report(errorText(e))}}}
    void load();const timer=window.setInterval(load,8000);window.addEventListener(event,load)
    return ()=>{active=false;clearInterval(timer);window.removeEventListener(event,load)}
  },[doc,me.id,revision])
  if(!tasks.length&&!error)return null
  return <section className="private-tasks"><h4>Private group tasks</h4>{error&&<small role="alert">{error}</small>}<ul>{tasks.map(task=><li key={task.id}><input type="checkbox" aria-label={'Complete '+task.title} checked={!!task.done} disabled={readOnly} onChange={async e=>{
    try{await call({doc,me},'privateTaskDone',{groupId:task.groupId,taskId:task.id,done:e.target.checked});refresh(n=>n+1);changed()}catch(err){report(errorText(err))}
  }}/><button type="button" onClick={()=>onOpen(task.groupId,task.rootId)}>{task.title}</button><small>{task.assignee} · {task.groupName} {task.due}</small></li>)}</ul></section>
}
