import {studioMedia} from "./studioMedia.ts"
import {Picture59} from './Picture59'
import Plans42 from './Plans42'
import {StoryView36} from './StoryView36'
'use client'
import {useDraftDismiss} from './useDraftDismiss'
import {createContext,useContext,useEffect,useId,useRef,useState,type ReactNode} from 'react'
import * as Y from 'yjs'
import {InspectorReturn} from './InspectorReturn'
import {WriterContext} from './RevisionSwitch'
import {ItemSymbolButton} from './ItemSymbolButton'
import {ItemCustomFields} from './ItemCustomFields'
import {CastPerformer,ItemDepartment} from './ItemInspectorFields'
import {ItemDocumentReferences} from './DocumentReferenceAssets'
import {ConceptMode,ConceptPhotoGrid,ConceptSearch,ConceptPictureLinks,linkConceptPhoto,useConceptLabels,useConceptMode} from './ConceptPhotoGallery'
import {FramedPhoto,PhotoFrameControl} from './PhotoPresentation'
import {SheetLinkPicker} from './SheetCellEdit'
import {setSheetAppearance,inheritSheetAppearance,sheetAppearanceOverride} from './sheetAppearance'
import {sceneCover,sceneArt} from './sceneCover'
import {ScopeMessages} from './ItemDiscussion'
import {LinkedItemTasks,useLinkedTaskCount} from './MessageTasks'
import {BreakdownLayoutControl,useBreakdownLayout} from './SceneBreakdownLayout'
import {activeDepartments,departmentName} from './departments'
import {DepartmentSymbol} from './TagDepartmentSymbol'
import {ArrowUpRight,Camera,ChevronRight,ImagePlus,MessageCircle,Trash2} from 'lucide-react'
import {assetsOf,splitSceneProp} from './assets'
import {canonicalElementText,nameRange,parseSceneHeading} from './catalog'
import {AssetName} from './AssetName'
import {ImageThumb} from './ImageViewer'
import {SceneAppearance,ScenePassagePreview,type AppearanceOpen} from './SceneAppearance'
import {ImageAssignment} from './ImageAssignment'
import {addSheetChoice,relatedAssets} from './sheetData'
import {departmentColor} from './departmentColors'
import {AddItem,noun} from './InspectorAddItem'
import {inspectorRelatedItems} from './productionItemActions'
import {itemDescription,setItemDescription} from './itemDescription'
import {ArtworkTextFields,artTextStyle,useArtworkValue} from './ArtCaption'
import {InspectorLists,type InspectorList} from './InspectorLists'
import {CompletionPercent,ItemMetadataToggle,ProductionItemTracking,useItemMetadataVisibility} from './ProductionItemTracking'
import {InspectorAssetItem,InspectorListViewControl,SceneAssetLink,useInspectorListView,type InspectorListMode} from './InspectorListView'
import {boardDragType,readBoardDrag,writeBoardDrag} from './projectBoardDrag'
import {ImageFeedback} from './ArtFeedback'
import {artNotes,discussionImageId} from './artFeedbackData'
import {editorOrigin,orderedBlocks} from './model'
import {createProductionLocation,propLocationIndex,propLocationOverride,setPropLocation} from './propLocations'
import type {ImageRef,VisualAsset} from './visualAssets'
import {sceneNumbers} from './writing'
import {artworkById,assetCover,assetKey,coverOrder,setCoverOrder,changeStage,imageOrigin,imagesFor,moveStage,namedKey,primaryId,sceneKey,removeImage,replaceImage,readImageCaption,setPrimary,stagesFor,storeImage,visualInventory} from './visualAssets'
import {projectReference} from './referenceImage'
import './visuals.css'
import './locationBoard.css'

export const OpenAsset=createContext<(key:string,scene?:string,edit?:'locations')=>void>(()=>{})
export const useOpenAsset=()=>useContext(OpenAsset)
export const imageAccept='image/jpeg,image/png,image/webp'
export async function attachFiles(doc:Y.Doc,target:string|(()=>string),files:File[],onStored?:(id:string,owner:string)=>void){
  const ids:string[]=[]
  const failed:string[]=[]
  for(const file of files){
    let src:string
    try{src=await projectReference(file)}catch{failed.push(file.name);continue}
    let added=''
    try{
      doc.transact(()=>{
        const owner=typeof target==='string'?target:target()
        const id=storeImage(doc,owner,src,file.name.replace(/\.[^.]+$/,'')||'Reference','Concept')
        onStored?.(id,owner);added=id
      },imageOrigin)
      ids.push(added)
    }catch(error){if(typeof target==='function')throw error;failed.push(file.name)}
  }
  return {count:ids.length,failed,ids}
}
export function ReferenceEntry({doc,owner,readOnly}:{doc:Y.Doc;owner:string;readOnly:boolean}){
  const rows=imagesFor(doc,owner),open=useOpenAsset()
  if(readOnly&&!rows.length)return null
  return <button className="ref-entry" type="button" onClick={()=>open(owner)}>
    {rows[0] && <FramedPhoto doc={doc} image={rows[0]} alt={rows[0].name} fit="cover"/>}
    <span>{rows.length ? 'View references ('+rows.length+')':'Add reference images'}</span>
  </button>
}

type SectionProps={title:string;count?:number;initialOpen?:boolean;label?:string;className?:string;children:ReactNode}
function DetailSection({title,count,initialOpen=false,label=title,className='',children}:SectionProps){
  return <section className={'asset-detail-section '+className} aria-label={label}><details open={initialOpen}>
    <summary><ChevronRight size={15} aria-hidden/><span>{title}</span>{count!==undefined&&<small>{count}</small>}</summary>
    <div className="asset-section-body">{children}</div>
  </details></section>
}


