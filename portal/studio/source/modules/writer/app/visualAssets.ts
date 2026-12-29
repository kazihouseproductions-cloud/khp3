import * as Y from 'yjs'
import {legacyListItem} from './boardListCatalog'
import {stampUpload,recordArtworkChange,writableDiscussion} from './threadActors'
import {dreamReferencesFor,dreamReferenceText,renameDreamReference,writeDreamCaption,removeDreamReference} from './dreamReferences'
import {artworkBindings,unlinkArtwork} from './artworkBindings'
import {choiceName} from './choiceNames'
import {assetsOf,propName,resolveAssetAnchor,type AssetAnchor,type Use} from './assets'
import {breakdownCategory,canonicalOwnerKey, catalog, nameRange, normalizedName, parseSceneHeading, removedEntries} from './catalog'
import {editorOrigin,orderedBlocks} from './model'
import {replaceSharedText} from './treatments'

export const imageOrigin=Symbol('reference edit')
export const stages = ['Concept','Colored','Done','Library']
export type Stage = string
type StageRecord={name:string;rank:number}
const stageStore=(doc:Y.Doc)=>doc.getMap<StageRecord>('referenceStages')
const stageKey=(name:string)=>name.trim().replace(/\s+/g,' ').toLowerCase()
export function stagesFor(doc:Y.Doc):string[]{
  // Resolve the original Final key so older projects retain its custom label and order.
  const ranks=new Map(stages.map((stage,rank)=>{
    const name=stage==='Done'?'Final':stage
    return [stageKey(name),{name,rank}]
  }))
  for(const [key,entry] of stageStore(doc))if(entry?.name&&Number.isFinite(entry.rank))ranks.set(key,entry)
  const resolved=new Map<string,StageRecord>()
  for(const item of ranks.values()){
    const name=choiceName(doc,'Stage',item.name)
    if(name&&(!resolved.has(stageKey(name))||stageKey(item.name)===stageKey(name)))resolved.set(stageKey(name),{name,rank:item.rank})
  }
  return [...resolved.values()].sort((a,b)=>a.rank-b.rank||a.name.localeCompare(b.name)).map(s=>s.name)
}
export function addStage(doc:Y.Doc,value:string){
  const name=choiceName(doc,'Stage',value.trim().replace(/\s+/g,' ').slice(0,64))
  if(!name)return ''
  const key=stageKey(name),existing=stagesFor(doc).find(s=>stageKey(s)===key)
  if(existing)return existing
  const rank=1+Math.max(stages.length-1,...[...stageStore(doc).values()].map(v=>v.rank))
  doc.transact(()=>stageStore(doc).set(key,{name,rank}),imageOrigin)
  return name
}
export function setStageOrder(doc:Y.Doc,names:string[]){
  doc.transact(()=>names.forEach((name,rank)=>stageStore(doc).set(stageKey(name),{name,rank})),imageOrigin)
}
export function moveStage(doc:Y.Doc,name:string,direction:-1|1){
  const names=stagesFor(doc),old=names.indexOf(name),target=old+direction
  if(old<0||target<0||target>=names.length)return
  names.splice(old,1);names.splice(target,0,name)
  setStageOrder(doc,names)
}
export type ImageRef = {id:string; owner:string; sourceOwner?:string; src:string; name:string; title?:string; assignedTo?:string; dueDate?:string; stage:Stage; added:number; revisedAt?:number; legacy?:boolean; preset?:boolean}
export type VisualAsset = {key:string; id:string; category:string; name:string; scenes:Set<string>; uses:Use[]}
export const assetKey = (category:string,id:string) => JSON.stringify([category,id])
export const namedKey = (category:string,name:string) => assetKey(category,normalizedName(name))
export const sceneKey = (id:string) => assetKey('Scene',id)
const pictures=(doc:Y.Doc)=>doc.getMap<Y.Map<unknown>>('referenceGallery')
const preferred=(doc:Y.Doc)=>doc.getMap<string>('referencePrimary')
const oldMap=(category:string)=>category==='Props'?'propImages':category==='Scene'?'sceneImages':null

function nextArtworkTime(doc:Y.Doc){
  // Consecutive uploads and replacements can share a wall-clock millisecond.
  let latest=0
  for(const row of pictures(doc).values())latest=Math.max(latest,Number(row.get('revisedAt'))||0,Number(row.get('added'))||0)
  return Math.max(Date.now(),latest+1)
}

