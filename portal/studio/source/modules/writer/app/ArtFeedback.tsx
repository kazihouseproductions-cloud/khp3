'use client'
import {RecentMessages} from './RecentMessages'
import {createContext,useContext,useEffect,useState} from 'react'
import type * as Y from 'yjs'
import {Check,CheckCheck,Pencil,Reply,X} from 'lucide-react'
import {artNotes,imageNotes,artReplies,resolvedArt,postArtNote,postArtReply,resolveArtNote,type ArtNote} from './artFeedbackData'
export {artNotes,imageNotes,type ArtNote,type ArtReply} from './artFeedbackData'
import {editorOrigin} from './model'
import {writableDiscussion} from './threadActors'
import {WriterContext} from './RevisionSwitch'
import type {ImageRef} from './visualAssets'
import {FeedbackGallery} from './FeedbackImages'
import {imageMessageThread} from './threadBoardData'
import {Conversation} from './ItemDiscussion'
import type {FeedbackImage} from './feedback'

export const ImageViewerScope=createContext<{doc:Y.Doc|null;readOnly:boolean;scene?:string}>({doc:null,readOnly:true})

// An unsent reply belongs to this writer and thread, including when its hover panel closes.
const replyDrafts=new WeakMap<Y.Doc,Map<string,string>>()
export function ArtByline({name,time}:{name:string;time:string}){
  const date=new Date(time)
  return <div className="art-byline"><strong>{name}</strong><time dateTime={time} title={date.toLocaleString()}>{date.toLocaleString(undefined,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</time></div>
}
type Props={doc:Y.Doc;note:ArtNote;author:string;readOnly:boolean;onClose:()=>void;onEdit?:(note:ArtNote)=>void}
export function ImageConversation({doc,note,author,readOnly,onClose,onEdit}:Props){
  const writer=useContext(WriterContext),[replying,setReplying]=useState(false),[body,setBody]=useState('')
  const resolved=resolvedArt(doc),closed=resolved.get(note.id)
  const replies=artReplies(doc)
  const messages=[...replies].filter(([,row])=>row.thread===note.id).sort(([,a],[,b])=>a.time.localeCompare(b.time))
  const files=new Map<string,FeedbackImage[]>()
  for(const image of doc.getMap<FeedbackImage>('feedbackAttachments').values()){
    const group=files.get(image.messageId)||[];group.push(image);files.set(image.messageId,group)
  }
  const owns=note.writer?note.writer===writer.id:note.author===author
  const key=JSON.stringify([writer.id,note.id])
  function remember(value:string){
    let drafts=replyDrafts.get(doc)
    if(!drafts){drafts=new Map();replyDrafts.set(doc,drafts)}
    if(value)drafts.set(key,value);else drafts.delete(key)
    setBody(value)
  }
  return <div role="group" aria-label="Image feedback" className="art-thread">
    <div className="art-message-head">
      {!readOnly&&<button type="button" aria-label={closed?'Reopen image comment':'Resolve image comment'} title={closed?'Reopen':'Resolve'}
        onClick={()=>{resolveArtNote(doc,note.id,!closed);setReplying(false)}}>{closed?<CheckCheck size={15}/>:<Check size={15}/>}</button>}
      <button type="button" aria-label="Close image feedback" onClick={onClose}><X size={14}/></button></div>
    <RecentMessages key={note.id} label="Artwork comment history"><div><ArtByline name={note.author} time={note.time}/><p>{note.body}</p><FeedbackGallery images={files.get(note.id)||[]}/></div>
    {messages.map(([id,message])=><div key={id} className="art-reply"><ArtByline name={message.author} time={message.time}/><p>{message.body}</p><FeedbackGallery images={files.get(id)||[]}/></div>)}
    </RecentMessages><div className="art-thread-actions">{closed?<small>Resolved</small>:!readOnly&&!replying&&<button type="button" aria-label="Reply to image comment" onClick={()=>{setReplying(true);setBody(replyDrafts.get(doc)?.get(key)||'')}}><Reply size={14}/>Reply</button>}
      {!readOnly&&owns&&onEdit&&<button type="button" aria-label="Edit image comment" onClick={()=>onEdit(note)}><Pencil size={12}/></button>}</div>
    {replying&&!closed&&!readOnly&&<form className="art-compose" onSubmit={e=>{
      e.preventDefault();e.stopPropagation()
      const text=body.trim()
      if(!postArtReply(doc,note.id,text,{...writer,name:author}))return
      setReplying(false);remember('')
    }}><textarea autoFocus aria-label="Image comment reply" value={body} onChange={e=>remember(e.target.value)} rows={2}/>
      <div><button type="button" onClick={()=>{remember('');setReplying(false)}}>Cancel</button><button className="art-submit" disabled={!body.trim()}>Reply</button></div></form>}
  </div>
}

export function ImageFeedback({doc,image,scene,readOnly,mode,setMode}:{doc:Y.Doc;image:ImageRef;scene:string;readOnly:boolean;mode:'new'|'list'|'';setMode:(v:'new'|'list'|'')=>void}){
  const writer=useContext(WriterContext),notes=imageNotes(doc,image.id)
  const [thread,openThread]=useState(''),[draft,setDraft]=useState(''),[editing,setEditing]=useState('')
  const note=notes.find(n=>n.id===thread),origin=imageMessageThread(doc,image.id)
  function save(){
    const body=draft.trim()
    if(readOnly||!body||!writableDiscussion(doc,writer))return
    const shared=artNotes(doc)
    const old=editing?shared.get(editing):undefined
    if(editing&&!old)return
    const id=old?.id||postArtNote(doc,image.id,scene,body,writer)
    if(!id)return
    if(old)doc.transact(()=>shared.set(id,{...old,body}),editorOrigin)
    setDraft('');setEditing('');openThread(id);setMode('list')
  }
  useEffect(()=>{if(mode==='new'){setDraft('');setEditing('')}},[mode])
  if(!mode)return null
  if(origin&&(mode==='new'||thread==='@message'||!notes.length))return <div className="image-message-origin">
    {notes.length>0&&<button type="button" onClick={()=>{openThread('');setMode('list')}}>Image comments</button>}
    <Conversation key={origin.id} doc={doc} thread={origin} me={writer} readOnly={readOnly}/>
  </div>
  if(mode==='new'&&!readOnly||!!editing&&!readOnly)return <form className="art-compose asset-image-compose" onSubmit={e=>{e.preventDefault();e.stopPropagation();save()}}>
    <span>{writer.name}</span><textarea rows={2} autoFocus aria-label="Image comment" placeholder="Write a comment…" value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setEditing('');setMode('')}
      if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();save()}
    }}/><div><button type="button" onClick={()=>{setEditing('');setMode('')}}>Cancel</button><button className="art-submit" disabled={!draft.trim()}>{editing?'Save':'Post'}</button></div>
  </form>
  if(note)return <ImageConversation key={note.id} doc={doc} note={note} author={writer.name} readOnly={readOnly} onClose={()=>{openThread('');if(notes.length<2)setMode('')}}
    onEdit={()=>{setEditing(note.id);setDraft(note.body)}}/>
  return <div className="art-feedback-list" role="group" aria-label="Image comments"><RecentMessages label="Image comment history">{origin&&<button type="button" onClick={()=>openThread('@message')}>{origin.root.author} · {origin.root.body||'Shared image'}</button>}{notes.map(n=><button type="button" key={n.id} onClick={()=>openThread(n.id)}>{n.author} · {n.body}</button>)}</RecentMessages></div>
}
