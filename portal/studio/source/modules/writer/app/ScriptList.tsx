'use client'
import { useState } from 'react'
import type * as Y from 'yjs'
import {AssetName} from './AssetName'
import {renameAsset,presentationName} from './assetNames'
import {writeBoardDrag} from './projectBoardDrag'
import {RapidListInput} from './RapidListInput'
import {editorOrigin} from './model'
import {namedKey} from './visualAssets'
import {useOpenAsset} from './VisualDetails'
import { assetsOf } from './assets'
import { Pencil, Trash2 } from 'lucide-react'
import { catalog, listEntries, normalizedName, removedEntries, parseSceneHeading, type ListKind } from './catalog'

export default function ScriptList({doc, kind, readOnly}: { doc: Y.Doc; kind: ListKind; readOnly: boolean; onJump: (id: string) => void }) {
  const [editing, setEditing] = useState(''), [draft,setDraft] = useState('')
  const open=useOpenAsset(),category=kind==='Character'?'Cast':'Locations'
  const [error,setError]=useState('')
  const [showRemoved,setShowRemoved] = useState(false)
  const hidden = removedEntries(doc,kind), entries = catalog(doc,kind)
  if(kind==='Character') {
    const known=new Set(entries.map(e=>e.key))
    for(const people of assetsOf(doc).cast.values()) for(const [key,p] of people) {
      if(!known.has(key)){entries.push({key,name:p.name,uses:[]});known.add(key)}
    }
    entries.sort((a,b)=>a.name.localeCompare(b.name))
  }
  const visible = entries.filter(e=>!hidden.has(e.key))
  const noun = kind.toLowerCase()
  return <section className="tp-section">
    {!readOnly&&<RapidListInput label={'New '+noun} placeholder={kind==='Character'?'Add character…':'Add location…'} submit={names=>doc.transact(()=>{
      for(const name of names){
        const key=kind==='Location'?parseSceneHeading(name).location:normalizedName(name)
        if(key){listEntries(doc,kind).set(key,key);hidden.delete(key)}
      }
    },editorOrigin)}/>}
    <ul className="tp-item-list">{visible.map(entry=><li key={entry.key} draggable={editing!==entry.key} onDragStart={e=>writeBoardDrag(e.dataTransfer,{key:namedKey(category,entry.name)},doc)}>
      {editing===entry.key && !readOnly ? <form className="tp-section" onSubmit={e=>{e.preventDefault();const r=renameAsset(doc,namedKey(category,entry.name),draft);setError(r.error||'');if(!r.error)setEditing('')}}>
        <label>Rename {presentationName(entry.name)}<input autoFocus value={draft} onChange={e=>setDraft(e.target.value)}/></label>
        {error&&<small role="alert">{error}</small>}
        <div className="tp-actions"><button className="tp-primary" disabled={!draft.trim()}>Save name</button><button type="button" onClick={()=>setEditing('')}>Cancel</button></div>
      </form> : <>
        <AssetName doc={doc} name={entry.name} displayLabel={presentationName(entry.name)} assetKey={namedKey(category,entry.name)} readOnly={readOnly} onOpen={()=>open(namedKey(category,entry.name))}/>
        {entry.uses.length>0 && <button className="tp-link" onClick={()=>open(namedKey(category,entry.name),assetsOf(doc).byBlock.get(entry.uses[0].get('id')))}>{entry.uses.length} {kind==='Location'?'scene':'cue'}{entry.uses.length!==1?'s':''}</button>}
        {!readOnly && <div className="tp-actions"><button type="button" className="tp-icon" aria-label={'Rename '+presentationName(entry.name)} title="Rename in script" onClick={()=>{setEditing(entry.key);setDraft(entry.name);setError('')}}><Pencil size={15}/></button>
        <button type="button" className="tp-icon" aria-label={'Remove '+presentationName(entry.name)+' from list'} title="Remove from list" onClick={()=>{doc.transact(()=>{listEntries(doc,kind).set(entry.key,entry.name);hidden.set(entry.key,true)})}}><Trash2 size={15}/></button></div>}
      </>}
    </li>)}</ul>
    {!visible.length && <p>No {kind==='Location'?'locations':'characters'} in this list.</p>}
    {!readOnly && <p className="tp-hint">Remove hides a name from production lists. Rename also corrects its appearances in the screenplay.</p>}
    {!readOnly && entries.some(e=>hidden.has(e.key)) && <div><button className="tp-secondary" type="button" onClick={()=>setShowRemoved(!showRemoved)} aria-expanded={showRemoved}>Removed names ({entries.filter(e=>hidden.has(e.key)).length})</button>
      {showRemoved && <ul className="tp-item-list">{entries.filter(e=>hidden.has(e.key)).map(e=><li key={e.key}><strong>{presentationName(e.name)}</strong><button className="tp-link" onClick={()=>hidden.delete(e.key)}>Restore {presentationName(e.name)}</button></li>)}</ul>}
    </div>}
  </section>
}
