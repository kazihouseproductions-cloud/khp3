'use client'
import {useEffect,useId,useRef,useState} from 'react'
import {departmentName} from './departments'
import {displayAssetName} from './assetNames'
import {visualInventory,type VisualAsset} from './visualAssets'
import {linkDepartmentItem} from './productionItemActions'
import {useDraftDismiss} from './useDraftDismiss'
import type * as Y from 'yjs'
import {Check,X} from 'lucide-react'
import {parseProductionList} from './listInput'
import {addSheetItem} from './sheetData'
import {normalizedName} from './catalog'
import {editorOrigin} from './model'

const defaultTitle=(kind:string)=>kind==='Cast'?'Characters':kind==='Wardrobe'?'Wardrobe / costumes':kind
export const departmentTitle=(kind:string,doc?:Y.Doc)=>{const alias=doc&&departmentName(doc,kind);return alias&&alias!==kind?alias:defaultTitle(kind)}
export const noun=(kind:string)=>({Props:'prop',Cast:'character',Sets:'set',Locations:'location',Vehicles:'vehicle',Wardrobe:'costume'}[kind]||'item')
export function AddItem({doc,scene,category,known,serial,finish,owner,rows}:{owner?:VisualAsset;rows?:VisualAsset[];doc:Y.Doc;scene:string;category:string;known:string[];serial:number;finish:()=>void}){
  const [value,setValue]=useState(''),[status,setStatus]=useState('')
  const formRef=useDraftDismiss<HTMLFormElement>(true,finish)
  const input=useRef<HTMLInputElement>(null),list=useId(),item=noun(category)
  useEffect(()=>{input.current?.focus()},[serial])
  function done(){
    const section=input.current?.closest('[data-list]')
    section?.querySelector<HTMLButtonElement>('[data-add-entry]')?.focus({preventScroll:true})
    finish()
  }
  function submit(text:string){
    const names=parseProductionList(text)
    if(!names.length){if(!text.trim())done();return}
    const members=rows??(visualInventory(doc).byScene.get(scene)||[]).filter(a=>a.category===category)
    const presentKeys=new Set(members.map(a=>a.key)),presentNames=new Set(members.map(a=>normalizedName(a.name)))
    const additions=names.filter(name=>{
      const label=normalizedName(displayAssetName(category,name))
      if(!label||presentNames.has(label))return false
      presentNames.add(label);return true
    })
    let count=0
    if(additions.length)doc.transact(()=>{
      for(const name of additions){
        const key=owner?linkDepartmentItem(doc,owner,category,name):addSheetItem(doc,category,name,scene)
        if(key&&!presentKeys.has(key)){presentKeys.add(key);count++}
      }
    },editorOrigin)
    setValue('')
    setStatus(count?count+' added':'Already in this list')
    input.current?.focus({preventScroll:true})
  }
  return <form ref={formRef} className="inspector-quick-entry" onSubmit={e=>{e.preventDefault();submit(input.current?.value||'')}}>
    <input ref={input} list={list} aria-label={'Add '+item+' to '+(owner?.name||'scene')} placeholder={'Name or paste a list'} autoComplete="off" value={value}
      onChange={e=>{setValue(e.target.value);setStatus('')}} onKeyDown={e=>{
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();done()}
        if(e.key==='Enter'&&(e.nativeEvent.isComposing||e.nativeEvent.keyCode===229))e.preventDefault()
      }} onPaste={e=>{
        const paste=e.clipboardData.getData('text/plain')
        if(!/[\r\n\t\u2028\u2029]/.test(paste))return
        e.preventDefault();e.stopPropagation()
        const field=e.currentTarget,start=field.selectionStart??field.value.length,end=field.selectionEnd??start
        submit(field.value.slice(0,start)+paste+field.value.slice(end))
      }}/>
    <datalist id={list}>{known.map(n=><option key={n} value={n}/>)}</datalist>
    <button type="submit" aria-label={'Save '+item} title={'Save '+item} disabled={!value.trim()}><Check size={15}/></button>
    <button type="button" aria-label={'Finish adding to '+departmentTitle(category,doc)} title="Done" onClick={done}><X size={14}/></button>
    <small role="status" aria-live="polite">{status}</small>
  </form>
}
