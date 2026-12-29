'use client'

import { useEffect, useMemo, useState } from 'react'
import * as Y from 'yjs'
import { blocksOf, orderedBlocks, slotsOf, editorOrigin } from './model'

import {attributed,recordCut,type Revision} from './revisions'
type Props = { revision?:Revision; doc: Y.Doc; readOnly: boolean; onJump: (id: string) => void; onClose: () => void }
type Hit = { id: string; type: string; text: Y.Text; line: string; index: number; value: string }
type Run = { insert: string; attributes?: Record<string, unknown> }

function search(doc: Y.Doc, query: string, matchCase: boolean, wholeWords: boolean): Hit[] {
  if (!query) return []
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const word = '[\\p{L}\\p{N}\\p{M}_]'
  const expression = wholeWords ? `(?<!${word})${escaped}(?!${word})` : escaped
  const pattern = new RegExp(expression, matchCase ? 'gu' : 'giu')
  const result: Hit[] = []
  for (const block of orderedBlocks(doc)) {
    const text = block.get('text') as Y.Text
    const line = text.toString()
    for (const match of line.matchAll(pattern)) {
      result.push({ id: block.get('id'), type: block.get('type'), text, line, index: match.index!, value: match[0] })
    }
  }
  return result
}

function replace(hit: Hit, replacement: string, revision?:Revision) {
  const { text, index, value } = hit
  if (replacement === value) return
  // Keep shared prefix and suffix characters in place, including their CRDT
  // identities and styles. Compare code points to avoid splitting surrogates.
  const before = Array.from(value), after = Array.from(replacement)
  const limit = Math.min(before.length, after.length)
  let left = 0, right = 0
  while (left < limit && before[left] === after[left]) left++
  while (right < limit - left && before[before.length - right - 1] === after[after.length - right - 1]) right++
  const start = index + before.slice(0, left).join('').length
  const remove = before.slice(left, before.length - right).join('').length
  const addition = after.slice(left, after.length - right)
  const styled: Run[] = []
  // A pure insertion inherits its nearest retained character in the match.
  const styleStart = remove || !left ? start : start - before[left - 1].length
  const styleEnd = remove ? start + remove : styleStart + 1
  let offset = 0, consumed = 0
  for (const run of text.toDelta() as Run[]) {
    if (consumed === addition.length || offset >= styleEnd) break
    const lo = Math.max(styleStart - offset, 0), hi = Math.min(styleEnd - offset, run.insert.length)
    offset += run.insert.length
    if (hi <= lo) continue
    // Map existing style runs to the new characters. Additional characters
    // inherit the last replaced character's attributes.
    const count = offset >= styleEnd ? addition.length - consumed : Array.from(run.insert.slice(lo, hi)).length
    const part = addition.slice(consumed, consumed + count).join('')
    if (part) styled.push({ insert: part, attributes: run.attributes })
    consumed = Math.min(addition.length, consumed + count)
  }
  if (remove){if(revision)recordCut(text.parent as import('./model').ScriptBlock,start,start+remove,revision);text.delete(start,remove)}
  let at = start
  for (const run of styled) {
    text.insert(at, run.insert, attributed(run.attributes,revision))
    at += run.insert.length
  }
}

const pageSize = 50
const choiceStyle = { display: 'inline-flex', alignItems: 'center', gap: 5, margin: '12px 10px 2px 0' }

