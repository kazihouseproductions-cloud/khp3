import type * as Y from 'yjs'
import {useState} from 'react'
import {sceneDisplayName} from './sceneNames'
import {screenplayLayout} from './sceneLayout'
import {summaryDocuments} from './summaryDocuments'
export function SceneNameControl({doc,id,heading,readOnly}:{doc:Y.Doc;id:string;heading:string;readOnly:boolean}){
 const [batch,setBatch]=useState(false)
 const [draft,edit]=useState<string|null>(null),names=doc.getMap<string>('sceneTitles'),settings=doc.getMap<string>('sceneNaming'),name=sceneDisplayName(doc,id)
 function save(){if(draft!==null&&!readOnly){doc.transact(()=>{if(draft.trim())names.set(id,draft.trim());else names.delete(id);settings.set('source','manual')});edit(null)}}
 return <><h2>{draft===null?<button type="button" title="Double-click to rename scene" onDoubleClick={()=>!readOnly&&edit(name||heading)} onKeyDown={e=>{if(!readOnly&&e.key==='Enter')edit(name||heading)}}>{name||heading}</button>:<input key={id} aria-label="Scene display name" autoFocus value={draft} onFocus={e=>e.target.select()} onChange={e=>edit(e.target.value)} onBlur={save} onKeyDown={e=>{if(e.key==='Escape')edit(null);if(e.key==='Enter')save()}}/>}</h2><button className="dsNameMode" title={settings.get('source')==='location'?'Use manual names':'Use location names'} disabled={readOnly} onClick={()=>settings.set('source',settings.get('source')==='location'?'manual':'location')}>⇄</button></>
}
