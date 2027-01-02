'use client'
import {RecentMessages} from './RecentMessages'
import {filterItemThreads,ItemDiscussionSources,useItemDiscussionSources} from './ItemDiscussionSources'
import {ChatEvent} from './ThreadBoard'
import {addItemTagRefs,linkedMessageRefs,messageTokens,rememberItemTags,suggestedItems,type ItemToken} from './itemHashtags'
import {visualInventory} from './visualAssets'
import {presentationName} from './assetNames'
import {messageAssetKey} from './messageReferenceData'
import {FramedPhoto} from './PhotoPresentation'
import {useLayoutEffect,useRef,createContext,useContext,useEffect,useMemo,useReducer,useState,useSyncExternalStore,useCallback} from 'react'
import type * as Y from 'yjs'
import {Check,CheckCheck,ChevronDown,Plus,MessageSquare,Paperclip,Send,ListTodo} from 'lucide-react'
import type {Writer} from './revisions'
import {ImageViewerScope} from './ArtFeedback'
import {ImageViewer} from './ImageViewer'
import {boardActivity,boardThread,markBoardRead,discussionImage,isMine,postBoardThread,replyToBoardThread,resolveBoardThread,subscribeBoard,threadsForScope,type BoardMessage,type BoardThread,type ThreadScope} from './threadBoardData'
import type {ImageRef} from './visualAssets'
import type {DraftImage} from './feedback'
import {FeedbackGallery,FeedbackPicker,UploadStatus,useFeedbackUpload} from './FeedbackImages'
import {ReferencePicker,MessageRefChips,MessageImageLinks} from './MessageReferences'
import {contentWriter} from './threadActors'
import {getMessageRefs,type MessageRef} from './messageReferenceData'
import {PeopleTextarea} from './PeopleTextarea'
import {useProjectMembers} from './projectMembers'
import {AssignmentFields,TaskDue} from './AssignmentFields'
import {TaskableMessage} from './TaskableMessage'
import {tasksForMessage,saveConversationTask,saveSelectedMentions,setTaskDone,taskDone,type Mention,type TaskAssignment} from './conversationTasks'
import {messageAssetId} from './messageReferenceData'
import {referenceOptions} from './messageReferenceIndex'
import './threads.css'

