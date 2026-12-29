'use client'
import {useState} from 'react'
import type * as Y from 'yjs'
import {AlignLeft} from 'lucide-react'
import {SceneAssetLink} from './InspectorListView'
import {imageDescription,writeImageDescription,type ImageRef,type VisualAsset} from './visualAssets'
import {itemDescription,setItemDescription} from './itemDescription'

export function BoardTextSticker({doc,asset,image,name,scene,readOnly,open}:{doc:Y.Doc;asset?:VisualAsset;image?:ImageRef;name:string;scene?:string;readOnly:boolean;open:()=>void}){
  const [editing,edit]=useState(false)
  const description=image?imageDescription(doc,image.id):asset?itemDescription(doc,asset.key):''
  const canEdit=!readOnly&&Boolean(image||asset)
  return <div className="pm-note pm-text-sticker">
    {asset&&!image?<SceneAssetLink doc={doc} asset={asset} scene={scene} onOpen={open} readOnly={readOnly} displayLabel={name} className="pm-sticker-title"/>:
      <button type="button" className="pm-sticker-title" onClick={open}>{name}</button>}
    {editing&&canEdit?<textarea className="pm-text-edit" aria-label={'Description for '+name} autoFocus rows={2} value={description}
      onChange={e=>{if(image)writeImageDescription(doc,image,e.currentTarget.value);else if(asset)setItemDescription(doc,asset.key,e.currentTarget.value)}}
      onBlur={()=>edit(false)} onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape')edit(false)}}/>:
      canEdit?<button type="button" className={description?'pm-note-description art-note-text':'pm-description-add'} title="Edit description" aria-label={'Edit description for '+name} onClick={()=>edit(true)}>{description||<AlignLeft size={13}/>}</button>:
      description&&<p className="pm-note-description">{description}</p>}
  </div>
}
