// Local offline scan queue backed by IndexedDB.
// Failed or offline scans are stored on this device until the admin taps Sync now.

const DB_NAME = 'ojt-pass-queue'
const STORE = 'scans'
const LEGACY_KEY = 'offline_scan_queue'

export const QUEUE_EVENT = 'ojt-queue-change'

function hasIDB() {
    return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined'
}

function openDb() {
    return new Promise((resolve, reject) => {
        if (!hasIDB()) {
            reject(new Error('IndexedDB is not available on this device.'))
            return
        }
        const req = window.indexedDB.open(DB_NAME, 1)
        req.onupgradeneeded = () => {
            const db = req.result
            if (!db.objectStoreNames.contains(STORE)) {
                db.createObjectStore(STORE, { keyPath: 'id' })
            }
        }
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error || new Error('Could not open local storage.'))
    })
}

function txDone(tx) {
    return new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error || new Error('Local storage write failed.'))
        tx.onabort = () => reject(tx.error || new Error('Local storage write cancelled.'))
    })
}

function toEntry(payload) {
    const queuedAt = payload.queued_at || new Date().toISOString()
    return {
        uuid: String(payload.uuid || '').trim(),
        mode: payload.mode === 'time-out' ? 'time-out' : 'time-in',
        sessionType: payload.sessionType === 'afternoon' ? 'afternoon' : 'morning',
        overtime: !!payload.overtime,
        explicitTime: payload.explicitTime || null,
        queued_at: queuedAt,
        id: `${String(payload.uuid || '').trim()}-${queuedAt}`,
        created_at: new Date().toISOString(),
        tries: Number(payload.tries) || 0,
        lastError: payload.lastError || null,
    }
}

export async function getQueuedScans() {
    if (!hasIDB()) return []
    const db = await openDb()
    try {
        const rows = await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE, 'readonly')
            const req = tx.objectStore(STORE).getAll()
            req.onsuccess = () => resolve(req.result || [])
            req.onerror = () => reject(req.error)
        })
        return rows.sort((a, b) => String(a.queued_at).localeCompare(String(b.queued_at)))
    } finally {
        db.close()
    }
}

export async function addQueuedScan(payload) {
    const entry = toEntry(payload)
    if (!entry.uuid) throw new Error('Missing intern pass code.')
    const db = await openDb()
    try {
        const existing = await new Promise((resolve) => {
            const tx = db.transaction(STORE, 'readonly')
            const req = tx.objectStore(STORE).get(entry.id)
            req.onsuccess = () => resolve(req.result || null)
            req.onerror = () => resolve(null)
        })
        if (existing) return existing // same scan already queued, keep it once
        const tx = db.transaction(STORE, 'readwrite')
        tx.objectStore(STORE).put(entry)
        await txDone(tx)
        return entry
    } finally {
        db.close()
    }
}

export async function removeQueuedScans(ids = []) {
    if (!ids.length || !hasIDB()) return
    const db = await openDb()
    try {
        const tx = db.transaction(STORE, 'readwrite')
        const store = tx.objectStore(STORE)
        ids.forEach((id) => store.delete(id))
        await txDone(tx)
    } finally {
        db.close()
    }
}

export async function markQueuedScanFailed(entry, message) {
    if (!entry?.id || !hasIDB()) return
    const db = await openDb()
    try {
        const tx = db.transaction(STORE, 'readwrite')
        tx.objectStore(STORE).put({
            ...entry,
            tries: (Number(entry.tries) || 0) + 1,
            lastError: message || 'Could not reach the server.',
        })
        await txDone(tx)
    } finally {
        db.close()
    }
}

export async function getQueueCount() {
    try {
        const rows = await getQueuedScans()
        return rows.length
    } catch {
        return 0
    }
}

// Move the old localStorage queue (if any) into IndexedDB once.
export async function migrateLegacyQueue() {
    if (typeof window === 'undefined' || !hasIDB()) return 0
    try {
        const raw = window.localStorage.getItem(LEGACY_KEY)
        if (!raw) return 0
        const items = JSON.parse(raw)
        if (!Array.isArray(items) || items.length === 0) {
            window.localStorage.removeItem(LEGACY_KEY)
            return 0
        }
        let moved = 0
        for (const item of items) {
            if (!item || !item.uuid) continue
            try {
                await addQueuedScan(item)
                moved++
            } catch { /* skip bad entry */ }
        }
        window.localStorage.removeItem(LEGACY_KEY)
        return moved
    } catch {
        return 0
    }
}

const CHANNEL_NAME = 'ojt-queue-sync'
let queueChannel = null

function getChannel() {
    if (typeof window === 'undefined' || typeof window.BroadcastChannel === 'undefined') return null
    if (!queueChannel) {
        try { queueChannel = new window.BroadcastChannel(CHANNEL_NAME) } catch { queueChannel = null }
    }
    return queueChannel
}

// Tell the admin shell (bottom nav badge) and other open tabs that the queue changed.
export function announceQueue(count) {
    if (typeof window === 'undefined') return
    const n = Number(count) || 0
    window.dispatchEvent(new CustomEvent(QUEUE_EVENT, { detail: { count: n } }))
    try { getChannel()?.postMessage({ count: n }) } catch { /* ignore */ }
}

// Listen for queue changes from this tab and from other tabs.
export function subscribeQueue(callback) {
    if (typeof window === 'undefined') return () => {}
    const onLocal = (e) => callback(Number(e?.detail?.count) || 0, 'local')
    const channel = getChannel()
    const onRemote = (e) => callback(Number(e?.data?.count) || 0, 'remote')
    window.addEventListener(QUEUE_EVENT, onLocal)
    try { channel?.addEventListener('message', onRemote) } catch { /* ignore */ }
    return () => {
        window.removeEventListener(QUEUE_EVENT, onLocal)
        try { channel?.removeEventListener('message', onRemote) } catch { /* ignore */ }
    }
}
