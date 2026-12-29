'use client'
import {useDraftDismiss} from './useDraftDismiss'
import {Fragment,createContext,useContext,useEffect,useLayoutEffect,useRef,useState,type CSSProperties,type FormEvent,type KeyboardEvent,type ReactNode} from 'react'
import type * as Y from 'yjs'
import {Bold,AlignLeft,AlignCenter,AlignRight,AlignVerticalJustifyStart,AlignVerticalJustifyCenter,AlignVerticalJustifyEnd,ArrowDownUp,ChevronDown,ImagePlus,Search,Trash2,X} from 'lucide-react'
import {attachFiles,imageAccept,useOpenAsset} from './VisualDetails'
import {imagesFor,readImageCaption,removeImage,sceneKey,storeImage,visualInventory,type ImageRef,type VisualAsset} from './visualAssets'
import {SheetLinkPicker,SheetEditableText} from './SheetCellEdit'
import {addSheetNames,assignNewSceneAppearance,inheritSheetAppearance,sheetAppearanceOverride,writeHeadingField,setSheetAppearance} from './sheetAppearance'
import {activeDepartments,departmentName as departmentLabel} from './departments'
import {writableDiscussion} from './threadActors'
import {itemDescription,setItemDescription} from './itemDescription'
import {sceneSynopsis,writeSceneSynopsis} from './sceneSynopsis'
import {SummaryColumnSource} from './ProjectProduction'
import {SceneSummary} from './SceneSummary'
import {cellAlignment,cellFormat,columnAlignment,formatSelection,insertSheetRows,rangeBetween,saveSheetOrder,sheetRowOrder,type FormatProperty,type GridPoint,type HorizontalAlign,type GridSelection} from './sheetGridFormat'
import {writeBoardDrag} from './projectBoardDrag'
import {SheetChoice} from './SheetChoice'
import {ItemMetadataToggle,CompletionPercent,StageFilter,useItemMetadataVisibility} from './ProductionItemTracking'
import {optionColor} from './choiceNames'
import {PictureFitControl} from './PictureFitControl'
import {SheetPictureStack} from './SheetPictureStack'
import {SheetDraftRow,type PendingRow} from './SheetDraftRow'
import {SceneBreakdownView} from './SceneBreakdownView'
import {AssetLink} from './AssetLink'
import {ItemRowMenu} from './ItemRowMenu'
import {duplicateProductionItem} from './productionItemActions'
import {ArtCaption,ArtTitle} from './ArtCaption'
import {ItemSymbolButton} from './ItemSymbolButton'
import {displayAssetName,presentationName} from './assetNames'
import {ImageThumb} from './ImageViewer'
import {ImageAssignment} from './ImageAssignment'
import {canonicalElementText,departmentRemoved,parseSceneHeading} from './catalog'
import {screenplayLayout} from './sceneLayout'
import {sceneArt,sceneCover} from './sceneCover'
import {addScene,editorOrigin,orderedBlocks} from './model'
import {createProductionLocation,propLocationIndex,setPropLocation,itemLocationOverride} from './propLocations'
import {LocationBoard} from './LocationBoard'
import {BoardTeam} from './BoardTeam'
import {DepartmentBoard} from './DepartmentBoard'
import {SceneAppearance} from './SceneAppearance'
import {addSheetChoice,addSheetItem,sheetChoices,assignmentColumns,assetStage,inheritedAssetStage,castDialogueLines,cellValue,createColumn,fixedColumns,relatedAssets,setAssetStage,setCell,sheetColumns,matchesStageFilter,type SheetColumn} from './sheetData'
import './productionSheet.css'

export type SheetWindow={scene:string;choose:(id:string)=>void;preview:(id:string,assetKey?:string)=>void}
export const SheetScope=createContext<SheetWindow|null>(null)
type Alignment=HorizontalAlign
type ImageSize='fit'|'small'|'medium'|'large'
type Settings={fitAll:boolean;fixedRowHeight:boolean;relationVisibility:Record<string,boolean>;imageCount:'primary'|'all';align:Record<string,Alignment>;imageSize:ImageSize;order:string[];hidden:string[];widths:Record<string,number>;heights:Record<string,number>;height:number}
const sheetExclusion=(key:string,tab:string)=>JSON.stringify([key,JSON.stringify(['sheet-hidden',tab])])
function SheetItemName({doc,asset,sceneId,readOnly,open,rename,duplicate,remove}:{doc:Y.Doc;asset:VisualAsset;sceneId?:string;readOnly:boolean;open:(key:string)=>void;rename:(next:string)=>void;duplicate:()=>void;remove:()=>void}){
  const edit=useRef<()=>void>(null),name=presentationName(asset.name)
  return <span className="sheet-item-identity">
    <ItemSymbolButton doc={doc} assetKey={asset.key} category={asset.category} label={name} readOnly={readOnly} size={15}/>
    <AssetLink className="grid-item" doc={doc} asset={asset} sceneId={sceneId} editable={!readOnly} renameRef={edit} onOpen={open} onRename={rename}/>
    {!readOnly&&<ItemRowMenu label={name} rename={()=>edit.current?.()} duplicate={duplicate} remove={remove} removeLabel={sceneId?'Remove from this scene':'Remove from this sheet'}/>}
  </span>
}
const summaryColumn='@scene/synopsis'
const defaults:Settings={fitAll:false,fixedRowHeight:false,relationVisibility:{},imageCount:'primary',align:{},imageSize:'fit',order:fixedColumns,hidden:['Scene headings','Time of day','Uses'],widths:{},heights:{},height:36}
const bounded=(v:number,min:number,max:number)=>Math.round(Math.max(min, Math.min(max,v)))
function getSettings(key:string):Settings{
  try{
    const v=JSON.parse(localStorage.getItem(key)||'null')
    if(v&&Array.isArray(v.order)&&Array.isArray(v.hidden)){
      const legacyHidden=defaults.hidden.filter(id=>!v.order.includes(id))
      const order=[...v.order]
      const missing=['Locations','Props'].filter(id=>!order.includes(id))
      order.splice(Math.max(0,order.indexOf('Item')+1),0,...missing)
      return {...defaults,...v,fixedRowHeight:v.fixedRowHeight??(v.height!==undefined&&v.height!==36),order,hidden:[...new Set<string>([...v.hidden,...legacyHidden])]}
    }
  }catch{}
  return defaults
}
function SheetMeasure({label,value,min,max,change}:{label:string;value:number;min:number;max:number;change:(n:number)=>void}){
  const [draft,setDraft]=useState<string|null>(null)
  return <input type="number" aria-label={label} min={min} max={max} value={draft??value}
    onFocus={()=>setDraft(String(value))} onChange={e=>{
      const raw=e.target.value,n=Number(raw);setDraft(raw)
      if(raw&&Number.isFinite(n)&&n>=min&&n<=max)change(n)
    }} onBlur={()=>{if(draft&&Number.isFinite(Number(draft)))change(bounded(Number(draft),min,max));setDraft(null)}}
    onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/>
}
function SheetImage({doc,image,owner,sceneId,readOnly,onMeasure,gallery=false}:{doc:Y.Doc;sceneId?:string;image:ImageRef;owner:string;readOnly:boolean;onMeasure?:(id:string,aspect:number)=>void;gallery?:boolean}){
  return <span className="sheet-artwork-item" data-gallery={gallery||undefined} draggable onDragStart={e=>{e.stopPropagation();writeBoardDrag(e.dataTransfer,{key:image.owner,imageId:image.id,sceneId},doc)}} onLoadCapture={e=>{
    const img=e.target
    if(onMeasure&&img instanceof HTMLImageElement&&img.naturalWidth&&img.naturalHeight)onMeasure(image.id,img.naturalWidth/img.naturalHeight)
  }}>
    <ImageThumb image={image} fullscreenCorner={gallery} hover={!gallery} label={owner+' · '+image.name} hoverTitle={owner} hoverDetail={[image.stage,readImageCaption(doc,image.id)].filter(Boolean).join(' · ')}/>
    {!readOnly&&<button type="button" className="sheet-image-delete" aria-label={'Delete '+image.name+' from '+owner} title="Delete image"
      onClick={e=>{e.stopPropagation();removeImage(doc,image)}}><Trash2 size={12} aria-hidden/></button>}
  </span>
}
function TextCell({value,label,commit,date=false}:{value:string;label:string;commit:(value:string)=>void;date?:boolean}){
  const [draft,setDraft]=useState<string|null>(null)
  function finish(){if(draft!==null)commit(draft.trim());setDraft(null)}
  if(date)return <input type="date" className="sheet-date" data-empty={!value||undefined} aria-label={label} value={value} onChange={e=>commit(e.target.value)}/>
  if(draft===null)return <button type="button" className="grid-cell-value" data-empty={!value||undefined} aria-label={'Edit '+label} onClick={()=>{setDraft(value)}}>{value}</button>
  return <textarea autoFocus aria-label={label} value={draft} rows={2} onChange={e=>setDraft(e.target.value)} onBlur={()=>setDraft(null)} onFocus={e=>e.target.select()} onKeyDown={e=>{
    if(e.key==='Escape'){e.preventDefault();setDraft(null)}
    if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();finish()}
  }}/>
}
type BulkProps={doc:Y.Doc;rows:VisualAsset[];fields:SheetColumn[];locations:VisualAsset[];clear:()=>void;notify:(status:string)=>void}

