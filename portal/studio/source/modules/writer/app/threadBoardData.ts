import * as Y from 'yjs'
import type {Writer} from './revisions'
import {editorOrigin,orderedBlocks} from './model'
import {artNotes,artReplies,discussionImageId,postArtNote,postArtReply,resolveArtNote,resolvedArt} from './artFeedbackData'
import {captureFeedbackAnchor,feedbackThreads,postReply,postThread,setThreadResolved,isFeedbackImage,saveMessageImages,type DraftImage,type FeedbackImage,type FeedbackMessage} from './feedback'
import {artworkById,imagesFor,sceneKey,visualInventory,type ImageRef} from './visualAssets'
import {dreamReferencesFor} from './dreamReferences'
import {artworkChanges,artworkUploads,threadProjectId,writableDiscussion} from './threadActors'
import {canonicalOwnerKey} from './catalog'
import {linkPostedImages,messagePhotoRefs} from './messageArtwork'
import {conversationTask,conversationTasks,taskItemIds,messageTargetsWriter} from './conversationTasks'
import {groupLabel,groupsForActivity,groupsForUploads,joinedAt} from './messageGroups'
import {addItemTagRefs,linkedMessageRefs,rememberItemTags} from './itemHashtags'
import {cellValue} from './sheetData'
import {messageAssetId,messageAssetKey,setMessageRefs,type MessageRef} from './messageReferenceData'
export {registerThreadActor} from './threadActors'

export type ThreadScope={kind:'project';groupId?:string;boardCardId?:string}|{kind:'asset';assetKey:string}|{kind:'scene';sceneId:string}|{kind:'image';imageId:string;sceneId?:string}
export type BoardMessage={id:string;body:string;author:string;authorId:string;createdAt:string;images:DraftImage[]}
export type BoardThread={id:string;kind:ThreadScope['kind']|'script'|'note';groupId?:string;boardCardId?:string;assetKey?:string;imageId?:string;sceneId?:string;blockId?:string;upload?:boolean;resolved:boolean;root:BoardMessage;replies:BoardMessage[]}
export type BoardActivity={id:string;kind:'post'|'reply'|'upload'|'update';taskId?:string;messageId?:string;author:string;authorId:string;createdAt:string;body:string;threadId?:string;assetKey?:string;imageId?:string;sceneId?:string;artworkAttached?:boolean;mine:boolean;notification:boolean;reason?:'assignment'|'mention'|'reply'|'artwork'|'group'|'item';groups:string[];read:boolean}

const roots=(doc:Y.Doc)=>doc.getMap<Y.Map<unknown>>('boardDiscussions')
const replies=(doc:Y.Doc)=>doc.getMap<BoardMessage&{thread:string}>('boardDiscussionReplies')
const receipts=(doc:Y.Doc)=>doc.getMap<boolean>('boardReadReceipts')
const attachments=(doc:Y.Doc)=>doc.getMap<FeedbackImage>('feedbackAttachments')
const value=(row:Y.Map<unknown>,key:string)=>String(row.get(key)||'')
const normal=(s:string)=>s.trim().toLowerCase()
const iso=(time:number)=>time>0&&Number.isFinite(time)&&time<8640000000000000?new Date(time).toISOString():''
const order=(a:{createdAt:string;id:string},b:{createdAt:string;id:string})=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id)
function newMessage(body:string,writer:Writer):BoardMessage{
  return {id:crypto.randomUUID(),body:body.trim(),author:writer.name,authorId:writer.id,createdAt:new Date().toISOString(),images:[]}
}
const scriptMessage=(message:FeedbackMessage):BoardMessage=>({...message,authorId:message.authorId||message.authorEmail||''})
function artMessage(id:string,row:{body:string;author:string;writer?:string;time:string}):BoardMessage{
  return {id,author:row.author||'Writer',authorId:row.writer||'',createdAt:typeof row.time==='number'?iso(row.time):row.time||'',body:row.body||'',images:[]}
}
export function isMine(row:{authorId:string;author:string},me:Writer){
  return row.authorId?normal(row.authorId)===normal(me.id):me.id.startsWith('local:')&&!!row.author&&normal(row.author)===normal(me.name)
}