function readImages(doc:Y.Doc) {
  const byOwner=new Map<string,ImageRef[]>(), ranked=stagesFor(doc)
  function add(row:ImageRef){
    if(row.src!=='/signal-still.webp' && !/^\/media\/[a-f0-9-]{36}$/i.test(row.src) && !/^data:image\/(?:jpeg|png|webp);base64,/i.test(row.src))return
    const owner=canonicalOwnerKey(row.owner)
    const label=choiceName(doc,'Stage',row.stage)||ranked[0]||'Concept'
    const stage=ranked.find(stage=>stageKey(stage)===stageKey(label))||label
    const list=byOwner.get(owner)||[];list.push({...row,owner,stage});byOwner.set(owner,list)
  }
  for(const [id,p] of pictures(doc)) {
    const stage=p.get('stage') as Stage,title=readImageTitle(doc,id)
    add({id,owner:String(p.get('owner')),src:String(p.get('src')||doc.getMap<{src:string}>('feedbackAttachments').get(String(p.get('attachmentSourceId')||''))?.src||''),name:title?.trim()||String(p.get('name')||'Reference'),...(title!==undefined?{title}:{}),assignedTo:choiceName(doc,'Assigned to',String(p.get('assignedTo')||'')),dueDate:String(p.get('dueDate')||''),stage:typeof stage==='string'&&stage.trim()?stage:'Concept',added:Number(p.get('added'))||0,revisedAt:Number(p.get('revisedAt'))||Number(p.get('added'))||0})
  }
  for(const category of ['Props','Scene']){
    for(const [id,src] of doc.getMap<string>(oldMap(category)!)){
      const owner=assetKey(category,id)
      add({id:'legacy:'+owner,owner,src,name:'Original reference',stage:'Concept',added:0,legacy:true})
    }
  }
  const meta=doc.getMap('meta')
  if(meta.get('reference')==='signal' && !meta.get('signalReferenceIntegrated') && !pictures(doc).has('signal-tower-still')){
    const heading=orderedBlocks(doc).find(b=>b.get('id')==='signal-scene-1'&&b.get('type')==='Scene Heading')
    const location=heading && nameRange(heading.get('text').toString(),'Location').name
    if(location)add({id:'signal-original-still',owner:namedKey('Locations',location),src:'/signal-still.webp',name:'Radio tower at dusk',stage:'Concept',added:0,preset:true})
  }
  const sources=new Map<string,ImageRef>()
  for(const list of byOwner.values())for(const ref of list)sources.set(ref.id,ref)
  const links=artworkBindings(doc)
  if([...links.values()].some(b=>!sources.has(b.imageId)))for(const dream of dreamReferencesFor(doc))sources.set(dream.id,dream)
  for(const binding of links.values()){
    const source=sources.get(binding.imageId),owner=canonicalOwnerKey(binding.owner)
    if(source&&!byOwner.get(owner)?.some(r=>r.id===source.id))add({...source,owner,sourceOwner:source.owner})
  }
  for(const [owner,rows] of byOwner){
    const primary=primaryId(doc,owner),byStage=coverOrder(doc,owner)==='stage'
    rows.sort((a,b)=>Number(b.id===primary)-Number(a.id===primary)||(byStage?ranked.indexOf(b.stage)-ranked.indexOf(a.stage):0)||(b.revisedAt??b.added)-(a.revisedAt??a.added)||b.id.localeCompare(a.id))
  }
  return byOwner
}

