'use client'
import {useLayoutEffect,useState,type CSSProperties,type DragEvent} from 'react'
import type * as Y from 'yjs'
import {ArrowUpRight,ChevronDown,Columns3,FolderOpen,Images,LayoutGrid,List,GalleryHorizontalEnd} from 'lucide-react'
import {departmentColor} from './departmentColors'
import {departmentName} from './departments'
import {DepartmentSymbol} from './TagDepartmentSymbol'
import {sceneColor} from './writing'
import {sceneDisplayName} from './sceneNames'
import {sceneCardHeading,pageLength} from './scenePresentation'
import type {SceneSpan} from './sceneLayout'
import {SummaryColumnSource} from './ProjectProduction'
import {sceneSynopsis} from './sceneSynopsis'
import {sceneCover,sceneArt} from './sceneCover'
import {assetCover,imagesFor,sceneKey,visualInventory,type ImageRef,type VisualAsset} from './visualAssets'
import {displayAssetName,presentationName} from './assetNames'
import {itemDescription} from './itemDescription'
import {useOpenAsset} from './VisualDetails'
import {FramedPhoto} from './PhotoPresentation'
import {writeBoardDrag,type BoardLink} from './projectBoardDrag'
import './liveMoodBoard.css'

export const moodBoardModes=['Scenes','Departments','Beat Board','Freeform'] as const
export type MoodBoardMode=typeof moodBoardModes[number]
export type LiveItemsView='cards'|'list'
type View=LiveItemsView
export type SceneBoardDepth='scenes'|'frames'|'expanded'
type Depth=SceneBoardDepth
export type BoardNavigation={inspectScene?:(id:string)=>void;openScript?:(id:string)=>void}
export function LiveSceneFace({doc,scene,number,onInspect,showCover=true}:{doc:Y.Doc;scene:SceneSpan;number:string;onInspect:()=>void;showCover?:boolean}){
  const title=sceneCardHeading(scene.heading),cover=showCover?sceneCover(doc,scene.id):undefined
  const color=sceneColor(doc,scene.id),summary=sceneSynopsis(doc,scene).text
  return <div className="live-scene-face" style={color?{'--live-scene':color} as CSSProperties:undefined} data-colored={!!color||undefined}>
    {cover&&<FramedPhoto doc={doc} className="live-scene-cover" image={cover} fit="cover" alt={cover.name} loading="lazy" draggable={false}/>}
    <button type="button" className="live-scene-title" aria-label={'Inspect scene '+number+' · '+title.title} onClick={onInspect}>
      <span className="live-scene-number">{number}</span><strong>{sceneDisplayName(doc,scene.id)||title.title}</strong><ArrowUpRight size={13}/></button>
    <div className="live-scene-meta">{title.time&&<span>{title.time}</span>}<span>{pageLength(scene.length)}</span></div>
    {summary&&<p>{summary}</p>}
  </div>
}
function dragLink(e:DragEvent,doc:Y.Doc,link:BoardLink){
  e.stopPropagation();writeBoardDrag(e.dataTransfer,link,doc)
}
export type BoardOpenImage=(ref:ImageRef,sceneId?:string)=>void
function Gallery({doc,images,scene,open}:{doc:Y.Doc;images:ImageRef[];scene?:string;open:BoardOpenImage}){
  return <div className="live-gallery">{images.map(ref=><button key={ref.id} type="button" draggable onDragStart={e=>dragLink(e,doc,{key:ref.owner,imageId:ref.id,sceneId:scene})}
    aria-label={'Open artwork '+(ref.title||ref.name)} title={ref.title||ref.name} onClick={()=>open(ref,scene)}><FramedPhoto doc={doc} image={ref} alt="" fit="contain" loading="lazy" draggable={false}/></button>)}</div>
}
function AssetCard({doc,asset,scene,view,openImage}:{doc:Y.Doc;asset:VisualAsset;scene?:string;view:View;openImage:BoardOpenImage}){
  const open=useOpenAsset(),[gallery,showGallery]=useState(false),image=assetCover(doc,asset.key),all=imagesFor(doc,asset.key)
  const name=presentationName(displayAssetName(asset.category,asset.name)),description=itemDescription(doc,asset.key)
  return <article className={'live-item '+view} draggable onPointerDown={e=>e.stopPropagation()} onDragStart={e=>dragLink(e,doc,{key:asset.key,sceneId:scene})}>
    <button type="button" className="live-item-identity" onClick={()=>open(asset.key,scene)} aria-label={'Open '+name} title={description||name}>
      {image?<FramedPhoto doc={doc} image={image} fit="contain" className="live-item-cover" alt="" draggable={false} loading="lazy"/>:null}
      <span>{name}</span></button>
    {view==='cards'&&description&&<p>{description}</p>}
    {all.length>1&&<button type="button" className="live-image-count" aria-label={'Artwork for '+name} aria-expanded={gallery} onClick={()=>showGallery(!gallery)}><Images size={12}/></button>}
    {gallery&&<Gallery doc={doc} scene={scene} images={all} open={openImage}/>}
  </article>
}
function DepartmentFrame({doc,category,assets,scene,view,openImage,initiallyOpen,reset=0,openFolder}:{doc:Y.Doc;category:string;assets:VisualAsset[];scene?:string;view:View;openImage:BoardOpenImage;initiallyOpen:boolean;reset?:number;openFolder:(category:string,scene?:string)=>void}){
  const [expanded,toggle]=useState(initiallyOpen),name=departmentName(doc,category),color=departmentColor(doc,category)
  useLayoutEffect(()=>{toggle(initiallyOpen)},[initiallyOpen,reset])
  const ordered=[...assets].sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}))
  const previews=expanded?[]:ordered.flatMap(a=>{const cover=assetCover(doc,a.key);return cover?[cover]:[]}).slice(0,3)
  return <section className="live-department" data-department={category} style={{'--live-color':color} as CSSProperties}>
    <button type="button" className="live-frame-head" aria-expanded={expanded} aria-label={name+' frame'} draggable
      onDragStart={e=>dragLink(e,doc,{key:'@department',department:category,sceneId:scene})} onClick={()=>toggle(!expanded)}>
      <DepartmentSymbol doc={doc} category={category} size={16}/><strong>{name}</strong>
      {previews.length>0&&<span className="live-frame-previews">{previews.map((image,i)=><FramedPhoto key={i} doc={doc} image={image} alt="" fit="cover" loading="lazy" draggable={false}/>)}</span>}
      <ChevronDown className="live-chevron" size={14}/></button>
    <button type="button" className="live-open-folder" aria-label={'Open '+name+' board'} title={'Open '+name+' board'} onClick={()=>openFolder(category,scene)}><FolderOpen size={14}/></button>
    {expanded&&<div className={'live-items '+view}>{ordered.map(asset=><AssetCard key={asset.key} doc={doc} asset={asset} scene={scene} view={view} openImage={openImage}/>)}
      {!ordered.length&&<p className="live-empty">No items</p>}</div>}
  </section>
}
export function OverviewScene({doc,scene,number,categories,view,inspect,openImage,wide=false,depth='frames',reset=0,openFolder,openSceneFolder}:{doc:Y.Doc;scene:SceneSpan;number:string;categories:string[];view:View;inspect:()=>void;openImage:BoardOpenImage;wide?:boolean;depth?:Depth;reset?:number;openFolder:(category:string,scene?:string)=>void;openSceneFolder:()=>void}){
  const [art,showArt]=useState(false),[departments,showDepartments]=useState(true)
  useLayoutEffect(()=>{showDepartments(depth!=='scenes');showArt(false)},[depth,reset])
  const owner=sceneKey(scene.id),members=visualInventory(doc).byScene.get(scene.id)||[],gallery=sceneArt(doc,scene.id)
  const groups=categories.map(category=>({category,assets:members.filter(a=>a.category===category)})).filter(g=>g.assets.length)
  return <section className={'live-scene-frame'+(wide?' as-sidebar':'')} data-live-scene={scene.id}>
    <LiveSceneFace doc={doc} scene={scene} number={number} onInspect={inspect} showCover={false}/>
    <button type="button" className="live-open-scene" draggable onDragStart={e=>dragLink(e,doc,{key:owner,sceneId:scene.id})} title="Open scene board" aria-label={'Open scene '+number+' board'} onClick={openSceneFolder}><FolderOpen size={14}/></button>
    {depth!=='scenes'&&(!!groups.length||!!gallery.length)&&<div className="live-scene-controls">
      {!!groups.length&&<button type="button" aria-expanded={departments} aria-label={'Departments in scene '+number} onClick={()=>showDepartments(!departments)}><Columns3 size={13}/>Departments<ChevronDown size={12}/></button>}
      {!!gallery.length&&<button type="button" aria-expanded={art} aria-label={'Artwork in scene '+number} onClick={()=>showArt(!art)}><Images size={13}/>{gallery.length}</button>}</div>}
    {depth!=='scenes'&&art&&<Gallery doc={doc} scene={scene.id} images={gallery} open={openImage}/>}
    {depth!=='scenes'&&departments&&!!groups.length&&<div className="live-scene-departments">{groups.map(g=><DepartmentFrame key={g.category} doc={doc} {...g} scene={scene.id} view={view} openImage={openImage} openFolder={openFolder} initiallyOpen={wide||depth==='expanded'} reset={reset}/>)}</div>}
  </section>
}