export function useBoardChanges(doc:Y.Doc){
  const [,refresh]=useReducer(count=>count+1,0)
  useEffect(()=>{const off=subscribeBoard(doc,refresh);refresh();return off},[doc])
}
const dateFormat=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
export function MessageTime({value}:{value:string}){
  const date=new Date(value)
  return Number.isNaN(date.getTime())?null:<time dateTime={value} title={date.toLocaleString()}>{dateFormat.format(date)}</time>
}
export const MessageNavigation=createContext<{onThread?:(eventId:string)=>void;onItem?:(id:string)=>void;onPassage?:(id:string)=>void;onTag?:(tag:string)=>void;onConversation?:(threadId:string,messageId:string)=>void}>({})
type Draft={itemTags?:ItemToken[];body:string;files:DraftImage[];refs:MessageRef[];mentions:Mention[];task?:TaskAssignment}
type DraftSlot={value:Draft;listeners:Set<()=>void>}
const newDraft=():Draft=>({body:'',files:[],refs:[],mentions:[],task:undefined})
const drafts=new WeakMap<Y.Doc,Map<string,DraftSlot>>()
function draftSlot(doc:Y.Doc|undefined,key:string){
  const fresh=():DraftSlot=>({value:newDraft(),listeners:new Set()})
  if(!doc)return fresh()
  let slots=drafts.get(doc)
  if(!slots){slots=new Map();drafts.set(doc,slots)}
  let slot=slots.get(key)
  if(!slot){slot=fresh();slots.set(key,slot)}
  return slot
}
function suggestedItemQuery(doc:Y.Doc,filename:string){
  const stem=' '+filename.normalize('NFKC').toLowerCase().replace(/\.[^.]+$/,'').replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim()+' '
  const match=referenceOptions(doc,'asset').map(row=>row.label).filter(name=>stem.includes(' '+name.toLowerCase()+' ')).sort((a,b)=>b.length-a.length)[0]
  return match||''
}
type ComposerProps={draftId?:string;label:string;submit:(text:string,refs:MessageRef[],images:DraftImage[],onStored?:(messageId:string)=>void)=>boolean|string|null|Promise<boolean>;reply?:boolean;doc?:Y.Doc;me?:Writer;threadId?:string;assetKey?:string}
export function Composer(props:ComposerProps){
  const me=props.me||(props.doc&&contentWriter(props.doc))
  const key=JSON.stringify([props.doc?.guid,me?.id,props.draftId||props.label])
  return props.doc&&me?<MemberComposer key={key} {...props} doc={props.doc} me={me}/>:<ComposerFields key={key} {...props} people={[]}/>
}
function MemberComposer(props:ComposerProps&{doc:Y.Doc;me:Writer}){
  const {people,error,loading,refresh}=useProjectMembers(props.doc,props.me)
  return <ComposerFields {...props} people={people} rosterError={error} loading={loading} refresh={refresh}/>
}
function ComposerFields({label,submit,reply=false,doc,me,threadId,assetKey,draftId=label,people,loading=false,rosterError='',refresh}:ComposerProps&{people:Writer[];loading?:boolean;rosterError?:string;refresh?:()=>void}){
  const slot=useMemo(()=>draftSlot(doc,JSON.stringify([me?.id||'',draftId])),[doc,me?.id,draftId])
  const subscribe=useCallback((notify:()=>void)=>{slot.listeners.add(notify);return ()=>{slot.listeners.delete(notify)}},[slot])
  const draft=useSyncExternalStore(subscribe,()=>slot.value,()=>slot.value)
  const {body:value,refs,files}=draft
  function update(patch:Partial<Draft>){slot.value={...slot.value,...patch};for(const listener of slot.listeners)listener()}
  const [failed,setFailed]=useState(false),[picking,pick]=useState<''|'reference'|'item'>('')
  const upload=useFeedbackUpload(true,file=>{
    const rows=slot.value.files
    if(!rows.some(row=>row.id===file.id||!!file.sourceImageId&&row.sourceImageId===file.sourceImageId))update({files:[...rows,file]})
    setFailed(false)
  })
  const navigation=useContext(MessageNavigation)
  const [preview,setPreview]=useState('')
  const image=doc&&preview?discussionImage(doc,preview):undefined
  const assignee=people.find(p=>p.id===draft.task?.assignee.id)
  const text=value.trim()||draft.task?.title.trim()||''
  const [sending,setSending]=useState(false)
  const ready=!sending&&!upload.pending&&(!!text||refs.length>0||files.length>0)&&(!draft.task||!!assignee&&!!text&&!loading)
  async function post(){
    if(!ready)return
    let stored=''
    const tagged=doc?addItemTagRefs(doc,text,refs,draft.itemTags):{refs,tags:[]}
    const linked=tagged.refs
    const pending=submit(text,linked,files,messageId=>{stored=messageId})
    if(typeof pending==='object'&&pending!==null)setSending(true)
    const result=typeof pending==='object'&&pending!==null?await pending.catch(()=>false).finally(()=>setSending(false)):pending
    if(!result){setFailed(true);return}
    const source=typeof result==='string'?result:threadId
    const messageId=stored||(typeof result==='string'?result.slice(result.indexOf(':')+1):'')
    if(doc&&me&&source&&messageId){
      if(draft.itemTags?.length)rememberItemTags(doc,messageId,tagged.tags)
      saveSelectedMentions(doc,messageId,text,draft.mentions,me)
      if(draft.task&&assignee){
        const owner=assetKey||boardThread(doc,source)?.assetKey
        const assets=[...new Set([...linked.filter(ref=>ref.kind==='asset').map(ref=>ref.id),...(owner?[messageAssetId(doc,owner)]:[])])]
        saveConversationTask(doc,source,messageId,{...draft.task,title:draft.task.title.trim()||text,assignee},me,assets)
      }
    }
    update(newDraft());pick('');setFailed(false)
  }
  function toggleTask(){
    if(draft.task)update({task:undefined})
    else{refresh?.();update({task:{title:'',assignee:{id:'',name:''}}})}
  }
  return <form className="thread-compose" {...upload.handlers} data-drop={upload.over||undefined} onSubmit={e=>{e.preventDefault();e.stopPropagation();post()}}>
    <PeopleTextarea label={label} value={value} people={people} items={doc&&value.includes('#')?suggestedItems(doc):undefined}
      onItem={item=>update({itemTags:[...(slot.value.itemTags||[]).filter(tag=>tag.token!==item.token),{token:item.token,id:item.id}]})} submit={post} change={body=>{update({body});setFailed(false)}}
      onMention={(person,token)=>update({mentions:[...slot.value.mentions.filter(m=>m.token!==token),{id:person.id,token}]})}/>
    <div className="composer-actions"><FeedbackPicker label="Attach images to message" add={upload.add}/>{doc&&<button type="button" className="composer-reference" aria-label="Attach project reference" title="Attach project reference" aria-expanded={picking==='reference'} onClick={()=>pick(picking==='reference'?'':'reference')}><Paperclip size={15}/></button>}
      {doc&&me&&<button type="button" className="composer-task-toggle" aria-label="Assign a task" title="Assign a task" aria-expanded={!!draft.task} onClick={toggleTask}><ListTodo size={15}/></button>}
      <button type="submit" disabled={!ready} aria-label={reply?'Send reply':'Post message'} title={reply?'Send reply':'Post message'}><Send size={15}/> Send</button></div>
    {draft.task&&<AssignmentFields draft={draft.task} change={task=>update({task})} people={people} loading={loading} error={rosterError} refresh={refresh}/>}
    {files.length>0&&<div className="composer-images"><FeedbackGallery images={files} remove={id=>update({files:files.filter(row=>row.id!==id)})}/>{doc&&<button className="composer-image-link" type="button" aria-expanded={picking==='item'} onClick={()=>pick(picking==='item'?'':'item')}>Link to item</button>}</div>}
    <UploadStatus upload={upload}/>
    {doc&&refs.length>0&&<div className="composer-refs"><MessageRefChips doc={doc} refs={refs} onItem={navigation.onItem} onPassage={navigation.onPassage} onImage={setPreview} onRemove={ref=>update({refs:refs.filter(v=>v.kind!==ref.kind||v.id!==ref.id)})}/></div>}
    {doc&&picking&&<ReferencePicker key={picking} doc={doc} initialKind={picking==='item'?'asset':undefined} initialQuery={picking==='item'?suggestedItemQuery(doc,files[0]?.name||''):undefined} onPick={ref=>{if(!refs.some(v=>v.kind===ref.kind&&v.id===ref.id))update({refs:[...refs,ref]});pick('')}} close={()=>pick('')}/>}
    {image&&<ImageViewer image={image} close={()=>setPreview('')}/>}
    {failed&&<p role="status">This conversation changed. Your message is still here.</p>}
  </form>
}
export function Message({doc,message,me,readOnly=false}:{doc:Y.Doc;message:BoardMessage;me:Writer;readOnly?:boolean}){
  const [view,setView]=useState<ImageRef|null>(null)
  const viewer=useContext(ImageViewerScope)
  const navigation=useContext(MessageNavigation),refs=getMessageRefs(doc,message.id)
  const tokens=messageTokens(doc,message.id,message.body)
  function renderBody(){
    const parts=[];let cursor=0
    for(const token of tokens){
      parts.push(message.body.slice(cursor,token.start))
      const item=token.id&&messageAssetKey(doc,token.id)
      const open=item&&navigation.onItem?()=>navigation.onItem?.(item):navigation.onTag?()=>navigation.onTag?.(token.token.slice(1).normalize('NFKC').toLowerCase()):undefined
      parts.push(open?<button key={token.start} className="message-hashtag" type="button" data-item-tag={item||undefined} onClick={open}>{token.token}</button>:token.token)
      cursor=token.end
    }
    parts.push(message.body.slice(cursor))
    return parts
  }
  const separateRefs=refs.filter(ref=>ref.kind!=='asset'||!tokens.some(tag=>tag.id===ref.id))
  return <TaskableMessage doc={doc} message={message} me={me} readOnly={readOnly} mine={isMine(message,me)}>
    <div className="thread-byline"><strong>{message.author||'Project member'}</strong><MessageTime value={message.createdAt}/></div>
    {message.body&&<p data-message-body>{renderBody()}</p>}
    {separateRefs.length>0&&<MessageRefChips doc={doc} refs={separateRefs} onItem={navigation.onItem} onPassage={navigation.onPassage} onImage={id=>setView(discussionImage(doc,id)||null)}/>}
    {message.images.length>0&&<div className="thread-attachments">{message.images.map(file=>{
      const photo=discussionImage(doc,file.sourceImageId||file.id)||{id:file.id,src:file.src,name:file.name,owner:'feedback',stage:'',added:0}
      return <div key={file.id} className="message-picture"><button type="button" aria-label={'View '+photo.name} onClick={()=>setView(photo)}><FramedPhoto alt={photo.name} doc={doc} image={photo} loading="lazy"/></button>
        <MessageImageLinks doc={doc} imageId={photo.id} me={me} readOnly={readOnly||viewer.doc===doc&&viewer.readOnly} onItem={navigation.onItem} onPassage={navigation.onPassage} onImage={id=>setView(discussionImage(doc,id)||null)}/></div>
    })}</div>}
    {view&&<ImageViewer image={view} close={()=>setView(null)}/>}
  </TaskableMessage>
}
export function MessageTaskMarker({doc,message,readOnly}:{doc:Y.Doc;message:BoardMessage;readOnly:boolean}){
  return <>{tasksForMessage(doc,message.id).map(task=>{
    const done=taskDone(doc,task.id)
    return <label key={task.id} className="conversation-task-marker" data-done={done||undefined}><input type="checkbox" aria-label={'Complete task '+task.title} checked={done} disabled={readOnly} onChange={e=>setTaskDone(doc,task.id,e.target.checked)}/>
      {(task.fromMessage||task.title!==message.body)&&<span>{task.title}</span>}<small>Assigned to {task.assignee.name}</small><TaskDue value={task.dueDate}/></label>
  })}</>
}
export function BoardReplyComposer({doc,thread,me}:{doc:Y.Doc;thread:BoardThread;me:Writer}){
  return <>
    <small>This reply stays in the document. Start a new post to share a decision.</small>
    <Composer doc={doc} me={me} threadId={thread.id} assetKey={thread.assetKey}
      label="Reply" draftId={thread.id} reply submit={(body,refs,images,onStored)=>
        replyToBoardThread(doc,thread.id,body,me,refs,images,id=>{
          onStored?.(id)
        })}/>
  </>
}
export function Conversation({doc,thread,me,readOnly}:{doc:Y.Doc;thread:BoardThread;me:Writer;readOnly:boolean}){
  return <section aria-label="Conversation" className="cut-conversation">
    <RecentMessages key={thread.id}>{[thread.root,...thread.replies].map(row=><div key={row.id}><Message doc={doc} message={row} me={me} readOnly={readOnly}/><MessageTaskMarker doc={doc} message={row} readOnly={readOnly}/></div>)}</RecentMessages>
    <div className="thread-state">
      {thread.resolved&&<small>Resolved</small>}
      {!readOnly&&<button type="button" title={thread.resolved?'Reopen thread':'Resolve thread'} aria-label={thread.resolved?'Reopen thread':'Resolve thread'} onClick={()=>resolveBoardThread(doc,thread.id,!thread.resolved)}>{thread.resolved?<CheckCheck size={16}/>:<Check size={16}/>}</button>}
    </div>
    {!thread.resolved&&!readOnly&&<BoardReplyComposer doc={doc} me={me} thread={thread}/>}
  </section>
}
export function ScopeMessages({doc,scope,me,readOnly,sourceCard,label='Add a comment'}:{doc:Y.Doc;sourceCard?:Record<string,string|boolean>;scope:ThreadScope;me:Writer;readOnly:boolean;label?:string}){
  useBoardChanges(doc)
  const assetKey=scope.kind==='asset'?scope.assetKey:''
  const key=assetKey||(scope.kind==='image'?'boardCard/image/'+scope.imageId:'')||(scope.kind==='project'&&scope.boardCardId?'boardCard/'+scope.boardCardId:'')
  const routes=doc.getMap<string[]>('discussionRouting')
  const q=parent.qStudio
  const receive=routes.get('in/'+key)||[]
  const useItemRoutes=!!assetKey
  const linked=()=>q.threads(key).filter(n=>n!=='Item only')
  const [livePost,setLivePost]=useState(linked)
  useEffect(()=>{
    if(!useItemRoutes)return
    function refresh(){
      const next=linked()
      setLivePost(prev=>JSON.stringify(prev)===JSON.stringify(next)?prev:next)
    }
    refresh()
    const timer=setInterval(refresh,1200)
    return()=>clearInterval(timer)
  },[key])
  const projectCard=!!(q.portalMood&&sourceCard?.card)
  const [shareCard,setShareCard]=useState('')
  const [extraTopics,setExtraTopics]=useState<string[]>([])
  useEffect(()=>{
    if(!projectCard)return
    setShareCard('')
    setExtraTopics([])
    return ()=>{q.boardSharing.delete(key)}
  },[key,projectCard,sourceCard?.card])
  const post=projectCard?(shareCard?[shareCard,...extraTopics.filter(name=>name!==shareCard)]:[]):useItemRoutes?livePost:routes.get('out/'+key)||[]
  const teamOnly=q.teamOnly(post)
  const recipients=post.filter(q.teamRoute)
  const inbox=[...new Set([...receive,...recipients])]
  const box=useRef<HTMLDivElement>(null)
  useEffect(()=>{if(assetKey&&!readOnly){const id=requestAnimationFrame(()=>box.current?.querySelector('textarea,[contenteditable=true]')?.focus({preventScroll:true}));return()=>cancelAnimationFrame(id)}},[assetKey,readOnly])
  useLayoutEffect(()=>{
    const el=box.current,dock=el?.closest('.workspace-dock,.board-card-discussion')
    if(!el||!dock)return
    const fit=()=>{
      const y=el.getBoundingClientRect().top
      const end=dock.classList.contains('workspace-dock')?Math.min(window.innerHeight,dock.getBoundingClientRect().bottom):window.innerHeight
      el.style.setProperty('--available-chat',Math.max(205,end-y-20)+'px')
    }
    const ro=new ResizeObserver(fit);ro.observe(dock);fit()
    window.addEventListener('resize',fit);document.addEventListener('scroll',fit,true)
    return()=>{ro.disconnect();window.removeEventListener('resize',fit);document.removeEventListener('scroll',fit,true)}
  },[key])
  const sources=useItemDiscussionSources(doc,assetKey,readOnly)
  const rows=filterItemThreads(doc,assetKey,threadsForScope(doc,scope),sources.selected)
  const navigation=useContext(MessageNavigation),[view,setView]=useState(''),[limit,showMore]=useState(30)
  const events=boardActivity(doc,me),rootEvents=new Map<string,typeof events[number]>()
  const target=projectCard&&new URLSearchParams(parent.location.search).get('discussion')
  const position=target?rows.findIndex(row=>row.id===target):-1
  const visible=rows.slice(0,Math.max(limit,position+1)).reverse(),threads=new Map(visible.map(row=>[row.id,row]))
  useEffect(()=>{
    if(position<0)return
    const id=requestAnimationFrame(()=>box.current?.querySelector('.chat-turn[data-selected=true]')?.scrollIntoView({block:'center'}))
    return()=>cancelAnimationFrame(id)
  },[target,position>=0])
  for(const event of events){
    const thread=event.threadId&&threads.get(event.threadId)
    if(thread&&(!event.taskId&&event.messageId===thread.root.id||thread.upload&&event.id==='upload:'+thread.imageId))rootEvents.set(thread.id,event)
  }
  const title=scope.kind==='asset'&&visualInventory(doc).items.get(scope.assetKey)?.name
  function seen(thread:string){
    const unread=events.filter(row=>row.threadId===thread&&row.notification&&!row.read).map(row=>row.id)
    if(unread.length)markBoardRead(doc,me,unread)
  }
  const image=view&&discussionImage(doc,view)
  return <div ref={box} className="thread-scoped-list item-message-board" aria-label={title?'Discussion for '+presentationName(title):'Discussion'}>
    {key&&<div className="discussionRoutes">
     {projectCard?<label>Post to <select aria-label="Post to" disabled={readOnly} value={shareCard||'board'} onChange={e=>{
       const share=e.target.value==='board'?'':e.target.value
       if(share==='Project Messages')q.boardSharing.add(key);else q.boardSharing.delete(key)
       setShareCard(share)
       setExtraTopics([])
     }}><option value="board">Board only</option><option disabled={process.env.KHP_AUTH&&!q.projectMessages} value="Project Messages">Project Messages</option>
       {(!process.env.KHP_AUTH||q.projectMessages)&&q.discussionChannels().filter(q.teamRoute).map(name=><option key={name} value={name}>{name}</option>)}
     </select></label>:
     <RouteRow label="Post to" values={post} readOnly={readOnly} change={next=>routes.set('out/'+key,next)} manage={useItemRoutes?()=>q.editThreads(key):undefined}/>}
     {projectCard&&shareCard==="Project Messages"&&<RouteRow label="More topics" values={extraTopics} readOnly={readOnly} change={setExtraTopics}/>}
     <small>{!post.length?useItemRoutes&&q.projectMessages&&q.threads(key).includes('Item only')?'Item only · Saved with the asset and its linked work. No channels.':'Comments stay on this item.':!q.projectMessages?'Posts stay in this module.':teamOnly?'Only the selected teams receive this message. Reply in team Messages.':recipients.length?'Posts appear in the document, project Messages and the selected teams.':'Posts appear in the document and project Messages.'}</small>
     <RouteRow label="Receive from" values={receive} readOnly={readOnly} change={next=>routes.set('in/'+key,next)}/>
    </div>}
    {assetKey&&<ItemDiscussionSources {...sources}/>}
    <RecentMessages key={JSON.stringify(scope)}>{rows.length>limit&&<button type="button" className="thread-load" onClick={()=>showMore(limit+30)}>Show earlier messages</button>}
    {key&&<SharedDiscussion key={JSON.stringify([key,inbox,sourceCard?.card])} assetKey={key} receive={inbox} card={sourceCard?.card} localThreads={rows.map(t=>t.id)}/>}
    {key&&q.teamInbox&&<TeamMessages key={key} assetKey={key}/>}
    {visible.map(thread=>{
      const event=rootEvents.get(thread.id)
      if(!event)return null
      const isReplyLink=scope.kind==='asset'&&thread.replies.length>0&&thread.assetKey!==scope.assetKey&&
        !linkedMessageRefs(doc,thread.root.id,thread.root.body).some(ref=>ref.kind==='asset'&&messageAssetKey(doc,ref.id)===scope.assetKey)&&
        thread.replies.some(reply=>linkedMessageRefs(doc,reply.id,reply.body).some(ref=>ref.kind==='asset'&&messageAssetKey(doc,ref.id)===scope.assetKey))
      return <ChatEvent key={thread.id} doc={doc} me={me} event={event} readOnly={readOnly} selected={target===thread.id} initialReplies={isReplyLink||target===thread.id}
        onRead={()=>seen(thread.id)} onOpen={navigation.onThread?()=>{seen(thread.id);navigation.onThread?.(event.id)}:undefined} onItem={key=>navigation.onItem?.(key)}
        onPassage={navigation.onPassage} onImage={setView}/>
    })}</RecentMessages>
    {!readOnly&&teamOnly&&<Composer key={JSON.stringify(post)} label="Team message" submit={(body,refs,images)=>{
      // No document, task, mentions or local thread for a team-only message.
      if(process.env.KHP_AUTH)return q.discuss(key,body,'team:'+crypto.randomUUID(),images,post,sourceCard)
      void q.discuss(key,body,'team:'+crypto.randomUUID(),images,post,sourceCard)
      return true
    }}/>}
    {!readOnly&&!teamOnly&&<Composer doc={doc} me={me} assetKey={scope.kind==='asset'?scope.assetKey:undefined}
      label="Message" draftId={JSON.stringify(scope)}
      submit={(body,refs,images)=>{
        if(useItemRoutes&&!projectCard&&JSON.stringify(linked())!==JSON.stringify(post))return false
        const id=postBoardThread(doc,scope,body,me,refs,images)
        if(id&&key)void q.discuss(key,body,id,images,post,sourceCard)
        return id
      }}/>}
    {readOnly&&!rows.length&&<p className="threads-empty">No messages yet.</p>}
    {image&&<ImageViewer image={image} close={()=>setView('')}/>}
  </div>
}
export function ItemDiscussion({doc,assetKey,me,readOnly}:{doc:Y.Doc;assetKey:string;me:Writer;readOnly:boolean}){
  const [open,setOpen]=useState(false)
  return <details className="item-discussion" onToggle={e=>setOpen(e.currentTarget.open)}><summary><MessageSquare size={15}/>Discussion<ChevronDown size={14}/></summary>
    {open&&<ScopeMessages key={assetKey} doc={doc} scope={{kind:'asset',assetKey}} me={me} readOnly={readOnly}/>}</details>
}

