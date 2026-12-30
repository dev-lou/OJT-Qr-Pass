'use client'
import { useEffect, useRef, useState } from 'react'
import { Switch } from '@base-ui/react/switch'
import { IconSun, IconMoon } from './Icons'

// Circular "wave" theme switch: the new theme opens in a circle from the toggle
// (View Transitions API). Other browsers get a shrinking overlay in the old
// theme colour, like the old mode is sucked back into the switch.
export default function ThemeToggle({ className = '' }) {
  const [theme, setTheme] = useState('light')
  const rootRef = useRef(null)

  useEffect(() => {
    const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
    setTheme(current)
  }, [])

  const apply = (next, originEl) => {
    const root = document.documentElement
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    const commit = () => {
      setTheme(next)
      root.dataset.theme = next
      try { localStorage.setItem('ojt-theme', next) } catch (e) { /* private mode */ }
    }

    if (reduce) {
      commit()
      return
    }

    const rect = originEl?.getBoundingClientRect?.()
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth - 56
    const y = rect ? rect.top + rect.height / 2 : 44
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))

    if (typeof document.startViewTransition === 'function') {
      root.style.setProperty('--theme-x', `${x}px`)
      root.style.setProperty('--theme-y', `${y}px`)
      root.style.setProperty('--theme-r', `${radius}px`)
      const transition = document.startViewTransition(commit)
      // Clean up once the wave finishes so the styles do not stay pinned.
      transition.finished.finally(() => {
        root.style.removeProperty('--theme-x')
        root.style.removeProperty('--theme-y')
        root.style.removeProperty('--theme-r')
      })
      return
    }

    // Fallback: old theme colour shrinks into the toggle like a wave being sucked in.
    const wave = document.createElement('span')
    wave.className = 'theme-wave'
    wave.style.setProperty('--theme-x', `${x}px`)
    wave.style.setProperty('--theme-y', `${y}px`)
    wave.style.setProperty('--theme-r', `${radius}px`)
    wave.style.background = next === 'dark' ? '#FFFFFF' : '#0C0C0F'
    document.body.appendChild(wave)
    commit()
    window.setTimeout(() => wave.remove(), 620)
  }

  return (
    <Switch.Root
      ref={rootRef}
      checked={theme === 'dark'}
      onCheckedChange={(checked) => apply(checked ? 'dark' : 'light', rootRef.current)}
      className={`theme-toggle ${className}`}
      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
    >
      <Switch.Thumb className="thumb">
        <IconSun width={14} height={14} className="icon-sun" />
        <IconMoon width={14} height={14} className="icon-moon" />
      </Switch.Thumb>
    </Switch.Root>
  )
}
