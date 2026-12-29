'use client'
import {useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import type * as Y from 'yjs'
import {ListTodo,X} from 'lucide-react'
import {AssignmentFields} from './AssignmentFields'
import {saveConversationTask,type TaskAssignment} from './conversationTasks'
import {taskMessageAssets} from './taskMessageAssets'
import {threadForMessage,type BoardMessage} from './threadBoardData'
import {useProjectMembers} from './projectMembers'
import {writableDiscussion} from './threadActors'
import type {Writer} from './revisions'

type Source={quote:string;id:string}
type Anchor={quote:string;left:number;top:number}
function selectedText(article:HTMLElement|null){
  const selection=window.getSelection?.()
  if(!selection||selection.isCollapsed||!selection.rangeCount)return null
  const range=selection.getRangeAt(0),body=article?.querySelector('[data-message-body]')
  if(!body?.contains(range.startContainer)||!body.contains(range.endContainer))return null
  const quote=selection.toString().trim()
  return quote?{quote,range}:null
}

function SentTaskForm({doc,message,me,source,close}:{doc:Y.Doc;message:BoardMessage;me:Writer;source:Source;close:()=>void}){
  const roster=useProjectMembers(doc,me),[error,fail]=useState('')
  const [draft,change]=useState<TaskAssignment>(()=>({title:(source.quote||message.body).trim().slice(0,200),assignee:{id:'',name:''}}))
  const assigned=roster.people.find(p=>p.id===draft.assignee.id)
  return <form aria-label="Create task from message" className="sent-task-form" onSubmit={e=>{
    e.preventDefault();e.stopPropagation()
    const thread=threadForMessage(doc,message.id)
    if(!thread||!writableDiscussion(doc,me)){fail('This message is no longer available for editing.');return}
    if(!assigned)return
    const saved=saveConversationTask(doc,thread.id,message.id,{...draft,assignee:assigned},me,taskMessageAssets(doc,thread,message.id),source)
    if(saved)close()
    else fail('Enter a task title and a valid due date.')
  }} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}}}>
    <AssignmentFields draft={draft} change={change} people={roster.people} loading={roster.loading} error={roster.error} refresh={roster.refresh}/>
    {error&&<small role="alert">{error}</small>}
    <div className="sent-task-actions"><button type="button" aria-label="Cancel new task" title="Cancel" onClick={close}><X size={14}/></button>
      <button type="submit" disabled={!assigned||!draft.title.trim()||roster.loading}>Create task</button></div>
  </form>
}

export function TaskableMessage({doc,message,me,readOnly,mine,children}:{doc:Y.Doc;message:BoardMessage;me:Writer;readOnly:boolean;mine:boolean;children:ReactNode}){
  const article=useRef<HTMLElement>(null),action=useRef<HTMLButtonElement>(null),popup=useRef<HTMLButtonElement>(null)
  const [anchor,setAnchor]=useState<Anchor|null>(null),[source,edit]=useState<Source|null>(null)
  function open(quote=''){
    if(readOnly)return
    setAnchor(null);edit({id:crypto.randomUUID(),quote})
  }
  function show(quote:string,left:number,top:number){
    setAnchor({quote,left:Math.max(5,Math.min(left,window.innerWidth-136)),top:Math.max(5,Math.min(top+5,window.innerHeight-38))})
  }
  function afterSelection(){
    if(readOnly||source)return
    const selection=selectedText(article.current)
    if(!selection){setAnchor(null);return}
    const rect=selection.range.getBoundingClientRect()
    show(selection.quote,rect.left,rect.bottom)
  }
  useLayoutEffect(()=>{
    if(!anchor)return
    const outside=(e:Event)=>{if(!popup.current?.contains(e.target as Node))setAnchor(null)}
    const hide=()=>setAnchor(null)
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')hide()}
    document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape,true)
    window.addEventListener('resize',hide);document.addEventListener('scroll',hide,true)
    return ()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape,true)
      window.removeEventListener('resize',hide);document.removeEventListener('scroll',hide,true)}
  },[anchor])
  useEffect(()=>{if(readOnly){edit(null);setAnchor(null)}},[readOnly])
  return <article className="thread-message" ref={article} data-mine={mine||undefined} data-taskable={!readOnly||undefined}
    onPointerUp={e=>{if((e.target as Element).closest('[data-message-body]'))afterSelection()}}
    onKeyUp={e=>{if(e.shiftKey&&e.key.startsWith('Arrow'))afterSelection()}}
    onContextMenu={e=>{
      if(readOnly||source||(e.target as Element).closest('button,input,textarea,select,a,img'))return
      const selection=selectedText(article.current)
      e.preventDefault();e.stopPropagation();show(selection?.quote||'',e.clientX,e.clientY)
    }}>
    {children}
    {!readOnly&&<button type="button" ref={action} className="message-create-task" aria-label="Create task from message" title="Create task from message" aria-expanded={!!source}
      onPointerDown={e=>e.preventDefault()} onClick={()=>open(selectedText(article.current)?.quote)}><ListTodo size={15}/></button>}
    {anchor&&!readOnly&&createPortal(<button ref={popup} type="button" className="task-selection-action" style={{left:anchor.left,top:anchor.top}}
      onPointerDown={e=>{e.preventDefault();e.stopPropagation()}} onClick={e=>{e.stopPropagation();open(anchor.quote)}}><ListTodo size={14}/>Create task</button>,document.body)}
    {source&&!readOnly&&<SentTaskForm key={source.id} doc={doc} message={message} me={me} source={source} close={()=>{edit(null);action.current?.focus({preventScroll:true})}}/>}
  </article>
}
