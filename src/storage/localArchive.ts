type ArchiveEntry = { id: string; at: number }
type Validator<T> = (value: unknown) => value is T
const STORE = 'archives'
let database: Promise<IDBDatabase | undefined> | undefined

function openDatabase() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(undefined)
  database ??= new Promise<IDBDatabase | undefined>((resolve) => {
    try {
      const request = indexedDB.open('project-checkin-archive', 1)
      request.onupgradeneeded = () => request.result.createObjectStore(STORE)
      request.onsuccess = () => {
        const opened = request.result
        opened.onversionchange = () => { opened.close(); database = undefined }
        resolve(opened)
      }
      request.onerror = () => resolve(undefined)
    } catch { resolve(undefined) }
  })
  return database
}

function readLegacy<T>(key: string, valid: Validator<T>) {
  const raw = localStorage.getItem(key)
  try {
    const items: unknown = JSON.parse(raw ?? '[]')
    if (Array.isArray(items)) {
      const entries = items.filter(valid)
      return { raw, entries, complete: entries.length === items.length }
    }
  } catch { /* Leave unreadable legacy data intact. */ }
  return { raw, entries: [], complete: false }
}

export async function accessLocalArchive<T extends ArchiveEntry>(
  key: string,
  limit: number,
  valid: Validator<T>,
  update?: (entries: T[]) => T[],
): Promise<T[]> {
  const db = await openDatabase()
  if (!db) {
    const entries = readLegacy(key, valid).entries.slice(0, limit)
    if (!update) return entries
    const next = update(entries)
    if (next === entries) return entries
    const limited = next.slice(0, limit)
    localStorage.setItem(key, JSON.stringify(limited))
    return limited
  }

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite')
    const store = transaction.objectStore(STORE)
    const request = store.get(key)
    let next: T[] = []
    let legacy: ReturnType<typeof readLegacy<T>>
    request.onsuccess = () => {
      try {
        legacy = readLegacy(key, valid)
        const stored = Array.isArray(request.result) ? request.result.filter(valid) : []
        const known = new Set(stored.map(item => item.id))
        const merged = legacy.entries.length
          ? [...stored, ...legacy.entries.filter(item => !known.has(item.id))].sort((a, b) => b.at - a.at).slice(0, limit)
          : stored.slice(0, limit)
        const updated = update ? update(merged) : merged
        next = updated === merged ? merged : updated.slice(0, limit)
        if (legacy.entries.length || (legacy.raw !== null && legacy.complete) || updated !== merged) store.put(next, key)
      } catch (error) {
        transaction.abort()
        reject(error)
      }
    }
    transaction.onabort = () => reject(transaction.error ?? new Error('Archive storage aborted'))
    transaction.oncomplete = () => {
      // IndexedDB has committed before the redundant localStorage copy is removed.
      try {
        if (legacy.raw !== null && legacy.complete && localStorage.getItem(key) === legacy.raw) {
          localStorage.removeItem(key)
          window.dispatchEvent(new Event('archive-storage-migrated'))
        }
      } catch { /* Keep both copies if browser storage access changed. */ }
      resolve(next)
    }
  })
}
