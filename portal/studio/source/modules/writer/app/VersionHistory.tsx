'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import * as Y from 'yjs'
import { VersionComparison } from './ReviewPanel'
import { checkpointDevice, listDeviceVersions, nameDeviceVersion, readDeviceVersion, restoreDeviceVersion } from './device'
import { readSnapshot, type VersionEntry } from './history'
import { api, unb64 } from './sync'
import './history.css'

type Location = { doc: Y.Doc | null; id: string; email?: string; readOnly: boolean }
const changed = 'cutroom-version-created'
const announce = (id: string) => window.dispatchEvent(new CustomEvent(changed, { detail: id }))
const message = (error: unknown) => error instanceof Error ? error.message : 'Could not load version history.'
const dateFormat = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

export function useAutomaticCheckpoints({ doc, id, email, readOnly }: Location) {
  useEffect(() => {
    const local = id.startsWith('device-')
    if (!doc || !id || readOnly || (!local && !email)) return
    let pending = false, active = true
    const save = async () => {
      if (pending) return
      pending = true
      try {
        const created = local ? await checkpointDevice(id) : (await api<{ created: boolean }>('checkpoint', { id, expectedEmail: email })).created
        if (created && active) announce(id)
      } catch { /* The next tick or successful editor save retries. */ }
      finally { pending = false }
    }
    // Persistent timestamps govern the ten-minute interval across reloads.
    // The timer catches a last edit followed by an idle writing session.
    void save()
    const interval = window.setInterval(save, 60_000)
    window.addEventListener('online', save)
    return () => { active = false; window.clearInterval(interval); window.removeEventListener('online', save) }
  }, [doc, id, email, readOnly])
}

