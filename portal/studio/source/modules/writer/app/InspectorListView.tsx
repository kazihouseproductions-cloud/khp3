'use client'
import {useCallback,useEffect,useRef,useSyncExternalStore,type Ref,type ReactNode} from 'react'
import type * as Y from 'yjs'
import {LayoutGrid,LayoutList,List} from 'lucide-react'
import {AssetLink} from './AssetLink'
import {ItemRowMenu} from './ItemRowMenu'
import {duplicateProductionItem,changeInspectorRelation} from './productionItemActions'
import {setSheetAppearance} from './sheetAppearance'
import {editorOrigin} from './model'
import {ProductionItemMetadata,useItemMetadataVisibility,hasItemMetadata} from './ProductionItemTracking'
import {useOpenAsset} from './VisualDetails'
import {PictureFitControl} from './PictureFitControl'
import {ImageThumb} from './ImageViewer'
import {imagesFor,type VisualAsset} from './visualAssets'
import {writeBoardDrag} from './projectBoardDrag'
import './inspectorListView.css'

export type InspectorListMode='names'|'both'|'pictures'
const options=[
  {mode:'names',label:'Names',Icon:List},
  {mode:'both',label:'Names and pictures',Icon:LayoutList},
  {mode:'pictures',label:'Pictures',Icon:LayoutGrid},
] as const
const changed='cutroom-inspector-list-view'
// Keep the preference for this session even if a browser disallows storage.
const unsaved=new Map<string,InspectorListMode>()

export function useInspectorListView(scope:string,initial:InspectorListMode='names'){
  const key='cutroom.inspector.listView.'+scope
  const read=useCallback(()=>{
    const fallback=unsaved.get(key)
    if(fallback)return fallback
    try{const saved=localStorage.getItem(key);return options.find(option=>option.mode===saved)?.mode||initial}
    catch{return initial}
  },[key,initial])
  const subscribe=useCallback((refresh:()=>void)=>{
    const local=(event:Event)=>{if((event as CustomEvent).detail===key)refresh()}
    const stored=(event:StorageEvent)=>{if(!event.key||event.key===key){unsaved.delete(key);refresh()}}
    window.addEventListener(changed,local);window.addEventListener('storage',stored)
    return ()=>{window.removeEventListener(changed,local);window.removeEventListener('storage',stored)}
  },[key])
  const mode=useSyncExternalStore(subscribe,read,()=>initial)
  const change=useCallback((next:InspectorListMode)=>{
    try{localStorage.setItem(key,next);unsaved.delete(key)}catch{unsaved.set(key,next)}
    window.dispatchEvent(new CustomEvent(changed,{detail:key}))
  },[key])
  return [mode,change] as const
}

export function InspectorListViewControl({mode,onChange,label='List view'}:{mode:InspectorListMode;onChange:(mode:InspectorListMode)=>void;label?:string}){
  return <div className="inspector-list-view" role="group" aria-label={label}>
    {options.map(({mode:option,label:name,Icon})=><button key={option} type="button" title={name} aria-label={name} aria-pressed={option===mode} onClick={()=>onChange(option)}><Icon size={15} aria-hidden/></button>)}
    {mode!=='names'&&<PictureFitControl compact/>}
  </div>
}

type LinkProps={renameRef?:Ref<()=>void>;doc:Y.Doc;asset:VisualAsset;scene?:string;readOnly:boolean;onOpen?:(key:string,scene?:string)=>void;displayLabel?:string;className?:string}
export function SceneAssetLink({doc,asset,scene,readOnly,onOpen,displayLabel,className='',renameRef}:LinkProps){
  const open=useOpenAsset(),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),keyboard=useRef(false)
  function cancel(){clearTimeout(timer.current)}
  useEffect(()=>cancel,[doc,asset.key,scene])
  return <span className={className} onDoubleClickCapture={cancel} onDragStartCapture={cancel} onPointerDownCapture={()=>{keyboard.current=false}}
    onKeyDownCapture={()=>{keyboard.current=true}}>
    <AssetLink renameRef={renameRef} doc={doc} asset={asset} displayLabel={displayLabel} sceneId={scene} editable={!readOnly} onOpen={()=>{
      cancel()
      const activate=()=>{(onOpen||open)(asset.key,scene)}
      if(readOnly||keyboard.current)activate()
      else timer.current=setTimeout(activate,330)
    }}/>
  </span>
}

