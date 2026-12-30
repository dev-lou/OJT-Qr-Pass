'use client'
import { useEffect } from 'react'
import { AlertDialog } from '@base-ui/react/alert-dialog'
import { IconSpark } from './Icons'
import useSwipeDown from '@/utils/useSwipeDown'

// Base UI AlertDialog styled as an OJT Pass confirmation sheet.
export default function ConfirmDialog({
    open,
    onOpenChange,
    title,
    description,
    confirmLabel = 'Confirm',
    cancelLabel = 'Cancel',
    tone = 'primary',
    onConfirm,
}) {
    const close = () => onOpenChange?.(false)
    const swipe = useSwipeDown({ onDismiss: close })

    useEffect(() => {
        if (open) swipe.reset()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open])

    return (
        <AlertDialog.Root open={open} onOpenChange={(next) => onOpenChange?.(next)}>
            <AlertDialog.Portal>
                <AlertDialog.Backdrop className="overlay" />
                <div className="modal-layer">
                    <AlertDialog.Popup
                        className={`modal confirm-modal ${swipe.dragging ? 'is-dragging' : ''}`}
                        style={swipe.style}
                        {...swipe.handlers}
                    >
                        <div className="sheet-grip" aria-hidden="true"><span /></div>
                        <div className="confirm-body">
                            <span className={`confirm-ico ${tone === 'danger' ? 'danger' : ''}`} aria-hidden="true">
                                <IconSpark width={20} height={20} />
                            </span>
                            <AlertDialog.Title className="title-lg confirm-title">{title}</AlertDialog.Title>
                            {description && (
                                <AlertDialog.Description className="sub confirm-desc">{description}</AlertDialog.Description>
                            )}
                        </div>
                        <div className="confirm-actions">
                            <AlertDialog.Close className="btn btn-secondary grow">{cancelLabel}</AlertDialog.Close>
                            <button
                                type="button"
                                className={`btn grow ${tone === 'danger' ? 'btn-danger-solid' : 'btn-primary'}`}
                                onClick={() => onConfirm?.()}
                            >
                                {confirmLabel}
                            </button>
                        </div>
                    </AlertDialog.Popup>
                </div>
            </AlertDialog.Portal>
        </AlertDialog.Root>
    )
}
