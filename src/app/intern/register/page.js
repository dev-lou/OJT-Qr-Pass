'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase-browser'
import { Brand, BrandMark } from '@/components/Brand'
import ThemeToggle from '@/components/ThemeToggle'
import Credit from '@/components/Credit'
import {
    IconUser, IconLock, IconEye, IconEyeOff, IconArrowRight, IconSpark,
} from '@/components/Icons'

export default function InternRegister() {
    const router = useRouter()
    const [fullName, setFullName] = useState('')
    const [username, setUsername] = useState('')
    const [password, setPassword] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')

    const handleSubmit = async (e) => {
        e.preventDefault()
        setError('')

        if (!fullName.trim() || !username.trim() || !password) {
            setError('Please fill in all fields.')
            return
        }
        if (username.includes(' ')) {
            setError('Username cannot contain spaces.')
            return
        }
        if (password.length < 4) {
            setError('Password must be at least 4 characters.')
            return
        }

        setLoading(true)
        try {
            if (!supabase) throw new Error('Database is not configured.')

            const { data: existing } = await supabase
                .from('interns')
                .select('id')
                .eq('username', username.trim().toLowerCase())
                .maybeSingle()

            if (existing) throw new Error('Username is already taken.')

            // New interns copy the required hours set for existing interns (set once in Admin -> Required Hours).
            let requiredHours = 600
            try {
                const { data: hourRows } = await supabase
                    .from('interns')
                    .select('required_hours')
                if (hourRows && hourRows.length > 0) {
                    const counts = new Map()
                    hourRows.forEach((row) => {
                        const h = Number(row.required_hours) || 600
                        counts.set(h, (counts.get(h) || 0) + 1)
                    })
                    let best = 600
                    let bestCount = -1
                    counts.forEach((count, h) => {
                        if (count > bestCount) { best = h; bestCount = count }
                    })
                    requiredHours = best
                }
            } catch { /* keep 600 if lookup fails */ }

            const { data, error: dbError } = await supabase
                .from('interns')
                .insert([{
                    full_name: fullName.trim(),
                    username: username.trim().toLowerCase(),
                    password: password,
                    required_hours: requiredHours,
                }])
                .select('uuid')
                .single()

            if (dbError) throw dbError

            localStorage.setItem('intern_uuid', data.uuid)
            router.push('/intern/dashboard')
        } catch (err) {
            setError(err.message || 'Registration failed.')
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="auth">
            <aside className="auth-brand">
                <span className="auth-ring r1" aria-hidden="true" />
                <span className="auth-ring r2" aria-hidden="true" />
                <div className="auth-ghost" aria-hidden="true"><BrandMark size={230} /></div>
                <Brand onDark size={42} subtitle="ISUFST Dingle · CICI" />
                <div className="auth-brand-copy">
                    <h2>Start your<br /><em>OJT record.</em></h2>
                    <p>Create your account once. Your QR pass, daily logbook and rendered hours are ready the moment you sign in.</p>
                </div>
                <div className="auth-features">
                    <div className="auth-feature"><span className="ico"><IconSpark width={15} height={15} /></span>Instant QR pass</div>
                    <div className="auth-feature"><span className="ico"><IconLock width={15} height={15} /></span>Private by default</div>
                </div>
                <Credit />
            </aside>

            <main className="auth-main">
                <div className="auth-corner">
                    <ThemeToggle />
                </div>

                <div className="auth-card fade-up">
                    <div className="auth-mobile-brand">
                        <BrandMark size={36} />
                        <span className="brand-text auth-mobile-title">
                            <span className="brand-name">OJT Pass</span>
                            <span className="brand-sub">ISUFST Dingle · CICI</span>
                        </span>
                        <div className="auth-mobile-toggle"><ThemeToggle /></div>
                    </div>
                    <div className="auth-heading">
                        <h1>Create your pass.</h1>
                        <p>Set up your intern account in a few seconds.</p>
                    </div>

                    <form onSubmit={handleSubmit} className="stack gap-2" noValidate>
                        <div className="field">
                            <label className="label" htmlFor="fullName">Full name</label>
                            <div className="input-wrap">
                                <span className="input-ico"><IconUser /></span>
                                <input
                                    id="fullName"
                                    className="input"
                                    autoFocus
                                    type="text"
                                    value={fullName}
                                    onChange={(e) => setFullName(e.target.value)}
                                    placeholder="e.g. Juan Dela Cruz"
                                    autoComplete="name"
                                />
                            </div>
                        </div>

                        <div className="field">
                            <label className="label" htmlFor="username">Username</label>
                            <div className="input-wrap">
                                <span className="input-ico"><IconUser /></span>
                                <input
                                    id="username"
                                    className="input"
                                    type="text"
                                    value={username}
                                    onChange={(e) => setUsername(e.target.value.replace(/\s/g, ''))}
                                    placeholder="Choose a unique username"
                                    autoCapitalize="none"
                                    autoComplete="username"
                                />
                            </div>
                        </div>

                        <div className="field">
                            <label className="label" htmlFor="password">Password</label>
                            <div className="input-wrap has-action">
                                <span className="input-ico"><IconLock /></span>
                                <input
                                    id="password"
                                    className="input"
                                    type={showPassword ? 'text' : 'password'}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    placeholder="At least 4 characters"
                                    autoComplete="new-password"
                                />
                                <button
                                    type="button"
                                    className="input-action"
                                    onClick={() => setShowPassword(v => !v)}
                                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                                >
                                    {showPassword ? <IconEyeOff /> : <IconEye />}
                                </button>
                            </div>
                        </div>

                        {error && (
                            <div className="alert alert-danger" role="alert">{error}</div>
                        )}

                        <button type="submit" disabled={loading} className="btn btn-primary btn-lg btn-block" style={{ marginTop: 6 }}>
                            {loading ? <><span className="spinner" /> Creating account…</> : <>Create account <IconArrowRight /></>}
                        </button>
                    </form>

                    <p className="auth-foot">
                        Already have an account?{' '}
                        <button type="button" className="link-btn" onClick={() => router.push('/intern/login')}>Sign in</button>
                    </p>
                </div>
                <div className="auth-mobile-footer"><Credit /></div>
            </main>
        </div>
    )
}
