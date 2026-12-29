'use client'
import {RecentMessages} from './RecentMessages'
import {FramedPhoto} from './PhotoPresentation'
import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react'
import type * as Y from 'yjs'
import {Bell,AtSign,ListTodo,CheckCheck,Inbox,Settings2,ChevronLeft,PanelLeftOpen,PanelRightOpen,Minimize2,Maximize2,X,Hash,Image as Picture,MessageSquare,MessagesSquare,Reply,Search,Upload} from 'lucide-react'
import {boardActivity,boardThread,discussionImage,markBoardRead,postBoardThread,replyToBoardThread,threadsForScope,type BoardActivity} from './threadBoardData'
import {Conversation,Composer,Message,MessageTaskMarker,MessageNavigation,MessageTime,ScopeMessages,useBoardChanges} from './ItemDiscussion'
import {MessageTasks} from './MessageTasks'
import {GroupEditor,MessageChannels,type MessageLane} from './MessageChannels'
import {groupLabel,hashtags,joinGroup,joinedAt} from './messageGroups'
import {MessageImageLinks,SavedPictures,SavePicture} from './MessageReferences'
import {PrivateTaskList} from './PrivateTaskControls'
import {PrivateGroupPanel,usePrivateChannels} from './PrivateGroups'
import {ImageViewer} from './ImageViewer'
import type {Writer} from './revisions'
import {changeStage,stagesFor,visualInventory} from './visualAssets'
import {attachFiles,imageAccept} from './VisualDetails'
import {boardImageOwner,nextBoardSlot,placeCard,placements} from './projectBoard'
import {departmentRemoved} from './catalog'
import {departmentName} from './departments'
import {writableDiscussion} from './threadActors'
import {presentationName} from './assetNames'
import {screenplayLayout} from './sceneLayout'
import './threads.css'

