import {validTaskDate} from '../lib/task-date'
export {validTaskDate} from '../lib/task-date'
import type * as Y from 'yjs'
import {editorOrigin} from './model'
import {writableDiscussion} from './threadActors'
import type {Writer} from './revisions'
import {mentionsWriter} from './messageGroups'

export type Mention={id:string;token:string}
export type TaskAssignment={title:string;assignee:Writer;dueDate?:string}
export type ConversationTask={id:string;threadId:string;messageId:string;title:string;assignee:Writer;creator:Writer;assetId?:string;assetIds?:string[];createdAt:string;dueDate?:string;fromMessage?:boolean;quote?:string}
const assignments=(doc:Y.Doc)=>doc.getMap<ConversationTask>('conversationTasks')
const completions=(doc:Y.Doc)=>doc.getMap<boolean>('conversationTaskCompletion')
const messageMentions=(doc:Y.Doc)=>doc.getMap<Mention[]>('selectedMessageMentions')
function tokenPattern(token:string){
  const escaped=token.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
  return new RegExp('(?<![\\p{L}\\p{M}\\p{N}_])'+escaped+'(?![\\p{L}\\p{M}\\p{N}_])','giu')
}
export function saveSelectedMentions(doc:Y.Doc,messageId:string,body:string,people:Mention[],writer:Writer){
  if(!messageId||!writableDiscussion(doc,writer))return
  const selected=people.filter(p=>p.id&&p.token.startsWith('@')&&tokenPattern(p.token).test(body))
  if(selected.length)doc.transact(()=>messageMentions(doc).set(messageId,selected),editorOrigin)
}
export function messageTargetsWriter(doc:Y.Doc,messageId:string,body:string,writer:Writer){
  const selected=messageMentions(doc).get(messageId)||[]
  let remainder=body
  for(const person of selected){
    if(!tokenPattern(person.token).test(body))continue
    if(person.id.toLowerCase()===writer.id.toLowerCase())return true
    remainder=remainder.replace(tokenPattern(person.token),' ')
  }
  return mentionsWriter(remainder,writer)
}
export function saveConversationTask(doc:Y.Doc,threadId:string,messageId:string,draft:TaskAssignment,writer:Writer,items?:string|string[],from?:{id:string;quote?:string}){
  const title=draft.title.trim().slice(0,200),dueDate=draft.dueDate?.trim()
  if(!title||!threadId||!messageId||!draft.assignee.id||dueDate&&!validTaskDate(dueDate)||!writableDiscussion(doc,writer))return ''
  const store=assignments(doc),id=from?.id||messageId
  if(store.has(id))return id
  const assetIds=[...new Set((typeof items==='string'?[items]:items||[]).filter(Boolean))]
  const task:ConversationTask={id,threadId,messageId,title,assignee:{...draft.assignee},creator:{...writer},createdAt:new Date().toISOString(),
    ...(dueDate?{dueDate}:{}),...(assetIds.length?{assetId:assetIds[0],assetIds}:{}),
    ...(from?{fromMessage:true,...(from.quote?{quote:from.quote.slice(0,12000)}:{})}:{})}
  doc.transact(()=>store.set(id,task),editorOrigin)
  return id
}
// Older tasks use their source message ID as the task ID.
export const conversationTask=(doc:Y.Doc,id:string)=>assignments(doc).get(id)
export const taskItemIds=(task:ConversationTask)=>task.assetIds?.length?task.assetIds:task.assetId?[task.assetId]:[]
const messagesIndex=new WeakMap<Y.Doc,{rows:Map<string,ConversationTask[]>|null}>()
export function tasksForMessage(doc:Y.Doc,messageId:string){
  const entries=assignments(doc)
  let index=messagesIndex.get(doc)
  if(!index){
    const state:{rows:Map<string,ConversationTask[]>|null}={rows:null}
    index=state;messagesIndex.set(doc,state);entries.observe(()=>{state.rows=null})
  }
  if(!index.rows){
    index.rows=new Map()
    for(const task of entries.values()){
      const rows=index.rows.get(task.messageId)||[]
      rows.push(task);index.rows.set(task.messageId,rows)
    }
    for(const rows of index.rows.values())rows.sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id))
  }
  return index.rows.get(messageId)||[]
}
export function conversationTasks(doc:Y.Doc){
  return [...assignments(doc).values()].sort((a,b)=>Number(taskDone(doc,a.id))-Number(taskDone(doc,b.id))||b.createdAt.localeCompare(a.createdAt)||a.id.localeCompare(b.id))
}
export const taskDone=(doc:Y.Doc,id:string)=>completions(doc).get(id)===true
export function setTaskDone(doc:Y.Doc,id:string,on:boolean){
  if(!assignments(doc).has(id)||!writableDiscussion(doc)||taskDone(doc,id)===on)return
  doc.transact(()=>{if(on)completions(doc).set(id,true);else completions(doc).delete(id)},editorOrigin)
}
