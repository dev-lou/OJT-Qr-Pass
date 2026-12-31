'use client'
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { BrandMark } from './Brand'
import { toast } from './Toast'

const DISMISS_KEY = 'ojt-install-dismissed'
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

// Registers the service worker (production) and shows a phone install prompt.
// Android/Chrome uses the native install flow; iOS Safari gets Add to Home Screen steps.
export default function PwaClient() {
  const pathname = usePathname()
  const [promptEvent, setPromptEvent] = useState(null)
  const [iosHint, setIosHint] = useState(false)
  const [visible, setVisible] = useState(false)
  const [installing, setInstalling] = useState(false)

  // Service worker
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return
    if (process.env.NODE_ENV !== 'production') return
    let cancelled = false
    const sendAssets = (reg) => {
      if (cancelled) return
      const worker = reg.active || navigator.serviceWorker.controller
      if (!worker) return
      try {
        const urls = performance.getEntriesByType('resource')
          .map((entry) => entry.name)
          .filter((raw) => {
            try {
              const url = new URL(raw)
              return url.origin === window.location.origin && (
                url.pathname.startsWith('/_next/static/') ||
                url.pathname.startsWith('/icons/') ||
                url.pathname === '/icon.svg'
              )
            } catch { return false }
          })
        worker.postMessage({
          type: 'CACHE_URLS',
          urls,
          page: window.location.pathname + window.location.search,
        })
      } catch { /* ignore */ }
    }
    const register = () => {
      navigator.serviceWorker.register('/sw.js')
        .then((reg) => {
          if (!cancelled) sendAssets(reg)
          navigator.serviceWorker.ready.then((readyReg) => {
            if (!cancelled) sendAssets(readyReg)
          }).catch(() => {})
        })
        .catch(() => {})
    }
    if (document.readyState === 'complete') register()
    else window.addEventListener('load', register)
    return () => {
      cancelled = true
      window.removeEventListener('load', register)
    }
  }, [])

  // Listen for install availability / iOS Safari
  useEffect(() => {
    if (typeof window === 'undefined') return
    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true
    if (standalone) return

    try {
      if (Date.now() - Number(localStorage.getItem(DISMISS_KEY) || 0) < SNOOZE_MS) return
    } catch { /* private mode */ }

    const coarse = window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window
    if (!coarse) return // phones and tablets only

    const ua = window.navigator.userAgent
    const isIos = /iphone|ipad|ipod/i.test(ua)
    if (isIos) setIosHint(true)

    const onBeforeInstall = (e) => {
      e.preventDefault()
      setPromptEvent(e)
    }
    const onInstalled = () => {
      setPromptEvent(null)
      setVisible(false)
      toast.success('OJT Pass installed', 'Open it from your home screen anytime.')
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const eligible = !!pathname && pathname.startsWith('/intern') && !pathname.startsWith('/intern/login') && !pathname.startsWith('/intern/register')

  useEffect(() => {
    if (!eligible || (!promptEvent && !iosHint)) {
      setVisible(false)
      return
    }
    const timer = setTimeout(() => setVisible(true), 2400)
    return () => clearTimeout(timer)
  }, [eligible, promptEvent, iosHint])

  const dismiss = () => {
    setVisible(false)
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())) } catch { /* private mode */ }
  }

  const install = async () => {
    if (!promptEvent) return
    setInstalling(true)
    try {
      promptEvent.prompt()
      const choice = await promptEvent.userChoice
      setVisible(false)
      setPromptEvent(null)
      if (choice?.outcome === 'accepted') {
        toast.success('Installing OJT Pass', 'Look for the OJT Pass icon on your home screen.')
      } else {
        try { localStorage.setItem(DISMISS_KEY, String(Date.now())) } catch { /* private mode */ }
      }
    } catch {
      setVisible(false)
    } finally {
      setInstalling(false)
    }
  }

  if (!eligible || !visible) return null

  return (
    <div className="pwa-prompt" role="region" aria-label="Install OJT Pass">
      <span className="pwa-logo" aria-hidden="true"><BrandMark size={42} /></span>
      <div className="pwa-copy">
        <p className="pwa-title">Install OJT Pass</p>
        <p className="pwa-sub">
          {iosHint
            ? 'Tap Share, then choose “Add to Home Screen”.'
            : 'Add it to your home screen for faster check-in.'}
        </p>
      </div>
      {iosHint ? (
        <button type="button" className="btn btn-primary pwa-install" onClick={dismiss}>Got it</button>
      ) : (
        <button type="button" className="btn btn-primary pwa-install" onClick={install} disabled={installing}>
          {installing ? 'Opening…' : 'Install'}
        </button>
      )}
      <button type="button" className="pwa-close" onClick={dismiss} aria-label="Not now" title="Not now">
        <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
        </svg>
      </button>
    </div>
  )
}
