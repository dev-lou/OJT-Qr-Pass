'use client'
import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Swal from 'sweetalert2'
import { Switch } from '@base-ui/react/switch'
import AdminShell from '@/components/AdminShell'
import TimePicker from '@/components/TimePicker'
import { toast } from '@/components/Toast'
import { createScanDebouncer, UUID_RE } from '@/utils/debounce'
import { swalTheme } from '@/utils/swal-configs'
import {
    successScanAlert, duplicateAlert, alreadyCheckedOutAlert,
    notCheckedInAlert, errorSaveAlert, invalidQrAlert, notFoundAlert,
} from '@/utils/swal-configs'
import {
    IconClock, IconCamera, IconStop, IconBolt, IconWifiOff, IconUpload, IconScan,
} from '@/components/Icons'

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
    const html5QrCodeRef = useRef(null)
    const processingRef = useRef(false)
    const debouncerRef = useRef(createScanDebouncer())

    // Offline queue states
    const [isOnline, setIsOnline] = useState(true)
    const [offlineQueue, setOfflineQueue] = useState([])
    const [isSyncing, setIsSyncing] = useState(false)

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

    // Offline queue logic
    useEffect(() => {
        setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true)

        const storedQueue = localStorage.getItem('offline_scan_queue')
        if (storedQueue) {
            try { setOfflineQueue(JSON.parse(storedQueue)) } catch (e) { /* ignore */ }
        }

        const handleOnline = () => setIsOnline(true)
        const handleOffline = () => setIsOnline(false)

        window.addEventListener('online', handleOnline)
        window.addEventListener('offline', handleOffline)

        return () => {
            window.removeEventListener('online', handleOnline)
            window.removeEventListener('offline', handleOffline)
        }
    }, [])

    const syncOfflineQueue = useCallback(async () => {
        if (!isOnline || isSyncing || offlineQueue.length === 0) return

        setIsSyncing(true)
        try {
            const response = await fetch('/api/scan', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ entries: offlineQueue }),
            })

            if (response.ok) {
                await response.json()
                setOfflineQueue([])
                localStorage.setItem('offline_scan_queue', '[]')
                toast.success('Synced', `${offlineQueue.length} offline scans synced successfully.`)
            }
        } catch (err) {
            console.error('Sync failed:', err)
        } finally {
            setIsSyncing(false)
        }
    }, [isOnline, isSyncing, offlineQueue])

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

    // Scan handler
    const handleScan = useCallback(async (decodedText) => {
        if (processingRef.current) return
        processingRef.current = true

        const uuid = decodedText.trim()

        // Validate UUID format
        if (!UUID_RE.test(uuid)) {
            playErrorSound()
            await Swal.fire(invalidQrAlert())
            processingRef.current = false
            return
        }

        if (debouncerRef.current.isDuplicate(uuid, 3000)) {
            processingRef.current = false
            return
        }

        // Call scan API
        try {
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

            if (!navigator.onLine) {
                const newQ = [...(JSON.parse(localStorage.getItem('offline_scan_queue') || '[]')), payload]
                setOfflineQueue(newQ)
                localStorage.setItem('offline_scan_queue', JSON.stringify(newQ))
                setScanCount(c => c + 1)
                playSuccessSound()
                const sessionLabel = sessionType === 'afternoon' ? 'Afternoon' : 'Morning'
                const timeLabel = isManualTime ? ' (manual time)' : ''
                await Swal.fire(successScanAlert('Offline mode', `Queued: ${sessionLabel} ${mode === 'time-in' ? 'check-in' : 'check-out'}${timeLabel}`))
                processingRef.current = false
                return
            }

            const response = await fetch('/api/scan', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ uuid, mode, sessionType, overtime, explicitTime }),
            })

            if (!response.ok) {
                await Swal.fire(errorSaveAlert('Unknown'))
                processingRef.current = false
                return
            }

            const body = await response.json()
            const result = body?.results?.[0]

            if (!result) {
                await Swal.fire(errorSaveAlert('Unknown'))
                processingRef.current = false
                return
            }

            const name = result.name || 'Unknown'
            const sessionLabel = result.session === 'afternoon' ? 'Afternoon' : 'Morning'
            const timeLabel = isManualTime ? ' (manual time)' : ''

            switch (result.status) {
                case 'ok':
                    setScanCount(c => c + 1)
                    playSuccessSound()
                    await Swal.fire(successScanAlert(name, `${sessionLabel} ${mode === 'time-in' ? 'check-in' : 'check-out'}${timeLabel}`))
                    break
                case 'duplicate':
                case 'already_scanned_today':
                    playErrorSound()
                    await Swal.fire(duplicateAlert(name))
                    break
                case 'already_checked_out':
                    playErrorSound()
                    await Swal.fire(alreadyCheckedOutAlert(name))
                    break
                case 'invalid_time':
                    playErrorSound()
                    await Swal.fire({
                        ...swalTheme,
                        title: 'Invalid time',
                        text: result.message || 'Cannot scan for this session at the current time.',
                        icon: 'error',
                    })
                    break
                case 'not_checked_in':
                    playErrorSound()
                    await Swal.fire(notCheckedInAlert(name))
                    break
                case 'missing':
                    playErrorSound()
                    await Swal.fire(notFoundAlert())
                    break
                default:
                    playErrorSound()
                    await Swal.fire(errorSaveAlert(name))
            }
        } catch (err) {
            console.error('Scan failed:', err)
            if (err.name === 'TypeError' || !navigator.onLine) {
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
                const newQ = [...(JSON.parse(localStorage.getItem('offline_scan_queue') || '[]')), payload]
                setOfflineQueue(newQ)
                localStorage.setItem('offline_scan_queue', JSON.stringify(newQ))
                setScanCount(c => c + 1)
                playSuccessSound()
                const sessionLabel = sessionType === 'afternoon' ? 'Afternoon' : 'Morning'
                const timeLabel = isManualTime ? ' (manual time)' : ''
                await Swal.fire(successScanAlert('Offline mode', `Queued (network error): ${sessionLabel} ${mode === 'time-in' ? 'check-in' : 'check-out'}${timeLabel}`))
            } else {
                playErrorSound()
                await Swal.fire(errorSaveAlert('Network error'))
            }
        }

        processingRef.current = false
    }, [mode, sessionType, overtime, isManualTime, manualTime, playSuccessSound, playErrorSound])

    const handleScanRef = useRef(handleScan)
    useEffect(() => { handleScanRef.current = handleScan }, [handleScan])

    const startScanner = useCallback(async () => {
        if (html5QrCodeRef.current) return
        try {
            const { Html5Qrcode } = await import('html5-qrcode')
            const scanner = new Html5Qrcode('qr-reader')
            html5QrCodeRef.current = scanner

            await scanner.start(
                { facingMode: 'environment' },
                { fps: 10, qrbox: { width: 250, height: 250 }, aspectRatio: 1 },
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
                {/* Offline / sync banner */}
                {(!isOnline || offlineQueue.length > 0) && (
                    <div className="card card-pad fade-up">
                        <div className="row-between wrap gap-2">
                            <div className="row gap-1">
                                <span className={`stat-ico ${isOnline ? 'ico-warning' : 'ico-danger'}`}>
                                    {isOnline ? <IconUpload width={17} height={17} /> : <IconWifiOff width={17} height={17} />}
                                </span>
                                <div>
                                    <p className="strong" style={{ fontSize: '0.875rem' }}>{isOnline ? 'Scans waiting to sync' : 'You are offline'}</p>
                                    <p className="sub" style={{ fontSize: '0.75rem' }}>
                                        {offlineQueue.length} scan{offlineQueue.length === 1 ? '' : 's'} queued on this device
                                    </p>
                                </div>
                            </div>
                            <button
                                className="btn btn-primary btn-sm"
                                onClick={syncOfflineQueue}
                                disabled={!isOnline || isSyncing}
                            >
                                {isSyncing ? <><span className="spinner" /> Syncing…</> : <><IconUpload width={14} height={14} /> Sync now</>}
                            </button>
                        </div>
                    </div>
                )}

                {/* Mode + options */}
                <section className="card card-pad fade-up d1">
                    <div className="row-between mb-2">
                        <div>
                            <p className="eyebrow">Session mode</p>
                            <p className="sub" style={{ fontSize: '0.78rem' }}>Pick the session, then what the scan should record.</p>
                        </div>
                        <span className="badge badge-accent">{scanCount} scan{scanCount === 1 ? '' : 's'} today</span>
                    </div>

                    <div className="mode-grid mb-2">
                        {MODES.map((m) => (
                            <button
                                key={m.key}
                                type="button"
                                className={`mode-btn ${activeModeKey === m.key ? m.cls : ''}`}
                                onClick={() => { setSessionType(m.session); setMode(m.mode) }}
                                aria-pressed={activeModeKey === m.key}
                            >
                                <span className="m-label">{m.label} session</span>
                                <span className="m-title">{m.title}</span>
                            </button>
                        ))}
                    </div>

                    <div className="stack gap-1">
                        <div className={`toggle-row ${isManualTime ? 'on-blue' : ''}`}>
                            <div className="row gap-1">
                                <span className="t-ico"><IconClock width={15} height={15} /></span>
                                <div>
                                    <p className="strong" style={{ fontSize: '0.84rem' }}>Late / manual time</p>
                                    <p className="sub" style={{ fontSize: '0.72rem' }}>Override the scan time for late arrivals</p>
                                </div>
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
                            <div className="field fade-up" style={{ marginTop: 4 }}>
                                <label className="label">Manual time (Manila)</label>
                                <TimePicker
                                    value={manualTime}
                                    onChange={setManualTime}
                                    placeholder="Choose time…"
                                    align="left"
                                />
                            </div>
                        )}

                        <div className={`toggle-row ${overtime ? 'on-red' : ''}`}>
                            <div className="row gap-1">
                                <span className="t-ico"><IconBolt width={15} height={15} /></span>
                                <div>
                                    <p className="strong" style={{ fontSize: '0.84rem' }}>Overtime override</p>
                                    <p className="sub" style={{ fontSize: '0.72rem' }}>Do not cap the check-out at session end</p>
                                </div>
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
                </section>

                {/* Scanner stage */}
                <section className="card scan-stage fade-up d2">
                    <div id="qr-reader" className="scan-view" />
                    {!scanning && (
                        <div className="scan-idle">
                            <div className="scan-orb"><IconScan width={32} height={32} /></div>
                            <h3 className="title-lg" style={{ fontSize: '1.25rem' }}>Ready to scan</h3>
                            <p className="sub" style={{ maxWidth: 340 }}>
                                Start the camera, then hold the intern&apos;s QR pass inside the frame. The result shows instantly.
                            </p>
                            <div className="row gap-1 wrap" style={{ justifyContent: 'center', marginTop: 8 }}>
                                <span className="badge badge-neutral"><IconClock width={12} height={12} /> {sessionType === 'afternoon' ? 'Afternoon' : 'Morning'}</span>
                                <span className={`badge ${mode === 'time-in' ? 'badge-success' : 'badge-warning'}`}>
                                    {mode === 'time-in' ? 'Check-in' : 'Check-out'}
                                </span>
                                {isManualTime && <span className="badge badge-info">Manual {manualTime || '—'}</span>}
                                {overtime && <span className="badge badge-danger">Overtime</span>}
                            </div>
                        </div>
                    )}
                    <div style={{ padding: '14px 16px 16px' }}>
                        <button onClick={scanning ? stopScanner : startScanner} className={`btn btn-lg btn-block ${scanning ? 'btn-danger' : 'btn-primary'}`}>
                            {scanning ? <><IconStop /> Stop scanner</> : <><IconCamera /> Start scanner</>}
                        </button>
                    </div>
                </section>
            </div>
        </AdminShell>
    )
}
