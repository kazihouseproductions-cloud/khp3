'use client'
import {useRef,useState} from 'react'
import type * as Y from 'yjs'
import {Image as GenerateIcon,Workflow,Check,FolderPlus,Frame,GalleryThumbnails,ImagePlus,List,PackageSearch,StickyNote,X} from 'lucide-react'
import {StageFilter} from './ProductionItemTracking'
import {ArrangementFields,BoardPopulationControls} from './BoardPopulationControls'
import {activeDepartments,departmentName} from './departments'
import {compactGrid,type BoardArrangement} from './boardArrangement'
import type {BoardPopulation} from './projectBoard'
import type {BoardLink} from './projectBoardDrag'

const tools={slot:{label:'Image',Icon:ImagePlus},note:{label:'Note',Icon:StickyNote},list:{label:'List',Icon:List},folder:{label:'Folder',Icon:FolderPlus},frame:{label:'Frame',Icon:Frame},item:{label:'Add production item',Icon:PackageSearch},populate:{label:'Add scene folders and contents',Icon:Workflow}}
export type CreatorKind=keyof typeof tools
export type CreatorSettings={note:string;folder:string;frame:string;list:string;color:string;slotWidth:number;slotTitle:string;slotDescription:string;listSource:'blank'|'production';category:string;scene:string;stage:string;contents:'items'|'both'|'images';arrangement:BoardArrangement;item:BoardLink|null;population:BoardPopulation}
export const initialCreatorSettings=():CreatorSettings=>({note:'',folder:'Folder',frame:'Frame',list:'',color:'#e9ba65',slotWidth:212,slotTitle:'',slotDescription:'',listSource:'blank',category:'',scene:'',stage:'',contents:'items',arrangement:compactGrid,item:null,population:{group:'scenes',arrangement:compactGrid}})
export type CreatorDrop={kind:CreatorKind;settings:CreatorSettings}
export const boardCreatorType='application/x-cutroom-board-creator'
export const boardCreatorEvent='cutroom:drop-board-creator'
let dragging:{token:string;doc:Y.Doc;payload:CreatorDrop}|null=null
export function readCreatorDrag(data:DataTransfer,doc:Y.Doc){
  return dragging?.doc===doc&&data.getData(boardCreatorType)===dragging.token?dragging.payload:null
}
type ButtonProps={doc:Y.Doc;kind:CreatorKind;active:boolean;settings:CreatorSettings;configure:()=>void;create:()=>void}
export function GenerateButton({create}:{create:()=>void}){
 return <button type="button" className="pm-creator-button" aria-label="Generate image" title="Generate image" onClick={create}><GenerateIcon size={16}/><span style={{fontSize:9}}>AI</span></button>
}
export function BoardCreatorButton({doc,kind,active,settings,configure,create}:ButtonProps){
  const {label,Icon}=tools[kind],touch=useRef<{id:number;x:number;y:number;moved:boolean}|null>(null),suppress=useRef(false)
  return <button type="button" className="pm-creator-button" aria-label={label} aria-expanded={active} title={label+' · click for settings, double-click to create or drag onto board'} draggable
    onClick={e=>{if(suppress.current){suppress.current=false;return}if((e.detail||0)<2)configure()}}
    onDoubleClick={e=>{e.preventDefault();create()}}
    onDragStart={e=>{const token=crypto.randomUUID();dragging={doc,token,payload:{kind,settings}};e.dataTransfer.setData(boardCreatorType,token);e.dataTransfer.effectAllowed='copy'}}
    onDragEnd={()=>{dragging=null}}
    onPointerDown={e=>{
      suppress.current=false;e.currentTarget.draggable=e.pointerType==='mouse'||!e.pointerType
      if(!e.currentTarget.draggable&&e.button===0){touch.current={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};e.currentTarget.setPointerCapture?.(e.pointerId)}
    }}
    onPointerMove={e=>{const g=touch.current;if(g?.id===e.pointerId&&Math.hypot(e.clientX-g.x,e.clientY-g.y)>5)g.moved=true}}
    onPointerUp={e=>{
      const g=touch.current;touch.current=null;e.currentTarget.draggable=true
      if(g?.id!==e.pointerId||!g.moved)return
      suppress.current=true
      document.elementFromPoint(e.clientX,e.clientY)?.closest('.pm-scroll')?.dispatchEvent(new CustomEvent(boardCreatorEvent,{detail:{doc,kind,settings,x:e.clientX,y:e.clientY}}))
    }} onPointerCancel={e=>{touch.current=null;suppress.current=true;e.currentTarget.draggable=true}}><Icon size={18} aria-hidden/></button>
}
type Fields={doc:Y.Doc;kind:CreatorKind;settings:CreatorSettings;change:(s:CreatorSettings)=>void;titles:Map<string,string>;items:{title:string;category:string;link:BoardLink}[];create:()=>void;close:()=>void;frameSelection?:()=>void}
export function BoardCreatorSettings({doc,kind,settings:s,change,titles,items,create,close,frameSelection}:Fields){
  const [query,search]=useState('')
  const {label,Icon}=tools[kind]
  function patch(v:Partial<CreatorSettings>){change({...s,...v})}
  if(kind==='populate')return <BoardPopulationControls doc={doc} value={s.population} change={population=>patch({population})} apply={create} close={close}/>
  const matches=kind==='item'?items.filter(item=>(item.title+' '+item.category).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())):[]
  return <form className="pm-create-settings" aria-label={label+' settings'} onSubmit={e=>{e.preventDefault();create()}} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();close()}}}>
    <strong><Icon size={14} aria-hidden/>{kind==='item'?'Production item':label}</strong>
    {kind==='slot'&&<><input aria-label="Image slot title" placeholder="Title" maxLength={160} value={s.slotTitle} onChange={e=>patch({slotTitle:e.target.value})}/><input aria-label="Image slot description" placeholder="Description" value={s.slotDescription} onChange={e=>patch({slotDescription:e.target.value})}/><label>Width<input aria-label="Image slot width" type="number" min={112} max={1200} value={s.slotWidth} onChange={e=>patch({slotWidth:Number(e.target.value)})}/></label></>}
    {kind==='note'&&<input aria-label="Note text" placeholder="Write a note…" value={s.note} onChange={e=>patch({note:e.target.value})}/>}
    {(kind==='folder'||kind==='frame'||kind==='list')&&<input aria-label={label+' name'} placeholder={label+' name'} maxLength={160} value={s[kind]} onChange={e=>patch({[kind]:e.target.value})}/>}
    {kind==='folder'&&<input type="color" aria-label="Folder color" title="Folder color" value={s.color} onChange={e=>patch({color:e.target.value})}/>}
    {kind==='frame'&&frameSelection&&<button type="button" title="Frame selected cards" aria-label="Frame selected cards" onClick={frameSelection}><Frame size={14}/></button>}
    {kind==='item'&&<><input type="search" aria-label="Find a production item" value={query} placeholder="Find item…" onChange={e=>{search(e.target.value)}}/>
      <select aria-label="Production item to place" value={s.item?JSON.stringify(s.item):''} onChange={e=>patch({item:items.find(item=>JSON.stringify(item.link)===e.target.value)?.link||null})}>
        <option value="">Choose item…</option>{(s.item&&!matches.some(item=>JSON.stringify(item.link)===JSON.stringify(s.item))?[...items.filter(item=>JSON.stringify(item.link)===JSON.stringify(s.item)),...matches]:matches).map(item=><option key={JSON.stringify(item.link)} value={JSON.stringify(item.link)}>{item.title} · {item.category}</option>)}</select></>}
    {kind==='list'&&<><select aria-label="List source" value={s.listSource} onChange={e=>patch({listSource:e.target.value==='production'?'production':'blank'})}><option value="blank">Blank list</option><option value="production">From production</option></select>
      {s.listSource==='production'&&<><label>Department<select aria-label="List department" value={s.category} onChange={e=>patch({category:e.target.value})}><option value="">All departments</option>{activeDepartments(doc).map(id=><option key={id} value={id}>{departmentName(doc,id)}</option>)}</select></label>
        <label>Scene<select aria-label="List scene" value={s.scene} onChange={e=>patch({scene:e.target.value})}><option value="">All scenes</option>{[...titles].map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
        <StageFilter doc={doc} value={s.stage} change={stage=>patch({stage})}/>
        <select aria-label="List contents" value={s.contents} onChange={e=>patch({contents:e.target.value as CreatorSettings['contents']})}><option value="items">Items</option><option value="both">Items and images</option><option value="images">Images only</option></select></>}
      <ArrangementFields iconsOnly value={s.arrangement} change={arrangement=>patch({arrangement})}/></>}
    <button className="pm-creator-create" type="submit" disabled={kind==='item'&&!s.item} aria-label={'Create '+(kind==='slot'?'image slot':kind==='item'?'item card':kind)} title="Create on board"><Check size={16}/></button>
    <button type="button" aria-label="Close tool settings" title="Close" onClick={close}><X size={14}/></button>
  </form>
}
