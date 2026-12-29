'use client'
import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import type * as Y from 'yjs'
import {ItemSymbolButton} from './ItemSymbolButton'
import {departmentName} from './departments'
import {visualInventory} from './visualAssets'
import {tagVisible,type TagVisibility} from './scriptTags'

export function useScriptTagLinks(doc:Y.Doc,visibility:TagVisibility,open:(key:string,scene?:string)=>void){
  const [choice,setChoice]=useState<{keys:string[];scene?:string;left:number;top:number}|null>(null)
  const menu=useRef<HTMLDivElement>(null)
  useEffect(()=>setChoice(null),[doc,visibility])
  useEffect(()=>{
    if(!choice)return
    menu.current?.querySelector('button')?.focus({preventScroll:true})
    const outside=(e:PointerEvent)=>{if(!menu.current?.contains(e.target as Node))setChoice(null)}
    const scroll=(e:Event)=>{if(!menu.current?.contains(e.target as Node))setChoice(null)}
    document.addEventListener('pointerdown',outside);document.addEventListener('scroll',scroll,true)
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('scroll',scroll,true)}
  },[choice])
  function activate(el:HTMLElement,scene?:string){
    const keys:string[]=el.dataset.assetKeys?JSON.parse(el.dataset.assetKeys):[el.dataset.assetKey]
    const items=visualInventory(doc).items
    const visible=keys.filter(key=>items.has(key)&&tagVisible(visibility,items.get(key)!.category))
    if(visible.length===1){open(visible[0],scene);return}
    if(!visible.length)return
    const r=el.getBoundingClientRect(),height=Math.min(visible.length*33+8,200)
    setChoice({keys:visible,scene,left:Math.max(6,Math.min(r.left,window.innerWidth-226)),
      top:r.bottom+height+6<window.innerHeight?r.bottom+4:Math.max(6,r.top-height-4)})
  }
  const popup=choice&&createPortal(<div ref={menu} role="menu" aria-label="Choose tagged item" className="script-tag-links" onPointerDown={e=>e.stopPropagation()}
    onClick={e=>e.stopPropagation()} onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget))setChoice(null)}}
    onKeyDown={e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setChoice(null)}
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const buttons=Array.from(e.currentTarget.querySelectorAll('button'));const i=buttons.indexOf(document.activeElement as HTMLButtonElement);buttons[(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus()}
    }}>{choice.keys.map(key=>{const item=visualInventory(doc).items.get(key);return item&&<button type="button" key={key} role="menuitem" onClick={()=>{setChoice(null);open(key,choice.scene)}}>
      <ItemSymbolButton doc={doc} assetKey={item.key} category={item.category} label={item.name} readOnly size={15} className="tag-department-symbol"/><span>{item.name}</span><small>{departmentName(doc,item.category)}</small></button>})}</div>,document.body)
  return {activate,popup}
}
