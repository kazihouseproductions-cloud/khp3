import type * as Y from 'yjs'
import {canonicalOwnerKey} from './catalog'
import {orderedBlocks,editorOrigin} from './model'
import {resolveAssetAnchor,type AssetAnchor} from './assets'

export type ArtworkBinding={imageId:string;owner:string;scene:string;anchors:AssetAnchor[]}
export const artworkBindings=(doc:Y.Doc)=>doc.getMap<ArtworkBinding>('artworkBindings')
export const bindingKey=(binding:ArtworkBinding)=>JSON.stringify([binding.imageId,binding.owner,binding.scene,binding.anchors.map(a=>[a.blockId,a.from,a.to])])

export function bindArtwork(doc:Y.Doc,imageId:string,owner:string,scene:string,anchors:AssetAnchor[]=[]){
  if(!imageId||!owner)return ''
  const binding={imageId,owner,scene,anchors},links=artworkBindings(doc),wanted=bindingKey(binding)
  // A rename or a restored paragraph can change the value behind an existing link ID.
  const direct=links.get(wanted)
  const same=direct&&bindingKey(direct)===wanted?wanted:[...links].find(([,previous])=>bindingKey(previous)===wanted)?.[0]
  const key=same||(direct?crypto.randomUUID():wanted)
  if(!links.has(key))doc.transact(()=>links.set(key,binding),editorOrigin)
  return key
}

export function unlinkArtwork(doc:Y.Doc,key:string,sourceOwner?:string){
  const binding=artworkBindings(doc).get(key)
  if(!binding)return
  doc.transact(()=>{
    const links=artworkBindings(doc)
    links.delete(key)
    if(sourceOwner&&canonicalOwnerKey(sourceOwner)!==canonicalOwnerKey(binding.owner)&&
      ![...links.values()].some(other=>other.imageId===binding.imageId&&canonicalOwnerKey(other.owner)===canonicalOwnerKey(binding.owner))){
      const pins=doc.getMap<string>('referencePrimary')
      for(const [owner,id] of pins)if(id===binding.imageId&&canonicalOwnerKey(owner)===canonicalOwnerKey(binding.owner))pins.delete(owner)
    }
    const placements=doc.getMap<{scene:string;block?:string;binding?:string}>('artMarginAnchors')
    const placement=placements.get(binding.imageId)
    if(placement?.binding===key){const {binding:_,...home}=placement;placements.set(binding.imageId,home)}
  },editorOrigin)
}

type BoundRange={imageId:string;owner:string;start:number;end:number}
const rangesByDocument=new WeakMap<Y.Doc,{ranges?:Map<string,BoundRange[]>}>()
export function boundArtworkAt(doc:Y.Doc,blockId:string,index:number){
  let entry=rangesByDocument.get(doc)
  if(!entry){
    const cache:{ranges?:Map<string,BoundRange[]>}={}
    doc.on('beforeObserverCalls',(tx:Y.Transaction)=>{if(tx.changed.size)cache.ranges=undefined})
    rangesByDocument.set(doc,cache);entry=cache
  }
  if(!entry.ranges){
    const ranges=new Map<string,BoundRange[]>()
    const blocks=new Map(orderedBlocks(doc).map(block=>[block.get('id'),block]))
    for(const binding of artworkBindings(doc).values())for(const anchor of binding.anchors){
      const block=blocks.get(anchor.blockId),span=block&&resolveAssetAnchor(doc,block,anchor)
      if(!span)continue
      const list=ranges.get(anchor.blockId)||[]
      list.push({...span,owner:binding.owner,imageId:binding.imageId});ranges.set(anchor.blockId,list)
    }
    entry.ranges=ranges
  }
  return entry.ranges.get(blockId)?.filter(span=>span.start<=index&&index<span.end).sort((a,b)=>(a.end-a.start)-(b.end-b.start))[0]
}

export function boundArtworkPassages(doc:Y.Doc){
  const result=new Map<string,{blockId:string;start:number;end:number;owner:string;binding:string}>()
  const links=artworkBindings(doc)
  if(!links.size)return result
  const blocks=new Map(orderedBlocks(doc).map(b=>[b.get('id'),b])),placements=doc.getMap<{binding?:string}>('artMarginAnchors')
  for(const [key,binding] of links){
    if(result.has(binding.imageId)&&placements.get(binding.imageId)?.binding!==key)continue
    for(const anchor of binding.anchors){
      const block=blocks.get(anchor.blockId),range=block&&resolveAssetAnchor(doc,block,anchor)
      if(range){result.set(binding.imageId,{blockId:anchor.blockId,...range,owner:binding.owner,binding:key});break}
    }
  }
  return result
}
