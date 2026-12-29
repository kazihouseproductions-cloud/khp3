'use client'

import { useEffect, useReducer, useRef, useState } from 'react'
import { BookOpen, RefreshCw } from 'lucide-react'
import * as Y from 'yjs'
import { deviceFiles, loadDeviceFile } from './device'
import { api, connectScript } from './sync'
import { getRows } from './model'
import Paper, { type PaperHandle } from './Paper'
import PageComments from './FeedbackSidebar'
import type { FeedbackRequest, FeedbackMode, FeedbackSide } from './feedback'

type Person = { email: string; name: string }
type Props = { currentId: string; me: Person | null }
type Entry = { id: string; title: string }
type Source = { id: string; device: boolean }
type Connection = Awaited<ReturnType<typeof connectScript>>
type Listing = { entries: Entry[]; error?: string }
const problem = (err: unknown) => err instanceof Error ? err.message : 'Please try again.'

function Reader({ source, me, reload, refreshList }: { source: Source; me: Person | null; reload: () => void; refreshList: () => void }) {
  const [doc, setDoc] = useState<Y.Doc | null>(null)
  const [failure, setFailure] = useState('')
  const [status, setStatus] = useState('')
  const [active, setActive] = useState('')
  const [notes, setNotes] = useState<FeedbackRequest | null>(null)
  const [feedback,showFeedback]=useState<FeedbackMode>(()=>{
    try{const v=localStorage.getItem('cutroom.referenceReader.feedbackMode');if(v==='threads'||v==='bubbles')return v}catch{}
    return 'hidden'
  })
  const [side,changeSide]=useState<FeedbackSide>(()=>{
    try{if(localStorage.getItem('cutroom.referenceReader.feedbackSide')==='left')return 'left'}catch{}
    return 'right'
  })
  function chooseFeedback(mode:FeedbackMode){
    showFeedback(mode);setNotes(null);setThread(null)
    try{localStorage.setItem('cutroom.referenceReader.feedbackMode',mode)}catch{}
  }
  function chooseSide(value:FeedbackSide){
    changeSide(value)
    try{localStorage.setItem('cutroom.referenceReader.feedbackSide',value)}catch{}
  }
  const [thread, setThread] = useState<string | null>(null)
  const [, redraw] = useReducer((value: number) => value + 1, 0)
  const paper = useRef<PaperHandle>(null)
  const connection = useRef<Connection | null>(null)
  const { id, device } = source
  const email = me?.email, name = me?.name
  useEffect(() => {
    let alive = true
    let local: Y.Doc | null = null
    let channel: BroadcastChannel | null = null
    const queued: Uint8Array[] = []
    function show(document: Y.Doc) {
      setDoc(document)
      setActive(getRows(document)[0]?.id ?? '')
    }
    async function open() {
      if (device) {
        if (typeof BroadcastChannel === 'function') {
          channel = new BroadcastChannel('cutroom:' + id)
          channel.onmessage = event => {
            if (!alive || !(event.data instanceof Uint8Array)) return
            if (local) Y.applyUpdate(local, event.data, 'device-peer')
            else queued.push(event.data)
          }
        }
        const draft = await loadDeviceFile(id)
        if (!alive) { draft.destroy(); return }
        local = draft
        for (const update of queued) Y.applyUpdate(local, update, 'device-peer')
        show(local)
      } else if (email) {
        const link = await connectScript(id, { email, name: name || email }, {
          status: value => { if (alive) setStatus(value === 'Saved' ? '' : value) },
          info: () => {}, people: () => {},
          denied: message => {
            if (!alive) return
            connection.current = null
            setDoc(null)
            setNotes(null)
            setFailure(message)
            refreshList()
          },
        })
        if (!alive) { link.close(); return }
        connection.current = link
        show(link.doc)
      }
    }
    open().catch(error => {
      if (alive) { setDoc(null); setFailure(problem(error)); channel?.close() }
    })
    return () => {
      alive = false
      channel?.close()
      connection.current?.close()
      connection.current = null
      local?.destroy()
    }
  }, [id, device, email, name, refreshList])
  useEffect(() => {
    if (!doc) return
    doc.on('update', redraw)
    return () => doc.off('update', redraw)
  }, [doc])
  if (failure) return <p className="other-message" role="alert">{failure} <button className="other-retry" onClick={reload}>Try again</button></p>
  if (!doc) return <p className="other-message" role="status">Opening screenplay…</p>

  const rows = getRows(doc), scenes = rows.filter(row => row.type === 'Scene Heading')
  const row = rows.findIndex(row => row.id === active)
  const scene = rows.slice(0, row + 1).findLast(item => item.type === 'Scene Heading')
  function select(id: string) { setActive(id); connection.current?.setActive(id) }
  function jump(id: string, start?: number, end?: number) {
    paper.current?.focusBlock(id, start, end)
  }
  return <>
    <div className="other-nav">
      {scenes.length > 0 && <label>Scene
        <select aria-label="Scene in reference screenplay" value={scene?.id || ''} onChange={event => jump(event.target.value)}>
          {!scene && <option value="">Select scene</option>}
          {scenes.map((item, index) => <option key={item.id} value={item.id}>{index + 1}. {item.text || 'Untitled scene'}</option>)}
        </select>
      </label>}
      <label>Feedback<select aria-label="Reference screenplay feedback" value={feedback} onChange={e=>chooseFeedback(e.target.value as FeedbackMode)}>
        <option value="threads">Open threads</option><option value="bubbles">Bubbles</option><option value="hidden">Hidden</option></select></label>
      {feedback!=='hidden'&&<select className="other-side" aria-label="Reference screenplay feedback side" value={side} onChange={e=>chooseSide(e.target.value as FeedbackSide)}>
        <option value="left">Left</option><option value="right">Right</option></select>}
      <span className="other-readonly"><BookOpen size={13}/>Read only</span>
    </div>
    {status && <small className="other-status" role="status">{status}</small>}
    <div className="other-body">
      <div className="canvas other-canvas" aria-label="Reference screenplay pages" role="region" tabIndex={0}>
        <div className="page-assembly" data-feedback-mode={feedback} data-feedback-side={side}><Paper ref={paper} doc={doc} readOnly activeId={active} onActive={select} undoManager={null} typewriter={false} spelling={false}
          feedbackVisible={feedback!=='hidden'} guessSpeaker={false} zoom={100} showNumbers={doc.getMap('meta').get('sceneNumbers') !== false} selectedThread={thread}
          onNote={(blockId: string, threadId?: string) => setNotes(threadId ? { kind: 'thread', id: threadId } : { kind: 'block', blockId })}/>
        {feedback!=='hidden'&&<PageComments doc={doc} readOnly mode={feedback} side={side} request={notes} onOpen={setNotes} onSelectThread={setThread}
          onClose={()=>{setNotes(null);setThread(null)}}/>}</div>
      </div>
    </div>
  </>
}

