import type * as Y from 'yjs'
import {editorOrigin} from './model'
import {writableDiscussion} from './threadActors'
import {messageAssetId,messageAssetKey} from './messageReferenceData'
import type {Writer} from './revisions'

const groups=(doc:Y.Doc)=>doc.getMap<string>('messagingGroups')
const memberships=(doc:Y.Doc)=>doc.getMap<string>('messagingMembers')
const spaces=(doc:Y.Doc)=>doc.getMap<string>('messagingSpaces')
const memberKey=(group:string,writer:Writer)=>JSON.stringify([group,writer.id.trim().toLowerCase()])
export const joinedAt=(doc:Y.Doc,group:string,writer:Writer)=>memberships(doc).get(memberKey(group,writer))
export const groupLabel=(doc:Y.Doc,group:string)=>groups(doc).get(group)
export const groupSpace=(doc:Y.Doc,group:string)=>spaces(doc).get(group)||''
export const cleanGroupName=(name:string)=>name.trim().replace(/^#+/,'').trim().replace(/\s+/gu,' ')
const folded=(value:string)=>value.normalize('NFKC').toLowerCase()
export function projectGroups(doc:Y.Doc){
  return [...groups(doc)].map(([id,name])=>({id,name,space:groupSpace(doc,id)})).sort((a,b)=>a.name.localeCompare(b.name))
}
export function groupWithName(doc:Y.Doc,name:string){
  const normalized=folded(cleanGroupName(name))
  return [...groups(doc)].find(([,other])=>folded(other)===normalized)?.[0]
}
export function renameGroup(doc:Y.Doc,id:string,label:string,me:Writer){
  const name=cleanGroupName(label),other=groupWithName(doc,name)
  if(!writableDiscussion(doc,me)||!groups(doc).has(id)||!name||name.length>64||(other&&other!==id))return false
  if(groupLabel(doc,id)!==name)doc.transact(()=>groups(doc).set(id,name),editorOrigin)
  return true
}
export function setGroupSpace(doc:Y.Doc,id:string,label:string,me:Writer){
  const name=label.trim().replace(/\s+/gu,' ')
  if(!writableDiscussion(doc,me)||!groups(doc).has(id)||name.length>64)return false
  const existing=[...spaces(doc).values()].find(space=>folded(space)===folded(name))
  doc.transact(()=>{if(name)spaces(doc).set(id,existing||name);else spaces(doc).delete(id)},editorOrigin)
  return true
}
export function joinGroup(doc:Y.Doc,group:string,writer:Writer,join:boolean){
  if(!writableDiscussion(doc,writer)||!groupLabel(doc,group))return false
  const map=memberships(doc),key=memberKey(group,writer)
  doc.transact(()=>{if(join){if(!map.has(key))map.set(key,new Date().toISOString())}else map.delete(key)},editorOrigin)
  return true
}
export function addGroupPeople(doc:Y.Doc,group:string,writer:Writer,ids:string[],projectPeople:Writer[]){
  if(!writableDiscussion(doc,writer)||!groupLabel(doc,group))return false
  const directory=new Map(projectPeople.map(person=>[person.id.toLowerCase(),person]))
  if(ids.some(id=>!directory.has(id.toLowerCase())))return false
  const map=memberships(doc),at=new Date().toISOString()
  doc.transact(()=>{for(const id of ids){
    const key=memberKey(group,directory.get(id.toLowerCase())!)
    if(!map.has(key))map.set(key,at)
  }},editorOrigin)
  return true
}

export type GroupEvent='artwork'|'feedback'
export type GroupRule={department:string;assetId?:string;since:string;event?:GroupEvent}
export type GroupRuleInput={department:string;assetKey?:string;event?:GroupEvent}
export type RuleEdit=GroupRuleInput&{key:string}
const rules=(doc:Y.Doc)=>doc.getMap<GroupRule>('messagingGroupRules')
type ExtraRule=GroupRule&{group:string;key:string;position:number}
const moreRules=(doc:Y.Doc)=>doc.getMap<ExtraRule>('messagingGroupRuleEntries')
const primary='@first'
function groupRuleRows(doc:Y.Doc,id:string){
  const first=rules(doc).get(id)
  const found:{key:string;rule:GroupRule;position:number}[]=first?[{key:primary,rule:first,position:-1}]:[]
  for(const rule of moreRules(doc).values())if(rule.group===id)found.push({key:rule.key,rule,position:rule.position})
  found.sort((a,b)=>a.position-b.position||a.key.localeCompare(b.key))
  return found
}
export const groupRule=(doc:Y.Doc,group:string)=>groupRuleRows(doc,group)[0]?.rule
export function editableGroupRules(doc:Y.Doc,group:string):RuleEdit[]{
  return groupRuleRows(doc,group).map(({key,rule})=>({key,department:rule.department,event:rule.event,...(rule.assetId?{assetKey:messageAssetKey(doc,rule.assetId)}:{})}))
}
function sameRule(a:GroupRuleInput,b:GroupRuleInput){
  return a.department===b.department&&a.assetKey===b.assetKey&&a.event===b.event
}
export function editGroupRules(doc:Y.Doc,group:string,before:RuleEdit[],next:RuleEdit[],writer:Writer){
  if(!writableDiscussion(doc,writer)||!groupLabel(doc,group)||next.some(r=>!r.department.trim()))return false
  doc.transact(()=>{
    for(const old of before){
      if(next.some(r=>r.key===old.key))continue
      if(old.key===primary)rules(doc).delete(group)
      else moreRules(doc).delete(JSON.stringify([group,old.key]))
    }
    for(const [position,input] of next.entries()){
      const previous=before.find(r=>r.key===input.key)
      if(previous&&sameRule(previous,input))continue
      const current=input.key===primary?rules(doc).get(group):moreRules(doc).get(JSON.stringify([group,input.key]))
      if(previous&&!current)continue
      const sameScope=current&&previous?.department===input.department&&previous.assetKey===input.assetKey
      const assetId=sameScope?current.assetId:input.assetKey?messageAssetId(doc,input.assetKey):undefined
      const department=sameScope?current.department:input.department.trim()
      const event=current&&previous&&previous.event===input.event?current.event:input.event
      const rule={department,...(assetId?{assetId}:{}),...(event?{event}:{}),since:new Date().toISOString()}
      if(input.key===primary)rules(doc).set(group,rule)
      else moreRules(doc).set(JSON.stringify([group,input.key]),{...rule,group,key:input.key,position})
    }
  },editorOrigin)
  return true
}
export function setGroupRule(doc:Y.Doc,group:string,input:GroupRuleInput|null,writer:Writer){
  const before=editableGroupRules(doc,group)
  return editGroupRules(doc,group,before,input?[{...input,key:primary}]:[],writer)
}
export function groupsForActivity(doc:Y.Doc){
  const result:{id:string;department:string;assetKey?:string;since:string;event:GroupEvent;legacyArtworkFeedback?:boolean}[]=[]
  function add(id:string,rule:GroupRule){
    if(!groups(doc).has(id))return
    result.push({id,department:rule.department,assetKey:rule.assetId?messageAssetKey(doc,rule.assetId):undefined,since:rule.since,event:rule.event||'artwork',...(!rule.event?{legacyArtworkFeedback:true}:{})})
  }
  for(const [id,rule] of rules(doc))add(id,rule)
  for(const rule of moreRules(doc).values())add(rule.group,rule)
  return result
}
export const groupsForUploads=(doc:Y.Doc)=>groupsForActivity(doc).filter(rule=>rule.event==='artwork')
export function createGroup(doc:Y.Doc,label:string,writer:Writer,rule?:GroupRuleInput){
  const name=cleanGroupName(label)
  if(!name||name.length>64||!writableDiscussion(doc,writer))return ''
  const existing=groupWithName(doc,name),base=folded(name)
  const id=existing||(groups(doc).has(base)?crypto.randomUUID():base)
  doc.transact(()=>{
    if(!existing){groups(doc).set(id,name);if(rule)setGroupRule(doc,id,rule,writer)}
    joinGroup(doc,id,writer,true)
  },editorOrigin)
  return id
}
export function hashtags(body:string){
  return [...new Set([...body.matchAll(/(?:^|[^\p{L}\p{M}\p{N}_])#([\p{L}\p{N}_][\p{L}\p{M}\p{N}_-]*)/gu)].map(m=>m[1].normalize('NFKC').toLowerCase()))]
}
export function mentionsWriter(body:string,writer:Writer){
  const aliases=[writer.name.trim(),writer.name.trim().replace(/\s+/g,''),writer.id.replace(/^local:/,'')].filter(Boolean)
  const text=body.normalize('NFKC').toLowerCase()
  return aliases.some(alias=>{
    const target='@'+alias.normalize('NFKC').toLowerCase()
    let at=text.indexOf(target)
    while(at!==-1){
      const word=/[\p{L}\p{M}\p{N}_]/u
      if(!word.test(text[at-1]||'')&&!word.test(text[at+target.length]||''))return true
      at=text.indexOf(target,at+target.length)
    }
    return false
  })
}
