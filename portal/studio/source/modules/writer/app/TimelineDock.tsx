'use client'
import {useEffect,useRef,useState,type KeyboardEvent,type PointerEvent} from 'react'
import {GripVertical} from 'lucide-react'

import {cardModes,cardPreferences,type CardMode} from './sceneCardDisplay'

type Position='top'|'bottom'
export type TimelineView=CardMode
type Preferences={position:Position;height:number;view:TimelineView;departments:boolean}
const key='cutroom.timeline.display.2'
const minHeight=112
const viewHeights:Record<TimelineView,number>={Notes:242,Summary:242,Info:300,Script:302,Image:245,Compact:138}
function maxHeight() {
  return Math.max(minHeight,Math.min(680,Math.floor((typeof window==='undefined'?800:window.innerHeight||800)*.68)))
}
function clampHeight(n:number) {return Math.min(maxHeight(),Math.max(minHeight,Math.round(n)))}
function load():Preferences {
  const initialView=cardPreferences().mode
  const defaults:Preferences={position:'bottom',height:clampHeight(viewHeights[initialView]),view:initialView,departments:false}
  try {
    const saved=localStorage.getItem(key),s=JSON.parse(saved||localStorage.getItem('cutroom.timeline.display.1')||'null')
    if(!s)return defaults
    const view:CardMode=cardModes.includes(s.view)?s.view:s.view==='Visual'?(s.art===false?'Compact':'Image'):initialView
    const legacyHeight=!saved&&s.height===({Visual:162,Summary:176,Compact:112} as Record<string,number>)[s.view]
    return {position:s.position==='top'?'top':'bottom',height:Number.isFinite(s.height)&&!legacyHeight?clampHeight(s.height):clampHeight(viewHeights[view]),view,departments:s.departments===true}
  } catch {return defaults}
}
export function useTimelineDock() {
  const [prefs,setPrefs]=useState(load),[dragging,setDragging]=useState(false),focusGripRef=useRef(false)
  useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}},[prefs])
  function update(patch:Partial<Preferences>) {setPrefs(current=>({...current,...patch}))}
  function setView(view:TimelineView) {
    setPrefs(current=>({...current,view,height:current.height===clampHeight(viewHeights[current.view])?clampHeight(viewHeights[view]):current.height}))
  }
  return {...prefs,update,setView,dragging,setDragging,focusGripRef}
}
export type TimelineDock=ReturnType<typeof useTimelineDock>

export function TimelineDockTarget({position,dock}:{position:Position;dock:TimelineDock}) {
  if(!dock.dragging||position===dock.position)return null
  return <div className="timeline-drop-slot"><div data-timeline-drop={position} className="timeline-drop-target">Dock timeline {position==='top'?'at the top':'at the bottom'}</div></div>
}

export function TimelineGrip({dock}:{dock:TimelineDock}) {
  const start=useRef<{x:number;y:number;id:number;dragging:boolean}|null>(null),ignoreClick=useRef(false)
  const button=useRef<HTMLButtonElement>(null),{setDragging,focusGripRef,position}=dock
  const next=position==='top'?'bottom':'top'
  useEffect(()=>{if(focusGripRef.current){focusGripRef.current=false;button.current?.focus()}},[position,focusGripRef])
  useEffect(()=>()=>setDragging(false),[setDragging])
  function findTarget(e:PointerEvent) {
    return document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('[data-timeline-drop]')
  }
  function finish(e:PointerEvent,cancel=false) {
    if(!start.current||start.current.id!==e.pointerId)return
    if(start.current.dragging) {
      const target=cancel?undefined:findTarget(e)?.dataset.timelineDrop
      if(target==='top'||target==='bottom')dock.update({position:target})
      dock.setDragging(false)
    }
    start.current=null
  }
  return <button type="button" className="timeline-grip" ref={button} aria-label={'Dock timeline at '+next} title={'Drag to dock, or click to move to the '+next}
    onPointerDown={e=>{if(e.button!==0||!e.isPrimary)return;ignoreClick.current=false;start.current={x:e.clientX,y:e.clientY,id:e.pointerId,dragging:false};e.currentTarget.setPointerCapture(e.pointerId)}}
    onPointerMove={e=>{const from=start.current;if(!from||from.id!==e.pointerId)return
      if(!from.dragging&&Math.hypot(e.clientX-from.x,e.clientY-from.y)>5){from.dragging=true;ignoreClick.current=true;dock.setDragging(true)}
      if(from.dragging){const el=document.querySelector<HTMLElement>('[data-timeline-drop]');if(el)el.toggleAttribute('data-over',findTarget(e)===el)}
    }}
    onPointerUp={e=>finish(e)} onPointerCancel={e=>finish(e,true)} onLostPointerCapture={e=>finish(e,true)}
    onClick={e=>{if(!e.detail||!ignoreClick.current){focusGripRef.current=!e.detail;dock.update({position:next})}ignoreClick.current=false}}>
    <GripVertical size={16} aria-hidden="true"/></button>
}

export function TimelineResize({dock}:{dock:TimelineDock}) {
  const start=useRef<{id:number;y:number;height:number;section:HTMLElement;value:number}|null>(null)
  function resize(e:PointerEvent) {
    const from=start.current
    if(!from||from.id!==e.pointerId)return
    from.value=clampHeight(from.height+(e.clientY-from.y)*(dock.position==='top'?1:-1))
    from.section.style.setProperty('--timeline-live-height',from.value+'px')
    e.currentTarget.setAttribute('aria-valuenow',String(from.value))
    e.currentTarget.setAttribute('aria-valuetext',from.value+' pixels')
  }
  function finish(e:PointerEvent,cancel=false) {
    const from=start.current
    if(!from||from.id!==e.pointerId)return
    if(!cancel){resize(e);dock.update({height:from.value})}
    from.section.style.removeProperty('--timeline-live-height')
    e.currentTarget.setAttribute('aria-valuenow',String(cancel?from.height:from.value))
    e.currentTarget.setAttribute('aria-valuetext',(cancel?from.height:from.value)+' pixels')
    start.current=null
  }
  function key(e:KeyboardEvent) {
    const direction=dock.position==='top'?1:-1
    const step=e.shiftKey?48:16
    const values:Record<string,number>={ArrowUp:dock.height-direction*step,ArrowDown:dock.height+direction*step,Home:minHeight,End:maxHeight()}
    if(e.key in values){e.preventDefault();dock.update({height:clampHeight(values[e.key])})}
  }
  return <div className="timeline-resize" role="separator" aria-label="Timeline height" aria-orientation="horizontal" aria-valuemin={minHeight} aria-valuemax={maxHeight()}
    aria-valuenow={clampHeight(dock.height)} aria-valuetext={clampHeight(dock.height)+' pixels'} tabIndex={0} title="Drag to resize timeline or use the up and down arrow keys"
    onKeyDown={key} onPointerDown={e=>{if(e.button!==0||!e.isPrimary)return
      const section=e.currentTarget.closest('section');if(!section)return
      const height=section.getBoundingClientRect().height||dock.height
      start.current={id:e.pointerId,y:e.clientY,height,value:height,section};e.currentTarget.setPointerCapture(e.pointerId)
    }} onPointerMove={resize} onPointerUp={e=>finish(e)} onPointerCancel={e=>finish(e,true)} onLostPointerCapture={e=>finish(e,true)}/>
}
