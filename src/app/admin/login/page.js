'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Brand, BrandMark } from '@/components/Brand'
import ThemeToggle from '@/components/ThemeToggle'
import Credit from '@/components/Credit'
import {
    IconMail, IconLock, IconEye, IconEyeOff, IconArrowRight,
    IconScan, IconUsers, IconReport,
} from '@/components/Icons'

export default function AdminLogin() {
    const router = useRouter()
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')

    const handleSubmit = async (e) => {
        e.preventDefault()
        if (!email.trim() || !password) { setError('Please enter your email and password.'); return }
        setLoading(true); setError('')
        try {
            const response = await fetch('/api/admin/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: email.trim(), password })
            })

            const data = await response.json()

            if (!response.ok) {
                throw new Error(data.error || 'Invalid email or password.')
            }

            const session = { id: data.user.id, email: data.user.email }
            sessionStorage.setItem('admin_logged_in', 'true')
            localStorage.setItem('admin_session', JSON.stringify(session))
            router.push('/admin/dashboard')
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
                    <h2>The whole desk,<br /><em>one view.</em></h2>
                    <p>Scan passes, manage interns and export official Daily Time Records — all from a single calm workspace.</p>
                </div>
                <div className="auth-features">
                    <div className="auth-feature"><span className="ico"><IconScan width={15} height={15} /></span>QR scanner</div>
                    <div className="auth-feature"><span className="ico"><IconUsers width={15} height={15} /></span>Intern records</div>
                    <div className="auth-feature"><span className="ico"><IconReport width={15} height={15} /></span>DTR exports</div>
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
                        <h1>Admin console.</h1>
                        <p>Sign in with your administrator email to continue.</p>
                    </div>

                    <form onSubmit={handleSubmit} className="stack gap-2" noValidate>
                        <div className="field">
                            <label className="label" htmlFor="admin-email">Email</label>
                            <div className="input-wrap">
                                <span className="input-ico"><IconMail /></span>
                                <input
                                    id="admin-email"
                                    type="email"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    placeholder="admin@ojt.edu"
                                    className="input"
                                    autoComplete="email"
                                    autoFocus
                                />
                            </div>
                        </div>

                        <div className="field">
                            <label className="label" htmlFor="admin-password">Password</label>
                            <div className="input-wrap has-action">
                                <span className="input-ico"><IconLock /></span>
                                <input
                                    id="admin-password"
                                    type={showPassword ? 'text' : 'password'}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    placeholder="Your password"
                                    className="input"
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
                            {loading ? <><span className="spinner" /> Authenticating…</> : <>Enter workspace <IconArrowRight /></>}
                        </button>
                    </form>

                    <div className="auth-divider">or</div>
                    <p className="auth-foot" style={{ marginTop: 12 }}>
                        <button type="button" className="link-btn" style={{ color: 'var(--text-2)' }} onClick={() => router.push('/intern/login')}>Go to Intern Portal</button>
                    </p>
                </div>
                <div className="auth-mobile-footer"><Credit /></div>
            </main>
        </div>
    )
}