function ArtworkSource({doc,image}:{doc:Y.Doc;image:ImageRef}){
  const open=useOpenAsset(),source=image.sourceOwner
  if(!source)return null
  const asset=visualInventory(doc).items.get(source)
  return <small className="artwork-source">{asset?<>Linked from <button type="button" onClick={()=>open(asset.key)}>{asset.name}</button></>:source===sceneKey('@project-mood-board')?'Linked from project moodboard':'Linked artwork'}</small>
}
function AssetCover({doc,asset,readOnly}:{doc:Y.Doc;asset:VisualAsset;readOnly:boolean}){
  const images=useArtworkValue(doc,()=>imagesFor(doc,asset.key)),cover=useArtworkValue(doc,()=>assetCover(doc,asset.key))
  const pinned=useArtworkValue(doc,()=>primaryId(doc,asset.key))
  const formats=doc.getMap('coverFit60'),fit=useArtworkValue(doc,()=>formats.get(asset.key))||'Banner'
  const [choosing,show]=useState(false),[status,report]=useState('')
  const pickerRef=useDraftDismiss<HTMLElement>(choosing,()=>show(false))
  const writable=useRef(!readOnly)
  useEffect(()=>{writable.current=!readOnly;return()=>{writable.current=false}},[readOnly])
  async function upload(files:File[],asCover=false){
    if(!writable.current||!files.length)return
    report('Adding artwork…')
    try{
      const result=await attachFiles(doc,()=>{
        if(!writable.current||!visualInventory(doc).items.has(asset.key))throw Error('This item is no longer available.')
        return asset.key
      },files,asCover?(id,owner)=>setPrimary(doc,owner,id):undefined)
      if(writable.current)report(result.failed.length?'Could not load '+result.failed.join(', ')+'.':'')
    }catch(err){if(writable.current)report(err instanceof Error?err.message:'Could not add artwork.')}
  }
  if(!cover&&readOnly)return null
  return <section ref={pickerRef} className="asset-cover" data-simple aria-label="Item cover" onDragOver={event=>{
    if(!readOnly&&event.dataTransfer.types.includes('Files')){event.preventDefault();event.stopPropagation()}
  }} onDrop={event=>{
    if(readOnly||!event.dataTransfer.types.includes('Files'))return
    event.preventDefault();event.stopPropagation();void upload(Array.from(event.dataTransfer.files),!!cover)
  }}>
    {cover?<><figure className="asset-primary-figure" data-fit60={fit}>
      <ImageThumb key={cover.id} fullscreenCorner className="asset-primary-photo" image={cover} hover={false} label={'View cover for '+asset.name}/>

    </figure><div className="asset-cover-meta">
      {!readOnly&&<div className="asset-cover-tools"><select aria-label="Cover framing" value={fit} onChange={e=>formats.set(asset.key,e.target.value)}>{['Banner','Top','Bottom','Fit','Original'].map(v=><option key={v}>{v}</option>)}</select><button type="button" title="Remove cover and keep artwork" onClick={()=>{setCoverOrder(doc,asset.key,'none');show(false)}}>Remove cover</button><PhotoFrameControl doc={doc} image={cover} readOnly={readOnly}/><button type="button" aria-expanded={choosing} aria-label="Change item cover" title="Change cover" onClick={()=>show(!choosing)}><ImagePlus size={15}/></button></div>}</div>
      {choosing&&!readOnly&&<div className="asset-cover-picker"><label className="asset-cover-choice">Cover artwork<select aria-label="Primary reference" value={cover.id===pinned?pinned:'@'+coverOrder(doc,asset.key)} onChange={event=>{
          const choice=event.currentTarget.value
          if(choice==='@latest'||choice==='@stage')setCoverOrder(doc,asset.key,choice==='@latest'?'latest':'stage')
          else setPrimary(doc,asset.key,choice)
          show(false)
        }}>
        <option value="@latest">Automatic · latest image</option><option value="@stage">Automatic · most advanced stage</option>
        {images.map(image=><option key={image.id} value={image.id}>{image.name} · {image.stage}</option>)}
      </select></label><label className="asset-file-control"><ImagePlus size={14}/>Upload as cover<input aria-label="Upload as cover" type="file" accept={imageAccept} onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value='';if(files.length){void upload(files,true);show(false)}}}/></label></div>}
    </>:<label className="asset-art-empty" title="Add cover image"><ImagePlus size={16}/><input aria-label="Add cover image" type="file" accept={imageAccept} onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value='';void upload(files,true)}}/></label>}
    {status&&<p className="asset-art-status" role="status">{status}</p>}
  </section>
}

