'use client'
import {useId,useLayoutEffect,useRef,useState,type CSSProperties} from 'react'
import {createPortal} from 'react-dom'
import {itemSearchKey,type ItemSuggestion} from './itemHashtags'
import type {Writer} from './revisions'
import './conversationTasks.css'

export function mentionAt(text:string,caret:number){
  const prefix=text.slice(0,caret)
  const match=/(?:^|[^\p{L}\p{M}\p{N}_@])@([\p{L}\p{M}\p{N}._'’+\-]*(?: [\p{L}\p{M}\p{N}._'’+\-]+){0,5})$/u.exec(prefix)
  const suffix=text.slice(caret).match(/^[\p{L}\p{M}\p{N}_'’+\-]+/u)?.[0]||''
  return match?{start:caret-match[1].length-1,end:caret+suffix.length,query:match[1]}:null
}
function itemAt(text:string,caret:number){
  const before=text.slice(0,caret)
  const hit=/(?:^|[^\p{L}\p{M}\p{N}_#])#([\p{L}\p{M}\p{N}_’'-]*(?: [\p{L}\p{M}\p{N}_’'-]+)*)$/u.exec(before)
  const suffix=text.slice(caret).match(/^[\p{L}\p{M}\p{N}_’'-]+/u)?.[0]||''
  return hit?{start:caret-hit[1].length-1,end:caret+suffix.length,query:hit[1]}:null
}
const folded=(s:string)=>s.normalize('NFKC').toLowerCase()
export type PeopleTextareaProps={autoFocus?:boolean;style?:CSSProperties;people:Writer[];items?:ItemSuggestion[];onItem?:(item:ItemSuggestion)=>void;value:string;change:(text:string)=>void;submit:()=>void;label:string;onMention?:(person:Writer,token:string)=>void;placeholder?:string;disabled?:boolean;maxLength?:number}
export function PeopleTextarea({people,items,onItem,value,change,submit,label,onMention,placeholder,disabled=false,maxLength=12000,autoFocus=false,style}:PeopleTextareaProps){
  const input=useRef<HTMLTextAreaElement>(null),listId=useId()
  const [caret,setCaret]=useState(-1),[selected,select]=useState(0),[dismissed,dismiss]=useState(false)
  const [point,position]=useState<{left:number;top?:number;bottom?:number;width:number;maxHeight:number}|null>(null)
  const active=caret>=0&&!dismissed
  const asset=active&&items?itemAt(value,caret):null
  const match=asset||(active?mentionAt(value,caret):null),q=folded(match?.query||'')
  const choices:({person:Writer;item?:undefined}|{item:ItemSuggestion;person?:undefined})[]=asset&&items
    ?items.filter(row=>itemSearchKey(row.name).includes(itemSearchKey(q))||q&&folded(row.department).includes(q)).slice(0,18).map(item=>({item}))
    :match?people.filter(person=>folded(person.name).includes(q)||folded(person.id).includes(q)).slice(0,12).map(person=>({person})):[]
  const index=Math.min(selected,choices.length-1),opened=choices.length>0
  useLayoutEffect(()=>{
    if(!opened){position(null);return}
    function fit(){
      const rect=input.current?.getBoundingClientRect()
      if(!rect)return
      const width=Math.min(296,window.innerWidth-12),above=rect.top>window.innerHeight-rect.bottom
      position({left:Math.max(6,Math.min(rect.left,window.innerWidth-width-6)),width,
        maxHeight:Math.min(240,Math.max(55,above?rect.top-12:window.innerHeight-rect.bottom-12)),
        ...(above?{bottom:window.innerHeight-rect.top+3}:{top:rect.bottom+3})})
    }
    fit();window.addEventListener('resize',fit);document.addEventListener('scroll',fit,true)
    return ()=>{window.removeEventListener('resize',fit);document.removeEventListener('scroll',fit,true)}
  },[opened])
  useLayoutEffect(()=>{if(opened)document.getElementById(listId+'-'+index)?.scrollIntoView?.({block:'nearest'})},[opened,index,listId])
  function pick(choice:typeof choices[number]){
    if(!match||disabled)return
    const person=choice.person
    const same=person&&people.filter(member=>folded(member.name)===folded(person.name))
    const token=choice.item?choice.item.token:'@'+(same&&same.length>1?person!.id:person!.name)
    const suffix=value.slice(match.end),space=/^[\s.,!?;:)}\]]/u.test(suffix)?'':' '
    const next=value.slice(0,match.start)+token+space+suffix
    if(next.length>maxLength)return
    change(next);if(choice.item)onItem?.(choice.item);else onMention?.(choice.person,token);dismiss(true);select(0)
    const target=match.start+token.length+space.length
    requestAnimationFrame(()=>{input.current?.focus({preventScroll:true});input.current?.setSelectionRange(target,target);setCaret(target)})
  }
  return <><textarea ref={input} autoFocus={autoFocus} style={style} rows={1} maxLength={maxLength} aria-label={label} placeholder={placeholder||label+'…'} disabled={disabled} value={value}
    aria-autocomplete="list" aria-controls={opened?listId:undefined} aria-activedescendant={opened?listId+'-'+index:undefined}
    onChange={e=>{change(e.target.value);setCaret(e.target.selectionStart);dismiss(false);select(0)}}
    onSelect={e=>setCaret(e.currentTarget.selectionStart===e.currentTarget.selectionEnd?e.currentTarget.selectionStart:-1)}
    onFocus={e=>setCaret(e.currentTarget.selectionStart)} onBlur={()=>{setCaret(-1);dismiss(true)}}
    onKeyDown={e=>{
      if(e.nativeEvent.isComposing||e.nativeEvent.keyCode===229)return
      if(opened&&!e.shiftKey&&['ArrowDown','ArrowUp','Tab','Enter','Escape'].includes(e.key)){
        e.preventDefault();e.stopPropagation()
        if(e.key==='Escape')dismiss(true)
        else if(e.key==='ArrowUp'||e.key==='ArrowDown')select((index+(e.key==='ArrowDown'?1:-1)+choices.length)%choices.length)
        else pick(choices[index])
      }else if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();e.stopPropagation();submit()}
    }}/>
    {opened&&point&&createPortal(<div className="mention-suggestions" role="listbox" aria-label={asset?'Production items':'People'} id={listId} style={point} onMouseDown={e=>e.preventDefault()}>
      {choices.map((choice,i)=><button type="button" role="option" aria-selected={i===index} id={listId+'-'+i} key={choice.item?.id||choice.person?.id} tabIndex={-1}
        onClick={()=>pick(choice)} onPointerMove={()=>select(i)}>{choice.item?.name||choice.person?.name}
        {choice.item?<small>{choice.item.department}</small>:choice.person.id.includes('@')&&choice.person.id!==choice.person.name&&<small>{choice.person.id}</small>}</button>)}
    </div>,document.body)}</>
}
