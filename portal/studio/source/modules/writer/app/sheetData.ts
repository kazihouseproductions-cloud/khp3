import type * as Y from 'yjs'
import {learnProp, setPresence, taggedPropId} from './assets'
import {addTag, listEntries, nameRange, normalizedName, parseSceneHeading, removedEntries} from './catalog'
import {editorOrigin} from './model'
import {addStage,assetKey,changeStage,imagesByOwner,imagesFor,namedKey,setImageAssignmentField,setStageOrder,stagesFor,visualInventory, type VisualAsset} from './visualAssets'
import {setSheetAppearance} from './sheetAppearance'
import {writers} from './revisions'
import {choiceName,cleanChoice,registerChoice,registeredChoices,relabelChoice,rememberChoice} from './choiceNames'
import {propLocationIndex} from './propLocations'
import {screenplayLayout,type Entry} from './sceneLayout'

export type SheetColumn = {id:string; label:string; type:'text'|'choice'|'date'; choices:string[]; created:number}
export const assignmentColumns:SheetColumn[]=[
  {id:'Assigned to',label:'Assigned to',type:'choice',choices:[],created:0},
  {id:'Start date',label:'Start date',type:'date',choices:[],created:0},
  {id:'Due date',label:'Due date',type:'date',choices:[],created:0},
  {id:'Description',label:'Description',type:'text',choices:[],created:0},
]
export const fixedColumns=['Item','Department','Scenes','Scene count','Dialogue lines','Scene coverage','Locations','Cast','Props','Uses','Images','Stage','Threads','Task',...assignmentColumns.map(c=>c.id),'Scene headings','Time of day']
// Count spoken lines, including explicit newlines, independently for the two sides of dual dialogue.
const lineCache=new WeakMap<ReturnType<typeof screenplayLayout>,Map<string,Map<string,number>>>()
export function castDialogueLines(doc:Y.Doc){
  const layout=screenplayLayout(doc),known=lineCache.get(layout)
  if(known)return known
  const totals=new Map<string,Map<string,number>>()
  for(const scene of layout.scenes){
    let speaker=''
    const read=(entries:Entry[],previous='')=>{
      let who=previous
      for(const entry of entries){
        if(entry.type==='Character')who=normalizedName(nameRange(entry.text.toString(),'Character').name)
        else if(entry.type==='Dialogue'&&who){
          const count=entry.text.toString().split('\n').filter(line=>line.trim()).length
          if(count){const scenes=totals.get(who)||new Map<string,number>();scenes.set(scene.id,(scenes.get(scene.id)||0)+count);totals.set(who,scenes)}
        }else if(entry.type!=='Parenthetical')who=''
      }
      return who
    }
    for(const row of scene.rows){
      if('entry'in row)speaker=read([row.entry],speaker)
      else{row.columns.forEach(column=>read(column));speaker=''}
    }
  }
  lineCache.set(layout,totals)
  return totals
}
// Cross-department links follow shared scenes. Props and locations also have production overrides.
const relationCache=new WeakMap<ReturnType<typeof visualInventory>,Map<string,Map<string,VisualAsset[]>>>()
export function relatedAssets(doc:Y.Doc,key:string,category:string,sceneId=''):VisualAsset[]{
  const inventory=visualInventory(doc),item=inventory.items.get(key)
  if(!item)return []
  if(item.category!=='Scene'&&category==='Locations')return propLocationIndex(doc).locationsByItem.get(key)||[]
  if(item.category==='Locations'&&category!=='Scene')return (propLocationIndex(doc).itemsByLocation.get(key)||[]).filter(other=>other.category===category)
  let cache=relationCache.get(inventory)
  if(!cache){cache=new Map();relationCache.set(inventory,cache)}
  const id=JSON.stringify([key,sceneId])
  let matches=cache.get(id)
  if(!matches){
    matches=new Map()
    const seen=new Set<string>()
    for(const scene of item.scenes){
      if(sceneId&&scene!==sceneId)continue
      for(const entry of inventory.byScene.get(scene)||[]){
        if(seen.has(entry.key)||entry.key===key||entry.category==='Scene')continue
        seen.add(entry.key)
        const rows=matches.get(entry.category)||[]
        rows.push(entry);matches.set(entry.category,rows)
      }
    }
    for(const rows of matches.values())rows.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}))
    cache.set(id,matches)
  }
  return matches.get(category)||[]
}
const columns = (doc:Y.Doc) => doc.getMap<SheetColumn>('sheetColumns')
export function sheetColumns(doc:Y.Doc){
  return [...columns(doc).values()].sort((a,b)=>a.created-b.created || a.id.localeCompare(b.id))
}
export function createColumn(doc:Y.Doc,label:string,type:SheetColumn['type'],rawChoices:string){
  const name=label.trim(), existing=[...fixedColumns,...sheetColumns(doc).map(c=>c.label)]
  if(!name)return 'Enter a column name.'
  if(existing.some(n=>normalizedName(n)===normalizedName(name)))return 'A column with this name already exists.'
  const choices=[...new Set(rawChoices.split(',').map(v=>v.trim()).filter(Boolean))]
  if(type==='choice' && !choices.length)return 'Enter at least one dropdown option.'
  const id='column:'+crypto.randomUUID()
  doc.transact(()=>columns(doc).set(id,{id,label:name,type,choices,created:Date.now()}),editorOrigin)
  return ''
}
const values=(doc:Y.Doc)=>doc.getMap<string>('sheetCells')
export const cellValue=(doc:Y.Doc,key:string,column:string)=>choiceName(doc,column,values(doc).get(JSON.stringify([key,column]))||'')
export function setCell(doc:Y.Doc,key:string,column:string,value:string){
  const id=JSON.stringify([key,column]), cells=values(doc)
  const previous=cells.get(id)||''
  if(previous===value)return
  doc.transact(()=>{
    if(column==='Assigned to'||columns(doc).get(column)?.type==='choice'){
      rememberChoice(doc,column,previous);rememberChoice(doc,column,value)
    }
    if(value)cells.set(id,value);else cells.delete(id)
  },editorOrigin)
}
export function stageField(doc:Y.Doc,key:string){
  return 'Stage/'+(doc.getMap<string>('itemDepartments').get(key)||visualInventory(doc).items.get(key)?.category||key.split(':')[0])
}
export const stagesEnabled=(doc:Y.Doc,field:string)=>doc.getMap<boolean>('departmentStageEnabled').get(field)!==false
function departmentStages(doc:Y.Doc,field:string){
  const custom=doc.getMap<string[]>('departmentStageOptions').get(field)
  if(custom)return custom
  const category=field.slice(6).toLowerCase()
  if(category==='art')return ['Concept','Rough','Final']
  if(category==='animation')return ['Animatic','Blocking','Animation','Polish','Final delivery']
  return stagesFor(doc)
}
export const assetStage=(doc:Y.Doc,key:string)=>doc.getMap<string>('sheetStages').get(key)||''
// Removing the sheet override follows the current artwork. An explicitly blank override means the checklist has not started.
export function inheritedAssetStage(doc:Y.Doc,key:string,artworkStage?:string){
  return doc.getMap<string>('sheetStages').get(key)===''?'':choiceName(doc,'Stage',artworkStage||'')
}
export function setAssetStage(doc:Y.Doc,key:string,stage:string,whenEmpty:'artwork'|'not-started'='artwork'){
  const stages=doc.getMap<string>('sheetStages')
  stage=stage.trim()
  const explicit=!!stage||whenEmpty==='not-started'
  if(explicit?stages.get(key)===stage:!stages.has(key))return
  doc.transact(()=>{if(explicit)stages.set(key,stage);else stages.delete(key)},editorOrigin)
}