type Picture={image:ImageRef;authorId:string;author:string;time:number;sceneId?:string;attachment?:boolean}
type Cache={threads?:BoardThread[];byThread?:Map<string,BoardThread>;byMessage?:Map<string,BoardThread>;pictures?:Map<string,Picture>;activity:Map<string,BoardActivity[]>;scopes:Map<string,BoardThread[]>;listeners:Set<()=>void>}
const caches=new WeakMap<Y.Doc,Cache>()
const discussionFields=new Set(['discussionRouting','notes','noteReplies','feedbackAttachments','artBoardNotes','artFeedbackReplies','artFeedbackResolved','boardDiscussions','boardDiscussionReplies','referenceGallery','referencePrimary','referenceStages','referenceImageTitles','propImages','sceneImages','dreamReferences','artworkUploads','artworkChanges','artworkBindings','meta','blockOrder','sheetItems','breakdownTags','productionSceneLinks','referenceStageOrder','choiceAliases','sceneOmissions'])
for(const name of ['messagingGroups','messagingMembers','messagingGroupRules','messagingGroupRuleEntries','messagingSpaces','messagePhotoLinks','itemDepartments','breakdownCategories','departmentNames','removedDepartments','artworkDepartments','messageReferences','messageAssetTargets','selectedMessageMentions','conversationTasks','conversationTaskCompletion','messageItemRecipients','messageItemTags','propNames','propTerms','sceneCast','list.Character','list.Location'])discussionFields.add(name)
function state(doc:Y.Doc){
  let saved=caches.get(doc)
  if(saved)return saved
  const cache:Cache={activity:new Map(),scopes:new Map(),listeners:new Set()}
  caches.set(doc,cache)
  doc.on('afterTransaction',(tx:Y.Transaction)=>{
    if(!tx.changed.size)return
    let rebuild=false,receipt=false,scopeDirty=false
    const shared=new Map([...doc.share].map(([name,type])=>[type,name]))
    for(const [type,keys] of tx.changed){
      let root=type
      while(root.parent)root=root.parent
      const name=shared.get(root)
      if(name&&discussionFields.has(name)){rebuild=true;break}
      if(name==='boardReadReceipts')receipt=true
      if(name==='blocks'){
        if(type===root||keys.has('type')||keys.has('id')||keys.has('orderToken')){rebuild=true;break}
        scopeDirty=true
      }
    }
    if(rebuild){cache.threads=undefined;cache.byThread=undefined;cache.byMessage=undefined;cache.pictures=undefined;cache.activity.clear()}
    if(receipt)cache.activity.clear()
    const scopesWereOpen=scopeDirty&&cache.scopes.size>0
    if(rebuild||scopeDirty)cache.scopes.clear()
    if(rebuild||receipt||scopesWereOpen)for(const listener of cache.listeners)listener()
  })
  return cache
}
export function subscribeBoard(doc:Y.Doc,notify:()=>void){
  const {listeners}=state(doc);listeners.add(notify)
  return ()=>{listeners.delete(notify)}
}

function pictureIndex(doc:Y.Doc){
  const cache=state(doc)
  if(cache.pictures)return cache.pictures
  const entries=new Map<string,Picture>()
  const add=(image:ImageRef,row?:Y.Map<unknown>,sceneId?:string)=>{
    entries.set(image.id,{image,author:row?value(row,'uploaderName'):'',authorId:row?value(row,'uploaderId'):'',time:image.added,sceneId})
  }
  const art=doc.getMap<Y.Map<unknown>>('referenceGallery')
  for(const image of artworkById(doc).values()){
    let category='',key=''
    try{[category,key]=JSON.parse(image.owner)}catch{}
    add(image,art.get(image.id),category==='Scene'&&!key.startsWith('@')?key:undefined)
  }
  const dreams=doc.getMap<Y.Map<unknown>>('dreamReferences')
  for(const image of dreamReferencesFor(doc))if(!art.has(image.id))add(image,dreams.get(image.id),image.scene||undefined)
  for(const image of attachments(doc).values()){
    const picture={image:{...image,owner:'feedback',stage:'',added:image.added},author:image.author,authorId:image.authorId||'',time:image.added,attachment:true}
    if(!entries.has(image.id))entries.set(image.id,picture)
    if(image.sourceImageId&&!entries.has(image.sourceImageId))entries.set(image.sourceImageId,{...picture,image:{...picture.image,id:image.sourceImageId}})
  }
  cache.pictures=entries;return entries
}
export function discussionImage(doc:Y.Doc,id:string){return pictureIndex(doc).get(discussionImageId(doc,id))?.image||pictureIndex(doc).get(id)?.image}
function discussionAsset(owner?:string){
  if(!owner||owner==='@dream'||owner==='feedback'||owner===sceneKey('@project-mood-board'))return undefined
  return owner
}
// Variations have their own gallery, but their upload belongs to the parent production item.
function artworkOwner(owner:string|undefined,pictures:Map<string,Picture>){
  const visited=new Set<string>()
  while(owner&&!visited.has(owner)){
    visited.add(owner)
    try{
      const [type,id]=JSON.parse(owner)
      if(type==='Scene'&&typeof id==='string'&&id.startsWith('@artwork-versions:')){
        owner=pictures.get(id.slice('@artwork-versions:'.length))?.image.owner
        continue
      }
    }catch{}
    return discussionAsset(owner)
  }
}
const uploadRoot=(image:string)=>'upload.'+image
function sceneIndex(doc:Y.Doc){
  const result=new Map<string,string>()
  let scene=''
  for(const block of orderedBlocks(doc)){const id=block.get('id');if(block.get('type')==='Scene Heading')scene=id;if(scene)result.set(id,scene)}
  return result
}

