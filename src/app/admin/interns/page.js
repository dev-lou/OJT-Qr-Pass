'use client'
import { useState, useEffect, useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import Swal from 'sweetalert2'
import { supabase } from '@/lib/supabase-browser'
import { calculateTotalOjtHours, formatHours } from '@/utils/time'
import { confirmDeleteAlert, confirmUpdateAlert, swalTheme } from '@/utils/swal-configs'
import ManageAttendanceModal from '@/components/ManageAttendanceModal'
import Modal from '@/components/Modal'
import AdminShell from '@/components/AdminShell'
import {
    IconUsers, IconCheck, IconClock, IconSearch, IconRefresh,
    IconHistory, IconEdit, IconTrash, IconX, IconChevronLeft, IconChevronRight,
} from '@/components/Icons'

export default function AdminInterns() {
    const router = useRouter()
    const [interns, setInterns] = useState([])
    const [loading, setLoading] = useState(true)
    const [editingIntern, setEditingIntern] = useState(null)
    const [editHours, setEditHours] = useState('')
    const [saving, setSaving] = useState(false)
    const [deletingId, setDeletingId] = useState(null)
    const [searchQuery, setSearchQuery] = useState('')
    const [currentPage, setCurrentPage] = useState(1)
    const ITEMS_PER_PAGE = 10

    const [managingAttendanceIntern, setManagingAttendanceIntern] = useState(null)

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

    const handleEditSave = async () => {
        if (!editingIntern || !supabase) return
        const hrs = parseInt(editHours)
        if (isNaN(hrs) || hrs < 1) return

        const result = await Swal.fire(confirmUpdateAlert(editingIntern.full_name, 'required hours'))
        if (!result.isConfirmed) return
        setSaving(true)
        try {
            await supabase.from('interns').update({ required_hours: hrs }).eq('id', editingIntern.id)
            setInterns(prev => prev.map(i => i.id === editingIntern.id ? { ...i, requiredHours: hrs, progressPercent: Math.min((i.totalHours / hrs) * 100, 100) } : i))
            setEditingIntern(null)
        } catch (err) {
            console.error('Save failed:', err)
            Swal.fire({ ...swalTheme, title: 'Save failed', text: err?.message || 'Could not update required hours.', icon: 'error' })
        } finally {
            setSaving(false)
        }
    }

    const handleDelete = async (intern) => {
        if (!supabase) return
        const result = await Swal.fire(confirmDeleteAlert(intern.full_name))
        if (!result.isConfirmed) return

        setDeletingId(intern.id)
        try {
            await supabase.from('attendance').delete().eq('intern_id', intern.id)
            await supabase.from('interns').delete().eq('id', intern.id)
            setInterns(prev => prev.filter(i => i.id !== intern.id))
        } catch (err) {
            console.error('Delete failed:', err)
            Swal.fire({ ...swalTheme, title: 'Delete failed', text: err?.message || 'Could not delete this intern.', icon: 'error' })
        } finally {
            setDeletingId(null)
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
                <section className="stats-grid three">
                    {[
                        { label: 'Total interns', value: interns.length, Ico: IconUsers, cls: 'ico-accent' },
                        { label: 'Completed OJT', value: completedCount, Ico: IconCheck, cls: 'ico-success' },
                        { label: 'Hours logged', value: formatHours(totalHoursAll), Ico: IconClock, cls: 'ico-info' },
                    ].map(({ label, value, Ico, cls }, i) => (
                        <div key={label} className={`stat fade-up d${i + 1}`}>
                            <div className="stat-top">
                                <span className="stat-label">{label}</span>
                                <span className={`stat-ico ${cls}`}><Ico width={18} height={18} /></span>
                            </div>
                            <span className="stat-value" style={{ fontSize: '1.6rem' }}>{value}</span>
                        </div>
                    ))}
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
                            <div key={i} className="skeleton" style={{ height: 128, borderRadius: 24 }} />
                        ))}
                    </div>
                ) : filtered.length === 0 ? (
                    <div className="card empty">
                        <div className="empty-ico"><IconSearch width={24} height={24} /></div>
                        No interns found{searchQuery ? ` for “${searchQuery}”` : ''}.
                    </div>
                ) : (
                    <>
                        <div className="stack gap-2">
                            {paginatedInterns.map((intern, idx) => {
                                const initials = (intern.full_name || '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
                                return (
                                    <article key={intern.id} className={`card card-pad fade-up d${Math.min(idx + 1, 5)}`}>
                                        <div className="row-between wrap" style={{ alignItems: 'flex-start', gap: 16 }}>
                                            <div className="grow" style={{ minWidth: 220 }}>
                                                <div className="row gap-1 mb-1" style={{ flexWrap: 'wrap' }}>
                                                    <div style={{
                                                        width: 40, height: 40, borderRadius: 13, flexShrink: 0,
                                                        display: 'grid', placeItems: 'center', color: '#fff',
                                                        fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '0.85rem',
                                                        background: 'linear-gradient(150deg, #84203A, #4A0F1C)',
                                                        boxShadow: '0 8px 16px -10px rgba(92,18,34,0.6)',
                                                    }}>{initials}</div>
                                                    <div style={{ minWidth: 0 }}>
                                                        <div className="row gap-1" style={{ flexWrap: 'wrap' }}>
                                                            <h3 className="strong" style={{ fontSize: '0.975rem' }}>{intern.full_name}</h3>
                                                            {intern.progressPercent >= 100 && <span className="badge badge-success"><IconCheck width={11} height={11} /> Complete</span>}
                                                        </div>
                                                        <p className="sub" style={{ fontSize: '0.76rem' }}>@{intern.username} · {intern.sessionsCount} sessions</p>
                                                    </div>
                                                </div>

                                                <div className="row gap-1 mt-2 mb-1">
                                                    <div className="progress grow" style={{ maxWidth: 340 }}>
                                                        <span style={{ width: `${intern.progressPercent}%` }} />
                                                    </div>
                                                    <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>{intern.progressPercent.toFixed(0)}%</span>
                                                </div>
                                                <p className="sub" style={{ fontSize: '0.76rem' }}>
                                                    <span className="strong">{formatHours(intern.totalHours)}</span> of {intern.requiredHours}h required
                                                </p>
                                            </div>

                                            <div className="row wrap gap-1" style={{ flexShrink: 0 }}>
                                                <button className="btn btn-secondary btn-sm" onClick={() => setManagingAttendanceIntern(intern)}>
                                                    <IconHistory width={14} height={14} /> Logs
                                                </button>
                                                <button className="btn btn-secondary btn-sm" onClick={() => { setEditingIntern(intern); setEditHours(String(intern.requiredHours)) }}>
                                                    <IconEdit width={14} height={14} /> Edit
                                                </button>
                                                <button className="btn btn-danger btn-sm" onClick={() => handleDelete(intern)} disabled={deletingId === intern.id}>
                                                    {deletingId === intern.id ? <span className="spinner" style={{ width: 13, height: 13 }} /> : <IconTrash width={14} height={14} />} Delete
                                                </button>
                                            </div>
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

            {/* Edit required hours modal */}
            <Modal
                open={!!editingIntern}
                onOpenChange={(open) => { if (!open) setEditingIntern(null) }}
                eyebrow="Intern"
                title="Edit required hours"
                ariaLabel="Edit required hours"
            >
                        <div className="modal-body">
                            <p className="sub">{editingIntern?.full_name}</p>
                            <div className="field">
                                <label className="label" htmlFor="edit-hours">Required hours</label>
                                <input
                                    id="edit-hours"
                                    className="input"
                                    type="number"
                                    min="1"
                                    value={editHours}
                                    onChange={e => setEditHours(e.target.value)}
                                />
                            </div>
                            <div className="modal-foot">
                                <button className="btn btn-secondary grow" onClick={() => setEditingIntern(null)}>Cancel</button>
                                <button className="btn btn-primary grow" onClick={handleEditSave} disabled={saving}>
                                    {saving ? <><span className="spinner" /> Saving…</> : 'Save changes'}
                                </button>
                            </div>
                        </div>
            </Modal>

            <ManageAttendanceModal
                intern={managingAttendanceIntern}
                onClose={() => setManagingAttendanceIntern(null)}
                onRefresh={() => fetchInterns()}
            />
        </AdminShell>
    )
}
