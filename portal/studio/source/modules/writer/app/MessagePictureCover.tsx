'use client'
import type * as Y from 'yjs'
import {ChevronDown} from 'lucide-react'
import {useArtworkValue} from './ArtCaption'
import {discussionImageId} from './artFeedbackData'
import {presentationName} from './assetNames'
import {canonicalOwnerKey} from './catalog'
import {writableDiscussion} from './threadActors'
import {coverOrder,imagesFor,primaryId,setCoverOrder,setPrimary,visualInventory} from './visualAssets'
import './messagePictureCover.css'

type Props={doc:Y.Doc;owner:string;imageId:string;readOnly:boolean}

export function MessagePictureCover({doc,owner,imageId,readOnly}:Props){
  const key=canonicalOwnerKey(owner),id=discussionImageId(doc,imageId)
  const gallery=useArtworkValue(doc,()=>imagesFor(doc,key))
  const item=visualInventory(doc).items.get(key)
  if(!item||item.category==='Scene'||!gallery.some(image=>image.id===id))return null

  const cover=gallery[0].id===id,pinned=primaryId(doc,key)
  const validPin=pinned&&gallery.some(image=>image.id===pinned)
  const policy=validPin?(pinned===id?'this':'other'):coverOrder(doc,key)
  const label=cover?(policy==='this'?'Pinned cover':'Cover'):'Set cover'
  const name=presentationName(item.name)
  if(readOnly)return cover?<small className="message-picture-cover" title={name+' cover'}>{label}</small>:null

  return <label className="message-picture-cover" data-current={cover||undefined} title={'Cover for '+name}>
    <span aria-hidden="true">{label}</span><ChevronDown size={11} aria-hidden="true"/>
    <select aria-label={'Cover for '+name} value={policy} onClick={e=>e.stopPropagation()} onChange={e=>{
      e.stopPropagation()
      if(!writableDiscussion(doc)||!visualInventory(doc).items.has(key)||!imagesFor(doc,key).some(image=>image.id===id))return
      const value=e.currentTarget.value
      if(value==='this')setPrimary(doc,key,id)
      else if(value==='latest'||value==='stage')setCoverOrder(doc,key,value)
    }}>
      {policy==='other'&&<option value="other" disabled>Another photo is pinned</option>}
      <option value="this">Pin this photo as cover</option>
      <option value="latest">Follow latest image</option>
      <option value="stage">Follow most advanced stage</option>
    </select>
  </label>
}
