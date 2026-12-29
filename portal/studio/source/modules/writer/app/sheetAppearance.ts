import type * as Y from 'yjs'
import {setPresence,setProductionProp} from './assets'
import {breakdownCategory,canonicalElementText,listEntries,normalizedName,parseSceneHeading} from './catalog'
import {addSheetItem} from './sheetData'
import {rewriteBlock} from './blockText'
import {editorOrigin,orderedBlocks} from './model'
import {visualInventory,namedKey,sceneKey} from './visualAssets'

function writeAppearance(doc:Y.Doc,owner:string,name:string,sceneId:string,present:boolean){
  const [category,id]=JSON.parse(owner) as [string,string]
  if(category==='Cast'){listEntries(doc,'Character').set(id,name);setPresence(doc,sceneId,name,present);return}
  if(category==='Props'){setProductionProp(doc,sceneId,id,present);return}
  // A row stays in its department when its final scene association is removed.
  if(category==='Locations')listEntries(doc,'Location').set(id,name)
  else doc.getMap<string>('sheetItems').set(owner,name)
  doc.getMap<'add'|'remove'>('productionSceneLinks').set(JSON.stringify([owner,sceneId]),present?'add':'remove')
}
// The heading has just been created in the same transaction, before the inventory rebuild.
export function assignNewSceneAppearance(doc:Y.Doc,owner:string,name:string,id:string){writeAppearance(doc,owner,name,id,true)}
export function setSheetAppearance(doc:Y.Doc,owner:string,sceneId:string,present:boolean){
  const {items}=visualInventory(doc),asset=items.get(owner)
  if(!asset||asset.category==='Scene'||!items.has(sceneKey(sceneId))||asset.scenes.has(sceneId)===present)return
  doc.transact(()=>writeAppearance(doc,owner,asset.name,sceneId,present),editorOrigin)
}
// Older production sheets recorded manual scene links as tags without a text anchor.
const unanchoredCache=new WeakMap<ReturnType<typeof visualInventory>,Map<string,Y.Map<unknown>[]>>()
function unanchoredTags(doc:Y.Doc,owner:string,scene:string){
  const inventory=visualInventory(doc)
  let byPair=unanchoredCache.get(inventory)
  if(!byPair){
    byPair=new Map()
    for(const tag of doc.getArray<Y.Map<unknown>>('breakdownTags')){
      if(tag.get('blockId')||tag.get('anchor'))continue
      const category=breakdownCategory(String(tag.get('category')||'')),name=String(tag.get('name')||'')
      const id=category==='Locations'?parseSceneHeading(name).location:normalizedName(name)
      const pair=JSON.stringify([namedKey(category,id),tag.get('sceneId')])
      const rows=byPair.get(pair)||[];rows.push(tag);byPair.set(pair,rows)
    }
    unanchoredCache.set(inventory,byPair)
  }
  return byPair.get(JSON.stringify([owner,scene]))||[]
}
export function sheetAppearanceOverride(doc:Y.Doc,owner:string,scene:string){
  const [category,id]=JSON.parse(owner),pair=JSON.stringify([scene,id])
  if(category==='Cast')return doc.getMap('sceneCast').has(pair)
  if(category==='Props')return doc.getMap('propSceneLinks').has(pair)||doc.getMap('propSceneExcluded').has(pair)
  return doc.getMap('productionSceneLinks').has(JSON.stringify([owner,scene]))||doc.getMap('excludedHeadingLocations').has(JSON.stringify([scene,owner]))||unanchoredTags(doc,owner,scene).length>0
}
export function inheritSheetAppearance(doc:Y.Doc,owner:string,scene:string){
  const [category,id]=JSON.parse(owner),pair=JSON.stringify([scene,id])
  doc.transact(()=>{
    if(category==='Cast')doc.getMap('sceneCast').delete(pair)
    if(category==='Props'){doc.getMap('propSceneLinks').delete(pair);doc.getMap('propSceneExcluded').delete(pair)}
    if(category!=='Props'&&category!=='Cast'){
      const manual=new Set(unanchoredTags(doc,owner,scene))
      if(manual.size){
        const asset=visualInventory(doc).items.get(owner)
        if(asset){
          if(category==='Locations')listEntries(doc,'Location').set(id,asset.name)
          else doc.getMap<string>('sheetItems').set(owner,asset.name)
        }
        const tags=doc.getArray<Y.Map<unknown>>('breakdownTags')
        for(let i=tags.length-1;i>=0;i--)if(manual.has(tags.get(i)))tags.delete(i)
      }
    }
    doc.getMap('productionSceneLinks').delete(JSON.stringify([owner,scene]))
    if(category==='Locations')doc.getMap('excludedHeadingLocations').delete(JSON.stringify([scene,owner]))
  },editorOrigin)
}
export function addSheetNames(doc:Y.Doc,category:string,names:string[],scope:string|string[]){
  const inventory=visualInventory(doc).items
  const scenes=[...new Set(typeof scope==='string'?[scope]:scope)].filter(id=>id&&inventory.has(sceneKey(id)))
  const existing=new Map([...inventory.values()].filter(asset=>asset.category===category).map(asset=>[normalizedName(asset.name),asset]))
  const saved:string[]=[]
  doc.transact(()=>{
    for(const name of names){
      const asset=existing.get(normalizedName(name))
      const key=asset?.key||addSheetItem(doc,category,name,scenes[0]||'')
      if(!key)continue
      // Inventory updates after the transaction. Use the newly allocated key so
      // one undo covers creating the row and assigning all of its appearances.
      const links=asset?scenes:scenes.slice(1)
      for(const scene of links)if(!asset?.scenes.has(scene))writeAppearance(doc,key,asset?.name||name,scene,true)
      saved.push(key)
    }
  },editorOrigin)
  return saved
}
export type HeadingField='heading'|'location'|'time'
export function writeHeadingField(doc:Y.Doc,id:string,field:HeadingField,input:string){
  const block=orderedBlocks(doc).find(b=>b.get('id')===id&&b.get('type')==='Scene Heading')
  if(!block)return 'The scene is no longer available.'
  const text=block.get('text').toString(),parts=parseSceneHeading(text)
  const value=input.trim().replace(/\s+/g,' ')
  if(!value&&field!=='time')return field==='location'?'Enter a location.':'Enter a scene heading.'
  let next=canonicalElementText('Scene Heading',value)
  if(field==='location'){
    const location=parseSceneHeading(value).location
    if(!location)return 'Enter a location.'
    next=canonicalElementText('Scene Heading',text.slice(0,parts.start)+location+text.slice(parts.end))
  }
  if(field==='time'){
    next=canonicalElementText('Scene Heading',[text.slice(0,parts.end),value,parts.season].filter(Boolean).join(' - '))
    if(value&&parseSceneHeading(next).time!==value.toUpperCase())return 'Choose a screenplay time such as DAY, NIGHT, AFTERNOON or CONTINUOUS.'
  }
  doc.transact(()=>{
    if(text!==next){
      let start=0,end=text.length,until=next.length
      while(start<end&&start<until&&text[start]===next[start])start++
      while(end>start&&until>start&&text[end-1]===next[until-1]){end--;until--}
      rewriteBlock(block,[{start,end,value:next.slice(start,until)}])
    }
    const location=parseSceneHeading(next).location
    if(location)doc.getMap('excludedHeadingLocations').delete(JSON.stringify([id,namedKey('Locations',location)]))
  },editorOrigin)
  return ''
}
