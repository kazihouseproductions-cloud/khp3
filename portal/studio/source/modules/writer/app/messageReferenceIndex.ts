import type * as Y from 'yjs'
import { artworkById, visualInventory, type ImageRef } from './visualAssets'
import { discussionImage } from './threadBoardData'
import { discussionImageId } from './artFeedbackData'
import { orderedBlocks } from './model'
import { sceneNumbers } from './writing'
import { departmentRemoved } from './catalog'
import { departmentName } from './departments'
import { messageAssetId, messageAssetKey, type MessageRef } from './messageReferenceData'
import type { FeedbackImage } from './feedback'

export type ReferenceOption={ref:MessageRef; target:string; label:string; context:string; image?:ImageRef; searchText?:string}
type Options = Map<string,ReferenceOption>
type Index = {revision:number; images?:Options; assets?:Options; passages?:Options}
const indices=new WeakMap<Y.Doc,Index>()
function index(doc:Y.Doc){
  const old=indices.get(doc)
  if(old)return old
  const value:Index={revision:0}
  indices.set(doc,value)
  doc.on('beforeObserverCalls',(tx:Y.Transaction)=>{
    if(!tx.changed.size)return
    value.revision++;value.images=undefined;value.assets=undefined;value.passages=undefined
  })
  return value
}
export const referenceRevision=(doc:Y.Doc)=>index(doc).revision
function passages(doc:Y.Doc){
  const cache=index(doc)
  if(cache.passages)return cache.passages
  const out:Options=new Map(), numbering=sceneNumbers(doc)
  let scene=''
  for(const block of orderedBlocks(doc)){
    const id=block.get('id'), type=block.get('type'), text=block.get('text').toString().trim()
    if(type==='Scene Heading'){
      const num=numbering.get(id)
      scene=[num?'Scene '+num:'',text||'Untitled scene'].filter(Boolean).join(' · ')
    }
    out.set(id,{ref:{kind:'passage',id},target:id,label:text||'Empty paragraph',
      context:type==='Scene Heading'?['Scene heading',numbering.get(id)].filter(Boolean).join(' · '):[scene,type].filter(Boolean).join(' · '),searchText:text})
  }
  return cache.passages=out
}
function assets(doc:Y.Doc){
  const cache=index(doc)
  if(cache.assets)return cache.assets
  const out:Options=new Map()
  for(const item of visualInventory(doc).items.values()){
    if(item.category==='Scene')continue
    const ref:MessageRef={kind:'asset',id:messageAssetId(doc,item.key)}
    out.set(item.key,{ref,target:item.key,label:item.name,context:departmentName(doc,item.category)||item.category})
  }
  return cache.assets=out
}
function images(doc:Y.Doc){
  const cache=index(doc)
  if(cache.images)return cache.images
  const rows:Options=new Map(), inventory=visualInventory(doc)
  function add(id:string){
    const image=discussionImage(doc,id)
    if(!image)return
    const canonical=discussionImageId(doc,image.id)
    if(rows.has(canonical))return
    const owner=inventory.items.get(image.owner)?.name
    const label=image.title?.trim()||image.name?.trim()||owner||'Untitled image'
    rows.set(canonical,{ref:{kind:'image',id:canonical},target:image.id,label,context:[owner&&owner!==label?owner:'',image.stage].filter(Boolean).join(' · '),image})
  }
  for(const id of artworkById(doc).keys())add(id)
  for(const id of doc.getMap<FeedbackImage>('feedbackAttachments').keys())add(id)
  return cache.images=rows
}
export function referenceOptions(doc:Y.Doc,kind:MessageRef['kind']):ReferenceOption[]{
  if(kind==='image')return [...images(doc).values()].sort((a,b)=>(b.image?.added||0)-(a.image?.added||0)||a.label.localeCompare(b.label))
  if(kind==='asset')return [...assets(doc).values()].filter(row=>!departmentRemoved(doc,visualInventory(doc).items.get(row.target)?.category||'')).sort((a,b)=>a.label.localeCompare(b.label)||a.context.localeCompare(b.context))
  return [...passages(doc).values()].filter(row=>row.searchText)
}
export function resolveMessageRef(doc:Y.Doc,ref:MessageRef){
  switch(ref.kind){
    case 'image':return images(doc).get(discussionImageId(doc,ref.id))
    case 'asset':return assets(doc).get(messageAssetKey(doc,ref.id))
    case 'passage':return passages(doc).get(ref.id)
  }
}
