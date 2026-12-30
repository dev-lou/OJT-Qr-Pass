'use client'
import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useRouter } from 'next/navigation'
import AdminShell from '@/components/AdminShell'
import ConfirmDialog from '@/components/ConfirmDialog'
import UndoToast from '@/components/UndoToast'
import { toast } from '@/components/Toast'
import {
    getQueuedScans, removeQueuedScans, markQueuedScanFailed, migrateLegacyQueue, announceQueue, subscribeQueue,
} from '@/utils/scanQueue'
import {
    IconUpload, IconWifiOff, IconRefresh, IconCheck, IconTrash, IconChevronRight,
} from '@/components/Icons'

function formatQueuedAt(iso) {
    try {
        return new Date(iso).toLocaleString('en-PH', {
            timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
        })
    } catch {
        return ''
    }
}

export default function AdminQueue() {
    const router = useRouter()
    const [isAdmin, setIsAdmin] = useState(false)
    const [queue, setQueue] = useState([])
    const [loading, setLoading] = useState(true)
    const [isOnline, setIsOnline] = useState(true)
    const [syncing, setSyncing] = useState(false)
    const [result, setResult] = useState(null)
    const [pendingRemove, setPendingRemove] = useState(null)
    const [pendingUndo, setPendingUndo] = useState(null)
    const pendingUndoRef = useRef(null)

    // Hide a scan from the list during its undo countdown.
    const visibleQueue = useMemo(
        () => queue.filter((q) => q.id !== pendingUndo?.entry?.id),
        [queue, pendingUndo]
    )

    useEffect(() => {
        const adminLoggedIn = sessionStorage.getItem('admin_logged_in') === 'true'
        if (!adminLoggedIn) {
            router.replace('/admin/login')
            return
        }
        setIsAdmin(true)
    }, [router])

    const refreshQueue = useCallback(async () => {
        try {
            await migrateLegacyQueue()
            const items = await getQueuedScans()
            setQueue(items)
            announceQueue(items.length)
        } catch {
            setQueue([])
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true)
        refreshQueue()
        const onOnline = () => { setIsOnline(true); refreshQueue() }
        const onOffline = () => setIsOnline(false)
        window.addEventListener('online', onOnline)
        window.addEventListener('offline', onOffline)
        // Another tab added or synced scans: reload the list without re-broadcasting.
        const unsubscribe = subscribeQueue((_count, source) => {
            if (source !== 'remote') return
            getQueuedScans().then((items) => setQueue(items)).catch(() => {})
        })
        return () => {
            window.removeEventListener('online', onOnline)
            window.removeEventListener('offline', onOffline)
            unsubscribe()
        }
    }, [refreshQueue])

    const syncNow = useCallback(async () => {
        if (!isOnline || syncing) return
        const entries = await getQueuedScans()
        if (entries.length === 0) { setQueue([]); return }

        setSyncing(true)
        setResult(null)
        try {
            const response = await fetch('/api/scan', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    entries: entries.map((e) => ({
                        uuid: e.uuid,
                        mode: e.mode,
                        sessionType: e.sessionType,
                        overtime: e.overtime,
                        explicitTime: e.explicitTime,
                        queued_at: e.queued_at,
                    })),
                }),
            })
            if (!response.ok) throw new Error(`Server error (${response.status})`)

            const body = await response.json()
            const results = Array.isArray(body?.results) ? body.results : []
            const byIdx = new Map(results.map((r) => [Number(r.idx), r]))

            const removeIds = []
            const retry = []
            let synced = 0
            let skipped = 0

            entries.forEach((entry, i) => {
                const r = byIdx.get(i)
                if (!r) {
                    retry.push({ entry, message: 'No answer from the server.' })
                } else if (r.status === 'ok') {
                    synced++
                    removeIds.push(entry.id)
                } else if (r.status === 'error') {
                    retry.push({ entry, message: r.message || 'The server could not save this scan.' })
                } else {
                    // duplicate, already checked out, invalid time, not checked in, missing
                    skipped++
                    removeIds.push(entry.id)
                }
            })

            if (removeIds.length) await removeQueuedScans(removeIds)
            for (const { entry, message } of retry) {
                await markQueuedScanFailed(entry, message)
            }

            const next = await getQueuedScans()
            setQueue(next)
            announceQueue(next.length)
            setResult({ synced, skipped, failed: next.length })

            if (next.length === 0) {
                if (skipped > 0) {
                    toast.success('Sync complete', `${synced} synced, ${skipped} skipped (already recorded or not valid).`)
                } else {
                    toast.success('Sync complete', `${synced} scan${synced === 1 ? '' : 's'} added to the record.`)
                }
            } else if (synced > 0 || skipped > 0) {
                toast.info('Partly synced', `${synced} synced, ${next.length} still on this device.`)
            } else {
                toast.error('Sync failed', 'The server did not accept the scans. They stay safe on this device.')
            }
        } catch (err) {
            console.error('Queue sync failed:', err)
            setResult({ synced: 0, skipped: 0, failed: entries.length, error: true })
            toast.error('Sync failed', 'Could not reach the server. The scans stay safe on this device.')
        } finally {
            setSyncing(false)
        }
    }, [isOnline, syncing])

    const startRemove = useCallback((entry) => {
        if (!entry?.id) return
        // Finish a previous pending removal first.
        if (pendingUndoRef.current) {
            const previous = pendingUndoRef.current
            pendingUndoRef.current = null
            removeQueuedScans([previous.entry.id]).catch(() => {})
        }
        const pending = { key: `${entry.id}-${Date.now()}`, entry }
        pendingUndoRef.current = pending
        setPendingUndo(pending)
    }, [])

    const undoRemove = useCallback(() => {
        const pending = pendingUndoRef.current
        pendingUndoRef.current = null
        setPendingUndo(null)
        if (!pending) return
        toast.info('Remove cancelled', 'The saved scan is still in the queue.')
    }, [])

    const finishRemove = useCallback(async () => {
        const pending = pendingUndoRef.current
        pendingUndoRef.current = null
        setPendingUndo(null)
        if (!pending) return
        try {
            await removeQueuedScans([pending.entry.id])
            const next = await getQueuedScans()
            setQueue(next)
            announceQueue(next.length)
            toast.success('Scan removed', 'The saved scan was removed from this device.')
        } catch (err) {
            console.error('Remove failed:', err)
            toast.error('Remove failed', 'The saved scan is still on this device.')
        }
    }, [])

    useEffect(() => {
        if (loading) return
        announceQueue(visibleQueue.length)
    }, [visibleQueue.length, loading])

    if (!isAdmin) return null

    const total = visibleQueue.length

    return (
        <AdminShell
            active="queue"
            title="Offline queue"
            subtitle="Scans saved on this device, waiting to reach the server"
            maxWidth={680}
        >
            <div className="stack gap-2">
                {/* Status card */}
                <section className="card queue-summary fade-up">
                    <div className="queue-summary-head">
                        <span className={`queue-summary-ico ${!isOnline ? 'is-offline' : total > 0 ? 'is-pending' : 'is-done'}`}>
                            {!isOnline ? <IconWifiOff width={20} height={20} /> : total > 0 ? <IconUpload width={20} height={20} /> : <IconCheck width={20} height={20} />}
                        </span>
                        <div className="queue-summary-copy">
                            <p className="queue-summary-title">
                                {loading ? 'Checking this device…' : total > 0
                                    ? `${total} scan${total === 1 ? '' : 's'} waiting to sync`
                                    : 'Everything is synced'}
                            </p>
                            <p className="queue-summary-sub">
                                {!isOnline
                                    ? 'You are offline. New scans save here until you reconnect.'
                                    : total > 0
                                        ? 'Saved in this browser with IndexedDB. Tap Sync now to send them to the database.'
                                        : 'Scans that fail to save online land here automatically.'}
                            </p>
                        </div>
                    </div>

                    {total > 0 && (
                        <div className="queue-summary-actions">
                            <button
                                type="button"
                                className="btn btn-primary btn-lg btn-block"
                                onClick={syncNow}
                                disabled={!isOnline || syncing}
                            >
                                {syncing ? <><span className="spinner" /> Syncing…</> : <><IconRefresh width={17} height={17} /> Sync now</>}
                            </button>
                            {!isOnline && <p className="queue-offline-note">Reconnect to the internet, then tap Sync now.</p>}
                        </div>
                    )}

                    {result && (
                        <p className={`queue-result ${result.failed > 0 ? 'is-warn' : ''}`} role="status">
                            {result.error
                                ? 'No connection to the server. Nothing was removed.'
                                : `${result.synced} synced${result.skipped ? ` · ${result.skipped} skipped` : ''}${result.failed ? ` · ${result.failed} still waiting` : ''}`}
                        </p>
                    )}
                </section>

                {/* Queue list */}
                {!loading && total > 0 && (
                    <section className="card queue-list-card fade-up d1">
                        <div className="queue-list-head">
                            <span>Saved scans</span>
                            <span className="queue-list-count">{total}</span>
                        </div>
                        <ul className="queue-list">
                            {visibleQueue.map((item) => (
                                <li key={item.id} className="queue-row">
                                    <span className={`queue-row-dot ${item.mode === 'time-in' ? 'is-in' : 'is-out'}`} aria-hidden="true" />
                                    <div className="queue-row-main">
                                        <p className="queue-row-title">
                                            {item.sessionType === 'afternoon' ? 'Afternoon' : 'Morning'} {item.mode === 'time-in' ? 'check-in' : 'check-out'}
                                            {item.overtime ? ' · Overtime' : ''}
                                            {item.explicitTime ? ' · Manual time' : ''}
                                        </p>
                                        <p className="queue-row-sub">
                                            {formatQueuedAt(item.queued_at)}
                                            {item.tries > 0 ? ` · ${item.tries} failed attempt${item.tries === 1 ? '' : 's'}` : ''}
                                            <span className="queue-row-id"> · #{String(item.uuid).slice(0, 6).toUpperCase()}</span>
                                        </p>
                                        {item.lastError && <p className="queue-row-error">{item.lastError}</p>}
                                    </div>
                                    <button
                                        type="button"
                                        className="queue-row-remove"
                                        onClick={() => setPendingRemove(item)}
                                        disabled={syncing}
                                        aria-label="Remove this saved scan"
                                        title="Remove from device"
                                    >
                                        <IconTrash width={15} height={15} />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}

                {/* Empty state */}
                {!loading && total === 0 && (
                    <section className="card queue-empty fade-up d1">
                        <div className="queue-empty-ico"><IconCheck width={26} height={26} /></div>
                        <h2 className="title-lg" style={{ fontSize: '1.25rem' }}>No offline scans</h2>
                        <p className="sub" style={{ maxWidth: 330 }}>
                            If a scan fails to reach the server or the internet drops, it is saved here automatically until you sync it.
                        </p>
                        <button type="button" className="btn btn-secondary queue-empty-go" onClick={() => router.push('/admin/scanner')}>
                            Go to scanner <IconChevronRight width={15} height={15} />
                        </button>
                    </section>
                )}
            </div>

            <ConfirmDialog
                open={!!pendingRemove}
                onOpenChange={(open) => { if (!open) setPendingRemove(null) }}
                title="Remove saved scan?"
                description={pendingRemove
                    ? `${pendingRemove.sessionType === 'afternoon' ? 'Afternoon' : 'Morning'} ${pendingRemove.mode === 'time-in' ? 'check-in' : 'check-out'} from ${formatQueuedAt(pendingRemove.queued_at)} will be removed from this device without syncing to the database.`
                    : ''}
                confirmLabel="Remove scan"
                cancelLabel="Keep"
                tone="danger"
                onConfirm={() => { const entry = pendingRemove; setPendingRemove(null); startRemove(entry) }}
            />

            <UndoToast
                toastKey={pendingUndo?.key}
                title={pendingUndo ? `Removing ${pendingUndo.entry.sessionType === 'afternoon' ? 'afternoon' : 'morning'} ${pendingUndo.entry.mode === 'time-in' ? 'check-in' : 'check-out'}` : ''}
                message="Saved scan on this device. Tap Undo to keep it."
                onUndo={undoRemove}
                onExpire={finishRemove}
            />
        </AdminShell>
    )
}