function OtherWorkspace({ currentId, me }: Props) {
  const [local, setLocal] = useState<Listing | null>(null)
  const [cloud, setCloud] = useState<Listing | null>(null)
  const [picked, setPicked] = useState<Source | null>(null)
  const [loadAttempt, retry] = useReducer((n: number) => n + 1, 0)
  const [readAttempt, reopen] = useReducer((n: number) => n + 1, 0)
  const email = me?.email
  useEffect(() => {
    let alive = true
    deviceFiles().then(entries => { if (alive) setLocal({ entries }) })
      .catch(error => { if (alive) setLocal({ entries: [], error: problem(error) }) })
    if (email) {
      api<{ docs: Entry[] }>('list', { expectedEmail: email.trim().toLowerCase() })
        .then(({ docs }) => { if (alive) setCloud({ entries: docs }) })
        .catch(error => { if (alive) setCloud({ entries: [], error: problem(error) }) })
    }
    return () => { alive = false }
  }, [email, loadAttempt])
  const devices = local?.entries.filter(item => item.id !== currentId) ?? []
  const shared = cloud?.entries.filter(item => item.id !== currentId) ?? []
  const pending = !local || (!!email && !cloud)
  const any = devices.length > 0 || shared.length > 0
  const selectedListed = picked && [...devices, ...shared].some(item => item.id === picked.id)
  const options = (items: Entry[]) => items.map(item => <option key={item.id} value={item.id}>{item.title}</option>)
  return <section className="reference-reader" aria-label="Reference screenplay">
    <style>{`
      .reference-reader { display:flex; flex-direction:column; min-height:0; min-width:0; height:100%; overflow:hidden; background:#f7f8f4; color:var(--ink); }
      .other-pick,.other-nav { display:flex; flex:none; align-items:center; gap:8px; min-width:0; padding:7px 10px; border-bottom:1px solid var(--line); }
      .other-nav{flex-wrap:wrap}.other-nav .other-side{flex:0 0 auto}.other-pick label,.other-nav label { min-width:0; display:flex; align-items:center; gap:6px; flex:1; font:550 11px/1.4 var(--sans); }
      .reference-reader select { min-width:0; flex:1; height:29px; border:1px solid #cdd5c9; border-radius:4px; padding:3px 6px; color:var(--ink); background:white; font:12px/1.45 var(--sans); text-overflow:ellipsis; }
      .reference-reader .other-readonly { margin-left:auto; flex:none; display:inline-flex; align-items:center; gap:4px; color:var(--muted); font-size:10px; }
      .other-body { position:relative; flex:1; min-height:0; min-width:0; display:flex; overflow:hidden; }
      .other-body .other-canvas { padding:14px 10px 24px; overscroll-behavior:contain; }
      .reference-reader .other-message,.reference-reader .other-status { margin:8px 12px; color:var(--muted); font-size:12px; }
      .reference-reader .other-retry { display:inline-flex; gap:4px; align-items:center; color:var(--green); font-weight:600; }
      @media print { body .workspace .reference-reader {display:none!important;} }
    `}</style>
    <div className="other-pick"><label>Script
      <select aria-label="Choose reference screenplay" value={picked?.id ?? ''} disabled={!any && !picked} onChange={event => {
        const id = event.target.value
        setPicked(id ? { id, device: devices.some(entry => entry.id === id) } : null)
      }}>
        <option value="">{any ? 'Choose a screenplay…' : pending ? 'Loading screenplays…' : 'No other saved screenplays'}</option>
        {picked && !selectedListed && <option value={picked.id}>Unavailable screenplay</option>}
        {devices.length > 0 && <optgroup label="This browser">{options(devices)}</optgroup>}
        {shared.length > 0 && <optgroup label="Cloud scripts">{options(shared)}</optgroup>}
      </select>
    </label>
    <button type="button" className="ib" title="Refresh screenplay list" aria-label="Refresh screenplay list" onClick={retry}><RefreshCw size={14}/></button></div>
    {local?.error && <p className="other-message" role="status">Device drafts unavailable. {local.error}</p>}
    {cloud?.error && <p className="other-message" role="status">Cloud scripts unavailable. {cloud.error}</p>}
    {picked && <Reader key={picked.id + ':' + readAttempt} source={picked} me={me} reload={reopen} refreshList={retry}/>}
  </section>
}

export default function OtherScript(props: Props) {
  return <OtherWorkspace key={JSON.stringify([props.currentId, props.me?.email])} {...props}/>
}
