'use client'
import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Swal from 'sweetalert2'
import { supabase } from '@/lib/supabase-browser'
import { calculateTotalOjtHours, formatHours } from '@/utils/time'
import { confirmDeleteAlert, swalTheme } from '@/utils/swal-configs'
import ManageAttendanceModal from '@/components/ManageAttendanceModal'
import UndoToast from '@/components/UndoToast'
import { toast } from '@/components/Toast'
import AdminShell from '@/components/AdminShell'
import {
    IconUsers, IconCheck, IconClock, IconSearch, IconRefresh,
    IconHistory, IconTrash, IconX, IconChevronLeft, IconChevronRight,
} from '@/components/Icons'

export default function AdminInterns() {
    const router = useRouter()
    const [interns, setInterns] = useState([])
    const [loading, setLoading] = useState(true)
    const [pendingDelete, setPendingDelete] = useState(null)
    const pendingDeleteRef = useRef(null)
    const [searchQuery, setSearchQuery] = useState('')
    const [currentPage, setCurrentPage] = useState(1)
    const ITEMS_PER_PAGE = 10

    const [managingAttendanceIntern, setManagingAttendanceIntern] = useState(null)
    const openedFromQueryRef = useRef(false)

    // Auth check
    useEffect(() => {
        const session = localStorage.getItem('admin_session')
        if (!session) router.replace('/admin/login')
    }, [router])

    const fetchInterns = useCallback(async () => {
        if (!supabase) return
        setLoading(true)
        try {
            // 1. Get all interns
            const { data: internData } = await supabase
                .from('interns')
                .select('*')
                .order('full_name')

            // 2. Deep fetch all attendance (bypass 1000 limit)
            let allLogs = []
            let page = 0
            const pageSize = 1000
            let hasMore = true

            while (hasMore) {
                const { data, error } = await supabase
                    .from('attendance')
                    .select('intern_id, time_in, time_out')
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

            const internList = (internData || []).map(intern => {
                const logs = allLogs.filter(a => a.intern_id === intern.id)
                const totalHours = calculateTotalOjtHours(logs)
                const requiredHours = intern.required_hours || 600
                return {
                    ...intern,
                    totalHours,
                    requiredHours,
                    progressPercent: Math.min((totalHours / requiredHours) * 100, 100),
                    sessionsCount: logs.length,
                }
            })

            setInterns(internList)
        } catch (err) {
            console.error('Failed to load interns:', err)
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => { fetchInterns() }, [fetchInterns])

    // Global search lands here with ?intern=<id>; open that intern's logs once.
    useEffect(() => {
        if (loading || openedFromQueryRef.current) return
        const params = new URLSearchParams(window.location.search)
        const targetId = params.get('intern')
        if (!targetId) return
        openedFromQueryRef.current = true
        const target = interns.find(i => String(i.id) === targetId)
        params.delete('intern')
        const qs = params.toString()
        window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : ''))
        if (target) setManagingAttendanceIntern(target)
    }, [interns, loading])

    // Global search used while already on this page: open logs without a reload.
    useEffect(() => {
        const onOpenIntern = (event) => {
            const detail = event.detail
            if (!detail?.id) return
            const full = interns.find(i => i.id === detail.id)
            setManagingAttendanceIntern(full || detail)
        }
        window.addEventListener('ojt-open-intern', onOpenIntern)
        return () => window.removeEventListener('ojt-open-intern', onOpenIntern)
    }, [interns])

    const restoreIntern = useCallback((intern) => {
        setInterns((prev) => {
            if (prev.some((i) => i.id === intern.id)) return prev
            return [...prev, intern].sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''))
        })
    }, [])

    const commitInternDelete = useCallback(async (intern) => {
        if (!supabase) throw new Error('Database is not available.')
        const { error: logErr } = await supabase.from('attendance').delete().eq('intern_id', intern.id)
        if (logErr) throw logErr
        const { error: internErr } = await supabase.from('interns').delete().eq('id', intern.id)
        if (internErr) throw internErr
    }, [])

    const handleDelete = async (intern) => {
        if (!supabase) return
        const result = await Swal.fire(confirmDeleteAlert(intern.full_name))
        if (!result.isConfirmed) return

        // If an earlier delete is still counting down, finish it now.
        if (pendingDeleteRef.current) {
            const previous = pendingDeleteRef.current
            pendingDeleteRef.current = null
            try {
                await commitInternDelete(previous.intern)
            } catch (err) {
                console.error('Delete failed:', err)
                restoreIntern(previous.intern)
                Swal.fire({ ...swalTheme, title: 'Delete failed', text: err?.message || 'Could not delete this intern.', icon: 'error' })
            }
        }

        const pending = { key: `${intern.id}-${Date.now()}`, intern }
        pendingDeleteRef.current = pending
        setPendingDelete(pending)
        setInterns(prev => prev.filter(i => i.id !== intern.id))
    }

    const undoDelete = () => {
        const pending = pendingDeleteRef.current
        pendingDeleteRef.current = null
        setPendingDelete(null)
        if (!pending) return
        restoreIntern(pending.intern)
        toast.info('Delete cancelled', `${pending.intern.full_name} was not deleted.`)
    }

    const finishDelete = async () => {
        const pending = pendingDeleteRef.current
        pendingDeleteRef.current = null
        setPendingDelete(null)
        if (!pending) return
        try {
            await commitInternDelete(pending.intern)
            toast.success('Intern deleted', `${pending.intern.full_name} and their logs were removed.`)
        } catch (err) {
            console.error('Delete failed:', err)
            restoreIntern(pending.intern)
            Swal.fire({ ...swalTheme, title: 'Delete failed', text: err?.message || 'Could not delete this intern.', icon: 'error' })
        }
    }

    const filtered = useMemo(() =>
        interns.filter(i => i.full_name?.toLowerCase().includes(searchQuery.toLowerCase()))
    , [interns, searchQuery])

    useEffect(() => { setCurrentPage(1) }, [searchQuery])

    const totalPages = Math.ceil(filtered.length / ITEMS_PER_PAGE)
    const paginatedInterns = useMemo(() => {
        const startIndex = (currentPage - 1) * ITEMS_PER_PAGE
        return filtered.slice(startIndex, startIndex + ITEMS_PER_PAGE)
    }, [filtered, currentPage])

    const totalHoursAll = interns.reduce((sum, i) => sum + i.totalHours, 0)
    const completedCount = interns.filter(i => i.progressPercent >= 100).length

    return (
        <AdminShell
            active="interns"
            title="Interns"
            subtitle="Track required hours, logs and progress"
            actions={
                <button className="icon-btn" onClick={fetchInterns} aria-label="Refresh interns" title="Refresh">
                    <IconRefresh />
                </button>
            }
        >
            <div className="stack gap-3">
                {/* Summary */}
                <section className="intern-stats fade-up" aria-label="Intern summary">
                    <div className="intern-stat">
                        <span className="intern-stat-label"><IconUsers width={15} height={15} /> Total interns</span>
                        <span className="intern-stat-value">{interns.length}</span>
                    </div>
                    <div className="intern-stat">
                        <span className="intern-stat-label"><IconCheck width={15} height={15} /> Completed OJT</span>
                        <span className="intern-stat-value">
                            {completedCount}
                            {interns.length > 0 && (
                                <span className="intern-stat-sub">of {interns.length} · {Math.round((completedCount / interns.length) * 100)}%</span>
                            )}
                        </span>
                    </div>
                    <div className="intern-stat">
                        <span className="intern-stat-label"><IconClock width={15} height={15} /> Hours logged</span>
                        <span className="intern-stat-value">{formatHours(totalHoursAll)}</span>
                    </div>
                </section>

                {/* Search */}
                <section className="fade-up d2">
                    <div className="input-wrap">
                        <span className="input-ico"><IconSearch /></span>
                        <input
                            className="input"
                            type="text"
                            placeholder="Search intern by name…"
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            aria-label="Search interns"
                        />
                    </div>
                </section>

                {/* List */}
                {loading ? (
                    <div className="stack gap-2">
                        {[...Array(4)].map((_, i) => (
                            <div key={i} className="skeleton" style={{ height: 68, borderRadius: 16 }} />
                        ))}
                    </div>
                ) : filtered.length === 0 ? (
                    <div className="card empty">
                        <div className="empty-ico"><IconSearch width={24} height={24} /></div>
                        No interns found{searchQuery ? ` for “${searchQuery}”` : ''}.
                    </div>
                ) : (
                    <>
                        <div className="card intern-list fade-up d2">
                            {paginatedInterns.map((intern) => {
                                const initials = (intern.full_name || '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
                                const pct = Math.max(0, Math.min(100, intern.progressPercent))
                                return (
                                    <article key={intern.id} className="intern-row">
                                        <span className="intern-avatar" aria-hidden="true">{initials}</span>

                                        <div className="intern-main">
                                            <div className="intern-name-line">
                                                <h3 className="intern-name">{intern.full_name}</h3>
                                                {intern.progressPercent >= 100 && (
                                                    <span className="intern-done"><IconCheck width={11} height={11} /> Complete</span>
                                                )}
                                            </div>
                                            <p className="intern-meta">@{intern.username} · {intern.sessionsCount} session{intern.sessionsCount === 1 ? '' : 's'}</p>
                                        </div>

                                        <div className="intern-progress">
                                            <div className="intern-progress-top">
                                                <span className="intern-hours"><strong>{formatHours(intern.totalHours)}</strong> / {intern.requiredHours}h</span>
                                                <span className="intern-pct">{pct.toFixed(0)}%</span>
                                            </div>
                                            <div className="progress"><span style={{ width: `${pct}%` }} /></div>
                                        </div>

                                        <div className="intern-actions">
                                            <button
                                                type="button"
                                                className="btn btn-secondary btn-sm intern-act"
                                                onClick={() => setManagingAttendanceIntern(intern)}
                                                aria-label={`View logs for ${intern.full_name}`}
                                                title="Logs"
                                            >
                                                <IconHistory width={15} height={15} /><span>Logs</span>
                                            </button>
                                            <button
                                                type="button"
                                                className="btn btn-danger btn-sm intern-act"
                                                onClick={() => handleDelete(intern)}
                                                aria-label={`Delete ${intern.full_name}`}
                                                title="Delete"
                                            >
                                                <IconTrash width={15} height={15} /><span>Delete</span>
                                            </button>
                                        </div>
                                    </article>
                                )
                            })}
                        </div>

                        {totalPages > 0 && (
                            <div className="card" style={{ overflow: 'hidden' }}>
                                <div className="pager" style={{ borderTop: 'none' }}>
                                    <span>
                                        Showing <span className="strong">{((currentPage - 1) * ITEMS_PER_PAGE) + 1}</span>–<span className="strong">{Math.min(currentPage * ITEMS_PER_PAGE, filtered.length)}</span> of <span className="strong">{filtered.length}</span> interns
                                    </span>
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
                            </div>
                        )}
                    </>
                )}
            </div>

            <ManageAttendanceModal
                intern={managingAttendanceIntern}
                onClose={() => setManagingAttendanceIntern(null)}
                onRefresh={() => fetchInterns()}
            />

            <UndoToast
                toastKey={pendingDelete?.key}
                title={pendingDelete ? `Deleting ${pendingDelete.intern.full_name}` : ''}
                message="Intern and attendance logs. Tap Undo to keep them."
                onUndo={undoDelete}
                onExpire={finishDelete}
            />
        </AdminShell>
    )
}
