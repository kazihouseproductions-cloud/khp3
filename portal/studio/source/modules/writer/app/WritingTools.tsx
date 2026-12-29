'use client'

import { useEffect,useReducer, useRef, useState } from 'react'
import { ChevronDown, ListVideo } from 'lucide-react'
import type * as Y from 'yjs'
import { editorOrigin,orderedBlocks, paragraphTypes, type BlockRow } from './model'
import { returnElement, returnsOf, defaultStyle, fontOptions, fontStack, sceneColor, sceneNumbers, editSceneNumber, stylesOf, type ElementStyle } from './writing'
import './writing.css'
import { ReferenceEntry } from './VisualDetails'
import { sceneKey } from './visualAssets'

export function SceneStrip({ doc, scenes, active, onJump, numbers }: { doc: Y.Doc; scenes: BlockRow[]; active?: string; onJump: (id: string) => void; numbers: Map<string, string> }) {
  const rail = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const parent = rail.current, item = parent?.querySelector<HTMLElement>('[aria-current="true"]')
    if (!parent || !item) return
    const a = item.getBoundingClientRect(), b = parent.getBoundingClientRect()
    if (a.left < b.left) parent.scrollLeft += a.left - b.left
    else if (a.right > b.right) parent.scrollLeft += a.right - b.right
  }, [active])
  if (!scenes.length) return null
  return <nav className="scene-strip" aria-label="Scene navigator">
    <label className="scene-picker"><ListVideo size={16}/> Scenes <ChevronDown size={12}/>
      <select aria-label="Jump to scene" value={active || scenes[0].id} onChange={e => onJump(e.target.value)}>
        {scenes.map(s => <option key={s.id} value={s.id}>{numbers.has(s.id) ? numbers.get(s.id) + ' · ' : ''}{s.text || 'Untitled scene'}</option>)}
      </select>
    </label>
    <div className="scene-rail" ref={rail}>{scenes.map(s => <button key={s.id} title={s.text || 'Untitled scene'}
      aria-current={s.id === active} onClick={() => onJump(s.id)}>
      <i style={{ backgroundColor: sceneColor(doc, s.id) || undefined }}/><b>{numbers.get(s.id)}</b>
      <span>{s.text.replace(/^(?:INT\.?\/EXT\.|EXT\.?\/INT\.|INT\.|EXT\.|I\/E\.)\s*/i, '').split(/\s+[-–—]\s+/)[0] || 'Untitled scene'}</span>
    </button>)}</div>
  </nav>
}

export {SceneColorPalette as ColorPicker} from './SceneColorControl'

export function NumberEditor({ doc, id, readOnly }: { doc: Y.Doc; id: string; readOnly: boolean }) {
  const numbers = sceneNumbers(doc), displayed = numbers.get(id) || ''
  const [value, setValue] = useState(displayed), [error, setError] = useState('')
  useEffect(() => { setValue(displayed); setError('') }, [displayed, id])
  const locked = doc.getMap('meta').get('sceneNumberLocked') === true
  const block = orderedBlocks(doc).find(b => b.get('id') === id && b.get('type') === 'Scene Heading')
  if (!block) return null
  const change = (label: string, automatic = false) => {
    if (readOnly) return
    const problem = editSceneNumber(doc, id, label, automatic)
    setError(problem)
    if (!problem) setValue(sceneNumbers(doc).get(id) || '')
  }
  return <form className="num-form" onSubmit={e => { e.preventDefault(); change(value) }}>
    <label>Scene number<input aria-label="Edit scene number" value={value} maxLength={16} placeholder="Unnumbered" disabled={readOnly || locked}
      onChange={e => { setValue(e.target.value); setError('') }}/></label>
    {!readOnly && <button type="submit" disabled={locked || value === displayed}>Apply</button>}
    {!readOnly && !locked && (Boolean(block.get('sceneNumber')) || !displayed) && <button type="button" onClick={() => change('', true)}>Use automatic</button>}
    {error && <small role="alert">{error}</small>}
  </form>
}

