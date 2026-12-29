'use client'
import {useRef,type RefObject} from 'react'
import {Plus} from 'lucide-react'
import {parseProductionList} from './listInput'
import './departmentEntry.css'

export function RapidListInput({label,placeholder='Add item…',inputRef,submit}:{label:string;placeholder?:string;inputRef?:RefObject<HTMLInputElement|null>;submit:(names:string[])=>void}){
  const local=useRef<HTMLInputElement>(null),field=inputRef||local
  function save(text:string){
    const names=parseProductionList(text)
    const input=field.current
    if(!names.length||!input)return
    submit(names);input.value=''
    if(input.isConnected)input.focus({preventScroll:true})
  }
  return <form className="rapid-list-input" onClick={e=>e.stopPropagation()} onSubmit={e=>{e.preventDefault();save(field.current?.value||'')}}>
    <button type="submit" aria-label={label+' · add'} title={label} onClick={()=>field.current?.focus({preventScroll:true})}><Plus size={13}/></button>
    <input ref={field} type="text" aria-label={label} autoComplete="off" placeholder={placeholder} onKeyDown={e=>{
      if(e.key==='Enter'){
        e.preventDefault()
        if(!e.nativeEvent.isComposing&&e.nativeEvent.keyCode!==229)save(e.currentTarget.value)
      }
      e.stopPropagation()
    }} onPaste={e=>{
      const text=e.clipboardData.getData('text/plain')
      if(!/[\t\r\n\u2028\u2029]/.test(text))return
      e.preventDefault();e.stopPropagation()
      const f=e.currentTarget,start=f.selectionStart??f.value.length,end=f.selectionEnd??start
      save(f.value.slice(0,start)+text+f.value.slice(end))
    }}/>
  </form>
}
