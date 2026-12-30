'use client'
import { useEffect } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { IconX } from './Icons'
import useSwipeDown from '@/utils/useSwipeDown'

// Base UI Dialog wrapped in the OJT Pass look: portal, focus trap,
// Escape + backdrop close and scroll locking come from Base UI.
// On phones it becomes a bottom sheet with a grab handle; swipe down to close.
export default function Modal({ open, onOpenChange, eyebrow, title, subtitle, ariaLabel, children, maxWidth = 460, centered = false }) {
    const close = () => onOpenChange?.(false)
    const swipe = useSwipeDown({ onDismiss: close })

    useEffect(() => {
        if (open) swipe.reset()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open])

    return (
        <Dialog.Root open={open} onOpenChange={(next) => onOpenChange?.(next)}>
            <Dialog.Portal>
                <Dialog.Backdrop className="overlay" />
                <div className="modal-layer">
                    <Dialog.Popup
                        className={`modal ${swipe.dragging ? 'is-dragging' : ''}`}
                        aria-label={ariaLabel || title}
                        style={{ maxWidth, ...swipe.style }}
                        {...swipe.handlers}
                    >
                        <div className="sheet-grip" aria-hidden="true"><span /></div>
                        {(eyebrow || title) && (
                            <div className={`modal-head ${centered ? 'is-centered' : ''}`}>
                                <div>
                                    {eyebrow && <p className={`eyebrow ${centered ? 'no-mark' : ''}`}>{eyebrow}</p>}
                                    <Dialog.Title className="title-lg modal-title">{title}</Dialog.Title>
                                    {subtitle && <p className="modal-subtitle">{subtitle}</p>}
                                </div>
                                <Dialog.Close className="icon-btn sm" aria-label="Close">
                                    <IconX width={16} height={16} />
                                </Dialog.Close>
                            </div>
                        )}
                        {children}
                    </Dialog.Popup>
                </div>
            </Dialog.Portal>
        </Dialog.Root>
    )
}
