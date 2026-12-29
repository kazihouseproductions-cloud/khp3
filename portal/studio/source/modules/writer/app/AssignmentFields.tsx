'use client'
import {useId} from 'react'
import type {Writer} from './revisions'
import type {TaskAssignment} from './conversationTasks'

export function AssignmentFields({draft,change,people,loading=false,error='',refresh,autofocus=true}:{draft:TaskAssignment;change:(draft:TaskAssignment)=>void;people:Writer[];loading?:boolean;error?:string;refresh?:()=>void;autofocus?:boolean}){
  const when=useId()
  return <div className="conversation-task-draft">
    <input autoFocus={autofocus} maxLength={200} aria-label="Task title" placeholder="Task title" value={draft.title} onChange={e=>change({...draft,title:e.target.value})}/>
    <select aria-label="Assign task to" aria-busy={loading} value={people.some(p=>p.id===draft.assignee.id)?draft.assignee.id:''}
      onChange={e=>change({...draft,assignee:people.find(p=>p.id===e.target.value)||{id:'',name:''}})}>
      <option value="">Assign to…</option>{people.map(person=><option key={person.id} value={person.id}>{person.name}{people.some(p=>p.id!==person.id&&p.name===person.name)?' · '+person.id:''}</option>)}
    </select>
    <label className="task-due-field" htmlFor={when}>Due<input id={when} type="date" aria-label="Task due date" value={draft.dueDate||''} onChange={e=>change({...draft,dueDate:e.target.value})}/></label>
    {error&&<small role="status">Couldn’t load project members. <button type="button" onClick={refresh}>Retry</button></small>}
  </div>
}
const shortDate=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',timeZone:'UTC'})
const fullDate=new Intl.DateTimeFormat(undefined,{year:'numeric',month:'long',day:'numeric',timeZone:'UTC'})
export function TaskDue({value}:{value?:string}){
  if(!value)return null
  const date=new Date(value+'T00:00:00Z')
  if(!Number.isFinite(date.getTime()))return null
  return <time className="task-due" dateTime={value} title={'Due '+fullDate.format(date)}>Due {shortDate.format(date)}</time>
}
