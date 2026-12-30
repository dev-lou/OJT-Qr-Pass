'use client'
import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase-browser'
import { ToggleGroup } from '@base-ui/react/toggle-group'
import { Toggle } from '@base-ui/react/toggle'
import { toast } from '@/components/Toast'
import CustomMonthPicker from '@/components/CustomMonthPicker'
import CustomDatePicker from '@/components/CustomDatePicker'
import ManageAttendanceModal from '@/components/ManageAttendanceModal'
import AdminShell from '@/components/AdminShell'
import { formatHours, formatManilaTime } from '@/utils/time'
import {
    IconArrowRight, IconLogout, IconCalendar, IconUsers, IconClock,
    IconRefresh, IconChevronLeft, IconChevronRight,
} from '@/components/Icons'

export default function AdminDashboard() {
    const router = useRouter()
    const [admin, setAdmin] = useState(null)
    const [loading, setLoading] = useState(true)
    const [filterType, setFilterType] = useState('day') // 'day', 'month', 'all'
    const [filterDate, setFilterDate] = useState('')
    const [filterMonth, setFilterMonth] = useState('')
    const [currentPage, setCurrentPage] = useState(1)
    const ITEMS_PER_PAGE = 10
    const [stats, setStats] = useState({
        totalInterns: 0,
        activeCheckIns: 0,
        totalHoursStr: '0h 0m',
        checkedInToday: 0,
        checkedOutToday: 0,
        allLogs: [],
    })
    const [isManageModalOpen, setIsManageModalOpen] = useState(false)
    const [selectedInternForManage, setSelectedInternForManage] = useState(null)

    useEffect(() => {
        const storedStr = localStorage.getItem('admin_session')
        if (!storedStr) {
            router.replace('/admin/login')
            return
        }
        try {
            const session = JSON.parse(storedStr)
            setAdmin(session)
        } catch (e) {
            router.replace('/admin/login')
        }
    }, [router])

    const handleOpenManage = (internId, internName) => {
        setSelectedInternForManage({ id: internId, full_name: internName })
        setIsManageModalOpen(true)
    }

    const fetchAnalytics = useCallback(async () => {
        if (!supabase) return
        try {
            // 1. Get total interns
            const { count: internCount } = await supabase
                .from('interns')
                .select('*', { count: 'exact', head: true })
            const totalInterns = internCount || 0

            // 2. Get active check-ins (time_out is null)
            const { count: activeCount } = await supabase
                .from('attendance')
                .select('*', { count: 'exact', head: true })
                .is('time_out', null)

            // 3. Prepare filters for the logbook fetch
            let query = supabase
                .from('attendance')
                .select('*, interns(full_name)')
                .order('time_in', { ascending: false })

            if (filterType === 'day' && filterDate) {
                const start = `${filterDate}T00:00:00+08:00`
                const end = `${filterDate}T23:59:59.999+08:00`
                query = query.gte('time_in', start).lte('time_in', end)
            } else if (filterType === 'month' && filterMonth) {
                const start = `${filterMonth}-01T00:00:00+08:00`
                const nextMonth = new Date(filterMonth + '-02')
                nextMonth.setMonth(nextMonth.getMonth() + 1)
                const endMonthKey = nextMonth.toISOString().slice(0, 7)
                const end = `${endMonthKey}-01T00:00:00+08:00`
                query = query.gte('time_in', start).lt('time_in', end)
            } else if (filterType === 'all') {
                query = query.limit(1000)
            }

            const { data: logData } = await query

            // 4. Calculate today's stats (Manila time)
            const manilaTodayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })

            let todayLogs = []
            const isFilterToday = filterType === 'day' && filterDate === manilaTodayStr

            if (isFilterToday && logData) {
                todayLogs = logData
            } else {
                const startToday = `${manilaTodayStr}T00:00:00+08:00`
                const endToday = `${manilaTodayStr}T23:59:59.999+08:00`
                const { data: todayRes } = await supabase
                    .from('attendance')
                    .select('intern_id, time_in, time_out')
                    .gte('time_in', startToday)
                    .lte('time_in', endToday)
                todayLogs = todayRes || []
            }

            const morningInCount = new Set()
            const morningOutCount = new Set()
            const afternoonInCount = new Set()
            const afternoonOutCount = new Set()

            todayLogs.forEach(log => {
                const logHr = Number(new Date(log.time_in).toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' }))
                if (logHr < 12) {
                    morningInCount.add(log.intern_id)
                    if (log.time_out) morningOutCount.add(log.intern_id)
                } else {
                    afternoonInCount.add(log.intern_id)
                    if (log.time_out) afternoonOutCount.add(log.intern_id)
                }
            })

            setStats({
                totalInterns,
                activeCheckIns: activeCount || 0,
                morningIn: morningInCount.size,
                morningOut: morningOutCount.size,
                afternoonIn: afternoonInCount.size,
                afternoonOut: afternoonOutCount.size,
                allLogs: logData || [],
            })
        } catch (err) {
            console.error('Error fetching analytics:', err)
        } finally {
            setLoading(false)
        }
    }, [filterType, filterDate, filterMonth])

    useEffect(() => {
        if (admin) fetchAnalytics()
    }, [admin, fetchAnalytics])

    const handleLogout = () => {
        localStorage.removeItem('admin_session')
        sessionStorage.removeItem('admin_logged_in')
        router.push('/admin/login')
    }

    const todayLabel = new Date().toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'Asia/Manila' })

    return (
        <AdminShell
            active="dashboard"
            title="Overview"
            subtitle={`Today at a glance · ${todayLabel}`}
            actions={
                <button className="icon-btn" onClick={fetchAnalytics} aria-label="Refresh data" title="Refresh">
                    <IconRefresh />
                </button>
            }
        >
            {/* Stats */}
            <section className="today-stats fade-up mb-3" aria-label="Today's attendance summary">
                <div className="today-stat-grid">
                    {[
                        { label: 'Morning check-in', value: stats.morningIn, Ico: IconArrowRight },
                        { label: 'Morning check-out', value: stats.morningOut, Ico: IconLogout },
                        { label: 'Afternoon check-in', value: stats.afternoonIn, Ico: IconArrowRight },
                        { label: 'Afternoon check-out', value: stats.afternoonOut, Ico: IconLogout },
                    ].map(({ label, value, Ico }) => (
                        <div key={label} className="today-stat">
                            <span className="today-stat-label"><Ico width={15} height={15} /> {label}</span>
                            <span className="today-stat-value">
                                {value ?? 0}
                                <small> / {stats.totalInterns ?? 0}</small>
                            </span>
                        </div>
                    ))}
                </div>
                <div className="today-stat-total">
                    <span className="today-stat-label"><IconUsers width={15} height={15} /> Registered interns</span>
                    <span className="today-stat-value">{stats.totalInterns ?? 0}</span>
                </div>
            </section>

            <div className="stack gap-3">
                {/* Logbook */}
                <section className="card fade-up d2" style={{ overflow: 'hidden' }}>
                    <div className="section-head">
                        <div>
                            <h3 className="title-md" style={{ fontSize: '1rem' }}>System logbook</h3>
                            <p className="sub" style={{ fontSize: '0.74rem' }}>All attendance records across interns</p>
                        </div>
                        <div className="logbook-controls">
                            {/* Date picker sits above the tabs; the empty slot keeps the tabs still on All time */}
                            <div className="logbook-date-slot">
                                {filterType === 'day' && (
                                    <div style={{ width: 158 }}>
                                        <CustomDatePicker
                                            selectedDate={filterDate}
                                            onChange={(val) => { setFilterDate(val); setCurrentPage(1) }}
                                            size="small"
                                            align="left"
                                        />
                                    </div>
                                )}
                                {filterType === 'month' && (
                                    <div style={{ width: 158 }}>
                                        <CustomMonthPicker
                                            selectedMonth={filterMonth}
                                            onChange={(val) => { setFilterMonth(val); setCurrentPage(1) }}
                                            size="small"
                                            align="left"
                                        />
                                    </div>
                                )}
                            </div>
                            <div className="logbook-filter-row">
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
                                <button className="btn btn-secondary btn-sm" onClick={fetchAnalytics}>
                                    <IconRefresh width={14} height={14} /> Refresh
                                </button>
                            </div>
                        </div>
                    </div>

                    {loading ? (
                        <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
                            {[...Array(4)].map((_, i) => <div key={i} className="skeleton" style={{ height: 46 }} />)}
                        </div>
                    ) : stats.allLogs.length === 0 ? (
                        <div className="empty">
                            <div className="empty-ico"><IconCalendar width={24} height={24} /></div>
                            No attendance records found.
                        </div>
                    ) : (
                        <div style={{ overflowY: 'auto', overflowX: 'auto', maxHeight: 620 }}>
                            <table className="log-table">
                                <thead>
                                    <tr>
                                        <th>Intern</th>
                                        <th>Date</th>
                                        <th>AM in</th>
                                        <th>AM out</th>
                                        <th>PM in</th>
                                        <th>PM out</th>
                                        <th>Duration</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {(() => {
                                        const groupedLogs = {}
                                        const filteredLogs = stats.allLogs

                                        if (filteredLogs.length === 0) {
                                            return (
                                                <tr>
                                                    <td colSpan="8" style={{ textAlign: 'center', padding: '3rem', color: 'var(--muted)' }}>
                                                        No logs found for the selected filter.
                                                    </td>
                                                </tr>
                                            )
                                        }

                                        filteredLogs.forEach(log => {
                                            const dateKey = new Date(log.time_in).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
                                            const key = `${log.intern_id}_${dateKey}`
                                            if (!groupedLogs[key]) {
                                                groupedLogs[key] = {
                                                    internName: log.interns?.full_name || 'Unknown',
                                                    dateKey,
                                                    dateLabel: new Date(`${dateKey}T12:00:00+08:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' }),
                                                    records: [],
                                                }
                                            }
                                            groupedLogs[key].records.push(log)
                                        })

                                        const sortedGroups = Object.values(groupedLogs).sort((a, b) => b.dateKey.localeCompare(a.dateKey))
                                        const totalPages = Math.ceil(sortedGroups.length / ITEMS_PER_PAGE)
                                        const startIndex = (currentPage - 1) * ITEMS_PER_PAGE
                                        const paginatedGroups = sortedGroups.slice(startIndex, startIndex + ITEMS_PER_PAGE)

                                        const now = new Date()
                                        const nowHr = Number(now.toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' }))
                                        const todayKey = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })

                                        return (
                                            <>
                                                {paginatedGroups.map((group, i) => {
                                                    const morning = group.records.find(r => {
                                                        const h = Number(new Date(r.time_in).toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' }))
                                                        return h < 12
                                                    }) || null
                                                    const afternoon = group.records.find(r => {
                                                        const h = Number(new Date(r.time_in).toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' }))
                                                        return h >= 12
                                                    }) || null

                                                    const totalDayHours = group.records.reduce((sum, r) => {
                                                        if (!r.time_in || !r.time_out) return sum
                                                        return sum + (new Date(r.time_out) - new Date(r.time_in)) / 3600000
                                                    }, 0)

                                                    const isPastDay = group.dateKey < todayKey
                                                    const isStaleMorning = !morning?.time_out && morning?.time_in && (isPastDay || nowHr >= 13)
                                                    const isStaleAfternoon = !afternoon?.time_out && afternoon?.time_in && isPastDay

                                                    const isDone = (rec) => Boolean(rec?.time_in && rec?.time_out && rec.time_out !== rec.time_in)
                                                    const morningDone = isDone(morning)
                                                    const afternoonDone = isDone(afternoon)

                                                    const renderOut = (rec, isStale) => {
                                                        if (rec?.time_out) {
                                                            if (rec.time_out === rec.time_in) return <span className="time-pill t-danger">Did not time out</span>
                                                            return <span className="time-pill t-ok">{formatManilaTime(rec.time_out)}</span>
                                                        }
                                                        if (isStale) return <span className="time-pill t-danger">Did not time out</span>
                                                        if (rec?.time_in) return <span className="dot-active">Active</span>
                                                        return <span className="t-muted">—</span>
                                                    }

                                                    return (
                                                        <tr key={`${group.internName}_${group.dateKey}_${i}`}>
                                                            <td data-label="Intern"><span className="cell-strong strong" style={{ color: 'var(--text)' }}>{group.internName}</span></td>
                                                            <td data-label="Date">{group.dateLabel}</td>
                                                            <td data-label="AM in">
                                                                {morning?.time_in ? <span className={`time-pill ${morningDone ? 't-ok' : 't-in'}`}>{formatManilaTime(morning.time_in)}</span> : <span className="t-muted">—</span>}
                                                            </td>
                                                            <td data-label="AM out">{renderOut(morning, isStaleMorning)}</td>
                                                            <td data-label="PM in">
                                                                {afternoon?.time_in ? <span className={`time-pill ${afternoonDone ? 't-ok' : 't-in'}`}>{formatManilaTime(afternoon.time_in)}</span> : <span className="t-muted">—</span>}
                                                            </td>
                                                            <td data-label="PM out">{renderOut(afternoon, isStaleAfternoon)}</td>
                                                            <td data-label="Duration">
                                                                <span className="mono strong" style={{ color: totalDayHours > 0 ? 'var(--text)' : 'var(--muted)' }}>
                                                                    {totalDayHours > 0 ? formatHours(totalDayHours) : '—'}
                                                                </span>
                                                            </td>
                                                            <td data-label="Actions">
                                                                <button
                                                                    className="btn btn-secondary btn-sm"
                                                                    onClick={() => handleOpenManage(group.records[0].intern_id, group.internName)}
                                                                >
                                                                    Manage
                                                                </button>
                                                            </td>
                                                        </tr>
                                                    )
                                                })}
                                            </>
                                        )
                                    })()}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {!loading && stats.allLogs.length > 0 && (() => {
                        const groups = new Set(stats.allLogs.map(l => `${l.intern_id}_${new Date(l.time_in).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })}`)).size
                        const totalPages = Math.ceil(groups / ITEMS_PER_PAGE)
                        if (totalPages <= 1) return null
                        const startIndex = (currentPage - 1) * ITEMS_PER_PAGE
                        return (
                            <div className="pager">
                                <span>Showing {startIndex + 1}–{Math.min(startIndex + ITEMS_PER_PAGE, groups)} of {groups} entries</span>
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
                        )
                    })()}
                </section>
            </div>

            {isManageModalOpen && (
                <ManageAttendanceModal
                    intern={selectedInternForManage}
                    onClose={() => setIsManageModalOpen(false)}
                    onRefresh={() => fetchAnalytics()}
                />
            )}
        </AdminShell>
    )
}
