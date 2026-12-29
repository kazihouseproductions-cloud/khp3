import type * as Y from 'yjs'
import {departmentRemoved} from './catalog'
import {departmentName} from './departments'
import {visualInventory} from './visualAssets'
import {presentationName} from './assetNames'
import {editorOrigin} from './model'
import {getMessageRefs,messageAssetId,type MessageRef} from './messageReferenceData'

export type ItemSuggestion={id:string;name:string;department:string;token:string}
export type ItemToken={token:string;id:string}
type TagMatch={start:number;end:number;token:string;id?:string}
const normalize=(value:string)=>value.normalize('NFKC').toLowerCase()
export const itemSearchKey=(value:string)=>normalize(value).replace(/[^\p{L}\p{M}\p{N}]+/gu,'')
const tagPattern=/(?<![\p{L}\p{M}\p{N}_#])#([\p{L}\p{N}_][\p{L}\p{M}\p{N}_’'-]*)/gu
const tagged=(doc:Y.Doc)=>doc.getMap<ItemToken[]>('messageItemTags')

type Index={list:ItemSuggestion[];aliases:Map<string,ItemSuggestion[]>;longest:number}
const indexes=new WeakMap<Y.Doc,{value?:Index}>()
function index(doc:Y.Doc){
  let entry=indexes.get(doc)
  if(!entry){
    const fresh:{value?:Index}={}
    doc.on('beforeObserverCalls',(tx:Y.Transaction)=>{if(tx.changed.size)fresh.value=undefined})
    indexes.set(doc,fresh);entry=fresh
  }
  if(entry.value)return entry.value
  const list:ItemSuggestion[]=[],aliases=new Map<string,ItemSuggestion[]>()
  let longest=0
  for(const item of visualInventory(doc).items.values()){
    if(item.category==='Scene'||departmentRemoved(doc,item.category))continue
    const name=presentationName(item.name),slug=itemSearchKey(name)
    if(!slug)continue
    const token='#'+name.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).join('')
    const row={id:messageAssetId(doc,item.key),name,department:departmentName(doc,item.category),token}
    list.push(row);longest=Math.max(longest,slug.length)
    const hits=aliases.get(slug)||[];hits.push(row);aliases.set(slug,hits)
  }
  list.sort((a,b)=>a.name.localeCompare(b.name)||a.department.localeCompare(b.department)||a.id.localeCompare(b.id))
  entry.value={list,aliases,longest};return entry.value
}
export const suggestedItems=(doc:Y.Doc)=>index(doc).list
export function itemTokens(doc:Y.Doc,text:string,preferred:readonly MessageRef[]=[],stored:readonly ItemToken[]=[]):TagMatch[]{
  if(!text.includes('#'))return []
  const catalog=index(doc),names=new Map(stored.map(row=>[normalize(row.token),row.id]))
  const max=Math.max(catalog.longest,...stored.map(row=>itemSearchKey(row.token).length))
  const preferredIds=new Set(preferred.filter(ref=>ref.kind==='asset').map(ref=>ref.id))
  const matches:TagMatch[]=[]
  for(const hit of text.matchAll(tagPattern)){
    const start=hit.index,firstEnd=start+hit[0].length
    let best:TagMatch={start,end:firstEnd,token:hit[0]},end=firstEnd
    for(;;){
      const token=text.slice(start,end),alias=itemSearchKey(token)
      if(!alias||alias.length>max)break
      const options=catalog.aliases.get(alias)||[]
      const picked=options.filter(row=>preferredIds.has(row.id))
      const id=names.get(normalize(token))||(picked.length===1?picked[0].id:options.length===1?options[0].id:undefined)
      if(id)best={start,end,token,id}
      const next=/^[ \t]+[\p{L}\p{N}_][\p{L}\p{M}\p{N}_’'-]*/u.exec(text.slice(end))
      if(!next)break
      end+=next[0].length
    }
    matches.push(best)
  }
  return matches
}
export function addItemTagRefs(doc:Y.Doc,body:string,refs:MessageRef[],chosen:ItemToken[]=[]){
  const linked=[...refs]
  const tokens=itemTokens(doc,body,refs,chosen)
  for(const tag of tokens)if(tag.id&&!linked.some(ref=>ref.kind==='asset'&&ref.id===tag.id))linked.push({kind:'asset',id:tag.id})
  return {refs:linked,tags:tokens.flatMap(tag=>tag.id?[{id:tag.id,token:tag.token}]:[])}
}
export function rememberItemTags(doc:Y.Doc,messageId:string,tags:ItemToken[]){
  if(messageId&&tags.length)doc.transact(()=>tagged(doc).set(messageId,tags),editorOrigin)
}
export function messageTokens(doc:Y.Doc,messageId:string,body:string){
  return itemTokens(doc,body,getMessageRefs(doc,messageId),tagged(doc).get(messageId)||[])
}
// Older messages can contain a matching hashtag without a stored item reference.
export function linkedMessageRefs(doc:Y.Doc,messageId:string,body:string){
  const refs=getMessageRefs(doc,messageId)
  if(!body.includes('#')||tagged(doc).has(messageId))return refs
  return addItemTagRefs(doc,body,refs).refs
}
