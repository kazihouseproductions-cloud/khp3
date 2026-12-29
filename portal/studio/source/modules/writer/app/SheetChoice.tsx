'use client'
import {useCallback,useId,useLayoutEffect,useRef,useState,useSyncExternalStore,type CSSProperties,type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {Check,ChevronDown,Pencil,Plus,Trash2,X} from 'lucide-react'
import type * as Y from 'yjs'
import {presentationName} from './assetNames'
import {editorOrigin} from './model'
import {addSheetChoice,editSheetChoice} from './sheetData'
import {optionColor,setOptionColor} from './choiceNames'
import './sheetChoices.css'

type Props={doc:Y.Doc;field:string;title:string;label:string;value:string;placeholder:string;inherited?:string;clearSelected?:boolean;emptyIcon?:ReactNode;options:string[]|(()=>string[]);readOnly:boolean;change:(v:string)=>void}
function tint(color:string){return {'--option-tint':color} as CSSProperties}

function RenameOption({doc,field,name,error}:{doc:Y.Doc;field:string;name:string;error:(s:string)=>void}){
  const [draft,setDraft]=useState(name),cancel=useRef(false)
  const color=optionColor(doc,field,name)
  function finish(){
    if(cancel.current){cancel.current=false;return}
    if(draft===name)return
    if(!draft.trim()){setDraft(name);return}
    const message=editSheetChoice(doc,field,name,draft)
    error(message);if(message)setDraft(name)
  }
  return <div className="choice-edit-row">
    <input type="color" value={color} aria-label={'Color for '+name} title={'Color for '+name} onChange={e=>doc.transact(()=>setOptionColor(doc,field,name,e.target.value),editorOrigin)}/>
    <input aria-label={'Rename '+name} value={draft} maxLength={field==='Stage'?64:160} onChange={e=>setDraft(e.target.value)} onBlur={finish}
      onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}if(e.key==='Escape'){e.stopPropagation();cancel.current=true;setDraft(name);e.currentTarget.blur()}}}/>
    <button type="button" aria-label={'Remove '+name+' option'} title="Remove option" onClick={()=>error(editSheetChoice(doc,field,name,''))}><Trash2 size={14}/></button></div>
}

