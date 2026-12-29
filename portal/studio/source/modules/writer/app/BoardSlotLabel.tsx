'use client'
import {useState} from 'react'
import type * as Y from 'yjs'
import {Type} from 'lucide-react'
import {projectPlacements,updateBoardText,type BoardPlacement} from './projectBoard'
import {imageOrigin} from './visualAssets'

export function BoardSlotLabel({doc,card,readOnly}:{doc:Y.Doc;card:BoardPlacement;readOnly:boolean}){
  const [editing,edit]=useState(false)
  const row=projectPlacements(doc).get(card.id),description=String(row?.get('description')||'')
  if(readOnly)return card.text||description?<div className="pm-slot-label">{card.text&&<strong>{card.text}</strong>}{description&&<p>{description}</p>}</div>:null
  if(editing)return <div className="pm-slot-fields" data-board-control="" onKeyDown={e=>{if(e.key==='Escape'||(e.key==='Enter'&&(e.ctrlKey||e.metaKey))){e.preventDefault();edit(false)}}}
    onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))edit(false)}}>
    <input aria-label="Image card title" placeholder="Title" autoFocus maxLength={160} value={card.text} onChange={e=>updateBoardText(doc,card.id,e.target.value)}/>
    <textarea aria-label="Image card description" placeholder="Description" rows={2} value={description} onChange={e=>doc.transact(()=>row?.set('description',e.target.value),imageOrigin)}/>
  </div>
  return card.text||description?<button type="button" className="pm-slot-label" aria-label="Edit image card details" onClick={()=>edit(true)}>
    {card.text&&<strong>{card.text}</strong>}{description&&<span>{description}</span>}</button>
    :<button type="button" className="pm-slot-label-add" aria-label="Edit image card details" title="Title and description" onClick={()=>edit(true)}><Type size={13}/></button>
}
