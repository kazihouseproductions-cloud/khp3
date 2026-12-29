import type * as Y from 'yjs'
import {feedbackThreads} from './feedback'
import {assetsOf} from './assets'
import {artworkById,assetCover,imagesFor,sceneKey,visualInventory,type ImageRef} from './visualAssets'

export const frameChoices=(doc:Y.Doc)=>doc.getMap<string>('sceneMasterFrames')

const commentGallery=new WeakMap<Y.Doc,Map<string,ImageRef[]>>()
const watching=new WeakSet<Y.Doc>()
function artworkInComments(doc:Y.Doc){
  const existing=commentGallery.get(doc)
  if(existing)return existing
  if(!watching.has(doc)){
    watching.add(doc);doc.on('beforeObserverCalls',(t:Y.Transaction)=>{if(t.changed.size)commentGallery.delete(doc)})
  }
  const result=new Map<string,ImageRef[]>()
  if(doc.getMap('feedbackAttachments').size){
    const blocks=assetsOf(doc).byBlock,images=artworkById(doc)
    for(const thread of feedbackThreads(doc)){
      const block=thread.source.selection?.blockId,scene=block&&blocks.get(block)
      if(!scene)continue
      const refs=result.get(scene)||[]
      for(const message of [thread,...thread.replies])for(const picture of message.images){
        const ref=picture.sourceImageId&&images.get(picture.sourceImageId)
        if(ref)refs.push(ref)
      }
      result.set(scene,refs)
    }
  }
  commentGallery.set(doc,result);return result
}
export function sceneArt(doc:Y.Doc,scene:string):ImageRef[]{
  const entries=visualInventory(doc).byScene.get(scene)||[]
  const art=[...entries.flatMap(a=>imagesFor(doc,a.key)),...(artworkInComments(doc).get(scene)||[])]
  return [...new Map(art.map(image=>[image.id,image])).values()]
}

export function sceneCover(doc:Y.Doc,scene:string):ImageRef|undefined{
  if(!scene)return
  const mode=frameChoices(doc).get(scene)||'auto'
  if(mode==='none')return
  const items=visualInventory(doc).byScene.get(scene)||[]
  const location=items.find(a=>a.category==='Locations'&&a.uses.some(u=>u.blockId===scene))
  const locationImage=location&&assetCover(doc,location.key)
  if(mode==='location')return locationImage
  if(mode!=='auto'){
    const chosen=sceneArt(doc,scene).find(r=>r.id===mode)
    if(chosen)return chosen
  }
  return assetCover(doc,sceneKey(scene))||locationImage||sceneArt(doc,scene)[0]
}

