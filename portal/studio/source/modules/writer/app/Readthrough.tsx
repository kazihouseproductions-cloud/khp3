'use client'

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Headphones, Pause, Play, SkipBack, SkipForward, Square, X } from 'lucide-react'
import type * as Y from 'yjs'
import { getRows, type BlockRow } from './model'
import './readthrough.css'

type Props = { doc: Y.Doc; activeId: string; onClose: () => void }
type Cue = { id: string; line: string; label: string; scene: string; row: number; direction: boolean }
type Playback = 'ready' | 'playing' | 'paused' | 'finished'

function cuesFor(rows: BlockRow[]) {
  const cues: Cue[] = []
  let speaker = ''
  let scene = ''
  for (const [row, block] of rows.entries()) {
    const line = block.text.trim()
    if (block.type === 'Scene Heading') scene = line
    if (block.type === 'Character') {
      speaker = line
      continue
    }
    const direction = block.type !== 'Dialogue'
    if (direction && block.type !== 'Parenthetical') speaker = ''
    if (line) cues.push({
      row, id: block.id, line, direction, scene,
      label: direction ? block.type : (speaker || 'Dialogue'),
    })
  }
  return cues
}

// Some engines truncate a long utterance. Prefer sentence and word boundaries.
function fragments(line: string) {
  const chunks: string[] = []
  let rest = line.trim()
  while (rest.length > 220) {
    const preview = rest.slice(0, 220)
    const boundary = Math.max(preview.lastIndexOf('. '), preview.lastIndexOf('! '), preview.lastIndexOf('? '))
    const lastSpace = preview.lastIndexOf(' ')
    const end = boundary >= 65 ? boundary + 1 : lastSpace > 0 ? lastSpace : 220
    chunks.push(rest.slice(0, end))
    rest = rest.slice(end).trimStart()
  }
  if (rest) chunks.push(rest)
  return chunks
}

