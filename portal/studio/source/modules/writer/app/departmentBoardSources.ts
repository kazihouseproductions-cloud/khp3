import type * as Y from 'yjs'
import {boardCardWidth,boardPosition,dreamReferencesFor,type DepartmentBoardMode} from './dreamReferences'
import {departmentBoardVisibility} from './departmentBoardVisibility'
import {boardPictureHeight,boardSlots,type BoardBox} from './boardArrangement'
import {imagesFor,visualInventory,type ImageRef} from './visualAssets'
import {type DepartmentSource} from './projectBoard'


export function departmentBoardSources(doc:Y.Doc,mode:DepartmentBoardMode,category:string,scene:string){
  const refs:{id:string;key:string;image?:ImageRef}[]=[]
  if(mode==='dream'){
    for(const image of dreamReferencesFor(doc,category||undefined,scene||undefined))refs.push({id:image.id,key:'@dream',image})
  }else{
    const assets=[...visualInventory(doc).items.values()].filter(a=>(!category||a.category===category||category==='Art'&&a.category==='Scene')&&(!scene||a.scenes.has(scene)))
    for(const asset of assets.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})||a.key.localeCompare(b.key))){
      const images=imagesFor(doc,asset.key)
      if(!images.length&&asset.category!=='Scene')refs.push({id:'unpictured:'+asset.key,key:asset.key})
      for(const image of images)refs.push({id:image.sourceOwner?'alias:'+JSON.stringify([asset.key,image.id]):image.id,key:asset.key,image})
    }
  }
  const visible=departmentBoardVisibility(doc,mode,category,scene)
  const inputs=refs.filter(row=>visible.isVisible(row.id)).map(row=>{
    const width=boardCardWidth(doc,mode,category,scene,row.id)||208
    return {...row,width,height:row.image?boardPictureHeight(row.image.src,width)+52:82,saved:boardPosition(doc,mode,category,scene,row.id)}
  })
  const occupied:BoardBox[]=inputs.flatMap(row=>row.saved?[{...row.saved,width:row.width,height:row.height}]:[])
  const next=boardSlots(occupied)
  return inputs.map<DepartmentSource>(row=>({key:row.key,imageId:row.image?.id||'',width:row.width,point:row.saved||next(row.width,row.height)}))
}

