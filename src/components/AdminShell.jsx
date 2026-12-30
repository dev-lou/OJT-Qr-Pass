'use client'
import { useEffect, useState } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { Brand, BrandMark } from './Brand'
import ThemeToggle from './ThemeToggle'
import {
  IconDashboard, IconScan, IconUsers, IconReport, IconIdCard,
  IconLogout, IconPass, IconUpload, IconClock,
} from './Icons'
import { getQueueCount, migrateLegacyQueue, subscribeQueue } from '@/utils/scanQueue'

const NAV = [
  { key: 'dashboard', label: 'Overview', path: '/admin/dashboard', Icon: IconDashboard },
  { key: 'scanner', label: 'QR Scanner', path: '/admin/scanner', Icon: IconScan },
  { key: 'interns', label: 'Interns', path: '/admin/interns', Icon: IconUsers },
  { key: 'queue', label: 'Offline Queue', short: 'Queue', path: '/admin/queue', Icon: IconUpload },
  { key: 'hours', label: 'Required Hours', path: '/admin/required-hours', Icon: IconClock },
  { key: 'reports', label: 'Reports', path: '/admin/reports', Icon: IconReport },
  { key: 'ids', label: 'ID Cards', path: '/admin/ids', Icon: IconIdCard },
]

const NAV_GROUPS = [
  { label: 'Workspace', keys: ['dashboard', 'scanner', 'interns', 'queue'] },
  { label: 'Manage', keys: ['hours', 'reports', 'ids'] },
]

function MoreIcon(props) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <circle cx="5" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="19" cy="12" r="2" />
    </svg>
  )
}

