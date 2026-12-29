'use client'
import {useState} from 'react'
import type * as Y from 'yjs'
import {AlignLeft} from 'lucide-react'
import {projectPlacements} from './projectBoard'
import {imageOrigin} from './visualAssets'

export function BoardNoteDescription({doc,id,readOnly}:{doc:Y.Doc;id:string;readOnly:boolean}){
 const [edit,setEdit]=useState(false)
 const row=projectPlacements(doc).get(id),description=String(row?.get('description')||'')
 if(readOnly)return description?<p className="pm-note-description">{description}</p>:null
 if(edit)return <textarea className="pm-text-edit" aria-label="Sticker description" autoFocus rows={2} value={description} onChange={e=>doc.transact(()=>row?.set('description',e.target.value),imageOrigin)} onBlur={()=>setEdit(false)} onKeyDown={e=>{if(e.key==='Escape')setEdit(false)}}/>
 return <button className={description?'pm-note-description art-note-text':'pm-description-add'} aria-label="Edit sticker description" title="Description" onClick={()=>setEdit(true)}>{description||<AlignLeft size={13}/>}</button>
}
