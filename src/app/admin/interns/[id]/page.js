'use client'
import { useState, useEffect, useCallback, useMemo } from 'react'
import { useRouter, useParams } from 'next/navigation'
import QRCode from 'react-qr-code'
import { supabase } from '@/lib/supabase-browser'
import { calculateTotalOjtHours, formatHours, formatManilaTime } from '@/utils/time'
import AdminShell from '@/components/AdminShell'
import ManageAttendanceModal from '@/components/ManageAttendanceModal'
import {
    IconArrowLeft, IconCheck, IconChevronLeft, IconChevronRight,
    IconEdit, IconHistory, IconRefresh,
} from '@/components/Icons'

const ITEMS_PER_PAGE = 10
const getManilaToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
const getManilaHour = () => Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' }))
const getLogHour = (iso) => Number(new Date(iso).toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' }))

export default function AdminInternProfile() {
    const router = useRouter()
    const params = useParams()
    const internId = Array.isArray(params?.id) ? params.id[0] : params?.id

    const [isAdmin, setIsAdmin] = useState(false)
    const [intern, setIntern] = useState(null)
    const [logs, setLogs] = useState([])
    const [loading, setLoading] = useState(true)
    const [notFound, setNotFound] = useState(false)
    const [currentPage, setCurrentPage] = useState(1)
    const [manageDate, setManageDate] = useState(null)

    useEffect(() => {
        if (!localStorage.getItem('admin_session')) {
            router.replace('/admin/login')
            return
        }
        setIsAdmin(true)
    }, [router])

    const fetchData = useCallback(async () => {
        if (!internId || !supabase) return
        setLoading(true)
        try {
            const { data: internData, error: internError } = await supabase
                .from('interns')
                .select('*')
                .eq('id', internId)
                .single()

            if (internError) throw internError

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

            setIntern(internData)
            setLogs(allLogs)
            setNotFound(false)
        } catch (err) {
            console.error('Failed to load intern:', err)
            setIntern(null)
            setNotFound(true)
        } finally {
            setLoading(false)
        }
    }, [internId])

    useEffect(() => {
        if (isAdmin) fetchData()
    }, [isAdmin, fetchData])

    useEffect(() => { setCurrentPage(1) }, [internId])

    const totalHours = useMemo(() => calculateTotalOjtHours(logs), [logs])
    const requiredHours = intern?.required_hours || 600
    const progressPercent = requiredHours > 0 ? Math.min((totalHours / requiredHours) * 100, 100) : 0
    const remainingHours = Math.max(requiredHours - totalHours, 0)

    const dayGroups = useMemo(() => {
        const grouped = {}
        logs.forEach((log) => {
            if (!log.time_in) return
            const dateKey = new Date(log.time_in).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
            if (!grouped[dateKey]) grouped[dateKey] = []
            grouped[dateKey].push(log)
        })
        return Object.keys(grouped)
            .sort((a, b) => b.localeCompare(a))
            .map((dateKey) => {
                const records = grouped[dateKey]
                return {
                    dateKey,
                    records,
                    morning: records.find(r => getLogHour(r.time_in) < 12) || null,
                    afternoon: records.find(r => getLogHour(r.time_in) >= 12) || null,
                }
            })
    }, [logs])

    const totalPages = Math.max(1, Math.ceil(dayGroups.length / ITEMS_PER_PAGE))
    const pageGroups = dayGroups.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE)

    if (!isAdmin) return null

    const nowHr = getManilaHour()
    const todayKey = getManilaToday()
    const initials = (intern?.full_name || '?').split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase()

    const isDone = (rec) => Boolean(rec?.time_in && rec?.time_out && rec.time_out !== rec.time_in)
    const renderOut = (rec, isStale) => {
        if (rec?.time_out) {
            if (rec.time_out === rec.time_in) return <span className="time-pill t-danger">Did not time out</span>
            return <span className="time-pill t-ok">{formatManilaTime(rec.time_out)}</span>
        }
        if (isStale) return <span className="time-pill t-danger">Did not time out</span>
        if (rec?.time_in) return <span className="dot-active">Active</span>
        return <span className="t-muted">—</span>
    }

    if (loading && !intern) {
        return (
            <AdminShell active="interns" title="Intern profile" subtitle="Attendance, progress and pass">
                <div className="stack gap-3">
                    <div className="skeleton" style={{ height: 220, borderRadius: 22 }} />
                    <div className="skeleton" style={{ height: 420, borderRadius: 22 }} />
                </div>
            </AdminShell>
        )
    }

    if (notFound || !intern) {
        return (
            <AdminShell active="interns" title="Intern profile" subtitle="Attendance, progress and pass">
                <div className="card empty">
                    <div className="empty-ico"><IconHistory width={24} height={24} /></div>
                    <p style={{ marginBottom: 14 }}>This intern could not be found.</p>
                    <button type="button" className="btn btn-secondary" onClick={() => router.push('/admin/interns')}>
                        <IconArrowLeft width={15} height={15} /> Back to interns
                    </button>
                </div>
            </AdminShell>
        )
    }

    return (
        <AdminShell
            active="interns"
            title={intern.full_name}
            subtitle={`@${intern.username} · Intern profile`}
        >
            <div className="stack gap-3 detail-page">
                <div className="detail-toolbar fade-up">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => router.push('/admin/interns')}>
                        <IconArrowLeft width={15} height={15} /> Interns
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={fetchData} disabled={loading}>
                        <IconRefresh width={14} height={14} /> Refresh
                    </button>
                </div>

                {/* Profile + progress */}
                <section className="card card-pad detail-hero fade-up" aria-label="Intern summary">
                    <div className="detail-top">
                        <span className="detail-avatar" aria-hidden="true">{initials}</span>
                        <div className="detail-id">
                            <h2 className="detail-name">{intern.full_name}</h2>
                            <p className="detail-username">@{intern.username}</p>
                            <div className="detail-tags">
                                {progressPercent >= 100 ? (
                                    <span className="intern-done"><IconCheck width={12} height={12} /> Complete</span>
                                ) : (
                                    <span className="detail-status">In progress</span>
                                )}
                            </div>
                        </div>
                        <button
                            type="button"
                            className="btn btn-primary btn-sm detail-edit-btn"
                            onClick={() => setManageDate(todayKey)}
                        >
                            <IconEdit width={15} height={15} /> Edit today
                        </button>
                    </div>

                    <div className="detail-progress">
                        <div className="detail-progress-top">
                            <span>Progress</span>
                            <strong>{Math.round(progressPercent)}%</strong>
                        </div>
                        <div className="progress"><span style={{ width: `${progressPercent}%` }} /></div>
                    </div>

                    <div className="detail-stats">
                        <div className="detail-stat">
                            <span className="k">Rendered</span>
                            <span className="v">{formatHours(totalHours)}</span>
                        </div>
                        <div className="detail-stat">
                            <span className="k">Required</span>
                            <span className="v">{requiredHours}h</span>
                        </div>
                        <div className="detail-stat">
                            <span className="k">Remaining</span>
                            <span className="v">{progressPercent >= 100 ? '0h 0m' : formatHours(remainingHours)}</span>
                        </div>
                        <div className="detail-stat">
                            <span className="k">Attendance</span>
                            <span className="v">{dayGroups.length} <small>days</small></span>
                        </div>
                    </div>
                </section>

                <div className="detail-grid">
                    {/* Attendance history */}
                    <section className="card detail-logs fade-up d1" style={{ overflow: 'hidden' }}>
                        <div className="section-head">
                            <div>
                                <h3 className="title-md" style={{ fontSize: '1rem' }}>Attendance history</h3>
                                <p className="sub" style={{ fontSize: '0.74rem' }}>
                                    {dayGroups.length} day{dayGroups.length === 1 ? '' : 's'} · {logs.length} session{logs.length === 1 ? '' : 's'}
                                </p>
                            </div>
                        </div>

                        {dayGroups.length === 0 ? (
                            <div className="empty">
                                <div className="empty-ico"><IconHistory width={24} height={24} /></div>
                                No attendance records yet.
                            </div>
                        ) : (
                            <>
                                <div className="detail-log-list">
                                    {pageGroups.map((group) => {
                                        const morning = group.morning
                                        const afternoon = group.afternoon
                                        const isPastDay = group.dateKey < todayKey
                                        const isStaleMorning = !morning?.time_out && morning?.time_in && (isPastDay || nowHr >= 13)
                                        const isStaleAfternoon = !afternoon?.time_out && afternoon?.time_in && isPastDay
                                        const morningDone = isDone(morning)
                                        const afternoonDone = isDone(afternoon)
                                        const totalDayHours = group.records.reduce((sum, r) => {
                                            if (!r.time_in || !r.time_out || r.time_out === r.time_in) return sum
                                            return sum + (new Date(r.time_out) - new Date(r.time_in)) / 3600000
                                        }, 0)
                                        const dateLabel = new Date(`${group.dateKey}T12:00:00+08:00`).toLocaleDateString('en-PH', {
                                            weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila',
                                        })

                                        return (
                                            <article key={group.dateKey} className="detail-day">
                                                <div className="detail-day-head">
                                                    <div className="detail-day-title">
                                                        <span className="detail-day-date">{dateLabel}</span>
                                                        <span className="detail-day-hours">
                                                            {totalDayHours > 0 ? formatHours(totalDayHours) : '—'}
                                                        </span>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        className="btn btn-secondary btn-sm"
                                                        onClick={() => setManageDate(group.dateKey)}
                                                        aria-label={`Edit attendance for ${dateLabel}`}
                                                    >
                                                        <IconEdit width={14} height={14} /> Edit
                                                    </button>
                                                </div>
                                                <div className="detail-day-times">
                                                    <div className="detail-time-cell">
                                                        <span className="k">AM in</span>
                                                        {morning?.time_in
                                                            ? <span className={`time-pill ${morningDone ? 't-ok' : 't-in'}`}>{formatManilaTime(morning.time_in)}</span>
                                                            : <span className="t-muted">—</span>}
                                                    </div>
                                                    <div className="detail-time-cell">
                                                        <span className="k">AM out</span>
                                                        {renderOut(morning, isStaleMorning)}
                                                    </div>
                                                    <div className="detail-time-cell">
                                                        <span className="k">PM in</span>
                                                        {afternoon?.time_in
                                                            ? <span className={`time-pill ${afternoonDone ? 't-ok' : 't-in'}`}>{formatManilaTime(afternoon.time_in)}</span>
                                                            : <span className="t-muted">—</span>}
                                                    </div>
                                                    <div className="detail-time-cell">
                                                        <span className="k">PM out</span>
                                                        {renderOut(afternoon, isStaleAfternoon)}
                                                    </div>
                                                </div>
                                            </article>
                                        )
                                    })}
                                </div>

                                {totalPages > 1 && (
                                    <div className="pager">
                                        <span>Showing {(currentPage - 1) * ITEMS_PER_PAGE + 1}–{Math.min(currentPage * ITEMS_PER_PAGE, dayGroups.length)} of {dayGroups.length} days</span>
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
                        )}
                    </section>

                    {/* Pass preview */}
                    <aside className="card card-pad detail-qr-card fade-up d1" aria-label="Intern pass">
                        <div className="detail-qr-head">
                            <span className="detail-qr-label">Intern pass</span>
                            <span className="detail-qr-id mono" title={intern.uuid}>{String(intern.uuid || '').slice(0, 8)}</span>
                        </div>
                        <div className="detail-qr-box">
                            <QRCode value={intern.uuid || ''} size={176} level="H" bgColor="#ffffff" fgColor="#221018" />
                        </div>
                        <p className="detail-qr-name">{intern.full_name}</p>
                        <p className="detail-qr-meta">@{intern.username}</p>
                        <button
                            type="button"
                            className="btn btn-secondary btn-block detail-qr-btn"
                            onClick={() => router.push('/admin/ids')}
                        >
                            Open ID Cards
                        </button>
                    </aside>
                </div>
            </div>

            {manageDate && (
                <ManageAttendanceModal
                    intern={{ id: intern.id, full_name: intern.full_name }}
                    initialDate={manageDate}
                    onClose={() => setManageDate(null)}
                    onRefresh={fetchData}
                />
            )}
        </AdminShell>
    )
}
