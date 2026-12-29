import type * as Y from 'yjs'
import {listEntries, parseSceneHeading, removedEntries} from './catalog'
import {editorOrigin} from './model'
import {namedKey, visualInventory, type VisualAsset} from './visualAssets'

type Override = 'add' | 'remove'
const links = (doc:Y.Doc) => doc.getMap<Override>('propLocationLinks')
const pair = (prop:string, location:string) => JSON.stringify([prop,location])

export function propLocationOverride(doc:Y.Doc, propKey:string, locationKey:string) {
  return links(doc).get(pair(propKey,locationKey))
}

export function createProductionLocation(doc:Y.Doc, entered:string) {
  const name=parseSceneHeading(entered).location
  if(!name || name.length>120)return ''
  doc.transact(()=>{
    const entries=listEntries(doc,'Location')
    if(!entries.has(name))entries.set(name,name)
    removedEntries(doc,'Location').delete(name)
  },editorOrigin)
  return namedKey('Locations',name)
}

export function setPropLocation(doc:Y.Doc, propKey:string, locationKey:string, mode:Override|'script') {
  const entries=links(doc), key=pair(propKey,locationKey)
  if(mode==='script'){
    if(entries.has(key))doc.transact(()=>entries.delete(key),editorOrigin)
    return
  }
  if(entries.get(key)===mode)return
  const items=visualInventory(doc).items
  let prop=items.get(propKey)
  if(!prop){
    // A new prop and its location can be entered in a single grid transaction.
    const [category,id]=JSON.parse(propKey),name=doc.getMap<string>('propNames').get(id)
    const planned=category==='Props'?name:category==='Cast'?listEntries(doc,'Character').get(id):doc.getMap<string>('sheetItems').get(propKey)
    if(planned)prop={category,id,name:planned,key:propKey,scenes:new Set(),uses:[]}
  }
  if(!prop||prop.category==='Locations'||prop.category==='Scene')return
  // A location may have been created earlier within the same bulk transaction.
  const location=items.get(locationKey)
  let locationName=location?.category==='Locations'?location.name:''
  if(!locationName){
    try {
      const [category,name]=JSON.parse(locationKey)
      if(category==='Locations' && listEntries(doc,'Location').has(name))locationName=name
    }catch{}
  }
  if(!locationName||removedEntries(doc,'Location').has(locationName))return
  doc.transact(()=>{
    if(mode==='add'){
      // Preserve planned assignments even if the only written appearance is cut.
      const source:string=JSON.parse(propKey)[0]
      if(source==='Props'){
        const names=doc.getMap<string>('propNames')
        if(!names.has(prop.id))names.set(prop.id,prop.name)
        const terms=doc.getMap<string>('propTerms'),term=prop.name.normalize('NFC').toLocaleLowerCase()
        if(!terms.has(term))terms.set(term,prop.id)
      }else if(source==='Cast')listEntries(doc,'Character').set(prop.id,prop.name)
      else doc.getMap<string>('sheetItems').set(prop.key,prop.name)
      if(JSON.parse(locationKey)[0]==='Locations'&&!listEntries(doc,'Location').has(locationName))listEntries(doc,'Location').set(locationName,locationName)
    }
    entries.set(key,mode)
  },editorOrigin)
}

function buildIndex(doc:Y.Doc) {
  const {items}=visualInventory(doc)
  const sceneIdsByLocation=new Map<string,Set<string>>()
  const locationsByScene=new Map<string,string[]>()
  const locationsByItem=new Map<string,VisualAsset[]>(),itemsByLocation=new Map<string,VisualAsset[]>(),locationsByProp=new Map<string,VisualAsset[]>(),propsByLocation=new Map<string,VisualAsset[]>()
  const scriptLocationsByProp=new Map<string,Set<string>>()
  const editsByProp=new Map<string,Map<string,Override>>()
  for(const [entry,value] of links(doc)){
    let keys:unknown
    try{keys=JSON.parse(entry)}catch{continue}
    if(!Array.isArray(keys)||keys.length!==2 || (value!=='add'&&value!=='remove'))continue
    const [prop,location]=keys, edits=editsByProp.get(prop)||new Map<string,Override>()
    edits.set(location,value);editsByProp.set(prop,edits)
  }
  const hidden=removedEntries(doc,'Location')
  const locations=[...items.values()].filter(a=>a.category==='Locations'&&!hidden.has(a.id))
  for(const location of locations){
    sceneIdsByLocation.set(location.key,location.scenes)
    propsByLocation.set(location.key,[]);itemsByLocation.set(location.key,[])
    for(const scene of location.scenes){
      const names=locationsByScene.get(scene)||[]
      names.push(location.key);locationsByScene.set(scene,names)
    }
  }
  const alphabetical=(a:VisualAsset,b:VisualAsset)=>a.name.localeCompare(b.name,undefined,{numeric:true})
  for(const prop of items.values()){
    if(prop.category==='Scene'||prop.category==='Locations')continue
    const scripted=new Set<string>()
    for(const scene of prop.scenes)for(const location of locationsByScene.get(scene)||[])scripted.add(location)
    if(prop.category==='Props')scriptLocationsByProp.set(prop.key,scripted)
    const effective=new Set(scripted)
    for(const [location,mode] of editsByProp.get(prop.key)||[]){
      if(mode==='remove')effective.delete(location)
      else if(sceneIdsByLocation.has(location))effective.add(location)
    }
    const matched=[...effective].map(key=>items.get(key)!).sort(alphabetical)
    locationsByItem.set(prop.key,matched)
    if(prop.category==='Props')locationsByProp.set(prop.key,matched)
    for(const location of matched){
      itemsByLocation.get(location.key)!.push(prop)
      if(prop.category==='Props')propsByLocation.get(location.key)!.push(prop)
    }
  }
  for(const list of [...propsByLocation.values(),...itemsByLocation.values()])list.sort(alphabetical)
  return {locationsByItem,itemsByLocation,locationsByProp,propsByLocation,scriptLocationsByProp,sceneIdsByLocation}
}

const cache=new WeakMap<Y.Doc,{index?:ReturnType<typeof buildIndex>}>()
export function propLocationIndex(doc:Y.Doc) {
  let entry=cache.get(doc)
  if(!entry){
    const state:{index?:ReturnType<typeof buildIndex>}={}
    doc.on('beforeObserverCalls',(txn:Y.Transaction)=>{if(txn.changed.size)state.index=undefined})
    cache.set(doc,state);entry=state
  }
  return entry.index??=buildIndex(doc)
}

export {setPropLocation as setItemLocation,propLocationOverride as itemLocationOverride}
