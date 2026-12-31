'use client'
import { useState, useEffect, useRef } from 'react'
import Swal from 'sweetalert2'
import { supabase } from '@/lib/supabase-browser'
import { confirmDeleteAlert, confirmUpdateAlert, swalTheme } from '@/utils/swal-configs'
import { IconCalendar, IconClock } from './Icons'
import Modal from './Modal'
import CustomDatePicker from './CustomDatePicker'
import TimePicker from './TimePicker'
import { toast } from './Toast'
import UndoToast from './UndoToast'

export default function ManageAttendanceModal({ intern, initialDate, onClose, onRefresh }) {
    const [selectedDate, setSelectedDate] = useState('')
    const [loading, setLoading] = useState(true)

    // Morning session state
    const [morningRecord, setMorningRecord] = useState(null)
    const [morningIn, setMorningIn] = useState('')
    const [morningOut, setMorningOut] = useState('')

    // Afternoon session state
    const [afternoonRecord, setAfternoonRecord] = useState(null)
    const [afternoonIn, setAfternoonIn] = useState('')
    const [afternoonOut, setAfternoonOut] = useState('')

    // Pending delete (6s undo window before the row is removed from the database)
    const [pendingUndo, setPendingUndo] = useState(null)
    const pendingRef = useRef(null)
    const onRefreshRef = useRef(onRefresh)
    onRefreshRef.current = onRefresh

    // Closing the modal while a delete is counting down finishes that delete.
    useEffect(() => {
        return () => {
            const p = pendingRef.current
            pendingRef.current = null
            if (!p?.record?.id) return
            supabase.from('attendance').delete().eq('id', p.record.id).then(({ error }) => {
                if (!error) onRefreshRef.current?.()
            }).catch(() => {})
        }
    }, [])

    // Initialize with the chosen date, or today in Manila time
    useEffect(() => {
        if (!intern) return
        const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
        setSelectedDate(initialDate || today)
    }, [intern, initialDate])

    // Fetch records when the date changes
    useEffect(() => {
        if (!intern || !selectedDate) return
        fetchDateRecords()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [intern, selectedDate])

    const fetchDateRecords = async () => {
        setLoading(true)

        setMorningRecord(null); setMorningIn(''); setMorningOut('')
        setAfternoonRecord(null); setAfternoonIn(''); setAfternoonOut('')

        try {
            const startOfDate = `${selectedDate}T00:00:00+08:00`
            const endOfDate = `${selectedDate}T23:59:59.999+08:00`

            const { data } = await supabase
                .from('attendance')
                .select('*')
                .eq('intern_id', intern.id)
                .gte('time_in', startOfDate)
                .lte('time_in', endOfDate)
                .order('time_in', { ascending: true })

            if (data && data.length > 0) {
                for (const row of data) {
                    const localIn = new Date(row.time_in)
                    const hr = Number(localIn.toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' }))

                    if (hr < 12) {
                        setMorningRecord(row)
                        setMorningIn(localIn.toTimeString().slice(0, 5))
                        if (row.time_out) {
                            const localOut = new Date(row.time_out)
                            setMorningOut(localOut.toTimeString().slice(0, 5))
                        }
                    } else {
                        setAfternoonRecord(row)
                        setAfternoonIn(localIn.toTimeString().slice(0, 5))
                        if (row.time_out) {
                            const localOut = new Date(row.time_out)
                            setAfternoonOut(localOut.toTimeString().slice(0, 5))
                        }
                    }
                }
            }
        } catch (err) {
            console.error('Failed to load logs:', err)
        } finally {
            setLoading(false)
        }
    }

    const handleSaveSession = async (sessionType) => {
        const isMorning = sessionType === 'morning'
        const timeIn = isMorning ? morningIn : afternoonIn
        const timeOut = isMorning ? morningOut : afternoonOut
        const recordId = isMorning ? morningRecord?.id : afternoonRecord?.id

        if (!timeIn) {
            return Swal.fire({ ...swalTheme, title: 'Missing time in', text: 'You must provide a time in to save the session.', icon: 'error' })
        }

        const result = await Swal.fire(confirmUpdateAlert(isMorning ? 'Morning session' : 'Afternoon session', 'attendance'))
        if (!result.isConfirmed) return

        const inHour = parseInt(timeIn.split(':')[0], 10)
        if (isMorning && inHour >= 12) {
            return Swal.fire({ ...swalTheme, title: 'Invalid time', text: 'Morning session time in must be before 12:00 PM.', icon: 'error' })
        }
        if (!isMorning && inHour < 12) {
            return Swal.fire({ ...swalTheme, title: 'Invalid time', text: 'Afternoon session time in must be 12:00 PM or later.', icon: 'error' })
        }

        const inIso = new Date(`${selectedDate}T${timeIn}:00+08:00`).toISOString()
        const outIso = timeOut ? new Date(`${selectedDate}T${timeOut}:00+08:00`).toISOString() : null

        try {
            if (recordId) {
                const { error } = await supabase.from('attendance').update({ time_in: inIso, time_out: outIso }).eq('id', recordId)
                if (error) throw error
            } else {
                const { error } = await supabase.from('attendance').insert([{ intern_id: intern.id, time_in: inIso, time_out: outIso }])
                if (error) throw error
            }

            toast.success('Session saved', 'Attendance record updated.')
            fetchDateRecords()
            if (onRefresh) onRefresh()
        } catch (err) {
            Swal.fire({ ...swalTheme, title: 'Error saving', text: err.message, icon: 'error' })
        }
    }

    const deleteRecordNow = async (record) => {
        const { error } = await supabase.from('attendance').delete().eq('id', record.id)
        if (error) throw error
    }

    const applySessionState = (snapshot, on) => {
        if (snapshot.isMorning) {
            setMorningRecord(on ? snapshot.record : null)
            setMorningIn(on ? snapshot.inVal : '')
            setMorningOut(on ? snapshot.outVal : '')
        } else {
            setAfternoonRecord(on ? snapshot.record : null)
            setAfternoonIn(on ? snapshot.inVal : '')
            setAfternoonOut(on ? snapshot.outVal : '')
        }
    }

    const handleDeleteSession = async (sessionType) => {
        const isMorning = sessionType === 'morning'
        const record = isMorning ? morningRecord : afternoonRecord
        if (!record) return

        const result = await Swal.fire(confirmDeleteAlert(`${isMorning ? 'Morning' : 'Afternoon'} session`))
        if (!result.isConfirmed) return

        // Finish a previous pending delete first.
        if (pendingRef.current) {
            const previous = pendingRef.current
            pendingRef.current = null
            try { await deleteRecordNow(previous.record) }
            catch (err) { console.error('Delete failed:', err) }
        }

        const snapshot = {
            key: `${record.id}-${Date.now()}`,
            record,
            isMorning,
            inVal: isMorning ? morningIn : afternoonIn,
            outVal: isMorning ? morningOut : afternoonOut,
        }
        applySessionState(snapshot, false)
        pendingRef.current = snapshot
        setPendingUndo(snapshot)
    }

    const undoSessionDelete = () => {
        const pending = pendingRef.current
        pendingRef.current = null
        setPendingUndo(null)
        if (!pending) return
        applySessionState(pending, true)
        toast.info('Delete cancelled', 'The session was not deleted.')
    }

    const finishSessionDelete = async () => {
        const pending = pendingRef.current
        pendingRef.current = null
        setPendingUndo(null)
        if (!pending) return
        try {
            await deleteRecordNow(pending.record)
            toast.success('Session deleted', `${pending.isMorning ? 'Morning' : 'Afternoon'} session removed.`)
            fetchDateRecords()
            if (onRefresh) onRefresh()
        } catch (err) {
            console.error('Delete failed:', err)
            applySessionState(pending, true)
            Swal.fire({ ...swalTheme, title: 'Delete failed', text: err?.message || 'Could not delete this session.', icon: 'error' })
        }
    }

    if (!intern) return null

    const SessionBlock = ({ title, kind, inVal, setIn, outVal, setOut, record, onSave, onDelete }) => (
        <div className="card-flat" style={{ padding: 16, position: 'relative', overflow: 'hidden' }}>
            <div style={{ position: 'absolute', top: 0, left: 0, width: 4, height: '100%', background: kind === 'am' ? 'linear-gradient(to bottom, var(--success), var(--success-border))' : 'linear-gradient(to bottom, var(--warning), var(--warning-border))' }} />
            <div className="row-between" style={{ marginBottom: 12 }}>
                <div className="row gap-1">
                    <span className={`stat-ico ${kind === 'am' ? 'ico-success' : 'ico-warning'}`} style={{ width: 30, height: 30, borderRadius: 9 }}>
                        <IconClock width={15} height={15} />
                    </span>
                    <span className="strong" style={{ fontSize: '0.9rem' }}>{title}</span>
                </div>
                {record && <span className={`badge ${kind === 'am' ? 'badge-success' : 'badge-warning'}`}>Logged</span>}
            </div>

            <div className="grid-2 mb-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div className="field">
                    <label className="label" style={{ fontSize: '0.62rem' }}>Time in</label>
                    <TimePicker size="small" value={inVal} onChange={setIn} placeholder="--:--" align="left" />
                </div>
                <div className="field">
                    <label className="label" style={{ fontSize: '0.62rem' }}>Time out</label>
                    <TimePicker size="small" value={outVal} onChange={setOut} placeholder="--:--" align="right" />
                </div>
            </div>

            <div className="row gap-1">
                {record && (
                    <button type="button" className="btn btn-danger btn-sm" onClick={onDelete} style={{ flex: 1 }}>Delete</button>
                )}
                <button type="button" className="btn btn-primary btn-sm" onClick={onSave} style={{ flex: record ? 2 : 1 }}>
                    {record ? 'Update session' : 'Save session'}
                </button>
            </div>
        </div>
    )

    return (
        <>
        <Modal
            open
            onOpenChange={(open) => { if (!open) onClose?.() }}
            title="Attendance"
            subtitle={intern.full_name}
            centered
            ariaLabel={`Attendance logs for ${intern.full_name}`}
            maxWidth={500}
        >
                <div className="modal-body">
                    <div className="field">
                        <label className="label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                            <IconCalendar width={12} height={12} /> Target date
                        </label>
                        <CustomDatePicker
                            selectedDate={selectedDate}
                            onChange={setSelectedDate}
                            placeholder="Choose date…"
                            align="left"
                        />
                    </div>

                    {loading ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                            <div className="skeleton" style={{ height: 168, borderRadius: 20 }} />
                            <div className="skeleton" style={{ height: 168, borderRadius: 20 }} />
                        </div>
                    ) : (
                        <div className="stack gap-2">
                            <SessionBlock
                                title="Morning session (AM)"
                                kind="am"
                                inVal={morningIn} setIn={setMorningIn}
                                outVal={morningOut} setOut={setMorningOut}
                                record={morningRecord}
                                onSave={() => handleSaveSession('morning')}
                                onDelete={() => handleDeleteSession('morning')}
                            />
                            <SessionBlock
                                title="Afternoon session (PM)"
                                kind="pm"
                                inVal={afternoonIn} setIn={setAfternoonIn}
                                outVal={afternoonOut} setOut={setAfternoonOut}
                                record={afternoonRecord}
                                onSave={() => handleSaveSession('afternoon')}
                                onDelete={() => handleDeleteSession('afternoon')}
                            />
                        </div>
                    )}
                </div>
        </Modal>
        <UndoToast
            toastKey={pendingUndo?.key}
            title={pendingUndo ? `Deleting ${pendingUndo.isMorning ? 'morning' : 'afternoon'} session` : ''}
            message="Attendance record. Tap Undo to keep it."
            onUndo={undoSessionDelete}
            onExpire={finishSessionDelete}
        />
        </>
    )
}
