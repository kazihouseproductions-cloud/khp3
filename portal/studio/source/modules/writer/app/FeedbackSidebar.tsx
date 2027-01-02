'use client'

import { useEffect, useId, useLayoutEffect, useReducer, useRef, useState, type KeyboardEvent } from 'react'
import { Check, CheckCheck, CornerDownRight, MessageSquare,  Pencil, RotateCcw, X } from 'lucide-react'
import type * as Y from 'yjs'
import {
  attachFeedbackImage, readSpan, editThreadBody, feedbackThreads, ownFeedback, postReply, postThread, setThreadResolved,
  type FeedbackAnchor, type FeedbackAuthor, type FeedbackMessage, type FeedbackRequest, type FeedbackSelection, type FeedbackThread, type FeedbackMode, type FeedbackSide, type DraftImage,
} from './feedback'
import {blocksOf} from './model'
import {layoutFeedback} from './feedbackLayout'
import {ImageViewerScope} from './ArtFeedback'
import {FeedbackGallery,FeedbackPicker,UploadStatus,useFeedbackUpload} from './FeedbackImages'
import './feedback.css'

export type FeedbackSidebarProps = {
  doc: Y.Doc
  readOnly: boolean
  me?: FeedbackAuthor
  single?:boolean
  expanded?: boolean
  mode?: FeedbackMode
  side?: FeedbackSide
  filter?: Filter
  request?: FeedbackRequest | null
  onClose: () => void
  onOpen:(request:FeedbackRequest)=>void
  onSelectThread?: (id:string|null)=>void
}

export type Filter = 'Open' | 'Resolved' | 'All'
function submitShortcut(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault()
    event.currentTarget.form?.requestSubmit()
  }
}

function Byline({ message }: { message: FeedbackMessage }) {
  const when=message.createdAt?new Date(message.createdAt):null
  const stamp=when && Number.isFinite(when.getTime())?when.toLocaleString(undefined,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):''
  const initials = message.author.trim().split(/\s+/u).slice(0, 2).map(word => Array.from(word)[0]).join('').toLocaleUpperCase()
  return <div className="fb-byline">
    <span className="fb-avatar" aria-hidden="true">{initials}</span>
    <div>
      <strong title={message.authorEmail || message.author}>{message.author}</strong>{stamp&&<time dateTime={message.createdAt} title={when!.toLocaleString()}>{stamp}</time>}

    </div>
  </div>
}

type Draft = {body:string; images:DraftImage[]}
const emptyDraft:Draft={body:'',images:[]}
type ComposeDraft={anchor:FeedbackAnchor|null;value:Draft}
type EditDraft={original:string;body:string}
type ThreadDraft={answer:Draft;replying:boolean;edit:EditDraft|null}
type DraftSession={compose:Map<string,ComposeDraft>;threads:Map<string,ThreadDraft>}
// Private, in-memory drafts survive switching panels and never enter the shared screenplay.
const sessions=new WeakMap<Y.Doc,Map<string,DraftSession>>()
function draftSession(doc:Y.Doc,writer:string){
  let writers=sessions.get(doc)
  if(!writers){writers=new Map();sessions.set(doc,writers)}
  let session=writers.get(writer)
  if(!session){session={compose:new Map(),threads:new Map()};writers.set(writer,session)}
  return session
}
type DraftFormProps = {
  initial:Draft
  onChange:(draft:Draft)=>void
  onPost:(draft:Draft)=>boolean
  onCancel:()=>void
  onMinimize?:()=>void
  visible?:boolean
  onUploadStart?:()=>void
  label:string
  reply?:boolean
  children?:React.ReactNode
}
function DraftForm({initial,onChange,onPost,onCancel,onMinimize,visible=true,onUploadStart,label,reply,children}:DraftFormProps){
  const input=useRef<HTMLTextAreaElement>(null)
  const draft=useRef(initial)
  useLayoutEffect(()=>{draft.current=initial},[initial])
  function change(next:Draft){draft.current=next;onChange(next)}
  const upload=useFeedbackUpload(true,image=>{
    if(image.sourceImageId&&draft.current.images.some(existing=>existing.sourceImageId===image.sourceImageId))return
    change({...draft.current,images:[...draft.current.images,image]})
  })
  useEffect(()=>{if(upload.pending)onUploadStart?.()},[upload.pending,onUploadStart])
  useLayoutEffect(()=>{
    if(!visible)return
    const el=input.current
    el?.focus({preventScroll:true})
    const canvas=el?.closest('.canvas'),card=el?.closest('[data-note]')
    if(canvas && card){
      const rect=card.getBoundingClientRect(),area=canvas.getBoundingClientRect()
      if(rect.top<area.top+4 || rect.top>area.bottom-60)canvas.scrollTop+=rect.top-area.top-48
    }
  },[visible])
  return <form className={reply?'fb-reply-form':'margin-popover fb-composer'} data-feedback-drop="" data-drop={upload.over||undefined}
    {...upload.handlers} onSubmit={e=>{e.preventDefault();if(!upload.pending && onPost(draft.current))change(emptyDraft)}}>
    {children}
    <textarea ref={input} aria-label={label} rows={reply?2:3} placeholder={reply?'Write a reply…':'Add a comment…'} value={initial.body}
      onChange={e=>change({...draft.current,body:e.target.value})} onKeyDown={e=>{submitShortcut(e);if(e.key==='Escape'){e.preventDefault();e.stopPropagation();(onMinimize||onCancel)()}}}/>
    <FeedbackGallery images={initial.images} remove={id=>change({...draft.current,images:draft.current.images.filter(i=>i.id!==id)})}/>
    <UploadStatus upload={upload}/>
    <div className="fb-composer-actions"><FeedbackPicker label={reply?'Attach images to reply':'Attach images to new comment'} add={upload.add}/>
      <button type="button" className="fb-link" onClick={onCancel}>Cancel</button>
      <button className="fb-primary" disabled={upload.pending||(!initial.body.trim()&&!initial.images.length)}>{reply?'Reply':'Post'}</button></div>
  </form>
}