type Props = Omit<Location, 'doc'> & {
  doc: Y.Doc
  flush: () => Promise<void>
  openCopy: (name: string, doc: Y.Doc) => Promise<void>
}
export default function VersionHistory({ doc, id, email, readOnly, flush, openCopy }: Props) {
  const local = id.startsWith('device-')
  const [entries, setEntries] = useState<VersionEntry[]>([])
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false)
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [name, setName] = useState('')
  const [confirm, setConfirm] = useState<VersionEntry | null>(null)
  const [comparison, setComparison] = useState<{ doc: Y.Doc; entry: VersionEntry } | null>(null)
  const sequence = useRef({ latest: 0 }), running = useRef(false)
  const requestId = useRef<{ versionId: string; value: string } | null>(null)
  const refresh = useCallback(async () => {
    const token = ++sequence.current.latest
    try {
      const list = local ? await listDeviceVersions(id) : (await api<{ versions: VersionEntry[] }>('versions', { id, expectedEmail: email })).versions
      if (token === sequence.current.latest) setEntries(list)
    } catch (err) { if (token === sequence.current.latest) setError(message(err)) }
    finally { if (token === sequence.current.latest) setLoading(false) }
  }, [id, email, local])
  useEffect(() => {
    const state = sequence.current
    const initial = window.setTimeout(refresh, 0)
    const updated = (e: Event) => { if ((e as CustomEvent).detail === id) void refresh() }
    window.addEventListener(changed, updated)
    const interval = window.setInterval(refresh, 30_000)
    return () => { ++state.latest; window.clearTimeout(initial); window.clearInterval(interval); window.removeEventListener(changed, updated) }
  }, [id, refresh])
  useEffect(() => () => comparison?.doc.destroy(), [comparison])

  async function act(action: () => Promise<void>) {
    if (running.current) return
    running.current = true; setBusy(true); setError(''); setNotice('')
    try { await action() }
    catch (err) { setError(message(err)) }
    finally { running.current = false; setBusy(false) }
  }
  async function read(versionId: string) {
    if (local) return readSnapshot(await readDeviceVersion(id, versionId))
    const snapshot = new Y.Doc()
    try {
      let cursor = 0
      for (;;) {
        const page = await api<{updates:string[];cursor:number;more:boolean}>('versionPage', {id, versionId, expectedEmail:email, after:cursor})
        for (const update of page.updates) Y.applyUpdate(snapshot, unb64(update))
        if (!page.more) return snapshot
        if (page.cursor <= cursor) throw Error('The studio returned an invalid version cursor.')
        cursor = page.cursor
      }
    } catch (error) { snapshot.destroy(); throw error }
  }
  async function save() {
    if (readOnly) return
    await flush()
    const label = name.trim() || 'Saved draft'
    if (local) await nameDeviceVersion(id, label, Y.encodeStateAsUpdate(doc))
    else await api('snapshot', { id, name: label, expectedEmail: email })
    setName(''); setNotice('Version saved.'); await refresh()
  }
  async function restore(entry: VersionEntry) {
    if (readOnly) return
    await flush()
    if (local) {
      const update = await restoreDeviceVersion(id, entry.id, Y.encodeStateAsUpdate(doc))
      Y.applyUpdate(doc, update, 'version-restore')
    } else {
      if (requestId.current?.versionId !== entry.id) requestId.current = { versionId: entry.id, value: crypto.randomUUID() }
      await api('restore', { id, versionId: entry.id, requestId: requestId.current.value, expectedEmail: email })
      // The existing cloud connection receives the committed update on its next
      // poll. Applying it locally as a new edit would push a duplicate packet.
      requestId.current = null
    }
    setConfirm(null); setComparison(null); setNotice('Version restored. Your previous draft is saved in history.')
    await refresh()
  }
  return <div className="history-content">
    <p>Cutroom saves a checkpoint about every 10 minutes when this screenplay changes.</p>
    {!readOnly && <form onSubmit={e => { e.preventDefault(); void act(save) }}>
      <label htmlFor="history-version-name">Version name</label>
      <div className="form-row"><input id="history-version-name" value={name} maxLength={240} onChange={e => setName(e.target.value)} placeholder="e.g. Table read draft"/>
        <button className="primary" disabled={busy}>Save version</button></div>
    </form>}
    {error && <p role="alert" className="form-error">{error}</p>}
    {notice && <p role="status" className="history-notice">{notice}</p>}
    {confirm && !readOnly && <div className="history-confirm">
      <strong>Restore {confirm.name}?</strong>
      <p>The version from {dateFormat.format(new Date(confirm.createdAt))} will replace this screenplay. Cutroom will save the current draft as “Before restore”.</p>
      <div><button type="button" disabled={busy} onClick={() => setConfirm(null)}>Cancel</button>
        <button type="button" className="primary" disabled={busy} onClick={() => void act(() => restore(confirm))}>Confirm restore</button></div></div>}
    <div className="doc-list history-list" aria-label="Saved versions">
      {loading ? <p role="status">Loading versions…</p> : entries.length === 0 && !error ? <p>No saved versions yet.</p> : null}
      {entries.map(entry => <article className="history-entry" key={entry.id}>
        <div><strong>{entry.name}</strong><small><time dateTime={entry.createdAt} title={new Date(entry.createdAt).toString()}>{dateFormat.format(new Date(entry.createdAt))}</time> · {entry.author}</small></div>
        <div className="history-actions">
          <button type="button" disabled={busy} onClick={() => void act(async () => { setConfirm(null); setComparison({ doc: await read(entry.id), entry }) })}>Compare</button>
          <button type="button" disabled={busy} onClick={() => void act(async () => {
            const copy = await read(entry.id)
            const title = (String(doc.getMap('meta').get('title') || 'Screenplay') + ' · ' + entry.name).slice(0, 240)
            copy.getMap('meta').set('title', title)
            try { await openCopy(title, copy) } catch (err) { copy.destroy(); throw err }
          })}>Open copy</button>
          {!readOnly && <button type="button" disabled={busy} onClick={() => { setComparison(null); setNotice(''); setError(''); setConfirm(entry) }}>Restore</button>}
        </div></article>)}
    </div>
    {comparison && <section aria-label="Version comparison"><h3>Text changes since {comparison.entry.name}</h3><VersionComparison before={comparison.doc} after={doc}/></section>}
  </div>
}
