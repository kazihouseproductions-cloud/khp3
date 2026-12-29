import * as Y from 'yjs'
import type {AssetAnchor} from './assets'
import {rewriteBlock} from './blockText'
import {moveMessageAssetReference} from './messageReferenceData'
import { orderedBlocks, editorOrigin, type ScriptBlock } from './model'

export type ListKind = 'Character' | 'Location'
export const categories = ['Cast', 'Actors', 'Background actors', 'Props', 'Art', 'Sets', 'Locations', 'Landscapes', 'Wardrobe', 'Makeup & hair', 'Set dressing', 'Vehicles', 'Animals', 'Stunts', 'Special effects', 'Visual effects', 'Sound', 'Music', 'Special equipment', 'Animation assets', 'Other']
export const breakdownCategory=(name:string)=>/^locations?$/i.test(name.trim())?'Locations':/^art[\s_-]*direction$/i.test(name.trim())?'Art':name.trim()
export const normalizedName = (s: string) => s.trim().replace(/\s+/g, ' ').toUpperCase()
export const listEntries = (doc: Y.Doc, kind: ListKind) => doc.getMap<string>('list.' + kind)
export const removedEntries = (doc: Y.Doc, kind: ListKind) => doc.getMap<boolean>('removed.' + kind)

const prefixPattern=/^\s*((?:(?:INTERIOR|EXTERIOR|INT|EXT)\.?\s*\/\s*(?:INTERIOR|EXTERIOR|INT|EXT)\.?|I\s*\/\s*E\.?|E\s*\/\s*I\.?|(?:INTERIOR|EXTERIOR|INT|EXT)\.?))(?=\s|$|(?<=\.))\s*/i
const timePhrase=/^(?:(?:(?:VERY|EARLY|LATE|NEXT|PREVIOUS|SAME|FOLLOWING|LATER THAT|THE NEXT|MID)\s+)*(?:DAY(?:TIME|BREAK)?|NIGHT(?:TIME|FALL)?|MORNING|AFTERNOON|EVENING|MIDNIGHT|MIDDAY|NOON|DAWN|DUSK|TWILIGHT|SUNRISE|SUNSET|CONTINUOUS(?: ACTION)?|MOMENTS? LATER|LATER|SAME TIME|GOLDEN HOUR|BLUE HOUR|MAGIC HOUR|SOME TIME LATER|PRESENT DAY)|(?:\d+|A FEW|SEVERAL|TWO|THREE) (?:MINUTES?|HOURS?|DAYS?|WEEKS?|MONTHS?|YEARS?) (?:LATER|EARLIER)|\d{1,2}(?::\d{2})?\s*(?:A\.?M\.?|P\.?M\.?)|দিন|রাত|সকাল|দুপুর|বিকেল|সন্ধ্যা|ভোর)(?:\s*\([^()]*\))?$/iu
const seasonPhrase=/^(?:(?:EARLY|MID|LATE)\s+)?(?:WINTER|SPRING|SUMMER|AUTUMN|FALL|MONSOON|RAINY SEASON|DRY SEASON|WET SEASON|শীত|বসন্ত|গ্রীষ্ম|বর্ষা|শরৎ|হেমন্ত)$/iu
export const headingPrefix=(text:string)=>text.match(prefixPattern)?.[0].trimEnd()||''
function formatPrefix(raw:string){
  return raw.toUpperCase().replace(/INTERIOR/g,'INT').replace(/EXTERIOR/g,'EXT').replace(/[.\s]/g,'').split('/').map(s=>s.length===1?s:s+'.').join('/').replace(/^(I\/E|E\/I)$/,'$1.')
}
export function parseSceneHeading(text:string){
  const lead=text.match(prefixPattern)
  let start=lead?.[0].length||0, end=text.trimEnd().length
  const times:string[]=[],seasons:string[]=[]
  const dividers=[...text.slice(start,end).matchAll(/\s*[-–—/]\s*/g)]
  for(const d of dividers.reverse()){
    const after=start+d.index!+d[0].length
    const suffix=normalizedName(text.slice(after,end))
    const combined=suffix.match(/^(.+?)\s+IN\s+(?:THE\s+)?(.+)$/)
    if(combined&&timePhrase.test(combined[1])&&seasonPhrase.test(combined[2])){
      times.unshift(combined[1]);seasons.unshift(combined[2])
    }else if(seasonPhrase.test(suffix))seasons.unshift(suffix)
    else if(timePhrase.test(suffix))times.unshift(suffix)
    else break
    end=start+d.index!
  }
  while(start<end&&/\s/.test(text[start]))start++
  while(end>start&&/\s/.test(text[end-1]))end--
  return {prefix:lead?formatPrefix(lead[1]):'',location:normalizedName(text.slice(start,end)),time:times.join(' / '),season:seasons.join(' / '),start,end}
}
export function nameRange(text: string, kind: ListKind) {
  if(kind==='Location'){const {start,end,location}=parseSceneHeading(text);return {start,end,name:location}}
  let start=0,end=text.length
  const extension=/(?:\s*\([^()]*\))+\s*$/.exec(text)
  if(extension)end=extension.index
  while(start<end&&/\s/.test(text[start]))start++
  while(end>start&&/\s/.test(text[end-1]))end--
  return {start,end,name:text.slice(start,end)}
}
function canonicalParts(type:string,text:string){
  if(type==='Character')return [{start:0,end:text.length,value:text.toUpperCase()}]
  if(type!=='Scene Heading')return []
  const p=parseSceneHeading(text)
  if(!p.location)return [{start:0,end:text.length,value:p.prefix||text.trim().toUpperCase()}]
  const joined=normalizedName(text.slice(p.end)).replace(/^[-–—/]\s*/,'')
  const keepJoined=!!p.time&&!!p.season&&[p.time+' IN '+p.season,p.time+' IN THE '+p.season].includes(joined)
  return [{start:0,end:p.start,value:p.prefix?p.prefix+' ':''},
    {start:p.start,end:p.end,value:p.location},
    {start:p.end,end:text.length,value:keepJoined?' - '+joined:[p.time,p.season].filter(Boolean).map(s=>' - '+s).join('')}]
}
export function canonicalElementText(type:string,text:string){
  const parts=canonicalParts(type,text)
  return parts.length?parts.map(p=>p.value).join(''):text
}
export function normalizeElement(block:ScriptBlock){
  if(!['Scene Heading','Character'].includes(block.get('type')))return
  rewriteBlock(block,canonicalParts(block.get('type'),block.get('text').toString()))
}
export function departmentRemoved(doc:Y.Doc,name:string){
  return doc.getMap<string>('removedDepartments').has(normalizedName(breakdownCategory(name)))
}
export function categoriesFor(doc:Y.Doc,includeRemoved=false){
  const labels=new Map(categories.map(name=>[normalizedName(name),name]))
  const add=(value:unknown)=>{const name=breakdownCategory(String(value||'')),key=normalizedName(name);if(name&&!labels.has(key))labels.set(key,name)}
  for(const tag of doc.getArray<Y.Map<unknown>>('breakdownTags'))add(tag.get('category'))
  for(const name of doc.getMap<string>('breakdownCategories').values())add(name)
  for(const name of doc.getMap<string>('removedDepartments').values())add(name)
  return [...labels.values()].filter(name=>includeRemoved||!departmentRemoved(doc,name))
}
export function addCategory(doc:Y.Doc,value:string){
  const entered=breakdownCategory(value).replace(/\s+/g,' ')
  if(!entered||entered.length>80||['SCENE','MASTER SHEET','SCENE BREAKDOWN','ALTERNATE DIALOGUE'].includes(normalizedName(entered)))return ''
  const key=normalizedName(entered),name=categoriesFor(doc,true).find(c=>normalizedName(c)===key||normalizedName(doc.getMap<string>('departmentNames').get(normalizedName(c))||'')===key)||entered
  const registry=doc.getMap<string>('breakdownCategories')
  const id=normalizedName(name),removed=doc.getMap<string>('removedDepartments')
  if(!registry.has(id)||removed.has(id))doc.transact(()=>{removed.delete(id);registry.set(id,name)},editorOrigin)
  return name
}
export function canonicalOwnerKey(key:string){
  try{
    const [category,id]=JSON.parse(key)
    if(typeof category==='string'&&typeof id==='string'&&breakdownCategory(category)!==category)return JSON.stringify([breakdownCategory(category),id])
    if(category==='Locations'&&typeof id==='string')return JSON.stringify([category,parseSceneHeading(id).location||normalizedName(id)])
  }catch{}
  return key
}
function renameOwner(doc:Y.Doc,original:string,replacement:string,name:string){
  if(original===replacement)return
  moveMessageAssetReference(doc,original,replacement)
  for(const thread of doc.getMap<Y.Map<unknown>>('boardDiscussions').values())if(thread.get('assetKey')===original)thread.set('assetKey',replacement)
  const uploads=doc.getMap<import('./threadActors').ArtworkUpload>('artworkUploads')
  for(const [id,upload] of uploads)if(upload.assetKey===original)uploads.set(id,{...upload,assetKey:replacement})
  const bindings=doc.getMap<import('./artworkBindings').ArtworkBinding>('artworkBindings')
  for(const [id,binding] of [...bindings])if(binding.owner===original)bindings.set(id,{...binding,owner:replacement})
  for(const placement of doc.getMap<Y.Map<unknown>>('projectMoodPlacements').values()){
    if(placement.get('key')===original)placement.set('key',replacement)
    if(placement.has('listOmit:'+original)){placement.set('listOmit:'+replacement,true);placement.delete('listOmit:'+original)}
  }
  for(const ref of doc.getMap<Y.Map<unknown>>('referenceGallery').values())if(ref.get('owner')===original)ref.set('owner',replacement)
  for(const tag of doc.getArray<Y.Map<unknown>>('breakdownTags'))if(tag.get('owner')===original)tag.set('owner',replacement)
  const performers=doc.getMap<string>('castPerformers')
  for(const [character,actor] of [...performers]){
    if(character===original){performers.set(replacement,actor===original?replacement:actor);performers.delete(character)}
    else if(actor===original)performers.set(character,replacement)
  }
  for(const field of ['referencePins','referencePrimary','referenceCoverOrder','sheetStages','sheetItems','itemDepartments']){
    const data=doc.getMap<string>(field)
    if(!data.has(original))continue
    if(!data.has(replacement))data.set(replacement,field==='sheetItems'?name:data.get(original)!)
    data.delete(original)
  }
  if(JSON.parse(original)[0]==='Locations'){
    const excluded=doc.getMap<boolean>('excludedHeadingLocations')
    for(const [pair,value] of [...excluded]){
      const [scene,owner]=JSON.parse(pair)
      if(owner!==original)continue
      excluded.set(JSON.stringify([scene,replacement]),value);excluded.delete(pair)
    }
  }
  for(const field of ['propLocationLinks','productionSceneLinks','inspectorItemRelations','inspectorItemFields']){
    const links=doc.getMap<'add'|'remove'>(field)
    for(const [pair,mode] of [...links]){
      let ids:unknown
      try{ids=JSON.parse(pair)}catch{continue}
      if(!Array.isArray(ids)||!ids.includes(original))continue
      const moved=JSON.stringify(ids.map(id=>id===original?replacement:id))
      if(!links.has(moved))links.set(moved,mode)
      links.delete(pair)
    }
  }
  const cells=doc.getMap<string>('sheetCells')
  for(const [key,value] of [...cells]){
    let parts:unknown
    try{parts=JSON.parse(key)}catch{continue}
    if(!Array.isArray(parts)||parts[0]!==original)continue
    const next=JSON.stringify([replacement,...parts.slice(1)])
    if(!cells.has(next))cells.set(next,value)
    cells.delete(key)
  }
}
export function migrateLocationNames(doc:Y.Doc){
  const owners=new Set<string>()
  for(const field of ['referencePins','referencePrimary','sheetItems','sheetStages'])for(const key of doc.getMap(field).keys())owners.add(key)
  for(const row of doc.getMap<Y.Map<unknown>>('referenceGallery').values())owners.add(String(row.get('owner')||''))
  for(const key of doc.getMap('sheetCells').keys()){try{const [owner]=JSON.parse(key);if(typeof owner==='string')owners.add(owner)}catch{}}
  doc.transact(()=>{
    for(const key of owners){const next=canonicalOwnerKey(key);if(key!==next)renameOwner(doc,key,next,JSON.parse(next)[1])}
    for(const tag of doc.getArray<Y.Map<unknown>>('breakdownTags')){
      const old=String(tag.get('category')||'')
      if(old!==breakdownCategory(old))tag.set('category',breakdownCategory(old))
    }
    const categories=doc.getMap<string>('breakdownCategories')
    for(const [key,label] of [...categories]){
      const next=breakdownCategory(label)
      if(next!==label){categories.set(normalizedName(next),next);if(normalizedName(next)!==key)categories.delete(key)}
    }
    for(const [key,value] of [...listEntries(doc,'Location')]){
      const name=parseSceneHeading(value).location
      if(name&&name!==key){listEntries(doc,'Location').delete(key);listEntries(doc,'Location').set(name,name)}
    }
  },editorOrigin)
}
export {renameOwner}
export function catalog(doc: Y.Doc, kind: ListKind) {
  const names = new Map<string, { name: string; uses: ScriptBlock[] }>()
  for(const raw of [...(doc.getMap('meta').get('fdxList.'+kind) as string[]|undefined||[]),...listEntries(doc,kind).values()]){
    const name=kind==='Location'?parseSceneHeading(raw).location:normalizedName(raw)
    if(name)names.set(name,{name,uses:[]})
  }
  const type = kind === 'Character' ? 'Character' : 'Scene Heading'
  for (const block of orderedBlocks(doc)) {
    if (block.get('type') !== type) continue
    const { name } = nameRange(block.get('text').toString(), kind)
    const key = normalizedName(name)
    if (!key) continue
    const entry = names.get(key) || { name:key, uses: [] }
    entry.uses.push(block); names.set(key, entry)
  }
  return Array.from(names, ([key, entry]) => ({ key, ...entry })).sort((a,b) => a.name.localeCompare(b.name))
}