export function ArtworkGallery({doc,owner,scene,readOnly,placement,parentImageId,embedded=false}:{doc:Y.Doc;owner:string;scene:string;readOnly:boolean;placement?:ReactNode;parentImageId?:string;embedded?:boolean}){
  const [picture59,set59]=useState(null)
  const images=useArtworkValue(doc,()=>imagesFor(doc,owner)), stages=stagesFor(doc)
  const [mode,changeMode]=useConceptMode(),[labels,toggleLabels]=useConceptLabels(),me=useContext(WriterContext)
  type FeedbackMode='new'|'list'|''
  const [conversation,discuss]=useState<{image:string;mode:FeedbackMode}>({image:'',mode:''})
  const [choice,choose]=useState(''),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[over,setOver]=useState(false)
  const [creating,setCreating]=useState(false),[newStage,setNewStage]=useState('')
  const cover=useArtworkValue(doc,()=>assetCover(doc,owner)),current=images.find(r=>r.id===choice)
  const live=useRef(true),working=useRef(false),writable=useRef(!readOnly)
  const counts=useArtworkValue(doc,()=>{
    const byImage=new Map<string,number>()
    for(const note of artNotes(doc).values())if(note.image){
      const id=discussionImageId(doc,note.image)
      byImage.set(id,(byImage.get(id)||0)+1)
    }
    return images.map(ref=>byImage.get(discussionImageId(doc,ref.id))||0).join(',')
  }).split(',').map(Number)
  const commentCount=current?counts[images.indexOf(current)]||0:0
  const sourceImage=current
  const feedback=current&&current.id===conversation.image?conversation.mode:''
  const setFeedback=(mode:FeedbackMode)=>discuss({image:current?.id||'',mode})
  function discussVariation(ref:ImageRef,count:number){
    choose(ref.id)
    discuss({image:ref.id,mode:count?'list':'new'})
  }
  writable.current=!readOnly
  useEffect(()=>{live.current=true;return()=>{live.current=false}},[])
  useEffect(()=>{setCreating(false);setNewStage('')},[current?.id])
  async function upload(files:File[],replace?:ImageRef){
    if(!writable.current||working.current||!files.length)return
    working.current=true;setBusy(true);setStatus('')
    function checkOwner(){
      if(!writable.current||!(parentImageId?artworkById(doc).has(parentImageId):visualInventory(doc).items.has(owner)))throw Error('This item changed. Reopen its artwork.')
      return owner
    }
    try{
      if(replace){
        const src=await projectReference(files[0])
        checkOwner()
        if(!replaceImage(doc,replace,src))throw Error('This image is no longer available.')
        if(live.current)setStatus('Image replaced.')
      }else{
        const {count,failed,ids}=await attachFiles(doc,checkOwner,files)
        if(live.current){
          setStatus(failed.length?'Could not read '+failed.join(', ')+'. Use JPEG, PNG or WebP.':count+(count===1?' image added.':' images added.'))
          if(ids.length)choose(ids[ids.length-1])
        }
      }
    }catch(error){if(live.current)setStatus(error instanceof Error?error.message:'Could not load this image.')}
    finally{working.current=false;if(live.current)setBusy(false)}
  }
  function input(label:string,replace?:ImageRef,camera=false){
    return <input type="file" aria-label={label} multiple={!replace&&!camera} capture={camera?'environment':undefined} accept={camera?'image/*':imageAccept} disabled={busy} onChange={e=>{
      const files=Array.from(e.currentTarget.files||[]);e.currentTarget.value='';void upload(files,replace)
    }}/>
  }
  return <section className="asset-artwork" aria-label="Concept art" data-over={over||undefined}
    onDragOver={e=>{if(!e.dataTransfer.types.includes('Files')&&!e.dataTransfer.types.includes(boardDragType))return;e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect=readOnly?'none':'copy';setOver(!readOnly)}}
    onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setOver(false)}}
    onDrop={e=>{
      setOver(false)
      if(e.dataTransfer.types.includes('Files')){e.preventDefault();e.stopPropagation();void upload(Array.from(e.dataTransfer.files));return}
      const link=readBoardDrag(e.dataTransfer,doc)
      if(!link?.imageId||readOnly)return
      const id=linkConceptPhoto(doc,owner,link.imageId,me,parentImageId)
      if(id){e.preventDefault();e.stopPropagation();choose(id)}
    }}>
    <header className="asset-gallery-head">{!embedded&&<h3>Artwork</h3>}<div>{images.length>0&&<ConceptMode mode={mode} change={changeMode} labels={labels} toggleLabels={toggleLabels}/>}
      <ConceptSearch doc={doc} owner={owner} parentImageId={parentImageId} readOnly={readOnly} onPick={choose}/>
      {!readOnly&&<><button type="button" title="Sketch" onClick={()=>parent.quickSketch59(f=>upload([f]))}>✎</button><label className="asset-file-control" title="Upload artwork" ><ImagePlus size={15}/>{input('Upload concept art')}</label><label className="asset-file-control" title="Take a photo"><Camera size={15}/>{input('Take a photo',undefined,true)}</label></>}</div></header>
    {!parentImageId&&<Sections59 key={owner} doc={doc} owner={owner} scene={scene} readOnly={readOnly}/>}
    {!!images.length&&<ConceptPhotoGrid doc={doc} owner={owner} images={images} readOnly={readOnly} mode={mode} labels={labels} choice={choice} choose={choose} counts={counts} discuss={discussVariation}/>}
    {!images.length&&!readOnly&&<div className="concept-drop-target" aria-label="Drop concept pictures">Drop pictures here</div>}

    {!labels&&current&&<ArtworkTextFields key={current.id} doc={doc} image={current} readOnly={readOnly}/>}
    {sourceImage&&<ArtworkSource doc={doc} image={sourceImage}/>}
    {current&&<>
      <div className="asset-art-actions">
        <small>{cover?.id===current.id?'Cover':'Variation'} · {current.stage}</small>

        {commentCount>0&&<button type="button" className="asset-comment-count" aria-expanded={feedback==='list'} aria-label={'Show '+commentCount+' image comments'} onClick={()=>setFeedback(feedback==='list'?'':'list')}>{commentCount} {commentCount===1?'comment':'comments'}</button>}
        {!readOnly&&<>
          {cover?.id!==current.id&&<button type="button" onClick={()=>setPrimary(doc,owner,current.id)}>Make cover</button>}<PhotoFrameControl doc={doc} image={current}/><button type="button" className="asset-comment-action" aria-label="Add image comment" title="Add comment" aria-expanded={feedback==='new'} onClick={()=>setFeedback(feedback==='new'?'':'new')}><MessageCircle size={15}/></button>
          <button type="button" className="asset-trash" aria-label={(current.sourceOwner?'Unlink image ':'Delete image ')+current.name} title={current.sourceOwner?'Unlink image':'Delete image'} onClick={()=>{
            removeImage(doc,current);choose('');setStatus(current.sourceOwner?'Image unlinked.':'Image deleted.')
          }}><Trash2 size={15}/></button></>}
      </div>
      <ConceptPictureLinks doc={doc} image={current} readOnly={readOnly}/>
      <button type="button" onClick={()=>set59(current)}>Breakdown</button>
      <button type="button" onClick={()=>{const d=document.createElement('dialog'),i=new Image();i.src=current.src;i.style='max-width:90vw;max-height:88vh';d.append(i);document.body.append(d);d.onclick=()=>d.close();d.onclose=()=>d.remove();d.showModal()}}>Full screen</button>
      {!readOnly&&<button type="button" onClick={()=>parent.quickSketch59(f=>upload([f]),current.src)}>Sketch on copy</button>}
      {picture59&&<Picture59 doc={doc} owner={owner} scene={scene} image={picture59} readOnly={readOnly} close={()=>set59(null)}/>}
      <ImageFeedback key={current.id} doc={doc} image={current} scene={scene} readOnly={readOnly} mode={feedback} setMode={setFeedback}/>
      {readOnly&&<ImageAssignment doc={doc} image={current} readOnly/>}
      {!readOnly&&<DetailSection title="Image options" label="Artwork options">
        <ImageAssignment key={'assignment-'+current.id} doc={doc} image={current} readOnly={readOnly}/>
        <div className="asset-settings">

          <label>Stage<select aria-label="Reference stage" value={current.stage} onChange={e=>{if(!e.target.value){setCreating(true);return}
            choose(current.id);changeStage(doc,current,e.target.value);setCreating(false)}}>
            {stages.map(s=><option key={s}>{s}</option>)}<option value="">Add stage…</option></select></label>
          {creating&&<form className="ref-stage-create" onSubmit={e=>{e.preventDefault();if(newStage.trim()){choose(current.id);doc.transact(()=>changeStage(doc,current,addSheetChoice(doc,'Stage',newStage)),imageOrigin);setCreating(false);setNewStage('')}}}>
            <input aria-label="New artwork stage" placeholder="Stage name" autoFocus value={newStage} maxLength={64} onChange={e=>setNewStage(e.target.value)} onKeyDown={e=>{if(e.key==='Escape')setCreating(false)}}/>
            <button disabled={!newStage.trim()}>Add</button><button type="button" onClick={()=>setCreating(false)}>Cancel</button></form>}
          <div className="asset-secondary-actions">
            <label className="asset-file-control">{input('Replace image',current)}<ImagePlus size={14}/> Replace image</label>
          </div>
          {placement}
          <details className="ref-stage-order"><summary>Stage order</summary><ol>{stages.map((s,i)=><li key={s}><span>{s}</span>
            <button type="button" aria-label={'Move '+s+' earlier'} disabled={i===0} onClick={()=>moveStage(doc,s,-1)}>Earlier</button>
            <button type="button" aria-label={'Move '+s+' later'} disabled={i===stages.length-1} onClick={()=>moveStage(doc,s,1)}>Later</button></li>)}</ol></details>
        </div>
      </DetailSection>}
    </>}
    {(busy||status)&&<p className="asset-art-status" role="status">{busy?'Loading artwork…':status}</p>}
  </section>
}

