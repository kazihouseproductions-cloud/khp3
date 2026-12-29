import type * as Y from 'yjs'
import { editorOrigin } from './model'
import { writableDiscussion } from './threadActors'

export type MessageRef = {kind:'image'|'passage'|'asset'; id:string}
export type PictureUser = string | {id?:string; email?:string; name?:string} | null | undefined
const kinds = new Set(['image','passage','asset'])
function referenceList(value:unknown):MessageRef[]{
  if(!Array.isArray(value))return []
  const seen=new Set<string>()
  return value.flatMap(ref=>{
    if(!ref||!kinds.has(ref.kind)||typeof ref.id!=='string'||!ref.id)return []
    const key=JSON.stringify([ref.kind,ref.id])
    if(seen.has(key))return []
    seen.add(key)
    return [{kind:ref.kind,id:ref.id}]
  })
}
export function getMessageRefs(doc:Y.Doc,messageId:string):MessageRef[]{
  return referenceList(doc.getMap('messageReferences').get(messageId))
}
export function setMessageRefs(doc:Y.Doc,messageId:string,refs:readonly MessageRef[]|null|undefined){
  if(!messageId||!writableDiscussion(doc))return
  const map=doc.getMap<MessageRef[]>('messageReferences'), next=referenceList(refs)
  if(JSON.stringify(next)===JSON.stringify(getMessageRefs(doc,messageId)))return
  doc.transact(()=>{if(next.length)map.set(messageId,next);else map.delete(messageId)},editorOrigin)
}

// Asset names can form catalog keys. Preserve an identity through renames, including when a
// different item later takes the original name. Selecting a reference never writes to the project.
const assetTargets=(doc:Y.Doc)=>doc.getMap<string>('messageAssetTargets')
export function messageAssetId(doc:Y.Doc,key:string){
  const targets=assetTargets(doc)
  for(const [id,target] of targets)if(target===key)return id
  let id=key
  for(let generation=1;targets.has(id);generation++)id=JSON.stringify([key,generation])
  return id
}
export function messageAssetKey(doc:Y.Doc,id:string){
  const target=assetTargets(doc).get(id)
  if(target)return target
  try{
    const pair=JSON.parse(id)
    if(Array.isArray(pair)&&typeof pair[0]==='string'&&Number.isInteger(pair[1]))return pair[0]
  }catch{}
  return id
}
export function moveMessageAssetReference(doc:Y.Doc,oldKey:string,newKey:string){
  if(!oldKey||!newKey||oldKey===newKey)return
  const targets=assetTargets(doc)
  const ids=[...targets].filter(([,to])=>to===oldKey).map(([id])=>id)
  if(!ids.length)ids.push(messageAssetId(doc,oldKey))
  doc.transact(()=>{for(const id of ids)targets.set(id,newKey)},editorOrigin)
}
export function pictureUserId(me:PictureUser){
  if(typeof me==='string')return me.trim()
  return me?.id?.trim()||me?.email?.trim().toLowerCase()||''
}
const pictureBookmarks=(doc:Y.Doc)=>doc.getMap<number>('savedMessagePictures')
const savedKey=(me:PictureUser,id:string)=>JSON.stringify([pictureUserId(me),id])
export function pictureIsSaved(doc:Y.Doc,me:PictureUser,id:string){
  return !!pictureUserId(me)&&pictureBookmarks(doc).has(savedKey(me,id))
}
export function setPictureSaved(doc:Y.Doc,me:PictureUser,id:string,save:boolean,readOnly=false){
  const user=pictureUserId(me),name=typeof me==='object'&&me?.name||user
  if(!user||!id||readOnly||!writableDiscussion(doc,{id:user,name}))return
  const marks=pictureBookmarks(doc),key=savedKey(me,id)
  if(marks.has(key)===save)return
  doc.transact(()=>{if(save)marks.set(key,Date.now());else marks.delete(key)},editorOrigin)
}
export function savedPictureIds(doc:Y.Doc,me:PictureUser){
  const user=pictureUserId(me)
  if(!user)return []
  const rows:{id:string;at:number}[]=[]
  for(const [key,at] of pictureBookmarks(doc)){
    try{
      const pair=JSON.parse(key)
      if(Array.isArray(pair)&&pair[0]===user&&typeof pair[1]==='string')rows.push({id:pair[1],at})
    }catch{}
  }
  return rows.sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id)).map(row=>row.id)
}
