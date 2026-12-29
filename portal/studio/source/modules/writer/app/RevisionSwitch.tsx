'use client'
import {createContext,useContext,useEffect,useState} from 'react'
import type * as Y from 'yjs'
import {setWriter,writerSetting,type Writer} from './revisions'

const preference='cutroom.newRevisionMode'
export const WriterContext=createContext<Writer>({id:'local-writer',name:'Writer'})
export function setupNewRevision(doc:Y.Doc) {
  try{if(localStorage.getItem(preference)==='on')doc.getMap('meta').set('revisionColor','#285ca4')}catch{}
}
export default function RevisionSwitch({doc,readOnly}:{doc:Y.Doc;readOnly:boolean}){
  const writer=useContext(WriterContext),state=writerSetting(doc,writer)
  const [name,setName]=useState(writer.name)
  useEffect(()=>setName(writer.name),[writer.name])
  function saveName(){
    const next=name.trim()||'Writer'
    if(next===writer.name)return
    try{localStorage.setItem('cutroom.feedbackName',next);window.dispatchEvent(new Event('cutroom-writer'))}catch{}
  }
  const [automatic,setAutomatic]=useState(false)
  useEffect(()=>{try{setAutomatic(localStorage.getItem(preference)==='on')}catch{}},[])
  return <div className="revision-quick"><div className="mode-pair" aria-label="Writing mode" role="group">
    <button type="button" aria-pressed={!state.on} disabled={readOnly} onClick={()=>setWriter(doc,writer,{on:false})}>Edit</button>
    <button type="button" aria-pressed={state.on} disabled={readOnly} onClick={()=>setWriter(doc,writer,{on:true})}><i style={{background:state.color}}/>Revision</button></div>
    <details className="revision-options"><summary aria-label="Revision options" title="Revision options">▾</summary>
      <div>{writer.id.startsWith('local:')?<label>Writer name<input type="text" aria-label="Revision writer name" value={name} maxLength={80} onChange={e=>setName(e.target.value)} onBlur={saveName} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/></label>:<strong>{writer.name}</strong>}<label><input type="color" aria-label="Your revision color" value={state.color} disabled={readOnly} onChange={e=>setWriter(doc,writer,{color:e.target.value})}/>Your revision color</label>
      <label><input type="checkbox" checked={automatic} onChange={e=>{setAutomatic(e.target.checked);try{localStorage.setItem(preference,e.target.checked?'on':'off')}catch{}}}/>Start new screenplays in revision mode</label></div>
    </details></div>
}
