'use client'
import {useEffect,useId,useLayoutEffect,useRef,useState,type CSSProperties,type ReactNode} from 'react'
import {ArrowDown,ArrowUp,ArrowUpRight,Check,ChevronRight,GripVertical,Plus,SlidersHorizontal,Info,ListTodo,MessageCircle} from 'lucide-react'
import {observePackedGrid} from './packedGrid'
import './inspectorLists.css'

export type InspectorList={id:string;title:string;symbol?:ReactNode;shareDrag?:(data:DataTransfer)=>void;hideWhenEmpty?:boolean;hiddenByDefault?:boolean;color?:string;count?:number;detail?:ReactNode;add?:{label:string;run:()=>void};action?:{label:string;run:()=>void};label?:string;initialOpen?:boolean;content:ReactNode;className?:string}
const sectionSymbols:Record<string,ReactNode>={details:<Info size={15} aria-hidden/>,tasks:<ListTodo size={15} aria-hidden/>,discussion:<MessageCircle size={15} aria-hidden/>}
const preferenceEvent='cutroom:inspector-list-preferences'
type Layout={order:string[];hidden:string[];pinned:string[];expanded:Record<string,boolean>;fit?:boolean}
function readLayout(key:string,scope:string,lists:InspectorList[]):Layout{
  try{
    const saved=localStorage.getItem(key)||(scope==='scene'?localStorage.getItem('cutroom.inspectorLists.scene'):null)
    if(!saved&&scope==='scene'){
      const expanded:Record<string,boolean>={}
      for(const list of lists)if(list.id.startsWith('dept:')){
        const previous=localStorage.getItem('cutroom.inspector.category.'+list.id.slice(5))
        if(previous==='open'||previous==='closed')expanded[list.id]=previous==='open'
      }
      return {order:[],hidden:[],pinned:[],expanded}
    }
    if(!saved&&scope.startsWith('asset.')){
      const old=JSON.parse(localStorage.getItem('cutroom.linkedDepartments.'+scope.slice(6))||'[]')
      return {order:[],pinned:[],hidden:Array.isArray(old)?old.filter(v=>typeof v==='string').map(v=>'dept:'+v):[],expanded:{}}
    }
    const stored=JSON.parse(saved||'{}')
    const strings=(v:unknown)=>Array.isArray(v)?v.filter((s):s is string=>typeof s==='string'):[]
    return {order:strings(stored.order),hidden:strings(stored.hidden),pinned:strings(stored.pinned),fit:stored.fit===true,expanded:stored.expanded&&typeof stored.expanded==='object'?stored.expanded:{}}
  }catch{return {order:[],hidden:[],pinned:[],expanded:{}}}
}
type Props={scope:string;lists:InspectorList[];actions?:ReactNode;preferenceId?:string;settingsActions?:ReactNode;layout?:'list'|'columns';request?:{id:string;serial:number};rememberExpanded?:boolean}
export function InspectorLists({scope,lists,actions,settingsActions,preferenceId,layout:sectionLayout='list',request,rememberExpanded=false}:Props){
  const pref='cutroom.inspectorLists.'+scope+(preferenceId?'.'+preferenceId:'')
  const [layout,setLayout]=useState(()=>readLayout(pref,scope,lists)),[open,expand]=useState<Record<string,boolean>>(()=>rememberExpanded?layout.expanded:{})
  const [editing,organize]=useState(false),[dragOver,setOver]=useState('')
  const dragging=useRef(''),wrapper=useRef<HTMLDivElement>(null),uid=useId()
  const ids=[...new Set([...(lists[0]?.id==="production"&&!layout.order.includes("production")?["production"]:[]),...layout.order,...lists.map(list=>list.id)])],byId=new Map(lists.map(list=>[list.id,list]))
  const ordered=ids.flatMap(id=>byId.get(id)||[])
  function change(next:Layout){
    setLayout(next)
    try{localStorage.setItem(pref,JSON.stringify(next))}catch{}
    window.dispatchEvent(new CustomEvent(preferenceEvent,{detail:{key:pref,value:next,source:uid}}))
  }
  useEffect(()=>{
    const sync=(event:Event)=>{
      const {key,value,source}=(event as CustomEvent<{key:string;value:Layout;source:string}>).detail
      if(key!==pref||source===uid)return
      setLayout(value)
      if(rememberExpanded)expand(value.expanded)
    }
    window.addEventListener(preferenceEvent,sync)
    return ()=>window.removeEventListener(preferenceEvent,sync)
  },[pref,uid,rememberExpanded])
  function move(id:string,to:string){
    if(!id||!to||id===to||!byId.has(id)||!byId.has(to))return
    const next=ids.filter(key=>key!==id);next.splice(ids.indexOf(to),0,id)
    change({...layout,order:next})
  }
  function toggle(id:string,on:boolean){const next={...open,[id]:on};expand(next);if(rememberExpanded)change({...layout,expanded:next})}
  function isShown(list:InspectorList){
    if(layout.hidden.includes(list.id))return false
    if(layout.pinned.includes(list.id)||request?.id===list.id)return true
    return !list.hiddenByDefault&&(!list.hideWhenEmpty||!!list.count)
  }
  function show(id:string,visible:boolean){
    const reveal=visible&&scope.startsWith("asset.")&&id.startsWith("dept:")
    if(reveal)expand(prev=>({...prev,[id]:true}))
    change({...layout,expanded:reveal&&rememberExpanded?{...layout.expanded,[id]:true}:layout.expanded,hidden:visible?layout.hidden.filter(k=>k!==id):[...new Set([...layout.hidden,id])],
      pinned:visible?[...new Set([...layout.pinned,id])]:layout.pinned.filter(k=>k!==id)})
  }
  const sectionIds=JSON.stringify(ordered.filter(isShown).map(s=>s.id))
  useLayoutEffect(()=>{
    const grid=wrapper.current?.querySelector<HTMLElement>('.inspector-list-sections')
    if(grid&&sectionLayout==='columns')return observePackedGrid(grid,6)
  },[scope,sectionLayout,sectionIds])
  useEffect(()=>{
    if(!request?.id||!request.serial)return
    const id=request.id
    let cancelled=false
    queueMicrotask(()=>{
      if(cancelled)return
      expand(prev=>({...prev,[id]:true}))
      setLayout(current=>{
        const next={...current,hidden:current.hidden.filter(k=>k!==id),expanded:{...current.expanded,[id]:true},pinned:[...new Set([...current.pinned,id])]}
        try{localStorage.setItem(pref,JSON.stringify(next))}catch{}
        return next
      })
    })
    const frame=requestAnimationFrame(()=>Array.from(wrapper.current?.querySelectorAll<HTMLElement>('[data-list]')||[]).find(el=>el.dataset.list===id)?.scrollIntoView?.({block:'nearest'}))
    return()=>{cancelled=true;cancelAnimationFrame(frame)}
  },[request?.id,request?.serial,pref])
  function drag(id:string){
    return {onDragStart:(e:React.DragEvent)=>{dragging.current=id;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/x-inspector-list',id);byId.get(id)?.shareDrag?.(e.dataTransfer)},
      onDragEnd:()=>{dragging.current='';setOver('')}}
  }
  function drop(id:string){
    return {onDragOver:(e:React.DragEvent)=>{if(dragging.current){e.preventDefault();e.dataTransfer.dropEffect='move';setOver(id)}},
      onDrop:(e:React.DragEvent)=>{if(!dragging.current)return;e.preventDefault();e.stopPropagation();move(dragging.current,id);dragging.current='';setOver('')}}
  }
  const organizer='Organize sections'
  return <div ref={wrapper} className="inspector-lists" data-layout={sectionLayout} data-fit-content={layout.fit||undefined} data-scene-lists={scope==='scene'||undefined}>
    <div className="inspector-list-toolbar">{actions}<button type="button" aria-label={editing?'Finish organizing lists':organizer} title={editing?'Finish organizing lists':organizer} aria-expanded={editing} className="inspector-organize" onClick={()=>organize(!editing)}>
      {editing?<Check size={15}/>:<SlidersHorizontal size={15}/>}</button></div>
    {editing&&<div className="inspector-list-settings" aria-label="Section visibility and order">{ordered.map((list,i)=><div key={list.id} data-over={dragOver===list.id||undefined} {...drop(list.id)}>
      <span className="inspector-grip" draggable {...drag(list.id)} title={'Drag to reorder '+list.title}><GripVertical size={13}/></span>
      <label><input type="checkbox" checked={isShown(list)} onChange={e=>show(list.id,e.target.checked)}/>{list.title}</label>
      <button type="button" aria-label={'Move '+list.title+' up'} disabled={!i} onClick={()=>move(list.id,ordered[i-1].id)}><ArrowUp size={14}/></button>
      <button type="button" aria-label={'Move '+list.title+' down'} disabled={i===ordered.length-1} onClick={()=>move(list.id,ordered[i+1].id)}><ArrowDown size={14}/></button>
    </div>)}<footer><label><input type="checkbox" checked={!!layout.fit} onChange={e=>change({...layout,fit:e.currentTarget.checked})}/>Fit all content</label>{settingsActions}</footer></div>}
    <div className="inspector-list-sections">{ordered.filter(isShown).map(list=>{
      const visible=open[list.id]??!!list.initialOpen,id=uid+'-'+list.id
      return <section key={list.id} aria-label={list.label||list.title} className={'inspector-list '+(list.className||'')} data-list={list.id} style={list.color?{'--section-color':list.color} as CSSProperties:undefined} data-over={dragOver===list.id||undefined} {...drop(list.id)}>
        <div className="inspector-list-heading"><span className="inspector-section-grip" draggable title={'Drag to reorder '+list.title} aria-hidden="true" {...drag(list.id)}><GripVertical size={13}/></span><button type="button" className="inspector-list-toggle" data-linked={!!list.action||undefined} data-addable={!!list.add||undefined} aria-controls={id} aria-expanded={visible} draggable {...drag(list.id)} onClick={()=>toggle(list.id,!visible)}>
          <ChevronRight className="inspector-chevron" size={15} aria-hidden/>{list.symbol||sectionSymbols[list.id]||(list.color&&<i className="inspector-dept-color" aria-hidden style={{backgroundColor:list.color}}/>)}<span>{list.title}</span>{!!list.count&&<small>{list.count}</small>}{list.detail}
        </button>
        {list.controls60?.(()=>{if(!visible)toggle(list.id,true)})}
        {list.add&&<button type="button" className="inspector-add-entry" aria-label={list.add.label} title={list.add.label} data-add-entry={list.id} onClick={()=>{
          if(!visible)toggle(list.id,true)
          list.add!.run()
        }}><Plus size={15} aria-hidden/></button>}
        {list.action&&<button type="button" className="inspector-sheet-link" title={list.action.label} aria-label={list.action.label} onClick={list.action.run}><ArrowUpRight size={14} aria-hidden/></button>}
        </div>
        {visible&&<div id={id} className="inspector-list-content">{list.content}</div>}
      </section>
    })}</div>
  </div>
}
