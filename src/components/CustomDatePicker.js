'use client'
import { useState } from 'react'
import { Popover } from '@base-ui/react/popover'
import { IconChevronLeft, IconChevronRight, IconChevronDown } from './Icons'

// Calendar date picker built on Base UI Popover. Bottom sheet on phones.
export default function CustomDatePicker({
    selectedDate,
    onChange,
    placeholder = 'Select date…',
    align = 'left',
    size = 'default',
}) {
    const [open, setOpen] = useState(false)
    const [viewDate, setViewDate] = useState(() => selectedDate ? new Date(`${selectedDate}T12:00:00`) : new Date())

    const handleOpenChange = (next) => {
        setOpen(next)
        if (next) setViewDate(selectedDate ? new Date(`${selectedDate}T12:00:00`) : new Date())
    }

    const handlePrevMonth = () => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1))
    const handleNextMonth = () => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1))

    let displayLabel = placeholder
    if (selectedDate) {
        displayLabel = new Date(`${selectedDate}T12:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
    }

    const isSmall = size === 'small'
    const currentYear = viewDate.getFullYear()
    const currentMonth = viewDate.getMonth()
    const firstDayOfMonth = new Date(currentYear, currentMonth, 1).getDay()
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate()

    const today = new Date()
    const isToday = (d) => today.getDate() === d && today.getMonth() === currentMonth && today.getFullYear() === currentYear

    const selDateObj = selectedDate ? new Date(`${selectedDate}T12:00:00`) : null
    const isSelected = (d) => selDateObj && selDateObj.getDate() === d && selDateObj.getMonth() === currentMonth && selDateObj.getFullYear() === currentYear

    const days = []
    for (let i = 0; i < firstDayOfMonth; i++) days.push(null)
    for (let i = 1; i <= daysInMonth; i++) days.push(i)

    return (
        <Popover.Root open={open} onOpenChange={handleOpenChange}>
            <Popover.Trigger
                className={`picker-btn ${selectedDate ? 'has-value' : ''} ${open ? 'active' : ''}`}
                style={isSmall ? { height: 38, fontSize: '0.8rem', padding: '0 11px', borderRadius: 12 } : undefined}
                aria-label="Choose date"
            >
                <span className={selectedDate ? '' : 'ph'}>{displayLabel}</span>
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
                            <button type="button" className="icon-btn sm" onClick={handlePrevMonth} aria-label="Previous month">
                                <IconChevronLeft width={14} height={14} />
                            </button>
                            <span className="picker-title">
                                {viewDate.toLocaleString('default', { month: 'long' })} {viewDate.getFullYear()}
                            </span>
                            <button type="button" className="icon-btn sm" onClick={handleNextMonth} aria-label="Next month">
                                <IconChevronRight width={14} height={14} />
                            </button>
                        </div>

                        <div className="cal-grid" style={{ marginBottom: 4 }}>
                            {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(d => (
                                <div key={d} className="cal-dow">{d}</div>
                            ))}
                        </div>

                        <div className="cal-grid">
                            {days.map((day, idx) => {
                                if (!day) return <div key={`empty-${idx}`} />
                                const active = isSelected(day)
                                const current = isToday(day)
                                return (
                                    <button
                                        type="button"
                                        key={day}
                                        className={`cal-day ${active ? 'selected' : ''} ${current ? 'today' : ''}`}
                                        onClick={() => {
                                            const y = viewDate.getFullYear()
                                            const m = String(viewDate.getMonth() + 1).padStart(2, '0')
                                            const d = String(day).padStart(2, '0')
                                            onChange(`${y}-${m}-${d}`)
                                            setOpen(false)
                                        }}
                                    >
                                        {day}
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
                                    const t = new Date()
                                    const y = t.getFullYear()
                                    const m = String(t.getMonth() + 1).padStart(2, '0')
                                    const d = String(t.getDate()).padStart(2, '0')
                                    onChange(`${y}-${m}-${d}`)
                                    setOpen(false)
                                }}
                            >
                                Today
                            </button>
                        </div>
                    </Popover.Popup>
                </Popover.Positioner>
            </Popover.Portal>
        </Popover.Root>
    )
}
