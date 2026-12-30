'use client'
import { Toast } from '@base-ui/react/toast'
import { IconCheck, IconX, IconSpark } from './Icons'

// Global Base UI toast manager. Call toast.success/error/info from anywhere.
export const toastManager = Toast.createToastManager()

export const toast = {
    success: (title, description, options) => toastManager.add({ title, description, type: 'success', ...options }),
    error: (title, description, options) => toastManager.add({ title, description, type: 'error', ...options }),
    info: (title, description, options) => toastManager.add({ title, description, type: 'info', ...options }),
}

function ToastList() {
    const { toasts } = Toast.useToastManager()
    return toasts.map((t) => (
        <Toast.Root key={t.id} toast={t} className="toast-root" data-kind={t.type || 'info'}>
            <Toast.Content className="toast-content">
                <span className={`toast-ico ${t.type || 'info'}`} aria-hidden="true">
                    {t.type === 'error'
                        ? <IconX width={15} height={15} />
                        : t.type === 'success'
                            ? <IconCheck width={15} height={15} />
                            : <IconSpark width={15} height={15} />}
                </span>
                <div className="toast-text">
                    <Toast.Title className="toast-title" />
                    <Toast.Description className="toast-desc" />
                </div>
                <Toast.Close className="toast-close" aria-label="Dismiss">
                    <IconX width={13} height={13} />
                </Toast.Close>
            </Toast.Content>
        </Toast.Root>
    ))
}

export default function ToastHost() {
    return (
        <Toast.Provider toastManager={toastManager} timeout={4500} limit={4}>
            <Toast.Portal>
                <Toast.Viewport className="toast-viewport">
                    <ToastList />
                </Toast.Viewport>
            </Toast.Portal>
        </Toast.Provider>
    )
}