function ItemDescription({doc,owner,value,readOnly}:{doc:Y.Doc;owner:string;value:string;readOnly:boolean}){
  const [editing,edit]=useState(false)
  if(readOnly&&!value)return null
  return <div className="asset-short-description">{readOnly?<p>{value}</p>:editing?
    <textarea aria-label="Item description" placeholder="Description" value={value} rows={2} autoFocus onChange={e=>setItemDescription(doc,owner,e.target.value)}
      onBlur={()=>edit(false)} onKeyDown={e=>{if(e.key==='Escape'||e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();edit(false)}}}/>:
    <button type="button" className="asset-description-edit" data-empty={!value||undefined} aria-label={value?'Edit item description':'Add description'} onClick={()=>edit(true)}>{value||'Add description'}</button>}</div>
}

type LocationLinksProps={compact?:boolean;doc:Y.Doc;prop:VisualAsset;mode?:InspectorListMode;readOnly:boolean;startEditing?:boolean;onOpen?:(key:string)=>void}
export function PropLocations({doc,prop,readOnly,mode='names',compact=false,startEditing=false,onOpen}:LocationLinksProps){
  const open=useOpenAsset(), index=propLocationIndex(doc),editId=useId(),trigger=useRef<HTMLButtonElement>(null)
  const linked=index.locationsByProp.get(prop.key)||[], scripted=index.scriptLocationsByProp.get(prop.key)
  const [editing,edit]=useState(startEditing&&!readOnly),[query,search]=useState(''),[error,setError]=useState('')
  const currentKeys=new Set(linked.map(location=>location.key))
  const choices=editing&&!readOnly?[...visualInventory(doc).items.values()].filter(a=>index.sceneIdsByLocation.has(a.key)).sort((a,b)=>a.name.localeCompare(b.name)):[]
  const name=parseSceneHeading(query).location
  const filtered=choices.filter(location=>location.name.toLocaleLowerCase().includes(name.toLocaleLowerCase()))
  const existing=choices.find(location=>location.name===name)
  function setLinked(key:string,on:boolean){
    if(readOnly)return
    setPropLocation(doc,prop.key,key,on===!!scripted?.has(key)?'script':on?'add':'remove')
    setError('')
  }
  function addLocation(){
    if(readOnly||!name)return
    if(existing){setLinked(existing.key,true);search('');return}
    let key=''
    doc.transact(()=>{
      key=createProductionLocation(doc,name)
      if(key)setPropLocation(doc,prop.key,key,'add')
    },editorOrigin)
    if(!key){setError('Enter a location name.');return}
    search('');setError('')
  }
  function toggle(){
    edit(!editing);search('');setError('')
    if(editing)trigger.current?.focus({preventScroll:true})
  }
  const editButton=!readOnly&&<button ref={trigger} type="button" className="ref-quiet prop-location-edit" aria-label={editing?'Finish editing prop locations':linked.length||!compact?'Edit prop locations':'Add prop location'}
    aria-expanded={editing} aria-controls={editing?editId:undefined} onClick={toggle}>{editing?'Done':compact?linked.length?'Edit':'Add':'Edit'}</button>
  return <>
    {compact?<div className="prop-location-summary"><span className="prop-location-label">{departmentName(doc,'Locations')}</span>
      <div className="prop-location-values">{linked.length?linked.map(location=><SceneAssetLink key={location.key} doc={doc} asset={location} readOnly={readOnly} onOpen={onOpen||open}/>):<span>None</span>}</div>
      {editButton}</div>:editButton&&<div className="asset-line-actions">{editButton}</div>}
    {(!editing||readOnly)&&!compact&&(linked.length?<ul className="inspector-link-list" data-mode={mode}>{linked.map(location=><li key={location.key}>
      <InspectorAssetItem tracking doc={doc} asset={location} mode={mode} readOnly={readOnly} onOpen={onOpen||open}
        onRemove={()=>setPropLocation(doc,prop.key,location.key,'remove')} onDuplicate={key=>setPropLocation(doc,prop.key,key,'add')}/>
    </li>)}</ul>:null)}
    {editing&&!readOnly&&<div className="location-link-edit" id={editId}>
      <form onSubmit={e=>{e.preventDefault();addLocation()}}>
        <label>Find or add a location<input type="text" aria-label="Find or add a location" placeholder="Location name" autoFocus autoComplete="off" value={query}
          maxLength={120} onChange={e=>{search(e.target.value);setError('')}} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();toggle()}}}/></label>
        {name&&<button type="submit" disabled={!!existing&&currentKeys.has(existing.key)}>{existing?'Assign':'Create and assign'}</button>}
      </form>
      <ul className="location-check-list">{filtered.map(location=>{
        const override=propLocationOverride(doc,prop.key,location.key),fromScript=!!scripted?.has(location.key)
        return <li key={location.key}><label><input type="checkbox" checked={currentKeys.has(location.key)} onChange={e=>setLinked(location.key,e.currentTarget.checked)}/>
          <span>{location.name}{(fromScript||override)&&<small>{override==='remove'?(fromScript?'In script · excluded':'Excluded'):override==='add'?(fromScript?'In script · assigned':'Assigned'):'In script'}</small>}</span>
        </label>{override&&<button type="button" className="ref-quiet" aria-label={'Follow script for '+location.name} onClick={()=>setPropLocation(doc,prop.key,location.key,'script')}>Follow script</button>}</li>
      })}</ul>
      {!filtered.length&&!query.trim()&&<p className="location-empty">Enter a name to create the first location.</p>}
      {error&&<p className="location-empty" role="alert">{error}</p>}
    </div>}
  </>
}

