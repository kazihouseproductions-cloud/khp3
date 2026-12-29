'use client'

import { useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Hash, LockKeyhole, X } from 'lucide-react'
import type * as Y from 'yjs'
import { editorOrigin, orderedBlocks } from './model'
import { editSceneNumber, removeSceneNumbers, sceneNumbers, sequenceSceneNumbers } from './writing'
import './scene-numbers.css'

type Props = { doc: Y.Doc; sceneId?: string; readOnly: boolean }
type Command = 'remove' | 'sequence' | null

export default function SceneNumberMenu(props: Props) {
  return <NumberTools key={props.doc.guid + '/' + (props.sceneId || '')} {...props}/>
}

function NumberTools({ doc, sceneId, readOnly }: Props) {
  const panelId = useId(), trigger = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [point, setPoint] = useState({ left: 8, top: 8 })
  const [scope, setScope] = useState<'all' | 'selected'>('all'), [start, setStart] = useState('1')
  const [pending, setPending] = useState<Command>(null), [error, setError] = useState(''), [status, setStatus] = useState('')
  const meta = doc.getMap('meta'), locked = meta.get('sceneNumberLocked') === true
  const numbers = open ? sceneNumbers(doc) : new Map<string, string>(), label = sceneId ? numbers.get(sceneId) || '' : ''
  const [edit, setEdit] = useState<{ original: string; value: string } | null>(null)
  const draft = edit?.original === label ? edit.value : label
  const headings = open ? orderedBlocks(doc).filter(b => b.get('type') === 'Scene Heading') : []
  const selectedAt = headings.findIndex(b => b.get('id') === sceneId)
  const heading = selectedAt >= 0 ? headings[selectedAt].get('text').toString() || 'Untitled scene' : ''
  const count = scope === 'selected' ? (selectedAt < 0 ? 0 : headings.length - selectedAt) : headings.length

  useLayoutEffect(() => {
    if (!open) return
    function place() {
      const bounds = trigger.current?.getBoundingClientRect(), box = panel.current
      if (!bounds || !box) return
      const left = Math.min(bounds.left, window.innerWidth - box.offsetWidth - 8)
      const top = Math.min(bounds.bottom + 6, window.innerHeight - box.offsetHeight - 8)
      setPoint({ left: Math.max(8, left), top: Math.max(8, top) })
    }
    const outside = (e: PointerEvent) => {
      if (!panel.current?.contains(e.target as Node) && !trigger.current?.contains(e.target as Node)) setOpen(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); setOpen(false); trigger.current?.focus() }
    }
    place()
    panel.current?.focus({ preventScroll: true })
    const resize = new ResizeObserver(place)
    if (panel.current) resize.observe(panel.current)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      resize.disconnect()
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  function reset() { setPending(null); setError(''); setStatus('') }
  function finish(problem: string, message: string) {
    setPending(null); setError(problem); setStatus(problem ? '' : message)
    if (!problem) setEdit(null)
  }
  function sequence(confirmed = false) {
    if (readOnly || !count) return
    if (locked && !confirmed) { reset(); setPending('sequence'); return }
    const from = scope === 'selected' ? sceneId : undefined
    const value = /^\d+$/.test(start) ? Number(start) : NaN
    finish(sequenceSceneNumbers(doc, from, value, confirmed), 'Numbered ' + count + (count === 1 ? ' scene.' : ' scenes.'))
  }

  return <>
    <button className="scene-number-trigger" ref={trigger} type="button" title="Scene numbers" aria-label="Scene numbers"
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? panelId : undefined}
      onClick={() => { setOpen(!open); reset(); setEdit(null) }}>
      <Hash size={16}/><span>Scene numbers</span><ChevronDown size={11}/>
    </button>
    {open && createPortal(<div className="scene-number-panel" id={panelId} ref={panel} role="dialog" aria-label="Scene numbers"
      tabIndex={-1} style={point} onBlur={e => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && e.relatedTarget !== trigger.current) setOpen(false)
      }}>
      <header><strong>Scene numbers</strong><button type="button" aria-label="Close scene numbers" onClick={() => { setOpen(false); trigger.current?.focus() }}><X size={16}/></button></header>
      <label className="scene-number-visibility"><input type="checkbox" checked={meta.get('sceneNumbers') !== false} disabled={readOnly}
        onChange={e => { meta.set('sceneNumbers', e.target.checked); reset() }}/>Show numbers on screenplay pages</label>
      {heading && <section>
        <h3>Selected scene</h3><p className="scene-number-heading" title={heading}>{heading}</p>
        <form className="scene-number-field" onSubmit={e => {
          e.preventDefault()
          if (!readOnly && !locked && sceneId) finish(editSceneNumber(doc, sceneId, draft), 'Scene label updated.')
        }}>
          <label>Scene label<input value={draft} placeholder="Unnumbered" maxLength={16} disabled={readOnly || locked}
            onChange={e => { setEdit({ original: label, value: e.target.value }); reset() }}/></label>
          <button type="submit" disabled={readOnly || locked || draft === label}>Apply</button>
        </form>
        <button type="button" className="scene-number-link" disabled={readOnly || locked || !label}
          onClick={() => { if (sceneId) finish(removeSceneNumbers(doc, sceneId), 'Scene number removed.') }}>Remove this scene number</button>
      </section>}
      <section>
        <h3>Sequential numbering</h3>
        <div className="scene-number-field"><label>Number from<select value={scope} disabled={readOnly || !headings.length}
          onChange={e => {
            const value = e.target.value === 'selected' ? 'selected' : 'all'
            setScope(value); setStart(value === 'selected' ? String(/^\d+$/.test(label) ? label : Math.max(1,selectedAt + 1)) : '1'); reset()
          }}>
          <option value="all">Beginning of script</option><option value="selected" disabled={selectedAt < 0}>Selected scene</option>
        </select></label>
        <label className="scene-number-start">Start at<input type="number" min="1" step="1" inputMode="numeric" value={start} disabled={readOnly || !headings.length}
          onChange={e => { setStart(e.target.value); reset() }}/></label></div>
        {pending === 'sequence'
          ? <div className="scene-number-confirm"><p>Replace the locked labels on {count} {count === 1 ? 'scene' : 'scenes'} starting at {start || '…'}?</p>
            <button type="button" onClick={() => sequence(true)}>Replace locked labels</button><button type="button" onClick={reset}>Cancel</button></div>
          : <button type="button" className="scene-number-action" disabled={readOnly || !count} onClick={() => sequence()}>{locked ? 'Resequence locked scenes…' : scope === 'all' ? 'Resequence all scenes' : 'Resequence from here'}</button>}
        {locked && <div className="scene-number-lock"><LockKeyhole size={13}/><span>Production numbers locked</span>
          {!readOnly && <button type="button" onClick={() => { doc.transact(() => meta.set('sceneNumberLocked', false), editorOrigin); reset() }}>Unlock</button>}</div>}
      </section>
      {pending === 'remove'
        ? <div className="scene-number-confirm"><p>Remove all {numbers.size} assigned scene numbers?</p>
          <button type="button" onClick={() => finish(removeSceneNumbers(doc), 'All scene numbers removed.')}>Remove all</button><button type="button" onClick={reset}>Cancel</button></div>
        : <button type="button" className="scene-number-link" disabled={readOnly || locked || !numbers.size}
          onClick={() => { reset(); setPending('remove') }}>Remove all scene numbers…</button>}
      {error && <p className="scene-number-error" role="alert">{error}</p>}
      {status && <p className="scene-number-status" role="status">{status}</p>}
    </div>, document.body)}
  </>
}
