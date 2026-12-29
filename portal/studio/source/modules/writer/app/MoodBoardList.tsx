'use client'
import {Workflow} from 'lucide-react'
import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {SceneAssetLink} from './InspectorListView'
import {ItemRowMenu} from './ItemRowMenu'
import {FramedPhoto} from './PhotoPresentation'
import {CompletionPercent,StageFilter,ItemMetadataToggle,ProductionItemMetadata,useItemMetadataVisibility} from './ProductionItemTracking'
import {ItemSymbolButton} from './ItemSymbolButton'
import type * as Y from 'yjs'
import {ArrowUpRight,ChevronDown,GalleryThumbnails,Plus} from 'lucide-react'
import type {BoardArrangement} from './boardArrangement'
import {ArrangementFields} from './BoardPopulationControls'
import {addBoardListEntries,createBoardFolder,duplicateBoardListEntry,removeBoardListEntry,folderChain,folderTitle,listArrangement,setListArrangement,listOutput,setListOutput,type ListOutput,projectPlacements,listRows,nextBoardSlot,spreadBoardList,updateBoardText,type BoardPlacement,type BoardListRow} from './projectBoard'
import {writeBoardDrag} from './projectBoardDrag'
import {parseProductionList} from './listInput'
import './moodBoardList.css'
import {artworkById,imageDescription,imageOrigin,visualInventory,writeImageTitle,type ImageRef,type VisualAsset} from './visualAssets'

function ListTitle({value,commit,finish,next}:{value:string;commit:(text:string)=>void;finish:()=>void;next:()=>void}){
  const [draft,write]=useState(value),input=useRef<HTMLInputElement>(null),closed=useRef(false)
  useLayoutEffect(()=>{
    const el=input.current
    el?.closest('article')?.scrollIntoView?.({block:'nearest',inline:'nearest'})
    el?.focus({preventScroll:true});el?.select?.()
  },[])
  function close(save:boolean){
    if(closed.current)return
    closed.current=true
    if(save&&draft.trim()&&draft.trim()!==value)commit(draft.trim())
    finish()
  }
  return <input ref={input} aria-label="List name" className="pm-list-title-input" maxLength={160} value={draft} onChange={e=>write(e.target.value)}
    onBlur={()=>close(true)} onKeyDown={e=>{
      if(e.key==='Enter'){e.preventDefault();e.stopPropagation();close(true);next()}
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(false)}
    }}/>
}
function ArtworkLink({doc,image,row,readOnly,open}:{doc:Y.Doc;image?:ImageRef;row:BoardListRow;readOnly:boolean;open:()=>void}){
  const id=useId(),trigger=useRef<HTMLButtonElement>(null),[anchor,point]=useState<{left:number;top:number;above:boolean}|null>(null)
  function show(){
    if(!image||!trigger.current)return
    const box=trigger.current.getBoundingClientRect(),above=window.innerHeight-box.bottom<220&&box.top>window.innerHeight-box.bottom
    point({left:Math.max(6,Math.min(box.left,window.innerWidth-250)),top:above?box.top-5:box.bottom+5,above})
  }
  const visible=!!anchor
  useEffect(()=>{
    if(!visible)return
    const hide=()=>point(null)
    window.addEventListener('scroll',hide,true);window.addEventListener('resize',hide)
    return ()=>{window.removeEventListener('scroll',hide,true);window.removeEventListener('resize',hide)}
  },[visible])
  return <><button ref={trigger} type="button" className="pm-list-link" draggable={!readOnly} aria-describedby={anchor?id:undefined}
    onFocus={show} onMouseEnter={show} onBlur={()=>point(null)} onMouseLeave={()=>point(null)} onKeyDown={e=>{if(e.key==='Escape')point(null)}}
    onDragStart={e=>{point(null);e.stopPropagation();writeBoardDrag(e.dataTransfer,row.link!,doc)}} onClick={()=>{point(null);open()}}>{row.name}</button>
    {anchor&&image&&createPortal(<aside role="tooltip" id={id} className="asset-link-preview pm-art-preview" style={{left:anchor.left,top:anchor.top,transform:anchor.above?'translateY(-100%)':undefined}}>
      <FramedPhoto doc={doc} image={image} alt="" fit="contain"/><div><strong>{row.name}</strong>{image.stage&&<small>{image.stage}</small>}
        {imageDescription(doc,image.id)&&<span className="asset-preview-description">{imageDescription(doc,image.id)}</span>}</div>
    </aside>,document.body)}</>
}