type Filter='All activity'|'Artwork'|'Messages'|'Replies'
const filters:Filter[]=['All activity','Artwork','Messages','Replies']
function UploadArtwork({doc,initial,onAdded}:{doc:Y.Doc;initial?:string;onAdded:()=>void}){
  const [owner,setOwner]=useState(initial||boardImageOwner),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
  const current=useRef(false),[searching,showSearch]=useState(false),[query,setQuery]=useState('')
  useLayoutEffect(()=>{current.current=true;return ()=>{current.current=false}},[doc])
  const items=[...visualInventory(doc).items.values()].filter(v=>v.category!=='Scene'&&!departmentRemoved(doc,v.category)).sort((a,b)=>a.category.localeCompare(b.category)||a.name.localeCompare(b.name))
  const target=items.some(v=>v.key===owner)?owner:boardImageOwner
  async function upload(files:File[]){
    if(!files.length||busy)return
    setBusy(true);setNotice('')
    try{
      const result=await attachFiles(doc,()=>{
        if(!current.current||!writableDiscussion(doc))throw Error('Upload stopped.')
        if(target!==boardImageOwner&&!visualInventory(doc).items.has(target))throw Error('This item has been removed.')
        return target
      },files,(id,key)=>{
        if(key===boardImageOwner)placeCard(doc,nextBoardSlot(placements(doc).filter(card=>!card.folder)),{key,imageId:id})
      })
      if(!current.current)return
      if(result.count)onAdded()
      setNotice([result.count?result.count+' uploaded':'',result.failed.length?'Could not load '+result.failed.join(', '):''].filter(Boolean).join('. '))
    }catch(err){if(current.current)setNotice(err instanceof Error?err.message:'Could not upload artwork.')}
    finally{if(current.current)setBusy(false)}
  }
  const chosen=items.find(v=>v.key===target)
  const matches=items.filter(v=>(v.name+' '+departmentName(doc,v.category)).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).slice(0,30)
  return <div className="thread-upload"><div className="upload-destination">
    <button type="button" aria-label="Choose artwork destination" aria-expanded={searching} disabled={busy} onClick={()=>{showSearch(!searching);setQuery('')}}><Search size={14}/>{chosen?presentationName(chosen.name):'Project moodboard'}</button>
    {searching&&<div className="upload-item-search" role="group" aria-label="Artwork destination"><input autoFocus aria-label="Search production items" placeholder="Search props, cast, locations…" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Escape')showSearch(false);if(e.key==='Enter'&&matches[0]){e.preventDefault();setOwner(matches[0].key);showSearch(false)}}}/>
      {!query&&<button type="button" onClick={()=>{setOwner(boardImageOwner);showSearch(false)}}>Project moodboard</button>}
      {matches.map(v=><button type="button" key={v.key} onClick={()=>{setOwner(v.key);showSearch(false)}}>{presentationName(v.name)}<small>{departmentName(doc,v.category)}</small></button>)}
      {!!query&&!matches.length&&<small>No matching items</small>}
    </div>}</div><label>Choose images<input aria-label="Choose images to upload" type="file" accept={imageAccept} multiple disabled={busy} onChange={e=>{const files=Array.from(e.currentTarget.files||[]);e.currentTarget.value='';void upload(files)}}/></label>
  <span role="status">{busy?'Uploading…':notice}</span></div>
}
function eventName(doc:Y.Doc,event:BoardActivity){
  const thread=event.threadId?boardThread(doc,event.threadId):undefined,group=thread?.groupId
  const photo=event.imageId&&discussionImage(doc,event.imageId)
  const itemKey=event.assetKey||(photo&&photo.owner)
  const item=itemKey&&visualInventory(doc).items.get(itemKey)
  if(item)return presentationName(item.name)
  if(photo)return photo.title||photo.name||'Artwork'
  if(event.sceneId){
    const scenes=screenplayLayout(doc).scenes,index=scenes.findIndex(s=>s.id===event.sceneId)
    if(index>=0)return 'Scene '+(scenes[index].number||index+1)
  }
  if(thread?.boardCardId){
    const card=doc.getMap<Y.Map<unknown>>('projectMoodPlacements').get(thread.boardCardId)
    return String(card?.get('text')||card?.get('fallback')||'Moodboard card')
  }
  return group?groupLabel(doc,group)||'Group':'Project'
}
function ActivityRow({doc,event,selected,onOpen}:{doc:Y.Doc;event:BoardActivity;selected?:boolean;onOpen:()=>void}){
  const image=event.imageId&&discussionImage(doc,event.imageId)
  const Icon=event.taskId?ListTodo:event.reason==='mention'?AtSign:event.kind==='reply'?Reply:event.kind==='upload'||event.kind==='update'?Picture:MessageSquare
  const verb=event.taskId?'assigned a task':event.reason==='mention'?'mentioned you':{upload:'uploaded artwork',update:'updated artwork',post:'commented',reply:'replied'}[event.kind]
  return <button type="button" className="thread-activity-row" data-current={selected||undefined} aria-pressed={selected} onClick={onOpen}>
    {image?<FramedPhoto className="thread-row-image" doc={doc} image={image} alt="" loading="lazy"/>:<span className={'thread-row-icon '+event.kind}><Icon size={16}/></span>}
    <span className="thread-row-copy"><strong>{eventName(doc,event)}</strong><span>{event.author?event.author+' ':''}{verb}</span>{event.body&&<span className="thread-excerpt">{event.body}</span>}</span>
    <MessageTime value={event.createdAt}/>
  </button>
}
export function ThreadNotifications({doc,me,onOpen}:{doc:Y.Doc;me:Writer;onOpen:(id:string)=>void}){
  useBoardChanges(doc)
  const [open,setOpen]=useState(false),host=useRef<HTMLDivElement>(null),button=useRef<HTMLButtonElement>(null),id=useId()
  const events=boardActivity(doc,me).filter(e=>e.notification),unread=events.filter(e=>!e.read)
  const privateAlerts=usePrivateChannels(doc,me).groups.filter(group=>group.attention>0)
  const totalUnread=unread.length+privateAlerts.reduce((n,group)=>n+group.attention,0)
  useEffect(()=>{
    if(!open)return
    const outside=(e:Event)=>{if(!host.current?.contains(e.target as Node))setOpen(false)}
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){setOpen(false);button.current?.focus({preventScroll:true})}}
    document.addEventListener('pointerdown',outside);document.addEventListener('focusin',outside);document.addEventListener('keydown',escape)
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('focusin',outside);document.removeEventListener('keydown',escape)}
  },[open])
  return <div className="cut-notifications" ref={host}><button ref={button} type="button" className="cut-bell" aria-label={'Notifications'+(totalUnread?', '+totalUnread+' unread':'')} title="Notifications" aria-expanded={open} aria-controls={open?id:undefined} onClick={()=>setOpen(!open)}>
    <Bell size={17}/>{totalUnread>0&&<span>{totalUnread>99?'99+':totalUnread}</span>}</button>
    {open&&<section id={id} className="cut-inbox" aria-label="Notifications"><header><strong>Notifications</strong>{unread.length>0&&<button type="button" aria-label="Mark all notifications read" title="Mark all read" onClick={()=>markBoardRead(doc,me,unread.map(e=>e.id))}><CheckCheck size={16}/></button>}</header>
      {privateAlerts.map(group=><button className="inbox-board" key={group.id} type="button" onClick={()=>{setOpen(false);onOpen('@private/'+group.id)}}>{group.name} · {group.attention} unread</button>)}
      {events.length?<div className="inbox-feed">{events.slice(0,80).map(e=><div key={e.id} data-unread={!e.read||undefined}><ActivityRow doc={doc} event={e} onOpen={()=>{markBoardRead(doc,me,unread.filter(row=>row.id===e.id||!!e.threadId&&row.threadId===e.threadId).map(row=>row.id));setOpen(false);onOpen(e.id)}}/></div>)}</div>:<p className="threads-empty">Replies to your conversations and feedback on your uploads appear here.</p>}
      <button type="button" className="inbox-board" onClick={()=>{setOpen(false);onOpen('@inbox')}}><Inbox size={15}/>Open inbox</button>
    </section>}</div>
}
export type BoardFocus={doc:Y.Doc;id:string;serial:number;tag?:string}
type DockSide='left'|'right'
type DockSlot={id:string;collapsed:boolean}
type DockSlots=Record<DockSide,DockSlot|null>
const emptySlots=():DockSlots=>({left:null,right:null})
const otherSide=(side:DockSide):DockSide=>side==='left'?'right':'left'
function defaultSide():DockSide{
  try{return localStorage.getItem('cutroom.threadDock')==='left'?'left':'right'}catch{return 'right'}
}
function messageFor(doc:Y.Doc,event:BoardActivity){
  if(!event.threadId||!event.messageId)return undefined
  const thread=boardThread(doc,event.threadId)
  return thread?.root.id===event.messageId?thread.root:thread?.replies.find(reply=>reply.id===event.messageId)
}
function eventThread(doc:Y.Doc,event:BoardActivity){
  const direct=event.threadId&&boardThread(doc,event.threadId)
  if(direct)return direct
  if(!event.imageId)return undefined
  const discussions=threadsForScope(doc,{kind:'image',imageId:event.imageId})
  return discussions.find(thread=>thread.upload)||discussions[0]
}