function departmentLists(doc:Y.Doc,asset:VisualAsset,open:(key:string)=>void,mode:InspectorListMode,readOnly:boolean,entry:{category:string;serial:number},edit:(name:string)=>void,completion=false):InspectorList[]{
  const location=asset.category==='Locations',prop=asset.category==='Props'
  const categories=activeDepartments(doc).filter(name=>name!==asset.category&&!(prop&&name==='Locations'))
  const groups=categories.map(name=>{
    const base=relatedAssets(doc,asset.key,name)
    return {name,rows:location||name==='Locations'?base:inspectorRelatedItems(doc,asset.key,name,base)}
  })
  return groups.map(({name,rows})=>{
    const department=departmentName(doc,name),title=name==='Cast'&&department==='Cast'?'Characters':department
    const showEmpty=location&&(name==='Props'||name==='Cast')||prop&&name==='Sets'||asset.category==='Cast'&&name==='Locations'
    const adding=!readOnly&&entry.category===name
    return {id:'dept:'+name,title,hideWhenEmpty:!showEmpty,add:readOnly?undefined:{label:'Add '+noun(name)+' to '+title,run:()=>edit(name)},hiddenByDefault:prop&&name!=='Sets'||asset.category==='Cast'&&name!=='Locations',initialOpen:(prop&&name==='Sets'||asset.category==='Cast'&&name==='Locations')&&rows.length>0,symbol:<DepartmentSymbol doc={doc} category={name} size={15}/>,color:departmentColor(doc,name),shareDrag:(data:DataTransfer)=>writeBoardDrag(data,{key:'@department',department:name},doc),count:rows.length,detail:completion&&<CompletionPercent doc={doc} assetKeys={rows.map(row=>row.key)}/>,label:title+' at '+asset.name,className:'asset-related-section',content:<>
      {adding?<AddItem doc={doc} owner={asset} rows={rows} scene="" category={name} serial={entry.serial}
        known={[...visualInventory(doc).items.values()].filter(a=>a.category===name).map(a=>a.name)} finish={()=>edit('')}/>:
        !readOnly&&!rows.length&&<button type="button" className="ref-quiet" onClick={()=>edit(name)}>+ Add {noun(name)}</button>}
      {rows.length>0&&<>
        <ul className="inspector-link-list" data-mode={mode}>{rows.map(item=><li key={item.key}><InspectorAssetItem tracking doc={doc} asset={item} onOpen={open} mode={mode} readOnly={readOnly}
          {...(location?{onRemove:()=>setPropLocation(doc,item.key,asset.key,'remove'),onDuplicate:(key:string)=>setPropLocation(doc,key,asset.key,'add')}:
            name==='Locations'?{onRemove:()=>setPropLocation(doc,asset.key,item.key,'remove'),onDuplicate:(key:string)=>setPropLocation(doc,asset.key,key,'add')}:
            {relationKey:asset.key,relationScope:name})}/></li>)}</ul></>}</>}
  })
}

function locationArtList(doc:Y.Doc,location:VisualAsset,open:(key:string)=>void,readOnly:boolean):InspectorList[]{
  const props=propLocationIndex(doc).propsByLocation.get(location.key)||[]
  const illustrated=props.map(prop=>({prop,images:imagesFor(doc,prop.key)})).filter(row=>row.images.length)
  if(!illustrated.length)return []
  return [{id:'prop-art',className:'location-prop-art',title:'Prop artwork',label:'Prop artwork at '+location.name,count:illustrated.reduce((total,row)=>total+row.images.length,0),content:
    <div className="location-art-scroll">
      {illustrated.map(({prop,images})=><div className="location-art-group" key={prop.key}>
        <SceneAssetLink className="location-art-owner" doc={doc} asset={prop} onOpen={open} readOnly={readOnly}/>
        <div className="location-art-grid">{images.map(image=>{
          const caption=readImageCaption(doc,image.id)
          return <figure key={image.id}><ImageThumb image={image} label={'Inspect '+prop.name+' · '+image.name}/>
            {caption&&<figcaption style={artTextStyle(doc,image.id)}>{caption}</figcaption>}
          </figure>
        })}</div>
      </div>)}</div>}]
}