function MoodListRow({doc,row,list,readOnly,asset,image,fields,openRow,isolate}:{doc:Y.Doc;row:BoardListRow;list:string;readOnly:boolean;asset?:VisualAsset;image?:ImageRef;fields:ReturnType<typeof useItemMetadataVisibility>[0];openRow:()=>void;isolate:(change:()=>void)=>void}){
  const rename=useRef<()=>void>(null),[editing,edit]=useState(false),[text,write]=useState('')
  const done=useRef(false)
  function start(){
    if(asset){rename.current?.();return}
    done.current=false;write(row.name);edit(true)
  }
  function finish(save:boolean){
    if(done.current)return
    done.current=true
    if(save&&text.trim()&&text.trim()!==row.name){
      if(image)isolate(()=>writeImageTitle(doc,image,text.trim()))
      else if(row.entry&&!row.link)isolate(()=>updateBoardText(doc,row.entry!,text.trim()))
    }
    edit(false)
  }
  return <li className="production-tracked-row">
    {asset?<SceneAssetLink doc={doc} asset={asset} scene={row.link?.sceneId} className="pm-list-asset" displayLabel={row.name} onOpen={openRow} readOnly={readOnly} renameRef={rename}/>:
      editing?<input ref={el=>{if(el&&document.activeElement!==el){el.focus({preventScroll:true});el.select()}}} aria-label={'Rename '+row.name} value={text} onChange={e=>write(e.target.value)} onBlur={()=>finish(true)} onKeyDown={e=>{
        e.stopPropagation();if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();finish(e.key==='Enter')}
      }}/>:row.link?<ArtworkLink doc={doc} row={row} image={image} readOnly={readOnly} open={openRow}/>:
        readOnly?<span className="row-text-name" title={row.name}>{row.name}</span>:<button type="button" className="row-text-name" title={row.name} onClick={start}>{row.name}</button>}
    {asset&&<ProductionItemMetadata doc={doc} assetKey={asset.key} visible={fields} readOnly={readOnly}/>}
    {!readOnly&&<ItemRowMenu label={row.name} rename={start} duplicate={()=>isolate(()=>duplicateBoardListEntry(doc,list,row))}
      removeLabel="Remove from this list" remove={()=>isolate(()=>removeBoardListEntry(doc,list,row))}/>}
  </li>
}

