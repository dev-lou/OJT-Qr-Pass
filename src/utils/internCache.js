// Local cache for the intern app so the pass, hours and logbook still open without internet.
const CACHE_PREFIX = 'ojt-intern-cache-'

export function readInternCache(uuid) {
    if (!uuid || typeof window === 'undefined') return null
    try {
        const raw = localStorage.getItem(`${CACHE_PREFIX}${uuid}`)
        if (!raw) return null
        const parsed = JSON.parse(raw)
        if (!parsed?.intern) return null
        return {
            intern: parsed.intern,
            attendance: Array.isArray(parsed.attendance) ? parsed.attendance : [],
            savedAt: parsed.savedAt || null,
        }
    } catch {
        return null
    }
}

export function writeInternCache(uuid, intern, attendance) {
    if (!uuid || typeof window === 'undefined' || !intern) return null
    const savedAt = Date.now()
    try {
        localStorage.setItem(`${CACHE_PREFIX}${uuid}`, JSON.stringify({
            intern,
            attendance: Array.isArray(attendance) ? attendance : [],
            savedAt,
        }))
        return savedAt
    } catch {
        return null
    }
}

export function clearInternCache(uuid) {
    if (!uuid || typeof window === 'undefined') return
    try {
        localStorage.removeItem(`${CACHE_PREFIX}${uuid}`)
    } catch { /* private mode */ }
}

// Same day/month rules as the Supabase logbook query, done locally for offline fallback.
export function filterAttendanceByFilter(logs, filterType, filterDate, filterMonth) {
    const rows = Array.isArray(logs) ? logs : []
    if (filterType === 'day' && filterDate) {
        return rows.filter(row => {
            if (!row.time_in) return false
            const key = new Date(row.time_in).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
            return key === filterDate
        })
    }
    if (filterType === 'month' && filterMonth) {
        return rows.filter(row => {
            if (!row.time_in) return false
            const key = new Date(row.time_in).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
            return key.startsWith(filterMonth)
        })
    }
    return rows
}