export function renameEntry(doc: Y.Doc, kind: ListKind, key: string, next: string) {
  const name = kind==='Location'?parseSceneHeading(next).location:normalizedName(next),nextKey=name
  if (!nextKey) return
  const old = catalog(doc, kind).find(entry => entry.key === key)
  doc.transact(() => {
    for (const block of old?.uses||[]) {
      const {start,end}=nameRange(block.get('text').toString(),kind)
      rewriteBlock(block,[{start,end,value:name}])
    }
    if (kind==='Character' && key!==nextKey) {
      const presence=doc.getMap<'present'|'hidden'>('sceneCast')
      for (const [stored,state] of [...presence]) {
        const [scene,character]=JSON.parse(stored)
        if(character!==key) continue
        const renamed=JSON.stringify([scene,nextKey])
        if(!presence.has(renamed)) presence.set(renamed,state)
        presence.delete(stored)
      }
    }
    if(key!==nextKey){
      const category=kind==='Character'?'Cast':'Locations'
      const original=JSON.stringify([category,key]), replacement=JSON.stringify([category,nextKey])
      renameOwner(doc,original,replacement,name)
      for(const tag of doc.getArray<Y.Map<unknown>>('breakdownTags'))if(tag.get('category')===category && (kind==='Location'?parseSceneHeading(String(tag.get('name'))).location:normalizedName(String(tag.get('name'))))===key)tag.set('name',name)
    }
    listEntries(doc, kind).delete(key)
    listEntries(doc, kind).set(nextKey, name)
    removedEntries(doc, kind).delete(nextKey)
    if (key !== nextKey) removedEntries(doc, kind).set(key, true)
  }, editorOrigin)
}