import {StageSetup} from './StageSetup'
import {stageField,stagesEnabled} from './sheetData'
function BulkEditor({doc,rows,fields,locations,clear,notify}:BulkProps){
  const bulkStage=rows[0]?stageField(doc,rows[0].key):'Stage'
  const [action,chooseAction]=useState('stage'),[value,chooseValue]=useState(''),[text,setText]=useState('')
  const field=fields.find(c=>c.id===action)
  const freeValue=field?.type==='text'||field?.type==='date'
  const needsText=value==='new'||freeValue
  function selectionStyle(column:string,label:string){
    if(!label)return undefined
    return {backgroundColor:'color-mix(in srgb,'+optionColor(doc,column,label)+' 20%, white)'}
  }
  const hasValue=needsText?Boolean(text.trim())||freeValue&&value==='clear':Boolean(value)
  const canSetLocation=rows.every(a=>a.category!=='Locations'&&a.category!=='Scene')
  const locationMode=action==='add'||action==='remove'||action==='script'
  useEffect(()=>{if(!canSetLocation&&locationMode){chooseAction('stage');chooseValue('');setText('')}},[canSetLocation,locationMode])
  function changeAction(next:string){chooseAction(next);chooseValue('');setText('')}
  function apply(event:FormEvent){
    event.preventDefault()
    if(!rows.length||!hasValue)return
    const live=visualInventory(doc).items, targets=rows.filter(a=>live.has(a.key))
    if(!targets.length)return
    let updated=false
    doc.transact(()=>{
      if(action==='stage'){
        const stage=value==='new'?addSheetChoice(doc,'Stage',text):value==='clear'?'':value.slice(6)
        if(value!=='clear'&&!sheetChoices(doc,bulkStage).includes(stage))return
        targets.forEach(p=>setAssetStage(doc,p.key,stage))
      }else if(locationMode&&canSetLocation){
        const id=value==='new'?createProductionLocation(doc,text):value
        if(!id||value!=='new'&&!locations.some(l=>l.key===id))return
        targets.forEach(p=>setPropLocation(doc,p.key,id,action as 'add'|'remove'|'script'))
      }else if(field){
        const input=value==='clear'?'':freeValue?text.trim():value==='new'?addSheetChoice(doc,field.id,text):value.slice(7)
        if(field.type==='choice'&&value!=='clear'&&!sheetChoices(doc,field.id).includes(input))return
        targets.forEach(p=>setCell(doc,p.key,field.id,input))
      }else return
      updated=true
    },editorOrigin)
    notify(updated?'Updated '+targets.length+(targets.length===1?' item.':' items.'):'Choose an available value.')
    if(updated){chooseValue('');setText('')}
  }
  return <form className="sheet-bulk-form" aria-label="Edit selected rows" onSubmit={apply}>
    <div className="bulk-count"><strong>{rows.length} selected</strong><button type="button" onClick={clear}>Clear selection</button></div>
    <div className="bulk-fields">
      <label>Change<select aria-label="Bulk edit field" value={action} onChange={e=>changeAction(e.target.value)}>
        <option value="stage">Stage</option>{canSetLocation&&<><option value="add">Add location</option><option value="remove">Remove location</option><option value="script">Follow script for location</option></>}
        {fields.map(f=><option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
      {action==='stage'&&<label>Stage<select aria-label="Bulk stage" style={selectionStyle('Stage',value.startsWith('stage:')?value.slice(6):'')} value={value} onChange={e=>chooseValue(e.target.value)}>
        <option value="">Choose stage…</option>{sheetChoices(doc,bulkStage).map(stage=><option key={stage} value={'stage:'+stage} style={selectionStyle('Stage',stage)}>{stage}</option>)}
        <option value="new">New stage…</option><option value="clear">Use artwork stage</option></select></label>}
      {locationMode&&<label>Location<select aria-label="Bulk location" value={value} onChange={e=>chooseValue(e.target.value)}>
        <option value="">Choose location…</option>{locations.map(l=><option key={l.key} value={l.key}>{presentationName(l.name)}</option>)}
        {action==='add'&&<option value="new">New location…</option>}</select></label>}
      {field?.type==='choice'&&<label>Value<select aria-label={'Bulk '+field.label} style={selectionStyle(field.id,value.startsWith('choice:')?value.slice(7):'')} value={value} onChange={e=>chooseValue(e.target.value)}>
        <option value="">Choose value…</option>{field.choices.map(choice=><option key={choice} value={'choice:'+choice} style={selectionStyle(field.id,choice)}>{field.id==='Assigned to'?presentationName(choice):choice}</option>)}<option value="new">{field.id==='Assigned to'?'New person…':'New option…'}</option><option value="clear">Clear value</option></select></label>}
      {needsText&&<label>{value==='new'?(action==='add'?'New location':action==='stage'?'New stage':field?.id==='Assigned to'?'New person':'New option'):'Value'}
        <input type={field?.type==='date'?'date':'text'} aria-label={value==='new'?(action==='add'?'New bulk location':action==='stage'?'New bulk stage':'New bulk '+field?.label):'Bulk '+field?.label}
          maxLength={value==='new'?(action==='add'?120:60):undefined} value={text} onChange={e=>{setText(e.target.value);if(freeValue)chooseValue('')}}/></label>}
      {freeValue&&<label className="bulk-clear"><input type="checkbox" checked={value==='clear'} onChange={e=>{chooseValue(e.target.checked?'clear':'');if(e.target.checked)setText('')}}/>Clear value</label>}
      <button type="submit" disabled={!hasValue}>Apply</button>
    </div>
  </form>
}

import Map46 from '../../Map46'
export type ProductionView='team'|'sheet'|'artwork'|'mood'|'dream'
const viewLabels:Record<ProductionView,string>={team:'Team',sheet:'Sheet',artwork:'Artwork',mood:'Moodboard',dream:'References'}
export function ProductionSheet({doc,tab,activeId,readOnly=true,undoManager,exportRows,view:chosenView,onView,manage,jump,children,sheetExport,departmentControls,sheetWindow,stageScope}:{stageScope?:{value:string;change:(filter:string)=>void};sheetWindow?:SheetWindow;departmentControls?:ReactNode;children?:ReactNode;sheetExport?:ReactNode;doc:Y.Doc;undoManager?:Y.UndoManager|null;tab:string;activeId:string;readOnly?:boolean;exportRows:(rows:(string|number)[][])=>void;view?:ProductionView;onView?:(view:ProductionView)=>void;manage?:(category:string)=>void;jump?:(id:string,start?:number,end?:number)=>void}){
  const {items}=visualInventory(doc),{scenes,sceneFor}=screenplayLayout(doc),open=useOpenAsset()
  const byId=new Map(scenes.map((span,index)=>[span.id,{...span,ordinal:index+1}]))
  const breakdown=['Master sheet','Scene breakdown'].includes(tab),dialogue=castDialogueLines(doc)
  const [tracking,setTracking]=useItemMetadataVisibility(),[localStage,setLocalStage]=useState('')
  const stageFilter=stageScope?.value??localStage,setStageFilter=stageScope?.change??setLocalStage
  const [map46,openMap46]=useState(false),[caption46,caption]=useState('')
  const specific=breakdown?'':tab
  const departments=activeDepartments(doc)
  const [scope,setScope]=useState('')
  const contextWindow=useContext(SheetScope),shared=sheetWindow||contextWindow
  const sceneId=shared?.scene??scope, scene=scenes.find(s=>s.id===sceneId)
  const previewScene=(id:string,assetKey?:string)=>parent.qStudio.inspectScene(id)
  const [dropTarget,markDrop]=useState('')
  const [proportions,measureImages]=useState<Record<string,number>>({})
  function measuredImage(id:string,aspect:number){measureImages(prev=>prev[id]===aspect?prev:{...prev,[id]:aspect})}
  const [searchOpen,setSearchOpen]=useState(false),searchTrigger=useRef<HTMLButtonElement>(null)
  const [search,filter]=useState(''),[sort,setSort]=useState('Item'),[desc,flip]=useState(false),[photos,show]=useState(true)
  const [notice,notify]=useState(''),[adding,setAdding]=useState<'column'|''>(''),[assignment,assign]=useState<{scope:string;ids:string[]}|null>(null)
  const columnForm=useDraftDismiss<HTMLFormElement>(adding==='column',()=>{setAdding('');nameColumn('');setChoices('')})
  const [colName,nameColumn]=useState(''),[colType,typeColumn]=useState<SheetColumn['type']|'preset'>('preset'),[presetColumn,choosePreset]=useState(''),[colChoices,setChoices]=useState('')
  const [checked,check]=useState<Set<string>>(()=>new Set()), anchor=useRef('')
  const [multi,setMulti]=useState(false)
  const columnMenu=useRef<HTMLDetailsElement>(null)
  const [dragColumn,setDragColumn]=useState('')
  const [overColumn,setOverColumn]=useState('')
  const scrollBox=useRef<HTMLDivElement>(null), table=useRef<HTMLTableElement>(null)
  const [localView,setLocalView]=useState<ProductionView>('sheet'),[uploadTarget,setUploadTarget]=useState('')
  const view=chosenView??localView,artView=view==='artwork',sheetView=view==='sheet'
  const [sceneMode,setSceneMode]=useState(false)
  const sceneView=breakdown&&sheetView&&sceneMode
  const focusScene=scene||scenes.find(s=>s.id===(sceneFor.get(activeId)||activeId))||scenes[0]
  const sceneScope=scene?.id||''
  useEffect(()=>{if(scrollBox.current)scrollBox.current.scrollTop=0},[sceneScope,tab])
  const newScenes=assignment?.scope===sceneScope?assignment.ids.filter(id=>byId.has(id)):sceneScope?[sceneScope]:[]
  const [activeCell,setActiveCell]=useState<GridPoint|null>(null),[activeColumn,setActiveColumn]=useState('')
  const [localSort,setLocalSort]=useState(false)
  const [rangeEnd,setRangeEnd]=useState<GridPoint|null>(null),[insertBefore,setInsertBefore]=useState('')
  const rangeDrag=useRef<GridPoint|null>(null),draggedRange=useRef(false),keepFocusRange=useRef(false)
  useEffect(()=>{
    const end=()=>{rangeDrag.current=null}
    window.addEventListener('pointerup',end);window.addEventListener('pointercancel',end)
    return()=>{window.removeEventListener('pointerup',end);window.removeEventListener('pointercancel',end)}
  },[])
  const sheetOrder=useRef({scope:'',keys:[] as string[]})
  const orderScope=JSON.stringify([doc.guid,tab,sort,desc])
  const rowInput=useRef<HTMLInputElement>(null)
  function switchView(next:ProductionView){
    setLocalView(next);onView?.(next);setAdding('');notify('')
  }
  const [galleryItem,setGalleryItem]=useState(''),[galleryScale,setGalleryScale]=useState('Comfortable')
  const [metrics,setMetrics]=useState<CanvasRenderingContext2D|null>(null)
  useEffect(()=>{
    const context=document.createElement('canvas').getContext?.('2d')
    if(context)setMetrics(context)
  },[])
  useEffect(()=>{
    const close=(event:Event)=>{const menu=columnMenu.current;if(menu?.open&&!menu.contains(event.target as Node))menu.open=false}
    const escape=(event:globalThis.KeyboardEvent)=>{if(event.key==='Escape'&&columnMenu.current?.open){columnMenu.current.open=false;columnMenu.current.querySelector('summary')?.focus()}}
    document.addEventListener('pointerdown',close);document.addEventListener('focusin',close);document.addEventListener('keydown',escape)
    return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('focusin',close);document.removeEventListener('keydown',escape)}
  },[])
  const [locationView,setLocationView]=useState<'sheet'|'board'>('sheet')
  useEffect(()=>{try{if(localStorage.getItem('cutroom.locations.view')==='board')setLocationView('board')}catch{}},[])
  function chooseView(view:'sheet'|'board'){
    setLocationView(view)
    try{localStorage.setItem('cutroom.locations.view',view)}catch{}
  }
  function gallery(item=''){
    switchView('artwork');setGalleryItem(item);setUploadTarget(item)
  }
  const board=specific==='Locations'&&locationView==='board'&&sheetView
  const relationships=propLocationIndex(doc)
  const locations=[...relationships.sceneIdsByLocation.keys()].map(k=>items.get(k)!).sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}))
  useEffect(()=>{try{show(localStorage.getItem('cutroom.sheet.images')!=='off')}catch{}},[])
  useEffect(()=>{markDrop('')},[doc,sceneId])
  useEffect(()=>{check(new Set());anchor.current='';setActiveCell(null);setActiveColumn('');assign(null);setRangeEnd(null);setLocalSort(false);setSort('Item');flip(false);setInsertBefore('');setMulti(false)},[doc,tab])
  const storage='cutroom.sheet.layout.'+tab
  const [settings,change]=useState<Settings>(defaults)
  useEffect(()=>change(getSettings(storage)),[storage])
  function settingOrder(order:string[]){
    const preferred=[...order]
    if(breakdown&&!preferred.includes(summaryColumn))preferred.splice(preferred.indexOf('Item')+1,0,summaryColumn)
    return [...new Set([...preferred,...list])]
  }
  function save(v:Settings){const next={...v,order:settingOrder(v.order)};change(next);try{localStorage.setItem(storage,JSON.stringify(next))}catch{}}
  const customFields=sheetColumns(doc)
  const fields=[...assignmentColumns,...customFields].map(field=>field.type==='choice'?{...field,choices:[...new Set([...sheetChoices(doc,field.id),...(field.id==='Assigned to'?parent.qStudio.people:[])])]}:field)
  const defs=new Map(fields.map(f=>[f.id,f]))
  const inventory=breakdown?scenes.flatMap(s=>{const a=items.get(sceneKey(s.id));return a?[a]:[]}):[...items.values()].filter(a=>specific==='Overall'?a.category!=='Scene':a.category===specific)
  const pictures=new Map<string,ImageRef[]>()
  function rowImages(item:VisualAsset){
    if(item.category!=='Scene')return imagesFor(doc,item.key)
    let refs=pictures.get(item.key)
    if(!refs){
      const cover=sceneCover(doc,item.id),all=sceneArt(doc,item.id)
      refs=cover?[cover,...all.filter(ref=>ref.id!==cover.id)]:all
      pictures.set(item.key,refs)
    }
    return refs
  }
  const categoryOptions=departments
  const relationId=(category:string)=>['Locations','Cast','Props'].includes(category)?category:'relation:'+category
  const relations=new Map(categoryOptions.filter(c=>c!==specific).map(c=>[relationId(c),c]))
  const populated=new Set([...items.values()].filter(a=>a.scenes.size).map(a=>a.category))
  const list=[...new Set([...fixedColumns,...relations.keys(),...defs.keys(),...(breakdown?[summaryColumn]:[])])]
  function titleOf(id:string){
    const field=defs.get(id)
    if(id==='Item'&&breakdown)return 'Scene'
    if(id===summaryColumn)return 'Summary'
    return (relations.has(id)?departmentLabel(doc,relations.get(id)!):'')||(field&&customFields.some(f=>f.id===field.id)&&fixedColumns.includes(field.label)?field.label+' (custom)':field?.label)||id
  }
  const order=settingOrder(settings.order).filter(c=>{
    if(!list.includes(c)||c==='Department'&&specific!=='Overall'||c===specific||(['Locations','Cast','Props'].includes(c)&&departmentRemoved(doc,c)))return false
    if(['Cast','Locations','Props'].includes(c)&&!departments.includes(c))return false
    if(['Scene count','Scene coverage','Dialogue lines'].includes(c))return specific==='Cast'
    if(c==='Scenes'||c==='Uses')return !breakdown
    if(c==='Scene headings'&&breakdown)return false
    return true
  })
  function defaultRelation(c:string){
    const cat=relations.get(c)
    if(!cat)return false
    if(breakdown)return ['Locations','Cast','Props'].includes(cat)||populated.has(cat)
    return cat==='Locations'||specific==='Locations'&&(['Props','Cast'].includes(cat)||populated.has(cat))
  }
  const columns=order.filter(c=>{
    if(c==='Item')return true
    if(relations.has(c))return settings.relationVisibility[c]??(!settings.hidden.includes(c)&&defaultRelation(c))
    return !settings.hidden.includes(c)
  })
  function setColumnVisible(c:string,shown:boolean){
    if(relations.has(c))save({...settings,relationVisibility:{...settings.relationVisibility,[c]:shown}})
    else save({...settings,hidden:shown?settings.hidden.filter(id=>id!==c):[...settings.hidden,c]})
  }
  const related=(item:VisualAsset,column:string)=>relatedAssets(doc,item.key,relations.get(column)||'',scene?.id)
  const stages=sheetChoices(doc,'Stage/'+tab),query=search.trim().toLocaleLowerCase()
  const visible=inventory.filter(a=>{
    if(scene&&!a.scenes.has(scene.id))return false
    if(specific&&!matchesStageFilter(doc,a.key,stageFilter))return false
    if(!breakdown&&!scene&&doc.getMap('sheetCells').has(sheetExclusion(a.key,tab)))return false
    if(!query||a.name.toLocaleLowerCase().includes(query))return true
    return columns.some(c=>relations.has(c)&&related(a,c).some(other=>other.name.toLocaleLowerCase().includes(query)))
      ||cellValue(doc,a.key,'Assigned to').toLocaleLowerCase().includes(query)
  })
  function cell(a:VisualAsset,col:string):string|number{
    if(relations.has(col))return related(a,col).map(l=>presentationName(l.name)).join(', ')
    switch(col){
      case 'Task':{const job=parent.qStudio.related(a.key)[0];return job?'%'+job.id:''}
      case 'Threads':return parent.qStudio.threads(a.key).join(', ')
      case 'Department':return a.category
      case 'Item':{
        const span=byId.get(a.id)
        if(breakdown&&span)return [span.number,span.heading||'Untitled scene'].filter(Boolean).join(' · ')
        return presentationName(displayAssetName(a.category,a.name))
      }
      case summaryColumn:{const span=byId.get(a.id);return span?sceneSynopsis(doc,span).text:''}
      case 'Scenes':return scenes.filter(s=>a.scenes.has(s.id)&&(!scene||scene.id===s.id)).map(s=>s.number||String(byId.get(s.id)?.ordinal)).join(', ')
      case 'Scene count':return a.scenes.size
      case 'Scene coverage':return scenes.length?Math.round(a.scenes.size/scenes.length*100)+'%':'0%'
      case 'Dialogue lines':{
        const counts=dialogue.get(a.id)
        return counts?(scene?counts.get(scene.id)||0:[...counts.values()].reduce((sum,n)=>sum+n,0)):0
      }
      case 'Uses':return a.uses.filter(u=>(!scene||u.sceneId===scene.id)&&u.start!=null).length
      case 'Images':return rowImages(a).length
      case 'Description':return itemDescription(doc,a.key)
      case 'Stage':return assetStage(doc,a.key)||inheritedAssetStage(doc,a.key,rowImages(a)[0]?.stage)
      case 'Scene headings':return scenes.filter(s=>a.scenes.has(s.id)&&(!scene||s.id===scene.id)).map(s=>s.heading).join(' | ')
      case 'Time of day':return [...new Set(scenes.filter(s=>a.scenes.has(s.id)&&(!scene||s.id===scene.id)).map(s=>parseSceneHeading(s.heading).time).filter(Boolean))].join(', ')
      default:return cellValue(doc,a.key,col)
    }
  }
  function compare(a:VisualAsset,b:VisualAsset,sortBy=sort,descending=desc){
    const value=(item:VisualAsset)=>breakdown&&sortBy==='Item'?byId.get(item.id)?.ordinal||0:sortBy==='Scenes'?item.scenes.size:sortBy==='Scene coverage'?parseInt(String(cell(item,sortBy))):cell(item,sortBy)
    const x=value(a),y=value(b)
    const cmp=sortBy==='Stage'?stages.indexOf(String(x))-stages.indexOf(String(y)):typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y),undefined,{numeric:true})
    return (descending?-cmp:cmp)||a.name.localeCompare(b.name)
  }
  // Take a new sort snapshot only on an explicit sort. Saving a value, choosing a
  // stage, or renaming the current item must not move the row away from the editor.
  const known=sheetOrder.current.scope===orderScope?sheetOrder.current.keys:[]
  const allKeys=new Set(inventory.map(item=>item.key)),existing=new Set(known)
  const defaultOrder=[...known.filter(key=>allKeys.has(key)),...inventory.filter(item=>!existing.has(item.key)).sort((a,b)=>compare(a,b)).map(item=>item.key)]
  const nextOrder=breakdown&&sort==='Item'?(desc?[...inventory].reverse():inventory).map(a=>a.key):breakdown||readOnly&&localSort?defaultOrder:sheetRowOrder(doc,tab,defaultOrder)
  const rank=new Map(nextOrder.map((key,i)=>[key,i]))
  visible.sort((left,right)=>(rank.get(left.key)??0)-(rank.get(right.key)??0))
  useLayoutEffect(()=>{sheetOrder.current={scope:orderScope,keys:nextOrder}})
  function sortRows(column:string){
    setLocalSort(true)
    const descending=column===sort?!desc:false
    const keys=[...inventory].sort((a,b)=>compare(a,b,column,descending)).map(a=>a.key)
    if(!breakdown&&!readOnly)doc.transact(()=>saveSheetOrder(doc,tab,keys),editorOrigin)
    sheetOrder.current={scope:JSON.stringify([doc.guid,tab,column,descending]),keys}
    flip(descending);setSort(column)
  }
  function keepRenamedRow(previous:string,next:string){
    const keys=nextOrder.map(key=>key===previous?next:key)
    sheetOrder.current={scope:orderScope,keys}
    if(!breakdown&&!readOnly)doc.transact(()=>saveSheetOrder(doc,tab,keys),editorOrigin)
    setActiveCell(current=>current?.row===previous?{...current,row:next}:current)
  }
  const visibleKeys=visible.map(a=>a.key), signature=JSON.stringify(visibleKeys)
  const checkedRows=visible.filter(a=>checked.has(a.key))
  useEffect(()=>{
    const allowed=new Set<string>(JSON.parse(signature))
    check(prev=>[...prev].every(k=>allowed.has(k))?prev:new Set([...prev].filter(k=>allowed.has(k))))
    if(!allowed.has(anchor.current))anchor.current=''
  },[signature])
  function clearSelection(){setRangeEnd(null);check(new Set());anchor.current='';setMulti(false);setActiveCell(null);setActiveColumn('')}
  function selectCell(row:string,column:string){
    if(multi||checked.has(row)||activeColumn===column||selection?.kind==='range'&&selection.rows.includes(row)&&selection.columns.includes(column))return
    setRangeEnd(null);setActiveCell(current=>current?.row===row&&current.column===column?current:{row,column})
    setActiveColumn('');check(prev=>prev.size?new Set():prev)
  }
  function selectColumn(column:string){
    clearSelection();setActiveColumn(column)
  }
  const selection:GridSelection|null=activeColumn&&columns.includes(activeColumn)?{kind:'column',column:activeColumn}
    :checkedRows.length?{kind:'rows',rows:checkedRows.map(a=>a.key)}
    :activeCell&&rank.has(activeCell.row)&&columns.includes(activeCell.column)&&visibleKeys.includes(activeCell.row)?(rangeEnd&&visibleKeys.includes(rangeEnd.row)&&columns.includes(rangeEnd.column)?rangeBetween(activeCell,rangeEnd,visibleKeys,columns):{kind:'cell',...activeCell}):null
  const picked=selection?.kind==='range'||selection?.kind==='rows'?selection.rows:selection?.kind==='cell'?[selection.row]:selection?.kind==='column'?visibleKeys:[]
  const gridCols=selection?.kind==='range'?selection.columns:selection&&selection.kind!=='rows'?[selection.column]:columns
  function write(k,c,v){
    if(readOnly||!k||!c)return
    if(c==='Stage')setAssetStage(doc,k,v)
    else if(c==='Description')setItemDescription(doc,k,v)
    else if(defs.has(c)&&(!(defs.get(c)?.type==='date')||!v||/^\d{4}-\d{2}-\d{2}$/.test(v)))setCell(doc,k,c,v)
  }
  function batch62(keys){
  const q=parent.qStudio
  const rows=keys.filter(key=>items.has(key)&&!q.related(key).length).map(key=>{
   const a=items.get(key)
   return {key,name:a.name,dept:a.category,who:cell(a,'Assigned to'),start:cell(a,'Start date'),due:cell(a,'Due date'),stage:cell(a,'Stage')}
  })
  if(rows.length)q.batch62(rows);else if(keys.length)q.taskPanel(keys[0])
  }
  const targets=k=>picked.includes(k)?picked:[k]
  const apply=(k,c,v)=>doc.transact(()=>targets(k).forEach(r=>write(r,c,v)),editorOrigin)
  const matrix=()=>picked.map(k=>gridCols.map(c=>String(cell(items.get(k)!,c)??'')))
  function paste(e){
    if(readOnly||!picked.length||e.target.closest('input,textarea,[contenteditable=true]'))return
    const text=e.clipboardData.getData('text/plain').replace(/\r/g,'').replace(/\n$/,'')
    if(!text)return
    e.preventDefault();e.stopPropagation()
    const rows=text.split('\n').map(line=>line.split('\t')),x=columns.indexOf(gridCols[0]),y=visibleKeys.indexOf(picked[0])
    if(gridCols[0]==='Task'&&text.startsWith('%'))return parent.qStudio.linkTask(picked,text.slice(1))
    doc.transact(()=>{
      if(rows.length===1&&rows[0].length===1)picked.forEach(k=>gridCols.forEach(c=>write(k,c,text)))
      else rows.forEach((row,j)=>row.forEach((v,i)=>write(visibleKeys[y+j],columns[x+i],v)))
    },editorOrigin)
  }
  function beginFillDrag(e){
    e.stopPropagation();e.preventDefault()
    const node=e.currentTarget,source=matrix(),x=columns.indexOf(gridCols[0]),y=visibleKeys.indexOf(picked[0])
    let cells=[],dest=[]
    rangeDrag.current=null
    node.closest('tr').draggable=false
    node.setPointerCapture(e.pointerId)
    const clear=()=>{cells.forEach(el=>el.removeAttribute('data-fill'));cells=[]}
    node.onpointermove=ev=>{
      const viewport=table.current.parentElement,rect=viewport.getBoundingClientRect()
      if(ev.clientY>rect.bottom-24)viewport.scrollTop+=18
      if(ev.clientY<rect.top+24)viewport.scrollTop-=18
      if(ev.clientX>rect.right-24)viewport.scrollLeft+=20
      if(ev.clientX<rect.left+24)viewport.scrollLeft-=20
      const td=document.elementsFromPoint(ev.clientX,ev.clientY).find(el=>el.matches('td[data-column]'))
      if(!td||!table.current.contains(td))return
      clear();dest=[]
      const end=rangeBetween({row:picked[0],column:gridCols[0]},{row:td.closest('tr').dataset.rowKey,column:td.dataset.column},visibleKeys,columns)
      for(const cell of table.current.querySelectorAll('td[data-column]')){
        const k=cell.closest('tr').dataset.rowKey,c=cell.dataset.column
        if(!end.rows.includes(k)||!end.columns.includes(c)||picked.includes(k)&&gridCols.includes(c))continue
        cell.dataset.fill='true';cells.push(cell)
        const j=visibleKeys.indexOf(k)-y,i=columns.indexOf(c)-x
        dest.push([k,c,source[(j%source.length+source.length)%source.length][(i%gridCols.length+gridCols.length)%gridCols.length]])
      }
    }
    node.onpointercancel=()=>{clear();node.onpointerup=node.onpointermove=null}
    node.onpointerup=ev=>{node.onpointermove?.(ev);node.onpointercancel();if(gridCols[0]==='Task'&&source[0][0])return parent.qStudio.linkTask(dest.filter(r=>r[1]==='Task').map(r=>r[0]),source[0][0].slice(1));doc.transact(()=>dest.forEach(([k,c,v])=>write(k,c,v)),editorOrigin)}
  }
  function applyFormat(axis:FormatProperty,value:string){
    if(selection&&!readOnly)formatSelection(doc,tab,selection,axis,value,[...allKeys],list)
  }
  function moveCell(event:KeyboardEvent<HTMLTableCellElement>,row:string,column:string){
    if(event.target!==event.currentTarget)return
    const rowIndex=visibleKeys.indexOf(row),colIndex=columns.indexOf(column)
    if(!readOnly&&event.key==='Insert'){event.preventDefault();event.stopPropagation();beginRow(row);return}
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){
      event.preventDefault();event.stopPropagation()
      const nextRow=visibleKeys[bounded(rowIndex+(event.key==='ArrowDown'?1:event.key==='ArrowUp'?-1:0),0,visibleKeys.length-1)]
      const nextCol=columns[bounded(colIndex+(event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0),0,columns.length-1)]
      if(event.shiftKey){if(!activeCell)selectCell(row,column);setRangeEnd({row:nextRow,column:nextCol});keepFocusRange.current=true}
      else selectCell(nextRow,nextCol)
      const nextCell=Array.from(table.current?.querySelectorAll<HTMLTableRowElement>('tr[data-row-key]')||[]).find(r=>r.dataset.rowKey===nextRow)
      Array.from(nextCell?.querySelectorAll<HTMLTableCellElement>('td[data-column]')||[]).find(cell=>cell.dataset.column===nextCol)?.focus()
      keepFocusRange.current=false
    }
    if(event.key==='Enter'||event.key==='F2'){
      event.stopPropagation();event.preventDefault()
      const edit=event.currentTarget.querySelector<HTMLElement>('.asset-link-label,.sheet-membership-trigger,button:not(:disabled),input:not(:disabled),textarea:not(:disabled)')
      if(!edit)return
      edit.focus()
      if(event.key==='F2'&&edit.classList.contains('asset-link-label'))edit.dispatchEvent(new window.KeyboardEvent('keydown',{key:'F2',bubbles:true}))
      else edit.click()
    }
  }
  function chooseRow(key:string,range:boolean,toggle:boolean){
    const from=visibleKeys.indexOf(anchor.current), to=visibleKeys.indexOf(key)
    if(to<0)return
    setActiveCell(null);setRangeEnd(null);setActiveColumn('')
    if(range&&from>=0){
      const span=visibleKeys.slice(Math.min(from,to),Math.max(from,to)+1)
      check(prev=>new Set(toggle?[...prev,...span]:span))
    }else if(toggle){
      check(prev=>{const result=new Set(prev);if(result.has(key))result.delete(key);else result.add(key);return result})
      anchor.current=key
    }else{
      check(new Set([key]));anchor.current=key
    }
  }
  function rowKeys(e:KeyboardEvent<HTMLTableRowElement>,key:string){
    const target=e.target as HTMLElement
    if(target.closest('input,select,textarea,button,[role=separator],[contenteditable=true]'))return
    const cmd=e.ctrlKey||e.metaKey
    if(cmd&&e.key.toLowerCase()==='a'){
      e.preventDefault();e.stopPropagation();check(new Set(visibleKeys));anchor.current=key
    }else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault()
      const next=visibleKeys[bounded(visibleKeys.indexOf(key)+(e.key==='ArrowDown'?1:-1),0,visibleKeys.length-1)]
      table.current?.querySelector<HTMLTableRowElement>('tr[data-row-key="'+CSS.escape(next)+'"]')?.focus()
      chooseRow(next,e.shiftKey,cmd)
    }else if(e.key==='Enter'||e.key===' '){
      e.preventDefault();e.stopPropagation()
      if(e.shiftKey||cmd||multi||e.key===' ')chooseRow(key,e.shiftKey,cmd||multi||e.key===' ')
      else reveal(key)
    }else if(e.key==='Escape'){
      clearSelection()
    }
  }
  const fitted:Record<string,number>={}
  const measures=new Map<string,number>()
  function textWidth(value:string,bold=false){
    const k=(bold?'b':'r')+value,known=measures.get(k)
    if(known!==undefined)return known
    let width
    if(metrics){metrics.font=(bold?'650':'400')+' 15px Inter, "Helvetica Neue", Arial, sans-serif';width=metrics.measureText(value).width}
    else width=Array.from(value).reduce((total,ch)=>total+(/[^\x00-\x7f]/.test(ch)?14:/[A-ZMW]/.test(ch)?10:/[il., ]/.test(ch)?4.5:8),0)
    measures.set(k,width);return width
  }
  for(const c of sheetView&&!board?order:[]){
    if(!columns.includes(c)){fitted[c]=120;continue}
    const header=textWidth(titleOf(c),true)+42
    const lower=c==='Start date'||c==='Threads'||c==='Task'?148:c===summaryColumn?290:c==='Item'?166:c==='Scenes'?145:c==='Due date'?154:c==='Images'&&photos?144:c==='Stage'?130:relations.has(c)?144:64
    let w=Math.max(lower,header)
    if(!['Uses','Scenes','Images',summaryColumn].includes(c)){
      for(const item of inventory){
        const value=String(cell(item,c)),label=c==='Item'
        const longestWord=value.split(/\s+/).reduce((n,word)=>Math.max(n,textWidth(word,label)),0)
        // On automatic widths long phrases can wrap, but a word or an indivisible setting still fits.
        const padding=c==='Stage'||defs.get(c)?.type==='choice'||c==='Locations'&&item.category==='Props'?48:26
        w=Math.max(w,longestWord+padding,Math.min(textWidth(value,label)+padding,650))
      }
    }
    if(c==='Scenes')w=Math.max(w,Math.min(7,inventory.reduce((n,a)=>Math.max(n,a.scenes.size),0))*30+20)
    if(c==='Images'&&photos){
      const count=settings.imageCount==='primary'?1:inventory.reduce((n,a)=>Math.max(n,rowImages(a).length),0)
      const px={fit:118,small:72,medium:135,large:210}[settings.imageSize]||118
      w=Math.max(w,Math.min(3,count)*px+40)
    }
    fitted[c]=bounded(w,60,1000)
  }
  const widthOf=(id:string)=>(!settings.fitAll&&settings.widths[id])||fitted[id]||120
  function stackCount(){return settings.imageCount==='all'?Math.max(1,Math.min(3,Math.floor(widthOf('Images')/56))):1}
  function imageRowHeight(key:string,images:ImageRef[]){
    if(!settings.fitAll&&settings.heights[key])return settings.heights[key]
    if(settings.fixedRowHeight||!images.length||!columns.includes('Images')||!photos)return settings.height
    if(settings.imageSize==='fit'){
      const shown=images.slice(0,stackCount())
      const ratios=shown.reduce((sum,image)=>sum+(proportions[image.id]||1.5),0)
      return bounded((widthOf('Images')-12-4*(shown.length-1))/ratios+5,26,340)
    }
    const base={small:36,medium:76,large:132}[settings.imageSize]||settings.height
    const imageWidthScale=settings.widths.Images?settings.widths.Images/fitted.Images:1
    return bounded(base*imageWidthScale,22,500)
  }
  function sized(id:string,row:boolean,px:number):Settings{
    return row?{...settings,fitAll:false,heights:{...settings.heights,[id]:bounded(px,22,500)}}:{...settings,fitAll:false,widths:{...settings.widths,[id]:bounded(px,32,1000)}}
  }
  const gesture=useRef<{id:string;start:number;value:number;row:boolean;next:Settings}|null>(null)
  function resizer(id:string,row=false,renderedHeight?:number){
    const label=row?'Resize row':'Resize '+titleOf(id)+' column'
    const current=row?renderedHeight||settings.heights[id]||settings.height:widthOf(id)
    return <span className={row?'sheet-row-grip':'sheet-col-grip'} role="separator" tabIndex={0} aria-orientation={row?'horizontal':'vertical'} aria-label={label} aria-valuenow={current} title={label+' · drag or use arrow keys'}
      onClick={e=>e.stopPropagation()} onDoubleClick={e=>{e.stopPropagation();const key=row?'heights':'widths',copy={...settings[key]};delete copy[id];save({...settings,[key]:copy})}}
      onPointerDown={e=>{e.preventDefault();e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);gesture.current={id,row,start:row?e.clientY:e.clientX,value:row?e.currentTarget.closest('tr')?.getBoundingClientRect().height||current:current,next:settings}}}
      onPointerMove={e=>{const g=gesture.current;if(!g||g.id!==id)return;g.next=sized(id,row,g.value+(row?e.clientY:e.clientX)-g.start);change(g.next)}}
      onPointerUp={()=>{if(gesture.current)save(gesture.current.next);gesture.current=null}} onPointerCancel={()=>{gesture.current=null;change(getSettings(storage))}}
      onKeyDown={e=>{const keys=row?['ArrowUp','ArrowDown']:['ArrowLeft','ArrowRight'];if(keys.includes(e.key)){e.stopPropagation();e.preventDefault();save(sized(id,row,current+(e.key===keys[0]?-8:8)))}}}/>
  }
  function moveColumn(col:string,direction:number){
    const i=order.indexOf(col),other=order[i+direction]
    if(!other)return
    const next=settingOrder(settings.order),at=next.indexOf(col),to=next.indexOf(other)
    ;[next[at],next[to]]=[other,col]
    save({...settings,order:next})
  }
  function reorder(source:string,target:string){
    if(!source||source===target)return
    const next=settingOrder(settings.order),from=next.indexOf(source),to=next.indexOf(target)
    if(from<0||to<0)return
    next.splice(from,1);next.splice(to,0,source)
    save({...settings,order:next})
  }
  function reveal(key:string,edit?:'locations'){const asset=items.get(key);if(asset?.category==='Scene')previewScene(asset.id);else open(key,scene?.id,edit)}
  async function drop(a:VisualAsset,files:File[]){
    if(readOnly||!files.length)return
    notify('Adding artwork to '+a.name+'…')
    try{
      const result=await attachFiles(doc,()=>{
        if(!visualInventory(doc).items.has(a.key))throw Error('This item changed. Drop the remaining images on its current row.')
        return a.key
      },files)
      notify(result.failed.length?'Could not read '+result.failed.join(', ')+'.':result.count+' '+(result.count===1?'image':'images')+' added to '+a.name+'.')
      if(result.count){show(true);if(!artView)reveal(a.key)}
    }catch(err){notify(err instanceof Error?err.message:'Could not attach these images.')}
  }
  function beginRow(before=''){
    setInsertBefore(before)
    if(board)chooseView('sheet')
    if(sceneView)setSceneMode(false)
    notify('')
    requestAnimationFrame(()=>{rowInput.current?.scrollIntoView?.({block:'nearest',inline:'nearest'});rowInput.current?.focus({preventScroll:true})})
  }
  function addRows(names:string[],draft:PendingRow){
    if(readOnly||!names.length)return false
    if(draft.images.length&&!writableDiscussion(doc)){notify('Editing artwork is unavailable.');return false}
    const time=draft.values['Time of day']?.trim().toUpperCase()
    if(time&&parseSceneHeading('INT. ROOM - '+time).time!==time){notify('Choose a screenplay time such as DAY, NIGHT or AFTERNOON.');return false}
    const saved:string[]=[]
    doc.transact(()=>{
      if(breakdown){
        let last=''
        for(const name of names){
          let heading=canonicalElementText('Scene Heading',name)
          if(!heading)continue
          if(time){const parts=parseSceneHeading(heading);heading=[heading.slice(0,parts.end),time,parts.season].filter(Boolean).join(' - ')}
          const target=insertBefore?items.get(insertBefore)?.id:undefined
          const id=addScene(doc,last||target,!last&&target?'before':'after')
          last=id;saved.push(sceneKey(id))
          orderedBlocks(doc).find(b=>b.get('id')===id)?.get('text').insert(0,heading)
          if(draft.values[summaryColumn]?.trim())writeSceneSynopsis(doc,id,draft.values[summaryColumn].trim())
          for(const keys of Object.values(draft.links))for(const key of keys){
            const item=items.get(key);if(item)assignNewSceneAppearance(doc,key,item.name,id)
          }
        }
      }else{
        saved.push(...addSheetNames(doc,specific,names,newScenes))
        insertSheetRows(doc,tab,nextOrder,saved,insertBefore)
      }
      for(const key of new Set(saved)){
        if(!breakdown)doc.getMap('sheetCells').delete(sheetExclusion(key,tab))
        const stage=draft.values.Stage?.trim()
        if(stage)setAssetStage(doc,key,addSheetChoice(doc,'Stage',stage))
        for(const field of fields){
          const value=draft.values[field.id]?.trim()
          if(value)setCell(doc,key,field.id,field.type==='choice'?addSheetChoice(doc,field.id,value):value)
        }
        if(!breakdown)for(const [id,relatedKeys] of Object.entries(draft.links)){
          for(const relatedKey of relatedKeys)setPropLocation(doc,id==='Locations'?key:relatedKey,id==='Locations'?relatedKey:key,'add')
        }
        for(const image of draft.images)storeImage(doc,key,image.src,image.name,stage||'Concept')
      }
    },editorOrigin)
    if(!saved.length){notify('Enter a name.');return false}
    if(breakdown){setSort('Item');flip(false);(shared?.choose||setScope)('')}
    else if(scene&&!newScenes.includes(scene.id))(shared?.choose||setScope)('')
    setInsertBefore('');clearSelection();selectCell(saved[saved.length-1],'Item');filter('');if(stageFilter&&!matchesStageFilter(doc,saved[saved.length-1],stageFilter))setStageFilter('')
    notify(saved.length===1?(breakdown?'Scene added.':'Item saved.'):saved.length+(breakdown?' scenes added.':' items saved.'))
    return true
  }
  function sceneLabel(s:typeof scenes[number]){return [s.number,presentationName(parseSceneHeading(s.heading).location||'Untitled scene')].filter(Boolean).join(' · ')}
  function draftRow(before=''){
    return <SheetDraftRow key={JSON.stringify([doc.guid,tab,sceneScope,before])} columns={columns} definitions={defs} stages={stages} titleOf={titleOf} breakdown={breakdown} itemLabel={breakdown?'Add scene heading…':specific==='Cast'?'Add character…':'Add item…'}
      inputRef={rowInput} submit={addRows} cancel={before?()=>setInsertBefore(''):undefined} sceneIds={newScenes} assignScenes={ids=>assign({scope:sceneScope,ids})} linksFor={id=>{
        if(id==='Scenes'&&!breakdown)return scenes.map(s=>({key:s.id,name:sceneLabel(s)}))
        const category=relations.get(id)
        if(!category||!breakdown&&id!=='Locations'&&specific!=='Locations')return undefined
        return [...items.values()].filter(a=>a.category===category).map(a=>({key:a.key,name:presentationName(a.name)}))
      }}/>
  }
  let selectionLabel=''
  if(selection?.kind==='cell')selectionLabel=titleOf(selection.column)+' · '+presentationName(items.get(selection.row)?.name||'')
  if(selection?.kind==='range')selectionLabel=selection.rows.length*selection.columns.length+' cells'
  if(selection?.kind==='column')selectionLabel=titleOf(selection.column)+' column'
  if(selection?.kind==='rows')selectionLabel=selection.rows.length+(selection.rows.length===1?' row':' rows')
  const insertionKey=activeCell?.row||checkedRows[0]?.key||''
  const selectedRow=selection?.kind==='range'?selection.rows[0]:selection?.kind==='cell'?selection.row:checkedRows[0]?.key||visibleKeys[0]||''
  const selectedColumn=selection?.kind==='range'?selection.columns[0]:selection?.kind==='cell'||selection?.kind==='column'?selection.column:columns[0]
  const selectedFormat=(property:FormatProperty,fallback='')=>cellFormat(doc,tab,selectedRow,selectedColumn,property,fallback)
  const alignButtons=[
    {axis:'horizontal',value:'left',label:'Align left',Icon:AlignLeft},{axis:'horizontal',value:'center',label:'Align center',Icon:AlignCenter},{axis:'horizontal',value:'right',label:'Align right',Icon:AlignRight},
    {axis:'vertical',value:'top',label:'Align top',Icon:AlignVerticalJustifyStart},{axis:'vertical',value:'middle',label:'Align middle',Icon:AlignVerticalJustifyCenter},{axis:'vertical',value:'bottom',label:'Align bottom',Icon:AlignVerticalJustifyEnd},
  ] as const
  const title=specific?departmentLabel(doc,specific)+' sheet':'Production'
  const artItems=new Map<string,{a:VisualAsset;image:ImageRef}>()
  if(sheetView&&!board&&!sceneView||artView)for(const row of visible)for(const image of rowImages(row))if(!artItems.has(image.id))artItems.set(image.id,{a:items.get(image.owner)||row,image})
  const art=[...artItems.values()],GalleryElement=artView?'section':'details'
  const selectedGallery=visible.find(row=>row.key===galleryItem)
  const itemImages=artView&&selectedGallery?new Set(rowImages(selectedGallery).map(ref=>ref.id)):null
  const displayedArt=itemImages?art.filter(({image})=>itemImages.has(image.id)):art

  const tableWidth=columns.reduce((sum,c)=>sum+widthOf(c),readOnly?40:104)
  const [,paintDesk]=useState(0)
  useEffect(()=>{const q=parent.qStudio;q.repaint=()=>paintDesk(n=>n+1);return()=>{delete q.repaint}},[])
  const displayedWidth=(px:number)=>px
  const manualImageSize=Boolean(settings.widths.Images)||Object.keys(settings.heights).length>0

  return <section className="prod-sheet sheet-grid-ui" data-team-sheet={view==='team'||undefined} data-fit-all={settings.fitAll||undefined} aria-label={title}>
    <div className="sheet-title">
      <div className="production-view-switch" role="group" aria-label="Production view">
        {(['sheet',...(breakdown?['scene'] as const:[]),'artwork','mood','dream','team'] as const).map(mode=><button key={mode} type="button" aria-pressed={mode==='scene'?sceneView:mode===view&&!sceneView}
          onClick={()=>{openMap46(false);setSceneMode(mode==='scene');if(mode==='artwork')gallery();else switchView(mode==='scene'?'sheet':mode)}}>{mode==='scene'?'Scene view':viewLabels[mode]}</button>)}
      </div>
      {specific==='Locations'&&<button aria-pressed={map46} onClick={()=>openMap46(!map46)}>Map</button>}
      {departmentControls}
