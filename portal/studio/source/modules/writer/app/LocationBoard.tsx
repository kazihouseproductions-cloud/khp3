'use client'
import {FramedPhoto} from './PhotoPresentation'
import {useRef,useState} from 'react'
import type * as Y from 'yjs'
import {writeBoardDrag} from './projectBoardDrag'
import {departmentName} from './departments'
import {presentationName} from './assetNames'
import {AssetLink} from './AssetLink'
import {ImageThumb} from './ImageViewer'
import {attachFiles,imageAccept,useOpenAsset} from './VisualDetails'
import {propLocationIndex} from './propLocations'
import {relatedAssets} from './sheetData'
import {imagesFor,visualInventory,type VisualAsset} from './visualAssets'
import './locationBoard.css'

type BoardProps={doc:Y.Doc;sceneId?:string;locations:VisualAsset[];readOnly:boolean}
type CardProps={doc:Y.Doc;sceneId?:string;location:VisualAsset;props:VisualAsset[];sceneCount:number;readOnly:boolean}

function RelatedList({doc,label,items,sceneId}:{doc:Y.Doc;sceneId?:string;label:string;items:VisualAsset[]}){
  const [expanded,expand]=useState(false)
  if(!items.length)return null
  const shown=expanded?items:items.slice(0,5)
  return <p className="location-preview-names"><small>{departmentName(doc,label)} </small>{shown.map((asset,i)=><span key={asset.key}>{i>0?', ':''}<AssetLink doc={doc} asset={asset} sceneId={sceneId}/></span>)}
    {items.length>5&&<button type="button" className="location-list-toggle" aria-expanded={expanded} onClick={e=>{e.stopPropagation();expand(!expanded)}}>{expanded?'Less':'+'+(items.length-5)+' more'}</button>}</p>
}

function LocationCard({doc,location,props,sceneCount,readOnly,sceneId}:CardProps){
  const open=useOpenAsset()
  const cast=relatedAssets(doc,location.key,'Cast'),cover=imagesFor(doc,location.key)[0]
  const illustrated=props.flatMap(prop=>{
    const image=imagesFor(doc,prop.key)[0]
    return image?[{prop,image}]:[]
  })
  const [dropping,markDrop]=useState(false),[status,setStatus]=useState(''),[busy,setBusy]=useState(false)
  const pending=useRef(false)
  async function add(files:File[]){
    if(readOnly||!files.length||pending.current)return
    pending.current=true;setBusy(true);setStatus('')
    try{
      const {count,failed}=await attachFiles(doc,()=>{
        if(!visualInventory(doc).items.has(location.key))throw Error('This location changed. Add the images to its current card.')
        return location.key
      },files)
      const saved=count?count+' '+(count===1?'image':'images')+' added.':''
      const errors=failed.length?'Could not read '+failed.join(', ')+'. Choose JPEG, PNG or WebP.':''
      setStatus([saved,errors].filter(Boolean).join(' '))
    }catch(error){setStatus(error instanceof Error?error.message:'Could not attach the images.')}
    finally{pending.current=false;setBusy(false)}
  }
  return <article className="location-board-card" aria-label={presentationName(location.name)} draggable onDragStart={e=>{
      const el=e.target as HTMLElement
      if(el.closest('input,textarea,.inline-asset-rename')){e.preventDefault();return}
      if(el.closest('.asset-link-wrap'))return
      const picture=el.closest<HTMLElement>('[data-reference-key]')
      writeBoardDrag(e.dataTransfer,picture?{key:picture.dataset.referenceKey!,imageId:picture.dataset.referenceId,sceneId}:{key:location.key,sceneId},doc)
    }} data-drop={dropping||undefined}
    onClick={e=>{if(!(e.target as Element).closest('button,input,label,[role=button]'))open(location.key)}}
    onDragOver={e=>{if(!e.dataTransfer.types.includes('Files'))return;e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect=readOnly?'none':'copy';if(!readOnly)markDrop(true)}}
    onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))markDrop(false)}}
    onDrop={e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();e.stopPropagation();markDrop(false);void add(Array.from(e.dataTransfer.files))}}}>
    {cover&&<button type="button" className="location-cover" draggable data-reference-key={location.key} data-reference-id={cover.id} aria-label={'Open '+location.name} onClick={()=>open(location.key)}><FramedPhoto doc={doc} image={cover} alt={cover.name} loading="lazy"/></button>}
    <div className="location-board-card-body">
      <h4><AssetLink doc={doc} asset={location} editable={!readOnly}/></h4>
      <small className="location-card-count">{sceneCount} {sceneCount===1?'scene':'scenes'} · {props.length} {props.length===1?'prop':'props'} · {cast.length} {cast.length===1?'character':'characters'}</small>
      <RelatedList sceneId={sceneId} doc={doc} label="Cast" items={cast}/><RelatedList sceneId={sceneId} doc={doc} label="Props" items={props}/>
      {!!illustrated.length&&<div className="location-preview-art" aria-label={'Prop images at '+location.name}>{illustrated.slice(0,4).map(({prop,image})=><span className="location-art-thumb" key={prop.key} draggable data-reference-key={prop.key} data-reference-id={image.id}><ImageThumb image={image} hover={false} fullscreenCorner label={'Inspect '+prop.name+' · '+image.name}/></span>)}</div>}
      {!readOnly&&<label className="location-board-upload">{busy?'Adding images…':'+ Location images'}
        <input aria-label={'Add images to '+location.name} type="file" accept={imageAccept} multiple disabled={busy}
          onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value='';void add(files)}}/>
      </label>}
      {status&&<small role="status" className="location-card-status">{status}</small>}
    </div>
  </article>
}

export function LocationBoard({doc,locations,readOnly,sceneId}:BoardProps){
  const {propsByLocation,sceneIdsByLocation}=propLocationIndex(doc)
  return <section className="location-board" aria-label="Locations board">
    {locations.length?<div className="location-card-grid">{locations.map(location=><LocationCard sceneId={sceneId} key={location.key} doc={doc} location={location}
      props={propsByLocation.get(location.key)||[]} sceneCount={sceneIdsByLocation.get(location.key)?.size||0} readOnly={readOnly}/>)}</div>:
      <p className="location-empty">No locations in this view.</p>}
  </section>
}