type Attach = (messageId:string,image:DraftImage)=>boolean
function PostedReply({message,writable,attach}:{message:FeedbackMessage;writable:boolean;attach:Attach}){
  const upload=useFeedbackUpload(writable,image=>attach(message.id,image))
  return <div className="fb-reply" data-feedback-drop="" data-drop={upload.over||undefined} {...upload.handlers}>
    <div className="fb-card-top"><Byline message={message}/></div>
    {message.body&&<p className="fb-body">{message.body}</p>}<FeedbackGallery images={message.images}/><UploadStatus upload={upload}/>
  </div>
}

type CardProps = {
  thread:FeedbackThread; active:boolean; preview:boolean; bubbles:boolean; readOnly:boolean; select:()=>void; dismiss:()=>void
  editBody?:(before:string,body:string)=>boolean; resolve:()=>void; reply:(draft:Draft)=>boolean
  attach:Attach; enter:()=>void; leave:(el:HTMLElement)=>void; drafts:Map<string,ThreadDraft>
}
function ThreadCard({thread,active,preview,bubbles,readOnly,select,dismiss,editBody,resolve,reply,attach,enter,leave,drafts}:CardProps){
  const saved=drafts.get(thread.id)
  const [answer,setAnswer]=useState(saved?.answer||emptyDraft),[replying,setReplying]=useState(saved?.replying||false)
  const [edit,setEdit]=useState<EditDraft|null>(saved?.edit||null)
  useEffect(()=>{
    if(answer.body||answer.images.length||edit)drafts.set(thread.id,{answer,replying,edit})
    else drafts.delete(thread.id)
  },[drafts,thread.id,answer,replying,edit])
  const editing=editBody && !readOnly && edit
  const writable=!readOnly && !thread.resolved
  const upload=useFeedbackUpload(writable,image=>attach(thread.id,image))
  const detailId=useId(), pin=useRef<HTMLButtonElement>(null),suppressFocus=useRef(false)
  const expanded=!bubbles || active || preview
  function close(restoreFocus=false){
    if(restoreFocus){suppressFocus.current=true;pin.current?.focus({preventScroll:true});suppressFocus.current=false}
    dismiss()
  }
  return <div className="margin-note" data-note={thread.id} data-active={active} data-open={expanded} data-feedback-drop="" data-drop={upload.over||undefined}
    onPointerEnter={e=>{if(e.pointerType!=='touch')enter()}} onPointerLeave={e=>{if(e.pointerType!=='touch')leave(e.currentTarget)}}
    onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))leave(e.currentTarget)}}
    onKeyDown={e=>{if(bubbles&&expanded&&e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true)}}} {...upload.handlers}>
    {bubbles && <button ref={pin} type="button" className="margin-pin" aria-label={(active?'Close':'Open')+' comment from '+thread.author}
      aria-expanded={expanded} aria-controls={detailId} title={active?'Minimize comment':'Click to keep this comment open'} onFocus={e=>{if(!suppressFocus.current&&e.currentTarget.matches(':focus-visible'))enter()}}
      onClick={()=>{if(active)close();else select()}}><MessageSquare size={15}/></button>}
    <div id={detailId} className="margin-popover" hidden={!expanded}
      onPointerDownCapture={e=>{if(bubbles&&!active&&!(e.target as Element).closest('.fb-bubble-close'))select()}}
      onFocusCapture={e=>{if(bubbles&&!active&&!(e.target as Element).closest('.fb-bubble-close'))select()}}>
      <article onClick={e=>{if(!active && !(e.target as Element).closest('button,textarea,form,input,label'))select()}} className="fb-card" data-selected={active} aria-label={'Comment from '+thread.author}>
        <div className="fb-card-top"><Byline message={thread}/>
          {editBody && !editing && <button className="fb-edit fb-icon" type="button" title="Edit your comment" aria-label="Edit your comment"
            onClick={()=>{if(bubbles&&!active)select();setEdit({original:thread.body,body:thread.body})}}><Pencil size={12}/></button>}
          {thread.resolved && <span className="fb-resolved" title="Resolved" aria-label="Resolved"><CheckCheck size={15}/></span>}
          {bubbles && <button className="fb-icon fb-bubble-close" type="button" aria-label="Close comment" onClick={()=>close(true)}><X size={14}/></button>}
        </div>
        {editing && editBody ? <form onSubmit={event=>{event.preventDefault();if(editBody(editing.original,editing.body))setEdit(null)}}>
          <textarea autoFocus rows={3} aria-label="Edit your comment" value={editing.body} onChange={e=>setEdit({...editing,body:e.target.value})} onKeyDown={submitShortcut}/>
          {editing.original!==thread.body && <div role="status">This comment changed. <button type="button" className="fb-link" onClick={()=>{if(bubbles&&!active)select();setEdit({original:thread.body,body:thread.body})}}>Load latest comment</button></div>}
          <div className="fb-composer-actions"><button className="fb-link" type="button" onClick={()=>setEdit(null)}>Cancel</button>
            <button className="fb-primary" disabled={!editing.body.trim() || editing.original!==thread.body}>Save comment</button></div>
        </form> : thread.body && <p className="fb-body">{thread.body}</p>}
        <FeedbackGallery images={thread.images}/><UploadStatus upload={upload}/>
        {(!readOnly || thread.replies.length>0) && <div className="fb-actions">
          {!!thread.replies.length && <small>{thread.replies.length} {thread.replies.length===1?'reply':'replies'}</small>}
          {!readOnly && <div className="fb-tools">
            {writable && <button type="button" className="fb-icon" title="Reply" aria-label={'Reply to comment from '+thread.author} onClick={()=>{select();setReplying(true)}}><CornerDownRight size={15}/></button>}
            <button type="button" className="fb-icon" title={thread.resolved?'Reopen comment':'Resolve comment'} aria-label={thread.resolved?'Reopen comment':'Resolve comment'} onClick={resolve}>{thread.resolved?<RotateCcw size={14}/>:<Check size={16}/>}</button>
          </div>}
        </div>}
        {thread.replies.map(message=><PostedReply key={message.id} message={message} writable={writable} attach={attach}/>)}
        {writable && replying && <div hidden={!active}><DraftForm initial={answer} onChange={setAnswer} reply visible={active} label={'Reply to '+thread.author}
          onMinimize={bubbles?()=>close(true):undefined} onCancel={()=>{setReplying(false);setAnswer(emptyDraft)}} onPost={draft=>{if(!reply(draft))return false;setReplying(false);return true}}/></div>}
      </article>
    </div>
  </div>
}

