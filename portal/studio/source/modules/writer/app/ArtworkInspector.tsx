'use client'
import {useState} from 'react'
import type * as Y from 'yjs'
import {ArrowUpRight} from 'lucide-react'
import {ArtCaption,ArtTitle,useArtworkValue} from './ArtCaption'
import {ImageFeedback,imageNotes} from './ArtFeedback'
import {bindArtwork,artworkBindings} from './artworkBindings'
import {AssetLink} from './AssetLink'
import {activeDepartments,departmentName} from './departments'
import {ImageThumb} from './ImageViewer'
import {BreakdownLayoutControl,useBreakdownLayout} from './SceneBreakdownLayout'
import {InspectorLists} from './InspectorLists'
import {InspectorReturn} from './InspectorReturn'
import {editorOrigin} from './model'
import {PhotoFrameControl} from './PhotoPresentation'
import {addSheetNames} from './sheetAppearance'
import {ArtworkGallery,useOpenAsset} from './VisualDetails'
import {artworkById,imageDescription,imagesFor,sceneKey,visualInventory,writeImageDescription} from './visualAssets'
import {writableDiscussion} from './threadActors'

type Props={doc:Y.Doc;imageId:string;sceneId?:string;readOnly:boolean;back?:()=>void}

export function ArtworkInspector(props:Props){
  return <ArtworkRecord key={props.imageId} {...props}/>
}
function ArtworkRecord({doc,imageId,sceneId='',readOnly,back}:Props){
  const pictures=useArtworkValue(doc,()=>artworkById(doc)),items=visualInventory(doc).items,open=useOpenAsset()
  const image=pictures.get(imageId),dream=doc.getMap<Y.Map<unknown>>('dreamReferences').get(imageId)
  const source=image&&items.get(image.owner)
  const department=String(dream?.get('category')??doc.getMap<string>('artworkDepartments').get(imageId)??(source?.category!=='Scene'?source?.category:'')??'')
  const owners=new Set<string>()
  if(source&&source.category!=='Scene')owners.add(source.key)
  for(const entry of artworkBindings(doc).values())if(entry.imageId===imageId&&items.has(entry.owner)&&items.get(entry.owner)?.category!=='Scene')owners.add(entry.owner)
  const [selection,select]=useState(''),[newName,setName]=useState(''),[status,report]=useState('')
  const [feedback,discuss]=useState<'new'|'list'|''>('list')
  const description=useArtworkValue(doc,()=>imageDescription(doc,imageId))
  const [layout,setLayout]=useBreakdownLayout('asset.artwork')
  const departments=activeDepartments(doc)
  if(!image)return <section className="asset-inspector dock-asset"><header><h2>Artwork unavailable</h2>{back&&<InspectorReturn back={back}/>}</header></section>
  const notes=imageNotes(doc,imageId),versionsOwner=sceneKey('@artwork-versions:'+imageId)
  function setDepartment(category:string){
    if(readOnly||!writableDiscussion(doc)||category&&!activeDepartments(doc).includes(category))return
    doc.transact(()=>{
      if(dream)dream.set('category',category)
      const map=doc.getMap<string>('artworkDepartments')
      if(dream)map.delete(imageId);else map.set(imageId,category)
    },editorOrigin)
    select('');setName('');report('')
  }
  function assign(){
    if(readOnly||!activeDepartments(doc).includes(department)||!selection||!writableDiscussion(doc))return
    let owner=''
    doc.transact(()=>{
      if(selection==='@new')owner=addSheetNames(doc,department,[newName],sceneId)[0]||''
      else if(items.get(selection)?.category===department)owner=selection
      if(owner)bindArtwork(doc,imageId,owner,sceneId)
    },editorOrigin)
    if(owner){select('');setName('');report('Linked to production item.')}
  }
  return <section aria-label="Artwork details" className="asset-inspector dock-asset standalone-artwork">
    <section className="asset-cover" data-simple aria-label="Artwork image"><figure className="asset-primary-figure"><ImageThumb image={image} fullscreenCorner hover={false} className="asset-primary-photo" label="View full artwork"/></figure>
      {!readOnly&&<div className="asset-cover-tools"><PhotoFrameControl doc={doc} image={image}/></div>}</section>
    <header><h2><ArtTitle doc={doc} image={image} fallback={image.name} dream={!!dream} readOnly={readOnly}/></h2>{back&&<InspectorReturn back={back}/>}</header>
    <div className="ref-dialog-body"><ArtCaption doc={doc} imageId={imageId} dream={!!dream} readOnly={readOnly}/>
      <InspectorLists scope="asset.artwork" rememberExpanded layout={layout} actions={<BreakdownLayoutControl value={layout} onChange={setLayout} label="Artwork layout"/>} lists={[
        {id:'details',title:'Details',initialOpen:true,content:<><div className="asset-department-field"><label>Department{readOnly?<span>{department?departmentName(doc,department):'Unassigned'}</span>:<select aria-label="Artwork department" value={departments.includes(department)?department:''} onChange={e=>setDepartment(e.currentTarget.value)}><option value="">Choose department…</option>{departments.map(id=><option key={id} value={id}>{departmentName(doc,id)}</option>)}</select>}</label></div>
      {readOnly?description&&<p className="photo-description">{description}</p>:<textarea className="photo-description" rows={2} aria-label="Artwork description" placeholder="Short description" value={description} onChange={e=>writeImageDescription(doc,image,e.currentTarget.value)}/>}
      {owners.size>0&&<div className="artwork-item-links">{[...owners].map(key=><AssetLink key={key} doc={doc} asset={items.get(key)!} onOpen={open}/>)}</div>}
      {!readOnly&&departments.includes(department)&&<form className="artwork-item-linker" onSubmit={e=>{e.preventDefault();assign()}}>
        <select aria-label="Production item for artwork" value={selection} onChange={e=>select(e.target.value)}><option value="">Choose production item…</option>{[...items.values()].filter(item=>item.category===department&&!owners.has(item.key)).sort((a,b)=>a.name.localeCompare(b.name)).map(item=><option key={item.key} value={item.key}>{item.name}</option>)}<option value="@new">New item…</option></select>
        {selection==='@new'&&<input aria-label="New production item name" placeholder="Item name" maxLength={120} value={newName} onChange={e=>setName(e.currentTarget.value)}/>}
        {selection&&<button disabled={selection==='@new'&&!newName.trim()}><ArrowUpRight size={13}/>Link item</button>}
      </form>}</>},
        {id:'concept',title:'Artwork',count:imagesFor(doc,versionsOwner).length,content:<ArtworkGallery embedded doc={doc} owner={versionsOwner} parentImageId={imageId} scene={sceneId} readOnly={readOnly}/>},
        {id:'discussion',title:'Discussion',count:notes.length,content:<section className="artwork-discussion">
          {!readOnly&&<button type="button" onClick={()=>discuss('new')}>Comment</button>}
          <ImageFeedback key={imageId} doc={doc} image={image} scene={sceneId} readOnly={readOnly} mode={feedback} setMode={discuss}/></section>},
      ]}/>
      {status&&<p role="status" className="asset-art-status">{status}</p>}
    </div></section>
}
