import {Strip37 as Sheet60} from '../../Board37'
import {useState as state60,useEffect as effect60} from 'react'
'use client'
import {isScriptNote} from './feedback'

import { useEffect, useReducer, useRef, useState,useContext, type FormEvent, type ReactNode } from 'react'
import {ProjectProduction} from "./ProjectProduction"
import { ChartNoAxesColumnIncreasing,ArrowLeft, ArrowUpRight, Check, Copy, Download, Pencil, Plus, Trash2, X } from 'lucide-react'
import * as Y from 'yjs'
import './panels.css'
import Review from './ReviewPanel'
import RevisionSwitch from './RevisionSwitch'
import BeatCanvas, { beatPosition, type BeatPoint } from './BeatCanvas'
import {SceneCards, editText, SharedField} from './SceneCards'
import {beatDisplayColor,setBeatColor} from './sceneLayout'
import FileExport, { type ExportFile } from './FileExport'
import ScriptList from './ScriptList'
import {TitleDocument} from './TitleDocument'
import {TreatmentDocuments} from './TreatmentDocuments'
import {EditDepartmentButton,ProductionDepartmentTab} from './ProductionDepartmentTab'
import {activeDepartments,departmentName} from './departments'
import {DepartmentPicker} from './DepartmentPicker'
import {AssetName} from './AssetName'
import {presentationName,renameAsset} from './assetNames'
import {useOpenAsset} from './VisualDetails'
import {SheetScope,ProductionSheet,type ProductionView,type SheetWindow} from './ProductionSheet'
import {assetStage,cellValue,inheritedAssetStage} from './sheetData'
import {propLocationIndex} from './propLocations'
import {imagesFor,sceneKey,namedKey,assetKey,visualInventory} from './visualAssets'
import { addSceneProp, assetsOf, removeSceneProp, setPresence } from './assets'
import { breakdownCategory, departmentRemoved, canonicalElementText, parseSceneHeading, addTag, removedEntries, normalizedName, nameRange } from './catalog'
import { ColorPicker, MoodImage, NumberEditor } from './WritingTools'
import { sceneColor, sceneNumbers, sequenceSceneNumbers } from './writing'
import { editorOrigin, orderedBlocks } from './model'

type Pane = 'outline' | 'board' | 'notes' | 'production' | 'title' | 'review' | 'documents'
type Fields = Y.Map<unknown>
type User = { name: string; email: string }
type PanelProps = {
  pane: Pane
  undoManager?:Y.UndoManager|null
  sheetWindow?: SheetWindow
  productionTab?: string
  onDocumentChange?: (id:string)=>void
  onOpenDocuments?:(id?:string)=>void
  initialTreatmentId?: string
  onTreatmentCards?: (id:string)=>void
  onProductionTab?: (name: string) => void
  doc: Y.Doc
  activeId: string
  readOnly: boolean
  me: User
  onJump: (id: string) => void
  onClose: () => void
}
type Block = { id: string; type: string; text: string }
type Scene = { block: Block; number: string; members: Block[]; cast: Set<string> }
type Script = ReturnType<typeof readScript>
type ToolProps = Pick<PanelProps, 'doc' | 'activeId' | 'readOnly' | 'onJump'> & { script: Script }

const headings: Record<Pane, string> = {
  outline: 'Scene cards',
  board: 'Step board',
  notes: 'Script notes',
  production: 'Departments',
  title: 'Title page', review: 'Review', documents: 'Documents',
}
const beatStates = ['Planned', 'In progress', 'Written']
const str = (value: unknown): string => (value == null ? '' : String(value))
const field = (row: Fields, key: string) => str(row.get(key))
const pad = (value: string | number) => value === '' ? '—' : String(value).padStart(2, '0')
const sceneLabel = (scene: Scene) => `Sc. ${pad(scene.number)} · ${scene.block.text || 'Untitled scene'}`

const numberingOrigin = 'production-scene-numbers'
function sceneBlocks(doc: Y.Doc) {
  return orderedBlocks(doc)
    .filter((block) => block.get('type') === 'Scene Heading')
}
function letterSuffix(index: number) {
  let result = ''
  while (index > 0) {
    index--
    result = String.fromCharCode(65 + (index % 26)) + result
    index = Math.floor(index / 26)
  }
  return result
}

/** Preserve issued labels; fill only new headings and deterministic duplicate labels after an offline merge. */
export function reconcileLockedNumbers(doc: Y.Doc) {
  const issued = sceneNumbers(doc)
  const headings = sceneBlocks(doc).filter(heading => issued.has(heading.get('id')))
  const owners = new Map<string, Fields>()
  const used = new Set<string>()
  for (const heading of headings) {
    const number = field(heading, 'sceneNumber').trim().toUpperCase()
    if (!number) continue
    used.add(number)
    const existing = owners.get(number)
    // Prefer existing production/import labels to labels assigned during inserts.
    if (!existing || (existing.get('insertedSceneNumber') && !heading.get('insertedSceneNumber')))
      owners.set(number, heading)
  }
  const labels = headings.map((heading) => {
    const number = field(heading, 'sceneNumber').trim()
    return number && owners.get(number.toUpperCase()) === heading ? number : ''
  })
  const lastAssigned = labels.reduce((last, label, index) => (label ? index : last), -1)
  let highest = BigInt(0)
  for (const number of used) {
    const n = BigInt(/^\d+/.exec(number)?.[0] || 0)
    if (n > highest) highest = n
  }
  const suffixCounts = new Map<string, number>()
  const pending: { heading: Fields; number: string }[] = []
  labels.forEach((label, index) => {
    if (label) return
    let number: string
    if (index > lastAssigned) {
      // New scenes after the final issued number can use the next whole number.
      const neighbor=labels[index-1]?.match(/^([0-9]+)/)
      if(neighbor)highest=BigInt(neighbor[1])
      do {
        number = String(++highest)
      } while (used.has(number))
    } else {
      const previous = labels[index - 1] || '0'
      const base = previous.match(/^\d+/)?.[0] || previous.replace(/[^\p{L}\p{N}_-]/gu, '') || '0'
      // Leave A available immediately before the first B insertion.
      const nextFixed=labels[index+1]?.toUpperCase()
      const left=previous.toUpperCase()
      const priorLetters=left.slice(base.length).match(/^[A-Z]+/)?.[0]||''
      const letterIndex=[...priorLetters].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)
      let suffix=Math.max(letterIndex,suffixCounts.get(base)??(index>0&&nextFixed!==base+'B'?1:0))
      do { number=base+letterSuffix(++suffix) } while(used.has(number))
      const right=labels.slice(index+1).find(Boolean)?.toUpperCase()
      if(right&&right.match(/^\d+/)?.[0]===base){
        const rightLetters=right.slice(base.length).match(/^[A-Z]+/)?.[0]||''
        const limit=[...rightLetters].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)
        if(suffix>=limit){
          const child=left.match(/^(.*)-(\d+)$/)
          let prefix=child?child[1]:left, n=child?Number(child[2])+1:1
          if(right.startsWith(left+'-')){prefix=left+'-0';n=1}
          do { number=prefix+'-'+n++ } while(used.has(number))
        }
      }
      suffixCounts.set(base, suffix)
    }
    used.add(number.toUpperCase())
    labels[index] = number
    pending.push({ heading: headings[index], number })
  })
  if (!pending.length) return
  doc.transact(() => {
    for (const { heading, number } of pending) {
      heading.set('sceneNumber', number)
      heading.set('insertedSceneNumber', true)
    }
  }, numberingOrigin)
}