export default function PageComments({doc,readOnly,me,single=false,expanded,mode=expanded?'threads':'bubbles',side='right',filter='Open',request,onOpen,onClose,onSelectThread}:FeedbackSidebarProps) {
  const [,redraw]=useReducer((n:number)=>n+1,0)
  useEffect(()=>{doc.on('update',redraw);return ()=>doc.off('update',redraw)},[doc])
  const open=mode!=='hidden'
  const threads=feedbackThreads(doc),composer=open && !readOnly && request?.kind==='compose'
  const selected=open && request?.kind==='thread'?request.id:null
  const selectedBlock=open && request?.kind==='block'?request.blockId:null
  const [displayName,setDisplayName]=useState('')
  const session=draftSession(doc,me?.email||'local')
  const anchor=composer?request.anchor:null, tail=anchor?.parts?.at(-1)||anchor
  const key=anchor ? [anchor.blockId,anchor.rangeStart?.join('.'),tail?.blockId,tail?.rangeEnd?.join('.')].join('/') : 'general'
  function setDraft(id:string,source:FeedbackAnchor|null,value:Draft,keepEmpty=false){
    const drafts=session.compose
    if(keepEmpty&&drafts.has(id))return
    if(value.body||value.images.length||keepEmpty)drafts.set(id,{anchor:source,value})
    else if(!drafts.delete(id))return
    redraw()
  }
  useEffect(()=>{
    const read=()=>{try{setDisplayName(localStorage.getItem('cutroom.feedbackName')||'')}catch{}}
    read();window.addEventListener('cutroom-writer',read);return()=>window.removeEventListener('cutroom-writer',read)
  },[])
  const author=process.env.KHP_AUTH?{name:parent.qStudio.actor,id:parent.qStudio.actorId,email:''}:me?.email?me:{name:displayName.trim()||me?.name||'Writer',email:''}
  const rail=useRef<HTMLElement>(null)
  const visible=threads.filter(t=>(filter==='All'||(filter==='Resolved')===t.resolved)&&(!single||selected===t.id||!!selectedBlock&&t.source.selection?.blockId===selectedBlock))
  const activeId=(selected&&visible.some(t=>t.id===selected)?selected:null) || (selectedBlock?visible.find(t=>t.source.selection?.blockId===selectedBlock)?.id:null) || null
  const [hover,setHover]=useState('')
  const leaveTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
  function enter(id:string){clearTimeout(leaveTimer.current);setHover(id)}
  function leave(id:string,card:HTMLElement){
    clearTimeout(leaveTimer.current)
    leaveTimer.current=setTimeout(()=>{
      if(!card.contains(document.activeElement))setHover(previous=>previous===id?'':previous)
    },220)
  }
  useEffect(()=>()=>clearTimeout(leaveTimer.current),[])
  const preview=!composer&&!activeId&&visible.some(t=>t.id===hover)?hover:''
  useEffect(()=>{onSelectThread?.(mode==='hidden'?null:activeId || preview || null)},[mode,activeId,preview,onSelectThread])
  function dismiss(){clearTimeout(leaveTimer.current);setHover('');onClose()}
  useEffect(()=>{
    if(mode!=='bubbles'||(!preview&&!activeId&&!composer))return
    const outside=(event:Event)=>{
      const el=event.target as Element|null
      if(!el?.closest || el.closest('.art-viewer,.art-binding-dialog,.art-binding-status') || rail.current?.contains(el))return
      clearTimeout(leaveTimer.current);setHover('')
      if(activeId||composer)onClose()
    }
    document.addEventListener('pointerdown',outside,true)
    document.addEventListener('click',outside,true)
    document.addEventListener('focusin',outside,true)
    return ()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('click',outside,true);document.removeEventListener('focusin',outside,true)}
  },[mode,activeId,composer,preview,onClose])
  const draftRows=readOnly?new Map<string,ComposeDraft>():new Map(session.compose)
  if(single)for(const id of draftRows.keys())if(!composer||id!==key)draftRows.delete(id)
  if(composer&&!draftRows.has(key))draftRows.set(key,{anchor,value:emptyDraft})
  const items:{id:string;place:FeedbackSelection|null}[]=visible.map(t=>({id:t.id,place:t.source.selection}))
  for(const [id,item] of draftRows){
    const source=item.anchor
    let place:FeedbackSelection|null=source
    if(source){
      const text=blocksOf(doc).toArray().find(b=>b.get('id')===source.blockId)?.get('text')
      if(text)place={blockId:source.blockId,...readSpan(doc,text,source.rangeStart,source.rangeEnd)}
    }
    items.push({id:composer&&key===id?'composer':'draft-'+id,place})
  }
  useLayoutEffect(()=>{
    const margin=rail.current,assembly=margin?.parentElement,paper=assembly?.querySelector<HTMLElement>('.sp-paper-host')
    if(!margin || !paper)return
    let frame=0,disposed=false
    const draw=()=>{if(!disposed)layoutFeedback(margin,side,items)}
    const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(draw)}
    draw()
    const resize=new ResizeObserver(schedule),mutations=new MutationObserver(schedule)
    resize.observe(paper);resize.observe(margin)
    margin.querySelectorAll<HTMLElement>('[data-note],.margin-popover').forEach(el=>resize.observe(el))
    mutations.observe(paper,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['style','data-element']})
    document.fonts?.ready.then(()=>{if(!disposed)schedule()})
    const canvas=margin.closest('.canvas')
    canvas?.addEventListener('scroll',schedule,{passive:true})
    return ()=>{disposed=true;cancelAnimationFrame(frame);resize.disconnect();mutations.disconnect();canvas?.removeEventListener('scroll',schedule)}
  })
  useLayoutEffect(()=>{
    if(!composer)return
    const el=rail.current?.querySelector<HTMLElement>('[data-note="composer"]')
    const canvas=el?.closest('.canvas')
    if(el && canvas){
      const rect=el.getBoundingClientRect(),area=canvas.getBoundingClientRect()
      if(rect.top<area.top+4 || rect.top>area.bottom-60)canvas.scrollTop+=rect.top-area.top-48
    }
  },[composer,request])
  const isEmpty=visible.length===0&&!draftRows.size
  useLayoutEffect(()=>{
    const assembly=rail.current?.parentElement
    return ()=>{
      assembly?.style.removeProperty('--feedback-content-height')
      assembly?.dispatchEvent(new CustomEvent('cutroom-feedback-layout',{bubbles:true,detail:{side,bands:[]}}))
    }
  },[mode,side,isEmpty,composer])
  if(mode==='hidden' || (mode==='bubbles' && isEmpty && !composer))return null
  function chooseName(value:string){setDisplayName(value);try{localStorage.setItem('cutroom.feedbackName',value);window.dispatchEvent(new Event('cutroom-writer'))}catch{}}
  return <ImageViewerScope.Provider value={{doc,readOnly}}><aside ref={rail} className="page-comments" data-mode={mode} data-side={side} aria-label="Page comments">
    {mode==='threads' && isEmpty && !composer && <p className="margin-empty">No {filter==='All'?'':filter.toLowerCase()+' '}comments.</p>}
    {visible.map(thread=><ThreadCard key={JSON.stringify([doc.guid,me?.email||'local',thread.id])} thread={thread} active={thread.id===activeId} preview={thread.id===preview} bubbles={mode==='bubbles'} readOnly={readOnly}
      select={()=>onOpen({kind:'thread',id:thread.id})} dismiss={dismiss} enter={()=>enter(thread.id)} leave={el=>leave(thread.id,el)} drafts={session.threads}
      editBody={!readOnly && ownFeedback(thread,author)?(before,body)=>editThreadBody(doc,thread.id,before,body,author):undefined}
      resolve={()=>{if(!readOnly)setThreadResolved(doc,thread.id,!thread.resolved)}}
      attach={(messageId,image)=>!readOnly && attachFeedbackImage(doc,thread.id,messageId,image,author)}
      reply={answer=>!readOnly && postReply(doc,thread.id,answer.body,author,answer.images)}/>)}
    {[...draftRows].map(([id,item])=>{
      const active=composer&&id===key
      return <div className="margin-note compose-note" data-note={active?'composer':'draft-'+id} data-active={active} key={JSON.stringify(['draft',doc.guid,me?.email||'local',id])}>
        {!active&&<button type="button" className="margin-pin fb-draft-pin" title="Resume comment draft" aria-label="Resume comment draft"
          onClick={()=>onOpen({kind:'compose',anchor:item.anchor})}><Pencil size={14}/></button>}
        <div hidden={!active}><DraftForm initial={item.value} visible={active} label="New comment"
          onChange={v=>setDraft(id,item.anchor,v)} onUploadStart={()=>setDraft(id,item.anchor,emptyDraft,true)}
          onMinimize={mode==='bubbles'?dismiss:undefined} onCancel={()=>{setDraft(id,item.anchor,emptyDraft);dismiss()}} onPost={value=>{
            if(readOnly)return false
            const thread=postThread(doc,item.anchor,value.body,author,value.images)
            if(!thread)return false
            onOpen({kind:'thread',id:thread});return true
          }}>
          {process.env.KHP_AUTH?<strong className="composer-name">{author.name}</strong>:me?.email?<strong className="composer-name">{me.name||me.email}</strong>:<label className="composer-identity"><span>Comment as</span><input aria-label="Feedback display name" placeholder="Writer" value={displayName} maxLength={80} onChange={e=>chooseName(e.target.value)}/></label>}
        </DraftForm></div>
      </div>
    })}
  </aside></ImageViewerScope.Provider>
}
