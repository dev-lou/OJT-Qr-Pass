'use client'
import { useEffect, useState, useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import Swal from 'sweetalert2'
import { supabase } from '@/lib/supabase-browser'
import AdminShell from '@/components/AdminShell'
import { toast } from '@/components/Toast'
import { swalTheme } from '@/utils/swal-configs'
import { IconClock, IconUsers } from '@/components/Icons'

function mostCommonHours(list) {
    if (!list.length) return 600
    const counts = new Map()
    list.forEach((i) => {
        const h = Number(i.required_hours) || 600
        counts.set(h, (counts.get(h) || 0) + 1)
    })
    let best = 600
    let bestCount = -1
    counts.forEach((n, h) => {
        if (n > bestCount) { best = h; bestCount = n }
    })
    return best
}

export default function AdminRequiredHours() {
    const router = useRouter()
    const [isAdmin, setIsAdmin] = useState(false)
    const [interns, setInterns] = useState([])
    const [loading, setLoading] = useState(true)
    const [value, setValue] = useState('')
    const [saving, setSaving] = useState(false)

    useEffect(() => {
        const adminLoggedIn = sessionStorage.getItem('admin_logged_in') === 'true'
        if (!adminLoggedIn) {
            router.replace('/admin/login')
            return
        }
        setIsAdmin(true)
    }, [router])

    const load = useCallback(async () => {
        if (!supabase) { setLoading(false); return }
        setLoading(true)
        try {
            const { data, error } = await supabase
                .from('interns')
                .select('id, full_name, required_hours')
                .order('full_name')
            if (error) throw error
            const list = data || []
            setInterns(list)
            setValue((prev) => prev || String(mostCommonHours(list)))
        } catch (err) {
            toast.error('Could not load interns', err?.message || 'Try again.')
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        if (isAdmin) load()
    }, [isAdmin, load])

    const uniqueValues = useMemo(() => {
        const set = new Set(interns.map((i) => Number(i.required_hours) || 600))
        return [...set]
    }, [interns])
    const allSame = uniqueValues.length <= 1
    const currentValue = uniqueValues[0] ?? 600

    const hrs = parseInt(value, 10)
    const valid = Number.isFinite(hrs) && hrs >= 1 && hrs <= 5000
    const unchanged = allSame && valid && hrs === currentValue

    const applyAll = async () => {
        if (!supabase || !valid || saving || interns.length === 0) return
        const ids = interns.map((i) => i.id)
        const result = await Swal.fire({
            ...swalTheme,
            icon: 'question',
            title: 'Apply to all interns?',
            text: `Set ${hrs} required hours for all ${ids.length} intern${ids.length === 1 ? '' : 's'}? This replaces their current values.`,
            showCancelButton: true,
            confirmButtonText: 'Yes, apply',
            cancelButtonText: 'Cancel',
        })
        if (!result.isConfirmed) return

        setSaving(true)
        try {
            const { error } = await supabase
                .from('interns')
                .update({ required_hours: hrs })
                .in('id', ids)
            if (error) throw error
            setInterns((prev) => prev.map((i) => ({ ...i, required_hours: hrs })))
            toast.success('Required hours updated', `All ${ids.length} intern${ids.length === 1 ? '' : 's'} now need ${hrs} hours.`)
        } catch (err) {
            toast.error('Save failed', err?.message || 'Could not update required hours.')
        } finally {
            setSaving(false)
        }
    }

    if (!isAdmin) return null

    return (
        <AdminShell
            active="hours"
            title="Required Hours"
            subtitle="One setting for every intern"
            maxWidth={680}
        >
            <div className="stack gap-2 hours-page">
                <section className="card card-pad fade-up">
                    <div className="hours-status">
                        <span className="hours-status-ico"><IconClock width={20} height={20} /></span>
                        <div>
                            <p className="hours-status-title">
                                {loading
                                    ? 'Checking interns…'
                                    : interns.length === 0
                                        ? 'No interns yet'
                                        : allSame
                                            ? `Every intern needs ${currentValue} hours`
                                            : `Mixed values: ${uniqueValues.map((h) => `${h}h`).join(', ')}`}
                            </p>
                            <p className="sub" style={{ fontSize: '0.78rem' }}>
                                {interns.length === 0
                                    ? 'New sign-ups start with 600 hours until you set a value here.'
                                    : `${interns.length} intern${interns.length === 1 ? '' : 's'} on record. Saving updates all of them at once, and new sign-ups follow the same value automatically.`}
                            </p>
                        </div>
                    </div>
                </section>

                <section className="card card-pad fade-up d1">
                    <div className="field">
                        <label className="label" htmlFor="required-hours-all">Required OJT hours</label>
                        <input
                            id="required-hours-all"
                            className="input hours-input"
                            type="number"
                            inputMode="numeric"
                            min="1"
                            max="5000"
                            placeholder="600"
                            value={value}
                            onChange={(e) => setValue(e.target.value)}
                            disabled={loading || saving}
                        />
                        <p className="hours-hint">Total hours needed to finish the OJT, for example 600. This value is used for every intern.</p>
                    </div>
                    <button
                        type="button"
                        className="btn btn-primary btn-lg btn-block hours-save"
                        onClick={applyAll}
                        disabled={!valid || unchanged || saving || loading || interns.length === 0}
                    >
                        {saving
                            ? <><span className="spinner" /> Applying…</>
                            : <><IconUsers width={17} height={17} /> Apply to all{interns.length > 0 ? ` (${interns.length})` : ''}</>}
                    </button>
                </section>
            </div>
        </AdminShell>
    )
}
