'use client'
import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useRouter } from 'next/navigation'
import QRCode from 'react-qr-code'
import { supabase } from '@/lib/supabase-browser'
import { calculateTotalOjtHours, formatHours, formatManilaTime } from '@/utils/time'
import { readInternCache, writeInternCache, clearInternCache, filterAttendanceByFilter } from '@/utils/internCache'
import { Tabs } from '@base-ui/react/tabs'
import { ToggleGroup } from '@base-ui/react/toggle-group'
import { Toggle } from '@base-ui/react/toggle'
import { Progress } from '@base-ui/react/progress'
import CustomMonthPicker from '@/components/CustomMonthPicker'
import CustomDatePicker from '@/components/CustomDatePicker'
import { toast } from '@/components/Toast'
import { Brand, BrandMark } from '@/components/Brand'
import ThemeToggle from '@/components/ThemeToggle'
import Modal from '@/components/Modal'
import ConfirmDialog from '@/components/ConfirmDialog'
import Credit from '@/components/Credit'
import { NavPassIcon, NavLogbookIcon, NavProfileIcon } from '@/components/NavIcons'
import {
    IconHistory, IconEdit, IconCalendar, IconLogout,
    IconChevronLeft, IconChevronRight, IconClock, IconEye, IconEyeOff,
    IconRefresh, IconWifiOff, IconX,
} from '@/components/Icons'

const NAV_TABS = [
    { key: 'qr', label: 'Pass', Icon: NavPassIcon },
    { key: 'logs', label: 'Logbook', Icon: NavLogbookIcon },
    { key: 'profile', label: 'Profile', Icon: NavProfileIcon },
]

function InternNav({ value, onChange, inert = false }) {
    return (
        <Tabs.Root value={value} onValueChange={(next) => { if (next) onChange(next) }}>
            <Tabs.List className="intern-nav" aria-label="Intern app">
                {NAV_TABS.map(({ key, label, Icon }) => (
                    <Tabs.Tab key={key} value={key} className="intern-nav-item" disabled={inert}>
                        <Icon width={22} height={22} />
                        <span>{label}</span>
                    </Tabs.Tab>
                ))}
            </Tabs.List>
        </Tabs.Root>
    )
}

// Smooth count-up driven by requestAnimationFrame (skips when reduced motion is on)
function useCountUp(target, duration = 1100) {
    const [value, setValue] = useState(0)
    useEffect(() => {
        const goal = Number(target) || 0
        if (goal <= 0) { setValue(0); return }
        const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        if (reduce) { setValue(goal); return }
        let raf
        const start = performance.now()
        const tick = (now) => {
            const p = Math.min(1, (now - start) / duration)
            const eased = 1 - Math.pow(1 - p, 3)
            setValue(goal * eased)
            if (p < 1) raf = requestAnimationFrame(tick)
        }
        raf = requestAnimationFrame(tick)
        return () => cancelAnimationFrame(raf)
    }, [target, duration])
    return value
}

// Hero progress card — isolated so the count-up only re-renders this card
function HeroCard({ totalHours, requiredHours, progressPercent }) {
    const animatedPercent = useCountUp(Math.min(progressPercent, 100), 1200)
    const animatedHours = useCountUp(totalHours, 1300)
    const radius = 48
    const circumference = 2 * Math.PI * radius
    const strokeDashoffset = circumference - (animatedPercent / 100) * circumference
    const ringEndAngle = (animatedPercent / 100) * Math.PI * 2 - Math.PI / 2
    const ringEndX = 60 + radius * Math.cos(ringEndAngle)
    const ringEndY = 60 + radius * Math.sin(ringEndAngle)
    const hoursLabel = formatHours(animatedHours)
    const [heroMain, ...heroRestParts] = hoursLabel.split(' ')
    const heroRest = heroRestParts.join(' ')
    const finalPct = Math.round(progressPercent)

    return (
        <section className="hero mb-3" aria-label="Rendered hours">
            <div className="hero-grid">
                <div className="hero-ring" role="img" aria-label={`${finalPct} percent complete`}>
                    <svg viewBox="0 0 120 120" aria-hidden="true">
                        <defs>
                            <linearGradient id="hero-ring-gold" x1="0" y1="0" x2="1" y2="1">
                                <stop offset="0" stopColor="#FFF3D6" />
                                <stop offset="0.5" stopColor="#E9C582" />
                                <stop offset="1" stopColor="#B9873F" />
                            </linearGradient>
                        </defs>
                        <circle cx="60" cy="60" r={radius} fill="none" stroke="rgba(255,255,255,0.10)" strokeWidth="8" />
                        <circle
                            className="hero-ring-arc"
                            cx="60" cy="60" r={radius} fill="none"
                            stroke="url(#hero-ring-gold)" strokeWidth="8" strokeLinecap="round"
                            strokeDasharray={circumference}
                            strokeDashoffset={strokeDashoffset}
                        />
                        {animatedPercent > 1 && (
                            <circle className="hero-ring-dot" cx={ringEndX} cy={ringEndY} r="3.2" />
                        )}
                    </svg>
                    <div className="hero-ring-val">
                        <span className="hero-ring-num">{Math.round(animatedPercent)}<span className="hero-ring-pct">%</span></span>
                        <span className="hero-ring-cap">{progressPercent >= 100 ? 'complete' : 'done'}</span>
                    </div>
                </div>
                <div className="hero-copy">
                    <p className="hero-overline">Rendered hours</p>
                    <p className="hero-num">{heroMain}{heroRest && <span>{heroRest}</span>}</p>
                    <div className="hero-stats">
                        <div className="hero-stat">
                            <span className="k">Required</span>
                            <span className="v">{requiredHours}h</span>
                        </div>
                        <div className="hero-stat">
                            <span className="k">{progressPercent >= 100 ? 'Status' : 'Remaining'}</span>
                            <span className="v accent">{progressPercent >= 100 ? 'Complete' : `${(requiredHours - totalHours).toFixed(1)}h`}</span>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    )
}