function TeamMessages({assetKey}){
  const q=parent.qStudio
  const key=JSON.stringify(['khp/receive',q.documentKey,assetKey])
  const [team,choose]=useState(()=>{try{return localStorage.getItem(key)||''}catch{return ''}})
  const [channels,refresh]=useState(q.teamInbox)
  useEffect(()=>{
    const update=()=>refresh(q.teamInbox())
    parent.addEventListener('assign46',update)
    return ()=>parent.removeEventListener('assign46',update)
  },[q])
  const selected=channels.find(t=>t.id===team)
  if(!channels.length)return null
  return <div className="discussionRoutes">
    <label>Team messages <select value={selected?.id||''} aria-label="Receive from team" onChange={e=>{
      choose(e.target.value)
      try{localStorage.setItem(key,e.target.value)}catch{/* The active selection remains usable. */}
    }}><option value="">Off</option>{channels.map(t=><option key={t.id} value={t.id}># {t.name}</option>)}</select></label>
    {selected&&<><small>Only you see this feed here. Comments stay on the selected posting route.</small>
      <div className="dsDiscussion">{selected.posts.length?selected.posts.map(m=><div key={m.id}><strong>{m.by}</strong> {m.text}</div>):<small>No team messages yet.</small>}</div>
    </>}
  </div>
}
function SharedDiscussion({assetKey,receive,card,localThreads}){
 const read=()=>parent.qStudio.log(assetKey,receive,card,localThreads)
 const [list,update]=useState(read)
 useEffect(()=>{
   const refresh=()=>update(read())
   refresh()
   const id=setInterval(refresh,2500)
   parent.addEventListener('assign46',refresh)
   return()=>{clearInterval(id);parent.removeEventListener('assign46',refresh)}
 },[assetKey,card,JSON.stringify(receive),JSON.stringify(localThreads)])
 return list.length?<div className="dsDiscussion">{list.map(m=><div key={m.id}><strong>{m.by}</strong> {m.text}{m.channel&&<small> · {m.channel}</small>}</div>)}</div>:null
}

function RouteRow({label,values,change,readOnly,manage}){
 const channels=parent.qStudio.discussionChannels().filter(n=>!values.includes(n))
 return <div><b>{label}</b>{values.map(n=><button key={n} type="button" disabled={readOnly} onClick={()=>manage?manage():change(values.filter(v=>v!==n))}>#{n}{!manage&&!readOnly?' ×':''}</button>)}
 {!readOnly&&(manage?<button type="button" onClick={manage} aria-label={label+' another thread'}>＋</button>:<label>＋<select aria-label={label+' another thread'} value="" onChange={e=>{if(e.target.value)change([...values,e.target.value])}}><option value="">Choose thread</option>{channels.map(n=><option key={n} value={n}>#{n}</option>)}</select></label>)}</div>
}
