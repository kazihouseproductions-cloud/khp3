'use client'
import {useContext,useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import type * as Y from 'yjs'
import {MessageCircle,X} from 'lucide-react'
import {Conversation,ScopeMessages,useBoardChanges} from './ItemDiscussion'
import {ItemJobs} from './ItemJobs'
import {WriterContext} from './RevisionSwitch'
import {boardThread,type ThreadScope} from './threadBoardData'
import './boardCardFeedback.css'

function ExistingConversation({doc,threadId,readOnly}:{doc:Y.Doc;threadId:string;readOnly:boolean}){
  useBoardChanges(doc)
  const me=useContext(WriterContext),thread=boardThread(doc,threadId)
  return thread?<Conversation doc={doc} me={me} thread={thread} readOnly={readOnly}/>:null
}

export function BoardCardFeedback({doc,scope,threadId,title,readOnly,sourceCard}:{doc:Y.Doc;sourceCard?:Record<string,string|boolean>;scope?:ThreadScope;threadId?:string;title:string;readOnly:boolean}){
  const me=useContext(WriterContext),anchor=useRef<HTMLButtonElement>(null),panel=useRef<HTMLElement>(null)
  const [position,setPosition]=useState<{left:number;top:number}|null>(null)
  const opened=!!position
  useEffect(()=>{
    if(!opened)return
    function outside(e:PointerEvent){if(!panel.current?.contains(e.target as Node)&&!anchor.current?.contains(e.target as Node))setPosition(null)}
    function escape(e:KeyboardEvent){if(e.key==='Escape'){setPosition(null);anchor.current?.focus()}}
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape)
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape)}
  },[opened])
  return <><button ref={anchor} data-board-discussion type="button" aria-label={'Discussion for '+title} title="Discussion" aria-expanded={opened} onClick={()=>{
    const r=anchor.current!.getBoundingClientRect()
    setPosition(opened?null:{left:Math.max(8,Math.min(r.right+6,window.innerWidth-420)),top:Math.max(8,Math.min(r.top,window.innerHeight*.20))})
  }}><MessageCircle size={14}/></button>
  {position&&createPortal(<section ref={panel} className="board-card-discussion" role="dialog" aria-label={'Discussion for '+title} style={position} onClick={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()} onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'){setPosition(null);anchor.current?.focus()}}}>
    <header><MessageCircle size={15}/><strong>{title}</strong><button type="button" title="Close discussion" aria-label="Close discussion" onClick={()=>{setPosition(null);anchor.current?.focus()}}><X size={15}/></button></header>
    {parent.qStudio?.portalMood&&sourceCard?.card&&<details>
      <summary>Card tasks</summary>
      <ItemJobs itemKey={'boardCard/'+sourceCard.card} name={title?.replace(/\s+/g,' ').trim().slice(0,120)||'Mood board'} departments={parent.qStudio.departments} readOnly={readOnly}/>
    </details>}
    {threadId?<ExistingConversation doc={doc} threadId={threadId} readOnly={readOnly}/>:scope?<ScopeMessages doc={doc} scope={scope} sourceCard={sourceCard} me={me} readOnly={readOnly} label="Add feedback"/>:null}
  </section>,document.body)}</>
}
