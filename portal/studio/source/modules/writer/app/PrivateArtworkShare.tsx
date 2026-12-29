'use client'
import {useState} from 'react'
import type * as Y from 'yjs'
import {ImagePlus} from 'lucide-react'
import {departmentName} from './departments'
import {departmentRemoved} from './catalog'
import {contentWriter,writableDiscussion} from './threadActors'
import {imagesFor,storeImage,visualInventory} from './visualAssets'
import {presentationName} from './assetNames'

export function PrivateArtworkShare({doc,src}:{doc:Y.Doc;src:string;filename?:string}){
  const [open,show]=useState(false),[query,search]=useState(''),[key,select]=useState(''),[notice,report]=useState('')
  const inventory=visualInventory(doc)
  const item=inventory.items.get(key)
  const matches=[...inventory.items.values()].filter(row=>row.category!=='Scene'&&!departmentRemoved(doc,row.category)&&(row.name+' '+departmentName(doc,row.category)).toLocaleLowerCase().includes(query.toLocaleLowerCase().trim()))
    .sort((a,b)=>a.name.localeCompare(b.name)).slice(0,25)
  function share(){
    if(!item||!contentWriter(doc)||!writableDiscussion(doc)||departmentRemoved(doc,item.category)){report('This item or your editing access changed.');return}
    if(imagesFor(doc,item.key).some(image=>image.src===src)){report('This image is already in '+presentationName(item.name)+'.');return}
    try{
      storeImage(doc,item.key,src,presentationName(item.name),'Concept')
      report('Shared to '+presentationName(item.name)+'.');show(false);select('');search('')
    }catch{report('The image could not be shared.')}
  }
  return <div className="private-art-share"><button type="button" aria-expanded={open} onClick={()=>{show(!open);report('');select('');search('')}}><ImagePlus size={14}/>Share to production</button>
    {open&&<div className="private-art-options" role="group" aria-label="Share a photo with the project">
      <label>Production item<input autoFocus type="search" placeholder="Search props, cast, locations…" value={query} onChange={e=>{search(e.target.value);select('')}}/></label>
      {!item&&<div className="private-art-results">{matches.map(row=><button type="button" key={row.key} onClick={()=>{select(row.key);search(presentationName(row.name))}}>{presentationName(row.name)}<small>{departmentName(doc,row.category)}</small></button>)}{!matches.length&&<small>No matching items</small>}</div>}
      {item&&<><p>Everyone with access to this screenplay will be able to see this photo in {presentationName(item.name)}’s artwork.</p>
        <button type="button" onClick={share}>Share photo with project</button></>}
    </div>}
    {notice&&<small role="status">{notice}</small>}</div>
}