export function productionStage(doc:Y.Doc,key:string){
  return assetStage(doc,key)||inheritedAssetStage(doc,key,imagesFor(doc,key)[0]?.stage)
}
export function isCompleteStage(doc:Y.Doc,stage:string){
  const current=normalizedName(choiceName(doc,'Stage',stage))
  return !!current&&['Final','Final delivery','Done','Library'].some(label=>normalizedName(choiceName(doc,'Stage',label))===current)
}
export function stageFilterValue(stage:string){
  return ['@empty','@complete','@incomplete'].includes(stage)||stage.startsWith('@stage:')?'@stage:'+stage:stage
}
export function stageFilterLabel(doc:Y.Doc,filter:string){
  return choiceName(doc,'Stage',filter.startsWith('@stage:')?filter.slice(7):filter)
}
export function matchesStageFilter(doc:Y.Doc,key:string,filter:string){
  if(!filter)return true
  const stage=productionStage(doc,key)
  if(filter==='@empty')return !stage
  if(filter==='@complete')return productionCompletion(doc,[key]).done===1
  if(filter==='@incomplete')return productionCompletion(doc,[key]).done===0
  return !!stage&&normalizedName(stage)===normalizedName(stageFilterLabel(doc,filter))
}
export function productionCompletion(doc:Y.Doc,assetKeys:Iterable<string>){
  const keys=new Set(assetKeys)
  let done=0
  for(const key of keys)if(doc.getMap<boolean>('itemCompletion').get(key)??isCompleteStage(doc,productionStage(doc,key)))done++
  return {done,total:keys.size,percent:keys.size?Math.round(100*done/keys.size):0}
}

