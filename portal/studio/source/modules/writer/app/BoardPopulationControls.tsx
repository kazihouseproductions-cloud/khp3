'use client'
import {Workflow} from 'lucide-react'
import {useEffect,useLayoutEffect,useReducer,useRef,useState} from 'react'
import {ArrowDown,ArrowRight,ChevronDown,Folder,GalleryThumbnails,Grid2X2,Layers,List,Redo2,Undo2,X} from 'lucide-react'
import type * as Y from 'yjs'
import {activeDepartments,departmentName} from './departments'
import {StageFilter} from './ProductionItemTracking'
import {compactGrid,type BoardArrangement} from './boardArrangement'
import {sceneFolderTitles,type BoardDropStyle,type BoardPopulation,type Point} from './projectBoard'

const gridColumns=12,gridRows=8
type GridSize={columns:number;rows:number}
function GridPicker({value,choose}:{value:BoardArrangement;choose:(size:GridSize)=>void}){
  const [cursor,point]=useState<GridSize>({columns:value.columns,rows:value.rows||1})
  const grid=useRef<HTMLDivElement>(null)
  function move(columns:number,rows:number){
    const next={columns:Math.max(1,Math.min(columns,gridColumns)),rows:Math.max(1,Math.min(rows,gridRows))}
    point(next)
    grid.current?.querySelector<HTMLButtonElement>(`[data-column="${next.columns}"][data-row="${next.rows}"]`)?.focus({preventScroll:true})
  }
  return <div className="board-grid-picker" aria-label="Grid dimensions">
    <span aria-live="polite">{cursor.columns} {cursor.columns===1?'column':'columns'} × {cursor.rows} {cursor.rows===1?'row':'rows'}</span>
    <div className="board-grid-squares" ref={grid} role="group" aria-label="Choose columns and rows" onKeyDown={e=>{
      if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key))return
      e.preventDefault();e.stopPropagation()
      move(e.key==='Home'?1:e.key==='End'?gridColumns:cursor.columns+(e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0),cursor.rows+(e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0))
    }}>
      {Array.from({length:gridRows*gridColumns},(_,index)=>{
        const columns=index%gridColumns+1,rows=Math.floor(index/gridColumns)+1
        return <button type="button" key={index} data-column={columns} data-row={rows} tabIndex={columns===cursor.columns&&rows===cursor.rows?0:-1}
          aria-label={columns+' columns by '+rows+' rows'} data-lit={columns<=cursor.columns&&rows<=cursor.rows||undefined}
          onFocus={()=>point({columns,rows})} onPointerEnter={()=>point({columns,rows})} onClick={()=>choose({columns,rows})}/>
      })}
    </div>
  </div>
}
export function ArrangementFields({value,change,initialGrid=false,iconsOnly=false}:{value:BoardArrangement;change:(arrangement:BoardArrangement)=>void;initialGrid?:boolean;iconsOnly?:boolean}){
  const [showGrid,setShowGrid]=useState(initialGrid)
  const wrap=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    if(!showGrid)return
    const outside=(e:PointerEvent)=>{if(!wrap.current?.contains(e.target as Node))setShowGrid(false)}
    document.addEventListener('pointerdown',outside)
    return ()=>document.removeEventListener('pointerdown',outside)
  },[showGrid])
  return <div ref={wrap} className="board-arrangement" onKeyDown={e=>{if(e.key==='Escape'&&showGrid){e.stopPropagation();setShowGrid(false)}}} data-open={showGrid||undefined}>
    <div className="board-arrange-modes" role="group" aria-label="Card arrangement">
      <button type="button" aria-label="Across" title="Across" aria-pressed={value.direction==='row'} onClick={()=>{setShowGrid(false);change({...value,direction:'row'})}}><ArrowRight size={13}/>{!iconsOnly&&'Across'}</button>
      <button type="button" aria-label="Down" title="Down" aria-pressed={value.direction==='column'} onClick={()=>{setShowGrid(false);change({...value,direction:'column'})}}><ArrowDown size={13}/>{!iconsOnly&&'Down'}</button>
      <button type="button" aria-label="Grid" title="Grid dimensions" aria-pressed={value.direction==='grid'} aria-expanded={showGrid} onClick={()=>{change({...value,direction:'grid'});setShowGrid(!showGrid)}}><Grid2X2 size={13}/>{!iconsOnly&&(value.rows?value.columns+' × '+value.rows:'Grid')}<ChevronDown size={11}/></button>
    </div>
    {showGrid&&<GridPicker value={value} choose={size=>{change({direction:'grid',...size});setShowGrid(false)}}/>}
  </div>
}

export function BoardPopulationControls({doc,value,change,apply,close}:{doc:Y.Doc;value:BoardPopulation;change:(value:BoardPopulation)=>void;apply:()=>void;close:()=>void}){
  return <form className="board-populate-form pm-create-settings" aria-label="Propagation options" onSubmit={e=>{e.preventDefault();apply()}} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();close()}}}>
    <label>Department<select aria-label="Propagate department" value={value.category||''} onChange={e=>change({...value,category:e.target.value})}><option value="">All departments</option>{activeDepartments(doc).map(c=><option key={c} value={c}>{departmentName(doc,c)}</option>)}</select></label>
    <label>Scene<select aria-label="Propagate scene" value={value.sceneId||''} onChange={e=>change({...value,sceneId:e.target.value})}><option value="">All scenes</option>{[...sceneFolderTitles(doc)].map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label>
    <StageFilter doc={doc} value={value.stageFilter||''} change={stageFilter=>change({...value,stageFilter})}/>
    {value.group!=='sceneCards'&&<label>Include<select aria-label="Propagate contents" value={value.imagesOnly?'images':'items'} onChange={e=>change({...value,imagesOnly:e.target.value==='images'})}><option value="items">Items and images</option><option value="images">Images only</option></select></label>}
    <label>Group by<select aria-label="Propagate layout" value={value.group} onChange={e=>change({...value,group:e.target.value as BoardPopulation['group']})}><option value="scenes">Scene folders</option><option value="sceneCards">Scene cards</option><option value="departments">Department folders</option><option value="sceneDepartments">Scene, then department</option><option value="cards">Cards</option><option value="lists">Department lists</option></select></label>
    <ArrangementFields iconsOnly value={value.arrangement||compactGrid} change={arrangement=>change({...value,arrangement})}/>
    <button type="submit" aria-label="Populate board" title="Populate board"><Workflow size={15}/></button><button type="button" aria-label="Close propagation options" title="Close" onClick={close}><X size={14}/></button>
  </form>
}

