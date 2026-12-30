'use client'
import { useId } from 'react'

// Custom OJT Pass mark: a viewfinder frame holding a maroon gem —
// the QR scan frame + the "pass" seal in one glyph.
export function BrandMark({ size = 40, radius, className = '', style }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      className={className}
      style={{ borderRadius: radius ?? Math.round(size * 0.3), display: 'block', ...style }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`g-${id}`} x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop stopColor="#92304A" />
          <stop offset="0.5" stopColor="#70172A" />
          <stop offset="1" stopColor="#3E0D19" />
        </linearGradient>
        <linearGradient id={`h-${id}`} x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ffffff" />
          <stop offset="1" stopColor="#F6D9DF" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="38" height="38" rx="12" fill={`url(#g-${id})`} />
      <rect x="1.5" y="1.5" width="37" height="37" rx="11.5" fill="none" stroke="rgba(255,255,255,0.22)" />
      {/* viewfinder corners */}
      <path d="M11.5 16v-2.2a2.3 2.3 0 0 1 2.3-2.3H16" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <path d="M28.5 16v-2.2a2.3 2.3 0 0 0-2.3-2.3H24" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <path d="M11.5 24v2.2a2.3 2.3 0 0 0 2.3 2.3H16" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <path d="M28.5 24v2.2a2.3 2.3 0 0 1-2.3 2.3H24" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      {/* gem + clock-hand notch */}
      <rect x="15" y="15" width="10" height="10" rx="3.2" fill={`url(#h-${id})`} transform="rotate(45 20 20)" transformOrigin="20 20" />
      <circle cx="20" cy="20" r="1.7" fill="#70172A" />
      <path d="M23 27.5 27.5 32" stroke="url(#h-${id})" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  )
}

export function Brand({ size = 38, subtitle = 'ISUFST · CICI', name = 'OJT Pass', onDark = false, className = '', onMarkClick, markLabel = 'Open link' }) {
  return (
    <div className={`brand ${onDark ? 'on-dark' : ''} ${className}`}>
      {onMarkClick ? (
        <button type="button" className="brand-mark-btn" onClick={onMarkClick} aria-label={markLabel} title={markLabel}>
          <BrandMark size={size} />
        </button>
      ) : (
        <BrandMark size={size} />
      )}
      <span className="brand-text">
        <span className="brand-name">{name}</span>
        <span className="brand-sub">{subtitle}</span>
      </span>
    </div>
  )
}