/** Mount for the lifetime of each writable screenplay, including while its editor is open. */
export function watchLockedSceneNumbers(doc: Y.Doc): () => void {
  const blocks = doc.getArray<Fields>('blocks'),
    meta = doc.getMap('meta')
  const onBlockChange = (events: Y.YEvent<Y.AbstractType<unknown>>[], txn: Y.Transaction) => {
    if (txn.origin === numberingOrigin) return
    const affected = events.some(
      (e) =>
        e.target === blocks ||
        (e instanceof Y.YMapEvent && (['type', 'sceneNumber', 'sceneNumberRemoved', 'sceneNumberAutomatic', 'sceneNumberStart'].some(key => e.keysChanged.has(key)))),
    )
    if (affected) reconcileLockedNumbers(doc)
  }
  const onLock = (event: Y.YMapEvent<unknown>) => {
    if (event.keysChanged.has('sceneNumberLocked')) reconcileLockedNumbers(doc)
  }
  // Snapshot existing labels once before observing inserts, including older drafts.
  if (!doc.getMap('meta').get('sceneNumberLocked')) {
    const labels = sceneNumbers(doc)
    doc.transact(() => {
      for (const b of sceneBlocks(doc)) {
        const label = labels.get(b.get('id'))
        if (label && !b.get('sceneNumber')) b.set('sceneNumber',label)
      }
    }, numberingOrigin)
  }
  blocks.observeDeep(onBlockChange)
  meta.observe(onLock)
  reconcileLockedNumbers(doc)
  return () => {
    blocks.unobserveDeep(onBlockChange)
    meta.unobserve(onLock)
  }
}
function lockSceneNumbers(doc: Y.Doc) {
  const headings = sceneBlocks(doc)
  const numbers = sceneNumbers(doc)
  doc.transact(() => {
    // Freeze the current presentation. Explicit numbers already in an FDX take priority.
    for (const heading of headings) {
      const label = numbers.get(heading.get('id'))
      if (label && !field(heading, 'sceneNumber').trim()) heading.set('sceneNumber', label)
    }
    doc.getMap('meta').set('sceneNumberLocked', true)
    reconcileLockedNumbers(doc)
  }, numberingOrigin)
}
function unlockAndRenumber(doc: Y.Doc) {
  doc.transact(() => {
    doc.getMap('meta').set('sceneNumberLocked', false)
    sequenceSceneNumbers(doc, undefined, 1)
  }, numberingOrigin)
}

function readScript(doc: Y.Doc) {
  const numbers = sceneNumbers(doc)
  const blocks = orderedBlocks(doc)
    .map((row) => ({
      id: field(row, 'id'),
      type: field(row, 'type')
        .toLowerCase()
        .replace(/[^a-z]/g, ''),
      text: canonicalElementText(field(row,'type'),field(row,'text')),
      sceneNumber: numbers.get(row.get('id')),
    }))
  const scenes: Scene[] = []
  const sceneFor = new Map<string, Scene>()
  const blocksById = new Map<string, Block>()
  const cast = new Map<string, { cues: { block: Block; cue: string }[]; words: number; scenes: Set<string> }>()
  let scene: Scene | undefined
  let speaker = ''
  let cue = ''
  for (const block of blocks) {
    blocksById.set(block.id, block)
    if (['sceneheading', 'slugline', 'scene'].includes(block.type)) {
      scene = { block, number: block.sceneNumber || '', members: [], cast: new Set() }
      scenes.push(scene)
    }
    if (scene) {
      scene.members.push(block)
      sceneFor.set(block.id, scene)
    }
    if (block.type === 'character') {
      cue = block.text.trim()
      speaker = normalizedName(nameRange(cue, 'Character').name)
      if (removedEntries(doc, 'Character').has(speaker)) speaker = ''
      if (speaker) {
        if (!cast.has(speaker)) cast.set(speaker, { cues: [], words: 0, scenes: new Set() })
        if (scene) {
          cast.get(speaker)!.scenes.add(scene.block.id)
          scene.cast.add(speaker)
        }
      }
    } else if (block.type === 'dialogue' && speaker && block.text.trim()) {
      const character = cast.get(speaker)!
      character.cues.push({ block, cue })
      character.words += block.text.trim().split(/\s+/).length
    } else if (!['parenthetical', 'dialogue'].includes(block.type)) speaker = ''
  }
  const assets=assetsOf(doc)
  for (const s of scenes) {
    const roster=assets.cast.get(s.block.id)
    s.cast=new Set([...(roster || [])].filter(([,p])=>p.speaking).map(([name])=>name))
    for (const name of roster?.keys() || []) {
      if (!cast.has(name)) cast.set(name,{cues:[],words:0,scenes:new Set()})
      cast.get(name)!.scenes.add(s.block.id)
    }
  }
  for (const [name,entry] of cast) for(const id of [...entry.scenes]) if(!assets.cast.get(id)?.has(name)) entry.scenes.delete(id)
  return { blocks, scenes, sceneFor, blocksById, cast, assets }
}

function uniqueRow(values: Record<string, unknown>) {
  const row = new Y.Map<unknown>()
  row.set('id', crypto.randomUUID())
  for (const [key, value] of Object.entries(values)) row.set(key, value)
  return row
}
function removeRow(rows: Y.Array<Fields>, row: Fields) {
  const index = rows.toArray().indexOf(row)
  if (index >= 0) rows.delete(index, 1)
}
function IconButton({ label, children, onClick }: { label: string; children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="tp-icon" title={label} aria-label={label} onClick={onClick}>
      {children}
    </button>
  )
}
function Jump({ id, onJump, children }: { id: string; onJump: (id: string) => void; children: ReactNode }) {
  return (
    <button className="tp-link" type="button" onClick={() => onJump(id)}>
      {children}
      <ArrowUpRight size={14} aria-hidden="true" />
    </button>
  )
}
function Empty({ children }: { children: ReactNode }) {
  return <p className="tp-empty">{children}</p>
}
function removeButton(rows: Y.Array<Fields>, row: Fields, label: string) {
  return (
    <IconButton label={label} onClick={() => removeRow(rows, row)}>
      <Trash2 size={14} />
    </IconButton>
  )
}

