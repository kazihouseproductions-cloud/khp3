'use client'
import {useContext,useEffect,useId,useLayoutEffect,useRef,useState,type CSSProperties,type MouseEvent} from 'react'
import {createPortal} from 'react-dom'
import {ArrowLeft,ArrowRight,Info,Plus,SlidersHorizontal,X} from 'lucide-react'
import type * as Y from 'yjs'
import {cardControl,touchCardDrag} from './cardDrag'
import {screenplayLayout} from './sceneLayout'
import {cardModes,useCardDisplay,type CardDisplay} from './sceneCardDisplay'
import {CardFieldOptions,SceneCardDepartments,SceneCardFace,sceneCardDepartments,sceneCardPaint,type Card} from './SceneCards'
import {sceneKey,visualInventory} from './visualAssets'
import {attachFiles,useOpenAsset} from './VisualDetails'
import {writerSetting} from './revisions'
import {WriterContext} from './RevisionSwitch'
import {TimelineGrip,TimelineResize,type TimelineDock,type TimelineView} from './TimelineDock'
export {TimelineDockTarget,useTimelineDock} from './TimelineDock'
import './quickTools.css'

type Props={doc:Y.Doc;active?:string;readOnly:boolean;select:(id:string)=>void;onInspect:(id:string)=>void;dock:TimelineDock;undoManager?:Y.UndoManager|null;
  add:(id:string)=>void;move:(id:string,target:string,side:'before'|'after')=>void;close:()=>void}

function TimelineFields({doc,dock,view,update,departments}:{doc:Y.Doc;dock:TimelineDock;view:CardDisplay;update:(patch:Partial<CardDisplay>)=>void;departments:string[]}){
  const id=useId(),anchor=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null)
  const [open,setOpen]=useState(false)
  useLayoutEffect(()=>{
    if(!open||!panel.current||!anchor.current)return
    const trigger=anchor.current,box=panel.current
    function place(){
      const rect=trigger.getBoundingClientRect(),left=Math.max(8,Math.min(rect.left,window.innerWidth-box.offsetWidth-8))
      const above=rect.top-8,below=window.innerHeight-rect.bottom-8
      box.style.left=left+'px'
      if(below<box.scrollHeight+6&&above>below){box.style.top='auto';box.style.bottom=(window.innerHeight-rect.top+4)+'px';box.style.maxHeight=(above-4)+'px'}
      else{box.style.bottom='auto';box.style.top=(rect.bottom+4)+'px';box.style.maxHeight=Math.max(70,below-4)+'px'}
    }
    function outside(e:Event){if(!box.contains(e.target as Node)&&!trigger.contains(e.target as Node))setOpen(false)}
    function key(e:KeyboardEvent){if(e.key==='Escape'){e.preventDefault();setOpen(false);trigger.focus()}}
    place();box.querySelector('input')?.focus({preventScroll:true})
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(place);observer?.observe(box);observer?.observe(trigger)
    window.addEventListener('resize',place);document.addEventListener('pointerdown',outside,true);document.addEventListener('focusin',outside,true);document.addEventListener('keydown',key)
    return ()=>{observer?.disconnect();window.removeEventListener('resize',place);document.removeEventListener('pointerdown',outside,true);document.removeEventListener('focusin',outside,true);document.removeEventListener('keydown',key)}
  },[open])
  return <><button type="button" ref={anchor} aria-label="Timeline card settings" aria-expanded={open} aria-haspopup="dialog" aria-controls={open?id:undefined}
    title="Timeline card settings" onClick={()=>setOpen(prev=>!prev)}><SlidersHorizontal size={15}/></button>
    {open&&createPortal(<div ref={panel} id={id} role="dialog" aria-label="Timeline card settings" className="timeline-fields">
      {dock.view!=='Info'&&<label><input type="checkbox" checked={dock.departments} onChange={e=>dock.update({departments:e.target.checked})}/>Departments below cards</label>}
      <CardFieldOptions doc={doc} view={view} mode={dock.view} departments={departments} update={update} showDepartments={dock.departments||dock.view==='Info'}/>
    </div>,document.body)}</>
}

