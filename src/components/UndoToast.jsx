'use client'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { IconTrash } from './Icons'

// Delayed-delete toast with a countdown and an Undo button.
// Pass a new toastKey to start a fresh timer; null hides it.
export default function UndoToast({
    toastKey,
    title,
    message,
    duration = 6000,
    actionLabel = 'Undo',
    onUndo,
    onExpire,
}) {
    const [mounted, setMounted] = useState(false)
    const [remaining, setRemaining] = useState(duration)
    const cbRef = useRef({ onUndo, onExpire })
    cbRef.current = { onUndo, onExpire }
    const endedRef = useRef(false)
    const pausedRef = useRef(false)

    useEffect(() => { setMounted(true) }, [])

    useEffect(() => {
        if (!toastKey) return undefined
        endedRef.current = false
        pausedRef.current = false
        let left = duration
        setRemaining(duration)
        const step = 100
        const id = setInterval(() => {
            if (pausedRef.current) return
            left -= step
            setRemaining(Math.max(0, left))
            if (left <= 0) {
                clearInterval(id)
                if (!endedRef.current) {
                    endedRef.current = true
                    cbRef.current.onExpire?.()
                }
            }
        }, step)
        return () => clearInterval(id)
    }, [toastKey, duration])

    if (!mounted || !toastKey) return null

    const seconds = Math.max(0, Math.ceil(remaining / 1000))
    const progress = duration > 0 ? Math.max(0, Math.min(1, remaining / duration)) : 0

    const handleUndo = () => {
        if (endedRef.current) return
        endedRef.current = true
        cbRef.current.onUndo?.()
    }

    return createPortal(
        <div className="undo-toast" role="status" aria-live="polite">
            <div
                className="undo-toast-card"
                onMouseEnter={() => { pausedRef.current = true }}
                onMouseLeave={() => { pausedRef.current = false }}
            >
                <span className="undo-toast-ico" aria-hidden="true"><IconTrash width={15} height={15} /></span>
                <div className="undo-toast-text">
                    <p className="undo-toast-title">{title}</p>
                    {message && <p className="undo-toast-desc">{message}</p>}
                </div>
                <div className="undo-toast-actions">
                    <button type="button" className="undo-toast-btn" onClick={handleUndo}>{actionLabel}</button>
                    <span className="undo-toast-count" aria-label={`${seconds} seconds left`}>{seconds}s</span>
                </div>
                <span className="undo-toast-bar" style={{ transform: `scaleX(${progress})` }} aria-hidden="true" />
            </div>
        </div>,
        document.body
    )
}