export default function AdminShell({ active, title, subtitle, actions, children, maxWidth }) {
  const router = useRouter()
  const pathname = usePathname()
  const [adminEmail, setAdminEmail] = useState('')
  const [ready, setReady] = useState(false)
  const [queueCount, setQueueCount] = useState(0)
  const [pendingPath, setPendingPath] = useState(null)

  // Clear the pending state once the new page is on screen.
  useEffect(() => { setPendingPath(null) }, [pathname])

  // Prefetch every admin page in the background so a tap is instant.
  useEffect(() => {
    const paths = [...NAV.map((n) => n.path), '/admin/more']
    const timers = []
    const run = () => {
      paths.forEach((path, i) => {
        timers.push(setTimeout(() => {
          try { router.prefetch(path) } catch (e) { /* ignore */ }
        }, i * 300))
      })
    }
    let idleId = null
    let fallback = null
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(run, { timeout: 1200 })
    } else {
      fallback = setTimeout(run, 300)
    }
    return () => {
      if (idleId !== null) window.cancelIdleCallback?.(idleId)
      if (fallback) clearTimeout(fallback)
      timers.forEach(clearTimeout)
    }
  }, [router])

  useEffect(() => {
    try {
      const raw = localStorage.getItem('admin_session')
      if (raw) setAdminEmail(JSON.parse(raw)?.email || '')
    } catch (e) { /* ignore */ }
    setReady(true)
  }, [])

  // Offline queue count for the nav badge
  useEffect(() => {
    let alive = true
    const refresh = async () => {
      try {
        const n = await getQueueCount()
        if (alive) setQueueCount(n)
      } catch { /* ignore */ }
    }
    migrateLegacyQueue().then(refresh).catch(() => {})
    const unsubscribe = subscribeQueue((count) => {
      if (alive) setQueueCount(count)
    })
    window.addEventListener('online', refresh)
    return () => {
      alive = false
      unsubscribe()
      window.removeEventListener('online', refresh)
    }
  }, [active])

  const prefetch = (path) => {
    try { router.prefetch(path) } catch (e) { /* ignore */ }
  }

  // Highlight the tapped item at once, then navigate.
  const go = (path) => {
    if (path === pathname) {
      setPendingPath(null)
      return
    }
    setPendingPath(path)
    router.push(path)
  }

  const activeKey = pendingPath
    ? (pendingPath === '/admin/more' ? 'more' : (NAV.find((n) => n.path === pendingPath)?.key || active))
    : active
  const signOut = () => {
    localStorage.removeItem('admin_session')
    sessionStorage.removeItem('admin_logged_in')
    router.push('/admin/login')
  }

  const badgeText = queueCount > 9 ? '9+' : String(queueCount)

  return (
    <div className="app">
      <div className="shell">
        <aside className="sidebar">
          <div className="sidebar-brand">
            <Brand />
          </div>

          <div className="sidebar-nav">
            {NAV_GROUPS.map((group) => (
              <div key={group.label} className="nav-group">
                <div className="nav-group-label">{group.label}</div>
                <nav className="nav" aria-label={group.label}>
                  {NAV.filter((n) => group.keys.includes(n.key)).map(({ key, label, path, Icon }) => (
                    <button
                      key={key}
                      className={`nav-item ${activeKey === key ? 'active' : ''}`}
                      onClick={() => go(path)}
                      onMouseEnter={() => prefetch(path)}
                      onFocus={() => prefetch(path)}
                      aria-current={activeKey === key ? 'page' : undefined}
                    >
                      <Icon />
                      <span className="nav-item-label">{label}</span>
                      {key === 'queue' && queueCount > 0 && (
                        <span className="nav-count" aria-label={`${queueCount} waiting`}>{queueCount > 99 ? '99+' : queueCount}</span>
                      )}
                    </button>
                  ))}
                </nav>
              </div>
            ))}
          </div>

          <div className="sidebar-foot">
            {ready && adminEmail && (
              <div className="sidebar-user">
                <span className="sidebar-avatar" aria-hidden="true">{adminEmail.trim().charAt(0).toUpperCase() || 'A'}</span>
                <div className="sidebar-user-copy">
                  <span className="sidebar-user-email" title={adminEmail}>{adminEmail}</span>
                  <span className="sidebar-user-role">Administrator</span>
                </div>
              </div>
            )}
            <div className="sidebar-appearance">
              <span>Appearance</span>
              <ThemeToggle />
            </div>
            <button className="nav-item" onClick={() => go('/intern/login')} onMouseEnter={() => prefetch('/intern/login')}>
              <IconPass />
              <span className="nav-item-label">Intern Portal</span>
            </button>
            <button className="nav-item danger" onClick={signOut}>
              <IconLogout />
              <span className="nav-item-label">Sign Out</span>
            </button>
          </div>
        </aside>

        <div className="main">
          <header className="topbar">
            <div className="topbar-brand-mobile">
              <BrandMark size={34} />
              <span className="brand-text topbar-mobile-title">
                <span className="brand-name">OJT Pass</span>
                <span className="brand-sub">Admin</span>
              </span>
            </div>
            <div className="topbar-title">
              <h1>{title}</h1>
              {subtitle && <p>{subtitle}</p>}
            </div>
            <div className="topbar-actions">
              {actions}
              <ThemeToggle className="topbar-theme" />
            </div>
          </header>
          <div className={`route-progress ${pendingPath ? 'is-on' : ''}`} aria-hidden="true" />

          <main className="content" style={maxWidth ? { maxWidth } : undefined}>
            {children}
          </main>
        </div>
      </div>

      <nav className="mobile-nav intern-nav admin-mobile-nav" aria-label="Admin mobile">
        {NAV.filter((n) => n.key === 'dashboard' || n.key === 'interns').map(({ key, label, path, Icon }) => (
          <button
            key={key}
            type="button"
            className={`intern-nav-item ${activeKey === key ? 'active' : ''}`}
            onClick={() => go(path)}
            aria-current={activeKey === key ? 'page' : undefined}
          >
            <Icon width={22} height={22} />
            {label === 'Overview' ? 'Home' : label}
          </button>
        ))}

        <button
          type="button"
          className={`admin-scan-fab ${activeKey === 'scanner' ? 'is-active' : ''}`}
          onClick={() => go('/admin/scanner')}
          aria-label="QR Scanner"
          aria-current={activeKey === 'scanner' ? 'page' : undefined}
        >
          <span className="admin-scan-circle"><IconScan width={25} height={25} /></span>
          <span className="admin-scan-label">Scan</span>
        </button>

        <button
          type="button"
          className={`intern-nav-item queue-nav-item ${activeKey === 'queue' ? 'active' : ''}`}
          onClick={() => go('/admin/queue')}
          aria-current={activeKey === 'queue' ? 'page' : undefined}
          aria-label={queueCount > 0 ? `Offline queue, ${queueCount} waiting to sync` : 'Offline queue'}
        >
          <span className="nav-icon-wrap">
            <IconUpload width={22} height={22} />
            {queueCount > 0 && <span className="nav-badge" aria-hidden="true">{badgeText}</span>}
          </span>
          Queue
        </button>

        <button
          type="button"
          className={`intern-nav-item ${activeKey === 'more' || activeKey === 'reports' || activeKey === 'ids' || activeKey === 'hours' ? 'active' : ''}`}
          onClick={() => go('/admin/more')}
          aria-current={activeKey === 'more' ? 'page' : undefined}
        >
          <MoreIcon />
          More
        </button>
      </nav>

    </div>
  )
}