// Keep character-level changes collaborative, including edits in the middle of a field.
function SceneOptions({ script, empty = 'No linked scene' }: { script: Script; empty?: string }) {
  return (
    <>
      <option value="">{empty}</option>
      {script.scenes.map((scene) => (
        <option key={scene.block.id} value={scene.block.id}>
          {sceneLabel(scene)}
        </option>
      ))}
    </>
  )
}
function Board({ doc, script, readOnly, activeId, onJump, undoManager }: ToolProps & Pick<PanelProps,'undoManager'>) {
  const rows = doc.getArray<Fields>('beats')
  const beats = rows.toArray()
  const [layout, setLayout] = useState('Freeform')
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [sceneId, setSceneId] = useState('')
  const [status, setStatus] = useState(beatStates[0])
  function change(write: () => void) {
    if (readOnly) return
    undoManager?.stopCapturing()
    doc.transact(write, editorOrigin)
    undoManager?.stopCapturing()
  }
  function createBeat(title: string, scene: string, stage: string, point?: BeatPoint, description="") {
    if (readOnly) return ''
    const beat = uniqueRow({
      title: new Y.Text(title), description: new Y.Text(description), sceneId: scene, status: stage,
      ...(point ? { canvasX: Math.round(point.x), canvasY: Math.round(point.y) } : {}),
    })
    change(() => rows.push([beat]))
    return field(beat, 'id')
  }
  function duplicateBeat(beat: Fields, point: BeatPoint) {
    if (readOnly || !rows.toArray().includes(beat)) return ''
    const copy = beat.clone()
    copy.set('id', crypto.randomUUID())
    copy.set('canvasX', Math.round(point.x))
    copy.set('canvasY', Math.round(point.y))
    copy.set('beatColor', beatDisplayColor(beat))
    copy.set('independentColor', true)
    change(() => rows.push([copy]))
    return field(copy, 'id')
  }
  function deleteBeat(beat: Fields) {
    const index = beats.indexOf(beat)
    if (index < 0) return
    change(() => {
      // Older boards used array order as the position until a beat was dragged.
      beats.forEach((other, i) => {
        if (i > index && (!other.has('canvasX') || !other.has('canvasY'))) {
          const p = beatPosition(other, i)
          other.set('canvasX', p.x); other.set('canvasY', p.y)
        }
        if (other.get('nextBeat') === beat.get('id')) other.delete('nextBeat')
      })
      removeRow(rows, beat)
    })
  }
  const openCreate = (choice: string) => {
    setName('')
    setSceneId(script.sceneFor.get(activeId)?.block.id || '')
    setStatus(choice)
    setCreating(true)
  }
  const add = (event: FormEvent) => {
    event.preventDefault()
    if (readOnly || !name.trim()) return
    createBeat(name.trim(), sceneId, status)
    setCreating(false)
  }
  return (
    <>
      <div className="tp-tabs" aria-label="Step board layout">{['Freeform','Columns'].map(mode=><button key={mode} aria-pressed={layout===mode} onClick={()=>setLayout(mode)}>{mode}</button>)}</div>
      {creating && !readOnly && (
        <form className="tp-composer" onSubmit={add}>
          <div className="tp-row">
            <h3>New beat</h3>
            <IconButton label="Cancel new beat" onClick={() => setCreating(false)}>
              <X size={16} />
            </IconButton>
          </div>
          <label>
            Beat title
            <input
              autoFocus
              required
              maxLength={240}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="What happens in this beat?"
            />
          </label>
          <div className="tp-form-row">
            <label>
              Linked scene
              <select value={sceneId} onChange={(e) => setSceneId(e.target.value)}>
                <SceneOptions script={script} />
              </select>
            </label>
            <label>
              Status
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                {beatStates.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </div>
          <button className="tp-primary" disabled={!name.trim()}>
            Add beat
          </button>
        </form>
      )}
      {layout === 'Freeform' ? <BeatCanvas beats={beats} readOnly={readOnly} change={change}
        create={(point,title='',description='') => createBeat(title, script.sceneFor.get(activeId)?.block.id || '', beatStates[0], point,description)}
        duplicate={duplicateBeat} remove={deleteBeat} onJump={onJump}
        edit={beat => <>
          <SharedField single row={beat} name="title" label="Beat title" placeholder="Untitled beat" readOnly={readOnly}/>
          <SharedField row={beat} name="description" label="Beat description" placeholder="Add a description…" readOnly={readOnly}/>
          <div className="tp-form-row">
            <label>Linked scene<select disabled={readOnly} value={field(beat,'sceneId')} onChange={e => change(() => beat.set('sceneId',e.target.value))}><SceneOptions script={script}/></select></label>
            <label>Status<select disabled={readOnly} value={field(beat,'status') || beatStates[0]} onChange={e => change(() => beat.set('status',e.target.value))}>{beatStates.map(value => <option key={value}>{value}</option>)}</select></label>
          </div>
        </>}/>
        : <div className="tp-board">
        {beatStates.map((stage, index) => {
          const entries = beats.filter((beat) => (field(beat, 'status') || beatStates[0]) === stage)
          return (
            <section className="tp-lane" key={stage}>
              <div className="tp-lane-heading">
                <h3>
                  <i data-stage={index} />
                  {stage}
                </h3>
                <span className="tp-count">{entries.length}</span>
                {!readOnly && (
                  <IconButton label={`Add beat to ${stage}`} onClick={() => openCreate(stage)}>
                    <Plus size={16} />
                  </IconButton>
                )}
              </div>
              {entries.map((beat) => {
                const linked = field(beat, 'sceneId')
                const scene = script.sceneFor.get(linked)
                return (
                  <article className="tp-beat" style={beatDisplayColor(beat) ? { borderTop: '5px solid '+beatDisplayColor(beat),background: 'color-mix(in srgb, '+beatDisplayColor(beat)+' 22%, white)' } : undefined} key={field(beat, 'id')}>
                    <div className="tp-row">
                      <SharedField
                        single
                        row={beat}
                        name="title"
                        label="Beat title"
                        placeholder="Untitled beat"
                        readOnly={readOnly}
                      />
                      {!readOnly && <input className="beat-color-input" type="color" aria-label="Beat color" title="Change beat color" value={beatDisplayColor(beat) || '#a5bda0'} onChange={e=>change(() => setBeatColor(beat,e.target.value))}/>}
                      {!readOnly && <IconButton label="Duplicate beat" onClick={() => {
                        const point = beatPosition(beat, beats.indexOf(beat))
                        duplicateBeat(beat, { x:point.x + 28, y:point.y + 28 })
                      }}><Copy size={14}/></IconButton>}
                      {!readOnly && <IconButton label="Delete beat" onClick={() => deleteBeat(beat)}><Trash2 size={14}/></IconButton>}
                    </div>
                    {(!readOnly || field(beat, 'description')) && (
                      <SharedField
                        row={beat}
                        name="description"
                        label="Beat description"
                        placeholder="Add a description…"
                        readOnly={readOnly}
                      />
                    )}
                    {scene && imagesFor(doc,sceneKey(linked)).length>0 && <MoodImage doc={doc} id={linked} readOnly/>}
                    {scene && field(doc.getMap('sceneMoods'), linked) && <p className="beat-mood">Mood · {field(doc.getMap('sceneMoods'), linked)}</p>}
                    {scene && <Jump id={scene.block.id} onJump={onJump}>{`Scene ${pad(scene.number)}`}</Jump>}
                    {!readOnly && (
                      <div className="tp-beat-settings">
                        <label>
                          Scene
                          <select value={linked} onChange={(e) => change(() => beat.set('sceneId', e.target.value))}>
                            <SceneOptions script={script} />
                          </select>
                        </label>
                        <label>
                          Status
                          <select value={stage} onChange={(e) => change(() => beat.set('status', e.target.value))}>
                            {beatStates.map((s) => (
                              <option key={s}>{s}</option>
                            ))}
                          </select>
                        </label>
                      </div>
                    )}
                  </article>
                )
              })}
              {!entries.length && (
                <div className="tp-lane-empty">
                  {readOnly ? (
                    'No beats'
                  ) : (
                    <button type="button" onClick={() => openCreate(stage)}>
                      <Plus size={14} />
                      Add beat
                    </button>
                  )}
                </div>
              )}
            </section>
          )
        })}
      </div>}
    </>
  )
}

function readDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(+date)
    ? ''
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}
function EditNote({ note, cancel }: { note: Fields; cancel: () => void }) {
  const [original, setOriginal] = useState(() => field(note, 'body'))
  const [draft, setDraft] = useState(original)
  const current = field(note, 'body')
  const changed = current !== original
  const save = (event: FormEvent) => {
    event.preventDefault()
    if (draft.trim() && field(note, 'body') === original) {
      note.set('body', draft.trim())
      cancel()
    }
  }
  return (
    <form onSubmit={save} className="tp-edit">
      <label>
        Edit note
        <textarea autoFocus required rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} />
      </label>
      {changed && (
        <div role="status">
          This note changed while you were editing.{' '}
          <button
            type="button"
            className="tp-link"
            onClick={() => {
              setDraft(current)
              setOriginal(current)
            }}
          >
            Load latest note
          </button>
        </div>
      )}
      <div className="tp-actions">
        <button className="tp-primary" disabled={changed || !draft.trim()}>
          Save note
        </button>
        <button type="button" className="tp-secondary" onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}
