'use client'

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import {useBoardSelection} from './boardGesture'
import {boardSlots} from './boardArrangement'
import { Copy, Maximize, Minus, Plus, Trash2 } from 'lucide-react'
import type * as Y from 'yjs'
import { beatDisplayColor, setBeatColor } from './sceneLayout'
import { sceneColors } from './writing'

type Beat = Y.Map<unknown>
export type BeatPoint = { x: number; y: number }
type Camera = BeatPoint & { scale: number }
type Gesture = {
  pointer: number
  origin: BeatPoint
  start: BeatPoint
  group?:Map<Beat,BeatPoint>
  beat?: Beat
  moved: boolean
}
type Props = {
  beats: Beat[]
  readOnly: boolean
  create: (point: BeatPoint, title?:string, description?:string) => string
  duplicate: (beat: Beat, point: BeatPoint) => string
  remove: (beat: Beat) => void
  change: (write: () => void) => void
  onJump: (id: string) => void
  edit: (beat: Beat) => ReactNode
}

const cardWidth = 220
const cardHeight = 126
const home: Camera = { x: 0, y: 0, scale: 1 }
const nameOf = (beat: Beat) => String(beat.get('title') || '') || 'Untitled beat'

export function beatPosition(beat: Beat, index: number): BeatPoint {
  const x = beat.get('canvasX'), y = beat.get('canvasY')
  return {
    x: typeof x === 'number' && Number.isFinite(x) ? x : 24 + index % 4 * 246,
    y: typeof y === 'number' && Number.isFinite(y) ? y : 24 + Math.floor(index / 4) * 155,
  }
}

function zoomAt(view: Camera, point: BeatPoint, scale: number): Camera {
  const next = Math.max(Math.min(.12, view.scale), Math.min(3, scale))
  const ratio = next / view.scale
  return { scale: next, x: point.x - (point.x - view.x) * ratio, y: point.y - (point.y - view.y) * ratio }
}

function fit(beats: Beat[], width: number, height: number): Camera {
  if (!beats.length || !width || !height) return home
  const points = beats.map(beatPosition)
  const left = Math.min(...points.map(p => p.x)), right = Math.max(...points.map(p => p.x)) + cardWidth
  const top = Math.min(...points.map(p => p.y)), bottom = Math.max(...points.map(p => p.y)) + cardHeight
  const scale = Math.min(1, Math.max(1, width - 48) / (right - left), Math.max(1, height - 48) / (bottom - top))
  return { scale, x: (width - (right - left) * scale) / 2 - left * scale, y: (height - (bottom - top) * scale) / 2 - top * scale }
}

