'use client'
import {documentClipDragType,readBoardDrag} from './projectBoardDrag'
import {documentBoardKey,linkClip} from './documentReferenceClips'
import {FramedPhoto} from './PhotoPresentation'
import {useEffect,useId,useRef,useState,type Ref,type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import type * as Y from 'yjs'
import {AssetName} from './AssetName'
import {useOpenAsset} from './VisualDetails'
import {inheritedAssetStage,assetStage,cellValue} from './sheetData'
import {displayAssetName,presentationName} from './assetNames'
import {screenplayLayout} from './sceneLayout'
import {imagesFor,type VisualAsset} from './visualAssets'
import {itemDescription} from './itemDescription'
import {departmentName} from './departments'
import {writeBoardDrag} from './projectBoardDrag'
import './assetLink.css'

type Props={renameRef?:Ref<()=>void>;doc:Y.Doc;asset:VisualAsset;sceneId?:string;children?:ReactNode;displayLabel?:string;className?:string;onOpen?:(key:string,sceneId?:string)=>void;editable?:boolean;onRename?:(key:string)=>void}
type Anchor={left:number;top:number;bottom:number}
function Preview({doc,asset,id,anchor}:{doc:Y.Doc;asset:VisualAsset;id:string;anchor:Anchor}){
  const image=imagesFor(doc,asset.key)[0],stage=assetStage(doc,asset.key)||inheritedAssetStage(doc,asset.key,image?.stage),person=cellValue(doc,asset.key,'Assigned to')
  const description=itemDescription(doc,asset.key)
  const scenes=screenplayLayout(doc).scenes.filter(scene=>asset.scenes.has(scene.id))
  const nums=scenes.map(scene=>scene.number).filter(Boolean)
  const width=Math.min(280,window.innerWidth-16),left=Math.max(8,Math.min(anchor.left,window.innerWidth-8-width))
  const above=window.innerHeight-anchor.bottom<230&&anchor.top>window.innerHeight-anchor.bottom
  return createPortal(<aside className="asset-link-preview" role="tooltip" id={id}
    style={{width,left,top:above?anchor.top-7:anchor.bottom+7,transform:above?'translateY(-100%)':undefined}}>
    {image&&<FramedPhoto doc={doc} image={image} alt=""/>}
    <div><small>{departmentName(doc,asset.category)}{stage?' · '+stage:''}</small><strong>{asset.category==='Scene'?displayAssetName(asset.category,asset.name):presentationName(asset.name)}</strong>
    {description&&<span className="asset-preview-description">{description}</span>}
    {scenes.length>0&&<span>{nums.length===scenes.length?(scenes.length===1?'Scene ':'Scenes ')+nums.slice(0,8).join(', ')+(nums.length>8?' +'+(nums.length-8):''):scenes.length+(scenes.length===1?' scene':' scenes')}</span>}
    {person&&<span>Assigned to {presentationName(person)}</span>}</div>
  </aside>,document.body)
}

/** A production item's name links to its detail pane. Previewing never changes the current selection. */
export function AssetLink({doc,asset,sceneId,children,displayLabel,className='',onOpen,editable=false,onRename,renameRef}:Props){
  const label=displayLabel??(asset.category==='Scene'?displayAssetName(asset.category,asset.name):presentationName(asset.name))
  const open=useOpenAsset(),host=useRef<HTMLSpanElement>(null),id=useId()
  const [anchor,setAnchor]=useState<Anchor|null>(null),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
  function hide(){clearTimeout(timer.current);setAnchor(null)}
  function schedule(){
    clearTimeout(timer.current)
    timer.current=setTimeout(()=>{
      if(!host.current||host.current.querySelector('input'))return
      const r=host.current.getBoundingClientRect()
      setAnchor({left:r.left,top:r.top,bottom:r.bottom})
    },240)
  }
  function activate(){hide();(onOpen||open)(asset.key,sceneId)}
  useEffect(()=>()=>clearTimeout(timer.current),[])
  useEffect(()=>{
    if(!anchor)return
    window.addEventListener('scroll',hide,true);window.addEventListener('resize',hide)
    return()=>{window.removeEventListener('scroll',hide,true);window.removeEventListener('resize',hide)}
  },[anchor])
  return <span ref={host} data-art-item={asset.key} data-art-doc={doc.guid} className={'asset-link-wrap '+className} onDragOver={e=>{if(e.dataTransfer.types.includes(documentClipDragType))e.preventDefault()}} onDrop={e=>{if(!e.dataTransfer.types.includes(documentClipDragType))return;const ref=readBoardDrag(e.dataTransfer,doc);if(ref?.key===documentBoardKey&&ref.imageId&&linkClip(doc,ref.imageId,asset.key)){e.preventDefault();e.stopPropagation()}}} draggable onDragStart={e=>{if((e.target as Element).closest('input')||host.current?.querySelector('input')){e.preventDefault();return}hide();e.stopPropagation();writeBoardDrag(e.dataTransfer,{key:asset.key,sceneId},doc)}} onMouseEnter={schedule} onMouseLeave={hide} onFocus={schedule} onBlur={hide}
    onPointerDown={hide} onKeyDown={e=>{if(e.key==='Escape')hide()}}>
    {editable?<AssetName renameRef={renameRef} doc={doc} assetKey={asset.key} name={asset.name} displayLabel={label} className="asset-link-label" onOpen={activate} onRename={onRename}/>:
      <button type="button" className="asset-link-label" aria-describedby={anchor?id:undefined} onClick={e=>{e.stopPropagation();activate()}}>
        {children??label}</button>}
    {anchor&&<Preview doc={doc} asset={asset} id={id} anchor={anchor}/>}
  </span>
}
