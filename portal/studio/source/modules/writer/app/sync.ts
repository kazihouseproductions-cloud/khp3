import * as Y from 'yjs'
import { storedPackets, writePacket } from './cloudJournal'
import { portableUpdate, splitProjectUpdate } from './projectData'

export class APIError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
    this.name = 'APIError'
  }
}

export async function api<T = any>(action: string, fields: object = {}): Promise<T> {
  const response = await fetch('/api/studio', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...fields, action }),
    signal: AbortSignal.timeout(20_000),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new APIError(response.status, (data as {error?:string} | null)?.error || `Request failed (${response.status}).`)
  if (data === null) throw new APIError(502, 'The studio returned an unreadable response.')
  return data as T
}

export function b64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  }
  return btoa(binary)
}

export function unb64(value: string): Uint8Array {
  const binary = atob(value)
  const result = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) result[i] = binary.charCodeAt(i)
  return result
}

export async function createCloudCopy(title: string, doc: Y.Doc, expectedEmail: string) {
  const parts = splitProjectUpdate(portableUpdate(doc))
  if (parts.length === 1) return api<{id:string}>('create', {title, update:b64(parts[0]), expectedEmail})
  const id = crypto.randomUUID()
  for (let index = 0; index < parts.length; index++) {
    const fields = {id, title, expectedEmail, index, total:parts.length, update:b64(parts[index])}
    try { await api('createPart', fields) }
    catch (error) {
      if (error instanceof APIError && error.status < 500 && error.status !== 429) throw error
      await api('createPart', fields)
    }
  }
  return {id}
}

type Person = { name: string; clientId: string; blockId?: string }
type Meta = { role: string; title: string }
type Callbacks = {
  status: (s: string) => void
  people: (p: Person[]) => void
  info: (m: Meta) => void
  denied: (message: string) => void
}
type Page = Meta & {
  me: { email: string }
  updates: { seq: number; update: string }[]
  people: { name: string; clientId: string; blockId: string | null }[]
  cursor: number
  more: boolean
}

type Packet = { clientId: string; nonce: string; update: string }
type Queued = { packet: Packet; durable: boolean; keys: string[]; indexed?: Promise<void> }
const remote = Symbol('cloud or journal')
const writable = (role: string) => role === 'owner' || role === 'editor'
const normalized = (email: string) => email.trim().toLowerCase()
const pollMs = 1250
const batchBytes = 32 * 1024
const messageOf = (error: unknown) => error instanceof Error ? error.message : 'The studio could not sync this script.'

