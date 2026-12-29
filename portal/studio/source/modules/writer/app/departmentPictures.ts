import type * as Y from 'yjs'
import {bindArtwork} from './artworkBindings'
import {addDreamReference,dreamReferencesFor} from './dreamReferences'
import {dreamColumn} from './departmentLayout'
import {placements} from './projectBoard'
import {readBoardDrag} from './projectBoardDrag'
import {addSheetNames,setSheetAppearance} from './sheetAppearance'
import {imagesFor,sceneKey,visualInventory,type ImageRef,imageOrigin} from './visualAssets'

export type DepartmentPictureTarget={category:string;scene:string;owner?:string;reference?:boolean}

export function availableDepartmentTarget(doc:Y.Doc,target:DepartmentPictureTarget){
  const {items}=visualInventory(doc)
  if(!items.has(sceneKey(target.scene)))return false
  if(!target.owner)return true
  const owner=items.get(target.owner)
  return owner?.category===target.category&&owner.scenes.has(target.scene)
}

// The native drag carries only IDs. Resolve pixels and labels from the receiving project.
function droppedPictures(doc:Y.Doc,data:DataTransfer){
  const link=readBoardDrag(data,doc)
  if(!link)return []
  const links=link.key==='@placements'?(()=>{
    const cards=new Map(placements(doc).map(card=>[card.id,card]))
    return (link.ids||[]).flatMap(id=>{
      const card=cards.get(id)
      return card?.kind==='reference'&&card.imageId?[{key:card.key,imageId:card.imageId}]:[]
    })
  })():[link]
  const pictures=new Map<string,{image:ImageRef;isDream:boolean;assetKey:string}>()
  const dreams=links.some(ref=>ref.key==='@dream')?new Map(dreamReferencesFor(doc).map(image=>[image.id,image])):null
  for(const ref of links){
    if(!ref.imageId)continue
    const isDream=ref.key==='@dream'
    const image=isDream?dreams?.get(ref.imageId):imagesFor(doc,ref.key).find(item=>item.id===ref.imageId)
    if(image)pictures.set(ref.key+'\u0000'+image.id,{image,isDream,assetKey:ref.key})
  }
  return [...pictures.values()]
}

export function attachDepartmentPictures(doc:Y.Doc,data:DataTransfer,target:DepartmentPictureTarget){
  if(!availableDepartmentTarget(doc,target))return 0
  const pictures=droppedPictures(doc,data)
  if(!pictures.length)return 0
  const inventory=visualInventory(doc),refs=target.category===dreamColumn||target.reference
  const category=target.category===dreamColumn?'':target.category
  const existingDreams=refs?new Set(dreamReferencesFor(doc,category,target.scene).map(i=>i.src)):null
  let count=0
  doc.transact(()=>{
    for(const {image,assetKey} of pictures){
      const name=image.title?.trim()||image.name||'Untitled item'
      if(existingDreams){
        if(existingDreams.has(image.src))continue
        addDreamReference(doc,category,target.scene,image.src,name);existingDreams.add(image.src);count++;continue
      }
      let owner=target.owner
      if(!owner){
        const source=inventory.items.get(assetKey)
        if(source?.category===category){
          owner=source.key
          if(!source.scenes.has(target.scene))setSheetAppearance(doc,owner,target.scene,true)
        }else owner=addSheetNames(doc,category,[name],target.scene)[0]
      }
      if(!owner)continue
      if((image.sourceOwner||image.owner)!==owner)bindArtwork(doc,image.id,owner,target.scene)
      count++
    }
  },imageOrigin)
  return count
}
