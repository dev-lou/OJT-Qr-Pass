'use client'
import { useRef, useState } from 'react'

// Swipe-down-to-close gesture for bottom-sheet modals on touch screens.
// Starts a drag only from a grip / header area (not from buttons or fields).
export default function useSwipeDown({ onDismiss, threshold = 96 } = {}) {
    const [dragY, setDragY] = useState(0)
    const [dragging, setDragging] = useState(false)
    const startRef = useRef(null)

    const canStart = (e) => {
        if (e.pointerType === 'mouse' || !e.isPrimary) return false
        const target = e.target
        if (target.closest('button, a, input, textarea, select, [role="button"]')) return false
        return !!target.closest('.sheet-grip, .modal-head, .confirm-body')
    }

    const reset = () => {
        startRef.current = null
        setDragging(false)
        setDragY(0)
    }

    const onPointerDown = (e) => {
        if (!canStart(e)) return
        const sheet = e.currentTarget
        if (sheet.scrollTop > 0) return
        startRef.current = { y: e.clientY, t: performance.now(), id: e.pointerId }
        setDragging(true)
        try { sheet.setPointerCapture(e.pointerId) } catch { /* ignore */ }
    }

    const onPointerMove = (e) => {
        const s = startRef.current
        if (!s || e.pointerId !== s.id) return
        const dy = e.clientY - s.y
        if (dy > 0) setDragY(Math.min(dy, window.innerHeight * 0.6))
    }

    const endDrag = (e) => {
        const s = startRef.current
        if (!s || e.pointerId !== s.id) return
        const dy = Math.max(0, e.clientY - s.y)
        const elapsed = Math.max(16, performance.now() - s.t)
        const velocity = dy / elapsed
        startRef.current = null
        setDragging(false)

        if (dy > threshold || (dy > 28 && velocity > 0.55)) {
            // Let the sheet glide down, then close.
            setDragY(window.innerHeight * 0.6)
            window.setTimeout(() => onDismiss?.(), 150)
        } else {
            setDragY(0)
        }
    }

    const onPointerCancel = () => {
        startRef.current = null
        setDragging(false)
        setDragY(0)
    }

    return {
        dragY,
        dragging,
        reset,
        style: dragY ? { transform: `translateY(${dragY}px)` } : undefined,
        handlers: {
            onPointerDown,
            onPointerMove,
            onPointerUp: endDrag,
            onPointerCancel,
        },
    }
}