function Notes({ doc, activeId, script, readOnly, onJump, me }: ToolProps & { me: User }) {
  const rows = doc.getArray<Fields>('notes')
  const notes = rows.toArray().filter(isScriptNote)
  const [filter, setFilter] = useState('Open')
  const [composing, setComposing] = useState(false)
  const [draft, setDraft] = useState('')
  const [anchor, setAnchor] = useState('')
  const [editId, setEditId] = useState('')
  const start = () => {
    setAnchor(script.blocksById.has(activeId) ? activeId : '')
    setDraft('')
    setComposing(true)
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (readOnly || !draft.trim()) return
    rows.push([
      uniqueRow({
        blockId: anchor,
        body: draft.trim(),
        createdAt: new Date().toISOString(),
        author: me.name || me.email || 'Writer',
        authorEmail: me.email,
        resolved: false,
      }),
    ])
    setComposing(false)
    setFilter('Open')
  }
  const selected = script.blocksById.get(activeId)
  const open = notes.filter((note) => !note.get('resolved')).length
  const visible = notes.filter((note) =>
    filter === 'Resolved' ? note.get('resolved') === true : !note.get('resolved'),
  )
  return (
    <>
      <div className="tp-tools">
        <div className="tp-tabs">
          {[
            ['Open', open],
            ['Resolved', notes.length - open],
          ].map(([key, count]) => (
            <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(String(key))}>
              {key}
              <span>{count}</span>
            </button>
          ))}
        </div>
        {!readOnly && !composing && (
          <button type="button" className="tp-primary" onClick={start}>
            <Plus size={15} />
            Add note
          </button>
        )}
      </div>
      {composing && !readOnly && (
        <form className="tp-composer" onSubmit={submit}>
          <div className="tp-row">
            <h3>New note</h3>
            <IconButton label="Cancel note" onClick={() => setComposing(false)}>
              <X size={16} />
            </IconButton>
          </div>
          <label>
            Note
            <textarea
              autoFocus
              required
              rows={3}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Write a note for the team…"
            />
          </label>
          <label>
            Attach to
            <select value={anchor} onChange={(e) => setAnchor(e.target.value)}>
              {selected && !script.scenes.some((s) => s.block.id === selected.id) && (
                <option value={selected.id}>Selected paragraph · {selected.text.slice(0, 70)}</option>
              )}
              <SceneOptions script={script} empty="Entire screenplay" />
            </select>
          </label>
          <button className="tp-primary" disabled={!draft.trim()}>
            Add note
          </button>
        </form>
      )}
      <div className="tp-note-list">
        {visible.map((note) => {
          const id = field(note, 'id'),
            anchorId = field(note, 'blockId'),
            author = field(note, 'author') || 'Writer',
            body = field(note, 'body')
          const block = script.blocksById.get(anchorId),
            scene = script.sceneFor.get(anchorId)
          const email = field(note, 'authorEmail').trim().toLowerCase()
          const own = email
            ? email === me.email.trim().toLowerCase()
            : [me.name, me.email]
                .filter(Boolean)
                .some((value) => value.trim().toLowerCase() === author.trim().toLowerCase())
          return (
            <article className="tp-note" key={id}>
              <div className="tp-note-header">
                <span className="tp-avatar" aria-hidden="true">
                  {author
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((word) => word[0])
                    .join('')
                    .toUpperCase()}
                </span>
                <div>
                  <strong>{author}</strong>
                  <time dateTime={field(note, 'createdAt')}>{readDate(field(note, 'createdAt'))}</time>
                </div>
                <div className="tp-note-actions">
                  {!readOnly && own && (
                    <IconButton label="Edit my note" onClick={() => setEditId(id)}>
                      <Pencil size={14} />
                    </IconButton>
                  )}
                  {!readOnly && (
                    <button
                      type="button"
                      className="tp-link"
                      onClick={() => note.set('resolved', !note.get('resolved'))}
                    >
                      {note.get('resolved') ? (
                        <>
                          <ArrowLeft size={13} />
                          Reopen
                        </>
                      ) : (
                        <>
                          <Check size={14} />
                          Resolve
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
              {editId === id && own && !readOnly ? (
                <EditNote note={note} cancel={() => setEditId('')} />
              ) : (
                <p className="tp-note-body">{body}</p>
              )}
              {block ? (
                <div className="tp-anchor">
                  <Jump id={block.id} onJump={onJump}>
                    {scene ? `Scene ${pad(scene.number)}` : 'Paragraph'}
                  </Jump>
                  <span title={block.text}>{block.text || 'Empty paragraph'}</span>
                </div>
              ) : (
                <span className="tp-note-origin">{anchorId ? 'Original paragraph removed' : 'Entire screenplay'}</span>
              )}
            </article>
          )
        })}
        {!visible.length && <Empty>{filter === 'Open' ? 'No open notes.' : 'No resolved notes.'}</Empty>}
      </div>
    </>
  )
}

function reportFile(name: string, lines: (string | number)[][]): ExportFile {
  const escape = (cell: string | number) => {
    const value = String(cell)
    const safe = /^[=+@\-\t\r]/.test(value) ? `'${value}` : value
    return `"${safe.replace(/"/g, '""')}"`
  }
  return { name, content: '\uFEFF' + lines.map(line=>line.map(escape).join(',')).join('\r\n') }
}
function SceneBreakdown({ doc, script, readOnly, activeId, onJump }: ToolProps) {
  const tags = doc.getArray<Fields>('breakdownTags')
  const [picked, setPicked] = useState(script.sceneFor.get(activeId)?.block.id || '')
  const available=activeDepartments(doc)
  const [selectedCategory,setCategory]=useState('Props')
  const category=available.includes(selectedCategory)?selectedCategory:available[0]||''
  const [item, setItem] = useState('')
  const [editing, setEditing] = useState('')
  const [message, setMessage] = useState('')
  const scene = script.sceneFor.get(picked) || script.scenes[0]
  if (!scene) return <Empty>Add a scene heading to create a breakdown.</Empty>
  const items = tags.toArray().filter(tag => field(tag, 'sceneId') === scene.block.id && !['Props','Cast'].includes(field(tag,'category')))
  const sceneProps = script.assets.byScene.get(scene.block.id)||[]
  const present = [...(script.assets.cast.get(scene.block.id)?.values()||[])].filter(p=>!p.speaking)
  const add = (event: FormEvent) => {
    event.preventDefault()
    if (readOnly || !category || !item.trim()) return
    const current = tags.toArray().find(tag => field(tag,'id') === editing && field(tag,'sceneId') === scene.block.id)
    if (current) {
      const previousCategory=field(current,'category'),previousName=field(current,'name')
      if(category===previousCategory){
        if(item.trim()!==previousName){
          const result=renameAsset(doc,namedKey(category,previousName),item)
          if(result.error){setMessage(result.error);return}
        }
      }else{
        doc.transact(()=>{ current.set('category',category); current.set('name',item.trim()) })
      }
      setEditing('')
    } else if (category==='Props') addSceneProp(doc,scene.block.id,item)
    else if (category==='Cast') setPresence(doc,scene.block.id,item,true)
    else if (!addTag(doc,scene.block.id,category,item)) { setMessage('That item is already in this scene.'); return }
    setMessage('')
    setItem('')
  }
  return (
    <div className="tp-section">
      <label>
        Scene
        <select
          value={scene.block.id}
          onChange={(e) => {
            setPicked(e.target.value)
            setEditing(''); setMessage(''); setItem('')
          }}
        >
          {script.scenes.map((s) => (
            <option key={s.block.id} value={s.block.id}>
              {sceneLabel(s)}
            </option>
          ))}
        </select>
      </label>
      <div className="tp-row">
        <h3>{parseSceneHeading(scene.block.text).location||'Untitled location'}</h3>
        <Jump id={scene.block.id} onJump={onJump}>
          Open scene
        </Jump>
      </div>
      <div>
        <h4>Speaking cast</h4>
        {scene.cast.size ? (
          <div className="tp-chips">
            {Array.from(scene.cast, (name) => (
              <AssetName key={name} doc={doc} name={name} assetKey={namedKey('Cast',name)} displayLabel={presentationName(name)} readOnly={readOnly}/>
            ))}
          </div>
        ) : (
          <p className="tp-hint">No character cues in this scene.</p>
        )}
      </div>
      <div>
        {present.length>0 && <><h4>Non-speaking cast</h4><div className="tp-chips">{present.map(p=><AssetName key={p.name} doc={doc} name={p.name} assetKey={namedKey('Cast',p.name)} displayLabel={presentationName(p.name)} readOnly={readOnly}/>)}</div></>}
        <h4>Breakdown items</h4>
        {sceneProps.length>0 && <ul className="tp-item-list">{sceneProps.map(p=><li key={p.id}><span className="tp-category">Props</span><AssetName doc={doc} name={p.name} assetKey={assetKey('Props',p.id)} readOnly={readOnly}/>
          <small>{p.scenes.size} {p.scenes.size===1?'scene':'scenes'}</small>
          {p.scenes.get(scene.block.id)?.find(u=>u.blockId) && <Jump id={p.scenes.get(scene.block.id)!.find(u=>u.blockId)!.blockId} onJump={onJump}>Show in script</Jump>}
          {!readOnly && <IconButton label={'Remove '+p.name+' from scene'} onClick={()=>removeSceneProp(doc,scene.block.id,p.id)}><Trash2 size={14}/></IconButton>}</li>)}</ul>}
        {items.length ? (
          <ul className="tp-item-list">
            {items.map((tag) => (
              <li key={field(tag, 'id')}>
                <span className="tp-category">{field(tag, 'category')}</span>
                <AssetName doc={doc} name={field(tag,'name')} assetKey={namedKey(field(tag,'category'),field(tag,'name'))} readOnly={readOnly}/>
                {field(tag,'blockId') && script.blocksById.has(field(tag,'blockId')) && <Jump id={field(tag,'blockId')} onJump={onJump}>Show in script</Jump>}
                {!readOnly && <IconButton label={'Edit '+field(tag,'name')} onClick={()=>{setCategory(field(tag,'category'));setItem(field(tag,'name'));setEditing(field(tag,'id'))}}><Pencil size={14}/></IconButton>}
                {!readOnly && removeButton(tags, tag, `Remove ${field(tag, 'name')}`)}
              </li>
            ))}
          </ul>
        ) : (
          !sceneProps.length && <p className="tp-hint">No breakdown items for this scene.</p>
        )}
      </div>
      {!readOnly && (
        <form className="tp-tag-form" onSubmit={add}>
          <label>
            Category
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {available.map((kind) => (
                <option key={kind}>{kind}</option>
              ))}
            </select>
          </label>
          <label>
            Item
            <input value={item} onChange={(e) => setItem(e.target.value)} placeholder="e.g. Field recorder" required />
          </label>
          <button className="tp-primary" disabled={!item.trim()}>
            <Plus size={14} />
            {editing ? 'Save item' : 'Add item'}
          </button>
          {editing && <button type="button" onClick={()=>{setEditing('');setItem('')}}>Cancel</button>}
          {message && <span role="status">{message}</span>}
        </form>
      )}
    </div>
  )
}
function sortedCast(script: Script) {
  return [...script.cast.entries()].sort((a, b) => b[1].cues.length - a[1].cues.length || a[0].localeCompare(b[0]))
}
function Cast({
  doc,readOnly,script,
  speaker,
  onSelect,
  onJump,
}: {
  doc:Y.Doc;readOnly:boolean;script: Script
  speaker: string
  onSelect: (name: string) => void
  onJump: (id: string) => void
}) {
  const openAsset=useOpenAsset(),cast = sortedCast(script)
  if (!cast.length) return <Empty>Add character cues and dialogue to build the cast report.</Empty>
  const picked = script.cast.get(speaker)
  return (
    <div className="tp-cast">
      <label>
        Character cues
        <select value={picked ? speaker : ''} onChange={(e) => onSelect(e.target.value)}>
          <option value="">All characters</option>
          {cast.map(([name]) => (
            <option key={name} value={name}>{presentationName(name)}</option>
          ))}
        </select>
      </label>
      <div className="tp-table-wrap">
        <table>
          <thead>
            <tr>
              <th>Character</th>
              <th>Scenes</th>
              <th>Speeches</th>
              <th>Words</th>
            </tr>
          </thead>
          <tbody>
            {cast
              .filter(([name]) => !picked || speaker === name)
              .map(([name, stats]) => (
                <tr key={name}>
                  <th scope="row" onClick={()=>openAsset(namedKey('Cast',name))}><AssetName doc={doc} name={name} assetKey={namedKey('Cast',name)} displayLabel={presentationName(name)} readOnly={readOnly}/></th>
                  <td>{stats.scenes.size}</td>
                  <td>{stats.cues.length}</td>
                  <td>{stats.words.toLocaleString()}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {picked && (
        <div className="tp-cue-report">
          {picked.cues.length ? (
            picked.cues.map(({ block, cue }) => {
              const scene = script.sceneFor.get(block.id)
              return (
                <article key={block.id}>
                  <div className="tp-row">
                    <span className="tp-num">{cue}</span>
                    <Jump id={block.id} onJump={onJump}>
                      {scene ? 'Scene ' + pad(scene.number) : 'Open dialogue'}
                    </Jump>
                  </div>
                  <blockquote>{block.text}</blockquote>
                </article>
              )
            })
          ) : (
            <Empty>No dialogue follows this character’s cues.</Empty>
          )}
        </div>
      )}
    </div>
  )
}
function Alternatives({ doc, script, readOnly, activeId, onJump }: ToolProps) {
  const rows = doc.getArray<Fields>('alternateDialogue')
  const [sceneId, setSceneId] = useState(script.sceneFor.get(activeId)?.block.id || '')
  const [lineId, setLineId] = useState(activeId)
  const [draft, setDraft] = useState('')
  const scene = script.sceneFor.get(sceneId) || script.scenes[0]
  const lines = (scene ? scene.members : script.blocks).filter((block) => block.type === 'dialogue')
  const line = lines.find((b) => b.id === lineId) || lines[0]
  const alternatives = rows.toArray().filter((row) => field(row, 'blockId') === line?.id)
  const add = (event: FormEvent) => {
    event.preventDefault()
    if (line && !readOnly && draft.trim()) {
      rows.push([uniqueRow({ blockId: line.id, text: new Y.Text(draft.trim()) })])
      setDraft('')
    }
  }
  const swap = (alternative: Fields) => {
    if (readOnly || !line) return
    const block = doc
      .getArray<Fields>('blocks')
      .toArray()
      .find((b) => field(b, 'id') === line.id)
    const text = block?.get('text'),
      alternate = alternative.get('text')
    if (!(text instanceof Y.Text) || !(alternate instanceof Y.Text) || !alternate.toString().trim()) return
    const original = text.toString(),
      next = alternate.toString()
    doc.transact(() => {
      editText(text, next)
      editText(alternate, original)
    }, 'screenplay-editor')
  }
  return (
    <div className="tp-section">
      {scene && (
        <label>
          Scene
          <select
            value={scene.block.id}
            onChange={(e) => {
              setSceneId(e.target.value)
              setLineId('')
              setDraft('')
            }}
          >
            {script.scenes.map((s) => (
              <option key={s.block.id} value={s.block.id}>
                {sceneLabel(s)}
              </option>
            ))}
          </select>
        </label>
      )}
      {line ? (
        <>
          <label>
            Dialogue
            <select
              value={line.id}
              onChange={(e) => {
                setLineId(e.target.value)
                setDraft('')
              }}
            >
              {lines.map((b, i) => (
                <option key={b.id} value={b.id}>
                  {i + 1}. {b.text.slice(0, 95) || 'Empty dialogue'}
                </option>
              ))}
            </select>
          </label>
          <div className="tp-current-line">
            <div className="tp-row">
              <h4>Current line</h4>
              <Jump id={line.id} onJump={onJump}>
                Open dialogue
              </Jump>
            </div>
            <blockquote>{line.text || 'Empty dialogue'}</blockquote>
          </div>
          {alternatives.map((row, i) => (
            <div className="tp-alt" key={field(row, 'id')}>
              <div className="tp-row">
                <h4>Alternate {i + 1}</h4>
                {!readOnly && removeButton(rows, row, 'Delete alternate')}
              </div>
              <SharedField row={row} name="text" label={`Alternate ${i + 1}`} readOnly={readOnly} />
              {!readOnly && (
                <button
                  type="button"
                  className="tp-secondary"
                  onClick={() => swap(row)}
                  disabled={!field(row, 'text').trim()}
                >
                  Swap with current line
                </button>
              )}
            </div>
          ))}
          {!readOnly && (
            <form onSubmit={add} className="tp-new-alt">
              <label>
                New alternate
                <textarea
                  rows={2}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Write another version of this line…"
                  required
                />
              </label>
              <button className="tp-primary" disabled={!draft.trim()}>
                <Plus size={14} />
                Add alternate
              </button>
            </form>
          )}
        </>
      ) : (
        <p className="tp-hint">No dialogue in this scene.</p>
      )}
    </div>
  )
}
function Production(props: ToolProps & {reportsOnly?:boolean} & Pick<PanelProps, 'productionTab' | 'onProductionTab' | 'undoManager' | 'sheetWindow'>) {
  const { doc, script, readOnly } = props
  const departments=activeDepartments(doc)
  const requested=breakdownCategory(props.productionTab||'')
  const [reportKind,chooseReportKind]=useState('Scene breakdown')
  const tab=props.reportsOnly?reportKind:requested==='Overall'||departments.includes(requested)?requested:'Scene breakdown'
  const setTab = (name: string) => props.onProductionTab?.(name)
  const contextWindow=useContext(SheetScope),sheetWindow=props.sheetWindow||contextWindow
  const sceneScope=sheetWindow?.scene||undefined
  const categoryTabs=['Overall','Scene breakdown',...departments]
  const [stageFilters,setStageFilters]=useState(()=>new Map<string,string>())
  const [view,setView]=useState<ProductionView>('sheet')
  const departmentRail=useRef<HTMLDivElement>(null)
  function openDepartment(name:string){
    setView('sheet');setTab(name);setReport(null)
    requestAnimationFrame(()=>departmentRail.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({preventScroll:true}))
  }
  useEffect(()=>{
    const rail=departmentRail.current,button=rail?.querySelector<HTMLButtonElement>('[aria-pressed=true]')
    if(!rail||!button)return
    const tabBounds=button.getBoundingClientRect(),bounds=rail.getBoundingClientRect()
    if(tabBounds.right>bounds.right)rail.scrollLeft+=tabBounds.right-bounds.right
    else if(tabBounds.left<bounds.left)rail.scrollLeft-=bounds.left-tabBounds.left
  },[tab])
  const [speaker, setSpeaker] = useState('')
  const [report,setReport] = useState<{file:ExportFile;source:'report'|'sheet'} | null>(null)
  const [scope,setScope] = useState('')
  const [department,setDepartment] = useState('')
  const saveCsv = (name:string,lines:(string|number)[][],source:'report'|'sheet'='report')=>setReport({file:reportFile(name,lines),source})
  const reportOutput=report&&<FileExport key={report.file.name} file={report.file} scriptId={new URLSearchParams(location.search).get('script')||undefined}/>
  const [confirmRenumber, setConfirmRenumber] = useState(false)
  const meta = doc.getMap<unknown>('meta')
  const locked = meta.get('sceneNumberLocked') === true
  const activeScene = script.sceneFor.get(props.activeId)?.block.id || script.scenes[0]?.block.id
  const [numberScene, setNumberScene] = useState('')
  const numberedScene = script.scenes.some(s => s.block.id === numberScene) ? numberScene : activeScene
  const exportReport = () => {
    const stem =
      (field(meta, 'title') || 'screenplay').replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-+|-+$/g, '') || 'screenplay'
    if (tab === 'Props') {
      const {locationsByProp}=propLocationIndex(doc)
      const props=[...visualInventory(doc).items.values()].filter(item=>item.category==='Props').sort((a,b)=>a.name.localeCompare(b.name))
      saveCsv(stem+'-props.csv', [['Prop','Locations','Scene count','Scenes','Stage','Assigned to','Due date'],...props.map(p=>[
        p.name,(locationsByProp.get(p.key)||[]).map(l=>l.name).join(', '),p.scenes.size,
        script.scenes.filter(s=>p.scenes.has(s.block.id)).map(s=>s.number).join(', '),
        assetStage(doc,p.key)||inheritedAssetStage(doc,p.key,imagesFor(doc,p.key)[0]?.stage),cellValue(doc,p.key,'Assigned to'),cellValue(doc,p.key,'Due date')
      ])])
      return
    }
    if (tab === 'Locations') {
      const {propsByLocation,sceneIdsByLocation}=propLocationIndex(doc)
      const locations=[...sceneIdsByLocation].sort(([a],[b])=>a.localeCompare(b))
      saveCsv(stem+'-locations.csv',[['Location','Props','Scene count','Scenes'],...locations.map(([key,ids])=>[
        JSON.parse(key)[1],(propsByLocation.get(key)||[]).map(p=>p.name).join(', '),ids.size,
        script.scenes.filter(s=>ids.has(s.block.id)).map(s=>s.number).join(', ')
      ])])
      return
    }
    if (tab === 'Cast') {
      const selected = script.cast.get(speaker)
      if (selected) {
        saveCsv(`${stem}-character-cues.csv`, [
          ['Character', 'Cue', 'Scene', 'Heading', 'Dialogue'],
          ...selected.cues.map(({ block, cue }) => {
            const scene = script.sceneFor.get(block.id)
            return [speaker, cue, scene?.number || '', scene?.block.text || '', block.text]
          }),
        ])
        return
      }
      const rows = sortedCast(script)
      saveCsv(`${stem}-cast.csv`, [
        ['Character', 'Scenes', 'Speeches', 'Dialogue words'],
        ...rows.map(([name, s]) => [name, s.scenes.size, s.cues.length, s.words]),
      ])
      return
    }
    const tags = doc.getArray<Fields>('breakdownTags').toArray()
    const lines: (string | number)[][] = [['Scene', 'Heading', 'Location', 'Speaking cast', 'Non-speaking cast', 'Category', 'Item', 'Script paragraph']]
    for (const scene of script.scenes) {
      if (scope && scene.block.id !== scope) continue
      const items = tags.filter(tag => !departmentRemoved(doc,field(tag,'category')) && !['Props','Cast'].includes(field(tag,'category')) && field(tag,'sceneId') === scene.block.id && (!department || field(tag,'category') === department))
      const location = nameRange(scene.block.text,'Location').name
      const people=[...(script.assets.cast.get(scene.block.id)?.values()||[])]
      const shared = [scene.number, scene.block.text, removedEntries(doc,'Location').has(normalizedName(location)) ? '' : location, [...scene.cast].join(', '),people.filter(p=>!p.speaking).map(p=>p.name).join(', ')]
      const props=!departmentRemoved(doc,'Props')&&(!department||department==='Props') ? script.assets.byScene.get(scene.block.id)||[] : []
      for(const p of props) {
        const block=p.scenes.get(scene.block.id)?.find(u=>u.blockId)?.blockId
        lines.push([...shared,'Props',p.name,block?script.blocksById.get(block)?.text||'':''])
      }
      if(department==='Cast') for(const p of people) lines.push([...shared,'Cast',p.name,script.blocksById.get(p.blockId)?.text||''])
      if (!items.length && !department && !props.length) lines.push([...shared, '', '', ''])
      for (const item of items) lines.push([...shared, field(item, 'category'), field(item, 'name'), script.blocksById.get(field(item,'blockId'))?.text || ''])
    }
    saveCsv(`${stem}-breakdown.csv`, lines)
  }
  if(props.reportsOnly)return <details className="production-disclosure"><summary>Numbering, revisions and production reports</summary>
      <div className="tp-tools">
        <div className="tp-production-options">
          <label className="tp-check">
            <input
              type="checkbox"
              checked={meta.get('sceneNumbers') !== false}
              disabled={readOnly}
              onChange={(e) => meta.set('sceneNumbers', e.target.checked)}
            />
            Show scene numbers
          </label>
          <RevisionSwitch doc={doc} readOnly={readOnly}/>
        </div>
        <label>CSV report<select value={reportKind} onChange={e=>{chooseReportKind(e.target.value);setReport(null)}}><option value="Scene breakdown">Scenes and departments</option><option value="Cast">Cast</option><option value="Props">Props</option></select></label>
        <button className="tp-secondary" onClick={exportReport} type="button">
          <Download size={15} />
          Export CSV
        </button>
      </div>
      {tab === 'Scene breakdown' && <div className="tp-actions report-filters"><label>Report scenes<select value={scope} onChange={e=>{setScope(e.target.value);setReport(null)}}><SceneOptions script={script} empty="All scenes"/></select></label>
        <label>Report department<select value={department} onChange={e=>{setDepartment(e.target.value);setReport(null)}}><option value="">All departments</option>{activeDepartments(doc).map(c=><option key={c} value={c}>{departmentName(doc,c)}</option>)}</select></label></div>}

      {numberedScene && <div className="number-tools"><label>Numbering for scene<select aria-label="Choose scene to number" value={numberedScene}
        onChange={e => setNumberScene(e.target.value)}>{script.scenes.map(s => <option value={s.block.id} key={s.block.id}>{sceneLabel(s)}</option>)}</select></label>
        <NumberEditor doc={doc} id={numberedScene} readOnly={readOnly}/></div>}
      <div className="tp-numbering">
        <div>
          <strong>Scene numbering</strong>
          <p>
            {locked
              ? 'Locked numbers stay with their scenes. Inserted scenes receive new numbers.'
              : 'Scene numbers follow screenplay order with room for custom production labels.'}
          </p>
        </div>
        {!readOnly &&
          (!locked ? (
            <button
              className="tp-secondary"
              disabled={!script.scenes.length}
              type="button"
              onClick={() => {
                setConfirmRenumber(false)
                lockSceneNumbers(doc)
              }}
            >
              Lock scene numbers
            </button>
          ) : !confirmRenumber ? (
            <button className="tp-secondary" type="button" onClick={() => setConfirmRenumber(true)}>
              Unlock and renumber…
            </button>
          ) : (
            <div className="tp-renumber">
              <p>Replace all scene numbers with 1 through {script.scenes.length} in screenplay order?</p>
              <div className="tp-actions">
                <button
                  type="button"
                  className="tp-primary"
                  onClick={() => {
                    unlockAndRenumber(doc)
                    setConfirmRenumber(false)
                  }}
                >
                  Unlock and renumber
                </button>
                <button type="button" className="tp-secondary" onClick={() => setConfirmRenumber(false)}>
                  Cancel
                </button>
              </div>
            </div>
          ))}
      </div>
      {report?.source==='report'&&reportOutput}
      </details>
  return (
    <>
      {readOnly&&<p className="production-permission">View only. Open an editable copy to add categories, rows and columns.</p>}
      <div className="production-department-navigation">
        <nav className="tp-production-tabs" aria-label="Department sheets">
          <div className="production-department-rail" ref={departmentRail}>
            {categoryTabs.map(name=>['Overall','Scene breakdown'].includes(name)?<button type="button" key={name} aria-pressed={tab===name} onClick={()=>{setTab(name);setReport(null)}}><ChartNoAxesColumnIncreasing size={15} aria-hidden/>{name==='Overall'?'Overall':'Scenes'}</button>:
              <ProductionDepartmentTab key={name} doc={doc} category={name} sceneId={sceneScope} stageFilter={stageFilters.get(name)} active={tab===name} readOnly={readOnly} open={()=>{setTab(name);setReport(null)}}/>)}

          </div>
          {!readOnly&&<DepartmentPicker doc={doc} active={categoryTabs} onChoose={openDepartment}/>}
        </nav>
      </div>
      {tab==='Scene breakdown'&&<ProjectProduction scene={sceneScope} doc={doc} open={openDepartment} readOnly={readOnly}/>}
      <Overall60 active={tab==='Overall'} locked={readOnly}><ProductionSheet key={tab} stageScope={{value:stageFilters.get(tab)||'',change:value=>setStageFilters(previous=>new Map(previous).set(tab,value))}} sheetWindow={sheetWindow||undefined} departmentControls={tab!=='Overall'&&tab!=='Scene breakdown'&&!readOnly?<EditDepartmentButton doc={doc} category={tab} onRemove={()=>openDepartment('Scene breakdown')}/>:undefined} doc={doc} undoManager={props.undoManager} tab={tab} activeId={props.activeId} readOnly={readOnly} view={view} onView={setView} manage={openDepartment} jump={props.onJump} exportRows={rows=>saveCsv(tab.toLowerCase().replace(/ /g,'-')+'-sheet.csv',rows,'sheet')} sheetExport={report?.source==='sheet'?reportOutput:null}>
      {tab==='Scene breakdown'&&<details className="production-disclosure"><summary>Edit scene breakdown</summary><SceneBreakdown {...props}/></details>}
      {tab==='Cast'&&<details className="production-disclosure"><summary>Manage names and dialogue cues</summary><ScriptList kind="Character" doc={doc} readOnly={readOnly} onJump={props.onJump}/><Cast doc={doc} readOnly={readOnly} script={script} speaker={speaker} onSelect={setSpeaker} onJump={props.onJump}/></details>}
      {tab==='Locations'&&<details className="production-disclosure"><summary>Manage location names</summary><ScriptList kind="Location" doc={doc} readOnly={readOnly} onJump={props.onJump}/></details>}

      </ProductionSheet></Overall60>
    </>
  )
}

export function ProductionReportTools({doc,readOnly}:{doc:Y.Doc;readOnly:boolean}){
  return <Production reportsOnly doc={doc} readOnly={readOnly} activeId="" script={readScript(doc)} onJump={()=>{}}/>
}

export default function ToolsPanel(props: PanelProps) {
  const { doc, pane, onClose } = props
  const [, redraw] = useReducer((v) => v + 1, 0)
  useEffect(() => {
    const update = () => redraw()
    doc.on('update', update)
    return () => doc.off('update', update)
  }, [doc])
  const script = readScript(doc)
  const shared = { ...props, script }
  const count =
    pane === 'outline'
      ? `${script.scenes.length} ${script.scenes.length === 1 ? 'scene' : 'scenes'}`
      : pane === 'board'
        ? `${doc.getArray('beats').length} ${doc.getArray('beats').length === 1 ? 'beat' : 'beats'}`
        : ''
  return (
    <section className="tools-panel" data-pane={pane} aria-label={headings[pane]} key={`${doc.guid}:${pane}`}>
      <div className="tp-inner">
        {pane!=='documents'&&<header className="tp-header">
          <div>
            <h2>{headings[pane]}</h2>
            {count && <span>{count}</span>}
          </div>
          {!props.readOnly && <div className="panel-undo"><button aria-label="Undo" disabled={!props.undoManager?.canUndo()} onClick={()=>props.undoManager?.undo()}>Undo</button><button aria-label="Redo" disabled={!props.undoManager?.canRedo()} onClick={()=>props.undoManager?.redo()}>Redo</button></div>}
          {pane!=='production'&&<button type="button" className="tp-return" onClick={onClose}>
            <ArrowLeft size={15} />
            <span>Screenplay</span>
          </button>}
        </header>}
        {pane === 'outline' && <SceneCards {...shared} initialTreatmentId={props.initialTreatmentId}/>}
        {pane === 'board' && <Board {...shared} />}
        {pane === 'notes' && <Notes {...shared} me={props.me} />}
        {pane === 'production' && <Production {...shared} undoManager={props.undoManager}/>}
        {pane === 'review' && <Review {...props}/>}
        {pane === 'documents' && <TreatmentDocuments onDocumentChange={props.onDocumentChange} undoManager={props.undoManager} doc={doc} readOnly={props.readOnly} initialTreatmentId={props.initialTreatmentId} onCards={props.onTreatmentCards}/>}
        {pane === 'title' && <TitleDocument doc={doc} readOnly={props.readOnly} />}
      </div>
    </section>
  )
}

export function Overall60({active,locked,children,only=false}){
 const [shots62,switch62]=state60(only),[active62,select62]=state60("")
 const q=parent.qStudio,[board,load]=state60(()=>q.storySnapshot59())
 effect60(()=>{const refresh=()=>load(q.storySnapshot59());parent.addEventListener('storychange',refresh);if(active)refresh();return()=>parent.removeEventListener('storychange',refresh)},[active])
 if(!active)return children
 const go=(s,p)=>q.openStory(s.id,p?.id)
 return <div className="overall62">{!only&&<nav>{['Item list','Shot list'].map((n,i)=><button key={n} aria-pressed={shots62===!!i} onClick={()=>switch62(!!i)}>{n}</button>)}</nav>}
 {!shots62?children:<div className="cvStrip37 full37">
 {board.shots.length?<Sheet60 shots={board.shots} fps={board.fps||24} mode={board.timeMode} dash full active={active62} go={s=>select62(s.id)} open={go} save={locked||q.storyReadOnly?null:shots=>{const next={...q.storySnapshot59(),shots};load(next);q.saveStory(next).catch(()=>load(q.storySnapshot59()))}}/>:<p>Shots added in Script Coverage or Storyboard appear here.</p>}</div>}</div>
}
