'use client'
import {useState} from 'react'
import type * as Y from 'yjs'
import {activeDepartments,departmentName} from './departments'
import {visualInventory} from './visualAssets'
import {boardActivity,boardThread,discussionImage} from './threadBoardData'
import {linkedMessageRefs} from './itemHashtags'
import {messageAssetId,messageAssetKey} from './messageReferenceData'
import {messagePhotoRefs} from './messageArtwork'
import {useBoardChanges} from './ItemDiscussion'
import {threadProjectId} from './threadActors'
import {api} from './sync'
import type {Writer} from './revisions'

type Rule={department:string;assetKey:string;uploads:boolean;feedback:boolean}
export function PrivatePropagator({doc,groupId,me,rules,readOnly,onChange}:{doc:Y.Doc;groupId:string;me:Writer;rules:Rule|null;readOnly:boolean;onChange:()=>void}){
  useBoardChanges(doc)
  const departments=activeDepartments(doc),items=visualInventory(doc).items
  const [edit,setEdit]=useState(false),[draft,change]=useState<Rule>({department:'Props',assetKey:'',uploads:true,feedback:false})
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  const [limit,setLimit]=useState(8)
  const updates=rules?boardActivity(doc,me).filter(event=>{
    if(event.taskId)return false
    const feedback=event.kind==='post'||event.kind==='reply'
    if(!(rules.feedback&&feedback||rules.uploads&&(!feedback||event.artworkAttached)))return false
    const thread=event.threadId&&boardThread(doc,event.threadId)
    const msg=thread&&[thread.root,...thread.replies].find(row=>row.id===event.messageId)
    const keys=new Set<string>()
    if(event.assetKey)keys.add(event.assetKey)
    if(thread&&thread.assetKey)keys.add(thread.assetKey)
    const ids=new Set([event.imageId,...(msg?msg.images.map(pic=>pic.sourceImageId||pic.id):[])].filter((id):id is string=>!!id))
    for(const id of ids)for(const ref of messagePhotoRefs(doc,id))if(ref.kind==='asset')keys.add(messageAssetKey(doc,ref.id))
    if(msg)for(const ref of linkedMessageRefs(doc,msg.id,msg.body))if(ref.kind==='asset')keys.add(messageAssetKey(doc,ref.id))
    return [...keys].some(key=>items.get(key)?.category===rules.department&&(!rules.assetKey||key===messageAssetKey(doc,rules.assetKey)))
  }).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)):[]
  async function save(rule:Rule|null){
    setError('');setBusy(true)
    try{await api('privateRule',{id:threadProjectId(doc),expectedEmail:me.id.toLowerCase(),groupId,rules:rule});onChange();setEdit(false)}
    catch(e){setError(e instanceof Error?e.message:'Could not update the rule.')}
    finally{setBusy(false)}
  }
  return <section className="private-propagator">
    {!readOnly&&<button type="button" aria-expanded={edit} onClick={()=>{change(rules||{department:departments[0]||'Props',assetKey:'',uploads:true,feedback:false});setEdit(!edit)}}>Propagator</button>}
    {edit&&<form onSubmit={e=>{e.preventDefault();void save(draft)}}>
      <label>Department<select value={draft.department} onChange={e=>change({...draft,department:e.target.value,assetKey:''})}>{departments.map(id=><option key={id} value={id}>{departmentName(doc,id)}</option>)}</select></label>
      <label>Production item<select value={draft.assetKey} onChange={e=>change({...draft,assetKey:e.target.value})}><option value="">All items</option>{[...items.values()].filter(item=>item.category===draft.department).map(item=><option key={item.key} value={messageAssetId(doc,item.key)}>{item.name}</option>)}</select></label>
      <label><input type="checkbox" checked={draft.uploads} onChange={e=>change({...draft,uploads:e.target.checked})}/>Artwork</label>
      <label><input type="checkbox" checked={draft.feedback} onChange={e=>change({...draft,feedback:e.target.checked})}/>Feedback</label>
      <button disabled={busy||!draft.uploads&&!draft.feedback}>Apply</button>{rules&&<button type="button" disabled={busy} onClick={()=>void save(null)}>Remove rule</button>}
    </form>}
    {error&&<small role="alert">{error}</small>}
    {rules&&<details open><summary>Project updates · {updates.length}</summary>{updates.slice(0,limit).map(event=>{
      const image=event.imageId&&discussionImage(doc,event.imageId)
      return <article key={event.id}><strong>{event.author}</strong> <span>{event.assetKey&&items.get(event.assetKey)?.name}</span><p>{event.body||'Updated artwork'}</p>{image&&<img loading="lazy" src={image.src} alt={image.title||'Project artwork'}/>}</article>
    })}{updates.length>limit&&<button type="button" onClick={()=>setLimit(limit+12)}>Show more</button>}</details>}
  </section>
}
