import type * as Y from 'yjs'
import {normalizedName} from './catalog'
import {editorOrigin} from './model'
import {photoFrame,photoFrames} from './photoFrame'
import {addSheetNames} from './sheetAppearance'
import {setPropLocation} from './propLocations'
import {addSheetItem,assignmentColumns,sheetColumns,setAssetStage,setCell} from './sheetData'
import {coverOrder,imagesFor,imageDescription,primaryId,readImageCaption,setCoverOrder,setImageAssignmentField,setPrimary,storeImage,visualInventory,writeImageCaption,writeImageDescription,writeImageTitle,type VisualAsset} from './visualAssets'

/** Duplicate this production item, linking the new copy to the supplied scene scope. */
export function duplicateProductionItem(doc:Y.Doc,asset:VisualAsset,scenes:Iterable<string>=asset.scenes){
  const peers=[...visualInventory(doc).items.values()].filter(a=>a.category===asset.category)
  const names=new Set(peers.map(a=>normalizedName(a.name))),base=asset.name.replace(/\s+\d+$/,'')||asset.name
  let suffix=2
  while(names.has(normalizedName(base+' '+suffix)))suffix++
  const images=imagesFor(doc,asset.key),pin=primaryId(doc,asset.key)
  let key=''
  doc.transact(()=>{
    key=addSheetNames(doc,asset.category,[base+' '+suffix],[...scenes])[0]||''
    if(!key)return
    const cells=doc.getMap<string>('sheetCells')
    for(const field of [...assignmentColumns,...sheetColumns(doc)]){
      const value=cells.get(JSON.stringify([asset.key,field.id]))
      if(value)setCell(doc,key,field.id,value)
    }
    const stage=doc.getMap<string>('sheetStages').get(asset.key)
    if(stage!==undefined)setAssetStage(doc,key,stage,'not-started')
    if(coverOrder(doc,asset.key)==='stage')setCoverOrder(doc,key,'stage')
    for(const image of [...images].sort((a,b)=>(a.revisedAt??a.added)-(b.revisedAt??b.added)||a.id.localeCompare(b.id))){
      const id=storeImage(doc,key,image.src,image.name,image.stage),copy={...image,id,owner:key}
      if(image.title!==undefined)writeImageTitle(doc,copy,image.title)
      const caption=readImageCaption(doc,image.id),description=imageDescription(doc,image.id),frame=photoFrame(doc,image)
      if(caption)writeImageCaption(doc,id,caption)
      if(description)writeImageDescription(doc,copy,description)
      if(frame)photoFrames(doc).set(id,{...frame})
      if(image.assignedTo)setImageAssignmentField(doc,copy,'assignedTo',image.assignedTo)
      if(image.dueDate)setImageAssignmentField(doc,copy,'dueDate',image.dueDate)
      if(image.id===pin)setPrimary(doc,key,id)
    }
  },editorOrigin)
  return key
}

// Shared-scene and variation lists are projections. Editing the projection must
// preserve both the source screenplay and the production item in its department.
export function changeInspectorRelation(doc:Y.Doc,owner:string,scope:string,assetKey:string,visible:boolean){
  doc.transact(()=>doc.getMap<boolean>('inspectorItemRelations').set(JSON.stringify([owner,scope,assetKey]),visible),editorOrigin)
}
export function inspectorRelatedItems(doc:Y.Doc,owner:string,scope:string,base:VisualAsset[]){
  const entries=doc.getMap<boolean>('inspectorItemRelations')
  if(!entries.size)return base
  const rows=new Map(base.map(a=>[a.key,a])),inventory=visualInventory(doc).items
  for(const [id,visible] of entries){
    let pair;try{pair=JSON.parse(id)}catch{continue}
    if(!Array.isArray(pair)||pair[0]!==owner||pair[1]!==scope)continue
    const item=inventory.get(pair[2])
    if(visible&&item)rows.set(item.key,item)
    else rows.delete(pair[2])
  }
  return [...rows.values()]
}

// Link a planned item without adding it to every scene that mentions its owner.
export function linkDepartmentItem(doc:Y.Doc,owner:VisualAsset,category:string,name:string){
  if(!name.trim()||!category||category===owner.category)return ''
  const label=normalizedName(name)
  const existing=[...visualInventory(doc).items.values()].find(row=>row.category===category&&normalizedName(row.name)===label)
  let key=''
  doc.transact(()=>{
    key=existing?.key||addSheetItem(doc,category,name,'')
    if(!key||key===owner.key)return
    if(owner.category==='Locations')setPropLocation(doc,key,owner.key,'add')
    else if(category==='Locations')setPropLocation(doc,owner.key,key,'add')
    else changeInspectorRelation(doc,owner.key,category,key,true)
  },editorOrigin)
  return key
}
