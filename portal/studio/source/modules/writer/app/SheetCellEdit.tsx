'use client'
import {useEffect,useId,useLayoutEffect,useRef,useState,type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {Check,Pencil,Plus,X} from 'lucide-react'
import {parseProductionList} from './listInput'

type Entry={key:string;name:string;on:boolean;manual?:boolean}
type LinksProps={label:string;detail?:ReactNode;trigger?:ReactNode;options:()=>Entry[];toggle:(key:string,on:boolean)=>void;reset?:(key:string)=>void;create?:(names:string[])=>void}
export function SheetLinkPicker({label,detail,trigger,options,toggle,create,reset}:LinksProps){
  const anchor=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null),search=useRef<HTMLInputElement>(null),id=useId()
  const [point,setPoint]=useState<{left:number;top:number;maxHeight:number;width:number}|null>(null),[query,setQuery]=useState('')
  function close(restore=false){setPoint(null);setQuery('');if(restore)anchor.current?.focus({preventScroll:true})}
  function open(){
    if(point){close();return}
    const rect=anchor.current!.getBoundingClientRect(),width=Math.min(320,window.innerWidth-12),below=window.innerHeight-rect.bottom-10,above=rect.top-10
    const upwards=below<210&&above>below,maxHeight=Math.max(80,Math.min(340,upwards?above:below))
    setPoint({left:Math.max(6,Math.min(rect.left,window.innerWidth-width-6)),top:upwards?Math.max(4,rect.top-maxHeight-4):rect.bottom+3,maxHeight,width})
  }
  const opened=!!point
  useLayoutEffect(()=>{if(opened)search.current?.focus({preventScroll:true})},[opened])
  useEffect(()=>{
    if(!opened)return
    const outside=(event:Event)=>{const node=event.target as Node;if(!anchor.current?.contains(node)&&!panel.current?.contains(node))close()}
    const resized=()=>close()
    document.addEventListener('pointerdown',outside,true);document.addEventListener('focusin',outside,true)
    document.addEventListener('scroll',outside,true);window.addEventListener('resize',resized)
    return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('focusin',outside,true);document.removeEventListener('scroll',outside,true);window.removeEventListener('resize',resized)}
  },[opened])
  const entries=opened?options():[]
  const q=query.trim().toLocaleLowerCase(),filtered=entries.filter(option=>option.name.toLocaleLowerCase().includes(q))
  function add(names:string[]){if(create&&names.length){create(names);setQuery('');search.current?.focus()}}
  return <><button ref={anchor} type="button" aria-label={label} title={label} className={trigger?'sheet-membership-trigger':'sheet-membership-control'} aria-expanded={opened} aria-controls={opened?id:undefined}
    onClick={e=>{e.stopPropagation();open()}}>{trigger??<Pencil size={13}/>}</button>{point&&createPortal(<div id={id} ref={panel} role="group" aria-label={label} className="sheet-membership-panel" style={point} onClick={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()} onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();close(true)}}}>
      <header><strong>{label}</strong><button type="button" aria-label="Close list" onClick={()=>close(true)}><X size={14}/></button></header>
      {detail}
      <input ref={search} type="text" aria-label={'Filter '+label} placeholder={create?'Find or add an item…':'Find…'} value={query} onChange={e=>setQuery(e.target.value)}
        onKeyDown={e=>{if(e.key==='ArrowDown'){e.preventDefault();panel.current?.querySelector<HTMLElement>('[role=checkbox]')?.focus()}
          if(e.key==='Enter'&&create&&q){e.preventDefault();add(parseProductionList(query))}}}
        onPaste={e=>{const text=e.clipboardData.getData('text/plain');if(create&&/[\r\n\t]/.test(text)){e.preventDefault();add(parseProductionList(text))}}}/>
      {filtered.map(({key,name,on,manual})=><div className="sheet-link-option" key={key}><button type="button" role="checkbox" aria-checked={on} onClick={()=>toggle(key,!on)}><span>{name}</span>{on&&<Check size={15}/>}</button>{manual&&reset&&<button type="button" className="sheet-inherit" aria-label={'Use script for '+name} title="Use screenplay association" onClick={()=>reset(key)}>Use script</button>}</div>)}
      {!filtered.length&&<small>No matches</small>}
      {create&&q&&!entries.some(option=>option.name.toLocaleLowerCase()===q)&&<button type="button" className="sheet-link-create" onClick={()=>add(parseProductionList(query))}><Plus size={14}/>Add {query.trim()}</button>}
    </div>,document.body)}</>
}

type TextProps={label:string;value:string;readOnly:boolean;commit:(value:string)=>string|void;children?:ReactNode;multiline?:boolean}
export function SheetEditableText({label,value,readOnly,commit,children,multiline=false}:TextProps){
  const [draft,setDraft]=useState<string|null>(null),[error,setError]=useState('')
  const original=useRef(''),cancelled=useRef(false)
  function begin(){if(readOnly)return;cancelled.current=false;original.current=value;setDraft(value);setError('')}
  function finish(){
    if(cancelled.current||draft===null)return
    if(original.current!==value&&draft!==value){setError('This cell changed. Reopen it to edit the current value.');setDraft(null);return}
    const message=draft===value?'':commit(draft)
    if(message){setError(message);return}
    setDraft(null);setError('')
  }
  const common={autoFocus:true,'aria-label':label,value:draft??'',onBlur:()=>{setDraft(null);setError('')},onChange:(e:{target:{value:string}})=>{setDraft(e.target.value);setError('')}}
  return <span className="sheet-editable-field" onClick={e=>e.stopPropagation()} onDoubleClick={e=>{e.stopPropagation();if(draft===null)begin()}}>
    {draft===null||readOnly?<>{children??(value&&<span className={multiline?'sheet-synopsis-text':undefined}>{value}</span>)}{!readOnly&&<button type="button" className="sheet-membership-control" title={label} aria-label={label} onClick={begin}><Pencil size={13}/></button>}</>:
    <span onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();cancelled.current=true;setDraft(null);setError('')}else if(e.key==='Enter'&&(!multiline||e.metaKey||e.ctrlKey)&&!e.nativeEvent.isComposing){e.preventDefault();finish()}}}>
      {multiline?<textarea {...common} rows={3}/>:<input {...common}/>}</span>}
    {error&&<small role="alert">{error}</small>}
  </span>
}
