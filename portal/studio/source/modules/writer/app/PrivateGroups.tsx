'use client'
import {useEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore,type KeyboardEvent} from 'react'
import type * as Y from 'yjs'
import {ArrowLeft,AtSign,Check,ImagePlus,LockKeyhole,MessageCircle,Plus,Send,Settings2,X} from 'lucide-react'
import {api,APIError} from './sync'
import {threadProjectId} from './threadActors'
import type {Writer} from './revisions'
import {referenceThumbnail} from './referenceImage'
import {PrivatePropagator} from './PrivatePropagator'
import {PrivatePostTask} from './PrivateTaskControls'
import {PrivateArtworkShare} from './PrivateArtworkShare'
import type {PrivateChannel,PrivatePage,PrivatePerson,PrivatePost} from '../lib/private-groups'
import './privateGroups.css'

type Project={doc:Y.Doc;me:Writer}
type Group=Project&{groupId:string}
const changed='cutroom-private-messages-updated'
const update=()=>window.dispatchEvent(new Event(changed))
const problem=(error:unknown)=>error instanceof Error?error.message:'Please try again.'
const denied=(error:unknown)=>error instanceof APIError&&[401,403,404].includes(error.status)
export function canUsePrivateGroups(doc:Y.Doc,me:Writer){
 const id=threadProjectId(doc)
 return !!(id&&id!=='sample'&&!id.startsWith('device-')&&me.id.includes('@')&&!me.id.startsWith('local:'))
}
function request<T>({doc,me}:Project,action:string,fields:object={}){
 return api<T>(action,{id:threadProjectId(doc),expectedEmail:me.id.toLowerCase(),...fields})
}
function useDirectory(project:Project,enabled:boolean){
 const [people,setPeople]=useState<PrivatePerson[]>([]),[error,fail]=useState('')
 useEffect(()=>{
   let alive=true;setPeople([]);fail('')
   if(enabled)void request<{people:PrivatePerson[]}>(project,'privateDirectory').then(r=>{if(alive)setPeople(r.people)}).catch(e=>{if(alive)fail(problem(e))})
   return ()=>{alive=false}
 },[project.doc,project.me.id,enabled])
 return {people,error}
}
export function PrivateGroupCreate({doc,me,onDone,cancel}:Project&{onDone:(id:string)=>void;cancel:()=>void}){
 const {people,error:loadError}=useDirectory({doc,me},canUsePrivateGroups(doc,me))
 const [name,rename]=useState(''),[picked,select]=useState<string[]>([]),[busy,working]=useState(false),[error,fail]=useState('')
 const id=useRef(crypto.randomUUID())
 return <form className="channel-create private-create" onSubmit={async e=>{
   e.preventDefault();if(!name.trim()||busy)return
   working(true);fail('')
   try{await request({doc,me},'privateCreate',{groupId:id.current,name,members:picked});update();onDone(id.current)}
   catch(ex){fail(problem(ex))}finally{working(false)}
 }}>
   <input autoFocus required aria-label="Private group name" maxLength={64} value={name} onChange={e=>rename(e.target.value)} placeholder="Group name"/>
   <fieldset><legend>Members</legend>{people.filter(p=>p.email!==me.id).map(p=><label key={p.id}><input type="checkbox" checked={picked.includes(p.id)} onChange={e=>select(e.target.checked?[...picked,p.id]:picked.filter(id=>id!==p.id))}/><span>{p.name}</span></label>)}
   {!people.filter(p=>p.email!==me.id).length&&<small>{people.length?'You are the only project member.':'Loading project members…'}</small>}</fieldset>
   {(error||loadError)&&<small role="alert">{error||loadError}</small>}
   <div className="channel-create-actions"><button disabled={busy||!name.trim()||!people.length}>Create</button><button type="button" onClick={cancel}>Cancel</button></div>
 </form>
}
type ChannelData={groups:PrivateChannel[];error:string}
const emptyChannels:ChannelData={groups:[],error:''}
function channelStore(project:Project){
 let data=emptyChannels,sequence=0,timer=0
 const listeners=new Set<()=>void>()
 const read=()=>data
 async function load(){
   const n=++sequence
   try{const response=await request<{groups:PrivateChannel[]}>(project,'privateGroups')
     if(n!==sequence||!listeners.size)return
     if(!data.error&&JSON.stringify(response.groups)===JSON.stringify(data.groups))return
     data={groups:response.groups,error:''}
   }catch(error){if(n!==sequence||!listeners.size)return;data={groups:denied(error)?[]:data.groups,error:problem(error)}}
   listeners.forEach(listener=>listener())
 }
 function subscribe(listener:()=>void){
   listeners.add(listener)
   if(listeners.size===1){void load();timer=window.setInterval(load,7500);window.addEventListener(changed,load);window.addEventListener('focus',load)}
   return ()=>{listeners.delete(listener);if(!listeners.size){sequence++;data=emptyChannels;window.clearInterval(timer);window.removeEventListener(changed,load);window.removeEventListener('focus',load)}}
 }
 return {read,subscribe}
}
const channelStores=new WeakMap<Y.Doc,Map<string,ReturnType<typeof channelStore>>>()
const inactiveStore={read:()=>emptyChannels,subscribe:()=>()=>{}}
export function usePrivateChannels(doc:Y.Doc,me:Writer){
 const available=canUsePrivateGroups(doc,me),key=threadProjectId(doc)+'/'+me.id
 const store=useMemo(()=>{
   if(!available)return inactiveStore
   let scopes=channelStores.get(doc);if(!scopes){scopes=new Map();channelStores.set(doc,scopes)}
   let current=scopes.get(key);if(!current){current=channelStore({doc,me});scopes.set(key,current)}
   return current
 },[doc,key,available])
 return useSyncExternalStore(store.subscribe,store.read,inactiveStore.read)
}
export function PrivateGroupChannels({doc,me,selected,choose,hideCreate=false,readOnly}:Project&{selected:string;choose:(id:string)=>void;hideCreate?:boolean;readOnly:boolean}){
 const {groups,error}=usePrivateChannels(doc,me),[adding,show]=useState(false)
 if(!canUsePrivateGroups(doc,me)||hideCreate&&!groups.length&&!error)return null
 return <><div className="channel-group-heading"><strong>Private groups</strong>{!hideCreate&&!readOnly&&<button type="button" title="Create private group" aria-label="Create private group" onClick={()=>show(!adding)}><Plus size={14}/></button>}</div>
   {adding&&!readOnly&&<PrivateGroupCreate doc={doc} me={me} onDone={id=>{show(false);choose(id)}} cancel={()=>show(false)}/>}
   {groups.map(g=><button key={g.id} type="button" aria-pressed={selected===g.id} onClick={()=>choose(g.id)}><LockKeyhole size={14}/><span>{g.name}</span>{g.attention>0&&<small className="msg-unread-count" aria-label={g.attention+' replies or mentions'}>{g.attention}</small>}</button>)}
   {error&&<small role="status">{error}</small>}</>
}
function GroupSettings({group,page,canEdit,close,refresh}:{group:Group;page:PrivatePage;canEdit:boolean;close:()=>void;refresh:()=>void}){
 const {people,error:directoryError}=useDirectory(group,canEdit),[name,rename]=useState(page.name),[busy,setBusy]=useState(''),[error,fail]=useState('')
 const current=new Set(page.members.map(p=>p.id))
 async function mutate(action:string,fields:object){
   if(busy)return;setBusy(action);fail('')
   try{await request(group,action,{groupId:group.groupId,...fields});refresh();update()}
   catch(e){fail(problem(e))}finally{setBusy('')}
 }
 return <section className="private-settings" aria-label="Private group settings"><header><strong>Group settings</strong><button type="button" aria-label="Close settings" onClick={close}><X size={15}/></button></header>
   {canEdit&&<form onSubmit={e=>{e.preventDefault();void mutate('privateRename',{name})}}><input aria-label="Group name" maxLength={64} value={name} onChange={e=>rename(e.target.value)}/><button disabled={!!busy||!name.trim()||name===page.name}>Rename</button></form>}
   <fieldset><legend>Members</legend>{(canEdit&&people.length?people:page.members).map(p=><label key={p.id}>
     {canEdit&&<input type="checkbox" aria-label={p.name} disabled={!!busy||p.id===page.self} checked={current.has(p.id)} onChange={e=>void mutate('privateMember',{person:p.id,add:e.target.checked})}/>}
     <span>{p.name}</span>{p.id===page.self&&<small>You</small>}</label>)}</fieldset>{(error||directoryError)&&<small role="alert">{error||directoryError}</small>}
 </section>
}
type ImageDraft={src:string;name:string}
function PrivateComposer({group,parentId,members,sent}:{group:Group;parentId:string;members:PrivatePerson[];sent:()=>void}){
 const [text,write]=useState(''),[photo,setPhoto]=useState<ImageDraft|null>(null),[error,fail]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(false)
 const [caret,place]=useState(0),[highlight,move]=useState(0),[dismissed,dismiss]=useState(false)
 const input=useRef<HTMLTextAreaElement>(null),nonce=useRef(''),upload=useRef(0),lock=useRef(false)
 const token=!dismissed?text.slice(0,caret).match(/(?:^|\s)@([^\s@]*)$/):null
 const choices=token?members.filter(p=>(p.name+' '+p.email).toLowerCase().includes(token[1].toLowerCase())).slice(0,8):[]
 function pick(p:PrivatePerson){
   if(!token)return
   const start=caret-token[1].length-1,mention='@'+(p.email||p.name)+' '
   write(text.slice(0,start)+mention+text.slice(caret));nonce.current='';place(start+mention.length);dismiss(true);move(0)
   requestAnimationFrame(()=>{input.current?.focus();input.current?.setSelectionRange(start+mention.length,start+mention.length)})
 }
 async function attach(file?:File){
   if(!file||lock.current)return
   const n=++upload.current;setLoading(true);fail('')
   try{const src=await referenceThumbnail(file);if(upload.current===n){setPhoto({src,name:file.name.slice(0,200)||'Image'});nonce.current=''}}
   catch{if(upload.current===n)fail('Choose a readable PNG, JPEG or WebP image.')}
   finally{if(upload.current===n)setLoading(false)}
 }
 async function send(){
   if(lock.current||loading||!text.trim()&&!photo)return
   lock.current=true;setBusy(true);fail('')
   const postId=nonce.current||crypto.randomUUID();nonce.current=postId
   try{await request(group,'privatePost',{groupId:group.groupId,postId,parentId,text,photo:photo?.src,photoName:photo?.name})
     nonce.current='';write('');setPhoto(null);place(0);dismiss(false);sent();update();input.current?.focus()
   }catch(e){fail(problem(e))}finally{lock.current=false;setBusy(false)}
 }
 function keys(e:KeyboardEvent<HTMLTextAreaElement>){
   if(e.nativeEvent.isComposing)return
   if(choices.length){
     if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();move((highlight+(e.key==='ArrowDown'?1:-1)+choices.length)%choices.length);return}
     if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();pick(choices[highlight]||choices[0]);return}
     if(e.key==='Escape'){e.preventDefault();dismiss(true);return}
   }
   if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void send()}
 }
 return <form className="private-composer" onSubmit={e=>{e.preventDefault();void send()}}
   onDragOver={e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()}} onDrop={e=>{if(!e.dataTransfer.files.length)return;e.preventDefault();void attach(e.dataTransfer.files[0])}}>
   {choices.length>0&&<div className="private-mentions" role="listbox" aria-label="Mention a group member">{choices.map((p,i)=><button type="button" role="option" aria-selected={i===highlight} key={p.id} onMouseDown={e=>e.preventDefault()} onClick={()=>pick(p)}>{p.name}{p.email&&p.email!==p.name&&<small>{p.email}</small>}</button>)}</div>}
   <textarea ref={input} aria-label={parentId?'Private reply':'Private message'} placeholder={parentId?'Reply to thread…':'Message this group…'} rows={2} maxLength={12000} value={text} disabled={busy} onSelect={e=>place(e.currentTarget.selectionStart)}
     onChange={e=>{write(e.target.value);nonce.current='';place(e.target.selectionStart);move(0);dismiss(false)}} onKeyDown={keys}
     onPaste={e=>{const f=Array.from(e.clipboardData.files)[0];if(f){e.preventDefault();void attach(f)}}}/>
   {photo&&<div className="private-draft-photo"><img src={photo.src} alt={photo.name}/><button type="button" aria-label="Remove attachment" disabled={busy} onClick={()=>{setPhoto(null);nonce.current=''}}><X size={14}/></button></div>}
   <footer><label title="Attach an image"><ImagePlus size={17}/><input type="file" aria-label="Attach private image" disabled={busy||loading} accept="image/png,image/webp,image/jpeg" onChange={e=>{const file=e.target.files?.[0];e.target.value='';void attach(file)}}/></label>
   <button type="button" aria-label="Mention a group member" disabled={busy} onClick={()=>{const pos=input.current?.selectionStart??text.length,prefix=text.slice(0,pos),insert=(prefix&&!/\s$/.test(prefix)?' ':'')+'@';write(prefix+insert+text.slice(pos));nonce.current='';place(pos+insert.length);move(0);dismiss(false);requestAnimationFrame(()=>{input.current?.focus();input.current?.setSelectionRange(pos+insert.length,pos+insert.length)})}}><AtSign size={15}/></button>
   <button type="submit" aria-label={parentId?'Send private reply':'Send private message'} disabled={busy||loading||!text.trim()&&!photo}><Send size={15}/></button></footer>
   {(error||loading)&&<small role="status">{error||'Preparing image…'}</small>}
 </form>
}
function PrivatePhoto({group,post,canEdit}:{group:Group;post:PrivatePost;canEdit:boolean}){
 const [src,setSrc]=useState(''),[expanded,expand]=useState(false),[error,fail]=useState(''),[retry,again]=useState(0)
 const picture=useRef<HTMLDivElement>(null)
 useEffect(()=>{
   let alive=true,started=false
   async function load(){
     if(started)return;started=true
     try{const r=await request<{src:string}>(group,'privatePhoto',{groupId:group.groupId,postId:post.id});if(alive){setSrc(r.src);fail('')}}
     catch(e){if(alive){setSrc('');fail(problem(e))}}
   }
   const observer=typeof IntersectionObserver!=='undefined'?new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){observer?.disconnect();void load()}},{rootMargin:'240px'}):null
   if(observer&&picture.current)observer.observe(picture.current);else void load()
   return ()=>{alive=false;observer?.disconnect()}
 },[group.doc,group.me.id,group.groupId,post.id,retry])
 return <div className="private-photo" ref={picture}>{src?<><button type="button" aria-label={'View '+post.photoName} onClick={()=>expand(true)}><img src={src} alt={post.photoName}/></button>
   {expanded&&<div className="private-photo-view" role="dialog" aria-modal="true" aria-label={post.photoName} onClick={()=>expand(false)} onKeyDown={e=>{if(e.key==='Escape')expand(false)}}><button autoFocus type="button" aria-label="Close image" onClick={()=>expand(false)}><X size={18}/></button><img src={src} alt={post.photoName}/></div>}
   {canEdit&&<PrivateArtworkShare doc={group.doc} src={src} filename={post.photoName}/>}</>:error?<button type="button" onClick={()=>again(n=>n+1)}>{error} Retry</button>:<small>Loading image…</small>}</div>
}
function Posted({group,post,self,reply,canEdit,members,onUpdate}:{group:Group;post:PrivatePost;members:PrivatePerson[];onUpdate:()=>void;self:string;reply?:()=>void;canEdit:boolean}){
 return <article className="private-post" data-mine={post.authorKey===self||undefined}><header><strong>{post.author}</strong><time dateTime={new Date(post.created).toISOString()}>{new Date(post.created).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</time></header>
 {post.body&&<p>{post.body}</p>}{post.photoName&&<PrivatePhoto group={group} post={post} canEdit={canEdit}/>}
 <PrivatePostTask group={group} post={post} members={members} canEdit={canEdit} onUpdate={onUpdate}/>
 {reply&&<button type="button" className="private-open-thread" onClick={reply}><MessageCircle size={13}/>{post.replies?post.replies+(post.replies===1?' reply':' replies'):'Thread'}</button>}</article>
}

type PrivatePanelProps=Group&{readOnly:boolean;initialParent?:string;onDock?:(id:string)=>void}
export function PrivateGroupPanel(props:PrivatePanelProps){
 return <OpenPrivateGroup key={threadProjectId(props.doc)+'/'+props.me.id+'/'+props.groupId+'/'+(props.initialParent||'')} {...props}/>
}
function OpenPrivateGroup({doc,me,groupId,readOnly,initialParent,onDock}:PrivatePanelProps){
 const group={doc,me,groupId}
 const [parent,thread]=useState(initialParent||''),[page,receive]=useState<PrivatePage|null>(null),[settings,manage]=useState(false),[error,fail]=useState(''),[revision,reload]=useState(0),[moreBusy,loadingMore]=useState(false)
 const view=useRef(''),threads=useRef<HTMLDivElement>(null),alive=useRef(true)
 const follow=useRef(true),oldHeight=useRef<number|null>(null)
 const newest=page?.posts.at(-1)?.seq,oldest=page?.posts[0]?.seq
 useLayoutEffect(()=>{
   const host=threads.current;if(!host)return
   if(oldHeight.current!==null){host.scrollTop+=host.scrollHeight-oldHeight.current;oldHeight.current=null}
   else if(follow.current)host.scrollTop=host.scrollHeight
 },[newest,oldest,parent])
 const refresh=()=>reload(n=>n+1)
 const canEdit=!!page?.canEdit&&!readOnly
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
 useEffect(()=>{
   if(!canUsePrivateGroups(doc,me))return
   let current=true,version=0
   if(view.current!==parent){view.current=parent;receive(null);loadingMore(false);fail('')}
   async function load(){
     const n=++version
     try{const next=await request<PrivatePage>(group,'privateOpen',{groupId,parentId:parent})
       if(!current||version!==n)return
       receive(previous=>{
         if(!previous||!previous.posts.length||!next.posts.length||next.posts[0].seq<=previous.posts[0].seq)return next
         if(next.more&&!previous.posts.some(p=>p.seq===next.posts[0].seq))return next
         const merged=new Map(previous.posts.map(p=>[p.id,p]));next.posts.forEach(p=>merged.set(p.id,p))
         return {...next,posts:[...merged.values()].sort((a,b)=>a.seq-b.seq),more:previous.more}
       });fail('')
     }catch(e){if(current&&version===n){fail(problem(e));if(denied(e)){receive(null);manage(false)}}}
   }
   void load();const tick=window.setInterval(load,4500);window.addEventListener('focus',load)
   return ()=>{current=false;clearInterval(tick);window.removeEventListener('focus',load)}
 },[doc,me.id,groupId,parent,revision])
 async function earlier(){
   if(!page?.posts.length||moreBusy)return
   loadingMore(true)
   try{const older=await request<PrivatePage>(group,'privateOpen',{groupId,parentId:parent,before:page.posts[0].seq})
     if(alive.current&&view.current===parent){
       oldHeight.current=threads.current?.scrollHeight??null
       receive(p=>{if(!p)return p;const rows=new Map([...older.posts,...p.posts].map(row=>[row.id,row]));return {...p,posts:[...rows.values()].sort((a,b)=>a.seq-b.seq),more:older.more}})
     }
   }catch(e){if(alive.current&&view.current===parent){fail(problem(e));if(denied(e))receive(null)}}finally{if(alive.current&&view.current===parent)loadingMore(false)}
 }
 async function markRead(){
   if(!page)return
   try{await request(group,'privateRead',{groupId,through:page.lastSeq});refresh();update()}catch(e){fail(problem(e))}
 }
 function openThread(id:string){if(id===parent)return;follow.current=true;oldHeight.current=null;view.current='';thread(id);receive(null);manage(false)}
 return <section className="private-group" aria-label="Private group"><header className="private-head">
   {parent&&!initialParent&&<button type="button" onClick={()=>openThread('')} aria-label="Back to group"><ArrowLeft size={17}/></button>}
   <LockKeyhole size={15}/><h3>{page?.name||'Private group'}{parent&&<small>Thread</small>}</h3>
   {parent&&onDock&&<button type="button" onClick={()=>onDock(parent)}>Open thread in side panel</button>}{page&&<button type="button" aria-label="Group settings" title="Group settings" aria-expanded={settings} onClick={()=>manage(!settings)}><Settings2 size={16}/></button>}
 </header>
 {error&&<p role="status">{error} <button type="button" onClick={refresh}>Retry</button></p>}
 {!error&&!page&&<p>Loading messages…</p>}
 {page&&<>{settings&&<GroupSettings group={group} page={page} canEdit={canEdit} refresh={refresh} close={()=>manage(false)}/>}
   {page.alerts.length>0&&<details className="private-alerts"><summary>{page.alerts.length} {page.alerts.length===1?'reply or mention':'replies and mentions'}</summary>
     {page.alerts.map(a=><button key={a.id} type="button" onClick={()=>openThread(a.rootId)}>{a.author} · Open thread</button>)}<button type="button" onClick={()=>void markRead()}><Check size={13}/>Mark read</button></details>}
   {!parent&&<PrivatePropagator doc={doc} me={me} groupId={groupId} rules={page.rules} readOnly={!canEdit} onChange={refresh}/>}
   <div ref={threads} className="private-feed" onScroll={e=>{const host=e.currentTarget;follow.current=host.scrollHeight-host.clientHeight-host.scrollTop<48}} onLoadCapture={()=>{if(follow.current&&threads.current)threads.current.scrollTop=threads.current.scrollHeight}}>{page.parent&&<Posted group={group} post={page.parent} self={page.self} members={page.members} onUpdate={refresh} canEdit={canEdit}/>}
     {page.more&&<button className="private-earlier" disabled={moreBusy} onClick={()=>void earlier()}>Earlier messages</button>}
     {page.posts.map(p=><Posted key={p.id} group={group} post={p} self={page.self} members={page.members} onUpdate={refresh} canEdit={canEdit} reply={parent?undefined:()=>openThread(p.id)}/>)}
     {!page.posts.length&&!parent&&<p>No messages yet.</p>}</div>
   {canEdit&&<PrivateComposer key={parent} group={group} parentId={parent} members={page.members} sent={()=>{follow.current=true;refresh()}}/>}
 </>}</section>
}
