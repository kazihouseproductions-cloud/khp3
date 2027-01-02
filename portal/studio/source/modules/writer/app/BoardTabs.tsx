import {useEffect,useState,useRef,type DragEvent} from 'react'
import type * as Y from 'yjs'
import {Plus,Settings2,Trash2,X} from 'lucide-react'
import {editorOrigin} from './model'
import {boardDragType} from './projectBoardDrag'
import './boardTeam.css'
export const boardTitles={Scenes:'Scenes',Departments:'Departments','Beat Board':'Step board',main:'Freeform',planning:'Planning',storyboard:'Storyboard'}
export function boardFromURL(){
 const p=new URLSearchParams(process.env.KHP_AUTH?parent.qStudio.boardQuery||'':parent.location.search),board=p.get('board')
 return board==='main'&&['Departments','Scenes','Beat Board'].includes(p.get('boardMode')||'')?p.get('boardMode'):board
}
type Tab={name:string;hidden?:boolean;removed?:boolean}
function all(doc:Y.Doc){
 const tabs=doc.getMap<Tab>('boardTabs')
 const ids=[...new Set([...Object.keys(boardTitles),...tabs.keys(),...(!process.env.KHP_AUTH&&parent.qStudio.board?[parent.qStudio.board]:[])])]
 return ids.map(id=>({id,name:boardTitles[id]||'Mood board',...tabs.get(id)}))
}
export function firstBoard(doc:Y.Doc,preferred:string){
 const links=all(doc),selected=links.find(t=>t.id===preferred)
 return selected?.removed||selected?.hidden?links.find(t=>!t.hidden&&!t.removed)?.id||'main':preferred
}
export function BoardTabs({doc,readOnly,active,change,freeformDrop,department}:{doc:Y.Doc;readOnly:boolean;active:string;department?:string;change:(s:string)=>void;freeformDrop?:(e:DragEvent<HTMLButtonElement>)=>void}){
 const el=useRef<HTMLDivElement>(null),[menu,open]=useState(false),[draft,write]=useState(''),[,tick]=useState(0)
 const map=doc.getMap<Tab>('boardTabs')
 useEffect(()=>{const refresh=()=>tick(n=>n+1);map.observe(refresh);return()=>map.unobserve(refresh)},[map])
 useEffect(()=>{
  if(!menu)return
  const away=(e:PointerEvent)=>{if(!el.current?.contains(e.target as Node))open(false)}
  document.addEventListener('pointerdown',away);return()=>document.removeEventListener('pointerdown',away)
 },[menu])
 const tabs=all(doc),shown=tabs.filter(t=>!t.removed&&!t.hidden)
 function save(id:string,value:Tab){
  doc.transact(()=>map.set(id,value),editorOrigin)
  if(id===active&&(value.removed||value.hidden))change(shown.find(t=>t.id!==id)?.id||'main')
 }
 return <nav className="live-board-modes" aria-label="Moodboard views">
  {tabs.filter(t=>shown.includes(t)||t.id===active).map(({id,name})=><button key={id} type="button" data-drop-freeform={id==='main'?true:undefined} aria-pressed={id===active} onClick={()=>change(id)}
   onDragOver={id==='main'&&freeformDrop?e=>{if(e.dataTransfer.types.includes(boardDragType)){e.preventDefault();e.dataTransfer.dropEffect='copy'}}:undefined}
   onDrop={id==='main'?freeformDrop:undefined}>{id==='Departments'&&department?department:name}</button>)}
  {!readOnly&&<div className="boardTabTools" ref={el} onKeyDown={e=>{if(e.key==='Escape')open(false)}}>
   <button type="button" title="Add or manage boards" aria-label="Add or manage boards" aria-expanded={menu} onClick={()=>open(!menu)}><Plus size={15}/><Settings2 size={14}/></button>
   {menu&&<section>
    <div><strong>Boards</strong><button title="Close" onClick={()=>open(false)}><X size={14}/></button></div>
    <form onSubmit={e=>{e.preventDefault();if(!draft.trim())return;const id=crypto.randomUUID();save(id,{name:draft.trim()});write('');change(id);open(false)}}>
     <input autoFocus maxLength={60} aria-label="New board name" placeholder="New board name" value={draft} onChange={e=>write(e.target.value)}/><button type="submit" disabled={!draft.trim()}>Add</button>
    </form>
    {tabs.map(({id,name,removed,hidden})=><div key={id}>
     {removed?<><small>{name}</small><button onClick={()=>save(id,{name})}>Restore</button></>:<>
      <input type="checkbox" title="Show board" aria-label={'Show '+name} checked={!hidden} disabled={!hidden&&shown.length<=1} onChange={e=>save(id,{name,hidden:!e.target.checked})}/>
      <input type="text" key={name} maxLength={60} aria-label={'Rename '+name} defaultValue={name} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}} onBlur={e=>{const next=e.target.value.trim();if(next&&next!==name)save(id,{name:next,hidden});else e.target.value=name}}/>
      {!Object.hasOwn(boardTitles,id)&&<button disabled={!hidden&&shown.length<=1} title="Remove board" onClick={()=>save(id,{name:map.get(id)?.name||name,removed:true})}><Trash2 size={14}/></button>}
     </>}
    </div>)}
   </section>}
  </div>}
 </nav>
}