export function SceneTimeline({doc,active,readOnly,select,onInspect,dock,add,move,close,undoManager}:Props){
  const scenes=screenplayLayout(doc).scenes,rail=useRef<HTMLDivElement>(null)
  const inventory=visualInventory(doc),openAsset=useOpenAsset(),writer=useContext(WriterContext),revision=writerSetting(doc,writer)
  const [view,updateDisplay]=useCardDisplay(),departments=sceneCardDepartments(doc),below=dock.departments||dock.view==='Info'
  const [drag,setDrag]=useState(''),[target,setTarget]=useState<{id:string;side:'before'|'after'}|null>(null),[message,announce]=useState('')
  const selection=useRef<{id:string;timer:ReturnType<typeof setTimeout>}|null>(null)
  const touch=useRef(false),handledTouchPair=useRef(''),blocked=useRef(false),cancelTouch=useRef<(()=>void)|undefined>(undefined)
  function cancelSelection() {if(selection.current){clearTimeout(selection.current.timer);selection.current=null}}
  function endDrag(){setDrag('');setTarget(null)}
  useEffect(()=>()=>{cancelSelection();cancelTouch.current?.();handledTouchPair.current=''},[doc,readOnly])
  useEffect(()=>{
    const scroller=rail.current,item=scroller?.querySelector<HTMLElement>('[aria-current="step"]')
    if(!item||!scroller)return
    const diff=item.getBoundingClientRect().left-scroller.getBoundingClientRect().left
    if(diff<0)scroller.scrollLeft+=diff-6
    else if(diff+item.offsetWidth>scroller.clientWidth)scroller.scrollLeft+=diff+item.offsetWidth-scroller.clientWidth+6
  },[active,dock.view])
  function inspect(id:string){cancelSelection();onInspect(id)}
  function choose(id:string,e:MouseEvent){
    const sameTouch=touch.current&&selection.current?.id===id
    cancelSelection();handledTouchPair.current=''
    if(!e.detail){select(id);return}
    if(sameTouch){handledTouchPair.current=id;onInspect(id);return}
    if(e.detail===1)selection.current={id,timer:setTimeout(()=>{selection.current=null;select(id)},450)}
  }
  function scroll(direction:number){const el=rail.current;if(el)el.scrollBy({left:direction*(el.clientWidth||280)*.78,behavior:'smooth'})}
  function touchSide(from:string,to:string){return scenes.findIndex(s=>s.id===from)<scenes.findIndex(s=>s.id===to)?'after' as const:'before' as const}
  return <section className="scene-timeline sc-board" aria-label="Scene timeline" data-position={dock.position} data-view={dock.view} data-departments={below||undefined}
    style={{'--timeline-height':dock.height+'px'} as CSSProperties} onKeyDown={e=>{
      if(readOnly||!undoManager||e.nativeEvent.isComposing||!(e.ctrlKey||e.metaKey)||e.altKey||!(e.target as Element).matches('textarea,input[type=text]'))return
      if(!['z','y'].includes(e.key.toLowerCase()))return
      e.preventDefault();e.stopPropagation();if(e.key.toLowerCase()==='y'||e.shiftKey)undoManager.redo();else undoManager.undo()
    }}>
    <TimelineResize dock={dock}/>
    <header><TimelineGrip dock={dock}/><h2>Timeline</h2>
      <select className="timeline-view" aria-label="Timeline view" value={dock.view} onChange={e=>dock.setView(e.target.value as TimelineView)}>
        {cardModes.map(mode=><option key={mode}>{mode}</option>)}
      </select>
      <TimelineFields doc={doc} dock={dock} view={view} update={updateDisplay} departments={departments}/>
      {!readOnly&&<button type="button" onClick={()=>add(active||scenes.at(-1)?.id||'')} aria-label="Add scene" title="Insert a scene after the selected scene"><Plus size={15}/><span>Scene</span></button>}
      <span className="timeline-spacer"/>
      <button type="button" aria-label="Scroll timeline left" onClick={()=>scroll(-1)}><ArrowLeft size={15}/></button>
      <button type="button" aria-label="Scroll timeline right" onClick={()=>scroll(1)}><ArrowRight size={15}/></button>
      <button type="button" aria-label="Close timeline" onClick={close}><X size={16}/></button>
    </header>
    <div className="timeline-rail" ref={rail}>
      {!scenes.length&&<p className="timeline-empty">No scenes in this screenplay yet.</p>}
      {scenes.map((scene,i)=>{
        const card:Card={id:scene.id,number:scene.number||String(i+1),heading:scene.heading,scene}
        const linked=inventory.byScene.get(scene.id)||[],draggable=!readOnly&&scenes.length>1
        const hasDepartments=below&&linked.some(asset=>departments.includes(asset.category)&&!view.hiddenDepartments.includes(asset.category))
        return <div className="timeline-item" key={scene.id}>
          <article className="sc-card" data-card-id={scene.id} tabIndex={0} {...sceneCardPaint(doc,card)}
            aria-current={active===scene.id?'step':undefined} aria-label={'Scene '+card.number+', '+scene.heading}
            aria-keyshortcuts={readOnly?'Enter Shift+Enter':'Enter Shift+Enter Alt+ArrowLeft Alt+ArrowRight'}
            data-drag={drag===scene.id||undefined} data-drop={target?.id===scene.id?target.side:undefined} draggable={draggable}
            onPointerDownCapture={e=>{if(!e.currentTarget.contains(e.target as Node))return;touch.current=e.pointerType==='touch';blocked.current=cardControl(e.target);e.currentTarget.draggable=draggable&&!blocked.current}}
            onTouchStart={e=>{if(!draggable||!rail.current||!e.currentTarget.contains(e.target as Node))return;e.currentTarget.draggable=false;cancelTouch.current?.()
              cancelTouch.current=touchCardDrag({event:e,root:rail.current,id:scene.id,start:()=>{cancelSelection();setDrag(scene.id)},over:id=>setTarget({id,side:touchSide(scene.id,id)}),drop:id=>move(scene.id,id,touchSide(scene.id,id)),end:endDrag})}}
            onDragStart={e=>{if(!e.currentTarget.contains(e.target as Node))return;if(!draggable||blocked.current||cardControl(e.target)){if(e.target===e.currentTarget)e.preventDefault();return}
              cancelSelection();e.dataTransfer.setData('text/x-scene-timeline',scene.id);e.dataTransfer.effectAllowed='move';setDrag(scene.id)}}
            onDragEnd={endDrag} onDragOver={e=>{
              if(readOnly||!e.currentTarget.contains(e.target as Node))return
              if(e.dataTransfer.types.includes('Files')){e.preventDefault();e.dataTransfer.dropEffect='copy';return}
              if(!drag||drag===scene.id)return
              e.preventDefault();const rect=e.currentTarget.getBoundingClientRect()
              setTarget({id:scene.id,side:e.clientX<rect.left+rect.width/2?'before':'after'})
            }}
            onDrop={e=>{
              if(readOnly||!e.currentTarget.contains(e.target as Node))return
              if(e.dataTransfer.types.includes('Files')){e.preventDefault()
                void attachFiles(doc,sceneKey(scene.id),Array.from(e.dataTransfer.files)).then(({count,failed})=>announce([count?count+' attached.':'',failed.length?'Could not read '+failed.join(', '):''].filter(Boolean).join(' ')))}
              else if(drag&&drag!==scene.id&&e.dataTransfer.getData('text/x-scene-timeline')===drag){e.preventDefault();const rect=e.currentTarget.getBoundingClientRect();move(drag,scene.id,e.clientX<rect.left+rect.width/2?'before':'after')}
              endDrag()
            }}
            onKeyDown={e=>{
              if(e.target!==e.currentTarget)return
              if(e.key==='Enter'||e.key===' '){e.preventDefault();if(e.shiftKey)inspect(scene.id);else select(scene.id);return}
              const delta=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0
              if(!delta||!scenes[i+delta])return
              if(e.altKey&&!readOnly){e.preventDefault();move(scene.id,scenes[i+delta].id,delta<0?'before':'after')}
              else if(!e.altKey){e.preventDefault();rail.current?.querySelectorAll<HTMLElement>('[data-card-id]')[i+delta]?.focus()}
            }}
            onMouseDown={e=>{if(!touch.current&&e.detail>1)cancelSelection()}}
            onClick={e=>{if(e.currentTarget.contains(e.target as Node)&&!cardControl(e.target))choose(scene.id,e)}}
            onDoubleClick={e=>{if(!e.currentTarget.contains(e.target as Node)||(cardControl(e.target)&&!(e.target as Element).closest('.sc-open')))return
              e.preventDefault();if(handledTouchPair.current!==scene.id)inspect(scene.id);handledTouchPair.current=''}}>
            <SceneCardFace doc={doc} card={card} mode={dock.view} view={view} departments={departments} departmentsBelow linked={linked} readOnly={readOnly}
              revision={revision.on?revision:undefined} openCard={(_,e)=>choose(scene.id,e)} inspectAsset={openAsset}/>
            <button type="button" className="timeline-info" aria-label={'Open scene '+card.number+' info'} title="Open scene info (Shift + Enter)" onClick={()=>inspect(scene.id)}><Info size={14}/></button>
          </article>
          {hasDepartments&&<div className="timeline-departments" role="group" aria-label={'Departments for scene '+card.number}>
            <SceneCardDepartments doc={doc} card={card} linked={linked} departments={departments} hidden={view.hiddenDepartments} readOnly={readOnly} inspectAsset={openAsset}/>
          </div>}
        </div>
      })}
    </div>
    <div className="sc-sr" aria-live="polite">{message}</div>
  </section>
}
