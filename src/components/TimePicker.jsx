'use client'
import { useState, useEffect, useRef } from 'react'
import { Popover } from '@base-ui/react/popover'
import { IconClock } from './Icons'

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1)
const MINUTES = Array.from({ length: 60 }, (_, i) => i)

function parse(value) {
    if (!value || !/^\d{1,2}:\d{2}/.test(value)) return { h: 8, m: 0, p: 'AM' }
    const [hh, mm] = value.slice(0, 5).split(':').map(Number)
    return { h: (hh % 12) || 12, m: mm, p: hh >= 12 ? 'PM' : 'AM' }
}

function to24(h, m, p) {
    let hh = h % 12
    if (p === 'PM') hh += 12
    return `${String(hh).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

function labelOf(h, m, p) {
    return `${h}:${String(m).padStart(2, '0')} ${p}`
}

// Custom time picker built on Base UI Popover: scrollable hour + minute
// columns and an AM/PM switch, themed like the calendar picker.
export default function TimePicker({ value, onChange, placeholder = 'Select time', size = 'default', align = 'left' }) {
    const [open, setOpen] = useState(false)
    const [h, setH] = useState(8)
    const [m, setM] = useState(0)
    const [p, setP] = useState('AM')
    const hourRef = useRef(null)
    const minRef = useRef(null)

    useEffect(() => {
        if (!open) return
        const v = parse(value)
        setH(v.h)
        setM(v.m)
        setP(v.p)
    }, [open, value])

    useEffect(() => {
        if (!open) return
        hourRef.current?.querySelector('.selected')?.scrollIntoView({ block: 'center' })
        minRef.current?.querySelector('.selected')?.scrollIntoView({ block: 'center' })
    }, [open, h, m, p])

    const commit = () => {
        onChange(to24(h, m, p))
        setOpen(false)
    }

    const isSmall = size === 'small'

    return (
        <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger
                className={`picker-btn time-trigger ${value ? 'has-value' : ''} ${open ? 'active' : ''}`}
                style={isSmall ? { height: 38, fontSize: '0.8rem', padding: '0 11px', borderRadius: 12 } : undefined}
                aria-label="Choose time"
            >
                <span className={value ? 'mono' : 'ph'}>{value ? labelOf(parse(value).h, parse(value).m, parse(value).p) : placeholder}</span>
                <IconClock width={14} height={14} />
            </Popover.Trigger>
            <Popover.Portal>
                <Popover.Backdrop className="sheet-backdrop" />
                <Popover.Positioner
                    side="bottom"
                    align={align === 'right' ? 'end' : 'start'}
                    sideOffset={6}
                    collisionPadding={12}
                    className="time-positioner"
                >
                    <Popover.Popup className="time-popup">
                        <div className="time-head">
                            <div>
                                <p className="eyebrow">Time</p>
                                <p className="time-preview">{labelOf(h, m, p)}</p>
                            </div>
                            <div className="segmented time-period">
                                {['AM', 'PM'].map(per => (
                                    <button
                                        key={per}
                                        type="button"
                                        className={p === per ? 'active' : ''}
                                        data-pressed={p === per ? '' : undefined}
                                        onClick={() => setP(per)}
                                    >
                                        {per}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="time-cols">
                            <div className="time-col" ref={hourRef} role="listbox" aria-label="Hour">
                                {HOURS.map(hh => (
                                    <button
                                        key={hh}
                                        type="button"
                                        role="option"
                                        aria-selected={hh === h}
                                        className={`time-opt ${hh === h ? 'selected' : ''}`}
                                        onClick={() => setH(hh)}
                                    >
                                        {hh}
                                    </button>
                                ))}
                            </div>
                            <span className="time-sep" aria-hidden="true">:</span>
                            <div className="time-col" ref={minRef} role="listbox" aria-label="Minute">
                                {MINUTES.map(mm => (
                                    <button
                                        key={mm}
                                        type="button"
                                        role="option"
                                        aria-selected={mm === m}
                                        className={`time-opt ${mm === m ? 'selected' : ''}`}
                                        onClick={() => setM(mm)}
                                    >
                                        {String(mm).padStart(2, '0')}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="picker-foot">
                            <button
                                type="button"
                                className="link-btn muted-link"
                                onClick={() => { onChange(''); setOpen(false) }}
                            >
                                Clear
                            </button>
                            <button type="button" className="btn btn-primary btn-sm" onClick={commit}>
                                Set time
                            </button>
                        </div>
                    </Popover.Popup>
                </Popover.Positioner>
            </Popover.Portal>
        </Popover.Root>
    )
}
