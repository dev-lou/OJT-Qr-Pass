'use client'
import { useState } from 'react'
import { Popover } from '@base-ui/react/popover'
import { IconChevronLeft, IconChevronRight, IconChevronDown } from './Icons'

// Month picker built on Base UI Popover. Bottom sheet on phones.
export default function CustomMonthPicker({
    selectedMonth,
    onChange,
    placeholder = 'Select month…',
    align = 'left',
    size = 'default',
}) {
    const [open, setOpen] = useState(false)
    const [pickerYear, setPickerYear] = useState(() => {
        return selectedMonth ? parseInt(selectedMonth.split('-')[0]) : new Date().getFullYear()
    })

    const handleOpenChange = (next) => {
        setOpen(next)
        if (next) setPickerYear(selectedMonth ? parseInt(selectedMonth.split('-')[0]) : new Date().getFullYear())
    }

    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    const now = new Date()
    const nowYear = now.getFullYear()
    const nowMonth = now.getMonth()
    const selYear = selectedMonth ? parseInt(selectedMonth.split('-')[0]) : null
    const selMon = selectedMonth ? parseInt(selectedMonth.split('-')[1]) - 1 : null

    let displayLabel = placeholder
    if (selectedMonth) {
        displayLabel = new Date(`${selectedMonth}-01T12:00:00`).toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })
    }

    const isSmall = size === 'small'

    return (
        <Popover.Root open={open} onOpenChange={handleOpenChange}>
            <Popover.Trigger
                className={`picker-btn ${selectedMonth ? 'has-value' : ''} ${open ? 'active' : ''}`}
                style={isSmall ? { height: 38, fontSize: '0.8rem', padding: '0 11px', borderRadius: 12 } : undefined}
                aria-label="Choose month"
            >
                <span className={selectedMonth ? '' : 'ph'}>{displayLabel}</span>
                <IconChevronDown width={14} height={14} />
            </Popover.Trigger>

            <Popover.Portal>
                <Popover.Backdrop className="sheet-backdrop" />
                <Popover.Positioner
                    side="bottom"
                    align={align === 'right' ? 'end' : 'start'}
                    sideOffset={6}
                    collisionPadding={12}
                    className="picker-positioner"
                >
                    <Popover.Popup className="picker-popup">
                        <div className="picker-nav">
                            <button type="button" className="icon-btn sm" onClick={() => setPickerYear(y => y - 1)} aria-label="Previous year">
                                <IconChevronLeft width={14} height={14} />
                            </button>
                            <span className="picker-title">{pickerYear}</span>
                            <button type="button" className="icon-btn sm" onClick={() => setPickerYear(y => y + 1)} disabled={pickerYear >= nowYear} aria-label="Next year">
                                <IconChevronRight width={14} height={14} />
                            </button>
                        </div>

                        <div className="month-grid">
                            {MONTHS.map((m, idx) => {
                                const isFuture = pickerYear > nowYear || (pickerYear === nowYear && idx > nowMonth)
                                const isSelected = selYear === pickerYear && selMon === idx
                                return (
                                    <button
                                        type="button"
                                        key={m}
                                        disabled={isFuture}
                                        className={`month-cell ${isSelected ? 'selected' : ''}`}
                                        onClick={() => {
                                            const val = `${pickerYear}-${String(idx + 1).padStart(2, '0')}`
                                            onChange(val)
                                            setOpen(false)
                                        }}
                                    >
                                        {m}
                                    </button>
                                )
                            })}
                        </div>

                        <div className="picker-foot">
                            <button type="button" className="link-btn muted-link picker-link" onClick={() => { onChange(''); setOpen(false) }}>
                                Clear
                            </button>
                            <button
                                type="button"
                                className="link-btn picker-link"
                                onClick={() => {
                                    onChange(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`)
                                    setOpen(false)
                                }}
                            >
                                This month
                            </button>
                        </div>
                    </Popover.Popup>
                </Popover.Positioner>
            </Popover.Portal>
        </Popover.Root>
    )
}