export default function Readthrough({ doc, activeId, onClose }: Props) {
  // Keep the rehearsal steady if a collaborator inserts or deletes a paragraph mid-line.
  const rows = useMemo(() => getRows(doc), [doc])
  const allCues = useMemo(() => cuesFor(rows), [rows])
  const activeRow = rows.findIndex(row => row.id === activeId)
  const activeScene = rows.slice(0, activeRow + 1).findLastIndex(row => row.type === 'Scene Heading')
  const [startAt, setStartAt] = useState(activeScene >= 0 ? 'scene' : 'beginning')
  const [withDirections, setWithDirections] = useState(true)
  const cues = useMemo(() => allCues.filter(cue =>
    (startAt !== 'scene' || cue.row >= activeScene) && (withDirections || !cue.direction)
  ), [activeScene, allCues, startAt, withDirections])
  const [index, setIndex] = useState(0)
  const [mode, setMode] = useState<Playback>('ready')
  const [supported, setSupported] = useState<boolean | null>(null)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [voiceId, setVoiceId] = useState('')
  const [rate, setRate] = useState(1)
  const [error, setError] = useState('')
  const dialog = useRef<HTMLElement>(null)
  const synth = useRef<SpeechSynthesis | null>(null)
  const generation = useRef(0)
  const utterance = useRef<SpeechSynthesisUtterance | null>(null)
  const voice = voices.find(option => option.voiceURI === voiceId) || voices.find(option => option.default) || voices[0]
  const cue = cues[index]

  useEffect(() => {
    const previous = document.activeElement
    dialog.current?.focus()
    const engine = window.speechSynthesis
    const available = !!engine && typeof window.SpeechSynthesisUtterance === 'function'
    synth.current = available ? engine : null
    setSupported(available)
    const refreshVoices = () => setVoices(engine.getVoices().filter(option => option.localService))
    if (available) {
      refreshVoices()
      engine.addEventListener('voiceschanged', refreshVoices)
    }
    return () => {
      generation.current++
      if (available) {
        engine.removeEventListener('voiceschanged', refreshVoices)
        if (utterance.current) engine.cancel()
      }
      utterance.current = null
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [])

  function cancel() {
    generation.current++
    if (utterance.current) synth.current?.cancel()
    utterance.current = null
    setError('')
    setMode('ready')
  }

  function play(from: number, selectedVoice = voice, speed = rate) {
    cancel()
    const engine = synth.current
    if (!engine || !selectedVoice || !cues[from]) return
    const token = generation.current
    setMode('playing')
    function speakCue(position: number) {
      if (token !== generation.current || !engine) return
      setIndex(position)
      const chunks = fragments(cues[position].line)
      function speakPart(part: number) {
        if (token !== generation.current || !engine) return
        const speech = new SpeechSynthesisUtterance(chunks[part])
        speech.voice = selectedVoice
        speech.lang = selectedVoice.lang
        speech.rate = speed
        utterance.current = speech
        speech.onend = () => {
          if (token !== generation.current) return
          if (part + 1 < chunks.length) speakPart(part + 1)
          else if (position + 1 < cues.length) speakCue(position + 1)
          else {
            utterance.current = null
            setMode('finished')
          }
        }
        speech.onerror = () => {
          if (token !== generation.current) return
          cancel()
          setError('This voice could not read the cue. Try another installed voice.')
        }
        try {
          engine.speak(speech)
        } catch {
          cancel()
          setError('Audio playback is unavailable. Use Previous and Next to read through the cues.')
        }
      }
      speakPart(0)
    }
    // Safari can retain the paused state after canceling a previous utterance.
    if (engine.paused) engine.resume()
    speakCue(from)
  }

  function togglePlayback() {
    if (mode === 'playing') {
      synth.current?.pause()
      setMode('paused')
    } else if (mode === 'paused') {
      synth.current?.resume()
      setMode('playing')
    } else play(mode === 'finished' ? 0 : index)
  }

  function jump(to: number) {
    if (!cues[to]) return
    if (mode === 'playing') play(to)
    else {
      cancel()
      setIndex(to)
    }
  }

  function keyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }
    if (event.key !== 'Tab') return
    const controls = dialog.current?.querySelectorAll<HTMLElement>('button:enabled, select:enabled, input:enabled')
    if (!controls?.length) return
    const first = controls[0], last = controls[controls.length - 1]
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return <div className="overlay" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <section className="dialog readthrough-dialog" ref={dialog} tabIndex={-1}
      aria-modal="true" role="dialog" aria-labelledby="readthrough-title" onKeyDown={keyDown}>
      <div className="dlg-top">
        <span className="dlg-icon"><Headphones size={19} aria-hidden="true" /></span>
        <button className="ib" aria-label="Close table read" onClick={onClose}><X size={17} /></button>
      </div>
      <h2 id="readthrough-title">Table read</h2>
      <div className="readthrough-settings">
        <label>Start at
          <select value={startAt} onChange={event => { cancel(); setIndex(0); setStartAt(event.target.value) }}>
            {activeScene >= 0 && <option value="scene">Current scene</option>}
            <option value="beginning">Beginning of script</option>
          </select>
        </label>
        <label>Speed
          <select value={rate} disabled={!voice} onChange={event => {
            const speed = Number(event.target.value)
            setRate(speed)
            if (mode === 'playing') play(index, voice, speed)
            else if (mode === 'paused') cancel()
          }}>
            {[0.75, 1, 1.25, 1.5, 2].map(speed => <option key={speed} value={speed}>{speed}×</option>)}
          </select>
        </label>
        <label className="readthrough-voice">Voice
          <select value={voice?.voiceURI || ''} disabled={!voices.length} onChange={event => {
            setVoiceId(event.target.value)
            if (mode === 'playing') play(index, voices.find(v => v.voiceURI === event.target.value))
            else if (mode === 'paused') cancel()
          }}>
            {!voices.length && <option value="">No on-device voice available</option>}
            {voices.map(option => <option key={option.voiceURI} value={option.voiceURI}>{option.name} ({option.lang})</option>)}
          </select>
        </label>
      </div>
      <label className="readthrough-directions"><input type="checkbox" checked={withDirections}
        onChange={event => {
          cancel()
          const include = event.target.checked
          const visible = allCues.filter(item => (startAt !== 'scene' || item.row >= activeScene) && (include || !item.direction))
          const next = cue ? visible.findIndex(item => item.row >= cue.row) : 0
          setIndex(next < 0 ? Math.max(0, visible.length - 1) : next)
          setWithDirections(include)
        }} />Include scene headings and directions</label>
      {cue ? <div className="readthrough-cue" aria-live="polite" aria-atomic="true">
        <div className="readthrough-position"><span>{cue.scene || 'Screenplay'}</span><span>{index + 1} / {cues.length}</span></div>
        <strong className="readthrough-speaker">{cue.label}</strong>
        <p>{cue.line}</p>
      </div> : <p className="readthrough-empty">{withDirections ? 'There are no lines to read from this starting point.' : 'There is no dialogue from this starting point.'}</p>}
      <div className="readthrough-transport">
        <button className="line-btn" title="Previous cue" aria-label="Previous cue" disabled={index <= 0} onClick={() => jump(index - 1)}><SkipBack size={15} /></button>
        <button className="primary" disabled={!cue || !voice} onClick={togglePlayback}>
          {mode === 'playing' ? <Pause size={15} /> : <Play size={15} />}
          {mode === 'playing' ? 'Pause' : mode === 'paused' ? 'Resume' : mode === 'finished' ? 'Replay' : 'Play'}
        </button>
        <button className="line-btn" title="Stop reading" aria-label="Stop reading" disabled={mode === 'ready'}
          onClick={() => { cancel(); setIndex(0) }}><Square size={14} /></button>
        <button className="line-btn" title="Next cue" aria-label="Next cue" disabled={index + 1 >= cues.length} onClick={() => jump(index + 1)}><SkipForward size={15} /></button>
      </div>
      {error ? <p className="form-error" role="alert">{error}</p> : supported === false ? <p role="status">Speech playback is unavailable in this browser. Use Previous and Next to read through the cues.</p> :
        supported && !voice ? <p role="status">Install an on-device speech voice to enable playback. You can still step through the cues.</p> : null}
    </section>
  </div>
}