export function boardThreads(doc:Y.Doc):BoardThread[]{
  const cache=state(doc)
  if(cache.threads)return cache.threads
  const result:BoardThread[]=[],scenes=sceneIndex(doc)
  for(const note of feedbackThreads(doc,true)){
    if(!note.sceneDiscussion)continue
    const blockId=note.source.selection?.blockId
    result.push({id:'script:'+note.id,kind:note.sceneDiscussion?'scene':'script',blockId,sceneId:blockId?scenes.get(blockId):undefined,resolved:note.resolved,root:scriptMessage(note),replies:note.replies.map(scriptMessage).sort(order)})
  }
  const groups=new Map<string,BoardMessage[]>()
  function append(thread:string,message:BoardMessage){const list=groups.get(thread)||[];list.push(message);groups.set(thread,list)}
  const messageImages=new Map<string,DraftImage[]>()
  for(const image of attachments(doc).values()){
    const rows=messageImages.get(image.messageId)||[]
    const current=artworkById(doc).get(image.sourceImageId||image.id)
    rows.push(current?{...image,src:current.src,name:current.title?.trim()||current.name}:image);messageImages.set(image.messageId,rows)
  }
  for(const [id,row] of artReplies(doc))append('art:'+row.thread,artMessage(id,row))
  const pictures=pictureIndex(doc)
  const notes=artNotes(doc),uploads=artworkUploads(doc)
  for(const note of notes.values()){
    const imageId=note.image&&discussionImageId(doc,note.image),picture=imageId?pictures.get(imageId):undefined
    const id='art:'+note.id
    result.push({id,kind:imageId?'image':'note',sceneId:note.scene||picture?.sceneId,imageId,upload:!!imageId&&note.id===uploadRoot(imageId),assetKey:artworkOwner(picture?.image.owner||(imageId?uploads.get(imageId)?.assetKey:undefined),pictures),
      resolved:!!resolvedArt(doc).get(note.id),root:artMessage(note.id,note),replies:(groups.get(id)||[]).sort(order)})
  }
  // Use the upload's persistent ID as a shared root. Opening the feed never writes a post.
  for(const [imageId,picture] of pictures){
    const upload=uploads.get(imageId),key=uploadRoot(imageId)
    if(upload?.sourceImageId||upload?.messageId||picture.attachment||notes.has(key))continue
    const id='art:'+key
    result.push({id,kind:'image',imageId,upload:true,assetKey:artworkOwner(picture.image.owner,pictures),sceneId:picture.sceneId||upload?.sceneId,
      resolved:!!resolvedArt(doc).get(key),root:{id:key,body:'Uploaded '+(upload?.name||picture.image.name||'artwork'),author:upload?.author||picture.author,
        authorId:upload?.authorId||picture.authorId,createdAt:iso(upload?.added??picture.time),images:[]},
      replies:(groups.get(id)||[]).sort(order)})
  }
  for(const row of replies(doc).values())append('board:'+row.thread,{...row})
  for(const [key,row] of roots(doc)){
    const id='board:'+key
    result.push({id,kind:value(row,'kind')==='asset'?'asset':'project',groupId:value(row,'groupId')||undefined,boardCardId:value(row,'boardCardId')||undefined,assetKey:value(row,'assetKey')||undefined,resolved:!!row.get('resolved'),
      root:{id:key,author:value(row,'author'),authorId:value(row,'authorId'),body:value(row,'body'),createdAt:value(row,'createdAt'),images:[]},replies:(groups.get(id)||[]).sort(order)})
  }
  for(const thread of result)if(thread.kind!=='script'&&thread.kind!=='scene'){
    for(const msg of [thread.root,...thread.replies])if(messageImages.has(msg.id))msg.images=messageImages.get(msg.id)!
  }
  result.sort((a,b)=>order(b.replies.at(-1)||b.root,a.replies.at(-1)||a.root))
  cache.threads=result;cache.byThread=new Map(result.map(t=>[t.id,t]))
  cache.byMessage=new Map(result.flatMap(t=>[t.root,...t.replies].map(message=>[message.id,t] as const)));return result
}
export function threadForMessage(doc:Y.Doc,id:string){boardThreads(doc);return state(doc).byMessage?.get(id)}
export function boardThread(doc:Y.Doc,id:string){boardThreads(doc);return state(doc).byThread!.get(id)}
// A photo first posted in a message keeps that conversation in its gallery and image viewer.
export function imageMessageThread(doc:Y.Doc,imageId:string){
  const id=discussionImageId(doc,imageId),gallery=doc.getMap<Y.Map<unknown>>('referenceGallery')
  const origin=String(gallery.get(id)?.get('attachmentSourceId')||id)
  const message=attachments(doc).get(origin)?.messageId
  if(!message)return undefined
  boardThreads(doc);return state(doc).byMessage?.get(message)
}
export function threadsForScope(doc:Y.Doc,scope:ThreadScope){
  const cache=state(doc),key=JSON.stringify(scope),saved=cache.scopes.get(key)
  if(saved)return saved
  const all=boardThreads(doc)
  let result:BoardThread[]
  const references=(t:BoardThread,matches:(ref:MessageRef)=>boolean)=>[t.root,...t.replies].some(message=>
    linkedMessageRefs(doc,message.id,message.body).some(matches)||message.images.some(file=>matches({kind:'image',id:file.sourceImageId||file.id})||messagePhotoRefs(doc,file.sourceImageId||file.id).some(matches)))||!!t.imageId&&messagePhotoRefs(doc,t.imageId).some(matches)
  if(scope.kind==='project')result=all.filter(t=>t.kind==='project'&&(!scope.boardCardId||scope.boardCardId===t.boardCardId)&&(!scope.groupId||scope.groupId===t.groupId))
  else if(scope.kind==='image'){const image=discussionImageId(doc,scope.imageId);result=all.filter(t=>t.imageId===image||references(t,ref=>ref.kind==='image'&&discussionImageId(doc,ref.id)===image))}
  else if(scope.kind==='asset'){
    const key=canonicalOwnerKey(scope.assetKey),images=new Set(imagesFor(doc,key).map(i=>i.id))
    result=all.filter(t=>t.assetKey===key||!!t.imageId&&images.has(t.imageId)||references(t,ref=>ref.kind==='asset'&&messageAssetKey(doc,ref.id)===key||ref.kind==='image'&&images.has(discussionImageId(doc,ref.id))))
  }else{
    const items=visualInventory(doc).byScene.get(scope.sceneId)||[],keys=new Set(items.map(i=>i.key))
    const images=new Set(items.flatMap(item=>imagesFor(doc,item.key).map(im=>im.id)))
    const scenes=sceneIndex(doc)
    result=all.filter(t=>t.sceneId===scope.sceneId||!!t.assetKey&&keys.has(t.assetKey)||!!t.imageId&&images.has(t.imageId)||references(t,ref=>ref.kind==='passage'&&scenes.get(ref.id)===scope.sceneId||ref.kind==='asset'&&keys.has(messageAssetKey(doc,ref.id))||ref.kind==='image'&&images.has(discussionImageId(doc,ref.id))))
  }
  cache.scopes.set(key,result);return result
}
function attachmentTargets(doc:Y.Doc,refs:MessageRef[],scope:ThreadScope,thread?:BoardThread){
  const targets=[...refs]
  if(targets.some(ref=>ref.kind==='asset'))return targets
  if(scope.kind==='asset')targets.push({kind:'asset',id:messageAssetId(doc,scope.assetKey)})
  if(scope.kind==='image')targets.push(...messagePhotoRefs(doc,scope.imageId).filter(ref=>ref.kind==='asset'))
  if(thread&&!targets.some(ref=>ref.kind==='asset')){
    for(const message of [thread.root,...thread.replies].reverse()){
      const related=linkedMessageRefs(doc,message.id,message.body)
      for(const file of message.images)related.push(...messagePhotoRefs(doc,file.sourceImageId||file.id))
      const owners=related.filter(ref=>ref.kind==='asset')
      if(owners.length){targets.push(...owners);break}
    }
  }
  if(scope.kind==='project'&&scope.groupId&&!targets.some(ref=>ref.kind==='asset')){
    const owners=new Set(groupsForUploads(doc).filter(rule=>rule.id===scope.groupId).map(rule=>rule.assetKey))
    const [owner]=owners
    if(owners.size===1&&owner)targets.push({kind:'asset',id:messageAssetId(doc,owner)})
  }
  return targets
}
function attachBoardImages(doc:Y.Doc,id:string,files:DraftImage[],me:Writer,refs:MessageRef[]){
  for(const file of files){
    // Keep each photo in its own update so large multi-image replies fit the collaboration transport.
    doc.transact(()=>{saveMessageImages(doc,id,[file],me);linkPostedImages(doc,id,[file],refs,me)},editorOrigin)
  }
}
// Capture who was responsible at posting time; reassigning a prop does not notify its new owner about old messages.
function rememberItemRecipients(doc:Y.Doc,messageId:string,targets:MessageRef[]){
  const recipients=new Set<string>()
  for(const ref of targets){
    if(ref.kind!=='asset')continue
    const assigned=normal(cellValue(doc,messageAssetKey(doc,ref.id),'Assigned to'))
    if(assigned)recipients.add(assigned)
  }
  if(recipients.size)doc.getMap<string[]>('messageItemRecipients').set(messageId,[...recipients])
}
export function postBoardThread(doc:Y.Doc,scope:ThreadScope,body:string,writer:Writer,refs:MessageRef[]=[],images:DraftImage[]=[]){
  const files=images.filter(isFeedbackImage)
  if((!body.trim()&&!refs.length&&!files.length)||!writableDiscussion(doc,writer))return null
  if(scope.kind==='project'&&scope.boardCardId&&!scope.groupId){
    const linked=doc.getMap<string>('listChannel').get(scope.boardCardId)
    if(linked&&groupLabel(doc,linked))scope={...scope,groupId:linked}
  }
  if(scope.kind==='project'&&scope.groupId&&!groupLabel(doc,scope.groupId))return null
  const tagged=addItemTagRefs(doc,body,refs);refs=tagged.refs
  const targets=attachmentTargets(doc,refs,scope)
  function remember(id:string){
    if(refs.length){setMessageRefs(doc,id,refs);rememberItemTags(doc,id,tagged.tags)}
    rememberItemRecipients(doc,id,targets)
  }
  const text=body.trim()||(refs.length?'Shared a reference':files.length===1?'Shared an image':'Shared images')
  if(scope.kind==='image'){
    if(!discussionImage(doc,scope.imageId))return null
    const id=postArtNote(doc,scope.imageId,scope.sceneId||'',text,writer)
    if(id)remember(id)
    if(id)attachBoardImages(doc,id,files,writer,targets)
    return id?'art:'+id:null
  }
  if(scope.kind==='scene'){
    if(!visualInventory(doc).items.has(sceneKey(scope.sceneId)))return null
    const id=postThread(doc,captureFeedbackAnchor(doc,{blockId:scope.sceneId}),text,{...writer,email:writer.id.includes('@')?writer.id:''},files,true)
    if(id)remember(id)
    if(id)linkPostedImages(doc,id,files,refs,writer)
    return id?'script:'+id:null
  }
  const assetKey=scope.kind==='asset'?canonicalOwnerKey(scope.assetKey):''
  if(scope.kind==='asset'&&!visualInventory(doc).items.has(assetKey))return null
  const message=newMessage(body,writer),row=new Y.Map<unknown>()
  doc.transact(()=>{
    for(const [key,val] of Object.entries(message))if(key!=='images')row.set(key,val)
    row.set('kind',scope.kind);if(assetKey)row.set('assetKey',assetKey)
    if(scope.kind==='project'&&scope.groupId)row.set('groupId',scope.groupId)
    if(scope.kind==='project'&&scope.boardCardId)row.set('boardCardId',scope.boardCardId)
    remember(message.id)
    roots(doc).set(message.id,row)
  },editorOrigin)
  attachBoardImages(doc,message.id,files,writer,targets)
  return 'board:'+message.id
}
function storeUploadRoot(doc:Y.Doc,thread:BoardThread){
  if(!thread.upload||!thread.imageId||artNotes(doc).has(thread.root.id))return
  const {id,body,author,authorId,createdAt}=thread.root
  artNotes(doc).set(id,{id,body,author,writer:authorId,time:createdAt,image:thread.imageId,scene:thread.sceneId||'',whole:true,x:.5,y:.5})
}
export function replyToBoardThread(doc:Y.Doc,id:string,body:string,writer:Writer,refs:MessageRef[]=[],images:DraftImage[]=[],onStored?:(id:string)=>void){
  const files=images.filter(isFeedbackImage)
  if((!body.trim()&&!refs.length&&!files.length)||!writableDiscussion(doc,writer))return false
  const thread=boardThread(doc,id)
  if(!thread||thread.resolved)return false
  const key=thread.root.id
  const tagged=addItemTagRefs(doc,body,refs);refs=tagged.refs
  const scope:ThreadScope=thread.assetKey?{kind:'asset',assetKey:thread.assetKey}:thread.imageId?{kind:'image',imageId:thread.imageId}:{kind:'project',groupId:thread.groupId}
  const targets=attachmentTargets(doc,refs,scope,thread)
  let replyId=''
  const remember=(messageId:string)=>{replyId=messageId;if(refs.length){setMessageRefs(doc,messageId,refs);rememberItemTags(doc,messageId,tagged.tags)}rememberItemRecipients(doc,messageId,targets);onStored?.(messageId)}
  const text=body.trim()||(refs.length?'Shared a reference':files.length===1?'Shared an image':'Shared images')
  if(id.startsWith('script:')){
    const sent=postReply(doc,key,text,{...writer,email:writer.id.includes('@')?writer.id:''},files,remember)
    if(sent)linkPostedImages(doc,replyId,files,targets,writer)
    return sent
  }
  if(id.startsWith('art:')){
    doc.transact(()=>{storeUploadRoot(doc,thread);postArtReply(doc,key,text,writer,remember)},editorOrigin)
    if(replyId)attachBoardImages(doc,replyId,files,writer,targets)
    return !!replyId
  }
  if(!roots(doc).has(key)||roots(doc).get(key)?.get('resolved'))return false
  const message=newMessage(body,writer)
  doc.transact(()=>{replies(doc).set(message.id,{...message,thread:key});remember(message.id)},editorOrigin)
  attachBoardImages(doc,message.id,files,writer,targets)
  return true
}
export function resolveBoardThread(doc:Y.Doc,id:string,resolved:boolean){
  if(!writableDiscussion(doc))return false
  const thread=boardThread(doc,id)
  if(!thread)return false
  if(id.startsWith('script:')){setThreadResolved(doc,thread.root.id,resolved);return true}
  if(id.startsWith('art:')){doc.transact(()=>{storeUploadRoot(doc,thread);resolveArtNote(doc,thread.root.id,resolved)},editorOrigin);return true}
  doc.transact(()=>roots(doc).get(thread.root.id)?.set('resolved',resolved),editorOrigin)
  return true
}