export function hasBreakdownTag(doc:Y.Doc,sceneId:string,category:string,label:string,blockId?:string,anchor?:AssetAnchor){
  const signature=anchor&&JSON.stringify(anchor)
  return doc.getArray<Y.Map<unknown>>('breakdownTags').toArray().some(t=>t.get('sceneId')===sceneId&&t.get('category')===category&&
    normalizedName(String(t.get('name')))===normalizedName(label)&&(t.get('blockId')||'')===(blockId||'')&&(!anchor||JSON.stringify(t.get('anchor'))===signature))
}
export function addTag(doc: Y.Doc, sceneId: string, category: string, name: string, blockId?: string, anchor?: AssetAnchor) {
  const tags = doc.getArray<Y.Map<unknown>>('breakdownTags')
  category=breakdownCategory(category)
  const label = category==='Locations'?parseSceneHeading(name).location:name.trim()
  if (!label || !sceneId || !category.trim()) return false
  if(category==='Locations')doc.getMap('excludedHeadingLocations').delete(JSON.stringify([sceneId,JSON.stringify(['Locations',label])]))
  doc.getMap('productionSceneLinks').delete(JSON.stringify([JSON.stringify([category,normalizedName(label)]),sceneId]))
  if(hasBreakdownTag(doc,sceneId,category,label,blockId,anchor))return false
  const tag = new Y.Map<unknown>()
  tag.set('id', crypto.randomUUID()); tag.set('sceneId',sceneId); tag.set('category',category); tag.set('name',label)
  if (blockId) tag.set('blockId',blockId)
  if (anchor) tag.set('anchor',anchor)
  tags.push([tag]); return true
}
