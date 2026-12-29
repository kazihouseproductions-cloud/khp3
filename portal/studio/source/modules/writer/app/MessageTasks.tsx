'use client'
import {useCallback,useContext,useEffect,useReducer,useRef,useSyncExternalStore} from 'react'
import type * as Y from 'yjs'
import {assetStage,cellValue,setAssetStage,setCell} from './sheetData'
import {visualInventory,type VisualAsset} from './visualAssets'
import {departmentRemoved} from './catalog'
import {departmentName} from './departments'
import {editorOrigin} from './model'
import {conversationTasks,setTaskDone,taskDone,taskItemIds,type ConversationTask} from './conversationTasks'
import {messageAssetKey} from './messageReferenceData'
import {boardThread,subscribeBoard} from './threadBoardData'
import {MessageNavigation} from './ItemDiscussion'
import {TaskDue} from './AssignmentFields'
import './conversationTasks.css'
import {SceneAssetLink} from './InspectorListView'
import {ItemRowMenu} from './ItemRowMenu'
import {duplicateProductionItem} from './productionItemActions'
import {ItemMetadataToggle,ProductionItemMetadata,useItemMetadataVisibility,type ItemMetadataVisibility} from './ProductionItemTracking'

type Props={children?:import('react').ReactNode;doc:Y.Doc;readOnly:boolean;onItem:(key:string)=>void;onConversation?:(threadId:string,messageId:string)=>void}
function TaskRow({doc,item,readOnly,onItem,fields}:Props&{item:VisualAsset;fields:ItemMetadataVisibility}){
  const rename=useRef<()=>void>(null)
  return <li className="production-tracked-row">
    <div><small>{departmentName(doc,item.category)}</small><SceneAssetLink doc={doc} asset={item} readOnly={readOnly} onOpen={onItem} renameRef={rename}/></div>
    <ProductionItemMetadata doc={doc} assetKey={item.key} visible={fields} readOnly={readOnly}/>
    {!readOnly&&<ItemRowMenu label={item.name} rename={()=>rename.current?.()} duplicate={()=>duplicateProductionItem(doc,item)}
      removeLabel="Clear task fields and keep the production item" remove={()=>doc.transact(()=>{
        setAssetStage(doc,item.key,'','not-started');setCell(doc,item.key,'Assigned to','');setCell(doc,item.key,'Due date','')
      },editorOrigin)}/>}
  </li>
}
export function ConversationTaskRow({doc,task,readOnly,onItem,onConversation,insideItem}:Props&{task:ConversationTask;insideItem?:boolean}){
  const done=taskDone(doc,task.id),inventory=visualInventory(doc).items
  const items=insideItem?[]:taskItemIds(task).map(id=>inventory.get(messageAssetKey(doc,id))).filter(item=>!!item)
  const source=onConversation&&boardThread(doc,task.threadId)
  return <li className="conversation-task-row" data-done={done||undefined}>
    <input type="checkbox" aria-label={'Complete task '+task.title} checked={done} disabled={readOnly} onChange={e=>setTaskDone(doc,task.id,e.target.checked)}/>
    <span className="task-title" title={task.quote||task.title}>{task.title}</span><small>{task.assignee.name}</small><TaskDue value={task.dueDate}/>
    {items.map(item=><button key={item.key} type="button" className="task-item" onClick={()=>onItem(item.key)}>{item.name}</button>)}
    {source&&<button type="button" className="task-source" onClick={()=>onConversation!(task.threadId,task.messageId)}>Conversation</button>}
  </li>
}
export function tasksForItem(doc:Y.Doc,key:string){
  return conversationTasks(doc).filter(task=>taskItemIds(task).some(id=>messageAssetKey(doc,id)===key))
}
export function useLinkedTaskCount(doc:Y.Doc,key:string){
  const subscribe=useCallback((refresh:()=>void)=>subscribeBoard(doc,refresh),[doc])
  const read=()=>tasksForItem(doc,key).length
  return useSyncExternalStore(subscribe,read,read)
}
export function LinkedItemTasks({doc,itemKey,readOnly}:{doc:Y.Doc;itemKey:string;readOnly:boolean}){
  const navigation=useContext(MessageNavigation),[,changed]=useReducer(n=>n+1,0)
  useEffect(()=>subscribeBoard(doc,changed),[doc])
  const rows=tasksForItem(doc,itemKey)
  if(!rows.length)return null
  return <ul className="asset-linked-task-list" aria-label="Linked tasks">{rows.map(task=><ConversationTaskRow key={task.id} task={task} doc={doc}
    readOnly={readOnly} insideItem onItem={()=>{}} onConversation={navigation.onConversation}/>)}</ul>
}
export function MessageTasks({doc,readOnly,onItem,onConversation,children}:Props){
  const [,refresh]=useReducer((v:number)=>v+1,0)
  useEffect(()=>{doc.on('update',refresh);return ()=>{doc.off('update',refresh)}},[doc])
  const [fields,setFields]=useItemMetadataVisibility()
  const items=[...visualInventory(doc).items.values()].filter(item=>item.category!=='Scene'&&!departmentRemoved(doc,item.category)&&(
    assetStage(doc,item.key)||cellValue(doc,item.key,'Assigned to')||cellValue(doc,item.key,'Due date')
  )).sort((a,b)=>{
    const due=(k:string)=>cellValue(doc,k,'Due date')||'9999'
    return due(a.key).localeCompare(due(b.key))||a.name.localeCompare(b.name)
  })
  const assignments=conversationTasks(doc),count=items.length+assignments.length
  return <section className="message-tasks" aria-label="Production tasks">
    <header><span>{count} {count===1?'task':'tasks'}</span><ItemMetadataToggle value={fields} onChange={setFields}/></header>
    {count?<ul>{assignments.map(task=><ConversationTaskRow key={task.id} task={task} doc={doc} readOnly={readOnly} onItem={onItem} onConversation={onConversation}/>)}{items.map(item=><TaskRow key={item.key} item={item} doc={doc} readOnly={readOnly} onItem={onItem} fields={fields}/>)}</ul>:<p className="threads-empty">Tasks assigned in conversations and tracked production items appear here.</p>}
    {children}
  </section>
}
