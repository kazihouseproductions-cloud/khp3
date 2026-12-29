import * as Y from 'yjs'
import { beforeRestoreName, checkpointInterval, checkpointName, readSnapshot, restoreUpdate, sameSnapshot, type VersionEntry } from './history'

const storeName = 'screenplays', versions = 'versions', payloads = 'versionContents'
type DeviceFile = { id: string; title: string; updatedAt: string; bytes: Uint8Array; historyAt?: number; historyHead?: string; historyDirty?: boolean }
type StoredVersion = Omit<VersionEntry, 'createdAt'> & { scriptId: string; createdAt: number }
let opening: Promise<IDBDatabase> | undefined
function openStore() {
  if (!opening) opening = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('cutroom-device-drafts', 2)
    let blocked = false
    request.onblocked = () => {
      blocked = true
      opening = undefined
      reject(Error('Close other Cutroom tabs, then reopen this draft to update its browser storage.'))
    }
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(storeName)) db.createObjectStore(storeName, { keyPath: 'id' })
      const history = db.createObjectStore(versions, { keyPath: 'id' })
      history.createIndex('byScriptDate', ['scriptId', 'createdAt'])
      db.createObjectStore(payloads)
    }
    request.onsuccess = () => {
      const db = request.result
      if (blocked) { db.close(); return }
      db.onversionchange = () => { db.close(); opening = undefined }
      resolve(db)
    }
    request.onerror = () => { opening = undefined; reject(request.error) }
  })
  return opening
}
function request<T>(operation: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    operation.onsuccess = () => resolve(operation.result)
    operation.onerror = () => reject(operation.error)
  })
}
export async function deviceFiles() {
  if(parent.qStudio?.scripts)return parent.qStudio.scripts()
  const db = await openStore()
  const files: DeviceFile[] = await request(db.transaction(storeName).objectStore(storeName).getAll())
  return files.map(({ id, title, updatedAt }) => ({ id, title, updatedAt, role: 'This browser' }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}
export async function loadDeviceFile(id: string) {
  if(parent.qStudio?.loadScript){
   const update=await parent.qStudio.loadScript(id)
   const doc=new Y.Doc()
   if(update)Y.applyUpdate(doc,Uint8Array.from(atob(update),c=>c.charCodeAt(0)))
   return doc
  }
  const db = await openStore()
  const file: DeviceFile | undefined = await request(db.transaction(storeName).objectStore(storeName).get(id))
  if (!file) throw Error('This draft is saved in the browser where it was created.')
  return readSnapshot(file.bytes)
}

async function changeFile<T>(id: string, change: (file: DeviceFile | undefined, tx: IDBTransaction) => Promise<T>) {
  const db = await openStore()
  const tx = db.transaction([storeName, versions, payloads], 'readwrite')
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error || Error('Device storage is unavailable.'))
  })
  try {
    const file: DeviceFile | undefined = await request(tx.objectStore(storeName).get(id))
    const result = await change(file, tx)
    await done
    return result
  } catch (error) {
    try { tx.abort() } catch { /* Transaction already completed. */ }
    await done.catch(() => {})
    throw error
  }
}

function insertVersion(tx: IDBTransaction, file: DeviceFile, name: string, time: number) {
  const id = crypto.randomUUID()
  tx.objectStore(versions).add({ id, scriptId: file.id, author: 'This browser', name, createdAt: time } satisfies StoredVersion)
  tx.objectStore(payloads).add(file.bytes, id)
  file.historyHead = id
  file.historyAt = time
  file.historyDirty = false
}

async function checkpointIfDue(tx: IDBTransaction, file: DeviceFile, time: number) {
  if (!file.historyDirty || time - (file.historyAt ?? time) < checkpointInterval) return false
  const prior: Uint8Array | undefined = file.historyHead && await request(tx.objectStore(payloads).get(file.historyHead))
  if (prior && sameSnapshot(file.bytes, prior)) {
    file.historyDirty = false
    return false
  }
  insertVersion(tx, file, checkpointName, time)
  return true
}

// Every write merges and checkpoints inside one transaction. Other tabs see
// the new document and its history boundary together.
export async function saveDeviceFile(id: string, update: Uint8Array, title: string, existingOnly = false) {
  await changeFile(id, async (prior, tx) => {
    if (existingOnly && !prior) throw Error('This device screenplay is no longer available.')
    const now = Date.now()
    const file: DeviceFile = { ...prior, id, title: existingOnly && prior ? prior.title : title, updatedAt: new Date(now).toISOString(),
      bytes: prior ? Y.mergeUpdates([prior.bytes, update]) : update,
      historyAt: prior?.historyAt ?? (prior ? Date.parse(prior.updatedAt) : now), historyDirty: !!prior }
    await checkpointIfDue(tx, file, now)
    tx.objectStore(storeName).put(file)
  })
}

export async function checkpointDevice(id: string) {
  return changeFile(id, async (file, tx) => {
    if (!file?.historyDirty) return false
    const created = await checkpointIfDue(tx, file, Date.now())
    if (!file.historyDirty) tx.objectStore(storeName).put(file)
    return created
  })
}
export async function listDeviceVersions(id: string): Promise<VersionEntry[]> {
  const db = await openStore()
  const index = db.transaction(versions).objectStore(versions).index('byScriptDate')
  const rows: StoredVersion[] = await request(index.getAll(IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER])))
  return rows.reverse().map(({ id, name, author, createdAt }) => ({ id, name, author, createdAt: new Date(createdAt).toISOString() }))
}
async function versionBytes(tx: IDBTransaction, id: string, versionId: string): Promise<Uint8Array> {
  const record: StoredVersion | undefined = await request(tx.objectStore(versions).get(versionId))
  if (record?.scriptId !== id) throw Error('Version unavailable.')
  return request(tx.objectStore(payloads).get(versionId))
}
export async function readDeviceVersion(id: string, versionId: string) {
  const db = await openStore()
  return versionBytes(db.transaction([versions, payloads]), id, versionId)
}
export async function nameDeviceVersion(id: string, name: string, current: Uint8Array) {
  return changeFile(id, async (file, tx) => {
    if (!file) throw Error('This device draft is unavailable.')
    file.bytes = Y.mergeUpdates([file.bytes, current])
    insertVersion(tx, file, name, Date.now())
    tx.objectStore(storeName).put(file)
  })
}
export async function restoreDeviceVersion(id: string, versionId: string, current: Uint8Array) {
  return changeFile(id, async (file, tx) => {
    if (!file) throw Error('This device draft is unavailable.')
    const selected = await versionBytes(tx, id, versionId)
    file.bytes = Y.mergeUpdates([file.bytes, current])
    const doc = readSnapshot(file.bytes)
    try {
      const delta = restoreUpdate(doc, selected)
      const time = Date.now()
      insertVersion(tx, file, beforeRestoreName, time)
      Y.applyUpdate(doc, delta)
      file.bytes = Y.encodeStateAsUpdate(doc)
      file.updatedAt = new Date(time).toISOString()
      file.historyDirty = true
      tx.objectStore(storeName).put(file)
      // A tab can also be missing edits made before it received a broadcast.
      return file.bytes
    } finally { doc.destroy() }
  })
}