const localReceipts=new Map<string,Set<string>>()
function localRead(doc:Y.Doc,writer:Writer){
  const key='cutroom.threadReads.'+JSON.stringify([threadProjectId(doc),normal(writer.id)])
  let saved=localReceipts.get(key)
  if(!saved){
    saved=new Set<string>()
    try{const stored=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(stored))for(const v of stored)if(typeof v==='string')saved.add(v)}catch{}
    localReceipts.set(key,saved)
  }
  return {key,saved}
}
export function boardActivity(doc:Y.Doc,writer:Writer):BoardActivity[]{
  const cache=state(doc),actorKey=JSON.stringify([threadProjectId(doc),writer.id,writer.name])
  const saved=cache.activity.get(actorKey)
  if(saved)return saved
  const result:BoardActivity[]=[],seen=receipts(doc),local=localRead(doc,writer).saved
  type Reason=BoardActivity['reason']
  type Event=Omit<BoardActivity,'mine'|'notification'|'read'|'groups'>
  const pictures=pictureIndex(doc),byAttached=new Map<string,BoardThread>()
  const uploads=artworkUploads(doc),rules=groupsForActivity(doc)
  const memberSince=new Map(rules.map(rule=>[rule.id,joinedAt(doc,rule.id,writer)]))
  const inventory=rules.length?visualInventory(doc).items:undefined
  function event(item:Event,reason?:Reason,explicitGroup?:string,related:string[]=[],attachedUpload=false){
    const matched=new Set<string>(explicitGroup?[explicitGroup]:[])
    const assets=new Set(related)
    if(item.assetKey)assets.add(item.assetKey)
    if(item.imageId)for(const ref of messagePhotoRefs(doc,item.imageId))if(ref.kind==='asset')assets.add(messageAssetKey(doc,ref.id))
    const categories=new Set([...assets].map(key=>inventory?.get(key)?.category).filter(Boolean))
    if(item.imageId){
      const category=doc.getMap<string>('artworkDepartments').get(item.imageId)||doc.getMap<Y.Map<unknown>>('dreamReferences').get(item.imageId)?.get('category')
      if(typeof category==='string'&&category)categories.add(category)
    }
    const feedback=item.kind==='post'||item.kind==='reply'
    // Uploaded attachments already have a visible message. Propagate that message once, along with its replies.
    const shadow=!feedback&&attachedUpload
    for(const rule of rules){
      if(item.taskId||shadow||!categories.has(rule.department)||rule.assetKey&&!assets.has(rule.assetKey))continue
      const fits=rule.event==='feedback'?feedback:!feedback||item.artworkAttached||rule.legacyArtworkFeedback&&item.threadId?.startsWith('art:')
      if(!fits)continue
      matched.add(rule.id)
      const joined=memberSince.get(rule.id)
      if(joined&&joined<=item.createdAt&&rule.since<=item.createdAt)reason||='group'
    }
    const mine=isMine(item,writer)
    result.push({...item,mine,reason,groups:[...matched],notification:!!reason&&!mine,read:local.has(item.id)||seen.has(JSON.stringify([normal(writer.id),item.id]))})
  }
  for(const thread of boardThreads(doc)){
    const fields={threadId:thread.id,assetKey:thread.assetKey,imageId:thread.imageId,sceneId:thread.sceneId}
    const picture=thread.imageId&&pictures.get(thread.imageId)
    let participates=!!picture&&isMine(picture,writer),joinedThroughPicture=Infinity
    const membership=thread.groupId&&joinedAt(doc,thread.groupId,writer)
    let previousOwners:string[]=thread.assetKey?[thread.assetKey]:[]
    for(const [index,message] of [thread.root,...thread.replies].entries()){
      const linked=linkedMessageRefs(doc,message.id,message.body)
      const linkedPictures=linked.flatMap(ref=>ref.kind==='image'?(pictures.get(discussionImageId(doc,ref.id))||[]):[])
      const files=message.images.map(file=>file.sourceImageId||file.id)
      const itemRefs=[...linked,...files.flatMap(id=>messagePhotoRefs(doc,id))]
      let owners=itemRefs.filter(ref=>ref.kind==='asset').map(ref=>messageAssetKey(doc,ref.id))
      for(const photo of linkedPictures)for(const ref of messagePhotoRefs(doc,photo.image.id))if(ref.kind==='asset')owners.push(messageAssetKey(doc,ref.id))
      if(owners.length)previousOwners=owners
      else owners=previousOwners
      if(index===0&&thread.upload)continue
      let reason:Reason
      if(conversationTask(doc,message.id)?.assignee.id.toLowerCase()===writer.id.toLowerCase())reason='assignment'
      else if(messageTargetsWriter(doc,message.id,message.body,writer))reason='mention'
      else if(index&&participates)reason='reply'
      else if(participates||linkedPictures.some(photo=>isMine(photo,writer))||Date.parse(message.createdAt)>=joinedThroughPicture)reason='artwork'
      else if(doc.getMap<string[]>('messageItemRecipients').get(message.id)?.some(target=>target===normal(writer.id)||target===normal(writer.name)))reason='item'
      else if(membership&&membership<=message.createdAt)reason='group'
      event({id:'message:'+JSON.stringify([thread.id,message.id]),kind:index?'reply':'post',messageId:message.id,...fields,
        imageId:files[0]||fields.imageId||linkedPictures[0]?.image.id,assetKey:owners[0]||fields.assetKey,artworkAttached:files.length>0,
        author:message.author,authorId:message.authorId,createdAt:message.createdAt,body:message.body||(linked.length?'Shared a reference':'Shared a picture')},reason,thread.groupId,owners)
      if(isMine(message,writer))participates=true
      for(const attachment of message.images){
        byAttached.set(attachment.id,thread)
        const entry=pictures.get(attachment.id)
        const source=attachment.sourceImageId&&pictures.get(attachment.sourceImageId)
        if(entry&&(isMine(entry,writer)||!!source&&isMine(source,writer)))joinedThroughPicture=Math.min(joinedThroughPicture,entry.time)
      }
    }
  }
  for(const [id,upload] of uploads){
    const picture=pictures.get(id),attached=byAttached.get(id)
    const linked=upload.sourceImageId?pictures.get(upload.sourceImageId):undefined
    event({id:'upload:'+id,kind:upload.sourceImageId?'update':'upload',author:upload.author,authorId:upload.authorId,createdAt:iso(upload.added),body:upload.sourceImageId?'Attached '+upload.name:upload.name,
      assetKey:artworkOwner(picture?.image.owner||upload.assetKey,pictures),imageId:upload.sourceImageId||id,sceneId:picture?.sceneId||upload.sceneId||attached?.sceneId,threadId:attached?.id||boardThread(doc,'art:'+uploadRoot(id))?.id},linked&&isMine(linked,writer)?'artwork':undefined,undefined,[],!!upload.messageId)
  }
  for(const [id,picture] of pictures){
    if(uploads.has(id))continue
    const attached=byAttached.get(id)
    if(picture.attachment&&!attached)continue
    const image=picture.image
    const linked=attachments(doc).get(id)?.sourceImageId
    const origin=linked&&pictures.get(linked)
    event({id:'upload:'+id,kind:linked?'update':'upload',author:picture.author,authorId:picture.authorId,createdAt:iso(picture.time),body:image.title?.trim()||image.name,
      assetKey:artworkOwner(image.owner,pictures),imageId:linked||id,sceneId:picture.sceneId||attached?.sceneId,threadId:attached?.id||boardThread(doc,'art:'+uploadRoot(id))?.id},origin&&isMine(origin,writer)?'artwork':undefined)
  }
  for(const [id,change] of artworkChanges(doc)){
    const picture=pictures.get(change.imageId)
    const original=uploads.get(change.imageId)
    event({id:'art-change:'+id,kind:'update',author:change.author,authorId:change.authorId,createdAt:change.createdAt,body:change.body,
      assetKey:discussionAsset(picture?.image.owner||original?.assetKey),sceneId:picture?.sceneId||original?.sceneId,imageId:change.imageId},(picture?isMine(picture,writer):original&&isMine(original,writer))?'artwork':undefined)
  }
  // Assigning work from an old message is new activity by the person making the
  // assignment, including when the recipient wrote the original message.
  for(const task of conversationTasks(doc)){
    if(!task.fromMessage)continue
    const thread=boardThread(doc,task.threadId)
    if(!thread)continue
    const owners=taskItemIds(task).map(id=>messageAssetKey(doc,id))
    event({id:'task:'+task.id,taskId:task.id,kind:'update',messageId:task.messageId,threadId:task.threadId,sceneId:thread.sceneId,
      assetKey:owners[0]||thread.assetKey,author:task.creator.name,authorId:task.creator.id,createdAt:task.createdAt,body:task.title},
      task.assignee.id.toLowerCase()===writer.id.toLowerCase()?'assignment':undefined,thread.groupId,owners)
  }
  result.sort((a,b)=>order(b,a))
  cache.activity.set(actorKey,result);return result
}
export function markBoardRead(doc:Y.Doc,writer:Writer,eventIds:string[]){
  const receiptsForWriter=receipts(doc),ids=new Set(eventIds.filter(id=>typeof id==='string'&&id))
  if(!ids.size)return
  if(writableDiscussion(doc,writer)){
    doc.transact(()=>{for(const id of ids){const key=JSON.stringify([normal(writer.id),id]);if(!receiptsForWriter.has(key))receiptsForWriter.set(key,true)}},'thread-read')
  }else{
    const {key,saved}=localRead(doc,writer)
    let changed=false
    for(const id of ids)if(!saved.has(id)){saved.add(id);changed=true}
    if(!changed)return
    try{localStorage.setItem(key,JSON.stringify([...saved]))}catch{}
    const cache=state(doc);cache.activity.clear();for(const listener of cache.listeners)listener()
  }
}

