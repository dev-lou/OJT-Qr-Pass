// ─── SweetAlert2 Configurations (theme-aware) ────────────────────────────────
import { escapeHtml } from './debounce'

const BASE_POPUP = {
    background: 'var(--surface-solid)',
    color: 'var(--text)',
    backdrop: 'var(--overlay)',
    padding: '1.4rem',
    allowOutsideClick: false,
    customClass: {
        popup: 'ojt-swal',
        confirmButton: 'ojt-swal-confirm',
        cancelButton: 'ojt-swal-cancel',
    },
    buttonsStyling: false,
}

const title = (text) =>
    `<span style="color: var(--text); font-weight: 700; font-size: 1.2rem; letter-spacing: -0.02em;">${text}</span>`

const body = (inner) =>
    `<div style="color: var(--text-2); font-size: 0.9rem; line-height: 1.55; text-align: left;">${inner}</div>`

const nameTag = (name) =>
    `<div style="font-family: var(--font-display); font-size: 1.05rem; font-weight: 700; letter-spacing: -0.02em; color: var(--text); margin-bottom: 0.3rem;">${escapeHtml(name)}</div>`

const line = (label, value, color) =>
    `<div><span style="color: var(--muted);">${label}:</span> <span style="font-weight: 700; color: ${color};">${value}</span></div>`

/** Green ✓ — User Successfully Scanned */
export function successScanAlert(name, action = 'Check-in') {
    return {
        ...BASE_POPUP,
        icon: 'success',
        title: title('User successfully scanned'),
        html: body(
            nameTag(name) +
            line('Action', action, 'var(--text)') +
            line('Status', 'Saved to database', 'var(--success)')
        ),
        confirmButtonText: 'Scan next',
        customClass: { ...BASE_POPUP.customClass, confirmButton: 'ojt-swal-confirm success' },
    }
}

/** Yellow — Already checked in today */
export function duplicateAlert(name) {
    return {
        ...BASE_POPUP,
        icon: 'warning',
        title: title('Already checked in today'),
        html: body(nameTag(name) + line('Details', 'This intern is already checked in for today.', 'var(--warning)')),
        confirmButtonText: 'Scan next',
    }
}

/** Yellow — Already checked out today */
export function alreadyCheckedOutAlert(name) {
    return {
        ...BASE_POPUP,
        icon: 'warning',
        title: title('Already checked out today'),
        html: body(nameTag(name) + line('Details', 'This intern already completed check-out for today.', 'var(--warning)')),
        confirmButtonText: 'Scan next',
    }
}

/** Yellow — No active check-in found */
export function notCheckedInAlert(name) {
    return {
        ...BASE_POPUP,
        icon: 'warning',
        title: title('No active check-in found'),
        html: body(nameTag(name) + line('Details', 'Check-in is required before check-out.', 'var(--warning)')),
        confirmButtonText: 'Scan next',
    }
}

/** Orange — Save failed / queued for retry */
export function errorSaveAlert(name) {
    return {
        ...BASE_POPUP,
        icon: 'info',
        title: title('Save failed — queued for retry'),
        html: body(nameTag(name) + line('Status', 'Database error — saved to retry queue.', 'var(--warning)')),
        confirmButtonText: 'Scan next',
    }
}

/** Red — Invalid QR code */
export function invalidQrAlert() {
    return {
        ...BASE_POPUP,
        icon: 'error',
        title: title('Invalid QR code'),
        html: body('This is not a valid attendance QR code.'),
        confirmButtonText: 'Scan next',
        customClass: { ...BASE_POPUP.customClass, confirmButton: 'ojt-swal-confirm danger' },
    }
}

/** Red — Intern not found */
export function notFoundAlert() {
    return {
        ...BASE_POPUP,
        icon: 'error',
        title: title('Intern not found'),
        html: body('Please verify that this QR is registered in the attendance system.'),
        confirmButtonText: 'Scan next',
        customClass: { ...BASE_POPUP.customClass, confirmButton: 'ojt-swal-confirm danger' },
    }
}

/** Red — Delete Confirmation */
export function confirmDeleteAlert(name) {
    return {
        ...BASE_POPUP,
        title: title(`Delete ${escapeHtml(name)}?`),
        html: body(`<span style="color: var(--danger); font-weight: 700;">Warning:</span> This action cannot be undone. All related records will be permanently removed.`),
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Yes, delete it',
        cancelButtonText: 'Cancel',
        customClass: { ...BASE_POPUP.customClass, confirmButton: 'ojt-swal-confirm danger' },
    }
}

/** Update Confirmation */
export function confirmUpdateAlert(name, item = 'record') {
    return {
        ...BASE_POPUP,
        title: title(`Update ${item}?`),
        html: body(`Save changes to <span style="color: var(--accent); font-weight: 700;">${escapeHtml(name)}</span>?`),
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Yes, update it',
        cancelButtonText: 'Cancel',
    }
}

/** Generic Action Confirmation */
export function confirmActionAlert(titleText, text, confirmText = 'Yes, proceed', icon = 'question') {
    return {
        ...BASE_POPUP,
        title: title(titleText),
        html: body(text),
        icon,
        showCancelButton: true,
        confirmButtonText: confirmText,
        cancelButtonText: 'Cancel',
        customClass: {
            ...BASE_POPUP.customClass,
            confirmButton: icon === 'error' || icon === 'warning' ? 'ojt-swal-confirm danger' : 'ojt-swal-confirm',
        },
    }
}

/** Shared theme for ad-hoc Swal.fire() calls */
export const swalTheme = {
    background: 'var(--surface-solid)',
    color: 'var(--text)',
    confirmButtonColor: 'var(--accent-solid)',
    customClass: { popup: 'ojt-swal', confirmButton: 'ojt-swal-confirm', cancelButton: 'ojt-swal-cancel' },
    buttonsStyling: false,
}