const getManilaHour = () => Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' }))
const getLogHour = (iso) => Number(new Date(iso).toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' }))

// Today's attendance card — shows the intern's current status at a glance.
function TodayCard({ attendance }) {
    const info = useMemo(() => {
        const now = new Date()
        const todayKey = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
        const nowHr = getManilaHour()
        const rows = (attendance || []).filter(row => {
            if (!row.time_in) return false
            return new Date(row.time_in).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }) === todayKey
        })
        const morning = rows.find(r => getLogHour(r.time_in) < 12) || null
        const afternoon = rows.find(r => getLogHour(r.time_in) >= 12) || null

        const isMissing = (rec) => {
            if (!rec?.time_in) return false
            if (rec.time_out) return rec.time_out === rec.time_in
            return getLogHour(rec.time_in) < 12 && nowHr >= 13
        }

        const hasMissing = rows.some(isMissing)
        const active = rows.find(r => r.time_in && !r.time_out && !isMissing(r)) || null
        const lastOut = rows
            .filter(r => r.time_out && r.time_out !== r.time_in)
            .sort((a, b) => new Date(b.time_out) - new Date(a.time_out))[0] || null

        let tone = 'idle'
        let label = 'Not checked in yet'
        if (hasMissing) {
            tone = 'danger'
            label = 'Missing time-out'
        } else if (active) {
            tone = 'active'
            label = `Checked in · ${formatManilaTime(active.time_in)}`
        } else if (rows.length > 0) {
            tone = 'done'
            label = lastOut ? `Checked out · ${formatManilaTime(lastOut.time_out)}` : 'Checked in today'
        }

        const dayHours = rows.reduce((sum, r) => {
            if (!r.time_in || !r.time_out || r.time_out === r.time_in) return sum
            return sum + (new Date(r.time_out) - new Date(r.time_in)) / 3600000
        }, 0)

        const dateLabel = now.toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'Asia/Manila' })
        return { morning, afternoon, hasMissing, tone, label, dayHours, dateLabel, isMissing }
    }, [attendance])

    const { morning, afternoon, tone, label, dayHours, dateLabel, isMissing } = info

    const renderOut = (rec) => {
        if (rec?.time_out) {
            if (rec.time_out === rec.time_in) return <span className="time-pill t-danger">No out</span>
            return <span className="time-pill t-out">{formatManilaTime(rec.time_out)}</span>
        }
        if (rec?.time_in) {
            if (isMissing(rec)) return <span className="time-pill t-danger">No out</span>
            return <span className="time-pill t-warn">Active</span>
        }
        return <span className="t-muted">—</span>
    }

    return (
        <section className={`today-card today-card-${tone}`} aria-label="Today's attendance">
            <div className="today-card-head">
                <div className="today-card-copy">
                    <p className="today-card-k">Today · {dateLabel}</p>
                    <p className="today-card-status">
                        <span className="today-card-dot" aria-hidden="true" />
                        {label}
                    </p>
                </div>
                {dayHours > 0 && <span className="today-card-hours">{formatHours(dayHours)}</span>}
            </div>
            <div className="today-card-times">
                <div className="today-card-cell">
                    <span className="k">AM in</span>
                    {morning?.time_in ? <span className="time-pill t-in">{formatManilaTime(morning.time_in)}</span> : <span className="t-muted">—</span>}
                </div>
                <div className="today-card-cell">
                    <span className="k">AM out</span>
                    {renderOut(morning)}
                </div>
                <div className="today-card-cell">
                    <span className="k">PM in</span>
                    {afternoon?.time_in ? <span className="time-pill t-in">{formatManilaTime(afternoon.time_in)}</span> : <span className="t-muted">—</span>}
                </div>
                <div className="today-card-cell">
                    <span className="k">PM out</span>
                    {renderOut(afternoon)}
                </div>
            </div>
        </section>
    )
}