type Props={placement?:BoardPlacement;editingTitle:boolean;renameTitle:()=>void;finishTitle:()=>void;isolate:(change:()=>void)=>void;doc:Y.Doc;list:BoardPlacement;children:BoardPlacement[];all:BoardPlacement[];titles:Map<string,string>;name:string;readOnly:boolean;openRow:(row:BoardListRow)=>void;chooseLink:()=>void;placed:(count:number,mode:ListOutput)=>void}
export function MoodBoardList({placement,editingTitle,renameTitle,finishTitle,isolate,doc,list,children,all,titles,name,readOnly,openRow,chooseLink,placed}:Props){
  const [draft,write]=useState(''),[point,openMenu]=useState<{left:number;top:number}|null>(null),[dest,choose]=useState(placement?.folder??list.folder),[folderName,rename]=useState('')
  const [arrangement,arrange]=useState(()=>listArrangement(doc,list.id))
  const [output,chooseOutput]=useState(()=>listOutput(doc,list.id))
  const optionsTrigger=useRef<HTMLButtonElement>(null),optionsPanel=useRef<HTMLFormElement>(null),optionsId=useId()
  const rows=listRows(doc,list,children),inventory=visualInventory(doc).items,images=artworkById(doc)
  const [metadata,setMetadata]=useItemMetadataVisibility(),entry=useRef<HTMLInputElement>(null)
  const assetKeys=rows.flatMap(row=>row.link&&inventory.has(row.link.key)?[row.link.key]:[])
  const hasAssets=assetKeys.length>0||Boolean(list.listStageFilter)
  useEffect(()=>{
    if(!point)return
    const away=(e:Event)=>{if(!optionsPanel.current?.contains(e.target as Node)&&!optionsTrigger.current?.contains(e.target as Node))openMenu(null)}
    const resize=()=>openMenu(null)
    document.addEventListener('pointerdown',away,true);document.addEventListener('focusin',away,true)
    document.addEventListener('scroll',away,true);window.addEventListener('resize',resize)
    return ()=>{document.removeEventListener('pointerdown',away,true);document.removeEventListener('focusin',away,true);document.removeEventListener('scroll',away,true);window.removeEventListener('resize',resize)}
  },[point])
  useLayoutEffect(()=>{if(point)optionsPanel.current?.querySelector('select')?.focus({preventScroll:true})},[point])
  function options(){
    if(point){openMenu(null);return}
    const r=optionsTrigger.current?.getBoundingClientRect()
    if(!r)return
    choose(placement?.folder??list.folder);arrange(listArrangement(doc,list.id));chooseOutput(listOutput(doc,list.id));rename('')
    openMenu({left:Math.max(8,Math.min(r.left,window.innerWidth-282)),top:Math.max(8,Math.min(r.bottom+5,window.innerHeight-275))})
  }
  function add(text:string){
    if(readOnly||!text.trim())return
    isolate(()=>addBoardListEntries(doc,list.id,parseProductionList(text)))
    write('')
  }
  function spread(destination:string,layout:BoardArrangement,mode:ListOutput){
    if(readOnly||destination==='@new'&&!folderName.trim())return
    let ids:string[]=[]
    isolate(()=>doc.transact(()=>{
      const target=destination==='@new'?createBoardFolder(doc,folderName,placement?.folder??list.folder,nextBoardSlot(all.filter(c=>c.folder===(placement?.folder??list.folder)))):destination
      if(JSON.stringify(listArrangement(doc,list.id))!==JSON.stringify(layout))setListArrangement(doc,list.id,layout)
      if(listOutput(doc,list.id)!==mode)setListOutput(doc,list.id,mode)
      ids=spreadBoardList(doc,list.id,target,layout,mode,placement)
    },imageOrigin))
    placed(ids.length,mode);openMenu(null)
  }
  return <div className="pm-list">
    <div className="pm-list-heading"><ItemSymbolButton doc={doc} listId={list.id} label={name} category={list.department||'Lists'} readOnly={readOnly}/>
      {editingTitle&&!readOnly?<ListTitle value={name} finish={finishTitle} commit={text=>isolate(()=>updateBoardText(doc,list.id,text))} next={()=>entry.current?.focus({preventScroll:true})}/>:
        readOnly?<strong>{name}</strong>:<button type="button" className="pm-list-title" aria-label={'Inspect list '+name} onDoubleClick={renameTitle} onClick={()=>window.dispatchEvent(new CustomEvent('cutroom-board-list',{detail:{doc,id:list.id}}))}>{name}</button>}
      <small>{rows.length}</small>
      {metadata.completion&&<CompletionPercent doc={doc} assetKeys={assetKeys}/>}
      {hasAssets&&<ItemMetadataToggle value={metadata} onChange={setMetadata}/>}
    </div>
    <ul>{rows.map(row=>{
      const asset=row.link&&!row.link.imageId?inventory.get(row.link.key):undefined
      return <MoodListRow key={row.id} doc={doc} row={row} list={list.id} readOnly={readOnly} asset={asset} image={images.get(row.link?.imageId||'')}
        fields={metadata} openRow={()=>openRow(row)} isolate={isolate}/>
    })}</ul>
    {!readOnly&&<><form className="pm-list-entry" onSubmit={e=>{e.preventDefault();add(draft)}}><Plus size={13}/><input ref={entry} aria-label={'Add item to '+name} placeholder="Add item" value={draft} onChange={e=>write(e.target.value)} onPaste={e=>{const t=e.clipboardData.getData('text/plain');if(/[\r\n\t]/.test(t)){e.preventDefault();e.stopPropagation();add(t)}}}/><button type="button" title="Add a production link" aria-label={'Add linked item to '+name} onClick={chooseLink}><ArrowUpRight size={14}/></button></form>
    <div className="pm-list-tools" data-board-control>
      <button type="button" ref={optionsTrigger} aria-haspopup="dialog" aria-expanded={!!point} aria-controls={point?optionsId:undefined} title="Propagate list" aria-label={'Propagate '+name} onClick={options}><Workflow size={15}/><ChevronDown size={10}/></button>
    </div>
    {point&&createPortal(<form ref={optionsPanel} id={optionsId} style={point} role="dialog" aria-label={'Propagate '+name} className="pm-list-menu" onSubmit={e=>{e.preventDefault();spread(dest,arrangement,output)}}
      onClick={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()} onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();openMenu(null);optionsTrigger.current?.focus({preventScroll:true})}}}>
      <label>Place as<select aria-label="List output" value={output} onChange={e=>chooseOutput(e.target.value as ListOutput)}><option value="cards">Cards</option><option value="stickers">Text stickers</option></select></label>
      <label>Destination<select aria-label="List destination" value={dest} onChange={e=>choose(e.target.value)}><option value="">Project moodboard</option>{all.filter(c=>c.kind==='folder').map(c=><option key={c.id} value={c.id}>{folderChain(all,c.id).map(f=>folderTitle(f,titles,doc)).join(' / ')}</option>)}<option value="@new">New folder…</option></select></label>
      {dest==='@new'&&<input aria-label="New list folder name" required placeholder="Folder name" value={folderName} onChange={e=>rename(e.target.value)}/>}
      <label>Stage<StageFilter doc={doc} value={list.listStageFilter||''} change={stage=>isolate(()=>doc.transact(()=>{
        const row=projectPlacements(doc).get(list.id)
        if(stage)row?.set('listStageFilter',stage);else row?.delete('listStageFilter')
      },imageOrigin))}/></label>
      <ArrangementFields value={arrangement} change={arrange}/><div className="pm-list-menu-actions"><button type="submit" disabled={!rows.length}>{output==='stickers'?'Place text stickers':'Place cards'}</button><button type="button" onClick={()=>openMenu(null)}>Close</button></div>
    </form>,document.body)}</>}
  </div>
}