export default function BeatCanvas({ beats, readOnly, create, duplicate, remove, change, onJump, edit }: Props) {
  const viewport = useRef<HTMLDivElement>(null), detail = useRef<HTMLDivElement>(null)
  const [selected, setSelected] = useState(''), [view, setView] = useState<Camera>(home)
  const importFile=useRef<HTMLInputElement>(null)
  const selection=useBoardSelection()
  function importRows(text:string){
    const lines=text.split(/\r?\n/).filter(line=>line.trim())
    if(readOnly||!lines.length)return
    const slot=boardSlots([...points.values()].map(p=>({...p,width:cardWidth,height:cardHeight})),{direction:'grid',columns:Math.min(4,Math.ceil(Math.sqrt(lines.length)))})
    const ids:string[]=[]
    change(()=>{for(const line of lines){
      const [title,...description]=line.split('\t')
      ids.push(create(slot(cardWidth,cardHeight),title.trim(),description.join(' ').trim()))
    }})
    selection.replace(ids);setSelected(ids[0])
  }
  const [draft,setDraft]=useState<Map<Beat,BeatPoint>|null>(null)
  const [panning, setPanning] = useState(false)
  const gesture = useRef<Gesture | null>(null)
  const titleFocus = useRef('')
  const initialBeats = useRef(beats)
  const active = beats.find(b => b.get('id') === selected)
  const color = active ? beatDisplayColor(active) : ''
  const points = new Map(beats.map((b, i) => [String(b.get('id')), draft?.get(b) ?? beatPosition(b,i)]))

  useLayoutEffect(() => {
    const el = viewport.current
    if (el) setView(fit(initialBeats.current, el.clientWidth, el.clientHeight))
  }, [])

  useEffect(() => {
    const el = viewport.current
    if (!el) return
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      if (gesture.current) return
      const bounds = el.getBoundingClientRect()
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? el.clientHeight : 1
      const factor = Math.exp(Math.max(-2, Math.min(2, -event.deltaY * unit * .002)))
      setView(v => zoomAt(v, { x: event.clientX - bounds.left, y: event.clientY - bounds.top }, v.scale * factor))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  function focusTitle() {
    const title = detail.current?.querySelector<HTMLInputElement>('input[aria-label="Beat title"]')
    title?.focus()
    title?.select()
  }
  useLayoutEffect(() => {
    if (active && titleFocus.current === selected) { titleFocus.current = ''; focusTitle() }
  }, [selected, active])

  const center = (): BeatPoint => ({ x: (viewport.current?.clientWidth || 0) / 2, y: (viewport.current?.clientHeight || 0) / 2 })
  function zoom(factor: number) { setView(v => zoomAt(v, center(), v.scale * factor)) }
  function fitBoard() {
    const el = viewport.current
    if (el) setView(fit(beats, el.clientWidth, el.clientHeight))
  }
  function selectNew(id: string) {
    if (!id) return
    selection.replace([id]);titleFocus.current = id
    setSelected(id)
  }
  function stagger(point: BeatPoint): BeatPoint {
    const all = [...points.values()]
    let { x, y } = point
    while (all.some(p => Math.abs(p.x - x) < 18 && Math.abs(p.y - y) < 18)) { x += 28; y += 28 }
    return {x, y}
  }
  function add(at: BeatPoint, spread: boolean) {
    if (readOnly) return
    const point = { x: (at.x - view.x) / view.scale - cardWidth / 2, y: (at.y - view.y) / view.scale - cardHeight / 2 }
    selectNew(create(spread ? stagger(point) : point))
  }
  function copy(beat: Beat) {
    if (readOnly) return
    const p = points.get(String(beat.get('id')))!
    selectNew(duplicate(beat, stagger({ x: p.x + 28, y: p.y + 28 })))
  }
  function move(beat: Beat, point: BeatPoint) {
    if (readOnly || !beats.includes(beat)) return
    change(() => { beat.set('canvasX', Math.round(point.x)); beat.set('canvasY', Math.round(point.y)) })
  }
  function start(e: PointerEvent<HTMLDivElement>) {
    if ((e.button !== 0 && e.button !== 1) || gesture.current) return
    const card = (e.target as HTMLElement).closest<HTMLElement>('[data-beat-id]')
    const beat = beats.find(b => b.get('id') === card?.dataset.beatId)
    if(!beat&&e.shiftKey){selection.handlers.onPointerDown(e);return}
    let group:Map<Beat,BeatPoint>|undefined
    if(beat&&e.button===0){
      const id=String(beat.get('id')),ids=selection.group(id,e.shiftKey||e.ctrlKey||e.metaKey)
      setSelected(ids.has(id)?id:[...ids].at(-1)||'')
      if(!ids.has(id))return
      group=new Map(beats.filter(b=>ids.has(String(b.get('id')))).map(b=>[b,points.get(String(b.get('id')))!]))
    }
    const drag = e.button === 0 && !readOnly ? beat : undefined
    gesture.current = {
      pointer: e.pointerId, origin: { x: e.clientX, y: e.clientY },
      start: drag ? points.get(String(drag.get('id')))! : { x: view.x, y: view.y }, beat: drag, group, moved: false,
    }
    // Keep native click and double-click targets on the cards.
    const captureTarget = card || e.currentTarget
    captureTarget.setPointerCapture?.(e.pointerId)
    if (e.button === 1) e.preventDefault()
  }
  function track(e: PointerEvent<HTMLDivElement>, end = false) {
    const g = gesture.current
    if (!g || g.pointer !== e.pointerId){if(end)selection.handlers.onPointerUp(e);else selection.handlers.onPointerMove(e);return}
    const dx = e.clientX - g.origin.x, dy = e.clientY - g.origin.y
    if (Math.abs(dx) + Math.abs(dy) > 3) g.moved = true
    if (g.moved) {
      if (g.beat) {
        const moved=new Map<Beat,BeatPoint>()
        for(const [b,p] of g.group||[])moved.set(b,{x:p.x+dx/view.scale,y:p.y+dy/view.scale})
        if(end)change(()=>{for(const [b,p] of moved){b.set('canvasX',Math.round(p.x));b.set('canvasY',Math.round(p.y))}})
        else setDraft(moved)
      } else {
        setPanning(!end)
        setView(v => ({ ...v, x: g.start.x + dx, y: g.start.y + dy }))
      }
    }
    if (end) {
      if (!g.moved && e.button === 0 && !(e.target as HTMLElement).closest('[data-beat-id]')){selection.clear();setSelected('')}
      cancel()
    }
  }
  function cancel() { gesture.current = null; setDraft(null); setPanning(false) }
  function keys(e: KeyboardEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement
    if (e.key === 'Escape' && active) {
      e.preventDefault(); selection.clear();setSelected(''); viewport.current?.focus({preventScroll:true}); return
    }
    if (target.closest('input, textarea, select, [contenteditable=true]')) return
    const beat = beats.find(b => b.get('id') === target.closest<HTMLElement>('[data-beat-id]')?.dataset.beatId)
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && active && !readOnly) {
      e.preventDefault(); copy(active); return
    }
    if (e.ctrlKey || e.metaKey || e.altKey || !viewport.current?.contains(target)) return
    const step = e.shiftKey ? 40 : 8
    const arrows: Record<string, BeatPoint> = {
      ArrowUp: { x: 0, y: -step }, ArrowDown: { x: 0, y: step },
      ArrowLeft: { x: -step, y: 0 }, ArrowRight: { x: step, y: 0 },
    }
    const delta = arrows[e.key]
    if (delta) {
      e.preventDefault()
      if (beat && !readOnly) { const p = points.get(String(beat.get('id')))!; move(beat, { x:p.x + delta.x, y:p.y + delta.y }) }
      else setView(v => ({ ...v, x: v.x - delta.x * 3, y: v.y - delta.y * 3 }))
    } else if (e.key === '+' || e.key === '=') { e.preventDefault(); zoom(1.25) }
    else if (e.key === '-') { e.preventDefault(); zoom(.8) }
    else if (e.key === '0') { e.preventDefault(); fitBoard() }
    else if (beat && e.key === 'Enter' && !readOnly) { e.preventDefault(); focusTitle() }
  }

  return <div className="beat-workspace" onKeyDown={keys} onPaste={e=>{
    if(readOnly||(e.target as HTMLElement).closest('input,textarea,[contenteditable="true"]'))return
    const text=e.clipboardData.getData('text/plain')
    if(text.trim()){e.preventDefault();importRows(text)}
  }}>
    <div className="canvas-controls">
      <div className="beat-actions">{!readOnly && <>
        <button type="button" className="tp-primary" onClick={() => add(center(), true)}><Plus size={15}/>Add beat</button>
        <input hidden ref={importFile} type="file" accept=".txt,.tsv,text/plain" onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(file)importRows(await file.text())}}/>
        <button type="button" title="Import one beat per line, with an optional tab-separated description" onClick={()=>importFile.current?.click()}>Import beats</button>
        {beats.length>1&&<button type="button" onClick={()=>{
          const slot=boardSlots([],{direction:'grid',columns:Math.max(1,Math.min(Math.ceil(Math.sqrt(beats.length)),Math.floor((viewport.current?.clientWidth||900)/(cardWidth+12))))})
          change(()=>{for(const beat of beats){const p=slot(cardWidth,cardHeight);beat.set('canvasX',p.x);beat.set('canvasY',p.y)}});fitBoard()
        }}>Auto arrange</button>}
        {active && <button type="button" className="tp-secondary" title="Duplicate selected beat (Ctrl/⌘ D)" onClick={() => copy(active)}><Copy size={14}/>Duplicate</button>}
      </>}</div>
      <div className="beat-zoom" role="group" aria-label="Board zoom">
        <button type="button" aria-label="Zoom out" onClick={() => zoom(.8)}><Minus size={15}/></button>
        <button type="button" aria-label="Reset zoom to 100 percent" title="Reset zoom to 100%" onClick={() => setView(v => zoomAt(v, center(), 1))}>{Math.round(view.scale * 100)}%</button>
        <button type="button" aria-label="Zoom in" onClick={() => zoom(1.25)}><Plus size={15}/></button>
        <button type="button" aria-label="Fit all beats" title="Fit all beats (0)" onClick={fitBoard}><Maximize size={14}/></button>
      </div>
    </div>
    <div className="beat-viewport" role="region" ref={viewport} tabIndex={0} aria-label="Freeform beat board"
      data-panning={panning || undefined} data-readonly={readOnly || undefined}
      style={{ backgroundSize: (20 * view.scale) + 'px ' + (20 * view.scale) + 'px', backgroundPosition: view.x + 'px ' + view.y + 'px' }}
      onPointerDown={start} onPointerMove={e => track(e)} onPointerUp={e => track(e, true)} onPointerCancel={e=>{selection.handlers.onPointerCancel(e);cancel()}} onLostPointerCapture={e=>{selection.handlers.onLostPointerCapture(e);cancel()}}
      onDoubleClick={e => {
        const target = e.target as HTMLElement
        if (target.closest('[data-beat-id]')) { if (!readOnly) focusTitle(); return }
        const rect = e.currentTarget.getBoundingClientRect()
        add({ x: e.clientX - rect.left, y: e.clientY - rect.top }, false)
      }}>
      {selection.marquee&&<div className="beat-marquee" style={selection.marquee}/>}<div data-board-background className="beat-stage" style={{ transform: 'translate('+view.x+'px, '+view.y+'px) scale('+view.scale+')' }}>
        <svg className="beat-connections" width="1" height="1" aria-hidden="true">{beats.map(b => {
          const id = String(b.get('id')), from = points.get(id), to = points.get(String(b.get('nextBeat')))
          if (!from || !to) return null
          const x = from.x + cardWidth/2, y = from.y + cardHeight/2, endX = to.x + cardWidth/2, endY = to.y + cardHeight/2
          return <path key={id} d={`M ${x} ${y} C ${(x+endX)/2} ${y}, ${(x+endX)/2} ${endY}, ${endX} ${endY}`}/>
        })}</svg>
        {beats.map(b => {
          const id = String(b.get('id')), p = points.get(id)!, hue = beatDisplayColor(b) || '#c2c5b9'
          return <button type="button" key={id} data-beat-id={id} data-board-entry={id} className="canvas-beat" aria-pressed={selection.selected.has(id)||id===selected}
            aria-label={'Beat '+nameOf(b)} onClick={e=>{if(!e.detail){selection.group(id,e.shiftKey);setSelected(id)}}}
            style={{ left:p.x, top:p.y, borderTopColor:hue, background:`linear-gradient(120deg, ${hue}36, ${hue}12), #fffffc` }}>
            <small>{String(b.get('status') || 'Planned')}</small><strong>{nameOf(b)}</strong><span>{String(b.get('description') || '')}</span>
          </button>
        })}
      </div>
      {!beats.length && <p className="canvas-empty">{readOnly ? 'No beats yet' : 'Double-click anywhere to add a beat'}</p>}
    </div>
    {active && <div className="beat-detail" ref={detail}>{edit(active)}
      <div className="tp-form-row">
        <label>Color<select disabled={readOnly} value={color} onChange={e => change(() => setBeatColor(active, e.target.value))}>
          <option value="">No color</option>{color && !Object.values(sceneColors).some(v => v === color) && <option value={color}>Custom color</option>}
          {Object.entries(sceneColors).map(([label, value]) => <option key={label} value={value}>{label}</option>)}
        </select></label>
        <label>Connect to<select disabled={readOnly} value={beats.some(b => b.get('id') === active.get('nextBeat')) ? String(active.get('nextBeat')) : ''}
          onChange={e => change(() => active.set('nextBeat', e.target.value))}>
          <option value="">No connection</option>{beats.filter(b => b !== active).map(b => <option key={String(b.get('id'))} value={String(b.get('id'))}>{nameOf(b)}</option>)}
        </select></label>
      </div>
      <div className="beat-detail-actions">
        {active.get('sceneId') ? <button type="button" className="tp-secondary" onClick={() => onJump(String(active.get('sceneId')))}>Open linked scene</button> : null}
        {!readOnly && <button className="tp-icon" type="button" title="Delete beat" aria-label="Delete beat" onClick={() => remove(active)}><Trash2 size={15}/></button>}
      </div>
    </div>}
  </div>
}
