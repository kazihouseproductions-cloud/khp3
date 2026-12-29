'use client'
import {useEffect,useId,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {departmentName} from './departments'
import {Plus,X} from 'lucide-react'
import type * as Y from 'yjs'
import {addCategory,categoriesFor,normalizedName} from './catalog'
import './departmentEntry.css'

const pickerLabel=(doc:Y.Doc,category:string)=>departmentName(doc,category)==='Wardrobe'?'Wardrobe / costumes':departmentName(doc,category)

type Props={doc:Y.Doc;active?:string[];onChoose:(category:string)=>void;request?:number}
export function DepartmentPicker({doc,active=[],onChoose,request=0}:Props){
  const trigger=useRef<HTMLButtonElement>(null),panel=useRef<HTMLFormElement>(null),input=useRef<HTMLInputElement>(null)
  const previousRequest=useRef(0),id=useId(),[point,setPoint]=useState<{left:number;top:number;width:number;maxHeight:number}|null>(null)
  const [name,setName]=useState(''),[error,setError]=useState('')
  function open(){
    const rect=trigger.current?.getBoundingClientRect()
    if(!rect)return
    const width=Math.min(360,window.innerWidth-16),below=window.innerHeight-rect.bottom-12,above=rect.top-12,up=below<230&&above>below
    const maxHeight=Math.max(75,Math.min(370,up?above:below))
    setPoint({left:Math.max(8,Math.min(window.innerWidth-width-8,rect.right-width)),top:up?Math.max(4,rect.top-maxHeight-5):rect.bottom+5,width,maxHeight})
  }
  function close(restore=false){
    setPoint(null);setName('');setError('')
    if(restore)trigger.current?.focus({preventScroll:true})
  }
  useEffect(()=>{if(request&&request!==previousRequest.current){previousRequest.current=request;open()}},[request])
  const opened=!!point
  useEffect(()=>{
    if(!opened)return
    input.current?.focus({preventScroll:true})
    const outside=(e:Event)=>{if(!trigger.current?.contains(e.target as Node)&&!panel.current?.contains(e.target as Node))close()}
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();close(true)}}
    const resize=()=>close()
    document.addEventListener('pointerdown',outside,true);document.addEventListener('focusin',outside,true)
    document.addEventListener('keydown',escape);document.addEventListener('scroll',outside,true);window.addEventListener('resize',resize)
    return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('focusin',outside,true);document.removeEventListener('keydown',escape);document.removeEventListener('scroll',outside,true);window.removeEventListener('resize',resize)}
  },[opened])
  const names=opened?categoriesFor(doc,true):[]
  const suggestions=names.filter(c=>!active.includes(c)&&(!name.trim()||pickerLabel(doc,c).toLocaleLowerCase().includes(name.trim().toLocaleLowerCase())))
  function choose(raw:string){
    const match=names.find(c=>normalizedName(c)===normalizedName(raw)||normalizedName(pickerLabel(doc,c))===normalizedName(raw))
    const department=addCategory(doc,match||raw)
    if(!department){setError('Choose a different department name.');return}
    close(true);onChoose(department)
  }
  return <><button type="button" ref={trigger} className="production-add-department" aria-expanded={opened} aria-controls={opened?id:undefined} onClick={()=>opened?close():open()}><Plus size={15}/>Add department</button>
    {point&&createPortal(<form ref={panel} id={id} className="department-picker-panel" aria-label="Add department" style={point} onSubmit={e=>{e.preventDefault();choose(name)}}>
      <header><strong>Add department</strong><button type="button" aria-label="Close add department" onClick={()=>close(true)}><X size={15}/></button></header>
      <div className="production-custom-department"><input ref={input} autoComplete="off" aria-label="Department name" placeholder="Find or create a department…" maxLength={80} required value={name} onChange={e=>{setName(e.target.value);setError('')}}/>
        <button type="submit" disabled={!name.trim()}>Add</button></div>
      {suggestions.length>0&&<div className="production-department-suggestions" aria-label="Suggested departments">{suggestions.map(c=><button key={c} type="button" onClick={()=>choose(c)}>{pickerLabel(doc,c)}</button>)}</div>}
      {error&&<small role="alert">{error}</small>}
    </form>,document.body)}</>
}
