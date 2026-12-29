import {useContext,useEffect,useReducer} from 'react'
import type * as Y from 'yjs'
import {WriterContext} from './RevisionSwitch'
import {ScopeMessages} from './ItemDiscussion'
import {projectGroups} from './messageGroups'
import {InspectorLists} from './InspectorLists'
import {BreakdownLayoutControl,useBreakdownLayout} from './SceneBreakdownLayout'
import {ProductionItemTracking} from './ProductionItemTracking'
import {productionCompletion} from './sheetData'
import {ConversationTaskRow} from './MessageTasks'
import {conversationTasks} from './conversationTasks'
import {boardThread} from './threadBoardData'
import {projectPlacements,placements,listRows,addBoardListEntries,updateBoardText} from './projectBoard'
export function BoardListInspector({doc,id,readOnly}:{doc:Y.Doc;id:string;readOnly:boolean}){
 const [,update]=useReducer(n=>n+1,0),me=useContext(WriterContext)
 useEffect(()=>{doc.on('update',update);return()=>{doc.off('update',update)}},[doc])
 const all=placements(doc),list=all.find(c=>c.id===id),channels=projectGroups(doc),routes=doc.getMap<string>('listChannel'),group=routes.get(id)||''
 const [layout,setLayout]=useBreakdownLayout('asset.list')
 if(!list)return <p>List removed.</p>
 const rows=listRows(doc,list,all.filter(c=>c.folder===id)),tasks=doc.getMap<boolean>('listTaskEnabled')
 const suggested=channels.find(c=>[list.department,list.text,...all.filter(c=>c.id===list.folder).map(c=>c.text)].some(n=>n&&n.toLowerCase()===c.name.toLowerCase()))
 const record=projectPlacements(doc).get(id)!
 const completion=productionCompletion(doc,rows.flatMap(r=>r.link?.key?[r.link.key]:[]))
 const linked=conversationTasks(doc).filter(t=>boardThread(doc,t.threadId)?.boardCardId===id)
 return <section className="board-list-inspector"><input aria-label="List title" value={list.text} readOnly={readOnly} onChange={e=>updateBoardText(doc,id,e.target.value)}/>
 <InspectorLists scope="asset.list" rememberExpanded layout={layout} actions={<BreakdownLayoutControl label="List inspector layout" value={layout} onChange={setLayout}/>} lists={[
 {id:'items',title:'Items',initialOpen:true,count:rows.length,content:<><ul>{rows.map(row=><li key={row.id}>{row.name}</li>)}</ul>{!readOnly&&<input placeholder="Add item" aria-label="Add list item" onKeyDown={e=>{if(e.key==='Enter'&&e.currentTarget.value.trim()){addBoardListEntries(doc,id,[e.currentTarget.value]);e.currentTarget.value=''}}}/>}</>},
 {id:'details',title:'Details',content:<textarea aria-label="List description" placeholder="Description" readOnly={readOnly} value={String(record.get('description')||'')} onChange={e=>record.set('description',e.target.value)}/>},
 {id:'production',title:'Production',content:<><strong>{completion.percent}%</strong> · {completion.done} of {completion.total} linked items complete</>},
 {id:'tasks',title:'Tasks',content:<><label><input type="checkbox" checked={tasks.has(id)} disabled={readOnly} onChange={e=>e.target.checked?tasks.set(id,true):tasks.delete(id)}/> Track list</label><ProductionItemTracking doc={doc} assetKey={JSON.stringify(['Lists',id])} readOnly={readOnly}/>{linked.length>0&&<ul>{linked.map(task=><ConversationTaskRow key={task.id} task={task} doc={doc} readOnly={readOnly} insideItem onItem={()=>{}}/>)}</ul>}</>},
 {id:'discussion',title:'Discussion',content:<><ScopeMessages doc={doc} me={me} readOnly={readOnly} scope={{kind:'project',boardCardId:id}} label="Message this list"/><details><summary>Channel settings</summary><select aria-label="Discussion channel" value={group} disabled={readOnly} onChange={e=>e.target.value?routes.set(id,e.target.value):routes.delete(id)}><option value="">List only</option>{channels.map(c=><option key={c.id} value={c.id}>{c.name}{c===suggested?' (suggested)':''}</option>)}</select></details></>}
 ]}/></section>
}
