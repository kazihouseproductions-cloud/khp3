'use client'
import {useCallback,useEffect,useId,useRef,useState,useSyncExternalStore} from 'react'
import type * as Y from 'yjs'
import {Check} from 'lucide-react'
import {editorOrigin} from './model'
import {sceneColor,sceneColors} from './writing'

const presets=Object.entries(sceneColors)
const colorName=(value:string)=>presets.find(([,color])=>color===value)?.[0]||value||'No color'
function hexColor(value:string){
  const digits=value.trim().replace(/^#/,'').toLowerCase()
  if(/^[a-f0-9]{6}$/.test(digits))return '#'+digits
  if(/^[a-f0-9]{3}$/.test(digits))return '#'+Array.from(digits,ch=>ch+ch).join('')
  return ''
}
function useSceneColor(doc:Y.Doc,id:string){
  const subscribe=useCallback((refresh:()=>void)=>{
    const colors=doc.getMap('sceneColors'),beats=doc.getArray('beats')
    colors.observe(refresh);beats.observeDeep(refresh)
    return ()=>{colors.unobserve(refresh);beats.unobserveDeep(refresh)}
  },[doc])
  return useSyncExternalStore(subscribe,()=>sceneColor(doc,id).toLowerCase(),()=>sceneColor(doc,id).toLowerCase())
}

type Props={doc:Y.Doc;id:string;readOnly:boolean}
export function SceneColorPalette({doc,id,readOnly,done}:{done?:()=>void}&Props){
  const selected=useSceneColor(doc,id)
  const [draft,setDraft]=useState(selected||'#749468')
  const colors=new Map<string,string>([['','No color'],...presets.map(([name,color]):[string,string]=>[color,name])])
  for(const value of [selected,...doc.getMap<string>('sceneColors').values()]){
    if(typeof value==='string'&&/^#[a-f0-9]{6}$/i.test(value)&&!colors.has(value.toLowerCase()))colors.set(value.toLowerCase(),value.toUpperCase())
  }
  function choose(value:string){
    if(readOnly)return
    if(value!==selected)doc.transact(()=>doc.getMap('sceneColors').set(id,value),editorOrigin)
    done?.()
  }
  return <div className="scene-color-tools">
    <div className="scene-color-swatches" role="group" aria-label="Scene color">
      {Array.from(colors,([value,name])=><button key={value} type="button" className="scene-color-swatch" title={name} aria-label={name} aria-pressed={value===selected}
        disabled={readOnly} style={{backgroundColor:value||undefined}} data-empty={!value||undefined} onClick={()=>choose(value)}/>)}
    </div>
    {!readOnly&&<form className="scene-custom-color" onSubmit={e=>{e.preventDefault();const value=hexColor(draft);if(value)choose(value)}}>
      <label>Custom color<input type="color" aria-label="Pick custom scene color" value={hexColor(draft)||selected||'#749468'} onChange={e=>setDraft(e.target.value)}/></label>
      <div><input type="text" aria-label="Custom scene color hex" spellCheck={false} autoComplete="off" maxLength={7}
        value={draft} onChange={e=>setDraft(e.target.value)} placeholder="#749468"/>
      <button type="submit" disabled={!hexColor(draft)} aria-label="Apply custom scene color" title="Apply"><Check size={14}/></button></div>
    </form>}
  </div>
}

export function SceneColorControl({doc,id,readOnly}:Props){
  const selected=useSceneColor(doc,id),[open,setOpen]=useState(false)
  const wrap=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),dialogId=useId()
  function close(){setOpen(false);trigger.current?.focus({preventScroll:true})}
  useEffect(()=>{
    if(!open)return
    wrap.current?.querySelector<HTMLButtonElement>('.scene-color-swatches [aria-pressed="true"]')?.focus({preventScroll:true})
    const outside=(e:PointerEvent)=>{if(!wrap.current?.contains(e.target as Node))setOpen(false)}
    document.addEventListener('pointerdown',outside)
    return ()=>document.removeEventListener('pointerdown',outside)
  },[open])
  if(readOnly)return selected?<span role="img" className="scene-color-read" aria-label={'Scene color, '+colorName(selected)} title={colorName(selected)} style={{backgroundColor:selected}}/>:null
  return <div className="scene-color-control" ref={wrap} onKeyDown={e=>{if(e.key==='Escape'&&open){e.preventDefault();e.stopPropagation();close()}}}
    onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget))setOpen(false)}}>
    <button type="button" ref={trigger} className="scene-color-trigger" aria-label="Change scene color" aria-haspopup="dialog" aria-expanded={open}
      aria-controls={open?dialogId:undefined} title={'Scene color · '+colorName(selected)} onClick={()=>setOpen(value=>!value)}>
      <i data-empty={!selected||undefined} style={{backgroundColor:selected||undefined}}/>
    </button>
    {open&&<div id={dialogId} className="scene-color-popover" role="dialog" aria-label="Choose scene color">
      <SceneColorPalette doc={doc} id={id} readOnly={false} done={close}/>
    </div>}
  </div>
}