function cached<T>(read:(doc:Y.Doc)=>T) {
  const memo=new WeakMap<Y.Doc,{value?:T}>()
  return (doc:Y.Doc)=>{
    let cache=memo.get(doc)
    if(!cache){const entry:{value?:T}={};cache=entry;memo.set(doc,entry);doc.on('beforeObserverCalls',(t:Y.Transaction)=>{if(t.changed.size)entry.value=undefined})}
    return cache.value ||= read(doc)
  }
}
export const imagesByOwner=cached(readImages)
export const artworkById=cached((doc:Y.Doc)=>{
  const byId=new Map<string,ImageRef>(dreamReferencesFor(doc).map(image=>[image.id,image]))
  for(const list of imagesByOwner(doc).values())for(const ref of list)if(!ref.sourceOwner)byId.set(ref.id,ref)
  return byId
})
const noImages:ImageRef[]=[]
export const imagesFor=(doc:Y.Doc,key:string)=>imagesByOwner(doc).get(canonicalOwnerKey(key))||noImages
export const assetCover=(doc:Y.Doc,key:string):ImageRef|undefined=>coverOrder(doc,key)==='none'?undefined:imagesFor(doc,key)[0]
export function coverOrder(doc:Y.Doc,key:string):'latest'|'stage'|'none'{
  if(doc.getMap('referenceCoverOrder').get(canonicalOwnerKey(key))==='none')return 'none'
  return doc.getMap('referenceCoverOrder').get(canonicalOwnerKey(key))==='stage'?'stage':'latest'
}
export function setCoverOrder(doc:Y.Doc,key:string,order:'latest'|'stage'|'none'){
  const owner=canonicalOwnerKey(key)
  doc.transact(()=>{
    setPrimary(doc,owner,'')
    doc.getMap<string>('referenceCoverOrder').set(owner,order)
  },imageOrigin)
}
export function primaryId(doc:Y.Doc,key:string){
  const owner=canonicalOwnerKey(key), choices=preferred(doc), direct=choices.get(owner)
  if(direct)return direct
  for(const [old,id] of choices)if(canonicalOwnerKey(old)===owner)return id
  return ''
}
export function setPrimary(doc:Y.Doc,key:string,id:string){
  const owner=canonicalOwnerKey(key)
  // An upload and its primary choice may be committed together, before the read cache refreshes.
  if(id && canonicalOwnerKey(String(pictures(doc).get(id)?.get('owner')||''))!==owner && ![...artworkBindings(doc).values()].some(b=>b.owner===owner&&b.imageId===id) && !imagesFor(doc,key).some(r=>r.id===id))return
  doc.transact(()=>{for(const k of [...preferred(doc).keys()])if(k!==owner&&canonicalOwnerKey(k)===owner)preferred(doc).delete(k)
    if(id){preferred(doc).set(owner,id);if(coverOrder(doc,key)==='none')doc.getMap('referenceCoverOrder').delete(owner)}else preferred(doc).delete(owner)},imageOrigin)
}
export function storeImage(doc:Y.Doc,owner:string,src:string,name:string,stage:Stage){
  if(!writableDiscussion(doc))throw Error('Editing is unavailable.')
  const id=crypto.randomUUID(), row=new Y.Map<unknown>()
  doc.transact(()=>{
    const added=nextArtworkTime(doc),key=canonicalOwnerKey(owner)
    Object.entries({owner:key,src,name,stage:addStage(doc,stage)||stagesFor(doc)[0]||'Concept',added}).forEach(([k,v])=>row.set(k,v))
    stampUpload(doc,row,id,name,added,key)
    row.set('titleText',new Y.Text());row.set('captionText',new Y.Text())
    pictures(doc).set(id,row)
  },imageOrigin)
  return id
}
// A message already stores the image bytes. The gallery can reuse them and the original photo ID.
export function registerAttachmentArtwork(doc:Y.Doc,id:string,attachmentId:string,owner:string){
  if(!writableDiscussion(doc))return false
  const gallery=pictures(doc),uploads=doc.getMap<import('./threadActors').ArtworkUpload>('artworkUploads')
  if(gallery.has(id)||artworkById(doc).has(id))return true
  const file=doc.getMap<import('./feedback').FeedbackImage>('feedbackAttachments').get(attachmentId)
  if(!file||file.sourceImageId&&file.sourceImageId!==id||!file.sourceImageId&&file.id!==id)return false
  doc.transact(()=>{
    const row=new Y.Map<unknown>(),added=nextArtworkTime(doc)
    for(const [key,value] of Object.entries({owner:canonicalOwnerKey(owner),attachmentSourceId:attachmentId,name:file.name,stage:stagesFor(doc)[0]||'Concept',added,
      uploaderName:file.author||'',uploaderId:file.authorId||''}))row.set(key,value)
    row.set('titleText',new Y.Text());row.set('captionText',new Y.Text())
    gallery.set(id,row)
    const upload=uploads.get(attachmentId)
    if(upload&&!upload.assetKey)uploads.set(attachmentId,{...upload,assetKey:owner})
  },imageOrigin)
  return true
}
function removeImageSource(doc:Y.Doc,ref:ImageRef){
  if(doc.getMap('dreamReferences').has(ref.id)){removeDreamReference(doc,ref.id);return}
  const saved=pictures(doc)
  if(saved.has(ref.id)){saved.delete(ref.id);return}
  if(ref.preset)doc.getMap('meta').set('signalReferenceIntegrated',true)
  else if(ref.legacy){
    const [category,id]=JSON.parse(ref.owner),map=oldMap(category)
    if(map)doc.getMap(map).delete(id)
  }
}
function writableImage(doc:Y.Doc,ref:ImageRef){
  const saved=pictures(doc).get(ref.id)||doc.getMap<Y.Map<unknown>>('dreamReferences').get(ref.id)
  if(saved)return saved
  if((!ref.legacy&&!ref.preset)||!imagesFor(doc,ref.owner).some(r=>r.id===ref.id))return
  const owner=ref.sourceOwner||ref.owner
  removeImageSource(doc,{...ref,owner})
  const row=new Y.Map<unknown>()
  Object.entries({owner,src:ref.src,name:ref.name,stage:ref.stage,added:ref.added}).forEach(([k,v])=>row.set(k,v))
  pictures(doc).set(ref.id,row)
  return row
}
// Old drafts keep captions and titles as strings. A field switches to collaborative text on its first edit.
export function readImageCaption(doc:Y.Doc,id:string):string{
  if(doc.getMap('dreamReferences').has(id))return dreamReferenceText(doc,id,'caption')
  const row=pictures(doc).get(id),text=row?.get('captionText')
  if(text instanceof Y.Text&&(row?.get('captionEdited')||text.length))return text.toString()
  return doc.getMap<string>('artCaptions').get(id)||''
}
export function readImageTitle(doc:Y.Doc,id:string):string|undefined{
  if(doc.getMap('dreamReferences').has(id))return dreamReferenceText(doc,id,'name')
  const row=pictures(doc).get(id),text=row?.get('titleText')
  if(text instanceof Y.Text&&(row?.get('titleEdited')||text.length))return text.toString()
  const old=row?.get('title');return typeof old==='string'?old:undefined
}
function existingImage(doc:Y.Doc,id:string){
  for(const refs of imagesByOwner(doc).values()){
    const image=refs.find(ref=>ref.id===id)
    if(image)return image
  }
}
function editImageText(doc:Y.Doc,id:string,field:'title'|'caption',value:string,ref?:ImageRef){
  if(doc.getMap('dreamReferences').has(id)){
    if(field==='caption')writeDreamCaption(doc,id,value);else renameDreamReference(doc,id,value)
    return
  }
  const current=field==='caption'?readImageCaption(doc,id):readImageTitle(doc,id)
  if(value===current)return
  doc.transact(()=>{
    let row=pictures(doc).get(id)
    if(!row){
      const image=ref||existingImage(doc,id)
      if(!image)return
      row=writableImage(doc,image)
    }
    if(!row)return
    const key=field+'Text'
    let text=row.get(key)
    if(!(text instanceof Y.Text)){text=new Y.Text();row.set(key,text)}
    const shared=text as Y.Text
    if(!row.get(field+'Edited')){
      if(!shared.length&&current)shared.insert(0,current)
      row.set(field+'Edited',true)
    }
    replaceSharedText(shared,value)
    // Retain the scalar field for clients reading scripts in the earlier format.
    if(field==='caption'){
      const old=doc.getMap<string>('artCaptions')
      if(value)old.set(id,value);else old.delete(id)
    }else row.set('title',value)
  },editorOrigin)
}
export function writeImageCaption(doc:Y.Doc,id:string,value:string){editImageText(doc,id,'caption',value)}
export function writeImageTitle(doc:Y.Doc,ref:ImageRef,value:string){editImageText(doc,ref.id,'title',value.slice(0,160),ref)}
export function imageDescription(doc:Y.Doc,id:string){
  const record=pictures(doc).get(id)||doc.getMap<Y.Map<unknown>>('dreamReferences').get(id)
  const value=record?.get('descriptionText')
  return value instanceof Y.Text?value.toString():''
}
export function writeImageDescription(doc:Y.Doc,image:ImageRef,value:string){
  if(!writableDiscussion(doc)||value===imageDescription(doc,image.id))return
  doc.transact(()=>{
    const record=writableImage(doc,image)
    if(!record)return
    let field=record.get('descriptionText')
    if(!(field instanceof Y.Text)){field=new Y.Text();record.set('descriptionText',field)}
    replaceSharedText(field as Y.Text,value)
  },editorOrigin)
}
export function setImageAssignmentField(doc:Y.Doc,image:ImageRef,field:'assignedTo'|'dueDate',input:string){
  const value=(field==='assignedTo'?input:input.trim()).slice(0,160)
  if(field==='dueDate'&&value&&(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value))return
  if(String((pictures(doc).get(image.id)||doc.getMap<Y.Map<unknown>>('dreamReferences').get(image.id))?.get(field)||'')===value)return
  doc.transact(()=>{
    const row=writableImage(doc,image)
    if(!row)return
    if(value)row.set(field,value);else row.delete(field)
  },imageOrigin)
}
export function replaceImage(doc:Y.Doc,ref:ImageRef,src:string){
  if(!writableDiscussion(doc)||!/^data:image\/(?:jpeg|png|webp);base64,/i.test(src))return false
  let saved=false
  doc.transact(()=>{
    const row=writableImage(doc,ref)
    if(row){
      if(row.get('src')!==src){doc.getMap('photoFrames').delete(ref.id);row.set('src',src);row.set('revisedAt',nextArtworkTime(doc));recordArtworkChange(doc,ref.id,'Replaced artwork')}
      saved=true
    }
  },imageOrigin)
  return saved
}
export function changeStage(doc:Y.Doc,ref:ImageRef,stage:Stage){
  if(!writableDiscussion(doc))return
  doc.transact(()=>{
    const name=addStage(doc,stage)
    const row=name&&writableImage(doc,ref)
    if(row&&row.get('stage')!==name){row.set('stage',name);recordArtworkChange(doc,ref.id,'Changed stage to '+name)}
  },imageOrigin)
}
export function renameImage(doc:Y.Doc,ref:ImageRef,name:string){
  const label=name.trim()
  if(label)writeImageTitle(doc,ref,label)
}
export function removeImage(doc:Y.Doc,ref:ImageRef){
  doc.transact(()=>{
    const links=artworkBindings(doc)
    for(const [id,b] of [...links])if(b.imageId===ref.id&&(!ref.sourceOwner||b.owner===ref.owner))unlinkArtwork(doc,id)
    for(const [k,id] of preferred(doc))if(id===ref.id&&(!ref.sourceOwner||canonicalOwnerKey(k)===canonicalOwnerKey(ref.owner)))preferred(doc).delete(k)
    if(ref.sourceOwner)return
    removeImageSource(doc,ref)
    for(const field of ['artCaptions','artMarginAnchors','artTextStyles','photoFrames','artworkDepartments'])doc.getMap(field).delete(ref.id)
    const notes=doc.getMap<{image?:string}>('artBoardNotes'), removedNotes=new Set<string>()
    for(const [id,note] of notes)if(note.image===ref.id){notes.delete(id);removedNotes.add(id)}
    for(const id of removedNotes)doc.getMap('artFeedbackResolved').delete(id)
    const replies=doc.getMap<{thread:string}>('artFeedbackReplies')
    for(const [key,reply] of replies)if(removedNotes.has(reply.thread))replies.delete(key)
    for(const field of ['artBoardPositions','removedMarginCards']){
      const layout=doc.getMap(field)
      for(const key of [...layout.keys()]){
        let identity:unknown
        try{identity=JSON.parse(key)}catch{continue}
        if(Array.isArray(identity)&&(identity[1]===ref.id||removedNotes.has(identity[1])))layout.delete(key)
      }
    }
    for(const field of ['departmentBoardPositions','departmentBoardWidths']){
      const layout=doc.getMap(field)
      for(const key of [...layout.keys()]){
        try{const parts=JSON.parse(key);if(parts[0]==='mood'&&parts[3]===ref.id)layout.delete(key)}catch{}
      }
    }
    for(const field of ['artReactions','sceneMasterFrames']){
      const map=doc.getMap<string>(field)
      for(const [key,image] of map)if(image===ref.id){map.delete(key);if(field==='artReactions')doc.getMap('artReactionKinds').delete(key)}
    }
  },imageOrigin)
}

