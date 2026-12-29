'use client'
import type * as Y from 'yjs'
import {setImageAssignmentField,type ImageRef} from './visualAssets'
import {useArtworkValue} from './ArtCaption'
import './assetDetails.css'

export function ImageAssignment({doc,image,readOnly}:{doc:Y.Doc;image:ImageRef;readOnly:boolean}){
  const row=()=>doc.getMap<Y.Map<unknown>>('referenceGallery').get(image.id)
  const person=useArtworkValue(doc,()=>String(row()?.get('assignedTo')||'')),due=useArtworkValue(doc,()=>String(row()?.get('dueDate')||''))
  if(readOnly)return person||due?<div className="art-assignment-readonly">
    {person&&<span>Assigned to {person}</span>}{due&&<time dateTime={due}>Due {due}</time>}
  </div>:null
  return <div className="art-assignment-fields" role="group" aria-label="Image assignment">
    <label>Assigned to<input aria-label={'Image assignee for '+image.name} placeholder="Name" type="text" maxLength={160} value={person}
      onChange={e=>setImageAssignmentField(doc,image,'assignedTo',e.currentTarget.value)}
      onKeyDown={e=>{if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();e.stopPropagation();e.currentTarget.blur()}}}/></label>
    <label>Due date<input type="date" aria-label={'Image due date for '+image.name} value={due} onChange={e=>{if(e.currentTarget.validity?.valid!==false)setImageAssignmentField(doc,image,'dueDate',e.target.value)}}/></label>
  </div>
}