type ItemProps={tracking?:boolean|'menu';relationKey?:string;relationScope?:string;onRemove?:()=>void;onDuplicate?:(key:string)=>void;doc:Y.Doc;asset:VisualAsset;mode:InspectorListMode;name?:ReactNode;sceneId?:string;onOpen?:(key:string,scene?:string)=>void;readOnly?:boolean}
export function InspectorAssetItem({doc,asset,mode,name,sceneId,onOpen,readOnly=true,tracking=false,relationKey,relationScope=asset.category,onRemove,onDuplicate}:ItemProps){
  const rename=useRef<()=>void>(null)
  const [visible]=useItemMetadataVisibility()
  const picture=mode==='names'?undefined:imagesFor(doc,asset.key)[0]
  const item=<span className="inspector-asset-item" data-mode={mode} data-illustrated={!!picture}>
    {picture&&<span className="inspector-asset-picture" draggable onDragStart={e=>{
      e.stopPropagation();writeBoardDrag(e.dataTransfer,{key:asset.key,imageId:picture.id},doc)
    }}><ImageThumb image={picture} label={'Inspect '+asset.name+' image'} hoverTitle={asset.name}/></span>}
    <span className="inspector-asset-name">{name??<SceneAssetLink renameRef={rename} doc={doc} asset={asset} scene={sceneId} onOpen={onOpen} readOnly={readOnly}/>}</span>
    {!tracking&&!readOnly&&<button type="button" className="qMake" onClick={e=>{e.stopPropagation();parent.qStudio.jumpItem(asset.key,'Make')}} title="Make task" aria-label="Make task"><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="1" y="4" width="10" height="11" rx="2"/><path d="m3 9 2 2 5-6M13 6h6m-6 4h6m-6 4h6"/></svg></button>}
  </span>
  if(!tracking)return item
  const canRemove=Boolean(onRemove||sceneId||relationKey)
  function remove(){
    if(onRemove)onRemove()
    else if(sceneId)setSheetAppearance(doc,asset.key,sceneId,false)
    else if(relationKey)changeInspectorRelation(doc,relationKey,relationScope,asset.key,false)
  }
  function duplicate(){
    doc.transact(()=>{
      const copy=duplicateProductionItem(doc,asset,sceneId?[sceneId]:relationKey||onDuplicate?[]:asset.scenes)
      if(!copy)return
      if(onDuplicate)onDuplicate(copy)
      else if(relationKey)changeInspectorRelation(doc,relationKey,relationScope,copy,true)
    },editorOrigin)
  }
  return <span className="production-tracked-row inspector-item-line" data-tracking-fields={tracking===true&&hasItemMetadata(visible)||undefined}>{item}
    {tracking===true&&<select className="lvl62" data-level={doc.getMap('levels59').get(asset.key)||''} aria-label={'Level for '+asset.name} disabled={readOnly} value={doc.getMap('levels59').get(asset.key)||''} onChange={e=>doc.getMap('levels59').set(asset.key,e.target.value)}><option value="">L</option>{[1,2,3,4].map(n=><option key={n} value={n}>L{n}</option>)}</select>}
    {tracking===true&&<ProductionItemMetadata doc={doc} assetKey={asset.key} visible={visible} readOnly={readOnly}/>}
    {!readOnly&&<button type="button" className="qMake" onClick={e=>{e.stopPropagation();parent.qStudio.jumpItem(asset.key,'Make')}} title="Make task" aria-label="Make task"><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="1" y="4" width="10" height="11" rx="2"/><path d="m3 9 2 2 5-6M13 6h6m-6 4h6m-6 4h6"/></svg></button>}
    {!readOnly&&canRemove&&<ItemRowMenu label={asset.name} rename={()=>rename.current?.()} duplicate={duplicate}
      remove={remove} removeLabel={sceneId?'Remove from this scene':'Remove from this list'}/>}
  </span>
}
