import type * as Y from 'yjs'
import type {DraftImage,FeedbackImage} from './feedback'
import type {Writer} from './revisions'
import {editorOrigin,orderedBlocks} from './model'
import {artworkBindings,bindArtwork} from './artworkBindings'
import {discussionImageId} from './artFeedbackData'
import {artworkById,registerAttachmentArtwork,visualInventory} from './visualAssets'
import {messageAssetId,messageAssetKey,type MessageRef} from './messageReferenceData'
import {writableDiscussion} from './threadActors'

type ImageLink={imageId:string;ref:MessageRef}
const savedLinks=(doc:Y.Doc)=>doc.getMap<ImageLink>('messagePhotoLinks')
const images=(doc:Y.Doc)=>doc.getMap<FeedbackImage>('feedbackAttachments')
const indexes=new WeakMap<Y.Doc,{rows?:Map<string,MessageRef[]>}>()
export function messagePhotoRefs(doc:Y.Doc,imageId:string):MessageRef[]{
  let cache=indexes.get(doc)
  if(!cache){
    const fresh:{rows?:Map<string,MessageRef[]>}={}
    doc.on('beforeObserverCalls',(tx:Y.Transaction)=>{if(tx.changed.size)fresh.rows=undefined})
    indexes.set(doc,fresh);cache=fresh
  }
  if(!cache.rows){
    const rows=new Map<string,MessageRef[]>(),items=visualInventory(doc).items
    function add(id:string,ref:MessageRef){
      const refs=rows.get(id)||[]
      if(!refs.some(entry=>entry.kind===ref.kind&&entry.id===ref.id))refs.push(ref)
      rows.set(id,refs)
    }
    function owner(id:string,key:string){
      const item=items.get(key)
      if(item&&item.category!=='Scene')add(id,{kind:'asset',id:messageAssetId(doc,key)})
    }
    for(const entry of savedLinks(doc).values())add(entry.imageId,entry.ref)
    const parents=new Map<string,string>()
    for(const image of artworkById(doc).values()){
      owner(image.id,image.owner)
      if(image.owner.startsWith('["Scene","@artwork-versions:')){
        try{const [,key]=JSON.parse(image.owner);parents.set(image.id,key.slice('@artwork-versions:'.length))}catch{}
      }
    }
    for(const link of artworkBindings(doc).values())owner(link.imageId,link.owner)
    for(const child of parents.keys()){
      const seen=new Set([child]);let ancestor=parents.get(child)
      while(ancestor&&!seen.has(ancestor)){
        seen.add(ancestor)
        for(const ref of rows.get(ancestor)||[])if(ref.kind==='asset')add(child,ref)
        ancestor=parents.get(ancestor)
      }
    }
    cache.rows=rows
  }
  return cache.rows.get(discussionImageId(doc,imageId))||[]
}
function findAttachment(doc:Y.Doc,id:string,messageId?:string){
  const files=images(doc),direct=files.get(id)
  if(direct&&(!messageId||messageId===direct.messageId))return direct
  if(messageId){
    const linked=files.get('linked:'+JSON.stringify([messageId,id]))
    if(linked)return linked
  }
  for(const file of files.values())if((file.id===id||file.sourceImageId===id)&&(!messageId||file.messageId===messageId))return file
}
export function linkMessagePhoto(doc:Y.Doc,imageId:string,ref:MessageRef,me:Writer,messageId?:string){
  if(!writableDiscussion(doc,me)||!imageId||!ref.id)return false
  const id=discussionImageId(doc,imageId),file=findAttachment(doc,id,messageId),source=artworkById(doc).get(id)
  if(!source&&!file)return false
  if(ref.kind==='passage'&&!orderedBlocks(doc).some(block=>block.get('id')===ref.id))return false
  if(ref.kind==='image'&&(discussionImageId(doc,ref.id)===id||!artworkById(doc).has(discussionImageId(doc,ref.id))&&!findAttachment(doc,discussionImageId(doc,ref.id))))return false
  if(ref.kind==='asset'){
    const owner=messageAssetKey(doc,ref.id),asset=visualInventory(doc).items.get(owner)
    if(!asset||asset.category==='Scene')return false
    let registered=!!source
    doc.transact(()=>{
      if(!registered&&file)registered=registerAttachmentArtwork(doc,id,file.id,owner)
      if(!registered)return
      // Keep independent links when two people simultaneously pin the same new picture in different galleries.
      if(!source||source.owner!==owner)bindArtwork(doc,id,owner,'')
    },editorOrigin)
    return registered
  }
  const key=JSON.stringify([id,ref.kind,ref.id])
  if(!savedLinks(doc).has(key))doc.transact(()=>savedLinks(doc).set(key,{imageId:id,ref}),editorOrigin)
  return true
}
export function linkPostedImages(doc:Y.Doc,messageId:string,files:DraftImage[],refs:MessageRef[],me:Writer){
  for(const file of files)for(const ref of refs)linkMessagePhoto(doc,file.sourceImageId||file.id,ref,me,messageId)
}