function Appearances({requested,doc,asset,scenes,openCenter,readOnly}:{doc:Y.Doc;asset:VisualAsset;scenes:string[];openCenter:AppearanceOpen;readOnly:boolean}){
  const [preview,pick]=useState('')
  useEffect(()=>{if(requested)pick(requested.id)},[requested]);const active=scenes.includes(preview)?preview:''
  return <><div className="asset-appearance-numbers" aria-label="Choose a scene to preview">
    {scenes.map(id=><SceneAppearance key={id} doc={doc} assetKey={asset.key} sceneId={id} purpose="preview" selected={id===active} onOpen={()=>pick(id===active?'':id)} compact/>)}
    {!readOnly&&<SheetLinkPicker label={'Edit appearances for '+asset.name} options={()=>{
      const numbers=sceneNumbers(doc)
      return orderedBlocks(doc).filter(block=>block.get('type')==='Scene Heading').map(block=>{
        const id=block.get('id'),heading=canonicalElementText('Scene Heading',block.get('text').toString())
        return {key:id,name:(numbers.get(id)||'Scene')+' · '+heading,on:asset.scenes.has(id),manual:sheetAppearanceOverride(doc,asset.key,id)}
      })
    }} toggle={(id,present)=>setSheetAppearance(doc,asset.key,id,present)} reset={id=>inheritSheetAppearance(doc,asset.key,id)}/>}</div>
    {active&&<SceneMini key={active} doc={doc} scene={active} asset={asset} openCenter={openCenter}/>}</>
}
export function SceneMini({doc,scene,asset,openCenter,initial="Script"}){
 const cover=sceneCover(doc,scene),art=sceneArt(doc,scene),shots=parent.qStudio.shotsFor(scene)
 const [mode,choose]=useState(initial),[index,setIndex]=useState(0)
 const planned=parent.qStudio.story().shots.filter(s=>s.sceneId===scene)
 const match=planned.find(s=>s.tags?.some(t=>[asset.key,asset.name].includes(typeof t==='string'?t:t.name)))
 const options=['Script',...(planned.length?['Storyboard','Animatic']:[]),...(cover?['Picture']:[]),...(!planned.length&&art.length?['Artwork']:[]),...(shots.length?['SceneFlow']:[])]
 return <div className="dsMini"><nav>{options.map(m=><button key={m} aria-pressed={mode===m} onClick={()=>choose(m)}>{m}</button>)}</nav>
 {mode==='Storyboard'||mode==='Animatic'?<StoryView36 scene={scene} shot={match?.id} mode={mode}/>:mode==='Script'?<><ScenePassagePreview doc={doc} sceneId={scene} assetKey={asset.key}/><button onClick={()=>openCenter(scene,asset.key)}>Open in script ↗</button></>:mode==='Picture'?<img src={cover?.src}/>:mode==='Artwork'&&!art.length?<p>No storyboard for this scene</p>:mode==='Artwork'?art.map(a=><img key={a.id} src={a.src} alt={a.name}/>):<>{!shots.length&&<p>No linked shots</p>}{shots.length>1&&<select aria-label="Shot" value={index} onChange={e=>setIndex(+e.target.value)}>{shots.map((c,i)=><option key={c.id} value={i}>{c.name}</option>)}</select>}{shots.slice(index,index+1).map(c=><div key={c.id}>{c.url&&studioMedia(c.url)&&(/\.(png|jpg|jpeg|webp)$/i.test(c.filename)?<img src={c.url}/>:<video controls preload="metadata" src={c.url+'#t='+c.offset+','+(c.offset+c.length*(c.speed||1))}/>)}<a target="_blank" rel="noopener" href={c.href}>{c.name} ↗</a></div>)}</>}</div>
}
import {ItemJobs} from './ItemJobs'
type DetailProps={side?:'left'|'right';doc:Y.Doc;target:{key:string;scene?:string;locationEdit?:number};readOnly:boolean;close:()=>void;back?:()=>void;jump:AppearanceOpen;openScene:AppearanceOpen;onRetarget?:(key:string,mode?:'replace')=>void}
function variations(doc:Y.Doc,id:string){
  const pairs:[string,string][]=[]
  for(const [key,child] of doc.getMap<string>('propSceneVariants')){
    let pair:unknown
    try{pair=JSON.parse(key)}catch{continue}
    if(Array.isArray(pair)&&pair.length===2&&typeof pair[1]==='string')pairs.push([pair[1],child])
  }
  const related=new Set([id])
  // Scene-specific variants can themselves be split again.
  for(const parent of related)for(const [a,b] of pairs){if(a===parent)related.add(b);if(b===parent)related.add(a)}
  related.delete(id)
  return related
}
export function VisualDetails({doc,target,readOnly,close,back,jump,openScene,onRetarget}:DetailProps){
  const [mode,setMode]=useInspectorListView('departments'),[visibility,setVisibility]=useItemMetadataVisibility(),me=useContext(WriterContext)
  const [fieldOwner,setFieldOwner]=useState('')
  const taskCount=useLinkedTaskCount(doc,target.key)
  const description=useArtworkValue(doc,()=>itemDescription(doc,target.key))
  const {items,byScene}=useArtworkValue(doc,()=>visualInventory(doc)),asset=items.get(target.key),open=useOpenAsset()
  const blocks=orderedBlocks(doc),numbers=sceneNumbers(doc),index=assetsOf(doc)
  const scenes=blocks.filter(b=>b.get('type')==='Scene Heading'&&asset?.scenes.has(b.get('id')))
  const [layout,setLayout]=useBreakdownLayout('asset.'+(asset?.category||'item'))
  const departments=activeDepartments(doc)
  const [picked,pick]=useState(target.scene||'')
  const [entry,setEntry]=useState({category:'',serial:0})
  const [job60,setJob60]=useState(null),[peek60,scene60]=useState(null)
  const [itemRequest,requestItem]=useState<{id:string;serial:number}>()
  useEffect(()=>{
    setJob60(null);scene60(null);requestItem(undefined)
    if(!process.env.KHP_AUTH)return
    function refresh(){
      const request=parent.qStudio.itemRequest
      if(!request||request.key!==target.key)return
      delete parent.qStudio.itemRequest
      requestItem({id:request.action==='Messages'?'discussion':'tasks',serial:request.serial})
      if(request.action==='Make')setJob60({mode:'make'})
    }
    refresh()
    window.addEventListener('khp:item',refresh)
    return()=>window.removeEventListener('khp:item',refresh)
  },[target.key])
  useEffect(()=>pick(target.scene||''),[target.key,target.scene])
  const isScene=asset?.category==='Scene',isProp=asset?.category==='Props'
  const place=isScene?asset.id:scenes.some(b=>b.get('id')===picked)?picked:String(scenes[0]?.get('id')||'')
  const locationName=isScene&&asset?nameRange(asset.name,'Location').name.toUpperCase():''
  const heading=locationName||asset?.name||'Item unavailable'
  const related=asset?.category==='Props'&&JSON.parse(asset.key)[0]==='Props'?inspectorRelatedItems(doc,asset.key,'variants',[...variations(doc,asset.id)].map(id=>items.get(assetKey('Props',id))).filter(a=>!!a)):[]
  const retarget=(key:string)=>onRetarget?onRetarget(key):open(key,place)
  const sceneChoice=(label:string)=><label className="asset-scene-choice">{label}<select aria-label={label} value={place} onChange={e=>pick(e.target.value)}>{scenes.map(b=>{
    const id=b.get('id');return <option key={id} value={id}>{numbers.get(id)||'Sc.'} · {canonicalElementText('Scene Heading',b.get('text').toString())}</option>
  })}</select></label>
  const placement=!isScene&&scenes.length>1?<label>Place beside<select aria-label="Reference board placement" value={doc.getMap<string>('referencePins').get(target.key)||''} onChange={e=>{
    const value=e.target.value;doc.transact(()=>{const pins=doc.getMap<string>('referencePins');if(value)pins.set(target.key,value);else pins.delete(target.key)},imageOrigin)
  }}><option value="">First appearance</option>{scenes.map(b=><option key={b.get('id')} value={b.get('id')}>{numbers.get(b.get('id'))||'Sc.'} · {canonicalElementText('Scene Heading',b.get('text').toString())}</option>)}</select></label>:null
  const lists:InspectorList[]=[]
  if(asset){
    if(!isScene){
      lists.push({id:'details',title:'Details',initialOpen:false,hiddenByDefault:true,add:readOnly?undefined:{label:'Add field',run:()=>setFieldOwner(asset.key)},content:<>


        <ItemCustomFields key={asset.key} doc={doc} owner={asset.key} readOnly={readOnly} adding={fieldOwner===asset.key} close={()=>setFieldOwner('')}/>
        {(asset.category==='Cast'&&departments.includes('Actors')||asset.category==='Actors'&&departments.includes('Cast'))&&<CastPerformer doc={doc} asset={asset} readOnly={readOnly} open={retarget}/>}
      </>})
    }
    if(!isScene)for(const tab of (/^(Locations?|Sets?)$/i.test(asset.category)?['Map']:isProp?['Storage']:[]))lists.push({id:'plan42'+tab,title:tab,content:<Plans42 key={tab+asset.key} doc={doc} asset={asset} items={items} open={retarget} readOnly={readOnly} tab={tab}/>})
    if(!isScene)lists.push({id:'appearances',title:'Appearances',initialOpen:false,controls60:expand=><span className="scenes60">{scenes.length>5?<button onClick={expand}>{scenes.length} scenes</button>:scenes.map(b=>{const id=b.get('id');return <button key={id} onClick={()=>{expand();scene60({id})}}>{numbers.get(id)||'Scene'}</button>})}</span>,className:'ref-appearances',content:
      <Appearances requested={peek60} doc={doc} asset={asset} scenes={scenes.map(b=>b.get('id'))} openCenter={jump} readOnly={readOnly}/>})
    if(isProp&&departments.includes('Locations')){
      const places=propLocationIndex(doc).locationsByProp.get(asset.key)||[]
      lists.push({id:'locations',title:departmentName(doc,'Locations'),count:places.length,detail:visibility.completion&&<CompletionPercent doc={doc} assetKeys={places.map(row=>row.key)}/>,label:'Locations for '+asset.name,
        initialOpen:true,color:departmentColor(doc,'Locations'),symbol:<DepartmentSymbol doc={doc} category="Locations" size={15}/>,
        content:<PropLocations key={asset.key+':'+(target.locationEdit||0)} doc={doc} prop={asset} mode={mode} readOnly={readOnly} startEditing={!!target.locationEdit} onOpen={retarget}/>})
    }
    if(!isScene)lists.push(...departmentLists(doc,asset,retarget,mode,readOnly,entry,name=>setEntry(prev=>({category:name,serial:prev.serial+1})),visibility.completion))
    if(asset.category==='Locations'&&departments.includes('Props'))lists.push(...locationArtList(doc,asset,retarget,readOnly))
    if(isScene){
      const members=(byScene.get(place)||[]).filter(a=>departments.includes(a.category))
      lists.push({id:'production',title:'Production items',count:members.length,content:<ul className="inspector-link-list" data-mode={mode}>
        {members.map(a=><li key={a.key}><InspectorAssetItem tracking doc={doc} asset={a} sceneId={place} onOpen={retarget} mode={mode} readOnly={readOnly}/></li>)}</ul>})
    }
    if(isProp&&JSON.parse(asset.key)[0]==='Props'&&(related.length||(!readOnly&&place)))lists.push({id:'variants',title:'Scene-specific props',hiddenByDefault:true,count:related.length||undefined,className:'ref-variants',content:<div className="asset-variant-controls">
      {related.length>0&&<ul className="inspector-link-list" data-mode={mode}>{related.map(a=><li key={a.key}><InspectorAssetItem tracking doc={doc} asset={a} relationKey={asset.key} relationScope="variants" onOpen={retarget} mode={mode} readOnly={readOnly}/></li>)}</ul>}
      {!readOnly&&place&&<>{scenes.length>1&&sceneChoice('Variation scene')}<button className="ref-quiet" type="button" onClick={()=>{
        const newId=splitSceneProp(doc,place,asset.id,index);if(newId)retarget(assetKey('Props',newId))
      }}>Separate prop for this scene</button></>}</div>})
    if(isScene&&place)lists.push({id:'scene-text',title:'Scene text',className:'asset-preview',content:<>
      <ScenePassagePreview doc={doc} sceneId={place}/><div className="asset-secondary-actions"><button type="button" onClick={()=>openScene(place)}>Open script</button><button type="button" onClick={()=>jump(place)}>Open in center</button></div></>})
    lists.push({id:'tasks',title:'Tasks',controls60:expand=>!readOnly&&<span className="jobs60">{['Make task','Connect','↗'].map((v,i)=><button title={i===2?'Open task planner':v} key={v} onClick={()=>{if(i===2)return parent.qStudio.addRelated(asset.key,asset.name);expand();setJob60({mode:i?'link':'make'})}}>{v}</button>)}</span>,count:taskCount||undefined,content:<>
      <ItemJobs request={job60} department={asset.category} departments={departments} key={asset.key} itemKey={asset.key} name={asset.name} readOnly={readOnly}/>{taskCount>0&&<LinkedItemTasks doc={doc} itemKey={asset.key} readOnly={readOnly}/>}
    </>})
    lists.push({id:'concept',title:'Artwork',initialOpen:new URLSearchParams(parent.location.search).get('item')===asset.key,count:imagesFor(doc,asset.key).length,content:
      <ArtworkGallery embedded doc={doc} owner={asset.key} scene={place} readOnly={readOnly} placement={placement}/>})
    lists.push({id:'bts59',title:'Behind the scenes',content:<Behind59 key={asset.key} asset={asset} write={!readOnly}/>})
    if(!isScene)lists.push({id:'discussion',title:'Discussion',content:<ScopeMessages doc={doc} scope={{kind:'asset',assetKey:asset.key}} me={me} readOnly={readOnly}/>})
  }
  return <section className="dock-asset asset-inspector" aria-label={heading} data-prop-inspector={isProp||undefined}>
    {asset&&<AssetCover key={'cover:'+asset.key} doc={doc} asset={asset} readOnly={readOnly}/>}
    <header><div>{isScene&&<small className="asset-department-label">Scene {numbers.get(place)}</small>}<div className="inspector-item-title">{asset&&!isScene&&<ItemSymbolButton doc={doc} assetKey={asset.key} category={asset.category} label={heading} readOnly={readOnly} size={19}/>}<h2>{asset?<AssetName doc={doc} assetKey={isScene?namedKey('Locations',locationName):asset.key} name={heading} readOnly={readOnly} onRename={key=>{if(!isScene){if(onRetarget)onRetarget(key,'replace');else open(key,place)}}}/>:heading}</h2>{asset&&!isScene&&<Level59 doc={doc} asset={asset} readOnly={readOnly}/>}</div></div><InspectorReturn back={back} close={close} closeLabel="Close asset details" className="ref-icon"/></header>
    {asset&&!isScene&&<div className="description71"><ItemDescription key={'description:'+asset.key} doc={doc} owner={asset.key} value={description} readOnly={readOnly}/><details><summary style={{cursor:'pointer',color:'#54736a',fontSize:12}}>{asset.category}</summary><ItemDepartment doc={doc} asset={asset} readOnly={readOnly}/></details></div>}
    {asset&&<div className="ref-dialog-body">
      <InspectorLists key={'lists:'+asset.key} scope={'asset.'+asset.category} lists={lists} rememberExpanded layout={layout}
        request={itemRequest||(target.locationEdit?{id:'locations',serial:target.locationEdit}:undefined)}
        actions={<><BreakdownLayoutControl label="Inspector layout" value={layout} onChange={setLayout}/><InspectorListViewControl mode={mode} onChange={setMode}/><ItemMetadataToggle value={visibility} onChange={setVisibility}/></>}/>
    </div>}
  </section>
}