export async function connectScript(id: string, me: { email: string; name: string }, callbacks: Callbacks) {
  const expectedEmail = normalized(me.email)
  const prefix = `cutroom:j1:${encodeURIComponent(expectedEmail)}:${encodeURIComponent(id)}:`
  const clientId = crypto.randomUUID()
  const doc = new Y.Doc()
  const queue = new Map<string, Queued>()
  let role = '', title = '', activeBlock = '', cursor = 0
  let closed = false, ready = false, lastStatus = '', lastPeople = ''
  let tail: string | undefined
  let tailBytes: Uint8Array | undefined
  let serial = 0
  let saveTimer: number | undefined, pollTimer: number | undefined
  let pushing: Promise<void> | undefined, pulling: Promise<void> | undefined

  function status(value: string) {
    if (!closed && lastStatus !== value) {
      lastStatus = value
      callbacks.status(value)
    }
  }

  function hasVolatileEdits() {
    for (const entry of queue.values()) if (!entry.durable) return true
    return false
  }

  function scheduleSave() {
    if (saveTimer !== undefined || pushing || !queue.size || closed) return
    saveTimer = window.setTimeout(() => {
      saveTimer = undefined
      void flush().catch(() => {}) // flush has already reported the failure.
    }, 250)
  }

  function fail(error: unknown) {
    if (closed) return
    if (error instanceof APIError && [401, 403, 404].includes(error.status)) {
      close()
      callbacks.denied(error.message)
    } else if (hasVolatileEdits()) {
      status('Changes are only in this tab · keep it open to sync')
    } else if (error instanceof APIError && error.status < 500 && error.status !== 429) {
      status(messageOf(error))
    } else {
      status(queue.size ? 'Offline · changes saved on this device' : 'Reconnecting…')
    }
  }

  function onUpdate(bytes: Uint8Array, origin: unknown) {
    if (origin === remote || closed || !writable(role)) return
    let packets: Uint8Array[]
    try { packets = splitProjectUpdate(bytes) }
    catch { packets = [bytes] } // Keep an indivisible edit in the device journal if the server rejects it.
    for (const part of packets) enqueueUpdate(part)
  }

  function enqueueUpdate(bytes: Uint8Array) {
    let delta = bytes
    let keys: string[] = []
    if (tail && tailBytes && tailBytes.byteLength + bytes.byteLength <= batchBytes) {
      delta = Y.mergeUpdates([tailBytes, bytes])
      keys = queue.get(tail)!.keys
      queue.delete(tail)
    }
    // Keys are immutable. A sibling tab recovering an earlier revision can
    // clear its own acknowledged key without racing a newer write in this tab.
    const nonce = String(++serial).padStart(12, '0')
    tail = prefix + clientId + ':' + nonce
    tailBytes = delta
    const packet: Packet = { clientId, nonce, update: b64(delta) }
    const entry: Queued = { packet, durable: false, keys }
    queue.set(tail, entry)
    const key = tail
    if (delta.length > batchBytes && typeof indexedDB !== 'undefined') {
      // Binary attachments exceed the string journal quota. Keep each packet
      // in IndexedDB until the cloud acknowledges its immutable nonce.
      entry.indexed = writePacket(key, packet).then(() => {
        entry.durable = true
        if (!closed && queue.has(key) && !hasVolatileEdits()) status('Saving…')
      }).catch(() => { /* The in-memory edit can still be sent. */ })
    } else try {
      localStorage.setItem(tail, JSON.stringify(packet))
      entry.durable = true
      entry.keys = [...keys, tail]
      // Replacement is durable before retiring any earlier revision. A crash
      // between these operations leaves duplicate, composable Yjs updates.
      for (const key of keys) localStorage.removeItem(key)
      entry.keys = [tail]
    } catch { /* Retain both the in-memory edit and any existing journal keys. */ }
    status(hasVolatileEdits() ? 'Changes are only in this tab · keep it open to sync' : 'Saving…')
    scheduleSave()
  }

  async function restorePending() {
    // Stage all packets before applying any of them to the authorized document.
    // A viewer never receives previously unpublished editor changes.
    const packets: [string, Packet][] = []
    // Object.keys takes one snapshot, so a concurrently removed key cannot
    // shift the storage indices and hide an unrelated unsent packet.
    const indexed = new Set<string>()
    if (typeof indexedDB !== 'undefined') {
      for (const row of await storedPackets<Packet>(prefix).catch(() => [])) {
        if (!queue.has(row.key)) { packets.push([row.key,row.packet]); indexed.add(row.key) }
      }
    }
    let localKeys: string[] = []
    try { localKeys = Object.keys(localStorage) } catch { /* Some contexts disable string storage. */ }
    for (const key of localKeys.filter(k => k.startsWith(prefix))) {
      if (queue.has(key)) continue
      const value = localStorage.getItem(key)
      if (!value) continue
      const packet = JSON.parse(value) as Packet
      if (!packet.clientId || !packet.nonce || !packet.update) throw new Error('A saved change could not be read.')
      packets.push([key, packet])
    }
    if (closed || !writable(role)) return
    for (const [key, packet] of packets.sort(([a],[b]) => a.localeCompare(b))) {
      Y.applyUpdate(doc, unb64(packet.update), remote)
      queue.set(key, { packet, durable: true, keys: indexed.has(key) ? [] : [key], indexed:indexed.has(key) ? Promise.resolve() : undefined })
    }
  }

  async function sendPending() {
    for (const [key, entry] of queue) {
      if (closed) break
      if (!writable(role)) throw new APIError(403, 'You now have view-only access. Reopen the script to read the shared copy.')
      if (key === tail) { tail = undefined; tailBytes = undefined }
      const result = await api<{ ok: boolean }>('push', { id, expectedEmail, ...entry.packet })
      if (!result.ok) throw new Error('The change has not been acknowledged.')
      queue.delete(key)
      if (entry.indexed) {
        await entry.indexed
        await writePacket(key).catch(() => {}) // An acknowledged record is safe to replay.
      }
      try {
        for (const persisted of entry.keys) localStorage.removeItem(persisted)
      } catch { /* Replaying an acknowledged packet is idempotent. */ }
    }
    if (!closed) status('Saved')
  }

  function flush(): Promise<void> {
    if (closed) return Promise.reject(new Error('The script is closed.'))
    if (!pushing) {
      if (saveTimer !== undefined) window.clearTimeout(saveTimer)
      saveTimer = undefined
      pushing = sendPending().catch(error => { fail(error); throw error }).finally(() => { pushing = undefined })
    }
    return pushing
  }

  async function pullPages() {
    let more = true
    let page: Page | undefined
    while (more && !closed) {
      page = await api<Page>('open', { id, after: cursor, clientId, blockId: activeBlock, expectedEmail })
      if (closed) return
      if (normalized(page.me.email) !== expectedEmail) throw new APIError(401, 'Your signed-in account has changed. Reopen the studio.')
      if (writable(role) && !writable(page.role) && queue.size) {
        throw new APIError(403, 'Your access changed to view-only. Reopen the script to read the shared copy.')
      }
      if (page.more && page.cursor <= cursor) throw new Error('The studio returned an invalid cursor.')
      const gainedWrite = !writable(role) && writable(page.role)
      const changed = role !== page.role || title !== page.title
      role = page.role
      title = page.title
      const updates = page.updates
      doc.transact(() => {
        for (const row of updates) if (row.seq > cursor) Y.applyUpdate(doc, unb64(row.update), remote)
      }, remote)
      cursor = page.cursor
      more = page.more
      if (gainedWrite && ready) await restoreIfWritable()
      if (changed && ready) callbacks.info({ role, title })
    }
    if (!page || closed) return
    const people = page.people.filter(p => p.clientId !== clientId).map(({ name, clientId: other, blockId }) => ({
      name, clientId: other, ...(blockId ? { blockId } : {}),
    }))
    const serialized = JSON.stringify(people)
    if (serialized !== lastPeople) { lastPeople = serialized; callbacks.people(people) }
  }

  function refresh() {
    if (closed || pulling) return
    if (pollTimer !== undefined) window.clearTimeout(pollTimer)
    pulling = pullPages().then(() => {
      if (!closed) return flush()
    }).catch(fail).finally(() => {
      pulling = undefined
      if (!closed) pollTimer = window.setTimeout(refresh, pollMs)
    })
  }

  function close() {
    if (closed) return
    closed = true
    window.clearTimeout(pollTimer)
    window.clearTimeout(saveTimer)
    window.removeEventListener('online', refresh)
    doc.off('update', onUpdate)
    doc.destroy()
  }

  async function restoreIfWritable() {
    if (writable(role)) {
      try { await restorePending() } catch (error) {
        if (!(error instanceof DOMException && error.name === 'SecurityError')) throw error
      }
    }
  }

  try {
    await pullPages()
    await restoreIfWritable()
    doc.on('update', onUpdate)
    window.addEventListener('online', refresh)
    ready = true
    callbacks.info({ role, title })
    status(queue.size ? 'Saving…' : 'Saved')
    scheduleSave()
    pollTimer = window.setTimeout(refresh, pollMs)
  } catch (error) {
    close()
    throw error
  }

  return {
    doc, clientId, get role() { return role }, get title() { return title },
    setActive(blockId: string) { activeBlock = blockId }, close, flush,
  }
}