function readInventory(doc:Y.Doc) {
  const index=assetsOf(doc),rows=orderedBlocks(doc),items=new Map<string,VisualAsset>()
  const byBlock=new Map<string,{key:string;start:number;end:number}[]>()
  function item(category:string,id:string,name:string){
    category=breakdownCategory(category)
    const key=assetKey(category,id)
    let a=items.get(key)
    if(!a){a={key,id,name:['Cast','Locations'].includes(category)?normalizedName(name):name,category,scenes:new Set(),uses:[]};items.set(key,a)}
    return a
  }
  const seenUses=new Map<string,Set<string>>()
  function use(a:VisualAsset,sceneId:string,blockId:string,start?:number,end?:number){
    a.scenes.add(sceneId)
    const id=JSON.stringify([sceneId,blockId,start,end]),seen=seenUses.get(a.key)||new Set<string>()
    if(seen.has(id))return
    seen.add(id);seenUses.set(a.key,seen)
    a.uses.push({sceneId,blockId,start,end,source:start==null?'scene':'text'})
    if(start==null || end==null || end<=start)return
    const hits=byBlock.get(blockId)||[];hits.push({key:a.key,start,end});byBlock.set(blockId,hits)
  }
  for(const p of index.props.values()){
    const a=item('Props',p.id,p.name)
    for(const [scene,uses] of p.scenes)for(const u of uses)use(a,scene,u.blockId,u.start,u.end)
  }
  for(const kind of ['Location','Character'] as const){
    const category=kind==='Character'?'Cast':'Locations'
    for(const entry of catalog(doc,kind)){
      if(removedEntries(doc,kind).has(entry.key))continue
      const a=item(category,entry.key,entry.name)
      for(const b of entry.uses){
        const id=b.get('id'),scene=index.byBlock.get(id),r=nameRange(b.get('text').toString(),kind)
        if(scene && (kind==='Location'?!doc.getMap('excludedHeadingLocations').has(JSON.stringify([scene,a.key])):index.cast.get(scene)?.has(entry.key)))use(a,scene,id,r.start,r.end)
      }
    }
  }
  for(const [scene,people] of index.cast)for(const [key,p] of people)item('Cast',key,p.name).scenes.add(scene)
  for(const b of rows)if(b.get('type')==='Scene Heading'){
    const id=b.get('id');use(item('Scene',id,b.get('text').toString()||'Untitled scene'),id,id)
  }
  const blocksById=new Map(rows.map(b=>[b.get('id'),b]))
  for(const t of doc.getArray<Y.Map<unknown>>('breakdownTags')){
    const name=String(t.get('name')||''),category=String(t.get('category')||''),block=String(t.get('blockId')||''),scene=index.byBlock.get(block)||String(t.get('sceneId')||'')
    if(t.get('owner') || !scene || !name || !category || category==='Props' || !items.has(sceneKey(scene)))continue
    const label=category==='Locations'?parseSceneHeading(name).location:name
    if(!label || (category==='Locations'&&removedEntries(doc,'Location').has(label)))continue
    if(category==='Cast'&&!index.cast.get(scene)?.has(normalizedName(label)))continue
    const a=item(category,normalizedName(label),label)
    a.scenes.add(scene)
    const anchor=t.get('anchor') as AssetAnchor|undefined,b=blocksById.get(block)
    const hit=anchor&&b&&anchor.blockId===block&&resolveAssetAnchor(doc,b,anchor)
    if(hit)use(a,scene,block,hit.start,hit.end)
  }
  for(const [key,label] of doc.getMap<string>('sheetItems')){
    let parts:unknown
    try{parts=JSON.parse(key)}catch{continue}
    if(Array.isArray(parts)&&parts.length===2&&parts.every(v=>typeof v==='string')&&typeof label==='string'&&label.trim()&&!items.has(key))
      item(parts[0],parts[1],label)
  }
  for(const [id,entry] of doc.getMap<Y.Map<unknown>>('projectMoodPlacements')){
    const legacy=legacyListItem(doc,id,entry)
    if(legacy&&!items.has(legacy.key))item(legacy.category,id,legacy.name)
  }
  // Artwork remains available in the master sheet if its last written mention is cut.
  for(const key of imagesByOwner(doc).keys()){
    if(items.has(key))continue
    let parts:unknown
    try{parts=JSON.parse(key)}catch{continue}
    if(!Array.isArray(parts)||parts.length!==2||parts.some(v=>typeof v!=='string'))continue
    const [category,id]=parts
    if(category==='Scene'||category==='Cast'&&removedEntries(doc,'Character').has(id)||category==='Locations'&&removedEntries(doc,'Location').has(id))continue
    item(category,id,category==='Props'?propName(doc,id):id)
  }
  const blockMap=new Map(rows.map(b=>[b.get('id'),b]))
  for(const binding of artworkBindings(doc).values()){
    const asset=items.get(binding.owner)
    if(!asset)continue
    for(const anchor of binding.anchors){
      const block=blockMap.get(anchor.blockId),range=block&&resolveAssetAnchor(doc,block,anchor),scene=index.byBlock.get(anchor.blockId)
      if(range&&scene)use(asset,scene,anchor.blockId,range.start,range.end)
    }
  }
  // Department changes retain the owner key used by artwork, tags, threads and schedule data.
  for(const [key,category] of doc.getMap<string>('itemDepartments')){
    const asset=items.get(key)
    if(asset&&asset.category!=='Scene'&&category&&category!=='Scene')asset.category=category
  }
  const performerEdits:{key:string;scene:string;change:'add'|'remove'}[]=[]
  for(const [pair,change] of doc.getMap<'add'|'remove'>('productionSceneLinks')){
    let ids:unknown
    try{ids=JSON.parse(pair)}catch{continue}
    if(!Array.isArray(ids)||ids.length!==2)continue
    const [key,scene]=ids,asset=items.get(key)
    if(!asset||!items.has(sceneKey(scene)))continue
    if(asset.category==='Actors')performerEdits.push({key,scene,change})
    if(change==='add')asset.scenes.add(scene)
    if(change==='remove')asset.scenes.delete(scene)
  }
  for(const [role,performer] of doc.getMap<string>('castPerformers')){
    const cast=items.get(role),actor=items.get(performer)
    if(cast?.category==='Cast'&&actor?.category==='Actors')for(const scene of cast.scenes)actor.scenes.add(scene)
  }
  for(const {key,scene,change} of performerEdits){
    const scenes=items.get(key)!.scenes
    if(change==='add')scenes.add(scene);else scenes.delete(scene)
  }
  for(const tag of doc.getArray<Y.Map<unknown>>('breakdownTags')){
    const owner=tag.get('owner')
    if(typeof owner!=='string')continue
    const asset=items.get(owner),id=String(tag.get('blockId')||''),block=blockMap.get(id)
    const scene=index.byBlock.get(id)||String(tag.get('sceneId')||'')
    if(!asset||!items.has(sceneKey(scene)))continue
    if(!asset.scenes.has(scene))continue
    const anchor=tag.get('anchor') as AssetAnchor|undefined,hit=block&&anchor&&resolveAssetAnchor(doc,block,anchor)
    if(hit)use(asset,scene,id,hit.start,hit.end)
  }
  const byScene=new Map<string,VisualAsset[]>()
  for(const a of items.values())for(const scene of a.scenes){
    const list=byScene.get(scene)||[];list.push(a);byScene.set(scene,list)
  }
  // Index exact phrases once per changed script, so hovering a word never scans the screenplay.
  const token='[\\p{L}\\p{M}\\p{N}_]'
  const patterns=new Map<string,RegExp>()
  for(const a of items.values())if(!['Scene','Props'].includes(a.category) && a.name.trim()){
    patterns.set(a.key,new RegExp('(?<!'+token+')'+a.name.trim().replace(/[.*+?^\x24{}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+')+'(?!'+token+')','giu'))
  }
  for(const b of rows){
    const blockId=b.get('id'),scene=index.byBlock.get(blockId)
    if(!scene)continue
    const line=b.get('text').toString()
    for(const a of byScene.get(scene)||[]){
      const pattern=patterns.get(a.key)
      if(pattern)for(const m of line.matchAll(pattern))use(a,scene,blockId,m.index!,m.index!+m[0].length)
    }
  }
  return {items,byBlock,byScene}
}
export const visualInventory=cached(readInventory)
export function assetsAt(doc:Y.Doc,block:string,at:number){
  const {byBlock,items}=visualInventory(doc)
  return [...new Set((byBlock.get(block)||[]).filter(h=>h.start<=at && at<h.end).sort((a,b)=>(a.end-a.start)-(b.end-b.start)).map(h=>h.key))].map(k=>items.get(k)!)
}

