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
import { decodeQrText, decodeQrTextWithZxing, warmZxing } from '@/utils/qrScan'

const SCAN_INTERVAL_MS = 80
const ZXING_SIZE = 640
const CODE_GAP_MS = 1200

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
    const videoRef = useRef(null)
    const scannerSessionRef = useRef(null)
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

    // Tones are generated on the phone, so no sound files are needed.
    const playTone = useCallback(async (tones, vibration) => {
        try {
            if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                navigator.vibrate(vibration)
            }
        } catch { /* ignore */ }
        try {
            const ctx = await ensureAudioReady()
            if (!ctx) return
            const now = ctx.currentTime
            tones.forEach(({ freq, start, duration, gain = 0.18, type = 'sine' }) => {
                const osc = ctx.createOscillator()
                const amp = ctx.createGain()
                osc.type = type
                osc.frequency.setValueAtTime(freq, now + start)
                amp.gain.setValueAtTime(0.0001, now + start)
                amp.gain.exponentialRampToValueAtTime(gain, now + start + 0.015)
                amp.gain.exponentialRampToValueAtTime(0.0001, now + start + duration)
                osc.connect(amp)
                amp.connect(ctx.destination)
                osc.start(now + start)
                osc.stop(now + start + duration + 0.03)
            })
        } catch { /* ignore */ }
    }, [ensureAudioReady])

    const playSuccessSound = useCallback(() => {
        playTone([
            { freq: 880, start: 0, duration: 0.1, gain: 0.16 },
            { freq: 1320, start: 0.1, duration: 0.16, gain: 0.2 },
        ], [40])
    }, [playTone])

    const playErrorSound = useCallback(() => {
        playTone([
            { freq: 260, start: 0, duration: 0.15, gain: 0.17, type: 'triangle' },
            { freq: 190, start: 0.2, duration: 0.22, gain: 0.17, type: 'triangle' },
        ], [90, 60, 90])
    }, [playTone])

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
        if (scannerSessionRef.current) return
        ensureAudioReady()
        const video = videoRef.current
        if (!video) return

        const session = { stopped: false, stream: null, timer: null }
        scannerSessionRef.current = session

        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: false,
                video: {
                    facingMode: { ideal: 'environment' },
                    width: { ideal: 1920 },
                    height: { ideal: 1080 },
                    frameRate: { ideal: 30 },
                },
            })
            if (session.stopped) {
                stream.getTracks().forEach((track) => track.stop())
                return
            }
            session.stream = stream
            video.muted = true
            video.srcObject = stream
            await video.play().catch(() => {})
            if (session.stopped) {
                stream.getTracks().forEach((track) => track.stop())
                video.srcObject = null
                return
            }

            // Continuous focus and exposure keep a moving pass sharp.
            stream
                .getVideoTracks()[0]
                ?.applyConstraints({
                    advanced: [
                        { focusMode: 'continuous' },
                        { exposureMode: 'continuous' },
                        { whiteBalanceMode: 'continuous' },
                    ],
                })
                .catch(() => {})

            warmZxing()
            setScanning(true)

            const Detector = window.BarcodeDetector
            let detector = null
            try {
                if (Detector) detector = new Detector({ formats: ['qr_code'] })
            } catch {
                detector = null
            }

            const probe = document.createElement('canvas')
            probe.width = 64
            probe.height = 36
            const probeCtx = probe.getContext('2d', { willReadFrequently: true })
            const canvas = document.createElement('canvas')
            const zxCanvas = document.createElement('canvas')
            zxCanvas.width = ZXING_SIZE
            zxCanvas.height = ZXING_SIZE
            const zxCtx = zxCanvas.getContext('2d', { willReadFrequently: true })

            let busy = false
            let attempt = 0
            let torchOn = false
            let darkTicks = 0
            let brightTicks = 0
            let exposure = 0
            const seenAt = new Map()

            const videoTrack = () => {
                const current = videoRef.current
                return current?.srcObject instanceof MediaStream ? current.srcObject.getVideoTracks()[0] : null
            }

            const setTorch = (on) => {
                const track = videoTrack()
                if (!track) return
                torchOn = on
                track
                    .applyConstraints({ advanced: [{ torch: on }] })
                    .catch(() => { torchOn = !on })
            }

            const luma = () => {
                const current = videoRef.current
                if (!probeCtx || !current || current.readyState < 2) return null
                probeCtx.drawImage(current, 0, 0, probe.width, probe.height)
                const pixels = probeCtx.getImageData(0, 0, probe.width, probe.height).data
                let sum = 0
                for (let i = 0; i < pixels.length; i += 4) {
                    sum += (pixels[i] * 299 + pixels[i + 1] * 587 + pixels[i + 2] * 114) / 1000
                }
                return sum / (probe.width * probe.height)
            }

            const setExposure = (value, shortest = false) => {
                if (!shortest && value === exposure) return
                const track = videoTrack()
                if (!track) return
                const caps = track.getCapabilities?.()
                const range = caps?.exposureCompensation
                if (!range) return
                const next = shortest ? range.min : Math.min(range.max, Math.max(range.min, value))
                if (next === exposure) return
                exposure = next
                track
                    .applyConstraints({ advanced: [{ exposureCompensation: next }] })
                    .catch(() => { exposure = 0 })
            }

            const run = async () => {
                if (session.stopped || busy || processingRef.current) return
                const currentVideo = videoRef.current
                if (!currentVideo || currentVideo.readyState < 2 || !currentVideo.videoWidth) return

                busy = true
                try {
                    const width = 720
                    const height = Math.round((currentVideo.videoHeight / currentVideo.videoWidth) * width)
                    if (canvas.width !== width || canvas.height !== height) {
                        canvas.width = width
                        canvas.height = height
                    }
                    const ctx = canvas.getContext('2d', { willReadFrequently: true })
                    if (!ctx) return
                    ctx.drawImage(currentVideo, 0, 0, width, height)
                    attempt += 1

                    // Auto light: torch in the dark, shorter exposure for glare.
                    if (attempt % 5 === 1) {
                        const caps = videoTrack()?.getCapabilities?.()
                        const brightness = luma()
                        if (brightness !== null) {
                            if (brightness > 190) {
                                brightTicks = 12
                                darkTicks = 0
                                setExposure(-4, true)
                                if (torchOn) setTorch(false)
                            } else if (brightness < 60) {
                                darkTicks += 1
                                brightTicks = 0
                                setExposure(1)
                                if (!torchOn && darkTicks >= 3 && caps?.torch) setTorch(true)
                            } else if (torchOn && brightness > 130 && ++brightTicks >= 6) {
                                setTorch(false)
                                brightTicks = 0
                            } else if (brightTicks > 0) {
                                brightTicks -= 1
                                darkTicks = 0
                                if (brightTicks === 0) setExposure(0)
                            } else {
                                darkTicks = 0
                            }
                        }
                    }

                    let raw = null

                    // 1. Browser native reader (fastest where supported).
                    if (detector) {
                        try {
                            const found = await detector.detect(currentVideo)
                            raw = found.find((hit) => hit.rawValue)?.rawValue ?? null
                        } catch {
                            detector = null
                        }
                    }

                    if (session.stopped || processingRef.current) return

                    const deep = attempt % 4 === 1

                    // 2. jsQR quick pass on the whole frame.
                    if (!raw) raw = decodeQrText(canvas, false)

                    // 3. ZXing in WebAssembly on the centre square.
                    if (!raw && zxCtx) {
                        const side = Math.round(Math.min(currentVideo.videoWidth, currentVideo.videoHeight) * 0.62)
                        const cx = Math.round((currentVideo.videoWidth - side) / 2)
                        const cy = Math.round((currentVideo.videoHeight - side) / 2)
                        zxCtx.drawImage(currentVideo, cx, cy, side, side, 0, 0, ZXING_SIZE, ZXING_SIZE)
                        raw = await decodeQrTextWithZxing(
                            zxCtx.getImageData(0, 0, ZXING_SIZE, ZXING_SIZE),
                        )
                    }

                    // 4. jsQR deep clean-up pass every fourth try.
                    if (!raw && deep && !session.stopped && !processingRef.current) {
                        raw = decodeQrText(canvas, true)
                    }

                    if (!raw) return
                    const text = raw.trim()
                    if (!text) return

                    // A pass that stays in front of the camera is one read.
                    const at = performance.now()
                    const lastSeen = seenAt.get(text) ?? 0
                    seenAt.set(text, at)
                    if (at - lastSeen > CODE_GAP_MS) void handleScanRef.current(text)
                } finally {
                    busy = false
                }
            }

            session.timer = window.setInterval(() => void run(), SCAN_INTERVAL_MS)
        } catch (err) {
            console.error('Camera error:', err)
            try { session.stream?.getTracks().forEach((track) => track.stop()) } catch { /* ignore */ }
            if (videoRef.current) videoRef.current.srcObject = null
            if (scannerSessionRef.current === session) scannerSessionRef.current = null
            setScanning(false)
            Swal.fire({ ...swalTheme, title: 'Camera unavailable', text: 'Allow camera access, then try again.', icon: 'error' })
        }
    }, [ensureAudioReady])

    const stopScanner = useCallback(() => {
        const session = scannerSessionRef.current
        if (!session) return
        scannerSessionRef.current = null
        session.stopped = true
        if (session.timer) window.clearInterval(session.timer)
        try { session.stream?.getTracks().forEach((track) => track.stop()) } catch { /* ignore */ }
        const video = videoRef.current
        if (video) {
            try { video.pause() } catch { /* ignore */ }
            video.srcObject = null
        }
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
                        <div className={`scan-view ${scanning ? 'is-live' : ''}`}>
                            <video ref={videoRef} className="scan-video" playsInline muted aria-label="Camera preview" />
                        </div>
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
                        <button onClick={scanning ? stopScanner : startScanner} className={`btn btn-lg btn-block ${scanning ? 'btn-danger btn-danger-solid' : 'btn-primary'}`}>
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
