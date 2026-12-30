'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase-browser'
import { Brand, BrandMark } from '@/components/Brand'
import ThemeToggle from '@/components/ThemeToggle'
import {
    IconUser, IconLock, IconEye, IconEyeOff, IconArrowRight,
    IconPass, IconBolt, IconCalendar,
} from '@/components/Icons'

export default function InternLogin() {
    const router = useRouter()
    const [username, setUsername] = useState('')
    const [password, setPassword] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')

    const handleSubmit = async (e) => {
        e.preventDefault()
        setError('')
        if (!username.trim() || !password) {
            setError('Please enter your username and password.')
            return
        }
        setLoading(true)
        try {
            if (!supabase) throw new Error('Database is not configured.')

            const { data, error: dbError } = await supabase
                .from('interns')
                .select('uuid, full_name')
                .eq('username', username.trim().toLowerCase())
                .eq('password', password)
                .single()

            if (dbError || !data) {
                throw new Error('Incorrect username or password.')
            }

            localStorage.setItem('intern_uuid', data.uuid)
            router.push('/intern/dashboard')
        } catch (err) {
            setError(err.message || 'Login failed.')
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
                    <p className="eyebrow">Intern Portal</p>
                    <h2>Your hours,<br /><em>on the record.</em></h2>
                    <p>One pass for every check-in. Present your QR at the admin terminal and watch your OJT progress build in real time.</p>
                </div>
                <div className="auth-features">
                    <div className="auth-feature"><span className="ico"><IconPass width={15} height={15} /></span>Personal QR pass</div>
                    <div className="auth-feature"><span className="ico"><IconBolt width={15} height={15} /></span>Live hour progress</div>
                    <div className="auth-feature"><span className="ico"><IconCalendar width={15} height={15} /></span>Daily logbook</div>
                </div>
                <p className="auth-bottom">Designed and developed by Lou Vincent Baroro</p>
            </aside>

            <main className="auth-main">
                <div className="auth-corner">
                    <ThemeToggle />
                </div>

                <div className="auth-card fade-up">
                    <div className="auth-mobile-brand">
                        <Brand size={40} subtitle="ISUFST Dingle · CICI" />
                    </div>
                    <div className="auth-heading">
                        <p className="eyebrow">Intern Portal</p>
                        <h1>Welcome back.</h1>
                        <p>Sign in to continue tracking your training hours.</p>
                    </div>

                    <form onSubmit={handleSubmit} className="stack gap-2" noValidate>
                        <div className="field">
                            <label className="label" htmlFor="username">Username</label>
                            <div className="input-wrap">
                                <span className="input-ico"><IconUser /></span>
                                <input
                                    id="username"
                                    className="input"
                                    autoFocus
                                    type="text"
                                    value={username}
                                    onChange={(e) => setUsername(e.target.value.replace(/\s/g, ''))}
                                    placeholder="Your username"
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
                                    placeholder="Your password"
                                    autoComplete="current-password"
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
                            {loading ? <><span className="spinner" /> Signing in…</> : <>Sign in <IconArrowRight /></>}
                        </button>
                    </form>

                    <p className="auth-foot">
                        New intern?{' '}
                        <button type="button" className="link-btn" onClick={() => router.push('/intern/register')}>Create your pass</button>
                    </p>

                    <div className="auth-divider">or</div>
                    <p className="auth-foot" style={{ marginTop: 12 }}>
                        <button type="button" className="link-btn" style={{ color: 'var(--text-2)' }} onClick={() => router.push('/admin/login')}>Administrator sign in</button>
                    </p>
                    <div className="auth-note">
                        <span>QR check-in</span>
                        <span>Live hours</span>
                        <span>Daily logbook</span>
                    </div>
                </div>
            </main>
        </div>
    )
}
