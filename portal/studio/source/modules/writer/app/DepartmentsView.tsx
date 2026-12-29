import {summaryDocuments,summarySections,matchSummarySection} from './summaryDocuments'
'use client'
import {sceneMaterial,sceneSynopsis} from './sceneSynopsis'
import {word45} from './breakdown45'
import {useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from 'react'
import type {CSSProperties,DragEvent} from 'react'
import {BookOpen,ChevronDown,Columns3,EyeOff,GalleryVerticalEnd,GripVertical,Image as Picture,PanelsTopLeft,Plus,Table2} from 'lucide-react'
import type * as Y from 'yjs'
import {screenplayLayout,type SceneSpan} from './sceneLayout'
import {assetCover,imagesFor,visualInventory,type VisualAsset} from './visualAssets'
import {attachDepartmentPictures,availableDepartmentTarget,type DepartmentPictureTarget as Target} from './departmentPictures'
import {boardDragType,writeBoardDrag} from './projectBoardDrag'
import {InspectorAssetItem,InspectorListViewControl} from './InspectorListView'
import {PictureFitControl} from './PictureFitControl'
import {ImageThumb} from './ImageViewer'
import {attachFiles,imageAccept} from './VisualDetails'
import {CompletionPercent,ItemMetadataToggle,StageFilter,useItemMetadataVisibility} from './ProductionItemTracking'
import {RapidListInput} from './RapidListInput'
import {presentationName} from './assetNames'
import {addSheetNames} from './sheetAppearance'
import {addSheetItem,matchesStageFilter} from './sheetData'
import {attachDreamReferences,dreamReferencesFor,renameDreamReference,type DreamReference} from './dreamReferences'
import Paper,{SceneManuscript,type PaperHandle,type DepartmentManuscript} from './Paper'
import {DepartmentWritingTools,type BoardWriting} from './DepartmentWritingTools'
import {makePopup,popupAssets} from './PassageActions'
import {activeDepartments,departmentName} from './departments'
import {DepartmentColorButton} from './DepartmentColorButton'
import {useDepartmentDrag} from './useDepartmentDrag'
import type {TagVisibility} from './scriptTags'
import {departmentColor} from './departmentColors'
import {SizeHandle,HiddenSeam} from './DepartmentHandles'
import {readDepartmentLayout,departmentLabel as defaultLabel,defaultDepartment,productionColumn,dreamColumn,hiddenAfter,moveDepartment,scriptColumn,type DepartmentLayout} from './departmentLayout'
import {SceneProduction} from './SceneProduction'
import {BreakdownResize} from './BreakdownResize'
import {PackedDepartmentScene} from './PackedDepartmentScene'
import {DepartmentSymbol} from './TagDepartmentSymbol'
import {sceneCover} from './sceneCover'
import './departments.css'

type Props={writing?:BoardWriting;doc:Y.Doc;readOnly:boolean;project:string;activeScene?:string;showTags?:TagVisibility;onSceneInfo:(id:string)=>void;openScript:(id:string)=>void}
function label(doc:Y.Doc,category:string){
  if(category===productionColumn)return "Production"
  const alias=departmentName(doc,category)
  return alias===category?defaultLabel(category):alias
}
function DreamItem({doc,refImage,pictures,readOnly,compact=false,hideName=false}:{doc:Y.Doc;refImage:DreamReference;pictures:boolean;readOnly:boolean;compact?:boolean;hideName?:boolean}){
  const [editing,setEditing]=useState(false)
  return <div className="dept-asset" data-compact={compact||undefined} draggable={!editing} onDragStart={e=>writeBoardDrag(e.dataTransfer,{key:'@dream',imageId:refImage.id,sceneId:refImage.scene||undefined},doc)}>{pictures&&<div className="dept-photos"><ImageThumb fullscreenCorner hover={false} image={refImage} label={'Examine '+refImage.name}/></div>}
    {editing&&!readOnly?<input autoFocus aria-label="Reference name" defaultValue={refImage.name} onBlur={e=>{if(e.currentTarget.value.trim())renameDreamReference(doc,refImage.id,e.currentTarget.value.trim());setEditing(false)}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){e.currentTarget.value=refImage.name;e.currentTarget.blur()}}}/>:
      <button type="button" className="dept-dream-name" hidden={hideName} disabled={readOnly} title={readOnly?refImage.name:'Edit reference name'} onClick={()=>setEditing(true)}>{presentationName(refImage.name)}</button>}
    {!compact&&refImage.category&&<small className="dept-dream-scope">{label(doc,refImage.category)}</small>}</div>
}
export function DepartmentsView({doc,writing,project,readOnly,activeScene,showTags,onSceneInfo,openScript}:Props){
  const [metadata,showMetadata]=useItemMetadataVisibility(),[stageFilter,setStageFilter]=useState('')
  const editor=useRef<PaperHandle>(null)
  const grid=useRef<HTMLDivElement>(null),menu=useRef<HTMLDivElement>(null),id=useId()
  const [showSummary,toggleSummary]=useState(true),[boxHeight,sizeBox]=useState(76),[emptyBoxes,addBoxes]=useState(0),[namesOn,setNames]=useState(true),[boxTitle,renameBox]=useState('Notes')
  const [pic45,pics45]=useState(0)
  const [pages,setPages]=useState(false),[mono,setMono]=useState(false),[include,setInclude]=useState(false),[blanks,setBlanks]=useState(true)
  const [open,setOpen]=useState(false),[prefs,setPrefs]=useState(()=>readDepartmentLayout(project)),[status,setStatus]=useState('')
  const [cell,setCell]=useState(''),[over,setOver]=useState('')
  const moving=useRef(''),[insertion,setInsertion]=useState<{column:string;after:boolean}|null>(null)
  const fileInput=useRef<HTMLInputElement>(null),fileTarget=useRef<Target|null>(null),editableDoc=useRef<Y.Doc|null>(readOnly?null:doc)
  useLayoutEffect(()=>{editableDoc.current=readOnly?null:doc;return()=>{editableDoc.current=null}},[doc,readOnly])
  const canEdit=()=>editableDoc.current===doc&&!doc.isDestroyed
  const [generation,bump39]=useState(0)
  useLayoutEffect(()=>{const changed=()=>bump39(n=>n+1);doc.on('update',changed);return()=>{doc.off('update',changed)}},[doc])
  const inv=useMemo(()=>visualInventory(doc),[doc,generation]),layout=useMemo(()=>screenplayLayout(doc),[doc,generation]),scenes=layout.scenes
  const treatment=pages&&showSummary?summaryDocuments(doc).find(d=>d.treatment):undefined
  const summaries=treatment?summarySections(treatment):[]
  const registered=Array.from(doc.getMap<string>('breakdownCategories').values())
  const used=useMemo(()=>new Set([...inv.items.values()].filter(a=>a.category!=='Scene'&&a.scenes.size).map(a=>a.category)),[inv])
  const active=[productionColumn,...activeDepartments(doc),dreamColumn]
  const all=[...new Set([...prefs.order,...active])].filter(c=>active.includes(c))
  if(!prefs.order.includes(productionColumn)){
    all.splice(all.indexOf(productionColumn),1)
    all.splice(all.indexOf(prefs.productionAfter||'')+1,0,productionColumn)
  }
  const shown=all.filter(c=>prefs.visibility[c]??defaultDepartment(c,registered,used)),seams=hiddenAfter(all,shown,prefs.visibility)
  const dreamByScene=new Map<string,DreamReference[]>()
  for(const ref of dreamReferencesFor(doc)){const list=dreamByScene.get(ref.scene)||[];list.push(ref);dreamByScene.set(ref.scene,list)}
  function update(patch:Partial<DepartmentLayout>){
    const next={...prefs,...patch};setPrefs(next)
    try{localStorage.setItem('cutroom.departmentLayout.'+project,JSON.stringify(next))}catch{}
  }
  function visibility(names:string[],visible:boolean){
    const next={...prefs.visibility};for(const c of names)next[c]=visible;update({visibility:next})
  }
  useEffect(()=>{
    if(!cell&&!open)return
    const outside=(e:PointerEvent)=>{if(!menu.current?.contains(e.target as Node))setOpen(false);if(!(e.target as HTMLElement).closest('.dept-cell-tools'))setCell('')}
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){setCell('');setOpen(false)}}
    window.addEventListener('pointerdown',outside);window.addEventListener('keydown',key)
    return()=>{window.removeEventListener('pointerdown',outside);window.removeEventListener('keydown',key)}
  },[open,cell])
  const scriptCards=['scriptCards','packed'].includes(prefs.mode),board=!scriptCards,packed=scriptCards
  const withPictures=packed?prefs.itemView!=='names':prefs.pictures
  const hiddenItems=new Set(prefs.hiddenItems)
  const [chosenScene,chooseScene]=useState('')
  useEffect(()=>{if(activeScene)chooseScene(activeScene)},[activeScene])
  const selectedScene=scenes.find(s=>s.id===chosenScene)||scenes.find(s=>s.id===activeScene)||scenes[0]
  function visibleItem(key:string,on:boolean){
    const next=new Set(prefs.hiddenItems)
    if(on)next.delete(key);else next.add(key)
    update({hiddenItems:[...next]})
  }
  const [entryKey,openEntry]=useState('')
  function reorder(from:string,to:string,after:boolean){update({order:moveDepartment(all,from,to,after)})}
  const beginDrag=useDepartmentDrag(grid,reorder)
  function trackStyle(c:string,i:number){return {'--dept-color':departmentColor(doc,c),transform:'var(--dept-shift-'+i+',none)'} as CSSProperties}
  function header(c:string,i:number){
    const isScript=c===scriptColumn,folder=!isScript&&c!==dreamColumn&&c!==productionColumn
    const widthVariable='--dept-c'+i
    function size(value:number|null,commit:boolean){
      const el=grid.current;if(!el)return
      if(!commit&&value!==null){el.style.setProperty(widthVariable,value+'px');return}
      const widths={...prefs.widths};if(value===null){delete widths[c];el.style.removeProperty(widthVariable)}else widths[c]=value
      update({widths})
    }
    const saved=prefs.widths[c]
    return <div key={c} role="columnheader" data-col-index={i} aria-colindex={i+1} data-dept-track={isScript?undefined:i} data-column-name={isScript?undefined:c} draggable={folder}
      data-insertion={insertion?.column===c?(insertion.after?'after':'before'):undefined}
      onDragStart={e=>{
        if(!folder||(e.target as Element).closest('button,[role=separator]')){e.preventDefault();return}
        moving.current=c;writeBoardDrag(e.dataTransfer,{key:'@department',department:c,...(stageFilter?{stageFilter}:{})},doc);e.dataTransfer.effectAllowed='copyMove'
      }} onDragOver={e=>{
        if(!moving.current||isScript||!e.dataTransfer.types.includes(boardDragType))return
        e.preventDefault();e.dataTransfer.dropEffect='move'
        const rect=e.currentTarget.getBoundingClientRect(),after=e.clientX>rect.left+rect.width/2
        setInsertion(prev=>prev?.column===c&&prev.after===after?prev:{column:c,after})
      }} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setInsertion(null)}}
      onDrop={e=>{
        const source=moving.current
        if(!source||isScript)return
        e.preventDefault();e.stopPropagation()
        const rect=e.currentTarget.getBoundingClientRect();reorder(source,c,e.clientX>rect.left+rect.width/2)
        moving.current='';setInsertion(null)
      }} onDragEnd={()=>{moving.current='';setInsertion(null)}} style={isScript?undefined:trackStyle(c,i)} className={'dept-heading-cell'+(isScript?' is-script':'')}>
      {!isScript&&<><DepartmentColorButton doc={doc} category={c} label={label(doc,c)} readOnly={readOnly}/>
        <button type="button" className="dept-col-drag" title={'Drag '+label(doc,c)+'; Alt + arrow keys to reorder'} aria-label={'Move '+label(doc,c)+' column'} onPointerDown={e=>beginDrag(e,c)}
          onKeyDown={e=>{const d=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0,other=shown[shown.indexOf(c)+d];if(e.altKey&&d&&other){e.preventDefault();reorder(c,other,d===1)}}}><GripVertical size={13}/></button></>}
      <span className={isScript?undefined:'dept-col-name'} title={isScript?undefined:folder?'Drag to reorder or add '+label(doc,c)+' to the Moodboard':'Drag to reorder'} onPointerDown={isScript?undefined:e=>{if(!folder||e.pointerType==='touch')beginDrag(e,c)}}>{label(doc,c)}</span>
      {folder&&metadata.completion&&<CompletionPercent doc={doc} assetKeys={scenes.flatMap(scene=>departmentItems(scene.id,c).map(item=>item.key))}/>}
      {!isScript&&<button type="button" className="dept-hide" aria-label={'Hide '+label(doc,c)} title={'Hide '+label(doc,c)} onClick={()=>visibility([c],false)}><EyeOff size={14}/></button>}
      <SizeHandle axis="width" label={label(doc,c)+' column'} measure={()=>grid.current?.querySelector<HTMLElement>('[data-col-index="'+i+'"]')?.offsetWidth||saved||210} resize={size}/>
      {seams[c]?.length>0&&<HiddenSeam names={seams[c]} restore={()=>visibility(seams[c],true)}/>}
    </div>
  }
  async function attach(target:Target,files:File[]){
    const current=()=>canEdit()&&availableDepartmentTarget(doc,target)
    if(!current()||!files.length)return
    setStatus('Adding pictures…')
    let count=0;const failed:string[]=[]
    try{
      if(target.reference||target.category===dreamColumn){
        const r=await attachDreamReferences(doc,target.category===dreamColumn?'':target.category,target.scene,files,undefined,current);count=r.count;failed.push(...r.failed)
      }else for(const file of files){
        if(!current())break
        const name=file.name.replace(/\.[^.]+$/,'').trim()||'Untitled item'
        const result=await attachFiles(doc,()=>{if(!current())throw Error('The destination is no longer editable.')
          const owner=target.owner||addSheetItem(doc,target.category,name,target.scene);if(!owner)throw Error('Could not create an item from '+file.name);return owner},[file])
        count+=result.count;failed.push(...result.failed)
      }
      if(canEdit())setStatus(failed.length?'Added '+count+'. Could not read '+failed.join(', ')+'.':'')
    }catch(err){if(canEdit())setStatus(err instanceof Error?err.message:'Could not add pictures.')}
  }
  const accepts=(data:DataTransfer)=>data.types.includes('Files')||data.types.includes(boardDragType)
  function drop(e:DragEvent,target:Target){
    const data=e.dataTransfer
    if(!accepts(data))return
    e.preventDefault();e.stopPropagation();setOver('')
    if(!canEdit()||!availableDepartmentTarget(doc,target))return
    if(data.types.includes(boardDragType)){
      const count=attachDepartmentPictures(doc,data,target)
      setStatus(count?'':'No new project pictures to attach.')
    }else if(data.files?.length)void attach(target,Array.from(data.files))
  }
  function browse(target:Target){fileTarget.current=target;setCell('');fileInput.current?.click()}
  function allow(e:DragEvent,key:string){
    if(!accepts(e.dataTransfer))return
    e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect=readOnly?'none':'copy'
    if(canEdit())setOver(key)
  }
  function item(a:VisualAsset,scene:string){
    const sceneArt=a.category==='Scene',art=imagesFor(doc,a.key)
    const key=JSON.stringify([scene,a.category,a.key])
    return <div key={a.key} draggable onDragStart={e=>{
      if((e.target as HTMLElement).closest('input,textarea,.production-item-metadata,.item-row-options')||(e.target as HTMLElement).isContentEditable){e.preventDefault();return}
      const imageId=(e.target as HTMLElement).closest<HTMLElement>('[data-board-image]')?.dataset.boardImage
      e.stopPropagation();writeBoardDrag(e.dataTransfer,{key:a.key,imageId,sceneId:scene},doc)
    }} data-compact={packed||undefined} className={'dept-asset'+(withPictures&&art.length?' has-images':'')} data-drop={over===key||undefined} onDragOver={e=>allow(e,key)} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setOver('')}} onDrop={e=>drop(e,{scene,category:a.category,owner:a.key})}>
      {sceneArt?<span className="dept-art-label">Scene artwork</span>:
        <InspectorAssetItem doc={doc} tracking asset={a} sceneId={scene} mode={packed?prefs.itemView:'names'} readOnly={readOnly}/>}
      {!packed&&withPictures&&art.length>0&&<div className="dept-photos">{art.map((ref,index)=><span key={ref.id} draggable data-board-image={ref.id} data-cover={!index||undefined} className="dept-picture-item"><ImageThumb fullscreenCorner hover={false} image={ref} label={'Examine '+(ref.title||ref.name||a.name)+' · '+presentationName(a.name)}/></span>)}</div>}

    </div>
  }
  function cellTools(key:string,target:Target,number:string|number){
    if(readOnly)return null
    const isDream=target.category===dreamColumn
    return <div className="dept-entry-bar">
      {!isDream&&<RapidListInput label={'Add '+label(doc,target.category)+' item to scene '+number} placeholder={target.category==='Cast'?'Add character…':'Add item…'}
        submit={names=>{
          if(!canEdit()||!availableDepartmentTarget(doc,target))return
          const input=document.activeElement
          addSheetNames(doc,target.category,names,target.scene)
          requestAnimationFrame(()=>{
            if(!input?.isConnected||document.activeElement!==input)return
            const viewport=grid.current?.closest<HTMLElement>('.dept-scroll')
            if(!viewport)return
            const delta=input.getBoundingClientRect().bottom-viewport.getBoundingClientRect().bottom+5
            if(delta>0)viewport.scrollTop+=delta
          })
        }}/>}
      <div className="dept-cell-tools"><button type="button" className="dept-cell-add" title={'Add pictures to '+label(doc,target.category)} aria-label={'Add pictures to '+label(doc,target.category)+' in scene '+number} aria-expanded={cell===key} onClick={()=>setCell(cell===key?'':key)}><Picture size={14}/></button>
      {cell===key&&<div className="dept-cell-menu">
        {!isDream&&<button type="button" onClick={()=>browse(target)}>Add item pictures</button>}
        <button type="button" onClick={()=>browse({...target,reference:true})}>Add dream references</button>
      </div>}</div></div>
  }
  const tracks=[scriptColumn,...shown],vars:Record<string,string>={}
  tracks.forEach((c,i)=>{const n=prefs.widths[c];if(n)vars['--dept-c'+i]=n+'px'})
  function track(c:string,i:number){const size='var(--dept-c'+i+',var('+(c===scriptColumn?'--dept-script':'--dept-width')+'))';return c===scriptColumn?'min('+size+',78cqw)':size}
  const cachedCovers=new Map(),stageHits=new Map(),groupCache=new Map()
  function covered(key:string){if(!cachedCovers.has(key))cachedCovers.set(key,!!assetCover(doc,key));return cachedCovers.get(key)}
  function departmentItems(scene:string,category:string){
    if(category===dreamColumn)return []
    if(!groupCache.has(scene)){
      const groups=new Map()
      for(const item of inv.byScene.get(scene)||[]){
        if(packed&&hiddenItems.has(item.key))continue
        if(!stageHits.has(item.key))stageHits.set(item.key,matchesStageFilter(doc,item.key,stageFilter))
        if(!stageHits.get(item.key))continue
        const add=(k:string)=>{if(!groups.has(k))groups.set(k,[]);groups.get(k).push(item)}
        add(item.category)
        if(!packed&&item.category==='Scene'&&covered(item.key))add('Art')
      }
      for(const values of groups.values())values.sort((a,b)=>(withPictures?Number(covered(b.key))-Number(covered(a.key)):0)||a.name.localeCompare(b.name))
      groupCache.set(scene,groups)
    }
    return groupCache.get(scene).get(category)||[]
  }
  function renderDepartment(scene:string,num:string|number,c:string,items:VisualAsset[],colIndex:number){
    const sizeKey=JSON.stringify([scene,c]),width=prefs.cardWidths?.[sizeKey]||prefs.cardWidth
    const cardStyle={...trackStyle(c,colIndex+1),'--item-width':width+'px'} as CSSProperties
    const handle=packed&&<BreakdownResize label={label(doc,c)} width={width} save={v=>update({cardWidths:{...prefs.cardWidths,[sizeKey]:v}})}/>
    if(c===productionColumn)return <div className="dept-cell production-progress-card" key={c} role={packed?'group':'cell'} aria-label={'Production in scene '+num} contentEditable={false} data-board-ui="" style={cardStyle} data-dept-track={packed?undefined:colIndex+1}>
      <div className="dept-cell-card">{packed&&<header className="packed-card-heading"><h4>Production</h4><select aria-label="Production card position" value={all.indexOf(c)} onChange={e=>{const target=all[Number(e.target.value)];reorder(c,target,Number(e.target.value)>all.indexOf(c))}}>{all.map((k,i)=><option key={k} value={i}>{i+1}</option>)}</select></header>}
      <SceneProduction doc={doc} members={inv.byScene.get(scene)||[]} categories={activeDepartments(doc)}/></div>{handle}</div>
    const key=JSON.stringify([scene,c]),target={category:c,scene},dream=c===dreamColumn
    const name=label(doc,c)
    return <div contentEditable={false} data-board-ui="" role={packed?'group':'cell'} aria-label={name+' in scene '+num} data-dept-track={packed?undefined:colIndex+1} style={cardStyle} className={'dept-cell'+(over===key?' drop-over':'')+(dream?' is-dream':'')} key={c}
      onDragOver={e=>allow(e,key)} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setOver('')}} onDrop={e=>drop(e,target)}>
      <div className="dept-cell-card" draggable={!dream&&items.length>0} onPointerDownCapture={e=>{
        e.currentTarget.draggable=!dream&&items.length>0&&!(e.target as Element).closest('input,textarea,select,.dept-entry-bar')
      }} title={!dream&&items.length?'Drag '+name+' from this scene':undefined} onDragStart={e=>{
        if(dream||!items.length||e.target!==e.currentTarget&&(e.target as HTMLElement).closest('.dept-asset,input,button'))return
        writeBoardDrag(e.dataTransfer,{key:'@department',department:c,sceneId:scene,...(stageFilter?{stageFilter}:{})},doc)
      }}>
        {packed&&<header className="packed-card-heading"><DepartmentSymbol doc={doc} category={dream?'Dream board':c} size={14}/><h4>{name}</h4>{metadata.completion&&!dream&&<CompletionPercent doc={doc} assetKeys={items.map(a=>a.key)}/>}
          {!readOnly&&<button type="button" className="packed-add" aria-label={'Add to '+name+' in scene '+num} aria-expanded={dream?undefined:entryKey===key}
            onClick={()=>{if(dream)browse(target);else openEntry(entryKey===key?'':key)}}><Plus size={14}/></button>}</header>}
        {!packed&&metadata.completion&&!dream&&items.length>0&&<div className="dept-cell-progress"><CompletionPercent doc={doc} assetKeys={items.map(a=>a.key)}/></div>}
        <div className="dept-cell-list">{dream?(dreamByScene.get(scene)||[]).filter(ref=>!packed||!hiddenItems.has('@dream/'+ref.id)).map(ref=><DreamItem key={ref.id} doc={doc} refImage={ref} pictures={withPictures} compact={packed} hideName={packed&&prefs.itemView==='pictures'} readOnly={readOnly}/>):items.map(a=>item(a,scene))}</div>
        {(!packed||key===entryKey)&&cellTools(key,target,num)}
      </div>{handle}
    </div>
  }
  function renderPacked(renderScene?:DepartmentManuscript){
    const selected=scriptCards&&prefs.scriptRange==='scene'?(selectedScene?[selectedScene]:[]):scenes
    const openingRows=scriptCards&&prefs.scriptRange==='full'?layout.pages.flat().filter(row=>!layout.sceneFor.has('entry' in row?row.entry.id:row.columns[0][0].id)):[]
    const manuscript=(scene:SceneSpan)=>renderScene?renderScene(scene):<SceneManuscript doc={doc} scene={scene} showTags={showTags} onInspect={()=>{if(scene.id)onSceneInfo(scene.id)}} onOpenScript={openScript}/>
    if(prefs.favorScript){
      const map=new Map(scenes.map(s=>[s.id,s]))
      return <div ref={grid} className="fav45">{layout.pages.map((page,i)=>{
        const runs=[]
        for(const row of page){
          const id=layout.sceneFor.get('entry' in row?row.entry.id:row.columns[0][0].id)||''
          if(prefs.scriptRange==='scene'&&selectedScene?.id!==id)continue
          if(runs.at(-1)?.id!==id)runs.push({id,rows:[]})
          runs.at(-1).rows.push(row)
        }
        return runs.length>0&&<section key={i}><small contentEditable={false}>Page {layout.labels[i]}</small>{runs.map(({id,rows})=>{
          const scene=map.get(id)||{id:'',number:'',heading:'Opening',length:0}
          return <div key={id} className="run45" data-dept-scene={id}><div className="breakdown-manuscript-column">{manuscript({...scene,rows,firstLabel:layout.labels[i],lastLabel:layout.labels[i]})}</div><div contentEditable={false} className="cards45">{id&&shown.filter(c=>c!==scriptColumn).map((c,j)=>{
            const items=departmentItems(id,c)
            return (items.length||c===productionColumn||c===dreamColumn&&dreamByScene.get(id)?.length)?<div key={c}><strong>{label(doc,c)}</strong>{renderDepartment(id,scene.number,c,items,j)}</div>:null
          })}</div></div>
        })}</section>
      })}</div>
    }
    return <div ref={grid} className={scriptCards?'breakdown-script-cards':'dept-packed-scenes'}>
      {openingRows.length>0&&<div className="breakdown-script-scene"><div className="breakdown-manuscript-column">{manuscript({id:'',number:'',heading:'Opening',rows:openingRows,firstLabel:'1',lastLabel:'1',length:0})}</div></div>}
      {selected.map(scene=>{
        const num=scene.number||scenes.indexOf(scene)+1
        const groups=shown.map(c=>({c,items:departmentItems(scene.id,c)})).filter(({c,items})=>c===productionColumn|| (c===dreamColumn?dreamByScene.get(scene.id)?.some(ref=>!hiddenItems.has('@dream/'+ref.id)):items.length))
        const order=groups.map(g=>g.c)
        const cards=groups.map(({c,items},i)=>renderDepartment(scene.id,num,c,items,i))
        return <PackedDepartmentScene cardWidth={prefs.cardWidth} key={scene.id} scene={scene} number={num} selected={activeScene===scene.id} inspect={()=>onSceneInfo(scene.id)} manuscript={scriptCards?manuscript(scene):undefined} asList={prefs.cardList}
          cover={prefs.sceneCovers?sceneCover(doc,scene.id):undefined} categoryIds={order}>
          {cards}
        </PackedDepartmentScene>
      })}
    </div>
  }
  function renderGrid(renderScene?:DepartmentManuscript){
    return <div ref={grid} role="table" aria-label="Department breakdown by scene" className="dept-grid" style={{...vars,gridTemplateColumns:tracks.map(track).join(' ')} as CSSProperties}>
      <div contentEditable={false} data-board-ui="" role="row" className="dept-header">{tracks.map(header)}</div>
      {scenes.map((scene,index)=>{
        const num=scene.number||index+1
        const rowEl=()=>grid.current?.querySelector<HTMLElement>('[data-dept-scene="'+CSS.escape(scene.id)+'"]')
        const heights=prefs.heights
        return <div key={scene.id} role="row" className="dept-row" data-sized={heights[scene.id]?true:undefined} data-dept-scene={scene.id} data-selected={activeScene===scene.id} style={heights[scene.id]?{'--dept-row-size':heights[scene.id]+'px'} as CSSProperties:undefined}>
          <div className="dept-script-cell" role="cell">{renderScene?renderScene(scene):<SceneManuscript doc={doc} scene={scene} showTags={showTags} onInspect={()=>onSceneInfo(scene.id)} onOpenScript={openScript}/>}
          <SizeHandle axis="height" label={'scene '+num+' row'} measure={()=>rowEl()?.getBoundingClientRect().height||120} resize={(v,commit)=>{
            const row=rowEl();if(!row)return;if(!commit&&v!==null){row.dataset.sized='true';row.style.setProperty('--dept-row-size',v+'px');return}
            const next={...heights};if(v===null){delete next[scene.id];delete row.dataset.sized;row.style.removeProperty('--dept-row-size')}else next[scene.id]=v;update({heights:next})}}/></div>
          {shown.map((c,i)=>renderDepartment(scene.id,num,c,departmentItems(scene.id,c),i))}
        </div>
      })}
    </div>
  }
  return <section className={'departments-view '+(scriptCards?'dept-packed dept-script-cards':packed?'dept-packed':board?'dept-board':'dept-sheet')} data-favor-script={prefs.favorScript} style={{'--breakdown-card-width':prefs.cardWidth+'px','--breakdown-photo':Math.round(prefs.cardWidth*(prefs.itemView==='pictures'?.48:.22))+'px','--dept-type':(15*prefs.zoom/100)+'px','--dept-zoom':prefs.zoom/100} as CSSProperties} aria-label="Breakdown">
    <header className="dept-toolbar"><h2>Breakdown</h2><div className="dept-modes" role="group" aria-label="Department layout">
      <button aria-pressed={!pages} onClick={()=>setPages(false)}><BookOpen size={14}/>Script board</button>
      <button aria-pressed={pages} onClick={()=>setPages(true)}><Table2 size={14}/>Pages</button></div>
      {!pages&&<><select aria-label="Script board layout" value={board?'board':prefs.cardList?'list':'stack'} onChange={e=>update({mode:e.target.value==='board'?'board':'scriptCards',cardList:e.target.value==='list'})}><option value="board">Across</option><option value="stack">Stacked cards</option><option value="list">List</option></select>
      {(!packed||scriptCards)&&<><label className="dept-zoom">Zoom<select aria-label="Department script zoom" value={prefs.zoom} onChange={e=>update({zoom:Number(e.target.value)})}>{[75,90,100,110,125,150,175,200].map(z=><option key={z} value={z}>{z}%</option>)}</select></label>
      {<button type="button" aria-pressed={prefs.favorScript} className="dept-favor" title="Fit each row to its complete screenplay text" onClick={()=>update({favorScript:!prefs.favorScript})}>Favor script</button>}</>}
      {(scriptCards||prefs.favorScript)&&<select style={{maxWidth:135}} aria-label="Script range" value={prefs.scriptRange==='scene'?selectedScene?.id||'':''} onChange={e=>{const id=e.target.value;update({scriptRange:id?'scene':'full'});if(id){chooseScene(id);writing?.onActive(id)}}}><option value="">Full script</option>{scenes.map((s,i)=><option value={s.id} key={s.id}>{s.number||i+1} · {s.heading}</option>)}</select>}
      {packed&&<button type="button" aria-pressed={prefs.sceneCovers} onClick={()=>update({sceneCovers:!prefs.sceneCovers})}><GalleryVerticalEnd size={14}/>Scene covers</button>}
      {packed?<><InspectorListViewControl label="Card content" mode={prefs.itemView} onChange={itemView=>update({itemView})}/></>:<button className="dept-picture-toggle" aria-pressed={withPictures} onClick={()=>update({pictures:!withPictures})}><Picture size={14}/>Pictures</button>}{!packed&&withPictures&&<PictureFitControl/>}
      <StageFilter doc={doc} value={stageFilter} change={setStageFilter}/><ItemMetadataToggle value={metadata} onChange={showMetadata}/></>}
      <div className="dept-column-menu" ref={menu}><button type="button" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(!open)}><Columns3 size={15}/>{packed?'Departments':'Columns'}<ChevronDown size={12}/></button>
        {open&&<div id={id} className="dept-column-options">{all.filter(c=>!pages||c!==dreamColumn).map(c=>{
          const values=packed?(c===dreamColumn?[...dreamByScene.values()].flat().map(ref=>({key:'@dream/'+ref.id,name:ref.name})):[...inv.items.values()].filter(a=>a.category===c&&a.scenes.size).map(a=>({key:a.key,name:presentationName(a.name)}))):[]
          return <div key={c} className="breakdown-visibility-line"><label><input type="checkbox" checked={shown.includes(c)} onChange={()=>visibility([c],!shown.includes(c))}/>{label(doc,c)}</label>
            {values.length>0&&<details><summary aria-label={'Show items in '+label(doc,c)} title={'Show items in '+label(doc,c)}>Items</summary><div>{values.sort((a,b)=>a.name.localeCompare(b.name)).map(row=><label key={row.key}><input type="checkbox" checked={!hiddenItems.has(row.key)} onChange={e=>visibleItem(row.key,e.target.checked)}/>{row.name}</label>)}</div></details>}</div>
        })}{packed&&prefs.hiddenItems.length>0&&<button type="button" onClick={()=>update({hiddenItems:[]})}>Show all items</button>}</div>}</div>
    </header>
    {status&&<div role="status" className="dept-status">{status}<button aria-label="Dismiss" onClick={()=>setStatus('')}>×</button></div>}
    <input ref={fileInput} type="file" accept={imageAccept} multiple hidden onChange={e=>{if(fileTarget.current)void attach(fileTarget.current,Array.from(e.target.files||[]));e.target.value=''}}/>
    {pages&&<div className="printScenes">
      <nav><label><input type="checkbox" checked={showSummary} onChange={e=>toggleSummary(e.target.checked)}/> Treatment summary</label>
      <label><input type="checkbox" checked={namesOn} onChange={e=>setNames(e.target.checked)}/> Item names</label>
      <label>Box height <input type="range" min={40} max={280} step={4} value={boxHeight} onChange={e=>sizeBox(+e.target.value)}/></label>
      <label>Extra boxes <input style={{width:52}} type="number" min={0} max={20} value={emptyBoxes} onChange={e=>addBoxes(Math.max(0,Math.min(20,Math.floor(+e.target.value))))}/></label>
      {emptyBoxes>0&&<input aria-label="Box title" value={boxTitle} onChange={e=>renameBox(e.target.value)} style={{width:105}}/>}
      <label><input type="checkbox" checked={include} onChange={e=>setInclude(e.target.checked)}/> Include script</label><label><input type="checkbox" checked={blanks} onChange={e=>setBlanks(e.target.checked)}/> Empty departments</label><label><input type="checkbox" checked={mono} onChange={e=>setMono(e.target.checked)}/> Black & white</label><label>Images <select value={pic45} onChange={e=>pics45(+e.target.value)}><option value={0}>Off</option>{[64,108,156].map(n=><option key={n} value={n}>{n}px</option>)}</select></label><button onClick={()=>window.print()}>PDF</button><button onClick={e=>word45(e.currentTarget.closest('.printScenes')).catch(()=>setStatus('Could not export. Check the images or switch Images off.'))}>Word</button></nav>
      {scenes.map((s,i)=><article className={mono?'mono':''} key={s.id}><h2>{s.number||i+1} · {s.heading}</h2>{showSummary&&<p>{(matchSummarySection(summaries,s,i+1,scenes.length===1)||summaries[i])?.text||(!treatment?sceneSynopsis(doc,s).text:'')}</p>}
      {include&&<pre>{sceneMaterial(s).text}</pre>}
      <section>{shown.filter(c=>c!==scriptColumn&&c!==dreamColumn).map(c=>{const names=departmentItems(s.id,c).map(a=>a.name);return (blanks||names.length>0)&&<div style={{minHeight:boxHeight}} key={c}><b>{label(doc,c)}</b><p>{namesOn&&names.join(' · ')}</p>{pic45>0&&departmentItems(s.id,c).map(a=>{const img=assetCover(doc,a.key)||imagesFor(doc,a.key)[0];return img?.src?<img key={a.key} alt={a.name} src={img.src} style={{maxWidth:pic45,maxHeight:pic45,margin:3}}/>:null})}</div>})}{Array.from({length:emptyBoxes},(_,n)=><div key={n} style={{minHeight:boxHeight}}><b>{boxTitle}</b></div>)}</section></article>)}
    </div>}
    {!pages&&<>
    {(board||scriptCards)&&writing&&<DepartmentWritingTools doc={doc} settings={writing} readOnly={readOnly} editor={editor}/>}
    {(board||scriptCards)&&writing?.feedback}
    <div className="dept-scroll" tabIndex={0} aria-label="Scrollable department breakdown">
      {(board||scriptCards)&&writing?<div className="dept-board-writer" data-department-pane={writing.pane} onContextMenu={e=>{
        if(e.shiftKey||writing.tagger)return
        const el=(e.target as Element).closest<HTMLElement>('.sp-editable[data-block]')
        if(!el)return
        const popup=makePopup(doc,'actions',e.clientX,e.clientY,{el,x:e.clientX,y:e.clientY})
        if(!popup||(readOnly&&!popupAssets(doc,popup).length))return
        e.preventDefault();writing.onActive(popup.blockId)
        writing.onMenu({...popup,focusAfterCorrection:(id,at)=>editor.current?.focusBlock(id,at)})
      }}><Paper ref={editor} doc={doc} readOnly={readOnly} renderBoard={prefs.favorScript||scriptCards?renderPacked:renderGrid} typewriter={false} zoom={1}
        showNumbers={doc.getMap('meta').get('sceneNumbers')!==false} showTags={showTags} guessSpeaker={writing.guessSpeaker}
        activeId={writing.activeId} onActive={writing.onActive} spelling={writing.spelling} undoManager={writing.undoManager}
        revision={writing.revision} tagger={writing.tagger} people={writing.people} onSceneInfo={onSceneInfo}
        onNote={(blockId,threadId)=>writing.onFeedback(threadId?{kind:'thread',id:threadId}:{kind:'block',blockId})}/></div>:packed?renderPacked():renderGrid()}
      {!scenes.length&&!(scriptCards&&layout.pages.some(p=>p.length))&&<p className="dept-empty">Add a scene heading to start the breakdown.</p>}
    </div></>}
  </section>
}