export function OverviewTools({mode,depth,changeDepth,view,changeView,arrange,readOnly}:{mode:MoodBoardMode;depth:Depth;changeDepth:(v:Depth)=>void;view:View;changeView:(v:View)=>void;arrange:(v:'grid'|'row')=>void;readOnly:boolean}){
  return <div className="live-options" aria-label={mode+' board tools'}>
    {!readOnly&&<div className="live-view-choice" role="group" aria-label="Arrange cards">
      <button type="button" aria-label="Arrange in grid" title="Arrange in grid" onClick={()=>arrange('grid')}><LayoutGrid size={14}/>Grid</button>
      <button type="button" aria-label="Arrange in row" title="Arrange in row" onClick={()=>arrange('row')}><GalleryHorizontalEnd size={14}/>Row</button>
    </div>}
    {mode==='Scenes'&&<><div className="live-depth" role="group" aria-label="Scene detail">{([{depth:'scenes',label:'Scenes only',action:'Collapse departments'},{depth:'frames',label:'Frames',action:'Show department frames'},{depth:'expanded',label:'Expand departments',action:'Expand departments'}] as const).map(o=><button type="button" key={o.depth} title={o.action} aria-label={o.action} aria-pressed={depth===o.depth} onClick={()=>changeDepth(o.depth)}>{o.label}</button>)}</div>
      {depth!=='scenes'&&<div className="live-view-choice" role="group" aria-label="Item layout">{(['cards','list'] as const).map(v=><button type="button" key={v} aria-label={'Show items as '+v} title={v==='cards'?'Item cards':'Item list'} aria-pressed={v===view} onClick={()=>changeView(v)}>{v==='cards'?<LayoutGrid size={14}/>:<List size={14}/>}</button>)}</div>}</>}
  </div>
}