function Behind59({asset,write}){
 const host=useRef(null)
 useEffect(()=>{if(host.current){
   const release=parent.qStudio.bts59(asset.key,asset.name,host.current,write)
   if(process.env.KHP_AUTH)return release
 }},[asset.key,write])
 return <div ref={host}/>
}

function Level59({doc,asset,readOnly}){
 const map=doc.getMap('levels59'),level=useArtworkValue(doc,()=>map.get(asset.key))??parent.qStudio.related(asset.key).find(t=>t.level)?.level??''
 return <select aria-label="Production level" disabled={readOnly} className="lvl62" data-level={level} value={level} onChange={e=>map.set(asset.key,e.target.value)}><option value="">L</option>{[1,2,3,4].map(n=><option key={n} value={n}>L{n}</option>)}</select>
}

function Sections59({doc,owner,readOnly,scene}){
 const map=doc.getMap('artSections59'),groups=useArtworkValue(doc,()=>map.get(owner))||['Reference','Rough concept','Final'].map(name=>({name,files:[]}))
 const [error,warn]=useState(''),[picture,open]=useState(null)
 async function add(group,files){
  try{
   for(const file of files){
    warn('Uploading '+file.name)
    const entry={src:process.env.KHP_AUTH?await parent.qStudio.uploadSection(file):await parent.qStudio.upload(file),id:crypto.randomUUID(),video:file.type.startsWith('video'),name:file.name,at:Date.now()}
    map.set(owner,(map.get(owner)||groups).map(g=>g.name===group.name?{...g,files:[...g.files,entry]}:g))
   }
   warn('')
  }catch(e){warn(e.message)}
 }
 return <details className="sections59"><summary>Artwork sections {groups.some(g=>g.files.length>0)&&<span style={{color:"#b94649"}}>✓</span>}</summary>{groups.map(g=><details key={g.name}><summary>{g.name} · {g.files.length} {g.files.length>0&&<span style={{color:"#ba4347"}}>✓</span>}</summary>
 {g.name==='Reference'&&<ItemDocumentReferences doc={doc} owner={owner} readOnly={readOnly}/>}
 {!readOnly&&<label>＋ Photo or video<input hidden multiple type="file" accept="image/*,video/*" onChange={e=>{add(g,[...e.target.files]);e.target.value=''}}/></label>}
 {g.files.map(f=>f.video?<video key={f.id} controls preload="metadata" src={f.src}/>:<button key={f.id} onClick={()=>open(f)} title="View and break down"><img loading="lazy" src={f.src} alt={f.name}/></button>)}</details>)}
 {!readOnly&&<input placeholder="New section · Enter" onKeyDown={e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();const name=e.currentTarget.value.trim();if(name&&!groups.some(g=>g.name===name)){map.set(owner,[...groups,{name,files:[]}]);e.currentTarget.value=''}}}}/>}
 {error}{picture&&<Picture59 doc={doc} owner={owner} scene={scene} image={picture} readOnly={readOnly} close={()=>open(null)}/>}</details>
}
