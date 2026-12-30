'use client'
import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Swal from 'sweetalert2'
import { Switch } from '@base-ui/react/switch'
import AdminShell from '@/components/AdminShell'
import Modal from '@/components/Modal'
import TimePicker from '@/components/TimePicker'
import { createScanDebouncer, UUID_RE } from '@/utils/debounce'
import { swalTheme } from '@/utils/swal-configs'
import { toast } from '@/components/Toast'
import {
    IconCamera, IconStop, IconScan, IconCheck, IconChevronRight,
} from '@/components/Icons'
import {
    getQueuedScans, addQueuedScan, migrateLegacyQueue, announceQueue, subscribeQueue,
} from '@/utils/scanQueue'

export default function AdminScanner() {
    const router = useRouter()
    const [isAdmin, setIsAdmin] = useState(false)
    const [mode, setMode] = useState('time-in') // 'time-in' | 'time-out'
    const [sessionType, setSessionType] = useState('morning') // 'morning' | 'afternoon'
    const [overtime, setOvertime] = useState(false)
    const [isManualTime, setIsManualTime] = useState(false)
    const [manualTime, setManualTime] = useState('')
    const [scanning, setScanning] = useState(false)
    const [scanCount, setScanCount] = useState(0)
    const [settingsOpen, setSettingsOpen] = useState(false)
    const [scanAlert, setScanAlert] = useState(null)
    const scanAlertResolveRef = useRef(null)
    const html5QrCodeRef = useRef(null)
    const processingRef = useRef(false)
    const debouncerRef = useRef(createScanDebouncer())

    // Offline queue
    const [isOnline, setIsOnline] = useState(true)
    const [offlineQueue, setOfflineQueue] = useState([])

    // Audio beep
    const audioCtxRef = useRef(null)
    const hasUserGestureRef = useRef(false)

    const ensureAudioReady = useCallback(async () => {
        try {
            if (!hasUserGestureRef.current) return null
            const ACClass = window.AudioContext || window.webkitAudioContext
            if (!ACClass) return null
            if (!audioCtxRef.current) audioCtxRef.current = new ACClass()
            const ctx = audioCtxRef.current
            if (ctx.state === 'suspended') await ctx.resume()
            return ctx
        } catch { return null }
    }, [])

    const playSuccessSound = useCallback(() => {
        try {
            const audio = new Audio('/success.mp3')
            audio.volume = 0.6
            audio.play().catch(e => console.error('Audio play failed:', e))
        } catch (e) {
            console.error('Audio error:', e)
        }
    }, [])

    const playErrorSound = useCallback(() => {
        try {
            const audio = new Audio('/error.mp3')
            audio.volume = 0.5
            audio.play().catch(e => console.error('Audio play failed:', e))
        } catch (e) {
            console.error('Audio error:', e)
        }
    }, [])

    // Auth guard
    useEffect(() => {
        const adminLoggedIn = sessionStorage.getItem('admin_logged_in') === 'true'
        if (!adminLoggedIn) {
            router.replace('/admin/login')
            return
        }
        setIsAdmin(true)
    }, [router])

    // Offline queue (IndexedDB)
    useEffect(() => {
        setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true)
        const refreshQueue = () => {
            migrateLegacyQueue()
                .then(() => getQueuedScans())
                .then((items) => { setOfflineQueue(items); announceQueue(items.length) })
                .catch(() => {})
        }
        refreshQueue()
        const handleOnline = () => { setIsOnline(true); refreshQueue() }
        const handleOffline = () => setIsOnline(false)
        window.addEventListener('online', handleOnline)
        window.addEventListener('offline', handleOffline)
        // Another tab added or synced scans: keep this tab's count and banner in step.
        const unsubscribe = subscribeQueue((_count, source) => {
            if (source !== 'remote') return
            getQueuedScans().then((items) => setOfflineQueue(items)).catch(() => {})
        })
        return () => {
            window.removeEventListener('online', handleOnline)
            window.removeEventListener('offline', handleOffline)
            unsubscribe()
        }
    }, [])

    // Save a scan to the local queue when the online save fails.
    const queueFailedScan = useCallback(async (payload) => {
        await addQueuedScan(payload)
        const items = await getQueuedScans()
        setOfflineQueue(items)
        announceQueue(items.length)
    }, [])

    // Errors wait for the admin: camera input is ignored until they tap Scan next.
    const askScanNext = useCallback((title, message) => {
        return new Promise((resolve) => {
            scanAlertResolveRef.current = resolve
            setScanAlert({ title, message })
        })
    }, [])

    const dismissScanAlert = useCallback(() => {
        setScanAlert(null)
        const resolve = scanAlertResolveRef.current
        scanAlertResolveRef.current = null
        if (resolve) resolve()
    }, [])

    // Audio unlock
    useEffect(() => {
        const unlockAudio = () => {
            hasUserGestureRef.current = true
            ensureAudioReady()
        }
        window.addEventListener('pointerdown', unlockAudio, { once: true })
        window.addEventListener('touchstart', unlockAudio, { once: true })
        return () => {
            window.removeEventListener('pointerdown', unlockAudio)
            window.removeEventListener('touchstart', unlockAudio)
            if (audioCtxRef.current?.close) audioCtxRef.current.close().catch(() => {})
        }
    }, [ensureAudioReady])

    // Scan handler — success shows a quick toast and locks briefly; errors wait
    // for the admin to tap "Scan next" so nothing is missed or double-scanned.
    const handleScan = useCallback(async (decodedText) => {
        if (processingRef.current) return
        processingRef.current = true

        const uuid = decodedText.trim()

        // Ignore the same code while it is still in front of the camera
        if (debouncerRef.current.isDuplicate(uuid, 3000)) {
            processingRef.current = false
            return
        }

        // Validate UUID format
        if (!UUID_RE.test(uuid)) {
            playErrorSound()
            await askScanNext('Invalid QR code', 'This is not a valid attendance pass.')
            processingRef.current = false
            return
        }

        const sessionLabel = sessionType === 'afternoon' ? 'Afternoon' : 'Morning'
        const actionLabel = mode === 'time-in' ? 'check-in' : 'check-out'
        const timeLabel = isManualTime ? ' · manual time' : ''
        let explicitTime = null
        if (isManualTime && manualTime) {
            const now = new Date()
            const dateKey = new Date(now).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
            explicitTime = new Date(`${dateKey}T${manualTime}:00+08:00`).toISOString()
        }
        const payload = {
            uuid,
            mode,
            sessionType,
            overtime,
            explicitTime,
            queued_at: explicitTime || new Date().toISOString(),
        }

        const saveOffline = async (prefix = '') => {
            try {
                await queueFailedScan(payload)
            } catch (e) {
                console.error('Queue save failed:', e)
                playErrorSound()
                await askScanNext('Could not save scan', 'Device storage failed. Try again.')
                return
            }
            setScanCount(c => c + 1)
            playSuccessSound()
            toast.info(
                prefix ? `${prefix} saved offline` : 'Saved to offline queue',
                `${sessionLabel} ${actionLabel}${timeLabel} is on this device. Sync it from Queue when online.`,
                { timeout: 5500 }
            )
        }

        // Call scan API
        try {
            if (!navigator.onLine) {
                await saveOffline('')
                processingRef.current = false
                return
            }

            const response = await fetch('/api/scan', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            })

            if (!response.ok) {
                if (response.status >= 500 || response.status === 429 || response.status === 408) {
                    await saveOffline('')
                } else {
                    playErrorSound()
                    await askScanNext('Scan not saved', `Server answered ${response.status}. Try again.`)
                }
                processingRef.current = false
                return
            }

            const body = await response.json()
            const result = body?.results?.[0]

            if (!result) {
                await saveOffline('')
                processingRef.current = false
                return
            }

            const name = result.name || 'Unknown intern'

            switch (result.status) {
                case 'ok':
                    setScanCount(c => c + 1)
                    playSuccessSound()
                    toast.success(name, `${sessionLabel} ${actionLabel} recorded${timeLabel}`, { timeout: 3200 })
                    // Short camera lock so the same pass is not read twice
                    await new Promise((resolve) => setTimeout(resolve, 800))
                    break
                case 'error':
                    // Server could not save it right now: keep the scan on this device.
                    await saveOffline(name)
                    break
                case 'duplicate':
                case 'already_scanned_today':
                    playErrorSound()
                    await askScanNext(name, `Already scanned for ${sessionLabel.toLowerCase()} today.`)
                    break
                case 'already_checked_out':
                    playErrorSound()
                    await askScanNext(name, 'Already completed check-out for today.')
                    break
                case 'invalid_time':
                    playErrorSound()
                    await askScanNext(name, result.message || 'Cannot scan for this session at this time.')
                    break
                case 'not_checked_in':
                    playErrorSound()
                    await askScanNext(name, 'Check-in is required before check-out.')
                    break
                case 'missing':
                    playErrorSound()
                    await askScanNext('Intern not found', 'This QR pass is not registered in OJT Pass.')
                    break
                default:
                    playErrorSound()
                    await askScanNext(name, 'Scan could not be saved. Try again.')
            }
        } catch (err) {
            console.error('Scan failed:', err)
            // Network failure or unexpected error: keep the scan on this device.
            await saveOffline('')
        }

        processingRef.current = false
    }, [mode, sessionType, overtime, isManualTime, manualTime, playSuccessSound, playErrorSound, queueFailedScan, askScanNext])

    const handleScanRef = useRef(handleScan)
    useEffect(() => { handleScanRef.current = handleScan }, [handleScan])

    const startScanner = useCallback(async () => {
        if (html5QrCodeRef.current) return
        try {
            const { Html5Qrcode } = await import('html5-qrcode')
            const scanner = new Html5Qrcode('qr-reader')
            html5QrCodeRef.current = scanner

            // On phones, grow the preview to fill the free space above the bottom nav.
            let aspectRatio = 1
            const reader = document.getElementById('qr-reader')
            if (reader && window.innerWidth <= 600) {
                const width = reader.clientWidth || 350
                const top = reader.getBoundingClientRect().top
                const free = window.innerHeight - top - 96 - 96
                const targetHeight = Math.min(Math.max(free, 260), 560)
                aspectRatio = Math.max(0.6, Math.min(1, width / targetHeight))
            }

            await scanner.start(
                { facingMode: 'environment' },
                {
                    fps: 10,
                    aspectRatio,
                },
                (decodedText) => handleScanRef.current(decodedText),
                () => {}
            )
            setScanning(true)
        } catch (err) {
            console.error('Camera error:', err)
            setScanning(false)
            Swal.fire({ ...swalTheme, title: 'Camera unavailable', text: 'Allow camera access, then try again.', icon: 'error' })
        }
    }, [])

    const stopScanner = useCallback(async () => {
        if (!html5QrCodeRef.current) return
        try {
            await html5QrCodeRef.current.stop()
            html5QrCodeRef.current.clear()
        } catch (e) { /* ignore */ }
        html5QrCodeRef.current = null
        setScanning(false)
    }, [])

    useEffect(() => {
        return () => { stopScanner() }
    }, [stopScanner])

    if (!isAdmin) return null

    const MODES = [
        { key: 'morning-in', session: 'morning', mode: 'time-in', label: 'Morning', title: 'Time in', cls: 'active-in' },
        { key: 'morning-out', session: 'morning', mode: 'time-out', label: 'Morning', title: 'Time out', cls: 'active-out' },
        { key: 'afternoon-in', session: 'afternoon', mode: 'time-in', label: 'Afternoon', title: 'Time in', cls: 'active-in' },
        { key: 'afternoon-out', session: 'afternoon', mode: 'time-out', label: 'Afternoon', title: 'Time out', cls: 'active-out' },
    ]
    const activeModeKey = `${sessionType}-${mode === 'time-in' ? 'in' : 'out'}`

    return (
        <AdminShell
            active="scanner"
            title="QR Scanner"
            subtitle="Scan intern passes to record time in or out"
            maxWidth={680}
        >
            <div className="stack gap-2">
                {/* Offline / queue notice -> opens the queue page */}
                {(!isOnline || offlineQueue.length > 0) && (
                    <button
                        type="button"
                        className={`queue-link-bar fade-up ${!isOnline ? 'is-offline' : ''}`}
                        onClick={() => router.push('/admin/queue')}
                        aria-label="Open offline queue"
                    >
                        <span className="queue-dot" aria-hidden="true" />
                        <span className="queue-link-copy">
                            <span className="queue-link-title">
                                {offlineQueue.length > 0
                                    ? `${offlineQueue.length} scan${offlineQueue.length === 1 ? '' : 's'} saved on this device`
                                    : 'You are offline'}
                            </span>
                            <span className="queue-link-sub">
                                {offlineQueue.length > 0 ? 'Waiting to sync to the database' : 'New scans will save here until you reconnect'}
                            </span>
                        </span>
                        <span className="queue-link-go">Open queue <IconChevronRight width={14} height={14} /></span>
                    </button>
                )}

                {/* Session summary bar — opens the settings sheet */}
                <button
                    type="button"
                    className="scan-session-bar fade-up d1"
                    onClick={() => setSettingsOpen(true)}
                    aria-label="Change session mode and scan options"
                >
                    <span className="scan-session-status">
                        <span className={`scan-session-dot ${mode === 'time-in' ? 'is-in' : 'is-out'}`} aria-hidden="true" />
                        <span className="scan-session-text">
                            <span className="scan-session-title">{sessionType === 'afternoon' ? 'Afternoon' : 'Morning'} {mode === 'time-in' ? 'check-in' : 'check-out'}</span>
                            {(isManualTime || overtime) && (
                                <span className="scan-session-sub">
                                    {[isManualTime ? `Manual time ${manualTime || '—'}` : null, overtime ? 'Overtime on' : null].filter(Boolean).join(' · ')}
                                </span>
                            )}
                        </span>
                    </span>
                    <span className="scan-session-change">Change <IconChevronRight width={14} height={14} /></span>
                </button>

                {/* Scanner stage */}
                <section className="card scan-stage fade-up d2">
                    <div className="scan-view-wrap">
                        <div id="qr-reader" className="scan-view" />
                        {scanning && <div className="scan-overlay" aria-hidden="true"><span className="scan-laser" /></div>}
                    </div>
                    {!scanning && (
                        <div className="scan-idle">
                            <div className="scan-orb"><IconScan width={32} height={32} /></div>
                            <h3 className="title-lg" style={{ fontSize: '1.25rem' }}>Ready to scan</h3>
                            <p className="sub" style={{ maxWidth: 340 }}>
                                Start the camera, then hold the intern&apos;s QR pass inside the frame. The result shows instantly.
                            </p>
                            {scanCount > 0 && <p className="scan-idle-count">{scanCount} scanned today</p>}
                        </div>
                    )}
                    <div style={{ padding: '14px 16px 16px' }}>
                        <button onClick={scanning ? stopScanner : startScanner} className={`btn btn-lg btn-block ${scanning ? 'btn-danger' : 'btn-primary'}`}>
                            {scanning ? <><IconStop /> Stop scanner</> : <><IconCamera /> Start scanner</>}
                        </button>
                    </div>
                </section>

                {/* Session settings sheet */}
                <Modal
                    open={settingsOpen}
                    onOpenChange={setSettingsOpen}
                    title="Session settings"
                    maxWidth={440}
                >
                    <div className="modal-body scan-settings">
                        <div>
                            <p className="scan-field-label">Session</p>
                            <div className="mode-grid">
                                {MODES.map((m) => (
                                    <button
                                        key={m.key}
                                        type="button"
                                        className={`mode-btn ${m.mode === 'time-in' ? 'is-in' : 'is-out'} ${activeModeKey === m.key ? 'is-active' : ''}`}
                                        onClick={() => { setSessionType(m.session); setMode(m.mode) }}
                                        aria-pressed={activeModeKey === m.key}
                                    >
                                        <span className="m-label">{m.label}</span>
                                        <span className="m-title">{m.title}</span>
                                        {activeModeKey === m.key && <span className="m-check" aria-hidden="true"><IconCheck width={13} height={13} /></span>}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="scan-toggles">
                            <div className="scan-setting-block">
                                <div className="scan-toggle-row">
                                    <div className="scan-toggle-copy">
                                        <p className="t">Late / manual time</p>
                                        <p className="d">Override the scan time for late arrivals.</p>
                                    </div>
                                    <Switch.Root
                                        checked={isManualTime}
                                        onCheckedChange={setIsManualTime}
                                        className="switch"
                                        aria-label="Toggle manual time"
                                    >
                                        <Switch.Thumb className="switch-thumb" />
                                    </Switch.Root>
                                </div>
                                {isManualTime && (
                                    <div className="field scan-manual-field">
                                        <label className="label" htmlFor="manual-time-trigger">Manual time (Manila)</label>
                                        <TimePicker
                                            value={manualTime}
                                            onChange={setManualTime}
                                            placeholder="Choose time…"
                                            align="left"
                                        />
                                    </div>
                                )}
                            </div>

                            <div className="scan-setting-block">
                                <div className="scan-toggle-row">
                                    <div className="scan-toggle-copy">
                                        <p className="t">Overtime override</p>
                                        <p className="d">Do not cap the check-out at session end.</p>
                                    </div>
                                    <Switch.Root
                                        checked={overtime}
                                        onCheckedChange={setOvertime}
                                        className="switch"
                                        aria-label="Toggle overtime"
                                    >
                                        <Switch.Thumb className="switch-thumb" />
                                    </Switch.Root>
                                </div>
                            </div>
                        </div>

                        <div className="modal-foot">
                            <button type="button" className="btn btn-primary grow" onClick={() => setSettingsOpen(false)}>Done</button>
                        </div>
                    </div>
                </Modal>

                {/* Error alert — waits for Scan next */}
                <Modal
                    open={!!scanAlert}
                    onOpenChange={(next) => { if (!next) dismissScanAlert() }}
                    title={scanAlert?.title || ''}
                    maxWidth={420}
                >
                    <div className="modal-body scan-alert-body">
                        <p className="scan-alert-text">{scanAlert?.message}</p>
                        <div className="modal-foot">
                            <button type="button" className="btn btn-primary btn-lg grow" onClick={dismissScanAlert}>Scan next</button>
                        </div>
                    </div>
                </Modal>
            </div>
        </AdminShell>
    )
}
