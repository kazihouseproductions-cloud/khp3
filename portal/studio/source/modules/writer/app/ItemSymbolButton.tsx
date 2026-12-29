'use client'
import {useCallback,useSyncExternalStore} from 'react'
import type * as Y from 'yjs'
import {messageAssetId} from './messageReferenceData'
import {saveSymbol,symbolValue} from './departmentSymbols'
import {DepartmentSymbol,SymbolGlyph} from './TagDepartmentSymbol'
import {SymbolPickerButton} from './SymbolPickerButton'

type Props={doc:Y.Doc;category:string;label:string;readOnly:boolean;assetKey?:string;listId?:string;size?:number;className?:string}
export function ItemSymbolButton({doc,category,label,readOnly,assetKey,listId,size=16,className}:Props){
  const assetId=assetKey?messageAssetId(doc,assetKey):''
  const placements=doc.getMap<Y.Map<unknown>>('projectMoodPlacements')
  const map=listId?placements.get(listId):doc.getMap<unknown>('itemSymbols')
  const field=listId?'symbol':assetId
  const read=useCallback(()=>symbolValue(map,field),[map,field])
  const subscribe=useCallback((notify:()=>void)=>{
    const changed=(e:Y.YMapEvent<unknown>)=>{if(e.keysChanged.has(field))notify()}
    map?.observe(changed)
    return ()=>map?.unobserve(changed)
  },[field,map])
  const value=useSyncExternalStore(subscribe,read,read)
  function save(next:string|null){
    if(readOnly||!map||listId&&(placements.get(listId)!==map||!['folder','list'].includes(String(map.get('kind')))))return false
    return saveSymbol(doc,map,field,next)
  }
  const glyph=<SymbolGlyph value={value} size={size} className={className} fallback={<DepartmentSymbol doc={doc} category={category} size={size} className={className}/>}/>
  if(readOnly)return glyph
  return <SymbolPickerButton doc={doc} subject={(listId?'placement:':'asset:')+(listId||assetId)} label={label} readOnly={readOnly} value={value} save={save}>{glyph}</SymbolPickerButton>
}

