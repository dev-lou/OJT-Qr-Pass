'use client'
import { useState, useEffect, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase-browser'
import { formatManilaTime, formatManilaDate, formatHours, calculateHoursWorked } from '@/utils/time'
import CustomMonthPicker from '@/components/CustomMonthPicker'
import AdminShell from '@/components/AdminShell'
import {
    IconReport, IconUser, IconCalendar, IconSearch, IconX, IconDownload, IconUpload,
} from '@/components/Icons'
import { BAGONG_LOGO_B64 } from '@/utils/logo-bagong'
import { ISUFST_LOGO_B64 } from '@/utils/logo-isufst'

const DTR_PAGE_WIDTH = 780

// ── Late / Undertime thresholds (Manila time, in minutes from midnight) ──
const AM_LATE_AFTER    = 8 * 60       // 8:00 AM
const AM_UT_BEFORE     = 11 * 60 + 30 // 11:30 AM
const PM_LATE_AFTER    = 13 * 60 + 10 // 1:10 PM
const PM_UT_BEFORE     = 17 * 60      // 5:00 PM

function getManilaMinutes(iso) {
    if (!iso) return null
    const d = new Date(iso)
    const h = Number(d.toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' }))
    const m = Number(d.toLocaleString('en-US', { minute: 'numeric', timeZone: 'Asia/Manila' }))
    return h * 60 + m
}

function getRowFlags(row) {
    let isLate = false
    let isUT = false
    // Morning session
    if (row.morning?.time_in) {
        const inMin = getManilaMinutes(row.morning.time_in)
        if (inMin !== null && inMin > AM_LATE_AFTER) isLate = true
    }
    if (row.morning?.time_out) {
        const outMin = getManilaMinutes(row.morning.time_out)
        if (outMin !== null && outMin < AM_UT_BEFORE) isUT = true
    }
    // Afternoon session
    if (row.afternoon?.time_in) {
        const inMin = getManilaMinutes(row.afternoon.time_in)
        if (inMin !== null && inMin > PM_LATE_AFTER) isLate = true
    }
    if (row.afternoon?.time_out) {
        const outMin = getManilaMinutes(row.afternoon.time_out)
        if (outMin !== null && outMin < PM_UT_BEFORE) isUT = true
    }
    return { isLate, isUT }
}

export default function AdminReports() {
    const router = useRouter()
    const printRef = useRef(null)

    const [interns, setInterns] = useState([])
    const [selectedInternId, setSelectedInternId] = useState('')
    const [selectedIntern, setSelectedIntern] = useState(null)
    const [internSearch, setInternSearch] = useState('')
    const [internPickerOpen, setInternPickerOpen] = useState(false)
    const pickerRef = useRef(null)
    const [selectedMonth, setSelectedMonth] = useState(() => {
        const now = new Date()
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    })
    const [dtrRows, setDtrRows] = useState([])
    const [loading, setLoading] = useState(false)
    const [loadingInterns, setLoadingInterns] = useState(true)
    const [menuOpen, setMenuOpen] = useState(false)
    const [isExporting, setIsExporting] = useState(false)
    // DTR preview: the paper stays 780px wide and is scaled down to fit the screen.
    const [previewZoom, setPreviewZoom] = useState('fit')
    const [preview, setPreview] = useState({ scale: 1, height: 0 })
    const dtrStageRef = useRef(null)
    const dtrPageRef = useRef(null)

    useEffect(() => {
        const stage = dtrStageRef.current
        const page = dtrPageRef.current
        if (!stage || !page || dtrRows.length === 0) return undefined
        const measure = () => {
            const pageWidth = page.scrollWidth || DTR_PAGE_WIDTH
            const pageHeight = page.scrollHeight || 0
            const cs = window.getComputedStyle(stage)
            const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0)
            const availWidth = Math.max(120, stage.clientWidth - padX)
            const nextScale = previewZoom === 'fit'
                ? Math.min(1, Math.max(0.2, availWidth / pageWidth))
                : 1
            setPreview((prev) => (
                Math.abs(prev.scale - nextScale) < 0.002 && prev.height === pageHeight
                    ? prev
                    : { scale: nextScale, height: pageHeight }
            ))
        }
        measure()
        const ro = new ResizeObserver(measure)
        ro.observe(stage)
        ro.observe(page)
        window.addEventListener('resize', measure)
        return () => {
            ro.disconnect()
            window.removeEventListener('resize', measure)
        }
    }, [dtrRows, selectedMonth, previewZoom])

    // Auth check
    useEffect(() => {
        const session = localStorage.getItem('admin_session')
        if (!session) router.replace('/admin/login')
    }, [router])

    // Close pickers on outside click
    useEffect(() => {
        const handler = (e) => {
            if (pickerRef.current && !pickerRef.current.contains(e.target)) {
                setInternPickerOpen(false)
            }
        }
        document.addEventListener('mousedown', handler)
        return () => document.removeEventListener('mousedown', handler)
    }, [])

    // Load interns list
    useEffect(() => {
        if (!supabase) return
        supabase.from('interns').select('id, full_name, required_hours').order('full_name')
            .then(({ data }) => {
                setInterns(data || [])
                setLoadingInterns(false)
            })
    }, [])

    const generateDTR = useCallback(async () => {
        if (!selectedInternId || !selectedMonth || !supabase) return
        setLoading(true)

        try {
            // Parse month
            const [year, month] = selectedMonth.split('-').map(Number)
            const startDate = new Date(`${year}-${String(month).padStart(2, '0')}-01T00:00:00+08:00`)
            const endDate = new Date(startDate)
            endDate.setMonth(endDate.getMonth() + 1)

            const intern = interns.find(i => i.id === Number(selectedInternId))
            setSelectedIntern(intern)

            // Fetch attendance for that intern within the month
            const { data: logs } = await supabase
                .from('attendance')
                .select('*')
                .eq('intern_id', selectedInternId)
                .gte('time_in', startDate.toISOString())
                .lt('time_in', endDate.toISOString())
                .order('time_in', { ascending: true })

            // Build DTR: one entry per day (handle multiple sessions in same day)
            const daysInMonth = new Date(year, month, 0).getDate()
            const rows = []

            for (let d = 1; d <= daysInMonth; d++) {
                const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`
                const dayLogs = (logs || []).filter(log => {
                    const localDate = new Date(log.time_in).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
                    return localDate === dateKey
                })

                const date = new Date(`${dateKey}T12:00:00+08:00`)
                const dayName = date.toLocaleDateString('en-PH', { weekday: 'short', timeZone: 'Asia/Manila' })
                const isWeekend = date.getDay() === 0 || date.getDay() === 6

                if (dayLogs.length === 0) {
                    rows.push({ date: dateKey, dayName, isWeekend, morning: null, afternoon: null, hours: 0 })
                } else {
                    // Separate by session (before/after 12 Manila time)
                    const morning = dayLogs.find(l => Number(new Date(l.time_in).toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' })) < 12) || null
                    const afternoon = dayLogs.find(l => Number(new Date(l.time_in).toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' })) >= 12) || null
                    const totalHrs = dayLogs.reduce((sum, log) => {
                        if (!log.time_in || !log.time_out) return sum
                        return sum + calculateHoursWorked(log.time_in, log.time_out)
                    }, 0)
                    rows.push({ date: dateKey, dayName, isWeekend, morning, afternoon, hours: totalHrs })
                }
            }

            setDtrRows(rows)
        } catch (err) {
            console.error('DTR generation error:', err)
        } finally {
            setLoading(false)
        }
    }, [selectedInternId, selectedMonth, interns])

    // Convert raw attendance state into CSV
    const handleExportCSV = async () => {
        if (!selectedMonth) return alert('Please select a month first.')
        setIsExporting(true)
        try {
            const { default: saveAs } = await import('file-saver')
            const [year, month] = selectedMonth.split('-').map(Number)
            const startDate = new Date(`${year}-${String(month).padStart(2, '0')}-01T00:00:00+08:00`)
            const endDate = new Date(startDate)
            endDate.setMonth(endDate.getMonth() + 1)
            
            // Generate full query
            let query = supabase.from('attendance').select('*, interns(full_name)')
                .gte('time_in', startDate.toISOString())
                .lt('time_in', endDate.toISOString())
                .order('time_in', { ascending: true })

            // Filter if an intern is actually selected
            if (selectedInternId) {
                query = query.eq('intern_id', selectedInternId)
            }

            const { data, error } = await query
            if (error) throw error

            if (!data || data.length === 0) {
                alert('No attendance records found for this period.')
                setIsExporting(false)
                return
            }

            // Map and format for CSV
            const csvRows = [
                ['Intern Name', 'Date', 'Morning In', 'Morning Out', 'Afternoon In', 'Afternoon Out', 'Total Hours']
            ]

            // Group by intern and date locally
            const grouped = {}
            data.forEach(log => {
                const name = log.interns?.full_name || 'Unknown'
                const rawDate = new Date(log.time_in)
                const dateStr = rawDate.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
                const key = `${name}_${dateStr}`

                if (!grouped[key]) grouped[key] = { name, dateStr, logs: [] }
                grouped[key].logs.push(log)
            })

            const now = new Date()
            const nowHr = Number(now.toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' }))
            const todayKey = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })

            Object.values(grouped).forEach(group => {
                const dayLogs = group.logs
                const morning = dayLogs.find(l => Number(new Date(l.time_in).toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' })) < 12) || null
                const afternoon = dayLogs.find(l => Number(new Date(l.time_in).toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' })) >= 12) || null
                
                const isPastDay = group.dateStr < todayKey
                const isStaleM = !morning?.time_out && morning?.time_in && (isPastDay || nowHr >= 13)
                const isStaleA = !afternoon?.time_out && afternoon?.time_in && isPastDay

                const mIn = morning?.time_in ? formatManilaTime(morning.time_in) : ''
                const mOut = morning?.time_out ? formatManilaTime(morning.time_out) : (isStaleM ? 'DID NOT TIME OUT' : (morning?.time_in ? 'ACTIVE' : ''))
                const aIn = afternoon?.time_in ? formatManilaTime(afternoon.time_in) : ''
                const aOut = afternoon?.time_out ? formatManilaTime(afternoon.time_out) : (isStaleA ? 'DID NOT TIME OUT' : (afternoon?.time_in ? 'ACTIVE' : ''))
                
                const totalHours = dayLogs.reduce((sum, log) => sum + (log.time_out ? calculateHoursWorked(log.time_in, log.time_out) : 0), 0)

                csvRows.push([
                    `"${group.name}"`, 
                    group.dateStr, 
                    mIn, mOut, aIn, aOut, 
                    totalHours > 0 ? totalHours.toFixed(2) : '0'
                ])
            })

            const csvContent = csvRows.map(e => e.join(",")).join("\n")
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
            saveAs(blob, `Attendance_Export_${selectedMonth}.csv`)

        } catch (error) {
            console.error('Error exporting CSV:', error)
            alert('Failed to export CSV. See console.')
        } finally {
            setIsExporting(false)
        }
    }

    // Generate PDFs for all interns and zip them
    const handleExportZip = async () => {
        if (!selectedMonth) return alert('Please select a month first.')
        setIsExporting(true)
        
        try {
            const [
                { default: JSZip },
                { default: saveAs },
                { default: html2canvas },
                { default: jsPDF },
            ] = await Promise.all([
                import('jszip'),
                import('file-saver'),
                import('html2canvas'),
                import('jspdf'),
            ])
            const [year, month] = selectedMonth.split('-').map(Number)
            const startDate = new Date(`${year}-${String(month).padStart(2, '0')}-01T00:00:00+08:00`)
            const endDate = new Date(startDate)
            endDate.setMonth(endDate.getMonth() + 1)
            const daysInMonth = new Date(year, month, 0).getDate()
            const monthLabelStr = new Date(`${selectedMonth}-01T12:00:00+08:00`).toLocaleDateString('en-PH', { month: 'long', year: 'numeric', timeZone: 'Asia/Manila' })

            // 1. Fetch all attendance for the month
            const { data: logs, error } = await supabase.from('attendance')
                .select('*, interns(id, full_name, required_hours)')
                .gte('time_in', startDate.toISOString())
                .lt('time_in', endDate.toISOString())
                .order('time_in', { ascending: true })
            if (error) throw error

            if (!logs || logs.length === 0) {
                alert('No attendance records found to Zip.')
                setIsExporting(false)
                return
            }

            // 2. Setup Zip
            const zip = new JSZip()
            const folder = zip.folder(`DTR_${selectedMonth}`)

            // 3. Group by intern
            const internMap = {}
            logs.forEach(log => {
                const iId = log.intern_id
                if (!internMap[iId]) {
                    internMap[iId] = {
                        info: log.interns,
                        logs: []
                    }
                }
                internMap[iId].logs.push(log)
            })

            // Base font sizes optimized for 144 DPI scaling
            const FONT_BASE = 14
            
            // Loop through each intern, build their HTML dynamically, and screenshot it
            for (const [internId, data] of Object.entries(internMap)) {
                // Determine rows
                const rows = []
                for (let d = 1; d <= daysInMonth; d++) {
                    const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`
                    const dayLogs = data.logs.filter(l => new Date(l.time_in).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }) === dateKey)
                    const date = new Date(`${dateKey}T12:00:00+08:00`)
                    const isWeekend = date.getDay() === 0 || date.getDay() === 6
                    
                    if (dayLogs.length === 0) {
                        rows.push({ d, dateKey, isWeekend, morning: null, afternoon: null, hours: 0 })
                    } else {
                        const morning = dayLogs.find(l => Number(new Date(l.time_in).toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' })) < 12) || null
                        const afternoon = dayLogs.find(l => Number(new Date(l.time_in).toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' })) >= 12) || null
                        const totalHrs = dayLogs.reduce((sum, log) => sum + (log.time_out ? calculateHoursWorked(log.time_in, log.time_out) : 0), 0)
                        rows.push({ d, dateKey, isWeekend, morning, afternoon, hours: totalHrs })
                    }
                }
                
                const totalMonthHours = rows.reduce((sum, r) => sum + r.hours, 0)
                const daysPresent = rows.filter(r => r.morning || r.afternoon).length

                // Safely build table rows string bypassing React
                const tableRowsHtml = rows.map(row => {
                    const hasAny = row.morning || row.afternoon
                    const bg = row.isWeekend ? (hasAny ? '#fafff8' : '#f7f7f7') : (hasAny ? '#fafff8' : '#fff')
                    const dateStr = new Date(`${row.dateKey}T12:00:00+08:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' })
                    const dayNameStr = new Date(`${row.dateKey}T12:00:00+08:00`).toLocaleDateString('en-PH', { weekday: 'short', timeZone: 'Asia/Manila' })

                    const now = new Date()
                    const nowHr = Number(now.toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' }))
                    const todayKey = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
                    const isPastDay = row.dateKey < todayKey
                    const isStaleM = !row.morning?.time_out && row.morning?.time_in && (isPastDay || nowHr >= 13)
                    const isStaleA = !row.afternoon?.time_out && row.afternoon?.time_in && isPastDay

                    const mIn = row.morning?.time_in ? formatManilaTime(row.morning.time_in) : '—'
                    const mOut = row.morning?.time_out ? formatManilaTime(row.morning.time_out) : (isStaleM ? '<span style="color:#ef4444;font-size:8px">MISSING</span>' : (row.morning?.time_in ? '•' : '—'))
                    const aIn = row.afternoon?.time_in ? formatManilaTime(row.afternoon.time_in) : '—'
                    const aOut = row.afternoon?.time_out ? formatManilaTime(row.afternoon.time_out) : (isStaleA ? '<span style="color:#ef4444;font-size:8px">MISSING</span>' : (row.afternoon?.time_in ? '•' : '—'))
                    const hrStr = row.hours > 0 ? formatHours(row.hours) : '—'
                    const { isLate, isUT } = getRowFlags(row)
                    const mainStatus = (row.morning && row.afternoon) ? '<span style="color:#166534;font-weight:700">FULL</span>' : (hasAny ? '<span style="color:#92400e;font-weight:700">HALF</span>' : '<span style="color:#ccc">ABSENT</span>')
                    const lateTag = isLate ? '<div style="font-size:7px;color:#dc2626;font-weight:700;line-height:1">LATE</div>' : ''
                    const utTag = isUT ? '<div style="font-size:7px;color:#9333ea;font-weight:700;line-height:1">UT</div>' : ''
                    const statusStr = `${mainStatus}${lateTag}${utTag}`
                    
                    return `
                        <tr>
                            <td style="border: 1px solid #bbb; padding: 1px 2px; background:${bg}; font-weight: 600">${dayNameStr}</td>
                            <td style="border: 1px solid #bbb; padding: 1px 2px; background:${bg}">${dateStr}</td>
                            <td style="border: 1px solid #bbb; padding: 1px 2px; background:${bg}; color: ${row.morning?.time_in ? '#166534': ''}">${mIn}</td>
                            <td style="border: 1px solid #bbb; padding: 1px 2px; background:${bg}; color: ${row.morning?.time_out ? '#92400e': ''}">${mOut}</td>
                            <td style="border: 1px solid #bbb; padding: 1px 2px; background:${bg}; color: ${row.afternoon?.time_in ? '#1e40af': ''}">${aIn}</td>
                            <td style="border: 1px solid #bbb; padding: 1px 2px; background:${bg}; color: ${row.afternoon?.time_out ? '#6b21a8': ''}">${aOut}</td>
                            <td style="border: 1px solid #bbb; padding: 1px 2px; background:${bg}; font-weight:700; color:#7B1C1C">${hrStr}</td>
                            <td style="border: 1px solid #bbb; padding: 1px 2px; background:${bg}; font-size:9px">${statusStr}</td>
                        </tr>
                    `
                }).join('')

                // Create ghost element
                const ghostDiv = document.createElement('div')
                // Scale everything up 1.5x for crisper 2D canvas recording
                ghostDiv.style.position = 'fixed'
                ghostDiv.style.top = '-9999px' // Hide offscreen
                ghostDiv.style.left = '0'
                ghostDiv.style.width = '210mm'
                ghostDiv.style.background = 'white'
                ghostDiv.style.color = '#111'
                ghostDiv.style.fontFamily = '"Times New Roman", Times, serif'
                ghostDiv.style.padding = '8mm 0 0 0'
                ghostDiv.style.boxSizing = 'border-box'
                ghostDiv.style.zIndex = '-99'
                ghostDiv.style.fontSize = '8pt'
                
                ghostDiv.innerHTML = `
                    <div style="border-bottom: 2px solid #5B9BD5; padding-bottom: 8px; margin-bottom: 10px; margin-left: 4mm; margin-right: 4mm;">
                        <div style="display: flex; align-items: center; gap: 10px; padding: 0 6mm;">
                            <img src="${ISUFST_LOGO_B64}" style="width: 104px; height: auto; flex-shrink: 0;" />
                            <div style="flex: 1; text-align: center;">
                                <div style="font-size: 10px; color: #444; letter-spacing: 0.06em;">Republic of the Philippines</div>
                                <div style="font-size: 13px; font-weight: 700; color: #0070C0; letter-spacing: 0.02em; text-transform: uppercase; line-height: 1.25;">ILOILO STATE UNIVERSITY OF FISHERIES SCIENCE AND TECHNOLOGY</div>
                                <div style="font-size: 12px; font-weight: 700; color: #111; letter-spacing: 0.02em; margin-top: 1px; font-family: Arial, sans-serif;">COLLEGE OF INFORMATION AND COMMUNICATIONS TECHNOLOGY</div>
                                <div style="font-size: 9px; color: #555; margin-top: 2px;">Dingle, Iloilo / Email: cict_dingle@isufst.edu.ph</div>
                                <div style="font-size: 9px; color: #555;">Website: isufst.edu.ph | Contact No: (033) 337 \u2013 1544 / (+63)9634638274</div>
                            </div>
                            <div style="flex-shrink: 0; text-align: center;">
                                <img src="${BAGONG_LOGO_B64}" style="width: 80px; height: auto;" />
                            </div>
                        </div>
                    </div>
                    <div style="padding: 0 14mm 14mm 14mm;">
                    <div style="text-align: center; margin-bottom: 6px;">
                        <div style="font-size: 14px; font-weight: 800; color: #222; letter-spacing: 0.1em; text-transform: uppercase;">\u2015 Daily Time Record \u2015</div>
                        <div style="font-size: 10px; color: #888; letter-spacing: 0.05em;">On-the-Job Training \u2022 ${monthLabelStr}</div>
                    </div>

                    <div style="display: grid; grid-template-columns: 1fr 1fr; border: 1.5px solid #7B1C1C; margin: 8px 0; background: white;">
                        <div style="padding: 5px 8px; border-right: 1px solid #ccc; border-bottom: 1px solid #ccc;">
                            <div style="font-size: 10px; color: #888; text-transform: uppercase; letter-spacing: 0.05em;">Name of Trainee</div>
                            <div style="font-size: 15px; font-weight: 700; color: #111;">${data.info.full_name}</div>
                        </div>
                        <div style="padding: 5px 8px; border-bottom: 1px solid #ccc;">
                            <div style="font-size: 10px; color: #888; text-transform: uppercase; letter-spacing: 0.05em;">Period Covered</div>
                            <div style="font-size: 15px; font-weight: 700; color: #111;">${monthLabelStr}</div>
                        </div>
                        <div style="padding: 5px 8px; border-right: 1px solid #ccc;">
                            <div style="font-size: 10px; color: #888; text-transform: uppercase; letter-spacing: 0.05em;">Total Days Present</div>
                            <div style="font-size: 15px; font-weight: 700; color: #111;">${daysPresent} days</div>
                        </div>
                        <div style="padding: 5px 8px;">
                            <div style="font-size: 10px; color: #888; text-transform: uppercase; letter-spacing: 0.05em;">Total Hours Rendered</div>
                            <div style="font-size: 15px; font-weight: 700; color: #7B1C1C;">${formatHours(totalMonthHours)} <span style="font-size: 11px; font-weight: 400; color: #666;">/ ${data.info.required_hours}h req</span></div>
                        </div>
                    </div>

                    <table style="width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 8px; text-align: center;">
                        <thead>
                            <tr style="background: #7B1C1C; color: white;">
                                <th style="border: 1px solid #7B1C1C; border-bottom: none; padding: 4px; font-size: 11px; background: #7B1C1C; color: white;">Day</th>
                                <th style="border: 1px solid #7B1C1C; border-bottom: none; padding: 4px; font-size: 11px; width: 60px; background: #7B1C1C; color: white;">Date</th>
                                <th colspan="2" style="border: 1px solid #7B1C1C; padding: 4px; font-size: 11px; color: #fde68a; background: #7B1C1C;">MORNING</th>
                                <th colspan="2" style="border: 1px solid #7B1C1C; padding: 4px; font-size: 11px; color: #93c5fd; background: #7B1C1C;">AFTERNOON</th>
                                <th style="border: 1px solid #7B1C1C; border-bottom: none; padding: 4px; font-size: 11px; background: #7B1C1C; color: white;">Hours</th>
                                <th style="border: 1px solid #7B1C1C; border-bottom: none; padding: 4px; font-size: 11px; background: #7B1C1C; color: white;">Status</th>
                            </tr>
                            <tr style="background: #8B2C2C;">
                                <th style="border: 1px solid #7B1C1C; border-top: none; padding: 0; background: #7B1C1C;"></th>
                                <th style="border: 1px solid #7B1C1C; border-top: none; padding: 0; background: #7B1C1C;"></th>
                                <th style="border: 1px solid #7B1C1C; padding: 4px; font-size: 10px; color: #fde68a; background: #8B2C2C;">In</th>
                                <th style="border: 1px solid #7B1C1C; padding: 4px; font-size: 10px; color: #fde68a; background: #8B2C2C;">Out</th>
                                <th style="border: 1px solid #7B1C1C; padding: 4px; font-size: 10px; color: #93c5fd; background: #8B2C2C;">In</th>
                                <th style="border: 1px solid #7B1C1C; padding: 4px; font-size: 10px; color: #93c5fd; background: #8B2C2C;">Out</th>
                                <th style="border: 1px solid #7B1C1C; border-top: none; padding: 0; background: #7B1C1C;"></th>
                                <th style="border: 1px solid #7B1C1C; border-top: none; padding: 0; background: #7B1C1C;"></th>
                            </tr>
                        </thead>
                        <tbody>${tableRowsHtml}</tbody>
                        <tfoot>
                            <tr style="background: #fef9ed;">
                                <td colspan="6" style="border-top: 2px solid #7B1C1C; padding: 5px; font-weight: 800; text-align: right; font-size: 12px; color: #7B1C1C;">MONTHLY TOTAL:</td>
                                <td style="border-top: 2px solid #7B1C1C; padding: 5px; font-weight: 900; font-size: 14px; color: #7B1C1C;">${formatHours(totalMonthHours)}</td>
                                <td style="border-top: 2px solid #7B1C1C; padding: 5px; font-weight: 700; font-size: 11px; color: #7B1C1C;">${daysPresent}d</td>
                            </tr>
                        </tfoot>
                    </table>

                    <div style="font-size: 11px; color: #444; font-style: italic; padding: 8px 0 0 0; border-top: 1px solid #ddd; margin-top: 4px;">
                        I certify on my honor that the above is a true and correct report of the hours of work performed,
                        record of which was made daily at the time of arrival and departure from office.
                    </div>

                    <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 16px; margin-top: 15px; padding-top: 6px; border-top: 1.5px solid #7B1C1C;">
                        <div style="text-align: center;">
                            <div style="border-bottom: 1px solid #333; margin-bottom: 3px; height: 20px;"></div>
                            <div style="font-size: 11px; font-weight: 700; color: #111;">${data.info.full_name}</div>
                            <div style="font-size: 9px; color: #666;">Signature of Trainee</div>
                        </div>
                        <div style="text-align: center;">
                            <div style="border-bottom: 1px solid #333; margin-bottom: 3px; height: 20px;"></div>
                            <div style="font-size: 11px; font-weight: 700; color: #111;">___________________</div>
                            <div style="font-size: 9px; color: #666;">Immediate Supervisor</div>
                        </div>
                        <div style="text-align: center;">
                            <div style="border-bottom: 1px solid #333; margin-bottom: 3px; height: 20px;"></div>
                            <div style="font-size: 11px; font-weight: 700; color: #111;">___________________</div>
                            <div style="font-size: 9px; color: #666;">OJT Coordinator</div>
                        </div>
                    </div>
                    <div style="text-align: center; margin-top: 12px; padding-top: 6px; border-top: 1.5px solid rgba(123,28,28,0.2); font-size: 9px; color: #888; letter-spacing: 0.05em;">
                        ISUFST Dingle Campus &nbsp;\u2022&nbsp; CICI Department &nbsp;\u2022&nbsp; isufst.edu.ph &nbsp;\u2022&nbsp; OJT Attendance System
                    </div>
                    </div>
                `
                document.body.appendChild(ghostDiv)
                
                // Render Canvas
                const canvas = await html2canvas(ghostDiv, { scale: 2, useCORS: true, logging: false })
                const imgData = canvas.toDataURL('image/jpeg', 0.95)
                
                // Build jsPDF instance
                const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
                
                const pdfWidth = pdf.internal.pageSize.getWidth()
                const imgHeight = (canvas.height * pdfWidth) / canvas.width
                
                pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, imgHeight)
                
                // Add to Zip Buffer
                const safeName = data.info.full_name.replace(/[^a-z0-9]/gi, '_').toLowerCase()
                folder.file(`${safeName}_dtr_${selectedMonth}.pdf`, pdf.output('blob'))
                
                // Cleanup
                document.body.removeChild(ghostDiv)
            }

            // Generate ZIP file and trigger download
            const content = await zip.generateAsync({ type: 'blob' })
            saveAs(content, `ISUFST_DTRs_${selectedMonth}.zip`)

        } catch (error) {
            console.error('Error Zipping PDFs:', error)
            alert('An error occurred during bulk generation. Check console.')
        } finally {
            setIsExporting(false)
        }
    }

    const totalMonthHours = dtrRows.reduce((sum, r) => sum + r.hours, 0)
    const daysPresent = dtrRows.filter(r => r.morning || r.afternoon).length

    const handlePrint = async () => {
        const pageEl = document.querySelector('#print-area .dtr-page')
        if (!pageEl) return
        const stageEl = pageEl.parentElement
        const previewEl = stageEl?.parentElement
        const saved = {
            transform: pageEl.style.transform,
            stageOverflow: stageEl?.style.overflow,
            stageHeight: stageEl?.style.height,
            previewOverflow: previewEl?.style.overflow,
        }
        // Capture the paper at full size, even when the preview is scaled to fit a phone.
        pageEl.style.transform = 'none'
        if (stageEl) { stageEl.style.overflow = 'visible'; stageEl.style.height = 'auto' }
        if (previewEl) previewEl.style.overflow = 'visible'
        try {
            const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
                import('html2canvas'),
                import('jspdf'),
            ])
            const canvas = await html2canvas(pageEl, {
                scale: 2,
                useCORS: true,
                logging: false,
                backgroundColor: '#FFFFFF',
                windowWidth: Math.max(1200, pageEl.scrollWidth + 80),
                windowHeight: Math.max(1600, pageEl.scrollHeight + 80),
            })
            const imgData = canvas.toDataURL('image/jpeg', 0.95)
            const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
            const pdfWidth = pdf.internal.pageSize.getWidth()
            const imgHeight = (canvas.height * pdfWidth) / canvas.width
            pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, imgHeight)
            const safeName = selectedIntern?.full_name?.replace(/[^a-z0-9]/gi, '_').toLowerCase() || 'employee'
            pdf.save(`${safeName}_dtr_${selectedMonth}.pdf`)
        } catch (error) {
            console.error('Error generating PDF:', error)
            alert('Failed to generate PDF.')
        } finally {
            pageEl.style.transform = saved.transform
            if (stageEl) { stageEl.style.overflow = saved.stageOverflow; stageEl.style.height = saved.stageHeight }
            if (previewEl) previewEl.style.overflow = saved.previewOverflow
        }
    }

    const monthLabel = selectedMonth
        ? new Date(`${selectedMonth}-01T12:00:00+08:00`).toLocaleDateString('en-PH', { month: 'long', year: 'numeric', timeZone: 'Asia/Manila' })
        : ''

    return (
        <>
        <AdminShell
            active="reports"
            title="Monthly Reports"
            subtitle="Daily Time Record (DTR) generator and exports"
        >
            {/* Controls */}
            <section className="card card-pad mb-3 fade-up d1 report-controls">
                <div className="report-head mb-2">
                    <h2 className="title-md">Generate &amp; Export DTR</h2>
                    <p className="sub">Choose an intern and a month, then build the record.</p>
                </div>

                <div className="report-form">
                    {/* Intern searchable picker */}
                    <div className="report-field" ref={pickerRef}>
                        <label className="label" style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 7 }}>
                            <IconUser width={12} height={12} /> Intern
                        </label>

                        {selectedInternId && selectedIntern ? (
                            <div className="report-selected">
                                <span className="report-avatar">
                                    {selectedIntern.full_name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}
                                </span>
                                <span className="report-selected-name">{selectedIntern.full_name}</span>
                                <button
                                    type="button"
                                    className="report-clear"
                                    onClick={() => { setSelectedInternId(''); setSelectedIntern(null); setInternSearch(''); setDtrRows([]) }}
                                    aria-label="Clear selected intern"
                                >
                                    <IconX width={15} height={15} />
                                </button>
                            </div>
                        ) : (
                            <>
                                <div className="input-wrap">
                                    <span className="input-ico"><IconSearch /></span>
                                    <input
                                        type="text"
                                        className="input"
                                        placeholder="Search intern name…"
                                        value={internSearch}
                                        autoComplete="off"
                                        onFocus={() => setInternPickerOpen(true)}
                                        onChange={e => { setInternSearch(e.target.value); setInternPickerOpen(true) }}
                                    />
                                </div>
                                {internPickerOpen && (
                                    <div className="intern-picker-popup" role="listbox" aria-label="Interns">
                                        {loadingInterns ? (
                                            <div style={{ padding: 16, display: 'flex', justifyContent: 'center' }}>
                                                <span className="spinner" style={{ color: 'var(--accent)' }} />
                                            </div>
                                        ) : (() => {
                                            const filtered = interns.filter(i => i.full_name.toLowerCase().includes(internSearch.toLowerCase()))
                                            if (filtered.length === 0) {
                                                return <p className="intern-picker-empty">No interns found</p>
                                            }
                                            return filtered.map(intern => (
                                                <button
                                                    key={intern.id}
                                                    type="button"
                                                    role="option"
                                                    aria-selected="false"
                                                    className="intern-picker-option"
                                                    onClick={() => { setSelectedInternId(String(intern.id)); setSelectedIntern(intern); setInternSearch(''); setInternPickerOpen(false) }}
                                                >
                                                    <span className="report-avatar">
                                                        {intern.full_name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}
                                                    </span>
                                                    <span className="intern-picker-copy">
                                                        <span className="intern-picker-name">{intern.full_name}</span>
                                                        <span className="intern-picker-meta">{intern.required_hours || 600}h required</span>
                                                    </span>
                                                </button>
                                            ))
                                        })()}
                                    </div>
                                )}
                            </>
                        )}
                    </div>

                    {/* Month picker */}
                    <div className="report-field">
                        <label className="label" style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 7 }}>
                            <IconCalendar width={12} height={12} /> Month
                        </label>
                        <CustomMonthPicker
                            selectedMonth={selectedMonth}
                            onChange={setSelectedMonth}
                            align="right"
                        />
                    </div>

                    {/* Generate */}
                    <div className="report-generate">
                        <button
                            onClick={generateDTR}
                            disabled={!selectedInternId || !selectedMonth || loading}
                            className="btn btn-primary report-generate-btn"
                            style={{ height: 46 }}
                        >
                            {loading ? <><span className="spinner" /> Generating…</> : <><IconReport /> Generate</>}
                        </button>
                    </div>
                </div>

                {/* Exports */}
                <div className="row wrap gap-1" style={{ marginTop: 14 }}>
                    <button onClick={handleExportCSV} disabled={isExporting} className="btn btn-secondary btn-sm">
                        <IconDownload width={14} height={14} /> Export CSV log
                    </button>
                    <button onClick={handleExportZip} disabled={isExporting} className="btn btn-secondary btn-sm">
                        {isExporting ? <span className="spinner" style={{ width: 14, height: 14 }} /> : <IconUpload width={14} height={14} />}
                        {isExporting ? 'Packaging zip…' : 'Download all DTR (.zip)'}
                    </button>
                </div>
            </section>

            {/* DTR preview */}
            {dtrRows.length > 0 && (
                <div id="print-area" className="fade-up d2">
                    <div className="dtr-preview">
                        <div className="dtr-preview-bar no-print" data-html2canvas-ignore="true">
                            <span className="dtr-preview-label">A4 preview</span>
                            <div className="segmented dtr-zoom-toggle" role="group" aria-label="Preview zoom">
                                <button
                                    type="button"
                                    className={previewZoom === 'fit' ? 'active' : ''}
                                    aria-pressed={previewZoom === 'fit'}
                                    onClick={() => setPreviewZoom('fit')}
                                >
                                    Fit width
                                </button>
                                <button
                                    type="button"
                                    className={previewZoom === 'full' ? 'active' : ''}
                                    aria-pressed={previewZoom === 'full'}
                                    onClick={() => setPreviewZoom('full')}
                                >
                                    Full size
                                </button>
                            </div>
                            <button type="button" className="btn btn-primary btn-sm dtr-preview-download" onClick={handlePrint} disabled={loading}>
                                {loading ? <><span className="spinner" /> Preparing…</> : <><IconDownload width={14} height={14} /> Download PDF</>}
                            </button>
                        </div>
                        <div
                            className={`dtr-stage ${previewZoom === 'fit' ? 'is-fit' : 'is-full'}`}
                            ref={dtrStageRef}
                            style={previewZoom === 'fit' ? { height: Math.ceil(preview.height * preview.scale) + 24 } : undefined}
                        >
                            <div
                                className="dtr-page"
                                ref={dtrPageRef}
                                style={{ transform: previewZoom === 'fit' ? `scale(${preview.scale})` : 'none' }}
                            >
                    <div className="dtr-print-wrapper">
                        {/* Gov header */}
                        <div className="dtr-gov-header">
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', borderBottom: '2px solid #5B9BD5', paddingBottom: 8, marginBottom: 10, marginLeft: '4mm', marginRight: '4mm', paddingLeft: '6mm', paddingRight: '6mm' }}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={ISUFST_LOGO_B64} alt="ISUFST" style={{ width: '6.5rem', height: 'auto', flexShrink: 0 }} />
                                <div style={{ flex: 1, textAlign: 'center' }}>
                                    <div style={{ fontSize: '0.625rem', color: '#444', letterSpacing: '0.06em' }}>Republic of the Philippines</div>
                                    <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#0070C0', letterSpacing: '0.02em', textTransform: 'uppercase', lineHeight: 1.25 }}>ILOILO STATE UNIVERSITY OF FISHERIES SCIENCE AND TECHNOLOGY</div>
                                    <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#111', letterSpacing: '0.02em', marginTop: 1, fontFamily: 'Arial, sans-serif' }}>COLLEGE OF INFORMATION AND COMMUNICATIONS TECHNOLOGY</div>
                                    <div style={{ fontSize: '0.5625rem', color: '#555', marginTop: 2 }}>Dingle, Iloilo / Email: cict_dingle@isufst.edu.ph</div>
                                    <div style={{ fontSize: '0.5625rem', color: '#555' }}>Website: isufst.edu.ph | Contact No: (033) 337 – 1544 / (+63)9634638274</div>
                                </div>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={BAGONG_LOGO_B64} alt="Bagong Pilipinas" style={{ width: '5rem', height: 'auto', flexShrink: 0 }} />
                            </div>
                            <div style={{ textAlign: 'center', marginBottom: 6 }}>
                                <div style={{ fontSize: '0.8125rem', fontWeight: 800, color: '#222', letterSpacing: '0.1em', textTransform: 'uppercase' }}>― Daily Time Record ―</div>
                                <div style={{ fontSize: '0.5625rem', color: '#888', letterSpacing: '0.05em' }}>On-the-Job Training &nbsp;•&nbsp; {monthLabel}</div>
                            </div>
                        </div>

                        <div className="dtr-content-wrapper">
                            {/* Meta */}
                            <div className="dtr-meta-grid">
                                <div className="dtr-meta-cell">
                                    <div className="dtr-meta-label">Name of Trainee</div>
                                    <div className="dtr-meta-value">{selectedIntern?.full_name}</div>
                                </div>
                                <div className="dtr-meta-cell">
                                    <div className="dtr-meta-label">Period Covered</div>
                                    <div className="dtr-meta-value">{monthLabel}</div>
                                </div>
                                <div className="dtr-meta-cell">
                                    <div className="dtr-meta-label">Total Days Present</div>
                                    <div className="dtr-meta-value">{daysPresent} day{daysPresent !== 1 ? 's' : ''}</div>
                                </div>
                                <div className="dtr-meta-cell">
                                    <div className="dtr-meta-label">Total Hours Rendered</div>
                                    <div className="dtr-meta-value gold">{formatHours(totalMonthHours)} <span style={{ fontSize: '0.75rem', fontWeight: 400, opacity: 0.7 }}>/ {selectedIntern?.required_hours || 600}h required</span></div>
                                </div>
                            </div>

                            {/* Table */}
                            <div className="dtr-screen-table-wrap">
                                <div style={{ overflowX: 'auto' }}>
                                    <table className="dtr-table">
                                        <thead>
                                            <tr>
                                                <th style={{ width: '30px', background: '#7B1C1C', color: 'white', borderBottom: 'none' }}>Day</th>
                                                <th style={{ width: '56px', background: '#7B1C1C', color: 'white', borderBottom: 'none' }}>Date</th>
                                                <th colSpan={2} style={{ color: '#fde68a', background: '#7B1C1C' }}>MORNING</th>
                                                <th colSpan={2} style={{ color: '#93c5fd', background: '#7B1C1C' }}>AFTERNOON</th>
                                                <th style={{ width: '56px', background: '#7B1C1C', color: 'white', borderBottom: 'none' }}>Hours</th>
                                                <th style={{ width: '52px', background: '#7B1C1C', color: 'white', borderBottom: 'none' }}>Status</th>
                                            </tr>
                                            <tr>
                                                <th style={{ background: '#7B1C1C', borderTop: 'none' }}></th>
                                                <th style={{ background: '#7B1C1C', borderTop: 'none' }}></th>
                                                <th style={{ background: '#8B2C2C', color: '#fde68a', fontSize: '0.5625rem' }}>In</th>
                                                <th style={{ background: '#8B2C2C', color: '#fde68a', fontSize: '0.5625rem' }}>Out</th>
                                                <th style={{ background: '#8B2C2C', color: '#93c5fd', fontSize: '0.5625rem' }}>In</th>
                                                <th style={{ background: '#8B2C2C', color: '#93c5fd', fontSize: '0.5625rem' }}>Out</th>
                                                <th style={{ background: '#7B1C1C', borderTop: 'none' }}></th>
                                                <th style={{ background: '#7B1C1C', borderTop: 'none' }}></th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(() => {
                                                const now = new Date()
                                                const nowHr = Number(now.toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Manila' }))
                                                const todayKey = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })

                                                return dtrRows.map((row) => {
                                                    const hasAny = row.morning || row.afternoon
                                                    const rowClass = row.isWeekend ? (hasAny ? 'dtr-row-day' : 'dtr-row-weekend') : (hasAny ? 'dtr-row-day' : 'dtr-row-absent')

                                                    const isStaleM = !row.morning?.time_out && row.morning?.time_in && (row.date < todayKey || nowHr >= 13)
                                                    const isStaleA = !row.afternoon?.time_out && row.afternoon?.time_in && row.date < todayKey

                                                    return (
                                                        <tr key={row.date} className={rowClass}>
                                                            <td style={{ fontWeight: 600 }}>{row.dayName}</td>
                                                            <td style={{ fontWeight: hasAny ? 700 : 400, whiteSpace: 'nowrap' }}>
                                                                {new Date(`${row.date}T12:00:00+08:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' })}
                                                            </td>
                                                            <td style={{ color: row.morning?.time_in ? '#166534' : undefined }}>
                                                                {row.morning?.time_in ? formatManilaTime(row.morning.time_in) : '—'}
                                                            </td>
                                                            <td style={{ color: row.morning?.time_out ? '#92400e' : undefined }}>
                                                                {row.morning?.time_out ? formatManilaTime(row.morning.time_out) : isStaleM ? (
                                                                    <span style={{ color: '#ef4444', fontSize: '0.625rem', fontWeight: 700 }}>MISSING</span>
                                                                ) : row.morning?.time_in ? '•' : '—'}
                                                            </td>
                                                            <td style={{ color: row.afternoon?.time_in ? '#1e40af' : undefined }}>
                                                                {row.afternoon?.time_in ? formatManilaTime(row.afternoon.time_in) : '—'}
                                                            </td>
                                                            <td style={{ color: row.afternoon?.time_out ? '#6b21a8' : undefined }}>
                                                                {row.afternoon?.time_out ? formatManilaTime(row.afternoon.time_out) : isStaleA ? (
                                                                    <span style={{ color: '#ef4444', fontSize: '0.625rem', fontWeight: 700 }}>MISSING</span>
                                                                ) : row.afternoon?.time_in ? '•' : '—'}
                                                            </td>
                                                            <td style={{ fontWeight: 700, color: row.hours > 0 ? '#7B1C1C' : undefined }}>
                                                                {row.hours > 0 ? formatHours(row.hours) : '—'}
                                                            </td>
                                                            <td style={{ textAlign: 'center', fontWeight: 700, fontSize: '0.75rem' }}>
                                                                {row.morning && row.afternoon ? (
                                                                    <span style={{ fontSize: '0.5625rem', fontWeight: 700, color: '#166534' }}>FULL</span>
                                                                ) : hasAny ? (
                                                                    <span style={{ fontSize: '0.5625rem', fontWeight: 700, color: '#92400e' }}>HALF</span>
                                                                ) : (
                                                                    <span style={{ fontSize: '0.5625rem', color: '#ccc' }}>ABSENT</span>
                                                                )}
                                                                {(() => {
                                                                    const { isLate, isUT } = getRowFlags(row)
                                                                    return (
                                                                        <>
                                                                            {isLate && <div style={{ fontSize: '0.5rem', color: '#dc2626', fontWeight: 700, lineHeight: 1 }}>LATE</div>}
                                                                            {isUT && <div style={{ fontSize: '0.5rem', color: '#9333ea', fontWeight: 700, lineHeight: 1 }}>UT</div>}
                                                                        </>
                                                                    )
                                                                })()}
                                                            </td>
                                                        </tr>
                                                    )
                                                })
                                            })()}
                                        </tbody>
                                        <tfoot>
                                            <tr>
                                                <td colSpan={6} style={{ fontWeight: 800, textAlign: 'right', fontSize: '0.8125rem' }}>MONTHLY TOTAL:</td>
                                                <td style={{ fontWeight: 900, textAlign: 'center', fontSize: '1rem' }}>{formatHours(totalMonthHours)}</td>
                                                <td style={{ textAlign: 'center', fontWeight: 700, fontSize: '0.75rem' }}>{daysPresent}d</td>
                                            </tr>
                                        </tfoot>
                                    </table>
                                </div>

                                <div className="dtr-cert-block">
                                    I certify on my honor that the above is a true and correct report of the hours of work performed,
                                    record of which was made daily at the time of arrival and departure from office.
                                </div>

                                <div className="dtr-sig-grid">
                                    <div className="dtr-sig-block">
                                        <div className="dtr-sig-line"></div>
                                        <div className="dtr-sig-name">{selectedIntern?.full_name}</div>
                                        <div className="dtr-sig-label">Signature of Trainee</div>
                                    </div>
                                    <div className="dtr-sig-block">
                                        <div className="dtr-sig-line"></div>
                                        <div className="dtr-sig-name">___________________</div>
                                        <div className="dtr-sig-label">Immediate Supervisor</div>
                                    </div>
                                    <div className="dtr-sig-block">
                                        <div className="dtr-sig-line"></div>
                                        <div className="dtr-sig-name">___________________</div>
                                        <div className="dtr-sig-label">OJT Coordinator</div>
                                    </div>
                                </div>

                                <div className="dtr-print-footer">
                                    ISUFST Dingle Campus &nbsp;•&nbsp; CICI Department &nbsp;•&nbsp; isufst.edu.ph &nbsp;•&nbsp; OJT Attendance System
                                </div>
                            </div>

                        </div>
                            </div>
                        </div>
                    </div>
                </div>
                </div>
            )}

            {/* Empty state */}
            {dtrRows.length === 0 && !loading && (
                <div className="card empty fade-up d2">
                    <div className="empty-ico"><IconReport width={24} height={24} /></div>
                    <h3 className="title-md" style={{ marginTop: 4 }}>No report generated yet</h3>
                    <p>Select an intern and a month above, then click Generate.</p>
                </div>
            )}
        </AdminShell>
        </>
    )
}
