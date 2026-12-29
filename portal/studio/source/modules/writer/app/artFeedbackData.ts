import type * as Y from 'yjs'
import {editorOrigin} from './model'
import {writableDiscussion} from './threadActors'
import type {Writer} from './revisions'

export type ArtNote={id:string;scene:string;image?:string;whole?:boolean;x:number;y:number;author:string;writer?:string;time:string;body:string}
export type ArtReply={thread:string;body:string;author:string;writer?:string;time:string}
export const artNotes=(doc:Y.Doc)=>doc.getMap<ArtNote>('artBoardNotes')
export const artReplies=(doc:Y.Doc)=>doc.getMap<ArtReply>('artFeedbackReplies')
export const resolvedArt=(doc:Y.Doc)=>doc.getMap<boolean>('artFeedbackResolved')
export function discussionImageId(doc:Y.Doc,id:string){
  return doc.getMap<{sourceImageId?:string}>('feedbackAttachments').get(id)?.sourceImageId||id
}
export function imageNotes(doc:Y.Doc,imageId:string){
  const key=discussionImageId(doc,imageId)
  return [...artNotes(doc).values()].filter(n=>n.image&&discussionImageId(doc,n.image)===key).sort((a,b)=>String(a.time||'').localeCompare(String(b.time||''))||a.id.localeCompare(b.id))
}
export function postArtNote(doc:Y.Doc,image:string,scene:string,body:string,writer:Writer){
  const text=body.trim()
  if(!text||!image||!writableDiscussion(doc,writer))return null
  const id=crypto.randomUUID()
  doc.transact(()=>artNotes(doc).set(id,{id,scene,image:discussionImageId(doc,image),whole:true,x:.5,y:.5,body:text,author:writer.name,writer:writer.id,time:new Date().toISOString()}),editorOrigin)
  return id
}
export function postArtReply(doc:Y.Doc,id:string,body:string,writer:Writer,onStored?:(id:string)=>void){
  const text=body.trim()
  if(!text||!artNotes(doc).has(id)||resolvedArt(doc).get(id)||!writableDiscussion(doc,writer))return false
  const messageId=crypto.randomUUID()
  doc.transact(()=>{artReplies(doc).set(messageId,{thread:id,body:text,author:writer.name,writer:writer.id,time:new Date().toISOString()});onStored?.(messageId)},editorOrigin)
  return true
}
export function resolveArtNote(doc:Y.Doc,id:string,resolved:boolean){
  if(!writableDiscussion(doc)||!artNotes(doc).has(id))return false
  doc.transact(()=>resolvedArt(doc).set(id,resolved),editorOrigin)
  return true
}