export default function FindReplace({ doc, readOnly, onJump, onClose,revision }: Props) {
  const [query, setQuery] = useState(''), [replacement, setReplacement] = useState('')
  const [matchCase, setMatchCase] = useState(false), [wholeWords, setWholeWords] = useState(false)
  const [documentVersion, setRevision] = useState(0), [limit, setLimit] = useState(pageSize), [notice, setNotice] = useState('')
  useEffect(() => {
    const refresh = () => setRevision(n => n + 1)
    const blocks = blocksOf(doc)
    blocks.observeDeep(refresh)
    const slots = slotsOf(doc)
    slots.observe(refresh)
    return () => { slots.unobserve(refresh); blocks.unobserveDeep(refresh) }
  }, [doc])
  const hits = useMemo(() => search(doc, query, matchCase, wholeWords), [doc, query, matchCase, wholeWords, documentVersion])

  function reset() { setLimit(pageSize); setNotice('') }
  function jump(hit: Hit) { onClose(); onJump(hit.id) }
  function change(one?: Hit) {
    if (readOnly || !query) return
    // Resolve again at click time in case another writer changed the text
    // between the displayed result and this transaction.
    const current = search(doc, query, matchCase, wholeWords)
    const targets = one ? current.filter(hit => hit.text === one.text && hit.index === one.index && hit.line === one.line) : current
    if (!targets.length) { setNotice('The text changed. Review the current matches.'); return }
    const changes = targets.filter(hit => hit.value !== replacement)
    if (!changes.length) { setNotice('The matching text already has that value.'); return }
    doc.transact(() => {
      for (let i = changes.length - 1; i >= 0; i--) replace(changes[i], replacement,revision)
    }, editorOrigin)
    setNotice(`Replaced ${changes.length} ${changes.length === 1 ? 'match' : 'matches'}.`)
  }

  return <>
    <h2>{readOnly ? 'Find in screenplay' : 'Find and replace'}</h2>
    <form onSubmit={event => { event.preventDefault(); if (hits[0]) jump(hits[0]) }}>
      <label htmlFor="screenplay-find">Find</label>
      <input id="screenplay-find" type="search" autoFocus autoComplete="off" value={query} placeholder="Search screenplay text" onChange={e => { setQuery(e.target.value); reset() }} />
      <div className="form-row">
        <label style={choiceStyle}><input style={{ width: 'auto', flex: 'none' }} type="checkbox" checked={matchCase} onChange={e => { setMatchCase(e.target.checked); reset() }} />Match case</label>
        <label style={choiceStyle}><input style={{ width: 'auto', flex: 'none' }} type="checkbox" checked={wholeWords} onChange={e => { setWholeWords(e.target.checked); reset() }} />Whole words</label>
      </div>
      {!readOnly && <>
        <label htmlFor="screenplay-replace">Replace with</label>
        <div className="form-row">
          <input id="screenplay-replace" autoComplete="off" value={replacement} placeholder="Replacement text" onChange={e => { setReplacement(e.target.value); setNotice('') }} />
          <button className="primary" type="button" disabled={!hits.some(hit => hit.value !== replacement)} onClick={() => change()}>Replace all</button>
        </div>
      </>}
    </form>
    <p role="status" aria-live="polite">{notice && `${notice} `}{query && (hits.length ? `${hits.length} ${hits.length === 1 ? 'match' : 'matches'}` : 'No matches.')}</p>
    <div className="doc-list" aria-label="Search results">
      {hits.slice(0, limit).map(hit => {
        const end = hit.index + hit.value.length
        return <div key={`${hit.id}:${hit.index}`} style={{ display: 'flex', alignItems: 'center', gap: 8, borderTop: '1px solid var(--line)' }}>
          <button type="button" style={{ flex: 1, minWidth: 0, border: 0 }} onClick={() => jump(hit)}>
            <span><small>{hit.type}</small><strong style={{ overflowWrap: 'anywhere' }}>{hit.index > 30 && '…'}{hit.line.slice(Math.max(0, hit.index - 30), hit.index)}<mark>{hit.value}</mark>{hit.line.slice(end, end + 38)}{end + 38 < hit.line.length && '…'}</strong></span>
          </button>
          {!readOnly && <button className="quiet" type="button" style={{ width: 'auto', border: 0 }} disabled={hit.value === replacement} onClick={() => change(hit)}>Replace</button>}
        </div>
      })}
      {hits.length > limit && <button type="button" className="quiet" onClick={() => setLimit(n => n + pageSize)}>Show more matches</button>}
    </div>
  </>
}
