'use client'
import {useLayoutEffect,useRef,useState} from 'react'
import type * as Y from 'yjs'
import {cellValue,createColumn,setCell,sheetColumns,type SheetColumn} from './sheetData'
import {editorOrigin} from './model'
import {SheetChoice} from './SheetChoice'
import './itemCustomFields.css'

export function ItemCustomFields({doc,owner,readOnly,adding,close}:{doc:Y.Doc;owner:string;readOnly:boolean;adding:boolean;close:()=>void}){
  const fields=sheetColumns(doc),attached=doc.getMap<'add'>('inspectorItemFields')
  const shown=fields.filter(f=>attached.has(JSON.stringify([owner,f.id]))||cellValue(doc,owner,f.id))
  const available=fields.filter(f=>!shown.includes(f))
  const [field,select]=useState(''),[name,rename]=useState('')
  const [kind,setKind]=useState<SheetColumn['type']>('text'),[choices,setChoices]=useState(''),[error,report]=useState(''),[focus,setFocus]=useState('')
  const container=useRef<HTMLDivElement>(null)
  useLayoutEffect(()=>{
    if(!focus)return
    const row=container.current?.querySelector<HTMLElement>('[data-item-field="'+CSS.escape(focus)+'"]')
    row?.querySelector<HTMLElement>('input,button,select')?.focus({preventScroll:true});setFocus('')
  },[focus])
  function add(){
    if(readOnly)return
    let id=field
    doc.transact(()=>{
      if(!id){
        const message=createColumn(doc,name,kind,choices)
        if(message){report(message);return}
        id=sheetColumns(doc).find(column=>column.label===name.trim())?.id||''
      }
      if(id)attached.set(JSON.stringify([owner,id]),'add')
    },editorOrigin)
    if(id){close();rename('');setKind('text');setChoices('');select('');setFocus(id)}
  }
  if(readOnly&&!shown.length)return null
  return <div className="item-custom-fields" ref={container}>
    {shown.map(f=>{
      const value=cellValue(doc,owner,f.id),title=f.label
      return <div className="item-field-row" data-item-field={f.id} key={f.id}>
        <span>{title}</span>{readOnly?<span>{value}</span>:f.type==='choice'?<SheetChoice doc={doc} field={f.id} title={title} label={title} value={value} placeholder="" options={f.choices} readOnly={false} change={v=>setCell(doc,owner,f.id,v)}/>:
          <input type={f.type==='date'?'date':'text'} aria-label={title} value={value} onChange={e=>setCell(doc,owner,f.id,e.target.value)}/>}
      </div>
    })}
    {!readOnly&&adding&&<form onSubmit={e=>{e.preventDefault();add()}} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();close()}}}>
      {!!available.length&&<label>Field<select aria-label="Choose item field" value={field} onChange={e=>{select(e.target.value);report('')}}><option value="">New field…</option>{available.map(f=><option key={f.id} value={f.id}>{f.label}</option>)}</select></label>}
      {!field&&<><input autoFocus required aria-label="Field name" placeholder="Field name" value={name} onChange={e=>{rename(e.target.value);report('')}} maxLength={100}/>
        <label>Type<select value={kind} aria-label="Field type" onChange={e=>setKind(e.target.value as SheetColumn['type'])}><option value="text">Text</option><option value="choice">Dropdown</option><option value="date">Date</option></select></label>
        {kind==='choice'&&<input required aria-label="Field choices" placeholder="Options, separated by commas" value={choices} onChange={e=>setChoices(e.target.value)}/>}</>}
      {error&&<small role="alert">{error}</small>}
      <div><button type="submit" disabled={!field&&!name.trim()}>Add</button><button type="button" onClick={()=>close()}>Cancel</button></div>
    </form>}
  </div>
}