</div>
    <div className="sheet-controls">
{!artView&&<select aria-label={sceneView?'Scene to break down':'Sheet scene'} value={sceneView?(focusScene?.id||''):sceneScope} onChange={e=>(shared?.choose||setScope)(e.target.value)}>{!sceneView&&<option value="">All scenes</option>}{scenes.map(s=><option key={s.id} value={s.id}>{sceneLabel(s)}</option>)}</select>}
{!artView&&<select title="Scene opens in" aria-label="Scene opens in" defaultValue={localStorage.scenePreview||'Inspector'} onChange={e=>localStorage.scenePreview=e.target.value}>{['Inspector','Script','Storyboard','SceneFlow'].map(x=><option key={x} value={x}>Scene · {x}</option>)}</select>}
      {!readOnly&&sheetView&&<><button type="button" disabled={!picked.length} onClick={()=>batch62(picked)}>Make task {picked.length||''}</button><button type="button" onClick={()=>parent.qStudio.threadSetup(tab)}>Threads</button></>}
      {specific&&(sheetView||artView)&&<><StageFilter category={tab} doc={doc} value={stageFilter} change={setStageFilter}/><ItemMetadataToggle value={tracking} onChange={setTracking}/></>}
      {sheetView&&specific==='Locations'&&<button type="button" className="sheet-location-cards" aria-pressed={board} onClick={()=>chooseView(board?'sheet':'board')}>Location cards</button>}
      {sheetView&&!sceneView&&!board&&<label>Images<select aria-label="Sheet image size" value={photos?(manualImageSize?'custom':settings.imageSize):'off'} onChange={e=>{
        const size=e.target.value as ImageSize|'off';show(size!=='off')
        if(size!=='off'){
          const widths={...settings.widths};delete widths.Images
          save({...settings,imageSize:size,widths,heights:{},height:defaults.height,fixedRowHeight:false,hidden:settings.hidden.filter(c=>c!=='Images')})
        }
        try{localStorage.setItem('cutroom.sheet.images',size==='off'?'off':'on')}catch{}
      }}>{manualImageSize&&<option disabled value="custom">Custom size</option>}<option value="off">Off</option><option value="fit">Auto size</option><option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option></select></label>}
      {(artView||sheetView&&!sceneView&&!board&&photos)&&<PictureFitControl/>}
      {sheetView&&!sceneView&&!board&&photos&&<select aria-label="Images shown in cells" value={settings.imageCount} onChange={e=>save({...settings,imageCount:e.target.value as Settings['imageCount']})}><option value="primary">Primary image</option><option value="all">All images</option></select>}
      {artView&&<><label>Artwork for<select aria-label="Gallery item" value={selectedGallery?.key||''} onChange={e=>{setGalleryItem(e.target.value);setUploadTarget(e.target.value)}}>
        <option value="">All items</option>{visible.map(a=><option key={a.key} value={a.key}>{String(cell(a,'Item'))}</option>)}</select></label>
        <label>Gallery size<select aria-label="Gallery size" value={galleryScale} onChange={e=>setGalleryScale(e.target.value)}>{['Compact','Comfortable','Large'].map(size=><option key={size} value={size}>{size}</option>)}</select></label></>}
      {(sheetView&&!sceneView||artView)&&<div className="sheet-search-tools">
        <span className="sheet-count">{visible.length} {breakdown?(visible.length===1?'scene':'scenes'):(visible.length===1?'item':'items')}{specific&&tracking.completion&&<CompletionPercent doc={doc} assetKeys={visible.map(row=>row.key)}/>}</span>
        {searchOpen&&<input autoFocus type="search" aria-label="Search production sheet" placeholder={breakdown?'Find a scene or item…':specific==='Props'?'Find prop or location…':specific==='Locations'?'Find location or prop…':'Find an item…'}
          value={search} onChange={e=>filter(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'){filter('');setSearchOpen(false);searchTrigger.current?.focus()}}}/>}
        <button ref={searchTrigger} type="button" className="sheet-search-button" aria-label={searchOpen?'Close sheet search':'Search sheet'} title={searchOpen?'Clear and close search':'Search sheet'} aria-expanded={searchOpen} onClick={()=>{if(searchOpen)filter('');setSearchOpen(!searchOpen)}}>{searchOpen?<X size={16}/>:<Search size={16}/>}</button>
      </div>}
    </div>
    {sheetView&&!sceneView&&!board&&<div className="sheet-format-strip">
    <button type="button" className="sheet-fit-all" aria-pressed={settings.fitAll} onClick={()=>save({...settings,fitAll:!settings.fitAll})}>Fit all information</button>
    <details ref={columnMenu} className="sheet-settings"><summary>Columns</summary><div><label>Row height<SheetMeasure label="Row height" min={22} max={500} value={settings.height} change={height=>save({...settings,fitAll:false,height,fixedRowHeight:true})}/></label>
      {order.map((c,i)=><div className="sheet-column-setting" key={c}><label><input type="checkbox" disabled={c==='Item'} checked={columns.includes(c)} onChange={()=>setColumnVisible(c,!columns.includes(c))}/>{titleOf(c)}</label>
        <details className="sheet-column-format"><summary aria-label={'Format '+titleOf(c)}>Format</summary><div><SheetMeasure key={c==='Images'?settings.imageSize:c} label={titleOf(c)+' width'} min={32} max={1000} value={widthOf(c)} change={width=>save(sized(c,false,width))}/>
        <select aria-label={titleOf(c)+' text alignment'} disabled={readOnly} value={columnAlignment(doc,tab,c,settings.align[c]||'left')} onChange={e=>formatSelection(doc,tab,{kind:'column',column:c},'horizontal',e.target.value as Alignment,[...allKeys],list)}>
          <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
        </select>
        <button type="button" disabled={!i} aria-label={'Move '+titleOf(c)+' left'} onClick={()=>moveColumn(c,-1)}>‹</button>
        <button type="button" disabled={i===order.length-1} aria-label={'Move '+titleOf(c)+' right'} onClick={()=>moveColumn(c,1)}>›</button></div></details></div>)}
      <div><button type="button" onClick={()=>save({...settings,widths:{}})}>Fit column widths</button><button type="button" onClick={()=>save({...settings,heights:{},height:defaults.height,fixedRowHeight:false})}>Fit row heights</button><button type="button" onClick={()=>save(defaults)}>Reset layout</button>
</div></div></details>
    {!readOnly&&<div className="sheet-alignment-tools" role="group" aria-label="Format selection">
      {alignButtons.map(({axis,value,label,Icon})=><button type="button" key={value} aria-label={label} title={selection?label+' · '+selectionLabel:'Select a cell, row or column'} disabled={!selection}
        onClick={()=>applyFormat(axis,value)}><Icon size={15} aria-hidden/></button>)}
      <select aria-label="Selection font" title="Font" disabled={!selection} value={selectedFormat('font','inherit')} onChange={e=>applyFormat('font',e.target.value)}>
        <option value="inherit">Default font</option><option value="Arial, sans-serif">Arial</option><option value="Georgia, serif">Georgia</option><option value="Verdana, sans-serif">Verdana</option><option value="'Courier New', monospace">Courier</option>
      </select>
      <button type="button" aria-label="Bold selection" aria-pressed={selectedFormat('weight')==='700'} title="Bold" disabled={!selection} onClick={()=>applyFormat('weight',selectedFormat('weight')==='700'?'400':'700')}><Bold size={14}/></button>
      {(['color','fill'] as const).map(property=><label key={property} className="sheet-format-color" title={property==='color'?'Text color':'Cell fill'}>{property==='color'?'A':'▧'}<input type="color" aria-label={property==='color'?'Selection text color':'Selection fill color'} disabled={!selection} value={selectedFormat(property,property==='color'?'#303438':'#ffffff')} onChange={e=>applyFormat(property,e.target.value)}/></label>)}
      {selection&&<span title={selectionLabel}>{selectionLabel}</span>}
    </div>}</div>}
    {adding==='column'&&sheetView&&!sceneView&&!board&&!readOnly&&<form ref={columnForm} className="grid-form" onSubmit={e=>{
      e.preventDefault()
      let id=''
      if(colType==='preset'){
        id=order.includes(presetColumn)?presetColumn:order.find(c=>!columns.includes(c))||order.find(c=>c!=='Item')||''
        if(!id)return
        setColumnVisible(id,true);notify(titleOf(id)+' column shown.')
      }else{
        const message=createColumn(doc,colName,colType,colChoices)
        if(message){notify(message);return}
        id=sheetColumns(doc).find(c=>c.label===colName.trim())?.id||''
        notify('Column added.');nameColumn('');setChoices('')
      }
      setAdding('')
      if(id)requestAnimationFrame(()=>{const th=table.current?.querySelector<HTMLElement>('th[data-column="'+CSS.escape(id)+'"]');if(th&&scrollBox.current)scrollBox.current.scrollLeft=th.offsetLeft})
    }}>
      {colType!=='preset'&&<label>Column name<input autoFocus required maxLength={60} value={colName} onChange={e=>nameColumn(e.target.value)}/></label>}
      <label>Column type<select aria-label="Column type" value={colType} onChange={e=>typeColumn(e.target.value as typeof colType)}><option value="preset">Existing column</option><option value="text">Custom text</option><option value="choice">Custom dropdown</option><option value="date">Custom date</option></select></label>
      {colType==='choice'&&<label>Dropdown options<input required placeholder="Draft, Approved, On hold" value={colChoices} onChange={e=>setChoices(e.target.value)}/></label>}
      {colType==='preset'&&<label>Column<select aria-label="Existing column" value={order.includes(presetColumn)?presetColumn:order.find(c=>!columns.includes(c))||order.find(c=>c!=='Item')} onChange={e=>choosePreset(e.target.value)}>{order.filter(c=>c!=='Item').map(id=><option key={id} value={id}>{titleOf(id)}</option>)}</select></label>}
      <button type="submit">{colType==='preset'?'Show column':'Create column'}</button><button type="button" onClick={()=>setAdding('')}>Cancel</button></form>}
    {scene&&!breakdown&&sheetView&&<button className="sheet-scene-preview" type="button" onClick={()=>previewScene(scene.id)}>Preview {sceneLabel(scene)}</button>}
    {notice&&<p className="grid-status" role="status">{notice}</p>}
    <div className="production-scroll-content" ref={scrollBox} tabIndex={0} aria-label="Production rows and artwork">
    {map46&&specific==='Locations'?<div style={{overflow:'auto',maxWidth:920,width:'100%',margin:'auto'}}><Map46 items={[...items.values()]} doc={doc} locked={readOnly}/></div>:view==='team'?<BoardTeam doc={doc} readOnly={readOnly} department={specific}/>:sceneView?(focusScene?<SceneBreakdownView doc={doc} sceneId={focusScene.id} readOnly={readOnly} manage={manage} jump={jump}/>:<p className="ref-empty">Add a scene heading in the sheet to start the breakdown.</p>):view==='mood'||view==='dream'?<DepartmentBoard doc={doc} undoManager={undoManager} category={specific} scene={view==='mood'?'':scene?.id||''} readOnly={readOnly} mode={view}/>:board?<LocationBoard doc={doc} sceneId={scene?.id} locations={visible} readOnly={readOnly}/>:<>
    {!artView&&<>
    {!readOnly&&(checkedRows.length>1||(multi&&checkedRows.length>0))&&<BulkEditor doc={doc} rows={checkedRows} fields={fields} locations={locations} clear={clearSelection} notify={notify}/>}
    {multi&&checkedRows.length===0&&<div className="sheet-select-help">Click rows to select them.<button type="button" disabled={!visible.length} onClick={()=>{check(new Set(visibleKeys));anchor.current=visibleKeys[0]||''}}>Select all visible</button></div>}
      {sheetView&&!sceneView&&<div className="grid-actions">
      {!readOnly&&<><button type="button" className="brightAdd" onClick={()=>beginRow()}>{breakdown?'Add scene':'Add item'}</button>
        {!!insertionKey&&!board&&<button type="button" title="Insert a row above the selection" onClick={()=>beginRow(insertionKey)}>Insert above</button>}
        <button type="button" aria-expanded={adding==='column'} onClick={()=>{if(board)chooseView('sheet');notify('');setAdding(adding==='column'&&!board?'':'column')}}>Add column</button></>}
      {!board&&!readOnly&&<button type="button" title="Select multiple rows, or use Shift and Ctrl / ⌘ when clicking the sheet" aria-pressed={multi} onClick={()=>{if(multi)clearSelection();else setMulti(true)}}>Select rows</button>}
      <button type="button" onClick={()=>exportRows([columns.map(titleOf),...visible.map(a=>columns.map(c=>cell(a,c)))])}>Export sheet CSV</button></div>}
    <input className="sheetPan" aria-label="Scroll columns" type="range" min="0" max="1000" defaultValue="0" onInput={e=>{const v=table.current?.parentElement;if(v)v.scrollLeft=(v.scrollWidth-v.clientWidth)*Number(e.currentTarget.value)/1000}}/>
    <div className="sheet-scroll" onScroll={e=>{const v=e.currentTarget,bar=v.previousElementSibling as HTMLInputElement;if(bar?.classList.contains('sheetPan'))bar.value=String(1000*v.scrollLeft/Math.max(1,v.scrollWidth-v.clientWidth))}}><table onPaste={paste} onCopy={e=>{if(!picked.length||(e.target as Element).closest('input,textarea,[contenteditable=true]'))return;e.preventDefault();e.clipboardData.setData('text/plain',matrix().map(r=>r.join('\t')).join('\n'))}} ref={table} role="grid" aria-label={title} aria-multiselectable="true" style={{tableLayout:'fixed',width:tableWidth,minWidth:tableWidth,'--sheet-image-width':Math.max(18,widthOf('Images')-12)+'px'} as CSSProperties}>
      <colgroup><col style={{width:displayedWidth(40)}}/>{columns.map(c=><col key={c} style={{width:displayedWidth(widthOf(c))}}/>)}{!readOnly&&<col style={{width:displayedWidth(64)}}/>}</colgroup><thead><tr><th scope="col" className="sheet-row-rail sheet-corner"><button type="button" aria-label="Select all rows" title="Select all rows" onClick={()=>{clearSelection();check(new Set(visibleKeys));anchor.current=visibleKeys[0]||''}}>#</button></th>
        {columns.map(c=><th scope="col" key={c} data-column={c} data-selected={activeColumn===c||undefined} data-over={overColumn===c||undefined}
          draggable onDragStart={e=>{if((e.target as Element).closest('[role=separator]')){e.preventDefault();return}
            setDragColumn(c);const category=relations.get(c)||(c==='Item'?specific:'')
            if(category)writeBoardDrag(e.dataTransfer,{key:'@department',department:category,sceneId:scene?.id},doc)
            e.dataTransfer.effectAllowed=category?'copyMove':'move';e.dataTransfer.setData('text/plain',titleOf(c))}}
          onDragOver={e=>{if(dragColumn){e.preventDefault();e.dataTransfer.dropEffect='move';setOverColumn(c)}}}
          onDrop={e=>{if(dragColumn){e.preventDefault();reorder(dragColumn,c);setDragColumn('');setOverColumn('')}}} onDragEnd={()=>{setDragColumn('');setOverColumn('')}}
          onClick={e=>{if(e.target===e.currentTarget)selectColumn(c)}} aria-sort={sort===c?(desc?'descending':'ascending'):'none'} style={{textAlign:columnAlignment(doc,tab,c,settings.align[c]||'left')}}>
          <button type="button" className="sheet-column-title" aria-label={'Select '+titleOf(c)+' column'} title={'Select '+titleOf(c)+' column · Drag to move'} onClick={()=>selectColumn(c)}>{titleOf(c)}</button>{c===summaryColumn&&<SummaryColumnSource doc={doc} readOnly={readOnly}/>}
          {c==='Stage'&&specific&&<StageSetup department={tab} doc={doc} readOnly={readOnly}/>}<button type="button" className="sheet-sort"  aria-label={'Sort by '+titleOf(c)} title={c==='Dialogue lines'?'Spoken lines in the current scene filter. Click to sort.':c==='Scene coverage'?'Share of all screenplay scenes featuring this character. Click to sort.':'Sort by '+titleOf(c)+' · Drag header to move column'} onClick={()=>sortRows(c)}>{sort===c?<span aria-hidden>{desc?'▾':'▴'}</span>:<ArrowDownUp size={12} aria-hidden/>}</button>{resizer(c)}</th>)}{!readOnly&&<th aria-hidden/>}</tr></thead>
      <tbody>{visible.map((a,index)=>{
        const images=rowImages(a),name=String(cell(a,'Item'))
        const rowHeight=imageRowHeight(a.key,images)
        const stage=assetStage(doc,a.key), inherited=inheritedAssetStage(doc,a.key,images[0]?.stage),span=breakdown?byId.get(a.id):undefined
        return <Fragment key={a.key}>{!readOnly&&insertBefore===a.key&&draftRow(a.key)}<tr className={checked.has(a.key)?'sheet-selected':''} aria-label={name} aria-selected={checked.has(a.key)} data-row-key={a.key} draggable
          onPointerDownCapture={e=>{draggedRange.current=false;e.currentTarget.draggable=!!(e.target as Element).closest('.sheet-row-rail,.asset-link-wrap,.sheet-artwork-item,.breakdown-scene-name')&&!e.shiftKey}}
          onDragStart={e=>{
            if(e.defaultPrevented)return
            const target=e.target as Element
            if(target.closest('input,textarea,select,[contenteditable=true]')){e.preventDefault();return}
            if(target.closest('.asset-link-wrap,.sheet-artwork-item'))return
            writeBoardDrag(e.dataTransfer,{key:a.key,sceneId:span?.id||scene?.id},doc)
          }}
          data-auto-height={settings.fitAll||!settings.fixedRowHeight&&!settings.heights[a.key]||undefined} data-checked={checked.has(a.key)||undefined} data-drop={dropTarget===a.key||undefined} tabIndex={0} onKeyDown={e=>rowKeys(e,a.key)}
          onMouseDown={e=>{if((e.shiftKey||e.metaKey||e.ctrlKey)&&!(e.target as Element).closest('input,textarea,[role=separator]'))e.preventDefault()}}
          onClickCapture={e=>{
            if(draggedRange.current){draggedRange.current=false;e.stopPropagation();e.preventDefault();return}
            const clicked=(e.target as Element).closest<HTMLTableCellElement>('td[data-column]')
            if(e.shiftKey&&!multi&&!e.ctrlKey&&!e.metaKey&&activeCell&&clicked&&e.currentTarget.contains(clicked)){
              e.preventDefault();e.stopPropagation();setRangeEnd({row:a.key,column:clicked.dataset.column!});return
            }
            if(checked.has(a.key)&&!e.shiftKey&&(e.target as Element).closest('button,input,select,textarea,.cell-editor'))return
            if(!(e.shiftKey||e.ctrlKey||e.metaKey||multi)||!e.currentTarget.contains(e.target as Node)||(e.target as Element).closest('.sheet-row-rail'))return
            const control=(e.target as Element).closest('button,label,select,[role=button]')
            if(!control||(e.target as Element).closest('input,textarea,[role=separator]'))return
            e.stopPropagation();e.preventDefault();chooseRow(a.key,e.shiftKey,e.ctrlKey||e.metaKey||multi)
          }} onClick={e=>{
            if(e.shiftKey||e.ctrlKey||e.metaKey||multi)chooseRow(a.key,e.shiftKey,e.ctrlKey||e.metaKey||multi)
          }}
          style={{height:rowHeight,'--sheet-row-height':rowHeight+'px'} as CSSProperties}
          onDragOver={e=>{if(!readOnly&&e.dataTransfer.types.includes('Files')){e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='copy';markDrop(a.key)}}}
          onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))markDrop('')}}
          onDrop={e=>{if(!readOnly&&e.dataTransfer.types.includes('Files')){e.preventDefault();e.stopPropagation();markDrop('');void drop(a,Array.from(e.dataTransfer.files))}}}>
          <th scope="row" className="sheet-row-rail" data-selected={checked.has(a.key)||undefined}>
            <button type="button" aria-label={span?'Select '+name:'Select row '+(index+1)+' · '+name} aria-pressed={checked.has(a.key)} onClick={e=>{e.stopPropagation();chooseRow(a.key,e.shiftKey,e.metaKey||e.ctrlKey||multi)}}>{span?span.number:index+1}</button>
            {resizer(a.key,true,rowHeight)}</th>
          {columns.map(c=>{
            const custom=defs.get(c)
            const horizontal=cellAlignment(doc,tab,a.key,c,'horizontal',settings.align[c]||'left'),vertical=cellAlignment(doc,tab,a.key,c,'vertical','middle')
            const selected=activeCell?.row===a.key&&activeCell.column===c,selectedColumn=activeColumn===c
            const inRange=selection?.kind==='range'&&selection.rows.includes(a.key)&&selection.columns.includes(c)
            const font=cellFormat(doc,tab,a.key,c,'font'),ink=cellFormat(doc,tab,a.key,c,'color'),fill=cellFormat(doc,tab,a.key,c,'fill'),weight=cellFormat(doc,tab,a.key,c,'weight')
            return <td role="gridcell" key={c} tabIndex={selected||!selection&&index===0&&c===columns[0]?0:-1} aria-selected={selected||inRange||selectedColumn||checked.has(a.key)}
              data-selected={selected?'cell':inRange?'range':selectedColumn?'column':undefined} data-align={horizontal} data-valign={vertical}
              onPointerDownCapture={e=>{
                if((e.target as Element).closest('.sheet-fill')||e.button!==0||e.ctrlKey||e.metaKey||multi||!e.currentTarget.contains(e.target as Node))return
                if((e.target as Element).closest('input,textarea,select,[contenteditable=true],[role=separator]')){selectCell(a.key,c);return}
                if(e.shiftKey&&activeCell){rangeDrag.current=activeCell;setRangeEnd({row:a.key,column:c});e.preventDefault();return}
                if((e.target as Element).closest('.asset-link-wrap,.sheet-artwork-item,.breakdown-scene-name'))return
                rangeDrag.current={row:a.key,column:c};selectCell(a.key,c)
              }}
              onPointerMove={e=>{
                const start=rangeDrag.current
                if(!start||e.buttons!==1||start.row===a.key&&start.column===c&&!draggedRange.current)return
                if(rangeEnd?.row===a.key&&rangeEnd.column===c)return
                draggedRange.current=true;setRangeEnd({row:a.key,column:c})
              }}
              data-font={font||undefined} data-ink={ink||undefined} data-weight={weight||undefined}
              onFocus={e=>{if(!keepFocusRange.current&&e.target===e.currentTarget)selectCell(a.key,c)}} onClickCapture={e=>{if((e.target as Element).closest('.sheet-fill')||!e.currentTarget.contains(e.target as Node)||e.shiftKey||e.ctrlKey||e.metaKey||multi)return;selectCell(a.key,c)}}
              onKeyDown={e=>moveCell(e,a.key,c)} style={{textAlign:horizontal,verticalAlign:vertical,fontFamily:font||undefined,color:ink||undefined,backgroundColor:fill||undefined,'--cell-font':font||undefined,'--cell-ink':ink||undefined,'--cell-weight':weight||undefined} as CSSProperties} data-column={c} data-manual-width={!settings.fitAll&&settings.widths[c]!==undefined||undefined}>
              <div className="sheet-cell-scroll">{c==='Item'&&span?<SheetEditableText label={'Edit scene heading '+(span.number||span.ordinal)} value={span.heading} readOnly={readOnly} commit={value=>writeHeadingField(doc,a.id,'heading',value)}>
                <button type="button" draggable onDragStart={e=>writeBoardDrag(e.dataTransfer,{key:a.key,sceneId:span?.id||scene?.id},doc)} className="breakdown-scene-name" onClick={()=>previewScene(a.id)}>{span.heading||'Untitled scene'}</button>
              </SheetEditableText>:c===summaryColumn&&span?<SceneSummary compact doc={doc} sceneId={a.id} readOnly={readOnly}/>
              :c==='Time of day'&&span?<SheetEditableText label={'Edit time for scene '+(span.number||span.ordinal)} value={parseSceneHeading(span.heading).time} readOnly={readOnly} commit={v=>writeHeadingField(doc,a.id,'time',v)}/>
              :c==='Item'?<SheetItemName doc={doc} asset={a} sceneId={scene?.id} readOnly={readOnly} open={reveal} rename={next=>keepRenamedRow(a.key,next)}
                duplicate={()=>doc.transact(()=>{
                  const copy=duplicateProductionItem(doc,a,scene?[scene.id]:a.scenes)
                  if(copy)insertSheetRows(doc,tab,nextOrder,[copy],nextOrder[(rank.get(a.key)??-1)+1]||'')
                },editorOrigin)}
                remove={()=>{if(scene)setSheetAppearance(doc,a.key,scene.id,false)
                  else doc.transact(()=>doc.getMap<string>('sheetCells').set(sheetExclusion(a.key,tab),'1'),editorOrigin)
                  notify(scene?'Removed from this scene.':'Removed from this sheet. Add the name again to restore it.')
                }}/>
              :c==='Scenes'?<div className="sheet-scene-chips" onClick={e=>e.stopPropagation()}>{scenes.filter(s=>a.scenes.has(s.id)&&(!scene||s.id===scene.id)).map(s=><SceneAppearance key={s.id} doc={doc} sceneId={s.id} assetKey={a.key} onOpen={id=>previewScene(id,a.key)} compact/>)}
                {!readOnly&&<SheetLinkPicker label={'Edit scenes for '+name} trigger={<>{!a.scenes.size&&'Unassigned'}<ChevronDown size={13}/></>} options={()=>scenes.map(s=>({key:s.id,name:sceneLabel(s),on:a.scenes.has(s.id),manual:sheetAppearanceOverride(doc,a.key,s.id)}))}
                  toggle={(id,on)=>setSheetAppearance(doc,a.key,id,on)} reset={id=>inheritSheetAppearance(doc,a.key,id)}/>}</div>
              :relations.has(c)?<span className="sheet-relations" onClick={e=>e.stopPropagation()}><span className="sheet-links">{related(a,c).map((other,index)=><span className="sheet-link-item" key={other.key}>
                <AssetLink doc={doc} asset={other} sceneId={breakdown?a.id:scene?.id}/>{index<related(a,c).length-1&&<span className="sheet-comma">, </span>}</span>)}
                </span>
                <>{span&&!readOnly?<SheetLinkPicker label={'Edit '+titleOf(c)+' in scene '+(span.number||span.ordinal)}
                  detail={c==='Locations'?<div className="sheet-heading-location"><small>Scene heading location</small><SheetEditableText label={'Edit location in scene '+(span.number||span.ordinal)} value={parseSceneHeading(span.heading).location} readOnly={false} commit={v=>writeHeadingField(doc,a.id,'location',v)}/></div>:undefined}
                  options={()=>[...items.values()].filter(v=>v.category===relations.get(c)).map(v=>({key:v.key,name:presentationName(v.name),on:v.scenes.has(a.id),manual:sheetAppearanceOverride(doc,v.key,a.id)}))}
                  toggle={(key,on)=>setSheetAppearance(doc,key,a.id,on)} reset={key=>inheritSheetAppearance(doc,key,a.id)}
                  create={names=>addSheetNames(doc,relations.get(c)!,names,a.id)}/>:
                 !readOnly&&(c==='Locations'||a.category==='Locations')&&<SheetLinkPicker label={'Edit '+titleOf(c).toLowerCase()+' for '+name}
                   options={()=>{const active=new Set(related(a,c).map(v=>v.key));return [...items.values()].filter(v=>v.category===relations.get(c)).map(v=>({key:v.key,name:presentationName(v.name),on:active.has(v.key),manual:Boolean(itemLocationOverride(doc,c==='Locations'?a.key:v.key,c==='Locations'?v.key:a.key))}))}}
                   toggle={(key,on)=>setPropLocation(doc,c==='Locations'?a.key:key,c==='Locations'?key:a.key,on?'add':'remove')}
                   reset={key=>setPropLocation(doc,c==='Locations'?a.key:key,c==='Locations'?key:a.key,'script')}
                   create={names=>doc.transact(()=>names.forEach(v=>{const key=addSheetItem(doc,relations.get(c)!,v,'');if(key)setPropLocation(doc,c==='Locations'?a.key:key,c==='Locations'?key:a.key,'add')}),editorOrigin)}/>}</>
              </span>
              :c==='Images'&&photos&&images.length?<SheetPictureStack images={images} show={stackCount()} name={name} openGallery={()=>gallery(a.key)}
                thumbnail={image=><SheetImage sceneId={span?.id||scene?.id} doc={doc} image={image} owner={items.get(image.owner)?.name||name} readOnly={readOnly} onMeasure={measuredImage}/>}/>
              :c==='Images'?photos&&!readOnly?<label className="sheet-attach-image" title={'Attach image to '+name} onClick={e=>e.stopPropagation()}><ImagePlus size={15}/>
                <input type="file" capture={new URLSearchParams(parent.location.search).get('mode')==='organizer'?'environment':undefined} aria-label={'Attach image to '+name} accept={imageAccept} multiple onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value='';void drop(a,files)}}/></label>:null:c==='Stage'?stagesEnabled(doc,stageField(doc,a.key))&&<SheetChoice doc={doc} field={stageField(doc,a.key)} title="Stage" label={'Stage for '+name} value={stage} inherited={inherited} clearSelected={!doc.getMap('sheetStages').has(a.key)}
                placeholder="" options={sheetChoices(doc,stageField(doc,a.key))} readOnly={readOnly} change={v=>apply(a.key,c,v)}/>
              :c==='Threads'?<><button onClick={()=>parent.qStudio.jumpItem(a.key,'Messages')}>#{parent.qStudio.threads(a.key).join(' #')||'Discuss'}</button>{!readOnly&&<button title="Edit threads" onClick={()=>parent.qStudio.editThreads(a.key)}>＋</button>}</>
              :c==='Task'?<button className="make62" onPointerDown={e=>e.stopPropagation()} onClick={()=>parent.qStudio.related(a.key).length||readOnly?parent.qStudio.taskPanel(a.key):batch62(targets(a.key))}>{parent.qStudio.related(a.key)[0]?.title||(readOnly?'Tasks':'Make task')}</button>
              :!readOnly&&['Start date','Due date'].includes(c)?<button onClick={()=>parent.qStudio.dates(cellValue(doc,a.key,'Start date'),cellValue(doc,a.key,'Due date'),(s,d)=>doc.transact(()=>targets(a.key).forEach(k=>{write(k,'Start date',s);write(k,'Due date',d)}),editorOrigin),c==='Start date'?'start':'due')}>{cellValue(doc,a.key,c)?new Date(cellValue(doc,a.key,c)+'T12:00').toLocaleDateString('en-US',{month:'short',day:'numeric'}):'+ '+c}</button>
              :custom?.type==='choice'?<SheetChoice doc={doc} field={c} title={custom.label} label={custom.label+' for '+name} value={cellValue(doc,a.key,c)}
                placeholder="" options={custom.choices} readOnly={readOnly} change={v=>apply(a.key,c,v)}/>
              :custom&&!readOnly?<div className="cell-editor" onClick={e=>e.stopPropagation()}>
                <TextCell date={custom.type==='date'} label={custom.label+' for '+name} value={c==='Description'?itemDescription(doc,a.key):cellValue(doc,a.key,c)} commit={v=>apply(a.key,c,v)}/></div>
              :String(cell(a,c))}</div>{!readOnly&&(selected||inRange)&&a.key===picked.at(-1)&&c===gridCols.at(-1)&&<button type="button" aria-label="Drag to fill" className="sheet-fill" onPointerDown={beginFillDrag} onClick={e=>e.stopPropagation()}/>}</td>
          })}{!readOnly&&<td className="sheet-spare-cell"/>}</tr></Fragment>})}</tbody>{!readOnly&&!visibleKeys.includes(insertBefore)&&<tfoot>{draftRow()}</tfoot>}</table>
      {!visible.length&&<p className="ref-empty">{breakdown?'No scenes match this view.':'No items match this sheet.'}</p>}</div></>}
    {artView&&!displayedArt.length&&<p className="ref-empty">{selectedGallery?'No artwork attached to '+selectedGallery.name+'.':'No artwork attached to the items in this view.'}</p>}
    {(artView||photos)&&displayedArt.length>0&&<GalleryElement {...(!artView?{open:true}:{'aria-label':'Concept art board'})} className="sheet-art" data-board={artView||undefined} data-gallery-size={artView?galleryScale:'Compact'}>
      {!artView&&<summary>{specific?departmentLabel(doc,specific):'Scene'} gallery <small>{art.length}</small></summary>}
      <div className="sheet-gallery-grid">{displayedArt.map(({a,image})=><figure key={image.id} onClickCapture={()=>caption(image.id)} draggable onDragStart={e=>{if(!(e.target as Element).closest('input,textarea,[contenteditable=true]'))writeBoardDrag(e.dataTransfer,{key:a.key,sceneId:scene?.id},doc)}}>
        <SheetImage sceneId={scene?.id} doc={doc} image={image} owner={displayAssetName(a.category,a.name)} readOnly={readOnly} gallery/>
        <figcaption>{!artView&&image.title&&<span>{image.title}</span>}
          <span className="sheet-art-byline"><AssetLink doc={doc} asset={a} sceneId={scene?.id}>{presentationName(displayAssetName(a.category,a.name))}</AssetLink><span>{image.stage}</span></span>

        </figcaption></figure>)}</div>
      {!artView&&<button type="button" className="sheet-gallery-open" onClick={()=>gallery()}>Open gallery</button>}
      {artView&&caption46&&displayedArt.some(r=>r.image.id===caption46)&&<aside style={{position:'sticky',bottom:0,background:'white',padding:10,marginLeft:'auto',width:'min(100%,320px)',boxShadow:'0 2px 12px #19393722'}}><button style={{float:'right'}} onClick={()=>caption('')}>×</button><ArtCaption doc={doc} imageId={caption46} readOnly={readOnly}/></aside>}
    </GalleryElement>}
    {artView&&!readOnly&&visible.length>0&&<div className="sheet-art-add">
      {!selectedGallery&&<label>Attach artwork to<select aria-label="Artwork item" value={visible.some(a=>a.key===uploadTarget)?uploadTarget:visible[0].key} onChange={e=>setUploadTarget(e.target.value)}>
        {visible.map(a=><option key={a.key} value={a.key}>{String(cell(a,'Item'))}</option>)}</select></label>}
      <label className="ref-upload">Add images<input aria-label="Add production artwork" type="file" multiple accept={imageAccept}
        onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value='';void drop(selectedGallery||visible.find(a=>a.key===uploadTarget)||visible[0],files)}}/></label></div>}
    </>}
    {sheetExport}
    {children}</div>
  </section>
}

