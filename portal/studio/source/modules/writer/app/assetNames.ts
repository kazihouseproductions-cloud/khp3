import * as Y from 'yjs'
import {isBoardListCategory,boardListId,keepListCategoryName} from './boardListCatalog'
import {assetsOf,renameProp} from './assets'
import {normalizedName,parseSceneHeading,renameEntry,renameOwner} from './catalog'
import {rewriteBlock} from './blockText'
import {editorOrigin,orderedBlocks} from './model'
import {assetKey,namedKey,visualInventory} from './visualAssets'

// Production labels can use natural case while screenplay text and asset identifiers stay verbatim.
export function presentationName(name:string){
  if(name.includes('@')&&!/\s/.test(name))return name
  return name.replace(/[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu,word=>{
    const text=word===word.toUpperCase()?word.toLowerCase():word
    return text.replace(/^\p{L}/u,c=>c.toUpperCase())
      .replace(/(['’])(\p{L})(?=[\p{L}\p{M}]{2})/gu,(_,apostrophe,letter)=>apostrophe+letter.toUpperCase())
  })
}

export function displayAssetName(category:string,name:string){
  if(category==='Locations'||category==='Scene')return parseSceneHeading(name).location||normalizedName(name)
  return category==='Cast'?normalizedName(name):name
}
const fold=(s:string)=>s.trim().replace(/\s+/g,' ').toUpperCase()
const word='[\\p{L}\\p{M}\\p{N}_]'
function phrasePattern(term:string){
  const safe=term.trim().replace(/[.*+?^\x24{}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+')
  return new RegExp('(?<!'+word+')'+safe+'(?!'+word+')','giu')
}
function withCase(original:string,next:string,person:boolean){
  if(original===original.toUpperCase()&&original!==original.toLowerCase())return next.toUpperCase()
  if(original===original.toLowerCase())return next.toLowerCase()
  if(person&&next===next.toUpperCase())return next.toLowerCase().replace(/(^|[\s-])\p{L}/gu,s=>s.toUpperCase())
  return /^\p{Lu}/u.test(original)?next[0].toUpperCase()+next.slice(1):next
}
export type RenameResult={key:string;error?:string}
export function renameAsset(doc:Y.Doc,key:string,entered:string):RenameResult{
  const inventory=visualInventory(doc),source=inventory.items.get(key)
  let parts:unknown
  try{parts=JSON.parse(key)}catch{return {key,error:'This item is unavailable.'}}
  if(!Array.isArray(parts)||parts.length!==2||parts.some(v=>typeof v!=='string'))return {key,error:'This item is unavailable.'}
  const [category,id]=parts as string[],planned=doc.getMap<string>('sheetItems'),oldName=source?.name||planned.get(key)
  if(!oldName)return {key,error:'This item has changed. Open it again.'}
  const raw=entered.trim().replace(/\s+/g,' ')
  if(!raw||raw.length>120)return {key,error:'Enter a name between 1 and 120 characters.'}
  const name=displayAssetName(category,raw),replacement=category==='Props'||isBoardListCategory(category)?key:namedKey(category,name)
  if(category==='Scene'){
    const location=parseSceneHeading(oldName).location
    if(location)return renameAsset(doc,namedKey('Locations',location),name)
    return {key,error:'Enter a location in the scene heading first.'}
  }
  if(!name)return {key,error:'Enter an item name.'}
  if([...inventory.items.values()].some(a=>a.key!==key&&a.category===(source?.category||category)&&fold(a.name)===fold(name))||
      (key!==replacement&&planned.has(replacement)))return {key,error:'Another item already uses that name in this department.'}
  const rows=orderedBlocks(doc),index=assetsOf(doc)
  const eligible=new Set(['Action','General','Shot','Dialogue','Parenthetical','Summary','Cast List','Lyrics'])
  const pattern=phrasePattern(oldName)
  const candidates=new Map<string,{start:number;end:number;value:string}[]>()
  for(const block of rows){
    const bid=block.get('id'),type=block.get('type'),line=block.get('text').toString()
    if(!eligible.has(type))continue
    const scene=index.byBlock.get(bid),hits=inventory.byBlock.get(bid)||[]
    const ranges=new Map<number,number>()
    for(const h of hits)if(h.key===key)ranges.set(h.start,h.end)
    // Dialogue has an occurrence index. Rely on it for props so a noun rename
    // never changes an unrelated use such as "Watch out."
    const indexedSpeech=category==='Props'&&(type==='Dialogue'||type==='Lyrics')
    if(!indexedSpeech&&(category==='Cast'||category==='Locations'||(scene&&source?.scenes.has(scene)))){
      for(const m of line.matchAll(pattern)){
        const start=m.index!,end=start+m[0].length
        const occupied=hits.some(h=>h.key!==key&&h.start<end&&start<h.end&&inventory.items.get(h.key)?.category===category)
        if(!occupied&&!ranges.has(start))ranges.set(start,end)
      }
    }
    const chosen:{start:number;end:number;value:string}[]=[]
    for(const [start,end] of [...ranges].sort((a,b)=>a[0]-b[0]||b[1]-a[1])){
      if(chosen.length&&chosen.at(-1)!.end>start)continue
      // Keep a shorter character or location name out of a distinct longer asset.
      if(hits.some(h=>h.key!==key&&inventory.items.get(h.key)?.category===category&&h.start<=start&&h.end>=end&&(h.start<start||h.end>end)))continue
      const current=line.slice(start,end)
      let value=withCase(current,raw,category==='Cast')
      if(category==='Props'&&fold(current)===fold(oldName)+'S'&&!/s$/i.test(value))value+='s'
      chosen.push({start,end,value})
    }
    if(chosen.length)candidates.set(bid,chosen)
  }
  let error=''
  doc.transact(()=>{
    if(category==='Props'){
      error=renameProp(doc,id,name,index)
      if(error)return
    }else if(category==='Cast'||category==='Locations'){
      renameEntry(doc,category==='Cast'?'Character':'Location',id,name)
    }else if(isBoardListCategory(category)){
      planned.set(key,name);keepListCategoryName(doc,boardListId(category))
    }else renameOwner(doc,key,replacement,name)
    const tags=doc.getArray<Y.Map<unknown>>('breakdownTags')
    for(const tag of tags)if(tag.get('category')===category&&fold(String(tag.get('name')))===fold(oldName))tag.set('name',name)
    if(planned.has(key)&&key===replacement)planned.set(key,name)
    for(const block of rows){
      const edits=candidates.get(block.get('id'));if(edits)rewriteBlock(block,edits)
    }
  },editorOrigin)
  return error?{key,error}:{key:category==='Props'?assetKey('Props',id):replacement}
}