// Options are shared by column across departments, including choices already used by older scripts.
export function sheetChoices(doc:Y.Doc,field:string){
  if(field.startsWith('Stage/'))return departmentStages(doc,field)
  const options=new Map<string,string>()
  const add=(raw:string)=>{const name=choiceName(doc,field,raw);if(name&&!options.has(normalizedName(name)))options.set(normalizedName(name),name)}
  if(field==='Stage'){
    stagesFor(doc).forEach(add)
    doc.getMap<string>('sheetStages').forEach(add)
  }else{
    columns(doc).get(field)?.choices.forEach(add)
    if(field==='Assigned to'){
      for(const writer of writers(doc).values())add(writer.name)
      for(const images of imagesByOwner(doc).values())for(const image of images)if(image.assignedTo)add(image.assignedTo)
    }
    values(doc).forEach((v,key)=>{if(JSON.parse(key)[1]===field)add(v)})
  }
  registeredChoices(doc,field).forEach(add)
  return [...options.values()]
}
function proposedChoice(doc:Y.Doc,field:string,raw:string){
  const label=cleanChoice(raw).slice(0,field==='Stage'?64:160)
  return field==='Stage'&&normalizedName(label)==='FINAL'?(choiceName(doc,field,label)||'Done'):label
}
export function addSheetChoice(doc:Y.Doc,field:string,raw:string){
  const name=proposedChoice(doc,field,raw)
  if(!name)return ''
  const existing=sheetChoices(doc,field).find(s=>normalizedName(s)===normalizedName(name))
  if(existing)return existing
  if(field.startsWith('Stage/')){doc.getMap<string[]>('departmentStageOptions').set(field,[...departmentStages(doc,field),name]);return name}
  doc.transact(()=>{registerChoice(doc,field,name);if(field==='Stage')addStage(doc,name)},editorOrigin)
  return name
}
export function editSheetChoice(doc:Y.Doc,field:string,previous:string,raw:string){
  const next=proposedChoice(doc,field,raw),options=sheetChoices(doc,field)
  if(!options.includes(previous))return 'This option changed. Open the list again.'
  if(next===previous)return ''
  if(next&&options.some(s=>s!==previous&&normalizedName(s)===normalizedName(next)))return 'An option already uses that name.'
  if(field.startsWith('Stage/')){
    doc.transact(()=>{
      doc.getMap<string[]>('departmentStageOptions').set(field,options.map(s=>s===previous?next:s).filter(Boolean))
      for(const [key,value] of doc.getMap<string>('sheetStages'))if(value===previous&&stageField(doc,key)===field)doc.getMap('sheetStages').set(key,next)
      const codes=doc.getMap<string>('stageCodes'),oldKey=JSON.stringify([field,previous]),code=codes.get(oldKey);if(code){codes.delete(oldKey);if(next)codes.set(JSON.stringify([field,next]),code)}
      relabelChoice(doc,field,previous,next)
    },editorOrigin)
    return ''
  }
  if(field==='Stage'&&!next&&options.length<2)return 'Keep at least one artwork stage.'
  doc.transact(()=>{
    if(field==='Stage'){
      const stages=doc.getMap<string>('sheetStages'),fallback=options.find(s=>s!==previous)!
      for(const [key,v] of stages)if(choiceName(doc,field,v)===previous){if(next)stages.set(key,next);else stages.delete(key)}
      for(const images of imagesByOwner(doc).values())for(const image of images)if(image.stage===previous)changeStage(doc,image,next||fallback)
    }else{
      if(field==='Assigned to'){
        for(const images of imagesByOwner(doc).values())for(const image of images){
          if(image.assignedTo===previous)setImageAssignmentField(doc,image,'assignedTo',next)
        }
      }
      for(const [key,v] of values(doc))if(JSON.parse(key)[1]===field&&choiceName(doc,field,v)===previous){
        if(next)values(doc).set(key,next);else values(doc).delete(key)
      }
    }
    relabelChoice(doc,field,previous,next)
    if(field==='Stage')setStageOrder(doc,options.map(s=>s===previous?next:s).filter(Boolean))
  },editorOrigin)
  return ''
}

// Register planned items even before a screenplay mentions them. Existing assets
// keep their identity when the same item is assigned to an additional scene.
export function addSheetItem(doc:Y.Doc,category:string,value:string,scene:string){
  const raw=value.trim().replace(/\s+/g,' ')
  if(!raw||!category)return ''
  const name=category==='Locations'?parseSceneHeading(raw).location:category==='Cast'?normalizedName(raw):raw
  if(!name)return ''
  for(const [owner,assigned] of doc.getMap<string>('itemDepartments')){
    if(assigned!==category)continue
    const asset=visualInventory(doc).items.get(owner)
    if(asset&&normalizedName(asset.name)===normalizedName(name)){
      if(scene)setSheetAppearance(doc,owner,scene,true)
      return owner
    }
  }
  let key=namedKey(category,name)
  doc.transact(()=>{
    if(category==='Cast'||category==='Locations'){
      const kind=category==='Cast'?'Character':'Location', id=normalizedName(name)
      listEntries(doc,kind).set(id,name);removedEntries(doc,kind).delete(id)
      if(scene){if(category==='Cast')setPresence(doc,scene,name,true);else addTag(doc,scene,category,name)}
    }else if(category==='Props'){
      const id=scene?taggedPropId(doc,scene,name):learnProp(doc,name)
      key=id?assetKey(category,id):''
    }else{
      const planned=doc.getMap<string>('sheetItems')
      if(!planned.has(key))planned.set(key,name)
      if(scene)addTag(doc,scene,category,name)
    }
  },editorOrigin)
  return key
}

