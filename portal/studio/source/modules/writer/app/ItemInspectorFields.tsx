'use client'
import {useState} from 'react'
import type * as Y from 'yjs'
import {isBoardListCategory,itemListNames} from './boardListCatalog'
import {useArtworkValue} from './ArtCaption'
import {departmentRemoved} from './catalog'
import {activeDepartments,departmentName} from './departments'
import {DepartmentColorButton} from './DepartmentColorButton'
import {assignPerformer,changeItemDepartment} from './itemClassification'
import {visualInventory,type VisualAsset} from './visualAssets'
import {SheetLinkPicker} from './SheetCellEdit'
import {AssetLink} from './AssetLink'

type Props={doc:Y.Doc;asset:VisualAsset;readOnly:boolean}

export function ItemDepartment({doc,asset,readOnly}:Props){
  const [error,report]=useState('')
  const original:string=JSON.parse(asset.key)[0],list=isBoardListCategory(original)
  const titles=itemListNames(doc,asset.key)
  if(list)titles.add(departmentName(doc,original))
  titles.delete(departmentName(doc,asset.category))
  return <div className="asset-department-field">{titles.size>0&&<div>{titles.size===1?'List':'Lists'} · {[...titles].join(', ')}</div>}<div className="item-department-row"><span>{list?'Category':'Department'}</span><div className="item-department-value"><DepartmentColorButton doc={doc} category={asset.category} label={departmentName(doc,asset.category)} readOnly={readOnly}/>
    {readOnly?<span>{departmentName(doc,asset.category)}</span>:<select aria-label="Item department" value={asset.category} onChange={event=>report(changeItemDepartment(doc,asset.key,event.currentTarget.value))}>
      {(list?[original,...activeDepartments(doc)]:activeDepartments(doc)).map(id=><option key={id} value={id}>{departmentName(doc,id)}</option>)}
    </select>}</div></div>{error&&<small role="alert">{error}</small>}</div>
}

export function CastPerformer({doc,asset,readOnly,open}:Props&{open:(key:string)=>void}){
  const inventory=useArtworkValue(doc,()=>visualInventory(doc)),byRole=doc.getMap<string>('castPerformers')
  const [creating,create]=useState(false),[name,rename]=useState('')
  if((asset.category==='Cast'&&departmentRemoved(doc,'Actors'))||(asset.category==='Actors'&&departmentRemoved(doc,'Cast')))return null
  const actors=[...inventory.items.values()].filter(a=>a.category==='Actors').sort((a,b)=>a.name.localeCompare(b.name))
  if(asset.category==='Actors'){
    const roles=[...inventory.items.values()].filter(a=>a.category==='Cast').sort((a,b)=>a.name.localeCompare(b.name))
    const linked=roles.filter(role=>byRole.get(role.key)===asset.key)
    return <section className="asset-performer" aria-label="Characters played"><div><span>Characters played</span>{!readOnly&&<SheetLinkPicker label="Edit characters played" options={()=>roles.map(role=>({key:role.key,name:role.name,on:byRole.get(role.key)===asset.key}))} toggle={(key,on)=>assignPerformer(doc,key,on?asset.name:'')}/>}</div>
      {linked.length?linked.map(role=><AssetLink key={role.key} doc={doc} asset={role} onOpen={open}/>):<small>No roles assigned</small>}</section>
  }
  if(asset.category!=='Cast')return null
  const performer=actors.find(actor=>actor.key===byRole.get(asset.key))
  function save(){if(readOnly||!name.trim())return;if(assignPerformer(doc,asset.key,name)){rename('');create(false)}}
  return <section className="asset-performer" aria-label="Played by"><div><span>Played by</span>{performer&&<AssetLink doc={doc} asset={performer} onOpen={open}/>}
    {!performer&&readOnly&&<small>Unassigned</small>}
    {!readOnly&&<select aria-label="Choose actor" value={performer?.key||''} onChange={e=>{
      const value=e.target.value
      if(value==='@new'){create(true);return}
      create(false);assignPerformer(doc,asset.key,actors.find(actor=>actor.key===value)?.name||'')
    }}><option value="">{performer?'Unassign':'Choose actor…'}</option>{actors.map(actor=><option key={actor.key} value={actor.key}>{actor.name}</option>)}<option value="@new">Add actor…</option></select>}</div>
    {creating&&!readOnly&&<form onSubmit={e=>{e.preventDefault();save()}}><input aria-label="New actor name" placeholder="Actor name" autoFocus maxLength={120} value={name} onChange={e=>rename(e.currentTarget.value)} onKeyDown={e=>{if(e.key==='Escape')create(false)}}/><button disabled={!name.trim()}>Add actor</button><button type="button" onClick={()=>create(false)}>Cancel</button></form>}
  </section>
}
