'use client'
import type * as Y from 'yjs'
import {ImagePlus} from 'lucide-react'
import {ItemSymbolButton} from './ItemSymbolButton'
import {messageAssetId} from './messageReferenceData'
import {departmentName} from './departments'
import {itemDescription} from './itemDescription'
import type {VisualAsset} from './visualAssets'
import './boardTiles.css'

export function BoardAssetIdentity({doc,asset,name,open,upload,readOnly=true}:{doc:Y.Doc;asset:VisualAsset;name:string;open:()=>void;upload?:()=>void;readOnly?:boolean}){
  const description=itemDescription(doc,asset.key)
  return <div className="board-identity"><div className="board-identity-head">
    {(asset.category!=='Props'||doc.getMap('itemSymbols').has(messageAssetId(doc,asset.key)))&&<span className="board-category-glyph" aria-label={departmentName(doc,asset.category)} title={departmentName(doc,asset.category)}><ItemSymbolButton doc={doc} assetKey={asset.key} category={asset.category} label={name} readOnly={readOnly} size={19}/></span>}
    <button type="button" className="board-item-name pm-asset-name" aria-label={'Open '+name+' in inspector'} title={'Open '+name+' in inspector'} onClick={e=>{if(!e.shiftKey&&!e.ctrlKey&&!e.metaKey)open()}}>{name}</button>
    {!readOnly&&<button type="button" className="qMake" onClick={e=>{e.stopPropagation();parent.qStudio.jumpItem(asset.key,'Make')}} title="Make task" aria-label="Make task"><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="1" y="4" width="10" height="11" rx="2"/><path d="m3 9 2 2 5-6M13 6h6m-6 4h6m-6 4h6"/></svg></button>}
    {upload&&<button type="button" className="board-image-upload" aria-label={'Add image to '+name} title={'Add image to '+name} onClick={upload}><ImagePlus size={17}/></button>}
  </div>{description&&<p className="board-item-description">{description}</p>}</div>
}
