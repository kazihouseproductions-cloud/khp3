import type * as Y from 'yjs'
import type {Writer} from './revisions'

const sessions=new WeakMap<Y.Doc,{writer:Writer;readOnly:boolean;projectId:string}>()
export function registerThreadActor(doc:Y.Doc|null|undefined,writer:Writer,readOnly:boolean,projectId=doc?.guid||''){
  const session={writer:{...writer},readOnly,projectId}
  if(doc)sessions.set(doc,session)
  return ()=>{if(doc&&sessions.get(doc)===session)sessions.set(doc,{...session,readOnly:true})}
}
export const threadProjectId=(doc:Y.Doc)=>sessions.get(doc)?.projectId||doc.guid
export function contentWriter(doc:Y.Doc){return sessions.get(doc)?.writer}
export function writableDiscussion(doc:Y.Doc,writer?:Writer){
  const current=sessions.get(doc)
  return !doc.isDestroyed&&(!current||(!current.readOnly&&(!writer||writer.id===current.writer.id)))
}
export type ArtworkUpload={imageId:string;name:string;assetKey?:string;sceneId?:string;sourceImageId?:string;messageId?:string;added:number;author:string;authorId:string}
export const artworkUploads=(doc:Y.Doc)=>doc.getMap<ArtworkUpload>('artworkUploads')
export function stampUpload(doc:Y.Doc,row:Y.Map<unknown>,imageId:string,name:string,added:number,assetKey?:string,sceneId?:string){
  const actor=contentWriter(doc)
  if(actor){row.set('uploaderId',actor.id);row.set('uploaderName',actor.name)}
  const uploads=artworkUploads(doc)
  if(!uploads.has(imageId))uploads.set(imageId,{imageId,name,added,...(assetKey?{assetKey}:{}),...(sceneId?{sceneId}:{}),author:actor?.name||'',authorId:actor?.id||''})
}
export type ArtworkChange={imageId:string;authorId:string;author:string;createdAt:string;body:string}
export const artworkChanges=(doc:Y.Doc)=>doc.getMap<ArtworkChange>('artworkChanges')
export function recordArtworkChange(doc:Y.Doc,imageId:string,body:string){
  const writer=contentWriter(doc)
  if(!writer||!writableDiscussion(doc,writer))return
  artworkChanges(doc).set(crypto.randomUUID(),{imageId,body,authorId:writer.id,author:writer.name,createdAt:new Date().toISOString()})
}

