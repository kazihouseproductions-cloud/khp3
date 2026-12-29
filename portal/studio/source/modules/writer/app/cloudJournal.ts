type Record<T> = {key: string; packet: T}
let opening: Promise<IDBDatabase> | undefined
async function database() {
  if (!opening) opening = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('cutroom-cloud-journal', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('pending', {keyPath:'key'})
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => { db.close(); opening = undefined }
      resolve(db)
    }
    request.onerror = () => reject(request.error)
  }).catch(error => { opening = undefined; throw error })
  return opening
}

export async function storedPackets<T>(prefix: string) {
  const db = await database()
  return new Promise<Record<T>[]>((resolve, reject) => {
    const request = db.transaction('pending').objectStore('pending').getAll(IDBKeyRange.bound(prefix, prefix + '\uffff'))
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function writePacket<T>(key: string, packet?: T) {
  const db = await database()
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('pending', 'readwrite'), store = tx.objectStore('pending')
    if (packet === undefined) store.delete(key)
    else store.put({key,packet})
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
    tx.onerror = () => reject(tx.error)
  })
}

