import type * as Y from 'yjs'
import {anchorText,resolveAssetAnchor,taggedPropId,type AssetAnchor} from './assets'
import {orderedBlocks,editorOrigin} from './model'
import {artworkById,visualInventory,assetKey,type ImageRef} from './visualAssets'
import {existingMarginHome,marginArtworkAnchors} from './scriptMarginArtwork'
import {bindArtwork} from './artworkBindings'
import {addSheetItem} from './sheetData'
import {addTag} from './catalog'
import {screenplayLayout} from './sceneLayout'

export function projectArtwork(doc:Y.Doc,id:string){
  return artworkById(doc).get(id)
}
function pointedElements(x:number,y:number){
  return document.elementsFromPoint?.(x,y)||[document.elementFromPoint?.(x,y)]
}
export function dropArtworkOnComment(doc:Y.Doc,image:ImageRef,x:number,y:number){
  const target=pointedElements(x,y).map(el=>el?.closest('[data-feedback-drop]')).find(Boolean)
  if(!target)return
  const event=new CustomEvent('cutroom-bind-image',{bubbles:true,cancelable:true,detail:{doc,image}})
  return target.dispatchEvent(event)?'rejected':'attached'
}
export function deliverArtworkToComment(doc:Y.Doc,image:ImageRef,x:number,y:number){
  return dropArtworkOnComment(doc,image,x,y)==='attached'
}

export function dropOutsideArtworkBoard(card:HTMLElement|undefined,board:HTMLElement|null,x:number,y:number){
  if(!card||!board)return false
  const handle=card.querySelector('.art-binding-handle')
  if(!handle)return false
  const surface=pointedElements(x,y).find(el=>el&&!card.contains(el))
  const target=surface?.closest('[data-feedback-drop],[data-art-item],.sp-editable[data-block]')
  if(!target||board.contains(target))return false
  return !handle.dispatchEvent(new CustomEvent('cutroom-link-outside-board',{cancelable:true,detail:{target,x,y}}))
}
export function feedbackCopy(image:ImageRef){
  return {id:crypto.randomUUID(),name:image.title?.trim()||image.name,src:image.src,sourceImageId:image.id}
}
type Span={blockId:string;start:number;end:number}
export function captureArtworkRanges(doc:Y.Doc,spans:Span[]){
  const rows=new Map(orderedBlocks(doc).map(b=>[b.get('id'),b]))
  return spans.flatMap(s=>{const b=rows.get(s.blockId),a=b&&anchorText(b,s.start,s.end);return a?[a]:[]})
}
export function currentArtworkRanges(doc:Y.Doc,anchors:AssetAnchor[]){
  const rows=new Map(orderedBlocks(doc).map(b=>[b.get('id'),b]))
  return anchors.flatMap(a=>{const b=rows.get(a.blockId),s=b&&resolveAssetAnchor(doc,b,a);return b&&s?[{blockId:a.blockId,...s,text:b.get('text').toString().slice(s.start,s.end)}]:[]})
}
export function tagForArtworkRange(doc:Y.Doc,ranges:Span[]){
  const r=ranges[0]
  if(!r)return
  if(ranges.length!==1)return
  const inventory=visualInventory(doc),hits=(inventory.byBlock.get(r.blockId)||[]).filter(h=>h.start<=r.start&&h.end>=r.end).sort((a,b)=>(a.end-a.start)-(b.end-b.start))
  return hits.length?inventory.items.get(hits[0].key):undefined
}

export function linkArtworkToPassage(doc:Y.Doc,id:string,anchors:AssetAnchor[],choice?:{category:string;label:string}){
  const spans=currentArtworkRanges(doc,anchors)
  if(!projectArtwork(doc,id)||!spans.length||spans.length!==anchors.length)throw Error('This image or passage is no longer available.')
  const scene=screenplayLayout(doc).sceneFor.get(spans[0].blockId)
  if(!scene)throw Error('Add a scene heading before linking this passage.')
  const found=tagForArtworkRange(doc,spans)
  if(!found&&!choice)return ''
  const home=existingMarginHome(doc,id)
  let owner=found?.key||''
  doc.transact(()=>{
    if(!owner&&choice){
      const name=choice.label.trim()
      if(!name||name.length>120)throw Error('Enter an item name up to 120 characters.')
      if(choice.category==='Props'){
        const prop=taggedPropId(doc,scene,name,anchors[0])
        if(prop)owner=assetKey('Props',prop)
      }else{
        owner=addSheetItem(doc,choice.category,name,scene)
        if(owner)addTag(doc,scene,choice.category,name,anchors[0].blockId,anchors[0])
      }
    }
    if(!owner)throw Error('The item could not be linked.')
    if(home)marginArtworkAnchors(doc).set(id,home)
    bindArtwork(doc,id,owner,scene,anchors)
  },editorOrigin)
  return owner
}

export function linkArtworkToItem(doc:Y.Doc,id:string,owner:string,scene=''){
  if(!projectArtwork(doc,id)||!visualInventory(doc).items.has(owner))throw Error('This image or item is no longer available.')
  const home=existingMarginHome(doc,id)
  let key=''
  doc.transact(()=>{
    if(home)marginArtworkAnchors(doc).set(id,home)
    key=bindArtwork(doc,id,owner,scene)
  },editorOrigin)
  return key
}