export function StyleEditor({ doc, initial, readOnly }: { doc: Y.Doc; initial?: string; readOnly: boolean }) {
  const types = [...new Set<string>([...paragraphTypes, ...orderedBlocks(doc).map(b => b.get('type'))])]
  const [type, setType] = useState(initial && types.includes(initial) ? initial : 'Action')
  const styles = stylesOf(doc), style = styles.get(type) || defaultStyle(type)
  const [,refresh]=useReducer(value=>value+1,0)
  useEffect(()=>{
    const returns=returnsOf(doc)
    styles.observe(refresh);returns.observe(refresh)
    return ()=>{styles.unobserve(refresh);returns.unobserve(refresh)}
  },[doc,styles])
  const change = (patch: Partial<ElementStyle>) => { if (!readOnly) doc.transact(()=>styles.set(type, { ...defaultStyle(type),...styles.get(type),...patch }),editorOrigin) }
  return <div className="style-editor">
    <label>Element<select value={type} onChange={e => setType(e.target.value)}>{types.map(t => <option key={t}>{t}</option>)}</select></label>
    <div className="style-pair"><label>Font<select disabled={readOnly} value={style.font} onChange={e => change({ font: e.target.value })}>
      {[...new Set([...fontOptions, style.font])].map(f => <option key={f}>{f}</option>)}</select></label>
      <label>Size<select disabled={readOnly} value={style.size} onChange={e => change({ size: Number(e.target.value) })}>
        {[...new Set([9, 10, 11, 12, 13, 14, 16, 18, 20, 24, style.size])].sort((a,b)=>a-b).map(n => <option key={n} value={n}>{n} pt</option>)}</select></label>
    </div>
    <div className="style-marks">{(['bold','italic','underline','caps'] as const).map((key, i) =>
      <button type="button" key={key} aria-pressed={style[key]} disabled={readOnly} onClick={() => change({ [key]: !style[key] })}>{['Bold','Italic','Underline','All caps'][i]}</button>)}</div>
    <div className="type-sample" style={{ fontFamily: fontStack(style.font), fontSize: style.size + 'pt', fontWeight: style.bold ? 700 : 400,
      fontStyle: style.italic ? 'italic' : 'normal', textDecoration: style.underline ? 'underline' : undefined, textTransform: style.caps ? 'uppercase' : undefined }}>
      {({ 'Scene Heading':'Int. Recording booth - Night', Character:'Maya', Dialogue:'Can you hear me now?', Parenthetical:'(listening)', Transition:'Cut to:', Shot:'Close on the dial' } as Record<string,string>)[type] || 'A red light flickers on the console.'}
    </div>
    <details className="style-return"><summary>Return key <span>{returnElement(doc,type)}</span></summary>
      <label>Next paragraph type<select disabled={readOnly} value={returnElement(doc,type)} onChange={e=>{
        const value=e.target.value;if(!readOnly)doc.transact(()=>returnsOf(doc).set(type,value),editorOrigin)
      }}>{[...new Set([...types,returnElement(doc,type)])].map(t=><option key={t}>{t}</option>)}</select></label>
      <small>Pressing Return at the end of {type} starts a new {returnElement(doc,type)} paragraph.</small>
    </details>
    {!readOnly&&<button className="line-btn" disabled={!styles.has(type)&&!returnsOf(doc).has(type)} onClick={()=>{
      doc.transact(()=>{styles.delete(type);returnsOf(doc).delete(type)},editorOrigin)
    }}>Reset this element</button>}

  </div>
}

export function MoodImage({ doc, id, readOnly }: { doc: Y.Doc; id: string; readOnly: boolean }) {
  return <ReferenceEntry doc={doc} owner={sceneKey(id)} readOnly={readOnly}/>
}