export function ChatEvent({doc,me,event,readOnly,selected,onOpen,onImage,onItem,onPassage,onRead,initialReplies=false}:{doc:Y.Doc;me:Writer;event:BoardActivity;readOnly:boolean;selected:boolean;onOpen?:()=>void;onRead?:()=>void;initialReplies?:boolean;onImage:(id:string)=>void;onItem:(id:string)=>void;onPassage?:(id:string)=>void}){
  const [replying,showReplies]=useState(initialReplies)
  const editor=useRef<HTMLDivElement>(null)
  const message=messageFor(doc,event),thread=eventThread(doc,event)
  const image=event.imageId?discussionImage(doc,event.imageId):undefined
  const name=eventName(doc,event)
  const count=thread?.replies.length||0
  const asset=event.assetKey?visualInventory(doc).items.get(event.assetKey):undefined
  const destination=asset&&asset.category!=='Scene'?departmentName(doc,asset.category)+' / '+name:name
  const editing=!!thread&&!thread.resolved&&!readOnly
  function reply(){
    showReplies(!replying)
    if(!replying)onRead?.()
    if(!replying&&editing)requestAnimationFrame(()=>editor.current?.querySelector('textarea')?.focus({preventScroll:true}))
  }
  return <div className="chat-turn" data-mine={event.mine||undefined} data-selected={selected||undefined} data-unread={event.notification&&!event.read||undefined}>
    <div className="chat-bubble">
      {event.taskId?<article className="thread-message"><div className="thread-byline"><strong>{event.author}</strong><MessageTime value={event.createdAt}/></div><p>Assigned task · {event.body}</p></article>:message?<><Message doc={doc} message={message} me={me} readOnly={readOnly}/><MessageTaskMarker doc={doc} message={message} readOnly={readOnly}/></>:<article className="thread-message">
        <div className="thread-byline"><strong>{event.author||name}</strong><MessageTime value={event.createdAt}/></div>
        <div className="chat-art-label"><Picture size={13}/>{event.kind==='upload'?'Uploaded artwork':'Updated artwork'}{name!=='Project'&&' to '+destination}</div>
        {image&&<><button type="button" className="chat-art-preview" aria-label={'View '+(asset?name:image.title||image.name)} onClick={()=>onImage(image.id)}><FramedPhoto doc={doc} image={image} alt={asset?name:image.title||image.name} loading="lazy"/></button>
          <MessageImageLinks doc={doc} me={me} readOnly={readOnly} imageId={image.id} onItem={onItem} onPassage={onPassage} onImage={onImage}/></>}
        {!!event.body&&event.kind!=='upload'&&<p>{event.body}</p>}
      </article>}
    </div>
    <div className="chat-footer">
      {(editing||count>0)&&<button className="chat-thread-link" type="button" aria-expanded={replying} onClick={reply}><Reply size={13}/>{count?count+(count===1?' reply':' replies'):'Reply'}</button>}
      {thread&&onOpen&&<button className="chat-thread-link chat-detach" type="button" aria-label="Open thread" title="Open thread in a side panel" onClick={onOpen}><MessagesSquare size={13}/>Open thread</button>}
    </div>
    {replying&&thread&&<div className="chat-inline-replies" ref={editor} aria-label="Replies">
      <RecentMessages label="Earlier replies">{thread.replies.map(row=><div key={row.id}><Message doc={doc} message={row} me={me} readOnly={readOnly}/><MessageTaskMarker doc={doc} message={row} readOnly={readOnly}/></div>)}
      </RecentMessages>{editing&&<Composer key={thread.id} doc={doc} me={me} threadId={thread.id} draftId={thread.id} label="Reply" reply submit={(body,refs,images,onStored)=>replyToBoardThread(doc,thread.id,body,me,refs,images,onStored)}/>}
    </div>}
  </div>
}
function ThreadPane({doc,me,readOnly,event,side,collapsed,toggle,move,close,external=false,onItem,onPassage,onScene,onImage}:{doc:Y.Doc;me:Writer;readOnly:boolean;event:BoardActivity;side:DockSide;collapsed:boolean;external?:boolean;toggle:()=>void;move:()=>void;close:()=>void;onItem:(id:string)=>void;onScene:(id:string)=>void;onPassage?:(id:string)=>void;onImage:(id:string)=>void}){
  const thread=eventThread(doc,event)
  const image=event.imageId?discussionImage(doc,event.imageId):undefined
  const key=event.assetKey||image?.owner,item=key&&visualInventory(doc).items.get(key)
  const name=item?presentationName(item.name):eventName(doc,event)
  const other=otherSide(side),Move=side==='left'?PanelRightOpen:PanelLeftOpen
  return <section className="thread-detail" data-side={side} data-collapsed={collapsed||undefined} tabIndex={-1} aria-label={'Selected discussion on the '+side}>
    <header className="thread-detail-head">
      <div><MessageSquare size={15}/><h3>{item||image?name:'Thread'}</h3></div>
      <div className="thread-dock-actions">
        <button type="button" title={'Move thread to the '+other} aria-label={'Move thread to the '+other} onClick={move}><Move size={15}/><span className="thread-switch-side">Move {other}</span></button>
        <button type="button" onClick={toggle} aria-expanded={!collapsed} aria-label={collapsed?'Expand thread':'Collapse thread'} title={collapsed?'Expand thread':'Collapse thread'}>{collapsed?<Maximize2 size={14}/>:<Minimize2 size={14}/>}</button>
        <button type="button" onClick={close} aria-label={external?"Back from thread":"Close thread"} title={external?"Back":"Close thread"}>{external?<ChevronLeft size={16}/>:<X size={16}/>}</button>
      </div>
    </header>
    <div hidden={collapsed} className="thread-detail-body">
      <div className="thread-discussion-links">{item&&<button type="button" onClick={()=>onItem(item.key)}>{presentationName(item.name)}</button>}
        {!item&&thread?.blockId&&onPassage?<button type="button" onClick={()=>onPassage(thread.blockId!)}>Open passage</button>:!item&&event.sceneId&&<button type="button" onClick={()=>onScene(event.sceneId!)}>Open scene</button>}
        {image&&<SavePicture doc={doc} me={me} readOnly={readOnly} imageId={image.id}/>}</div>
      {image&&!messageFor(doc,event)?.images.length&&<figure><button type="button" aria-label={'View '+(image.title||image.name)} onClick={()=>onImage(image.id)}><FramedPhoto alt={image.title||image.name} doc={doc} image={image}/></button><figcaption>{image.stage&&(readOnly?<small>{image.stage}</small>:<select aria-label="Artwork stage" value={image.stage} onChange={e=>changeStage(doc,image,e.target.value)}>{[...new Set([...stagesFor(doc),image.stage])].map(stage=><option key={stage}>{stage}</option>)}</select>)}</figcaption><MessageImageLinks doc={doc} me={me} readOnly={readOnly} imageId={image.id} onItem={onItem} onPassage={onPassage} onImage={onImage}/></figure>}
      {thread?<Conversation key={thread.id} doc={doc} thread={thread} me={me} readOnly={readOnly}/>:image?<ScopeMessages key={image.id} doc={doc} scope={{kind:'image',imageId:image.id,sceneId:event.sceneId}} me={me} readOnly={readOnly} label="Comment on this variation"/>:<p className="threads-empty">The original item is unavailable.</p>}
    </div>
  </section>
}
type WorkspaceDock={side:DockSide;id:string;collapse:()=>void;back:()=>void}
export function ThreadBoard({doc,me,readOnly,focus,onItem,onScene,onPassage,onDock,docked}:{onDock?:(side:DockSide,eventId:string)=>void;docked?:WorkspaceDock;doc:Y.Doc;me:Writer;readOnly:boolean;focus?:BoardFocus|null;onItem:(id:string)=>void;onScene:(id:string)=>void;onPassage?:(id:string)=>void}){
  useBoardChanges(doc)
  const [filter,setFilter]=useState<Filter>('All activity'),[limit,setLimit]=useState(40),[zoom,setZoom]=useState('')
  const [attention,setAttention]=useState('All'),[editGroup,setEditGroup]=useState(false)
  const [recent,setRecent]=useState(''),openDock=useRef(onDock)
  openDock.current=onDock
  const [uploading,setUploading]=useState(false),[slots,setSlots]=useState<DockSlots>(emptySlots),[active,setActive]=useState<DockSide>(defaultSide)
  const [lane,setLane]=useState<MessageLane>({kind:'project'}),[showChannels,setShowChannels]=useState(false)
  const board=useRef<HTMLElement>(null),list=useRef<HTMLDivElement>(null)
  const follow=useRef(true),olderHeight=useRef<number|null>(null)
  const events=boardActivity(doc,me)
  useLayoutEffect(()=>{
    if(!focus||focus.doc!==doc)return
    if(focus.id.startsWith('@private/')){setLane({kind:'private',id:focus.id.slice(9)});setShowChannels(false);setEditGroup(false);setUploading(false);return}
    const side=defaultSide()
    setFilter('All activity');setLimit(40);setZoom('');setShowChannels(false);setLane(focus.tag?{kind:'tag',id:focus.tag}:focus.id?{kind:'inbox'}:{kind:'project'});setAttention('All');setEditGroup(false)
    if(focus.id&&focus.id!=='@inbox'){
      setActive(side);setRecent(focus.id)
      if(openDock.current)openDock.current(side,focus.id)
      else{setSlots(old=>({...old,[side]:{id:focus.id,collapsed:false}}));focusPane(side)}
    }
  },[focus,doc])
  const group=lane.kind==='group'?lane.id:'',groupName=group?groupLabel(doc,group):undefined
  const title=groupName||(lane.kind==='tag'?'#'+lane.id:lane.kind==='inbox'?'Inbox':lane.kind==='mine'?'My threads':lane.kind==='saved'?'Saved images':lane.kind==='tasks'?'Tasks':'Project activity')
  const allTags=new Set<string>(),threadTags=new Map<string,Set<string>>(),mine=new Set<string>()
  for(const row of events){
    if(!row.threadId)continue
    if(row.mine||row.notification)mine.add(row.threadId)
    const tags=hashtags(row.body)
    if(tags.length){const set=threadTags.get(row.threadId)||new Set<string>();for(const tag of tags){set.add(tag);allTags.add(tag)}threadTags.set(row.threadId,set)}
  }
  const filtered=events.filter(e=>{
    if(group&&!e.groups.includes(group))return false
    if(lane.kind==='inbox')return e.notification&&(attention==='All'||attention==='Unread'&&!e.read||attention==='Mentions'&&e.reason==='mention'||attention==='Assignments'&&e.reason==='assignment'||attention==='Replies'&&e.kind==='reply'&&['reply','mention'].includes(e.reason||''))
    if(lane.kind==='mine'&&!(e.threadId&&mine.has(e.threadId)))return false
    if(lane.kind==='tag'&&!(e.threadId&&threadTags.get(e.threadId)?.has(lane.id)))return false
    if(filter==='Replies')return e.kind==='reply'
    if(filter==='Artwork')return !!e.imageId
    if(filter==='Messages')return e.kind==='post'
    if(e.kind==='reply')return !!group||!!e.artworkAttached
    if(e.kind==='post')return true
    // An image attached to a chat message is already shown inside its bubble.
    return !e.threadId||e.kind==='upload'&&!!boardThread(doc,e.threadId)?.upload
  })
  const feed=filtered.slice(0,limit).reverse(),newest=feed.at(-1)?.id
  useLayoutEffect(()=>{
    const el=list.current
    if(!el)return
    if(olderHeight.current!==null){el.scrollTop+=el.scrollHeight-olderHeight.current;olderHeight.current=null}
    else if(follow.current)el.scrollTop=el.scrollHeight
  },[newest,limit,group,lane,filter])
  const current=(side:DockSide)=>events.find(e=>e.id===slots[side]?.id)
  const selected=current(active)||current(otherSide(active))||(onDock?events.find(event=>event.id===recent):undefined)
  const detailOpen=!!current('left')||!!current('right')
  const hasTimeline=lane.kind!=='tasks'&&lane.kind!=='saved'&&lane.kind!=='private'
  const zoomed=zoom?discussionImage(doc,zoom):undefined
  function choose(next:MessageLane){
    follow.current=true;olderHeight.current=null
    setLane(next);setEditGroup(false);setAttention('All');setZoom('');setLimit(40);setFilter('All activity');setShowChannels(false);setUploading(false)
  }
  function openConversation(id:string,messageId?:string){
    const event=(messageId&&events.find(e=>!e.taskId&&e.threadId===id&&e.messageId===messageId))||events.find(e=>e.threadId===id)
    if(event)select(event)
  }
  function focusPane(side:DockSide){
    requestAnimationFrame(()=>board.current?.querySelector<HTMLElement>('.thread-detail[data-side="'+side+'"]')?.focus({preventScroll:true}))
  }
  function select(event:BoardActivity,side?:DockSide){
    const openSide=(['left','right'] as const).find(key=>{const e=current(key);return e&&(e.id===event.id||!!e.threadId&&e.threadId===event.threadId)})
    const target=side||openSide||active,other=otherSide(target)
    setActive(target);setRecent(event.id);setZoom('');setShowChannels(false)
    if(side)try{localStorage.setItem('cutroom.threadDock',target)}catch{}
    if(!onDock)setSlots(old=>({...old,[other]:openSide===other?null:old[other],[target]:{id:event.id,collapsed:false}}))
    const unread=events.filter(row=>row.notification&&!row.read&&(row.id===event.id||!!event.threadId&&event.threadId===row.threadId)).map(row=>row.id)
    if(unread.length)markBoardRead(doc,me,unread)
    if(onDock)onDock(target,event.id);else focusPane(target)
  }
  function swap(side:DockSide){
    const next=otherSide(side)
    setSlots(old=>({...old,[next]:old[side],[side]:old[next]}));setActive(next)
    try{localStorage.setItem('cutroom.threadDock',next)}catch{}
    focusPane(next)
  }
  function toggle(side:DockSide){
    setSlots(old=>{const slot=old[side];return slot?{...old,[side]:{...slot,collapsed:!slot.collapsed}}:old});setActive(side)
  }
  function pane(side:DockSide){
    const event=current(side),slot=slots[side]
    return event&&slot?<ThreadPane key={event.threadId||event.id} doc={doc} me={me} readOnly={readOnly} side={side} event={event} collapsed={slot.collapsed}
      toggle={()=>toggle(side)} move={()=>swap(side)} close={()=>{setSlots(old=>({...old,[side]:null}));setActive(otherSide(side));requestAnimationFrame(()=>list.current?.focus({preventScroll:true}))}} onItem={onItem} onScene={onScene} onPassage={onPassage} onImage={setZoom}/>:null
  }
  const unread=events.filter(e=>e.notification&&!e.read)
  const navigation={onItem,onPassage,onTag:(tag:string)=>choose({kind:'tag',id:tag})}
  if(docked){
    if(docked.id.startsWith('@privateThread/')){
      const [,groupId,parent]=docked.id.split('/')
      const dest=otherSide(docked.side)
      return <section className="cut-thread-board docked-thread" aria-label="Docked private thread"><div className="private-dock-tools"><button type="button" onClick={docked.back}>Back</button><button type="button" onClick={()=>{try{localStorage.setItem('cutroom.threadDock',dest)}catch{};docked.back();onDock?.(dest,docked.id)}}>Move {dest}</button><button type="button" onClick={docked.collapse}>Collapse</button></div><PrivateGroupPanel doc={doc} me={me} groupId={groupId} initialParent={parent} readOnly={readOnly}/></section>
    }
    const event=events.find(row=>row.id===docked.id)
    return <section className="cut-thread-board docked-thread" aria-label="Docked discussion">
      {event?<ThreadPane doc={doc} me={me} readOnly={readOnly} event={event} side={docked.side} collapsed={false} external
        toggle={docked.collapse} close={docked.back} move={()=>{const dest=otherSide(docked.side);try{localStorage.setItem('cutroom.threadDock',dest)}catch{};docked.back();onDock?.(dest,event.id)}}
        onItem={onItem} onScene={onScene} onPassage={onPassage} onImage={setZoom}/>:<><button type="button" className="thread-start" onClick={docked.back}><ChevronLeft size={14}/>Back</button><p className="threads-empty">This discussion is unavailable.</p></>}
      {zoomed&&<ImageViewer image={zoomed} close={()=>setZoom('')}/>}
    </section>
  }
  return <MessageNavigation.Provider value={navigation}><section className="cut-thread-board" aria-label="Messaging board" ref={board}>
    <header className="thread-board-head"><div><MessagesSquare size={18} aria-hidden/><h2>{lane.kind==='private'?'Messages':title}</h2>{group&&!readOnly&&<button type="button" aria-label="Edit group settings" title="Group settings" aria-expanded={editGroup} onClick={()=>setEditGroup(!editGroup)}><Settings2 size={15}/></button>}{group&&!readOnly&&<button type="button" className="join-channel" onClick={()=>joinGroup(doc,group,me,!joinedAt(doc,group,me))}>{joinedAt(doc,group,me)?'Leave group':'Join group'}</button>}</div>
      <div>{!readOnly&&!group&&hasTimeline&&<button type="button" aria-expanded={uploading} title="Upload project artwork" aria-label="Upload artwork" onClick={()=>setUploading(!uploading)}><Upload size={16}/></button>}
      {lane.kind==='inbox'&&<><select aria-label="Inbox filter" value={attention} onChange={e=>{setAttention(e.target.value);setLimit(40)}}>{['All','Unread','Replies','Mentions','Assignments'].map(choice=><option key={choice}>{choice}</option>)}</select>{unread.length>0&&<button type="button" aria-label="Mark inbox read" title="Mark all read" onClick={()=>markBoardRead(doc,me,unread.map(e=>e.id))}><CheckCheck size={16}/></button>}</>}
      {hasTimeline&&lane.kind!=='inbox'&&<select aria-label="Filter activity" value={filter} onChange={e=>{follow.current=true;setFilter(e.target.value as Filter);setLimit(40)}}>{filters.map(f=><option key={f}>{f}</option>)}</select>}
      {lane.kind!=='inbox'&&<button className="channel-mobile-toggle" type="button" aria-label={'Open inbox'+(unread.length?', '+unread.length+' unread':'')} title="Inbox" onClick={()=>choose({kind:'inbox'})}><Inbox size={15}/>{unread.length>0&&<span>{Math.min(unread.length,99)}</span>}</button>}
      <button className="channel-mobile-toggle" type="button" aria-label="Browse groups and threads" title="Browse messages" aria-expanded={showChannels} onClick={()=>setShowChannels(!showChannels)}><Hash size={14}/><span>Browse</span></button></div></header>
    {editGroup&&group&&!readOnly&&<div className="message-group-settings"><GroupEditor key={group} doc={doc} group={group} me={me} onDone={()=>setEditGroup(false)} cancel={()=>setEditGroup(false)}/></div>}
    {uploading&&!readOnly&&<UploadArtwork key={doc.guid} doc={doc} initial={selected?.assetKey||(selected?.imageId?discussionImage(doc,selected.imageId)?.owner:undefined)} onAdded={()=>{follow.current=true;setFilter('All activity')}}/>}
    <div className="messaging-workspace" data-channels={showChannels||undefined} data-discussing={detailOpen||undefined}>
      <div className="thread-columns" data-active={active} data-detail={detailOpen||undefined}>
        {lane.kind!=='private'&&pane('left')}
        <div className="thread-feed-column" key="feed">
          {lane.kind==='private'?<PrivateGroupPanel key={lane.id} onDock={onDock?(id=>onDock(defaultSide(),'@privateThread/'+lane.id+'/'+id)):undefined} doc={doc} groupId={lane.id} me={me} readOnly={readOnly}/>:lane.kind==='saved'?<SavedPictures doc={doc} me={me} readOnly={readOnly} onImage={setZoom}/>:lane.kind==='tasks'?<MessageTasks doc={doc} readOnly={readOnly} onItem={onItem} onConversation={openConversation}><PrivateTaskList doc={doc} me={me} readOnly={readOnly} onOpen={(g,r)=>{if(onDock)onDock(defaultSide(),'@privateThread/'+g+'/'+r);else choose({kind:'private',id:g})}}/></MessageTasks>:<>
          <div className="thread-feed" ref={list} tabIndex={-1} aria-label={title} onScroll={e=>{const el=e.currentTarget;follow.current=el.scrollHeight-el.clientHeight-el.scrollTop<55}}>
            {filtered.length>limit&&<button type="button" className="thread-load" onClick={()=>{olderHeight.current=list.current?.scrollHeight??null;setLimit(n=>n+40)}}>Show older updates</button>}
            {feed.map(e=><ChatEvent key={e.id} doc={doc} me={me} event={e} selected={onDock?recent===e.id:(['left','right'] as const).some(s=>current(s)?.id===e.id)} readOnly={readOnly} onOpen={()=>select(e)} onItem={onItem} onPassage={onPassage} onImage={setZoom}/>)}
            {!filtered.length&&<p className="threads-empty">{lane.kind==='inbox'?(attention==='Unread'?'You’re caught up.':attention==='All'?'Replies, mentions and updates from your groups appear here.':'No '+attention.toLowerCase()+' yet.'):group?'No messages in this group yet.':lane.kind==='mine'?'Your conversations and mentions appear here.':filter==='All activity'?'Project messages, artwork uploads and feedback appear here.':'No '+filter.toLowerCase()+' yet.'}</p>}
          </div>
          {!readOnly&&(lane.kind==='project'||lane.kind==='group')&&<Composer key={group||'project'} doc={doc} me={me} draftId={'lane:'+group} label={groupName?'Message '+groupName:'Message project'} submit={(body,refs,images)=>{
            const id=postBoardThread(doc,{kind:'project',groupId:group||undefined},body,me,refs,images)
            if(!id)return false
            follow.current=true;setFilter('All activity');return id
          }}/>}</>}
        </div>
        {lane.kind!=='private'&&pane('right')}
      </div>
      <MessageChannels doc={doc} me={me} readOnly={readOnly} lane={lane} choose={choose} tags={[...allTags].sort()} unread={unread.length}/>
    </div>
    {zoomed&&<ImageViewer image={zoomed} close={()=>setZoom('')}/>}
  </section></MessageNavigation.Provider>
}