export function DepartmentDropOptions({name,count,scene,anchor,choose,close}:{name:string;count:number;scene?:string;anchor?:Point;choose:(mode:BoardDropStyle,arrangement:BoardArrangement)=>void;close:()=>void}){
  const [arrangement,setArrangement]=useState(compactGrid),[mode,selectMode]=useState<'cards'|'grid'|null>(null),ref=useRef<HTMLDivElement>(null),dismiss=useRef(close)
  dismiss.current=close
  useLayoutEffect(()=>{
    const el=ref.current,host=el?.parentElement;if(!el||!host)return
    function position(){
      const box=host!.getBoundingClientRect(),visual=window.visualViewport
      const vLeft=visual?.offsetLeft||0,vTop=visual?.offsetTop||0
      const left=Math.max(0,vLeft-box.left),top=Math.max(0,vTop-box.top)
      const right=Math.min(box.width||host!.clientWidth||320,vLeft+(visual?.width||window.innerWidth||1024)-box.left)
      const bottom=Math.min(box.height||host!.clientHeight||320,vTop+(visual?.height||window.innerHeight||760)-box.top)
      const inset=5
      el!.style.maxWidth=Math.max(1,right-left-inset*2)+'px'
      el!.style.maxHeight=Math.max(1,bottom-top-inset*2)+'px'
      const w=el!.offsetWidth||245,h=el!.offsetHeight||155
      const x=anchor?anchor.x-box.left:Math.max(left,(left+right-w)/2),y=anchor?anchor.y-box.top:Math.max(top,(top+bottom-h)/2)
      const placeY=y+8+h<=bottom?y+8:y-h-6
      el!.style.left=Math.round(Math.max(left+inset,Math.min(x+7,right-w-inset)))+'px'
      el!.style.top=Math.round(Math.max(top+inset,Math.min(placeY,bottom-h-inset)))+'px'
    }
    position()
    const observer=new ResizeObserver(position);observer.observe(host);observer.observe(el)
    window.addEventListener?.('resize',position);document.addEventListener('scroll',position,true)
    el.querySelector<HTMLButtonElement>('.board-placement-choices button')?.focus({preventScroll:true})
    return()=>{observer.disconnect();window.removeEventListener?.('resize',position);document.removeEventListener('scroll',position,true)}
  },[anchor])
  useEffect(()=>{
    function away(e:Event){if(!ref.current?.contains(e.target as Node))dismiss.current()}
    document.addEventListener('pointerdown',away);return()=>document.removeEventListener('pointerdown',away)
  },[])
  return <div ref={ref} className="board-drop-options" role="dialog" aria-label={'Place '+name} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();dismiss.current()}}}>
    <div className="board-drop-heading"><div><strong>Bring in {name} as…</strong><small>{scene?scene+' · ':''}{count} {count===1?'item':'items'}</small></div><button type="button" className="board-dismiss" aria-label="Cancel placement" onClick={close}><X size={14}/></button></div>
    <div className="board-placement-choices"><button type="button" onClick={()=>choose('folder',arrangement)}><Folder size={16}/>Folder</button>
      <button type="button" disabled={!count} aria-expanded={mode==='cards'} onClick={()=>{selectMode('cards');setArrangement({...arrangement,direction:'row'})}}><Layers size={16}/>Cards</button>
      <button type="button" disabled={!count} aria-expanded={mode==='grid'} onClick={()=>selectMode('grid')}><Grid2X2 size={16}/>Grid</button>
      <button type="button" onClick={()=>choose('list',arrangement)}><List size={16}/>List</button></div>
    {mode==='cards'&&<div className="board-drop-arrange"><ArrangementFields value={arrangement} change={setArrangement}/>
      <button type="button" className="board-place" onClick={()=>choose('cards',arrangement)}>Place cards</button></div>}
    {mode==='grid'&&<GridPicker value={arrangement} choose={size=>choose('grid',{direction:'grid',...size})}/>}

  </div>
}

export function BoardUndoControls({manager}:{manager?:Y.UndoManager|null}){
  const [,refresh]=useReducer(n=>n+1,0)
  useEffect(()=>{
    if(!manager)return
    manager.on('stack-item-added',refresh);manager.on('stack-item-popped',refresh);manager.on('stack-cleared',refresh)
    return()=>{manager.off('stack-item-added',refresh);manager.off('stack-item-popped',refresh);manager.off('stack-cleared',refresh)}
  },[manager])
  if(!manager)return null
  return <span className="board-history"><button type="button" title="Undo" aria-label="Undo" disabled={!manager.canUndo()} onClick={()=>manager.undo()}><Undo2 size={15}/></button>
    <button type="button" title="Redo" aria-label="Redo" disabled={!manager.canRedo()} onClick={()=>manager.redo()}><Redo2 size={15}/></button></span>
}
