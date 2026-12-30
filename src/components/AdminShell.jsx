'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Brand } from './Brand'
import ThemeToggle from './ThemeToggle'
import {
  IconDashboard, IconScan, IconUsers, IconReport, IconIdCard,
  IconLogout, IconPass,
} from './Icons'

const NAV = [
  { key: 'dashboard', label: 'Overview', path: '/admin/dashboard', Icon: IconDashboard },
  { key: 'scanner', label: 'QR Scanner', path: '/admin/scanner', Icon: IconScan },
  { key: 'interns', label: 'Interns', path: '/admin/interns', Icon: IconUsers },
  { key: 'reports', label: 'Reports', path: '/admin/reports', Icon: IconReport },
  { key: 'ids', label: 'ID Cards', path: '/admin/ids', Icon: IconIdCard },
]

export default function AdminShell({ active, title, subtitle, actions, children, maxWidth }) {
  const router = useRouter()
  const [adminEmail, setAdminEmail] = useState('')
  const [ready, setReady] = useState(false)

  useEffect(() => {
    try {
      const raw = localStorage.getItem('admin_session')
      if (raw) setAdminEmail(JSON.parse(raw)?.email || '')
    } catch (e) { /* ignore */ }
    setReady(true)
  }, [])

  const go = (path) => router.push(path)
  const signOut = () => {
    localStorage.removeItem('admin_session')
    sessionStorage.removeItem('admin_logged_in')
    router.push('/admin/login')
  }

  return (
    <div className="app">
      <div className="shell">
        <aside className="sidebar">
          <div className="sidebar-brand">
            <Brand />
          </div>

          <div>
            <div className="nav-group-label">Workspace</div>
            <nav className="nav" aria-label="Admin">
              {NAV.map(({ key, label, path, Icon }) => (
                <button
                  key={key}
                  className={`nav-item ${active === key ? 'active' : ''}`}
                  onClick={() => go(path)}
                  aria-current={active === key ? 'page' : undefined}
                >
                  <Icon />
                  {label}
                </button>
              ))}
            </nav>
          </div>

          <div className="sidebar-foot">
            <div className="row-between" style={{ padding: '4px 10px 8px' }}>
              <span className="sub" style={{ fontSize: '0.75rem' }}>Appearance</span>
              <ThemeToggle />
            </div>
            <button className="nav-item" onClick={() => go('/intern/login')}>
              <IconPass />
              Intern Portal
            </button>
            <button className="nav-item danger" onClick={signOut}>
              <IconLogout />
              Sign Out
            </button>
            {ready && adminEmail && (
              <div style={{ padding: '10px 12px 2px', fontSize: '0.68rem', color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {adminEmail}
              </div>
            )}
          </div>
        </aside>

        <div className="main">
          <header className="topbar">
            <div className="topbar-brand-mobile">
              <Brand size={34} subtitle="Admin" />
            </div>
            <div className="topbar-title">
              <h1>{title}</h1>
              {subtitle && <p>{subtitle}</p>}
            </div>
            <div className="topbar-actions">
              {actions}
              <ThemeToggle className="hide-mobile" />
              <button className="icon-btn hide-mobile" onClick={signOut} aria-label="Sign out" title="Sign out">
                <IconLogout />
              </button>
            </div>
          </header>

          <main className="content" style={maxWidth ? { maxWidth } : undefined}>
            {children}
          </main>
        </div>
      </div>

      <nav className="mobile-nav" aria-label="Admin mobile">
        {NAV.map(({ key, label, path, Icon }) => (
          <button
            key={key}
            className={`mobile-nav-item ${active === key ? 'active' : ''}`}
            onClick={() => go(path)}
            aria-current={active === key ? 'page' : undefined}
          >
            <Icon width={19} height={19} />
            {label === 'ID Cards' ? 'IDs' : label === 'QR Scanner' ? 'Scan' : label === 'Overview' ? 'Home' : label}
          </button>
        ))}
      </nav>
    </div>
  )
}
