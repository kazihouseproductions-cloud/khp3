import type * as Y from 'yjs'
import {getMessageRefs,messageAssetId} from './messageReferenceData'
import {messagePhotoRefs} from './messageArtwork'
import {discussionImage,type BoardThread} from './threadBoardData'
import {sceneKey,visualInventory} from './visualAssets'

export function taskMessageAssets(doc:Y.Doc,thread:BoardThread,messageId:string){
  const context=new Set<string>(),inventory=visualInventory(doc).items
  function imageItems(id:string){
    const refs=messagePhotoRefs(doc,id).filter(ref=>ref.kind==='asset').map(ref=>ref.id)
    const image=discussionImage(doc,id),owner=image?.sourceOwner||image?.owner
    if(owner&&inventory.has(owner))refs.push(messageAssetId(doc,owner))
    return refs
  }
  if(thread.assetKey)context.add(messageAssetId(doc,thread.assetKey))
  if(thread.imageId)for(const id of imageItems(thread.imageId))context.add(id)
  let recent:string[]=[]
  for(const message of [thread.root,...thread.replies]){
    const refs=getMessageRefs(doc,message.id)
    const owners=refs.flatMap(ref=>ref.kind==='asset'?[ref.id]:ref.kind==='image'?imageItems(ref.id):[])
    for(const image of message.images)owners.push(...imageItems(image.sourceImageId||image.id))
    if(owners.length)recent=owners
    if(message.id===messageId)break
  }
  if(thread.sceneId&&thread.kind==='scene')context.add(messageAssetId(doc,sceneKey(thread.sceneId)))
  return [...new Set([...context,...recent])]
}