export default function InternDashboard() {
    const router = useRouter()
    const [uuid, setUuid] = useState(null)
    const [intern, setIntern] = useState(null)
    const [attendance, setAttendance] = useState([])
    const [loading, setLoading] = useState(true)
    const [activeTab, setActiveTab] = useState('qr') // 'qr' | 'logs'
    const [qrFullscreen, setQrFullscreen] = useState(false)
    const [filterType, setFilterType] = useState('month') // 'day', 'month', 'all'
    const [filterDate, setFilterDate] = useState('') // Daily filter for logbook
    const [filterMonth, setFilterMonth] = useState('')
    const [logbookData, setLogbookData] = useState([])
    const [logLoading, setLogLoading] = useState(true)
    const [currentPage, setCurrentPage] = useState(1)
    const ITEMS_PER_PAGE = 10

    // Offline + refresh
    const [isOffline, setIsOffline] = useState(false)
    const [cacheSavedAt, setCacheSavedAt] = useState(null)
    const [refreshing, setRefreshing] = useState(false)
    const [pull, setPull] = useState(0)
    const pageRef = useRef(null)
    const refreshingRef = useRef(false)
    const refreshAllRef = useRef(null)
    const attendanceRef = useRef([])
    attendanceRef.current = attendance

    // Edit profile modal
    const [isEditModalOpen, setIsEditModalOpen] = useState(false)
    const [editForm, setEditForm] = useState({ full_name: '', username: '', password: '' })
    const [showEditPassword, setShowEditPassword] = useState(false)
    const [isSaving, setIsSaving] = useState(false)


    // Base UI AlertDialog confirmation (replaces browser/SweetAlert confirms)
    const [confirmState, setConfirmState] = useState(null)
    const askConfirm = (options) => new Promise(resolve => setConfirmState({ ...options, resolve }))
    const resolveConfirm = (value) => {
        confirmState?.resolve?.(value)
        setConfirmState(null)
    }

    useEffect(() => {
        const stored = localStorage.getItem('intern_uuid')
        if (!stored) {
            router.replace('/intern/login')
            return
        }
        setUuid(stored)
    }, [router])

    // Show the saved copy at once, before the network answers.
    useEffect(() => {
        if (!uuid) return
        const cached = readInternCache(uuid)
        if (!cached) return
        setIntern(cached.intern)
        setAttendance(cached.attendance)
        setCacheSavedAt(cached.savedAt)
        setLoading(false)
    }, [uuid])

    // Initial page load: intern profile + full attendance (for hours and pass tab)
    const loadProfile = useCallback(async () => {
        if (!uuid || !supabase) return null
        const cached = readInternCache(uuid)
        if (!cached) setLoading(true)
        try {
            const { data: internData, error: internError } = await supabase
                .from('interns')
                .select('*')
                .eq('uuid', uuid)
                .single()

            if (internError) throw internError
            if (!internData) return null

            setIntern(internData)

            let allLogs = []
            let page = 0
            const pageSize = 1000
            let hasMore = true

            while (hasMore) {
                const { data, error } = await supabase
                    .from('attendance')
                    .select('*')
                    .eq('intern_id', internData.id)
                    .order('time_in', { ascending: false })
                    .range(page * pageSize, (page + 1) * pageSize - 1)

                if (error) throw error
                if (data && data.length > 0) {
                    allLogs = [...allLogs, ...data]
                    if (data.length < pageSize) hasMore = false
                    else page++
                } else {
                    hasMore = false
                }
            }

            setAttendance(allLogs)
            const savedAt = writeInternCache(uuid, internData, allLogs)
            setCacheSavedAt(savedAt || Date.now())
            setIsOffline(false)
            return { internData, attendance: allLogs }
        } catch (err) {
            console.error('Failed to load data:', err)
            if (err?.code === 'PGRST116') {
                clearInternCache(uuid)
                localStorage.removeItem('intern_uuid')
                router.replace('/intern/login')
                return null
            }
            if (cached) {
                setIntern(cached.intern)
                setAttendance(cached.attendance)
                setCacheSavedAt(cached.savedAt)
                setIsOffline(true)
                return { internData: cached.intern, attendance: cached.attendance }
            }
            setIsOffline(typeof navigator !== 'undefined' ? !navigator.onLine : true)
            return null
        } finally {
            setLoading(false)
        }
    }, [uuid, router])

    useEffect(() => {
        if (uuid) loadProfile()
    }, [uuid, loadProfile])

    // Logbook filter query: only the logbook list shows a skeleton, the page stays put
    const logReqRef = useRef(0)
    const loadLogbook = useCallback(async (internOverride) => {
        const target = internOverride || intern
        if (!uuid || !supabase || !target) return
        const reqId = ++logReqRef.current
        setLogLoading(true)
        try {
            let logQuery = supabase.from('attendance')
                .select('*')
                .eq('intern_id', target.id)
                .order('time_in', { ascending: false })

            if (filterType === 'day' && filterDate) {
                const start = `${filterDate}T00:00:00+08:00`
                const end = `${filterDate}T23:59:59.999+08:00`
                logQuery = logQuery.gte('time_in', start).lte('time_in', end)
            } else if (filterType === 'month' && filterMonth) {
                const start = `${filterMonth}-01T00:00:00+08:00`
                const nextMonth = new Date(filterMonth + '-02')
                nextMonth.setMonth(nextMonth.getMonth() + 1)
                const endMonthKey = nextMonth.toISOString().slice(0, 7)
                const end = `${endMonthKey}-01T00:00:00+08:00`
                logQuery = logQuery.gte('time_in', start).lt('time_in', end)
            }

            const { data: logDisplayData } = await logQuery
            if (reqId !== logReqRef.current) return
            setLogbookData(logDisplayData || [])
        } catch (err) {
            console.error('Failed to load logbook:', err)
            if (reqId !== logReqRef.current) return
            const cached = readInternCache(uuid)
            const localLogs = attendanceRef.current.length ? attendanceRef.current : (cached?.attendance || [])
            setLogbookData(filterAttendanceByFilter(localLogs, filterType, filterDate, filterMonth))
            setIsOffline(true)
        } finally {
            if (reqId === logReqRef.current) setLogLoading(false)
        }
    }, [uuid, intern, filterType, filterDate, filterMonth])

    useEffect(() => {
        if (intern) loadLogbook()
    }, [intern, loadLogbook])

    const refreshAll = useCallback(async () => {
        if (refreshingRef.current) return
        refreshingRef.current = true
        setRefreshing(true)
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
            toast.info('You are offline', 'Showing your saved pass and logbook.')
        }
        try {
            const fresh = await loadProfile()
            await loadLogbook(fresh?.internData)
        } finally {
            refreshingRef.current = false
            setRefreshing(false)
            setPull(0)
        }
    }, [loadProfile, loadLogbook])
    refreshAllRef.current = refreshAll

    // Refresh again when the phone gets its connection back.
    useEffect(() => {
        const goOnline = () => { setIsOffline(false); refreshAllRef.current?.() }
        const goOffline = () => setIsOffline(true)
        window.addEventListener('online', goOnline)
        window.addEventListener('offline', goOffline)
        return () => {
            window.removeEventListener('online', goOnline)
            window.removeEventListener('offline', goOffline)
        }
    }, [])

    // Pull down from the top of the page to refresh (phone gesture).
    useEffect(() => {
        const el = pageRef.current
        if (!el || !intern) return
        const THRESHOLD = 64
        const state = { startY: 0, tracking: false, dist: 0 }

        const onStart = (e) => {
            if (e.touches.length !== 1 || refreshingRef.current) return
            if (window.scrollY > 0) return
            state.startY = e.touches[0].clientY
            state.tracking = true
            state.dist = 0
        }
        const onMove = (e) => {
            if (!state.tracking) return
            const dy = e.touches[0].clientY - state.startY
            if (dy <= 0 || window.scrollY > 0) {
                if (state.dist > 0) { state.dist = 0; setPull(0) }
                return
            }
            const dist = Math.min(96, dy * 0.45)
            state.dist = dist
            setPull(dist)
            if (dist > 2 && e.cancelable) e.preventDefault()
        }
        const onEnd = () => {
            if (!state.tracking) return
            state.tracking = false
            if (state.dist >= THRESHOLD) {
                setPull(THRESHOLD)
                refreshAllRef.current?.()
            } else {
                setPull(0)
            }
        }

        el.addEventListener('touchstart', onStart, { passive: true })
        el.addEventListener('touchmove', onMove, { passive: false })
        el.addEventListener('touchend', onEnd, { passive: true })
        el.addEventListener('touchcancel', onEnd, { passive: true })
        return () => {
            el.removeEventListener('touchstart', onStart)
            el.removeEventListener('touchmove', onMove)
            el.removeEventListener('touchend', onEnd)
            el.removeEventListener('touchcancel', onEnd)
        }
    }, [intern])

    // Full-screen QR: lock the page, keep the screen awake and close on Escape.
    useEffect(() => {
        if (!qrFullscreen) return
        let lock = null
        const acquire = async () => {
            try {
                if ('wakeLock' in navigator) lock = await navigator.wakeLock.request('screen')
            } catch { /* not supported */ }
        }
        acquire()
        const onVisibility = () => { if (document.visibilityState === 'visible') acquire() }
        const onKey = (e) => { if (e.key === 'Escape') setQrFullscreen(false) }
        const prevOverflow = document.body.style.overflow
        document.body.style.overflow = 'hidden'
        document.addEventListener('visibilitychange', onVisibility)
        window.addEventListener('keydown', onKey)
        return () => {
            try { lock?.release?.() } catch { /* ignore */ }
            document.body.style.overflow = prevOverflow
            document.removeEventListener('visibilitychange', onVisibility)
            window.removeEventListener('keydown', onKey)
        }
    }, [qrFullscreen])

    const handleLogout = () => {
        clearInternCache(uuid)
        localStorage.removeItem('intern_uuid')
        router.push('/intern/login')
    }

    const openEditModal = () => {
        setEditForm({
            full_name: intern?.full_name || '',
            username: intern?.username || '',
            password: '',
        })
        setShowEditPassword(false)
        setIsEditModalOpen(true)
    }

    const handleUpdateInfo = async () => {
        if (!editForm.full_name || !editForm.username) return

        const hasNewPassword = editForm.password.trim() !== ''
        setIsEditModalOpen(false)
        const ok = await askConfirm({
            title: hasNewPassword ? 'Save new password?' : 'Save profile changes?',
            description: hasNewPassword
                ? `Are you sure you want to save this new password for @${editForm.username}? You will use it the next time you sign in.`
                : `Are you sure you want to save these changes to the profile of ${editForm.full_name}?`,
            confirmLabel: 'Yes, save changes',
        })
        if (!ok) return

        setIsSaving(true)
        try {
            const updates = {
                full_name: editForm.full_name,
                username: editForm.username,
            }
            if (hasNewPassword) {
                updates.password = editForm.password
            }

            const { error } = await supabase
                .from('interns')
                .update(updates)
                .eq('uuid', uuid)

            if (error) throw error

            setIntern(prev => ({ ...prev, full_name: updates.full_name, username: updates.username }))
            setIsEditModalOpen(false)

            toast.success(
                'Saved successfully',
                hasNewPassword ? 'Your profile and new password are saved.' : 'Your profile information is saved.'
            )
        } catch (error) {
            console.error('Error updating info:', error)
            toast.error('Update failed', error?.message || 'Failed to update info. Please try again.')
        } finally {
            setIsSaving(false)
        }
    }

    // Memoized: only recalculate when attendance changes
    const totalHours = useMemo(() => calculateTotalOjtHours(attendance), [attendance])
    const requiredHours = intern?.required_hours || 600
    const progressPercent = useMemo(() => Math.min((totalHours / requiredHours) * 100, 100), [totalHours, requiredHours])

    // Monthly stats
    const { thisMonthHours, thisMonthName, thisMonthDays } = useMemo(() => {
        const thisMonthKey = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }).slice(0, 7)
        const logs = attendance.filter(row => {
            if (!row.time_in) return false
            return new Date(row.time_in).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }).startsWith(thisMonthKey)
        })
        return {
            thisMonthHours: calculateTotalOjtHours(logs),
            thisMonthName: new Date().toLocaleDateString('en-PH', { month: 'long', year: 'numeric', timeZone: 'Asia/Manila' }),
            thisMonthDays: new Set(logs.map(r => new Date(r.time_in).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }))).size,
        }
    }, [attendance])

    if (loading && !intern) {
        return (
            <div className="app">
                <div className="intern-page">
                    <div className="row-between mb-4">
                        <Brand size={34} />
                        <ThemeToggle />
                    </div>
                    <div className="card card-pad mb-3">
                        <div className="skeleton" style={{ height: 150, borderRadius: 22 }} />
                    </div>
                    <div className="skeleton mb-3" style={{ height: 44, borderRadius: 18 }} />
                    <div className="skeleton" style={{ height: 380, borderRadius: 28 }} />
                    <InternNav value="qr" onChange={() => {}} inert />
                </div>
            </div>
        )
    }

    if (!intern) {
        return (
            <div className="app">
                <div className="intern-page">
                    <div className="row-between mb-4">
                        <Brand size={34} />
                        <ThemeToggle />
                    </div>
                    <div className="card card-pad offline-empty">
                        <IconWifiOff width={28} height={28} />
                        <h1 className="title-lg">Can’t load your account</h1>
                        <p className="sub">
                            {isOffline
                                ? 'You are offline. Connect to the internet once to save your pass on this phone.'
                                : 'Something went wrong while loading your data. Please try again.'}
                        </p>
                        <div className="row gap-1 mt-3">
                            <button type="button" className="btn btn-primary grow" onClick={() => loadProfile()} disabled={refreshing}>
                                {refreshing ? <><span className="spinner" /> Trying…</> : 'Try again'}
                            </button>
                            <button type="button" className="btn btn-secondary" onClick={handleLogout}>Sign out</button>
                        </div>
                    </div>
                    <InternNav value="qr" onChange={() => {}} inert />
                </div>
            </div>
        )
    }

    return (
        <div className="app" ref={pageRef}>
            {(pull > 0 || refreshing) && (
                <div
                    className={`ptr-pill ${refreshing ? 'is-refreshing' : ''}`}
                    style={{
                        transform: `translate(-50%, ${refreshing ? 0 : Math.min(pull, 64) - 54}px)`,
                        opacity: refreshing ? 1 : Math.min(1, pull / 36),
                    }}
                    role="status"
                    aria-live="polite"
                >
                    {refreshing
                        ? <span className="spinner" />
                        : <IconRefresh width={15} height={15} style={{ transform: `rotate(${Math.round(pull * 3)}deg)` }} />}
                    <span>{refreshing ? 'Refreshing…' : pull >= 64 ? 'Release to refresh' : 'Pull to refresh'}</span>
                </div>
            )}
            <div className="intern-page">
                {/* Header */}
                <header className="intern-top fade-up">
                    <BrandMark size={34} />
                    <span className="brand-text intern-top-title">
                        <span className="brand-name">OJT Pass</span>
                        <span className="brand-sub">ISUFST · CICI</span>
                    </span>
                    <div className="row">
                        <ThemeToggle />
                    </div>
                </header>

                {isOffline && (
                    <div className="offline-banner" role="status">
                        <IconWifiOff width={16} height={16} />
                        <span>
                            Offline · showing saved data
                            {cacheSavedAt ? ` from ${new Date(cacheSavedAt).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' })}` : ''}
                        </span>
                    </div>
                )}

                {activeTab === 'qr' && (<> 
                <div className="mb-3 intern-head">
                    <div>
                        <p className="intern-date">
                            {new Date().toLocaleDateString('en-PH', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'Asia/Manila' })}
                        </p>
                        <h1 className="intern-greeting">
                            {(() => {
                                const hour = Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' }))
                                const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
                                const firstName = (intern?.full_name || '').trim().split(/\s+/)[0] || 'Intern'
                                return <>{greet}, <span className="italic-accent">{firstName}</span></>
                            })()}
                        </h1>
                    </div>
                </div>

                {/* Progress hero */}
                <HeroCard totalHours={totalHours} requiredHours={requiredHours} progressPercent={progressPercent} />
                </>)}

                {activeTab === 'qr' ? (
                    <div key="qr" className="stack gap-2 qr-panel">
                        {/* Today's status */}
                        <TodayCard attendance={attendance} />

                        {/* QR pass card */}
                        <div className="pass-card">
                            <div className="pass-watermark" aria-hidden="true"><BrandMark size={190} /></div>
                            <span className="pass-frame" aria-hidden="true" />
                            <div className="pass-head">
                                <span className="pass-head-rule" aria-hidden="true" />
                                <span className="pass-serial mono">Intern Pass</span>
                                <span className="pass-head-rule" aria-hidden="true" />
                            </div>
                            <h2 className="pass-name">{intern?.full_name}</h2>
                            <p className="pass-meta">@{intern?.username}</p>
                            <div className="pass-perf" aria-hidden="true" />

                            <button
                                type="button"
                                className="qr-shell qr-shell-btn"
                                onClick={() => setQrFullscreen(true)}
                                aria-label="Show full-screen QR pass"
                            >
                                <QRCode value={uuid} size={172} level="H" bgColor="#ffffff" fgColor="#221018" />
                            </button>
                            <p className="pass-enlarge-hint">Tap QR to enlarge</p>

                            <div className="row gap-1 mt-3">
                                <button className="btn btn-secondary grow" style={{ background: 'rgba(255,255,255,0.07)', borderColor: 'rgba(241, 213, 155, 0.32)', color: '#FFF7E8' }} onClick={openEditModal}>
                                    <IconEdit width={15} height={15} /> Edit profile
                                </button>
                            </div>
                        </div>

                        {/* This month summary */}
                        <div className="mini-stats">
                            <div className="mini-stat">
                                <div className="row-between">
                                    <span className="k">This month</span>
                                    <span className="ms-ico"><IconClock width={14} height={14} /></span>
                                </div>
                                <div className="v">{formatHours(thisMonthHours)}</div>
                                <div className="sub" style={{ fontSize: '0.72rem', marginTop: 3 }}>{thisMonthName}</div>
                                <svg className="spark" width="100%" height="20" viewBox="0 0 120 20" preserveAspectRatio="none" aria-hidden="true">
                                    <polyline points="0,16 14,13 28,14 42,9 56,11 70,7 84,9 98,4 120,6" fill="none" stroke="var(--accent)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                                    <circle cx="120" cy="6" r="2.4" fill="var(--accent)" />
                                </svg>
                            </div>
                            <div className="mini-stat">
                                <div className="row-between">
                                    <span className="k">Days present</span>
                                    <span className="ms-ico"><IconCalendar width={14} height={14} /></span>
                                </div>
                                <div className="v">{thisMonthDays} <small>days</small></div>
                                <div className="sub" style={{ fontSize: '0.72rem', marginTop: 3 }}>Logged this month</div>
                                <svg className="spark" width="100%" height="20" viewBox="0 0 120 20" preserveAspectRatio="none" aria-hidden="true">
                                    <polyline points="0,15 20,15 20,11 40,11 40,13 60,13 60,8 80,8 80,10 100,10 100,5 120,5" fill="none" stroke="var(--sand)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                                    <circle cx="120" cy="5" r="2.4" fill="var(--sand)" />
                                </svg>
                            </div>
                        </div>

                    </div>
                ) : activeTab === 'logs' ? (
                    <div key="logs" className="card logbook-panel" style={{ overflow: 'hidden' }}>
                        <div className="section-head">
                            <div className="log-title">
                                <IconHistory width={17} height={17} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                                <span className="title-md" style={{ fontSize: '0.98rem' }}>Attendance log</span>
                                <span className="log-meta">
                                    <b>{new Set(logbookData.map(r => new Date(r.time_in).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }))).size}</b> days
                                </span>
                            </div>
                            <ToggleGroup
                                className="segmented"
                                value={[filterType]}
                                onValueChange={(values) => {
                                    const next = values[0]
                                    if (!next) return
                                    setFilterType(next)
                                    setCurrentPage(1)
                                }}
                            >
                                {['day', 'month', 'all'].map(type => (
                                    <Toggle key={type} value={type}>
                                        {type === 'day' ? 'Daily' : type === 'month' ? 'Monthly' : 'All time'}
                                    </Toggle>
                                ))}
                            </ToggleGroup>
                        </div>

                        {(filterType === 'day' || filterType === 'month') && (
                            <div className="log-filter-bar" style={{ padding: '12px 18px', borderBottom: '1px solid var(--hairline)' }}>
                                {filterType === 'day' ? (
                                    <div className="log-filter-picker">
                                        <CustomDatePicker
                                            selectedDate={filterDate}
                                            onChange={(val) => { setFilterDate(val); setCurrentPage(1) }}
                                            size="small"
                                            align="left"
                                            placeholder="Choose date…"
                                        />
                                    </div>
                                ) : (
                                    <div style={{ width: 190 }}>
                                        <CustomMonthPicker
                                            selectedMonth={filterMonth}
                                            onChange={(val) => { setFilterMonth(val); setCurrentPage(1) }}
                                            size="small"
                                            align="left"
                                        />
                                    </div>
                                )}
                            </div>
                        )}

                        {logLoading ? (
                            <div className="log-skeleton" aria-busy="true" aria-label="Loading logbook">
                                {[0, 1, 2].map(i => (
                                    <div key={i} className="log-skel-row">
                                        <div className="skeleton" style={{ height: 14, width: i === 1 ? '34%' : '44%', borderRadius: 8 }} />
                                        <div className="log-skel-grid">
                                            {[0, 1, 2, 3].map(j => (
                                                <div key={j} className="skeleton" style={{ height: 42, borderRadius: 12 }} />
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : logbookData.length === 0 ? (
                            <div className="empty">
                                <div className="empty-ico"><IconHistory width={24} height={24} /></div>
                                No attendance records yet.
                            </div>
                        ) : (() => {
                            const grouped = {}
                            logbookData.forEach(row => {
                                const dateKey = new Date(row.time_in).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
                                if (!grouped[dateKey]) grouped[dateKey] = []
                                grouped[dateKey].push(row)
                            })
                            const sortedDates = Object.keys(grouped).sort((a, b) => b.localeCompare(a))

                            if (sortedDates.length === 0) {
                                return <div className="empty">No logs found for the selected filter.</div>
                            }

                            const totalPages = Math.ceil(sortedDates.length / ITEMS_PER_PAGE)
                            const startIndex = (currentPage - 1) * ITEMS_PER_PAGE
                            const paginatedDates = sortedDates.slice(startIndex, startIndex + ITEMS_PER_PAGE)

                            const now = new Date()
                            const nowHr = Number(now.toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' }))
                            const todayKey = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })

                            return (
                                <>
                                    <div className="log-rows">
                                    {paginatedDates.map((dateKey) => {
                                        const dayRecords = grouped[dateKey]
                                        const morning = dayRecords.find(r => {
                                            const h = Number(new Date(r.time_in).toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' }))
                                            return h < 12
                                        }) || null
                                        const afternoon = dayRecords.find(r => {
                                            const h = Number(new Date(r.time_in).toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' }))
                                            return h >= 12
                                        }) || null

                                        const dateLabel = new Date(`${dateKey}T12:00:00+08:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', weekday: 'short', timeZone: 'Asia/Manila' })
                                        const totalDayHours = dayRecords.reduce((sum, r) => {
                                            if (!r.time_in || !r.time_out) return sum
                                            return sum + (new Date(r.time_out) - new Date(r.time_in)) / 3600000
                                        }, 0)

                                        const isPastDay = dateKey < todayKey
                                        const isStaleAM = !morning?.time_out && morning?.time_in && (isPastDay || nowHr >= 13)
                                        const isStalePM = !afternoon?.time_out && afternoon?.time_in && isPastDay

                                        const renderOut = (rec, isStale) => {
                                            if (rec?.time_out) {
                                                if (rec.time_out === rec.time_in) return <span className="time-pill t-danger">No out</span>
                                                return <span className="time-pill t-warn">{formatManilaTime(rec.time_out)}</span>
                                            }
                                            if (rec?.time_in) {
                                                if (isStale) return <span className="time-pill t-danger">No out</span>
                                                return <span className="dot-active">Active</span>
                                            }
                                            return <span className="t-muted">—</span>
                                        }

                                        return (
                                            <div key={dateKey} className="day-row">
                                                <div className="row-between">
                                                    <span className="day-title">{dateLabel}</span>
                                                    <span className="mono strong" style={{ fontSize: '0.82rem' }}>
                                                        {totalDayHours > 0 ? formatHours(totalDayHours) : '—'}
                                                    </span>
                                                </div>
                                                <div className="day-times">
                                                    <div className="day-cell">
                                                        <span className="k">AM in</span>
                                                        {morning?.time_in ? <span className="time-pill t-in">{formatManilaTime(morning.time_in)}</span> : <span className="t-muted">—</span>}
                                                    </div>
                                                    <div className="day-cell">
                                                        <span className="k">AM out</span>
                                                        {renderOut(morning, isStaleAM)}
                                                    </div>
                                                    <div className="day-cell">
                                                        <span className="k">PM in</span>
                                                        {afternoon?.time_in ? <span className="time-pill t-out">{formatManilaTime(afternoon.time_in)}</span> : <span className="t-muted">—</span>}
                                                    </div>
                                                    <div className="day-cell">
                                                        <span className="k">PM out</span>
                                                        {renderOut(afternoon, isStalePM)}
                                                    </div>
                                                </div>
                                            </div>
                                        )
                                    })}
                                    </div>

                                    {totalPages > 0 && (
                                        <div className="pager">
                                            <span>Showing {startIndex + 1}–{Math.min(startIndex + ITEMS_PER_PAGE, sortedDates.length)} of {sortedDates.length}</span>
                                            <div className="pager-controls">
                                                <button className="icon-btn sm" onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))} disabled={currentPage === 1} aria-label="Previous page">
                                                    <IconChevronLeft width={15} height={15} />
                                                </button>
                                                <span className="pager-page">{currentPage} / {totalPages}</span>
                                                <button className="icon-btn sm" onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))} disabled={currentPage === totalPages} aria-label="Next page">
                                                    <IconChevronRight width={15} height={15} />
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </>
                            )
                        })()}
                    </div>
                ) : (
                    <div key="profile" className="stack gap-2 profile-panel">
                        <div className="card card-pad">
                            <div className="profile-head">
                                <p className="eyebrow">Intern account</p>
                                <div className="profile-avatar">
                                    {(intern?.full_name || '?').split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase()}
                                </div>
                                <h2 className="title-lg profile-name">{intern?.full_name}</h2>
                                <p className="sub profile-username">@{intern?.username}</p>
                            </div>
                            <div className="profile-rows mt-3">
                                <div className="profile-row"><span>Required hours</span><span className="mono strong">{requiredHours}h</span></div>
                                <div className="profile-row"><span>Rendered</span><span className="mono strong">{formatHours(totalHours)}</span></div>
                                <div className="profile-row"><span>Remaining</span><span className="mono strong">{progressPercent >= 100 ? '0h 0m' : `${(requiredHours - totalHours).toFixed(1)}h`}</span></div>
                                <div className="profile-row"><span>Progress</span><span className="mono strong">{Math.round(progressPercent)}%</span></div>
                            </div>
                            <Progress.Root value={Math.round(progressPercent)} className="progress-root" style={{ marginTop: 14 }}>
                                <Progress.Track className="progress">
                                    <Progress.Indicator className="progress-bar" />
                                </Progress.Track>
                            </Progress.Root>
                        </div>
                        <div className="card" style={{ overflow: 'hidden' }}>
                            <button type="button" className="profile-action" onClick={openEditModal}>
                                <IconEdit width={17} height={17} /><span className="grow">Edit profile</span><IconChevronRight width={15} height={15} />
                            </button>
                            <button type="button" className="profile-action danger" onClick={handleLogout}>
                                <IconLogout width={17} height={17} /><span className="grow">Sign out</span><IconChevronRight width={15} height={15} />
                            </button>
                        </div>
                    </div>
                )}

                <Credit />

                <InternNav value={activeTab} onChange={setActiveTab} />
            </div>

            {qrFullscreen && (
                <div className="qr-fullscreen" role="dialog" aria-modal="true" aria-label="QR pass full screen">
                    <div className="qr-fullscreen-top">
                        <div className="qr-fullscreen-brand">
                            <BrandMark size={30} />
                            <span className="brand-text">
                                <span className="brand-name">OJT Pass</span>
                                <span className="brand-sub">ISUFST · CICI</span>
                            </span>
                        </div>
                        <button
                            type="button"
                            className="icon-btn qr-fullscreen-close"
                            onClick={() => setQrFullscreen(false)}
                            aria-label="Close full-screen QR pass"
                            autoFocus
                        >
                            <IconX width={18} height={18} />
                        </button>
                    </div>
                    <div className="qr-fullscreen-body">
                        <p className="qr-fullscreen-kicker">Intern pass</p>
                        <h2 className="qr-fullscreen-name">{intern.full_name}</h2>
                        <p className="qr-fullscreen-username">@{intern.username}</p>
                        <div className="qr-fullscreen-code">
                            <QRCode value={uuid} size={360} level="H" bgColor="#FFFFFF" fgColor="#000000" />
                        </div>
                        <p className="qr-fullscreen-hint">Scan to log</p>
                    </div>
                </div>
            )}

            {/* Edit profile modal */}
            <Modal open={isEditModalOpen} onOpenChange={setIsEditModalOpen} eyebrow="Account" title="Edit profile" ariaLabel="Edit profile" centered>
                        <div className="modal-body">
                            <div className="field">
                                <label className="label">Full name</label>
                                <input
                                    className="input"
                                    type="text"
                                    placeholder="Juan Dela Cruz"
                                    value={editForm.full_name}
                                    onChange={e => setEditForm(prev => ({ ...prev, full_name: e.target.value }))}
                                />
                            </div>
                            <div className="field">
                                <label className="label">Username</label>
                                <input
                                    className="input"
                                    type="text"
                                    placeholder="jdelacruz"
                                    value={editForm.username}
                                    onChange={e => setEditForm(prev => ({ ...prev, username: e.target.value }))}
                                />
                            </div>
                            <div className="field">
                                <label className="label">New password</label>
                                <div className="input-wrap has-action no-lead">
                                    <input
                                        className="input"
                                        type={showEditPassword ? 'text' : 'password'}
                                        placeholder="Leave blank to keep current"
                                        value={editForm.password}
                                        autoComplete="new-password"
                                        onChange={e => setEditForm(prev => ({ ...prev, password: e.target.value }))}
                                    />
                                    <button
                                        type="button"
                                        className="input-action"
                                        onClick={() => setShowEditPassword(v => !v)}
                                        aria-label={showEditPassword ? 'Hide password' : 'Show password'}
                                    >
                                        {showEditPassword ? <IconEyeOff /> : <IconEye />}
                                    </button>
                                </div>
                            </div>
                            <div className="modal-foot">
                                <button type="button" className="btn btn-secondary grow" onClick={() => setIsEditModalOpen(false)}>Cancel</button>
                                <button type="button" className="btn btn-primary grow" onClick={handleUpdateInfo} disabled={isSaving}>
                                    {isSaving ? <><span className="spinner" /> Saving…</> : 'Save changes'}
                                </button>
                            </div>
                        </div>
            </Modal>

            <ConfirmDialog
                open={!!confirmState}
                onOpenChange={(open) => { if (!open) resolveConfirm(false) }}
                title={confirmState?.title}
                description={confirmState?.description}
                confirmLabel={confirmState?.confirmLabel}
                onConfirm={() => resolveConfirm(true)}
            />
        </div>
    )
}