export function SheetChoice({doc,field,title,label,value,placeholder,inherited='',clearSelected=!value,emptyIcon,options,readOnly,change}:Props){
  const trigger=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null)
  const [opened,setOpened]=useState(false),[edit,setEdit]=useState(false),[adding,setAdding]=useState(false),[name,setName]=useState(''),[error,setError]=useState('')
  const [box,setBox]=useState({left:0,top:0,width:220,maxHeight:310}),id=useId()
  // A dense list can contain hundreds of closed selectors. Resolve their option lists only while editing.
  const deferred=typeof options==='function'
  const subscribe=useCallback((changed:()=>void)=>{
    if(!opened||!deferred)return ()=>{}
    doc.on('update',changed);return ()=>{doc.off('update',changed)}
  },[doc,opened,deferred])
  const read=()=>opened&&typeof options==='function'?JSON.stringify(options()):''
  const snapshot=useSyncExternalStore(subscribe,read,()=> '')
  const choices=typeof options==='function'?(snapshot?JSON.parse(snapshot) as string[]:[]):options
  const display=value||inherited, color=optionColor(doc,field,display)
  const displayedOption=(s:string)=>field==='Assigned to'?presentationName(s):s
  const chip=!display&&emptyIcon?emptyIcon:<><i aria-hidden="true"/><span>{displayedOption(display)||placeholder}</span></>
  function close(restore=false){
    setOpened(false);setEdit(false);setAdding(false);setName('');setError('')
    if(restore)trigger.current?.focus({preventScroll:true})
  }
  function set(v:string){change(v);close(true)}
  useLayoutEffect(()=>{
    if(!opened||!trigger.current)return
    const rect=trigger.current.getBoundingClientRect(),width=Math.min(248,window.innerWidth-12),below=window.innerHeight-rect.bottom-10,above=rect.top-10
    const height=Math.min(340,Math.max(100,below>=220||below>=above?below:above))
    setBox({left:Math.max(6,Math.min(rect.left,window.innerWidth-width-6)),top:below>=220||below>=above?rect.bottom+3:Math.max(4,rect.top-height-3),width,maxHeight:height})
    if(!edit&&!adding)(panel.current?.querySelector<HTMLElement>('[aria-selected=true]')||panel.current?.querySelector<HTMLElement>('[role=option]'))?.focus({preventScroll:true})
    const outside=(e:Event)=>{if(!trigger.current?.contains(e.target as Node)&&!panel.current?.contains(e.target as Node))close()}
    const scroll=(e:Event)=>{if(!panel.current?.contains(e.target as Node))close()}
    const resize=()=>close()
    document.addEventListener('pointerdown',outside,true);document.addEventListener('focusin',outside,true);window.addEventListener('scroll',scroll,true);window.addEventListener('resize',resize)
    return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('focusin',outside,true);window.removeEventListener('scroll',scroll,true);window.removeEventListener('resize',resize)}
  },[opened,edit,adding])
  if(readOnly)return <span className={'sheet-choice-chip readonly'+(!display?' empty':'')} title={inherited&&!value?'Artwork stage: '+inherited:display} style={tint(color)}>{chip}</span>
  return <><button ref={trigger} type="button" role="combobox" className={'sheet-choice-chip'+(!display?' empty':'')} style={tint(color)} aria-expanded={opened} aria-controls={opened?id:undefined}
    aria-label={label} title={inherited&&!value?'Artwork stage: '+inherited:display||placeholder||label}
    onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();if(opened)close();else setOpened(true)}}
    onKeyDown={e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();e.stopPropagation();setOpened(true)}}}>{chip}<ChevronDown size={13}/></button>
    {opened&&createPortal(<div ref={panel} className="sheet-choice-popup" style={box}
      onClick={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()} onMouseDown={e=>e.stopPropagation()}
      onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();close(true);return}
        if(edit||adding||!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return
        const opts=Array.from(panel.current!.querySelectorAll<HTMLElement>('[role=option]'))
        if(!opts.length)return
        e.preventDefault();const index=opts.indexOf(document.activeElement as HTMLElement)
        opts[e.key==='Home'?0:e.key==='End'?opts.length-1:(index+(e.key==='ArrowDown'?1:-1)+opts.length)%opts.length].focus()
      }}>
      <header><strong>{title}</strong><button type="button" aria-label="Close dropdown" onClick={()=>close(true)}><X size={14}/></button></header>
      {edit?<div id={id} className="choice-edit-list">{choices.map(option=><RenameOption key={option} doc={doc} field={field} name={option} error={setError}/>)}</div>:
        <div id={id} role="listbox" aria-label={label}>{choices.map(option=><button key={option} type="button" role="option" aria-selected={value===option} onClick={()=>set(option)}>
          <span className="choice-option-label" style={tint(optionColor(doc,field,option))}><i style={{backgroundColor:optionColor(doc,field,option)}}/>{displayedOption(option)}</span>{value===option&&<Check size={14}/>}</button>)}
          <button type="button" role="option" aria-selected={clearSelected} className="choice-clear" onClick={()=>set('')}>{field==='Stage'?'Use artwork stage':field==='Assigned to'?'Unassigned':'Clear selection'}{clearSelected&&<Check size={14}/>}</button>
        </div>}
      {(edit||adding)&&<form onSubmit={e=>{
        e.preventDefault();if(!name.trim())return
        doc.transact(()=>{const option=addSheetChoice(doc,field,name);if(option&&!edit)change(option)},editorOrigin)
        setName('');setError('');if(!edit)close(true)
      }}>
        <input autoFocus={!edit} value={name} aria-label={field==='Stage'?'New stage name':field==='Assigned to'?'New assignee':'New option name'} maxLength={field==='Stage'?64:160}
          onChange={e=>setName(e.target.value)} placeholder={field==='Assigned to'?'Person’s name':'Option name'}/>
        <button type="submit" disabled={!name.trim()}>Add</button></form>}
      {error&&<p role="alert">{error}</p>}
      <footer>{!adding&&!edit&&<button type="button" onClick={()=>setAdding(true)}><Plus size={14}/>{field==='Assigned to'?'Add person':'Add option'}</button>}
        <button type="button" onClick={()=>{setEdit(!edit);setAdding(false);setError('')}}>{edit?<Check size={14}/>:<Pencil size={13}/>} {edit?'Done':'Edit options'}</button></footer>
    </div>,document.body)}</>
}
